variable "name_prefix" { type = string }
variable "source_dir" {
  type        = string
  description = "Path to the agentic_rca Lambda source directory."
}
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
variable "remediation_document_name" { type = string }
variable "automation_role_arn" { type = string }
variable "approval_topic_arn" { type = string }
variable "approver_arns" {
  type    = list(string)
  default = []
}
variable "notify_topic_arns" {
  type    = list(string)
  default = []
}
variable "auto_remediate" {
  type    = bool
  default = false
}
variable "confidence_threshold" {
  type    = number
  default = 0.7
}
variable "kms_key_arn" {
  type        = string
  description = "CMK ARN for encrypting the Lambda env vars, log group and DLQ. Empty uses AWS-managed keys."
  default     = ""
}
variable "vpc_subnet_ids" {
  type        = list(string)
  description = "Private subnet IDs to run the Lambda in. Empty = no VPC (default)."
  default     = []
}
variable "vpc_security_group_ids" {
  type    = list(string)
  default = []
}
variable "reserved_concurrency" {
  type    = number
  default = 5
}
variable "permissions_boundary_arn" {
  type    = string
  default = null
}
variable "log_retention_days" {
  type    = number
  default = 365
}
variable "log_level" {
  type    = string
  default = "INFO"
}
variable "tags" {
  type    = map(string)
  default = {}
}
