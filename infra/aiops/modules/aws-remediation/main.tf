# Least-privilege execution role assumed by SSM Automation during remediation.
resource "aws_iam_role" "automation" {
  name                 = "${var.name_prefix}-remediation-exec"
  permissions_boundary = var.permissions_boundary_arn

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "ssm.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })

  tags = var.tags
}

data "aws_iam_policy_document" "automation" {
  # Remediation actions are scoped to resources carrying the pilot's tag.
  statement {
    sid       = "EcsRemediation"
    effect    = "Allow"
    actions   = ["ecs:UpdateService", "ecs:DescribeServices"]
    resources = ["*"]

    condition {
      test     = "StringEquals"
      variable = "aws:ResourceTag/${var.scope_tag_key}"
      values   = [var.scope_tag_value]
    }
  }

  statement {
    sid       = "ApprovalNotify"
    effect    = "Allow"
    actions   = ["sns:Publish"]
    resources = [var.approval_topic_arn]
  }
}

resource "aws_iam_role_policy" "automation" {
  name   = "remediation-policy"
  role   = aws_iam_role.automation.id
  policy = data.aws_iam_policy_document.automation.json
}

# SSM Automation runbook. The document embeds an aws:approve (human-in-the-loop) step.
resource "aws_ssm_document" "restart_service" {
  name            = var.document_name
  document_type   = "Automation"
  document_format = "YAML"
  content         = file("${var.documents_dir}/restart-ecs-service.yml")
  tags            = var.tags
}
