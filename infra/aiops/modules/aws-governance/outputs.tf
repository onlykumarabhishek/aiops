output "kill_switch_param" {
  description = "SSM parameter name for the automation kill switch."
  value       = aws_ssm_parameter.kill_switch.name
}

output "boundary_arn" {
  description = "Permissions boundary policy ARN for AIOps roles."
  value       = aws_iam_policy.boundary.arn
}
