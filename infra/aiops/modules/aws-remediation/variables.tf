variable "name_prefix" { type = string }
variable "document_name" { type = string }
variable "documents_dir" {
  type        = string
  description = "Path to the directory containing SSM Automation YAML documents."
}
variable "approval_topic_arn" {
  type        = string
  description = "SNS topic used by the aws:approve step to request human approval."
}
variable "scope_tag_key" {
  type    = string
  default = "aiops:pilot"
}
variable "scope_tag_value" {
  type    = string
  default = "aiops-pilot"
}
variable "permissions_boundary_arn" {
  type    = string
  default = null
}
variable "tags" {
  type    = map(string)
  default = {}
}
