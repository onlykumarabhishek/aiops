output "pubsub_notification_channel_id" {
  value = google_monitoring_notification_channel.pubsub.id
}
output "rca_function_name" {
  value = google_cloudfunctions2_function.rca.name
}
output "remediation_workflow" {
  value = google_workflows_workflow.remediation.name
}
