variable "region" {
  type    = string
  default = "eu-west-1"
}
variable "project" {
  type    = string
  default = "aiops"
}
variable "environment" {
  type    = string
  default = "pilot"
}
variable "workload" {
  type    = string
  default = "openai-app"
}
variable "notification_emails" {
  type    = list(string)
  default = []
}
variable "latency_slo_ms" {
  type    = number
  default = 4000
}
variable "eval_pass_threshold" {
  type    = number
  default = 0.9
}
variable "guardrail_mode" {
  type    = string
  default = "enforce"
}
variable "tags" {
  type    = map(string)
  default = {}
}

variable "create_kms_key" {
  type    = bool
  default = true
}

variable "kms_key_arn" {
  type    = string
  default = ""
}

# --- Extended LLMOps modules ---
variable "automation_enabled" {
  type    = bool
  default = true
}
variable "rca_mode" {
  type    = string
  default = "bedrock"
}
variable "bedrock_model_id" {
  type    = string
  default = "anthropic.claude-3-5-sonnet-20240620-v1:0"
}
variable "mcp_endpoint" {
  type    = string
  default = ""
}
variable "mcp_secret_arn" {
  type    = string
  default = ""
}
variable "approver_arns" {
  type    = list(string)
  default = []
}
variable "auto_remediate" {
  type    = bool
  default = false
}
variable "monthly_budget" {
  type    = number
  default = 0
}
variable "daily_spend_cap_usd" {
  type    = number
  default = 0
}
