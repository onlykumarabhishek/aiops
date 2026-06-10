data "google_project" "this" {}

# --- Function source bucket + object ---
resource "google_storage_bucket" "src" {
  #checkov:skip=CKV_GCP_62:Function source bucket (not customer data); access logging would add a second bucket
  name                        = "${var.project_id}-${var.name_prefix}-fn-src"
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = true
  labels                      = var.labels

  versioning {
    enabled = true
  }
}

data "archive_file" "fn" {
  type        = "zip"
  source_dir  = var.function_source_dir
  output_path = "${path.module}/.build/agentic_rca.zip"
}

resource "google_storage_bucket_object" "src" {
  name   = "agentic_rca-${data.archive_file.fn.output_md5}.zip"
  bucket = google_storage_bucket.src.name
  source = data.archive_file.fn.output_path
}

# --- Pub/Sub trigger + monitoring notification channel ---
resource "google_pubsub_topic" "rca" {
  #checkov:skip=CKV_GCP_83:Transient alert routing; set kms_key_name (CMK) for production
  name   = "${var.name_prefix}-rca"
  labels = var.labels
}

resource "google_pubsub_topic_iam_member" "monitoring_publish" {
  topic  = google_pubsub_topic.rca.id
  role   = "roles/pubsub.publisher"
  member = "serviceAccount:service-${data.google_project.this.number}@gcp-sa-monitoring-notification.iam.gserviceaccount.com"
}

resource "google_monitoring_notification_channel" "pubsub" {
  display_name = "AIOps RCA (Pub/Sub)"
  type         = "pubsub"
  labels = {
    topic = google_pubsub_topic.rca.id
  }
}

# --- RCA Cloud Function (gen2) ---
resource "google_service_account" "fn" {
  account_id   = "${var.name_prefix}-rca-fn"
  display_name = "AIOps RCA function"
}

# Allow the RCA function to call Vertex AI Gemini.
resource "google_project_iam_member" "fn_vertex" {
  project = var.project_id
  role    = "roles/aiplatform.user"
  member  = "serviceAccount:${google_service_account.fn.email}"
}

resource "google_cloudfunctions2_function" "rca" {
  name     = "${var.name_prefix}-rca"
  location = var.region

  build_config {
    runtime     = "python312"
    entry_point = "handle_alert"
    source {
      storage_source {
        bucket = google_storage_bucket.src.name
        object = google_storage_bucket_object.src.name
      }
    }
  }

  service_config {
    available_memory      = "256M"
    timeout_seconds       = 120
    service_account_email = google_service_account.fn.email
    ingress_settings      = "ALLOW_INTERNAL_ONLY"
    environment_variables = {
      RCA_MODE      = var.rca_mode
      GEMINI_MODEL  = var.gemini_model
      GCP_PROJECT   = var.project_id
      VERTEX_REGION = var.region
      MCP_ENDPOINT  = var.mcp_endpoint
      LOG_LEVEL     = "INFO"
    }
  }

  event_trigger {
    trigger_region = var.region
    event_type     = "google.cloud.pubsub.topic.v1.messagePublished"
    pubsub_topic   = google_pubsub_topic.rca.id
    retry_policy   = "RETRY_POLICY_RETRY"
  }

  labels = var.labels
}

# --- Approval-gated remediation workflow ---
resource "google_service_account" "wf" {
  account_id   = "${var.name_prefix}-rem-wf"
  display_name = "AIOps remediation workflow"
}

resource "google_workflows_workflow" "remediation" {
  name            = "${var.name_prefix}-remediation"
  region          = var.region
  description     = "AIOps remediation runbook with human-in-the-loop approval callback."
  service_account = google_service_account.wf.id
  source_contents = file(var.workflow_file)
  labels          = var.labels
}
