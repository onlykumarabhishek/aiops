variable "name_prefix" { type = string }
variable "provider_name" { type = string }
variable "source_dir" { type = string }
variable "metric_namespace" { type = string }
variable "eval_threshold_param" {
  type        = string
  description = "SSM parameter name holding the eval pass-rate threshold (0-1)."
}
variable "eval_pass_threshold" {
  type    = number
  default = 0.9
}
variable "sns_topic_arn" {
  type    = string
  default = ""
}
variable "kms_key_arn" {
  type    = string
  default = ""
}
variable "schedule_expression" {
  type    = string
  default = "rate(1 day)"
}
variable "guardrail_policy_json" {
  type        = string
  description = "Guardrail policy (JSON) the app/runtime enforces (PII, jailbreak, toxicity, etc.)."
  default     = "{\"pii\":\"redact\",\"jailbreak\":\"block\",\"toxicity\":\"block\",\"max_output_tokens\":2048}"
}
variable "enable_bedrock_guardrail" {
  type        = bool
  description = "Create an Amazon Bedrock Guardrail (Claude path). Off by default."
  default     = false
}
variable "reserved_concurrency" {
  type    = number
  default = 2
}
variable "log_retention_days" {
  type    = number
  default = 365
}
variable "tags" {
  type    = map(string)
  default = {}
}
