variable "name_prefix" { type = string }
variable "documents_dir" { type = string }
variable "approval_topic_arn" { type = string }
variable "permissions_boundary_arn" {
  type    = string
  default = null
}
variable "default_model_tier" {
  type    = string
  default = "balanced"
}
variable "tags" {
  type    = map(string)
  default = {}
}
