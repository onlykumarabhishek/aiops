output "table_name" { value = aws_dynamodb_table.prompts.name }
output "active_version_param" { value = aws_ssm_parameter.active_version.name }
