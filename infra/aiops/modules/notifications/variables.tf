variable "name" {
  type        = string
  description = "SNS topic name."
}

variable "email_subscriptions" {
  type        = list(string)
  description = "Email addresses to subscribe to the topic."
  default     = []
}

variable "allow_publish_services" {
  type        = list(string)
  description = "AWS service principals allowed to publish to the topic."
  default = [
    "cloudwatch.amazonaws.com",
    "costalerts.amazonaws.com",
    "budgets.amazonaws.com",
    "devops-guru.amazonaws.com",
  ]
}

variable "kms_master_key_id" {
  type        = string
  description = "KMS key id/ARN for SNS server-side encryption. Empty uses no CMK (AWS-managed). Set for production."
  default     = ""
}

variable "tags" {
  type    = map(string)
  default = {}
}
