variable "name_prefix" { type = string }
variable "provider_name" { type = string }
variable "source_dir" { type = string }
variable "rca_mode" {
  type    = string
  default = "bedrock"
  validation {
    condition     = contains(["bedrock", "mcp"], var.rca_mode)
    error_message = "rca_mode must be 'bedrock' or 'mcp'."
  }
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
variable "kill_switch_param" { type = string }
variable "notify_topic_arn" {
  type    = string
  default = ""
}
variable "remediation_document_name" {
  type    = string
  default = ""
}
variable "automation_role_arn" {
  type    = string
  default = ""
}
variable "approval_topic_arn" {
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
variable "kms_key_arn" {
  type    = string
  default = ""
}
variable "reserved_concurrency" {
  type    = number
  default = 3
}
variable "log_retention_days" {
  type    = number
  default = 365
}
variable "tags" {
  type    = map(string)
  default = {}
}
