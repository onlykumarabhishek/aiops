locals {
  alarm_actions = var.sns_topic_arn == "" ? [] : [var.sns_topic_arn]
}

# --- SLO burn: p99 latency above target (static threshold) ---
resource "aws_cloudwatch_metric_alarm" "latency_slo" {
  alarm_name          = "${var.name_prefix}-latency-slo-burn"
  alarm_description   = "p99 latency above SLO target (${var.latency_slo_ms} ms) for ${var.workload}"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 3
  datapoints_to_alarm = 2
  threshold           = var.latency_slo_ms
  namespace           = var.app_namespace
  metric_name         = var.latency_metric_name
  dimensions          = var.metric_dimensions
  period              = 60
  extended_statistic  = "p99"
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.alarm_actions
  ok_actions          = local.alarm_actions
  tags                = var.tags
}

# --- 5xx error surge (static threshold) ---
resource "aws_cloudwatch_metric_alarm" "error_surge" {
  alarm_name          = "${var.name_prefix}-5xx-surge"
  alarm_description   = "5xx error surge for ${var.workload}"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 3
  datapoints_to_alarm = 2
  threshold           = var.error_count_threshold
  namespace           = var.app_namespace
  metric_name         = var.error_metric_name
  dimensions          = var.metric_dimensions
  period              = 60
  statistic           = "Sum"
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.alarm_actions
  tags                = var.tags
}

# --- Native CloudWatch anomaly detection on latency (metric-math band) ---
resource "aws_cloudwatch_metric_alarm" "latency_anomaly" {
  alarm_name          = "${var.name_prefix}-latency-anomaly"
  alarm_description   = "Latency outside expected band (CloudWatch anomaly detection) for ${var.workload}"
  comparison_operator = "GreaterThanUpperThreshold"
  evaluation_periods  = 3
  datapoints_to_alarm = 2
  threshold_metric_id = "ad1"
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.alarm_actions
  tags                = var.tags

  metric_query {
    id          = "m1"
    return_data = true
    metric {
      namespace   = var.app_namespace
      metric_name = var.latency_metric_name
      period      = 300
      stat        = "Average"
      dimensions  = var.metric_dimensions
    }
  }

  metric_query {
    id          = "ad1"
    expression  = "ANOMALY_DETECTION_BAND(m1, ${var.anomaly_band_stddev})"
    label       = "${var.latency_metric_name} (expected band)"
    return_data = true
  }
}

# --- DevOps Guru: ML insights over tagged resources ---
resource "aws_devopsguru_resource_collection" "this" {
  count = var.enable_devops_guru ? 1 : 0
  type  = "AWS_TAGS"

  tags {
    app_boundary_key = "Devops-guru-${var.name_prefix}"
    tag_values       = [var.scope_tag_value]
  }
}

resource "aws_devopsguru_notification_channel" "this" {
  count = var.enable_devops_guru && var.sns_topic_arn != "" ? 1 : 0

  sns {
    topic_arn = var.sns_topic_arn
  }
}

# --- Single-pane dashboard ---
resource "aws_cloudwatch_dashboard" "this" {
  dashboard_name = "${var.name_prefix}-aiops"
  dashboard_body = jsonencode({
    widgets = [
      {
        type   = "text"
        x      = 0
        y      = 0
        width  = 24
        height = 2
        properties = {
          markdown = "# AIOps — ${var.workload}\nReliability & cost single pane. Alarms feed the agentic RCA pipeline."
        }
      },
      {
        type   = "alarm"
        x      = 0
        y      = 2
        width  = 24
        height = 6
        properties = {
          title = "Reliability alarms"
          alarms = [
            aws_cloudwatch_metric_alarm.latency_slo.arn,
            aws_cloudwatch_metric_alarm.error_surge.arn,
            aws_cloudwatch_metric_alarm.latency_anomaly.arn,
          ]
        }
      }
    ]
  })
}
