variable "name_prefix" { type = string }
variable "location" { type = string }
variable "resource_group_name" { type = string }
variable "rca_mode" {
  type    = string
  default = "azure_openai"
}
variable "mcp_endpoint" {
  type    = string
  default = ""
}
variable "runbook_file" { type = string }
variable "webhook_expiry" {
  type        = string
  description = "RFC3339 expiry for the runbook webhook."
  default     = "2027-01-01T00:00:00Z"
}
variable "tags" {
  type    = map(string)
  default = {}
}

variable "azure_openai_endpoint" {
  type    = string
  default = ""
}
variable "azure_openai_deployment" {
  type    = string
  default = "gpt-4o"
}
variable "azure_openai_api_version" {
  type    = string
  default = "2024-06-01"
}
variable "azure_openai_resource_id" {
  type        = string
  description = "Resource ID of the client's Azure OpenAI account; if set, grants the Function's identity the OpenAI User role."
  default     = ""
}
