output "dashboard_name" { value = module.llm_observability.dashboard_name }
output "log_group_name" { value = module.llm_observability.log_group_name }
output "sns_topic_arn" { value = module.notifications.topic_arn }

output "kms_key_arn" {
  value = local.kms_key_arn
}

output "eval_function_name" {
  value = module.eval_gate.eval_function_name
}

output "llm_rca_function" { value = module.llm_rca.function_name }
output "remediation_document" { value = module.remediation.document_name }
output "prompt_registry_table" { value = module.prompt_registry.table_name }
output "guardrail_id" { value = module.guardrails.guardrail_id }
