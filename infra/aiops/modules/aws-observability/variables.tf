variable "name_prefix" { type = string }
variable "workload" {
  type        = string
  description = "Human-readable workload name."
}
variable "app_namespace" {
  type        = string
  description = "CloudWatch namespace emitting the workload metrics (e.g. Application Signals 'ApplicationSignals')."
  default     = "ApplicationSignals"
}
variable "latency_metric_name" {
  type        = string
  description = "Latency metric (Application Signals 'Latency' is in milliseconds)."
  default     = "Latency"
}
variable "error_metric_name" {
  type    = string
  default = "Fault"
}
variable "metric_dimensions" {
  type        = map(string)
  description = "Dimensions identifying the workload metric (e.g. { Service = \"checkout-orders\" })."
  default     = {}
}
variable "latency_slo_ms" {
  type        = number
  description = "Latency SLO threshold in the metric's native unit (ms for Application Signals 'Latency')."
  default     = 800
}
variable "error_count_threshold" {
  type    = number
  default = 10
}
variable "anomaly_band_stddev" {
  type        = number
  description = "Width of the anomaly detection band in standard deviations."
  default     = 2
}
variable "sns_topic_arn" {
  type    = string
  default = ""
}
variable "enable_devops_guru" {
  type    = bool
  default = true
}
variable "scope_tag_value" {
  type        = string
  description = "Tag value DevOps Guru uses to scope analysed resources (the boundary tag KEY is 'Devops-guru-<name_prefix>')."
  default     = "aiops-pilot"
}
variable "tags" {
  type    = map(string)
  default = {}
}
