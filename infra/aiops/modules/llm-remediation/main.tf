data "aws_region" "current" {}
data "aws_caller_identity" "current" {}

resource "aws_iam_role" "automation" {
  name                 = "${var.name_prefix}-llm-remediation"
  permissions_boundary = var.permissions_boundary_arn
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "ssm.amazonaws.com" }, Action = "sts:AssumeRole" }]
  })
  tags = var.tags
}

data "aws_iam_policy_document" "automation" {
  statement {
    sid       = "UpdateAppConfig"
    effect    = "Allow"
    actions   = ["ssm:PutParameter"]
    resources = ["arn:aws:ssm:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:parameter/${var.name_prefix}/llmops/*"]
  }
  statement {
    sid       = "Notify"
    effect    = "Allow"
    actions   = ["sns:Publish"]
    resources = [var.approval_topic_arn]
  }
}

resource "aws_iam_role_policy" "automation" {
  name   = "llm-remediation-policy"
  role   = aws_iam_role.automation.id
  policy = data.aws_iam_policy_document.automation.json
}

resource "aws_ssm_document" "remediation" {
  name            = "${var.name_prefix}-llm-remediation"
  document_type   = "Automation"
  document_format = "YAML"
  content         = file("${var.documents_dir}/llm-remediation.yml")
  tags            = var.tags
}

# App-read configuration the runbook updates after approval (runtime-managed values).
resource "aws_ssm_parameter" "model_tier" {
  #checkov:skip=CKV2_AWS_34:Non-sensitive runtime config (model tier)
  name      = "/${var.name_prefix}/llmops/model_tier"
  type      = "String"
  value     = var.default_model_tier
  overwrite = true
  tags      = var.tags
  lifecycle {
    ignore_changes = [value]
  }
}

resource "aws_ssm_parameter" "cache_enabled" {
  #checkov:skip=CKV2_AWS_34:Non-sensitive runtime config (semantic cache flag)
  name      = "/${var.name_prefix}/llmops/cache_enabled"
  type      = "String"
  value     = "false"
  overwrite = true
  tags      = var.tags
  lifecycle {
    ignore_changes = [value]
  }
}

resource "aws_ssm_parameter" "route_throttle" {
  #checkov:skip=CKV2_AWS_34:Non-sensitive runtime config (route throttle)
  name      = "/${var.name_prefix}/llmops/route_throttle"
  type      = "String"
  value     = "off"
  overwrite = true
  tags      = var.tags
  lifecycle {
    ignore_changes = [value]
  }
}
