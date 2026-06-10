locals {
  name_prefix = "${var.project}-${var.environment}-openai"
  tags = merge(var.tags, {
    "aiops:managed"  = "true"
    "aiops:provider" = "openai"
    Environment      = var.environment
  })

  created_kms_arn = try(module.kms[0].key_arn, "")
  kms_key_arn     = var.kms_key_arn != "" ? var.kms_key_arn : local.created_kms_arn
}

module "kms" {
  count              = var.create_kms_key && var.kms_key_arn == "" ? 1 : 0
  source             = "../../modules/kms"
  name_prefix        = local.name_prefix
  service_publishers = ["cloudwatch.amazonaws.com"]
  tags               = local.tags
}

module "notifications" {
  source              = "../../modules/notifications"
  name                = "${local.name_prefix}-llmops"
  email_subscriptions = var.notification_emails
  kms_master_key_id   = local.kms_key_arn
  tags                = local.tags
}

module "llm_observability" {
  source              = "../../modules/llm-observability"
  name_prefix         = local.name_prefix
  provider_name       = "openai"
  workload            = var.workload
  region              = var.region
  log_group_name      = "/aiops/llm/openai/${var.workload}"
  metric_namespace    = "AIOps/LLM/openai"
  sns_topic_arn       = module.notifications.topic_arn
  latency_slo_ms      = var.latency_slo_ms
  eval_pass_threshold = var.eval_pass_threshold
  guardrail_mode      = var.guardrail_mode
  kms_key_arn         = local.kms_key_arn
  tags                = local.tags
}

module "eval_gate" {
  source               = "../../modules/llm-evalgate"
  name_prefix          = local.name_prefix
  provider_name        = "openai"
  source_dir           = "${path.module}/../../lambdas/llm_eval"
  metric_namespace     = "AIOps/LLM/openai"
  eval_threshold_param = "/${local.name_prefix}/llmops/eval_pass_threshold"
  eval_pass_threshold  = var.eval_pass_threshold
  sns_topic_arn        = module.notifications.topic_arn
  kms_key_arn          = local.kms_key_arn
  tags                 = local.tags
}

module "governance" {
  source             = "../../modules/aws-governance"
  name_prefix        = local.name_prefix
  automation_enabled = var.automation_enabled
  tags               = local.tags
}

module "remediation" {
  source                   = "../../modules/llm-remediation"
  name_prefix              = local.name_prefix
  documents_dir            = "${path.module}/../../ssm-documents"
  approval_topic_arn       = module.notifications.topic_arn
  permissions_boundary_arn = module.governance.boundary_arn
  tags                     = local.tags
}

module "guardrails" {
  source        = "../../modules/llm-guardrails"
  name_prefix   = local.name_prefix
  provider_name = "openai"
  tags          = local.tags
}

module "finops" {
  source              = "../../modules/llm-finops"
  name_prefix         = local.name_prefix
  metric_namespace    = "AIOps/LLM/openai"
  sns_topic_arn       = module.notifications.topic_arn
  monthly_budget      = var.monthly_budget
  daily_spend_cap_usd = var.daily_spend_cap_usd
  tags                = local.tags
}

module "prompt_registry" {
  source      = "../../modules/llm-prompt-registry"
  name_prefix = local.name_prefix
  kms_key_arn = local.kms_key_arn
  tags        = local.tags
}

module "llm_rca" {
  source                    = "../../modules/llm-agentic-rca"
  name_prefix               = local.name_prefix
  provider_name             = "openai"
  source_dir                = "${path.module}/../../lambdas/llm_rca"
  rca_mode                  = var.rca_mode
  bedrock_model_id          = var.bedrock_model_id
  mcp_endpoint              = var.mcp_endpoint
  mcp_secret_arn            = var.mcp_secret_arn
  kill_switch_param         = module.governance.kill_switch_param
  notify_topic_arn          = module.notifications.topic_arn
  remediation_document_name = module.remediation.document_name
  automation_role_arn       = module.remediation.automation_role_arn
  approval_topic_arn        = module.notifications.topic_arn
  approver_arns             = var.approver_arns
  auto_remediate            = var.auto_remediate
  kms_key_arn               = local.kms_key_arn
  tags                      = local.tags
}
