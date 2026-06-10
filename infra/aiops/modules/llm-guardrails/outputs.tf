output "guardrail_id" { value = try(aws_bedrock_guardrail.this[0].guardrail_id, "") }
output "guardrail_arn" { value = try(aws_bedrock_guardrail.this[0].guardrail_arn, "") }
output "thresholds_param" { value = aws_ssm_parameter.thresholds.name }
