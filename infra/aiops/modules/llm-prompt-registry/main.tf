# Versioned prompt registry. CI writes candidate versions; the eval gate's promotion flag controls
# which one becomes active. The app reads active_prompt_version.
resource "aws_dynamodb_table" "prompts" {
  name         = "${var.name_prefix}-prompt-registry"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "prompt_id"
  range_key    = "version"

  attribute {
    name = "prompt_id"
    type = "S"
  }
  attribute {
    name = "version"
    type = "S"
  }

  point_in_time_recovery {
    enabled = true
  }

  server_side_encryption {
    enabled     = true
    kms_key_arn = var.kms_key_arn == "" ? null : var.kms_key_arn
  }

  tags = var.tags
}

resource "aws_ssm_parameter" "active_version" {
  #checkov:skip=CKV2_AWS_34:Non-sensitive pointer to the promoted prompt version
  name      = "/${var.name_prefix}/llmops/active_prompt_version"
  type      = "String"
  value     = var.initial_version
  overwrite = true
  tags      = var.tags
  lifecycle {
    ignore_changes = [value]
  }
}
