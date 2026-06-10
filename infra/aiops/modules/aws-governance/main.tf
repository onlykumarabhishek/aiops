data "aws_region" "current" {}

# Master kill switch for all auto-remediation. Operators may flip this at runtime;
# Terraform will not revert manual changes (see lifecycle.ignore_changes).
resource "aws_ssm_parameter" "kill_switch" {
  #checkov:skip=CKV2_AWS_34:Non-sensitive operational flag (enabled|disabled)
  name        = "/${var.name_prefix}/automation/enabled"
  description = "AIOps automation master switch. Set to 'disabled' to stop all auto-remediation."
  type        = "String" # non-sensitive operational flag (enabled|disabled)
  value       = var.automation_enabled ? "enabled" : "disabled"
  tags        = var.tags

  lifecycle {
    ignore_changes = [value]
  }
}

# Permissions boundary applied to every AIOps role: region-locked ceiling that blocks
# privilege escalation but DELIBERATELY still permits iam:PassRole (needed so the RCA
# Lambda can hand the scoped automation role to SSM).
data "aws_iam_policy_document" "boundary" {
  # A permissions boundary is a region-locked CEILING, not a grant; the actual role
  # policies attached to each role are least-privilege. The broad allow is intentional.
  #checkov:skip=CKV_AWS_1:Permissions boundary ceiling, not an identity grant
  #checkov:skip=CKV_AWS_49:Boundary caps with * within region by design
  #checkov:skip=CKV2_AWS_40:Boundary must allow broad actions to function as a ceiling
  statement {
    sid       = "AllowWithinRegion"
    effect    = "Allow"
    actions   = ["*"]
    resources = ["*"]

    condition {
      test     = "StringEquals"
      variable = "aws:RequestedRegion"
      values   = [data.aws_region.current.name]
    }
  }

  statement {
    sid    = "DenyPrivilegeEscalation"
    effect = "Deny"
    actions = [
      "iam:CreateUser",
      "iam:CreateRole",
      "iam:CreateAccessKey",
      "iam:CreateLoginProfile",
      "iam:UpdateLoginProfile",
      "iam:AttachUserPolicy",
      "iam:AttachRolePolicy",
      "iam:PutUserPolicy",
      "iam:PutRolePolicy",
      "iam:CreatePolicyVersion",
      "iam:SetDefaultPolicyVersion",
      "iam:UpdateAssumeRolePolicy",
      "iam:DeleteRolePermissionsBoundary",
      "iam:DeleteUserPermissionsBoundary",
      "organizations:*",
      "account:*",
      "aws-portal:*",
    ]
    resources = ["*"]
  }
}

resource "aws_iam_policy" "boundary" {
  name        = "${var.name_prefix}-aiops-boundary"
  description = "Permissions boundary for AIOps roles (region-locked, blocks escalation, allows PassRole)."
  policy      = data.aws_iam_policy_document.boundary.json
  tags        = var.tags
}
