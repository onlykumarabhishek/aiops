resource "azurerm_log_analytics_workspace" "this" {
  name                = "${var.name_prefix}-law"
  resource_group_name = var.resource_group_name
  location            = var.location
  sku                 = "PerGB2018"
  retention_in_days   = 30
  tags                = var.tags
}

resource "azurerm_application_insights" "this" {
  name                = "${var.name_prefix}-ai"
  resource_group_name = var.resource_group_name
  location            = var.location
  workspace_id        = azurerm_log_analytics_workspace.this.id
  application_type    = "web"
  tags                = var.tags
}

resource "azurerm_monitor_action_group" "this" {
  name                = "${var.name_prefix}-ag"
  resource_group_name = var.resource_group_name
  short_name          = "aiops"

  dynamic "email_receiver" {
    for_each = toset(var.notification_emails)
    content {
      name          = "email-${replace(email_receiver.value, "@", "-at-")}"
      email_address = email_receiver.value
    }
  }
}

# SLO-burn: server response time above target.
resource "azurerm_monitor_metric_alert" "latency" {
  name                = "${var.name_prefix}-latency-slo"
  resource_group_name = var.resource_group_name
  scopes              = [azurerm_application_insights.this.id]
  description         = "Server response time above SLO for ${var.workload}"
  severity            = 2
  frequency           = "PT1M"
  window_size         = "PT5M"

  criteria {
    metric_namespace = "microsoft.insights/components"
    metric_name      = "requests/duration"
    aggregation      = "Average"
    operator         = "GreaterThan"
    threshold        = var.latency_slo_ms
  }

  action {
    action_group_id = azurerm_monitor_action_group.this.id
  }

  dynamic "action" {
    for_each = var.extra_action_group_ids
    content {
      action_group_id = action.value
    }
  }
}

# Log-query (KQL) anomaly-style rule.
resource "azurerm_monitor_scheduled_query_rules_alert_v2" "latency_kql" {
  name                 = "${var.name_prefix}-latency-kql"
  resource_group_name  = var.resource_group_name
  location             = var.location
  evaluation_frequency = "PT5M"
  window_duration      = "PT15M"
  scopes               = [azurerm_application_insights.this.id]
  severity             = 2

  criteria {
    query                   = <<-QUERY
      requests
      | where timestamp > ago(15m)
      | summarize p95 = percentile(duration, 95) by bin(timestamp, 5m)
      | where p95 > ${var.latency_slo_ms}
    QUERY
    time_aggregation_method = "Count"
    threshold               = 0
    operator                = "GreaterThan"

    failing_periods {
      minimum_failing_periods_to_trigger_alert = 1
      number_of_evaluation_periods             = 1
    }
  }

  action {
    action_groups = concat([azurerm_monitor_action_group.this.id], var.extra_action_group_ids)
  }
}

resource "azurerm_consumption_budget_resource_group" "this" {
  count             = var.monthly_budget > 0 ? 1 : 0
  name              = "${var.name_prefix}-budget"
  resource_group_id = var.resource_group_id
  amount            = var.monthly_budget
  time_grain        = "Monthly"

  time_period {
    start_date = var.budget_start_date
  }

  notification {
    enabled        = true
    threshold      = 80
    operator       = "GreaterThan"
    threshold_type = "Actual"
    contact_emails = var.notification_emails
  }
}
