# Monthly token/inference budget.
resource "aws_budgets_budget" "this" {
  count        = var.monthly_budget > 0 ? 1 : 0
  name         = "${var.name_prefix}-llm-budget"
  budget_type  = "COST"
  limit_amount = tostring(var.monthly_budget)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  notification {
    comparison_operator       = "GREATER_THAN"
    threshold                 = 80
    threshold_type            = "PERCENTAGE"
    notification_type         = "ACTUAL"
    subscriber_sns_topic_arns = var.sns_topic_arn == "" ? [] : [var.sns_topic_arn]
  }
}

# Daily spend cap the app reads to circuit-break expensive routes.
resource "aws_ssm_parameter" "spend_cap" {
  #checkov:skip=CKV2_AWS_34:Non-sensitive operational config (daily spend cap)
  name  = "/${var.name_prefix}/llmops/daily_spend_cap_usd"
  type  = "String"
  value = tostring(var.daily_spend_cap_usd)
  tags  = var.tags
}

# Alarm if today's token/inference cost exceeds the cap.
resource "aws_cloudwatch_metric_alarm" "daily_spend" {
  count               = var.daily_spend_cap_usd > 0 ? 1 : 0
  alarm_name          = "${var.name_prefix}-daily-spend-cap"
  alarm_description   = "Daily LLM token/inference spend exceeded the cap"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  threshold           = var.daily_spend_cap_usd
  namespace           = var.metric_namespace
  metric_name         = "CostUsd"
  period              = 86400
  statistic           = "Sum"
  treat_missing_data  = "notBreaching"
  alarm_actions       = var.sns_topic_arn == "" ? [] : [var.sns_topic_arn]
  tags                = var.tags
}
