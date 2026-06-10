variable "name_prefix" { type = string }
variable "kms_key_arn" {
  type    = string
  default = ""
}
variable "initial_version" {
  type    = string
  default = "v1"
}
variable "tags" {
  type    = map(string)
  default = {}
}
