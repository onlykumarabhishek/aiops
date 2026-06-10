module "agentic" {
  source              = "../../modules/gcp-agentic"
  name_prefix         = var.name
  project_id          = var.project_id
  region              = var.region
  function_source_dir = "${path.module}/../../gcp/functions/agentic_rca"
  workflow_file       = "${path.module}/../../gcp/workflows/remediation.yaml"
  rca_mode            = var.rca_mode
  mcp_endpoint        = var.mcp_endpoint
  labels              = var.labels
}

module "aiops" {
  source                         = "../../modules/gcp-aiops"
  name_prefix                    = var.name
  region                         = var.region
  notification_emails            = var.notification_emails
  error_count_threshold          = var.error_count_threshold
  monthly_budget                 = var.monthly_budget
  billing_account                = var.billing_account
  extra_notification_channel_ids = [module.agentic.pubsub_notification_channel_id]
}
