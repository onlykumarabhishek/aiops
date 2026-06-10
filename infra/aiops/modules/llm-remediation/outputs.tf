output "document_name" { value = aws_ssm_document.remediation.name }
output "automation_role_arn" { value = aws_iam_role.automation.arn }
