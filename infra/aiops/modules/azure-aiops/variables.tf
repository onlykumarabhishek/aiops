variable "name_prefix" { type = string }
variable "workload" {
  type    = string
  default = "workload"
}
variable "location" { type = string }
variable "resource_group_name" { type = string }
variable "resource_group_id" { type = string }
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
variable "budget_start_date" {
  type    = string
  default = "2026-07-01T00:00:00Z"
}
variable "extra_action_group_ids" {
  type    = list(string)
  default = []
}
variable "tags" {
  type    = map(string)
  default = {}
}
