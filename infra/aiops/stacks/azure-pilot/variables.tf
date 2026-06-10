variable "subscription_id" { type = string }
variable "location" {
  type    = string
  default = "westeurope"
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
  default = "checkout-orders"
}
variable "notification_emails" {
  type    = list(string)
  default = []
}
variable "latency_slo_ms" {
  type    = number
  default = 800
}
variable "monthly_budget" {
  type    = number
  default = 0
}
variable "rca_mode" {
  type    = string
  default = "azure_openai"
}
variable "mcp_endpoint" {
  type    = string
  default = ""
}
variable "tags" {
  type    = map(string)
  default = {}
}

variable "azure_openai_endpoint" {
  type    = string
  default = ""
}
variable "azure_openai_deployment" {
  type    = string
  default = "gpt-4o"
}
variable "azure_openai_resource_id" {
  type    = string
  default = ""
}
