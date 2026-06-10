output "automation_role_arn" {
  value = aws_iam_role.automation.arn
}

output "document_name" {
  value = aws_ssm_document.restart_service.name
}
