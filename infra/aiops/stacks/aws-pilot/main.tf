locals {
  name_prefix = "${var.project}-${var.environment}"

  tags = merge(var.tags, {
    "aiops:managed"     = "true"
    (var.scope_tag_key) = var.scope_tag_value
    Environment         = var.environment
    Project             = var.project
  })

  created_kms_arn = try(module.kms[0].key_arn, "")
  kms_key_arn     = var.kms_key_arn != "" ? var.kms_key_arn : local.created_kms_arn
}

module "kms" {
  count       = var.create_kms_key && var.kms_key_arn == "" ? 1 : 0
  source      = "../../modules/kms"
  name_prefix = local.name_prefix
  service_publishers = [
    "cloudwatch.amazonaws.com",
    "budgets.amazonaws.com",
    "costalerts.amazonaws.com",
    "devops-guru.amazonaws.com",
  ]
  tags = local.tags
}

module "notifications" {
  source              = "../../modules/notifications"
  name                = "${local.name_prefix}-aiops"
  email_subscriptions = var.notification_emails
  kms_master_key_id   = local.kms_key_arn
  tags                = local.tags
}

module "governance" {
  source             = "../../modules/aws-governance"
  name_prefix        = local.name_prefix
  automation_enabled = var.automation_enabled
  tags               = local.tags
}

module "observability" {
  source                = "../../modules/aws-observability"
  name_prefix           = local.name_prefix
  workload              = var.workload
  app_namespace         = var.app_namespace
  latency_metric_name   = var.latency_metric_name
  error_metric_name     = var.error_metric_name
  metric_dimensions     = var.metric_dimensions
  latency_slo_ms        = var.latency_slo_ms
  error_count_threshold = var.error_count_threshold
  sns_topic_arn         = module.notifications.topic_arn
  enable_devops_guru    = var.enable_devops_guru
  scope_tag_value       = var.scope_tag_value
  tags                  = local.tags
}

module "remediation" {
  source                   = "../../modules/aws-remediation"
  name_prefix              = local.name_prefix
  document_name            = "${local.name_prefix}-restart-ecs-service"
  documents_dir            = "${path.module}/../../ssm-documents"
  approval_topic_arn       = module.notifications.topic_arn
  scope_tag_key            = var.scope_tag_key
  scope_tag_value          = var.scope_tag_value
  permissions_boundary_arn = module.governance.boundary_arn
  tags                     = local.tags
}

module "agentic_rca" {
  source                    = "../../modules/aws-agentic-rca"
  name_prefix               = local.name_prefix
  source_dir                = "${path.module}/../../lambdas/agentic_rca"
  rca_mode                  = var.rca_mode
  bedrock_model_id          = var.bedrock_model_id
  mcp_endpoint              = var.mcp_endpoint
  mcp_secret_arn            = var.mcp_secret_arn
  remediation_document_name = module.remediation.document_name
  automation_role_arn       = module.remediation.automation_role_arn
  approval_topic_arn        = module.notifications.topic_arn
  approver_arns             = var.approver_arns
  notify_topic_arns         = [module.notifications.topic_arn]
  auto_remediate            = var.auto_remediate
  kms_key_arn               = local.kms_key_arn
  vpc_subnet_ids            = var.vpc_subnet_ids
  vpc_security_group_ids    = var.vpc_security_group_ids
  permissions_boundary_arn  = module.governance.boundary_arn
  tags                      = local.tags
}

module "finops" {
  source           = "../../modules/aws-finops"
  name_prefix      = local.name_prefix
  sns_topic_arn    = module.notifications.topic_arn
  monthly_budget   = var.monthly_budget
  impact_threshold = var.cost_impact_threshold
  tags             = local.tags
}

# --- Wiring: CloudWatch alarm state change -> agentic RCA Lambda ---
resource "aws_cloudwatch_event_rule" "alarm_to_rca" {
  name        = "${local.name_prefix}-alarm-to-rca"
  description = "Route CloudWatch alarm state changes to the agentic RCA Lambda."

  event_pattern = jsonencode({
    source        = ["aws.cloudwatch"]
    "detail-type" = ["CloudWatch Alarm State Change"]
    detail = {
      alarmName = module.observability.alarm_names
      state     = { value = ["ALARM"] }
    }
  })

  tags = local.tags
}

resource "aws_cloudwatch_event_target" "rca" {
  rule      = aws_cloudwatch_event_rule.alarm_to_rca.name
  target_id = "rca-lambda"
  arn       = module.agentic_rca.function_arn
}

resource "aws_lambda_permission" "events" {
  statement_id  = "AllowEventBridgeInvoke"
  action        = "lambda:InvokeFunction"
  function_name = module.agentic_rca.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.alarm_to_rca.arn
}
