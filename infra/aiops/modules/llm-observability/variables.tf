variable "name_prefix" { type = string }
variable "provider_name" {
  type        = string
  description = "GenAI provider label: 'claude' or 'openai'."
}
variable "workload" {
  type    = string
  default = "genai-app"
}
variable "region" { type = string }
variable "log_group_name" {
  type        = string
  description = "Log group the application emits LLM telemetry (EMF/JSON) to."
}
variable "metric_namespace" {
  type    = string
  default = "AIOps/LLM"
}
variable "sns_topic_arn" {
  type    = string
  default = ""
}
variable "latency_slo_ms" {
  type    = number
  default = 4000
}
variable "error_threshold" {
  type    = number
  default = 5
}
variable "eval_pass_threshold" {
  type        = number
  description = "Minimum eval pass-rate (0-1) required to promote a prompt/model change."
  default     = 0.9
}
variable "guardrail_mode" {
  type    = string
  default = "enforce"
}
variable "log_retention_days" {
  type    = number
  default = 365
}
variable "kms_key_arn" {
  type        = string
  description = "CMK ARN for log-group encryption. Empty uses AWS-managed keys."
  default     = ""
}
variable "tags" {
  type    = map(string)
  default = {}
}
