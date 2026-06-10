variable "name_prefix" { type = string }

variable "service_publishers" {
  type        = list(string)
  description = "Service principals that publish to a CMK-encrypted SNS topic and therefore need key usage."
  default     = []
}

variable "deletion_window_in_days" {
  type    = number
  default = 30
}

variable "tags" {
  type    = map(string)
  default = {}
}
