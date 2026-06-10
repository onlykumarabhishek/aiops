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
  type        = string
  description = "Human-readable name of the in-scope workload."
  default     = "checkout-orders"
}

# --- Observability (defaults target AWS Application Signals; 'Latency' is in milliseconds) ---
variable "app_namespace" {
  type        = string
  description = "CloudWatch namespace emitting the workload metrics."
  default     = "ApplicationSignals"
}

variable "latency_metric_name" {
  type    = string
  default = "Latency"
}

variable "error_metric_name" {
  type    = string
  default = "Fault"
}

variable "metric_dimensions" {
  type        = map(string)
  description = "Dimensions identifying the workload metric (e.g. { Service = \"checkout-orders\" })."
  default     = {}
}

variable "latency_slo_ms" {
  type        = number
  description = "Latency SLO in the metric's native unit (ms for Application Signals 'Latency')."
  default     = 800
}

variable "error_count_threshold" {
  type    = number
  default = 10
}

variable "enable_devops_guru" {
  type    = bool
  default = true
}

# --- Governance / scope ---
variable "scope_tag_key" {
  type    = string
  default = "aiops:pilot"
}

variable "scope_tag_value" {
  type    = string
  default = "aiops-pilot"
}

variable "automation_enabled" {
  type    = bool
  default = true
}

# --- Agentic RCA ---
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

variable "auto_remediate" {
  type        = bool
  description = "Allow the RCA Lambda to start the approval-gated runbook (still needs human approval)."
  default     = false
}

variable "approver_arns" {
  type        = list(string)
  description = "IAM principals allowed to approve remediation (required if auto_remediate = true)."
  default     = []
}

# --- Notifications / FinOps ---
variable "notification_emails" {
  type    = list(string)
  default = []
}

variable "monthly_budget" {
  type    = number
  default = 0
}

variable "cost_impact_threshold" {
  type    = number
  default = 100
}

variable "tags" {
  type    = map(string)
  default = {}
}

# --- Encryption / network hardening ---
variable "create_kms_key" {
  type        = bool
  description = "Create a CMK for SNS/logs/Lambda/DLQ encryption. Set false to use kms_key_arn or AWS-managed keys."
  default     = true
}

variable "kms_key_arn" {
  type        = string
  description = "Bring-your-own CMK ARN. If set, it is used instead of creating one."
  default     = ""
}

variable "vpc_subnet_ids" {
  type        = list(string)
  description = "Private subnets to run the RCA Lambda in (optional)."
  default     = []
}

variable "vpc_security_group_ids" {
  type    = list(string)
  default = []
}
