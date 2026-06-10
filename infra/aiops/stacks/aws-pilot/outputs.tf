output "sns_topic_arn" {
  value = module.notifications.topic_arn
}

output "dashboard_name" {
  value = module.observability.dashboard_name
}

output "rca_function_name" {
  value = module.agentic_rca.function_name
}

output "remediation_document" {
  value = module.remediation.document_name
}

output "kill_switch_parameter" {
  value = module.governance.kill_switch_param
}

output "kms_key_arn" {
  value = local.kms_key_arn
}

output "rca_dlq_arn" {
  value = module.agentic_rca.dlq_arn
}
