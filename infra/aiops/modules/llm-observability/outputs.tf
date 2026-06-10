output "dashboard_name" { value = aws_cloudwatch_dashboard.this.dashboard_name }
output "log_group_name" { value = aws_cloudwatch_log_group.llm.name }
