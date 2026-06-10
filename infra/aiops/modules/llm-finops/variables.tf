variable "name_prefix" { type = string }
variable "metric_namespace" { type = string }
variable "sns_topic_arn" {
  type    = string
  default = ""
}
variable "monthly_budget" {
  type    = number
  default = 0
}
variable "daily_spend_cap_usd" {
  type        = number
  description = "Daily token/inference spend cap (USD). 0 disables the cap alarm."
  default     = 0
}
variable "tags" {
  type    = map(string)
  default = {}
}
