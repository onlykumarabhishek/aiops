variable "name_prefix" { type = string }
variable "project_id" { type = string }
variable "region" {
  type    = string
  default = "europe-west1"
}
variable "function_source_dir" { type = string }
variable "workflow_file" { type = string }
variable "rca_mode" {
  type    = string
  default = "vertex"
}
variable "gemini_model" {
  type    = string
  default = "gemini-1.5-pro"
}
variable "mcp_endpoint" {
  type    = string
  default = ""
}
variable "labels" {
  type    = map(string)
  default = {}
}
