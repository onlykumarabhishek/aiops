locals {
  alarm_actions = var.sns_topic_arn == "" ? [] : [var.sns_topic_arn]
}

# The GenAI application emits structured (EMF/JSON) telemetry to this log group:
#   { "cost_usd": 0.0123, "latency_ms": 850, "tokens_in": 1200, "tokens_out": 300, "error": false }
resource "aws_cloudwatch_log_group" "llm" {
  name              = var.log_group_name
  retention_in_days = var.log_retention_days
  kms_key_id        = var.kms_key_arn == "" ? null : var.kms_key_arn
  tags              = var.tags
}

resource "aws_cloudwatch_log_metric_filter" "cost" {
  name           = "${var.name_prefix}-cost"
  log_group_name = aws_cloudwatch_log_group.llm.name
  pattern        = "{ $.cost_usd = * }"

  metric_transformation {
    name      = "CostUsd"
    namespace = var.metric_namespace
    value     = "$.cost_usd"
    unit      = "None"
  }
}

resource "aws_cloudwatch_log_metric_filter" "latency" {
  name           = "${var.name_prefix}-latency"
  log_group_name = aws_cloudwatch_log_group.llm.name
  pattern        = "{ $.latency_ms = * }"

  metric_transformation {
    name      = "LatencyMs"
    namespace = var.metric_namespace
    value     = "$.latency_ms"
    unit      = "Milliseconds"
  }
}

resource "aws_cloudwatch_log_metric_filter" "errors" {
  name           = "${var.name_prefix}-errors"
  log_group_name = aws_cloudwatch_log_group.llm.name
  pattern        = "{ $.error IS TRUE }"

  metric_transformation {
    name          = "Errors"
    namespace     = var.metric_namespace
    value         = "1"
    default_value = "0"
  }
}

# Token/inference cost anomaly (native CloudWatch anomaly detection band).
resource "aws_cloudwatch_metric_alarm" "cost_anomaly" {
  alarm_name          = "${var.name_prefix}-cost-anomaly"
  alarm_description   = "Token/inference cost outside expected band for ${var.provider_name}"
  comparison_operator = "GreaterThanUpperThreshold"
  evaluation_periods  = 2
  threshold_metric_id = "ad1"
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.alarm_actions
  tags                = var.tags

  metric_query {
    id          = "m1"
    return_data = true
    metric {
      namespace   = var.metric_namespace
      metric_name = "CostUsd"
      period      = 3600
      stat        = "Sum"
    }
  }

  metric_query {
    id          = "ad1"
    expression  = "ANOMALY_DETECTION_BAND(m1, 2)"
    label       = "Cost (expected band)"
    return_data = true
  }
}

resource "aws_cloudwatch_metric_alarm" "latency" {
  alarm_name          = "${var.name_prefix}-latency-p95"
  alarm_description   = "p95 LLM response latency above target"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 3
  datapoints_to_alarm = 2
  threshold           = var.latency_slo_ms
  namespace           = var.metric_namespace
  metric_name         = "LatencyMs"
  period              = 300
  extended_statistic  = "p95"
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.alarm_actions
  tags                = var.tags
}

resource "aws_cloudwatch_metric_alarm" "errors" {
  alarm_name          = "${var.name_prefix}-error-rate"
  alarm_description   = "LLM call error rate above threshold"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 3
  datapoints_to_alarm = 2
  threshold           = var.error_threshold
  namespace           = var.metric_namespace
  metric_name         = "Errors"
  period              = 300
  statistic           = "Sum"
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.alarm_actions
  tags                = var.tags
}

resource "aws_cloudwatch_dashboard" "this" {
  dashboard_name = "${var.name_prefix}-llmops"
  dashboard_body = jsonencode({
    widgets = [
      {
        type = "text", x = 0, y = 0, width = 24, height = 2
        properties = {
          markdown = "# LLMOps — ${var.provider_name} (${var.workload})\nCost, latency and quality for the GenAI application. Eval/guardrail gates in SSM."
        }
      },
      {
        type = "metric", x = 0, y = 2, width = 12, height = 6
        properties = {
          title   = "Token / inference cost (USD, hourly)"
          region  = var.region
          view    = "timeSeries"
          metrics = [[var.metric_namespace, "CostUsd", { stat = "Sum", period = 3600 }]]
        }
      },
      {
        type = "metric", x = 12, y = 2, width = 12, height = 6
        properties = {
          title   = "Latency p95 (ms)"
          region  = var.region
          view    = "timeSeries"
          metrics = [[var.metric_namespace, "LatencyMs", { stat = "p95" }]]
        }
      },
      {
        type = "alarm", x = 0, y = 8, width = 24, height = 4
        properties = {
          title = "LLMOps alarms"
          alarms = [
            aws_cloudwatch_metric_alarm.cost_anomaly.arn,
            aws_cloudwatch_metric_alarm.latency.arn,
            aws_cloudwatch_metric_alarm.errors.arn,
          ]
        }
      }
    ]
  })
}

# Eval & guardrail gates: config the CI eval job and runtime guardrails read.
resource "aws_ssm_parameter" "eval_threshold" {
  #checkov:skip=CKV2_AWS_34:Non-sensitive operational config (eval pass-rate threshold)
  name  = "/${var.name_prefix}/llmops/eval_pass_threshold"
  type  = "String"
  value = tostring(var.eval_pass_threshold)
  tags  = var.tags
}

resource "aws_ssm_parameter" "guardrail_mode" {
  #checkov:skip=CKV2_AWS_34:Non-sensitive operational config (guardrail mode flag)
  name  = "/${var.name_prefix}/llmops/guardrail_mode"
  type  = "String"
  value = var.guardrail_mode
  tags  = var.tags
}
