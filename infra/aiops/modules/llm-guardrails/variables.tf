variable "name_prefix" { type = string }
variable "provider_name" { type = string }
variable "thresholds_json" {
  type        = string
  description = "Moderation/guardrail thresholds the app enforces (esp. OpenAI: moderation / Azure AI Content Safety)."
  default     = "{\"hate\":\"block\",\"sexual\":\"block\",\"violence\":\"block\",\"self_harm\":\"block\",\"jailbreak\":\"block\",\"pii\":\"redact\"}"
}
variable "tags" {
  type    = map(string)
  default = {}
}
