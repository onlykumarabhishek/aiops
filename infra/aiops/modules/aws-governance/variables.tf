variable "name_prefix" {
  type        = string
  description = "Prefix for governance resource names."
}

variable "automation_enabled" {
  type        = bool
  description = "Initial state of the auto-remediation kill switch."
  default     = true
}

variable "tags" {
  type    = map(string)
  default = {}
}
