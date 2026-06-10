resource "google_monitoring_notification_channel" "email" {
  for_each     = toset(var.notification_emails)
  display_name = "AIOps email ${each.value}"
  type         = "email"
  labels = {
    email_address = each.value
  }
}

# Log-based metric for 5xx errors on the HTTP(S) load balancer.
resource "google_logging_metric" "errors" {
  name   = "${var.name_prefix}-5xx"
  filter = "resource.type=\"http_load_balancer\" AND httpRequest.status>=500"
  metric_descriptor {
    metric_kind = "DELTA"
    value_type  = "INT64"
  }
}

resource "google_monitoring_alert_policy" "errors" {
  display_name = "${var.name_prefix}-5xx-surge"
  combiner     = "OR"

  conditions {
    display_name = "5xx surge"
    condition_threshold {
      filter          = "metric.type=\"logging.googleapis.com/user/${google_logging_metric.errors.name}\" AND resource.type=\"http_load_balancer\""
      comparison      = "COMPARISON_GT"
      threshold_value = var.error_count_threshold
      duration        = "120s"
      aggregations {
        alignment_period   = "60s"
        per_series_aligner = "ALIGN_DELTA"
      }
    }
  }

  notification_channels = concat([for c in google_monitoring_notification_channel.email : c.id], var.extra_notification_channel_ids)
}

resource "google_monitoring_dashboard" "this" {
  dashboard_json = jsonencode({
    displayName = "${var.name_prefix}-aiops"
    gridLayout = {
      columns = 2
      widgets = [
        {
          title = "5xx errors"
          xyChart = {
            dataSets = [{
              timeSeriesQuery = {
                timeSeriesFilter = {
                  filter = "metric.type=\"logging.googleapis.com/user/${google_logging_metric.errors.name}\""
                }
              }
            }]
          }
        }
      ]
    }
  })
}


resource "google_billing_budget" "this" {
  count           = var.billing_account == "" ? 0 : 1
  billing_account = var.billing_account
  display_name    = "${var.name_prefix}-budget"

  amount {
    specified_amount {
      currency_code = "USD"
      units         = tostring(var.monthly_budget)
    }
  }

  threshold_rules {
    threshold_percent = 0.8
  }
}
