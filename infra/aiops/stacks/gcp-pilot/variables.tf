variable "project_id" { type = string }
variable "region" {
  type    = string
  default = "europe-west1"
}
variable "name" {
  type    = string
  default = "aiops-pilot"
}
variable "notification_emails" {
  type    = list(string)
  default = []
}
variable "error_count_threshold" {
  type    = number
  default = 10
}
variable "monthly_budget" {
  type    = number
  default = 0
}
variable "billing_account" {
  type    = string
  default = ""
}

variable "rca_mode" {
  type    = string
  default = "vertex"
}

variable "mcp_endpoint" {
  type    = string
  default = ""
}

variable "labels" {
  type    = map(string)
  default = {}
}
