output "alarm_names" {
  description = "Alarm names that should trigger the RCA pipeline."
  value = [
    aws_cloudwatch_metric_alarm.latency_slo.alarm_name,
    aws_cloudwatch_metric_alarm.error_surge.alarm_name,
    aws_cloudwatch_metric_alarm.latency_anomaly.alarm_name,
  ]
}

output "dashboard_name" {
  value = aws_cloudwatch_dashboard.this.dashboard_name
}
