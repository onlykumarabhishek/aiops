variable "name_prefix" {
  type = string
}

variable "sns_topic_arn" {
  type        = string
  description = "SNS topic for cost anomaly and budget alerts. Topic policy must allow costalerts.amazonaws.com to publish."
}

variable "impact_threshold" {
  type        = number
  description = "Absolute USD impact above which a cost anomaly is reported."
  default     = 100
}

variable "monthly_budget" {
  type        = number
  description = "Monthly budget in USD for the in-scope workload. Set to 0 to disable."
  default     = 0
}

variable "tags" {
  type    = map(string)
  default = {}
}
