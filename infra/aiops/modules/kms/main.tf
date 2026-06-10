data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

data "aws_iam_policy_document" "key" {
  # A KMS key policy is attached to the key itself, so it must use resources = ["*"]
  # and grant the account root the standard management actions (AWS-recommended default).
  #checkov:skip=CKV_AWS_356:KMS key policy is scoped to its own key; "*" is required
  #checkov:skip=CKV_AWS_109:Root key administration is the AWS default for CMKs
  #checkov:skip=CKV_AWS_111:Root key administration is the AWS default for CMKs
  # Account root retains control so the key stays manageable and IAM policies can grant use.
  statement {
    sid       = "EnableRootAndIam"
    effect    = "Allow"
    actions   = ["kms:*"]
    resources = ["*"]
    principals {
      type        = "AWS"
      identifiers = ["arn:aws:iam::${data.aws_caller_identity.current.account_id}:root"]
    }
  }

  # CloudWatch Logs service can use the key to encrypt log groups in this account/region.
  statement {
    sid       = "AllowCloudWatchLogs"
    effect    = "Allow"
    actions   = ["kms:Encrypt", "kms:Decrypt", "kms:ReEncrypt*", "kms:GenerateDataKey*", "kms:DescribeKey"]
    resources = ["*"]
    principals {
      type        = "Service"
      identifiers = ["logs.${data.aws_region.current.name}.amazonaws.com"]
    }
    condition {
      test     = "ArnLike"
      variable = "kms:EncryptionContext:aws:logs:arn"
      values   = ["arn:aws:logs:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:log-group:*"]
    }
  }

  # Service principals that publish to a CMK-encrypted SNS topic need to use the key.
  dynamic "statement" {
    for_each = length(var.service_publishers) > 0 ? [1] : []
    content {
      sid       = "AllowSnsPublishers"
      effect    = "Allow"
      actions   = ["kms:Decrypt", "kms:GenerateDataKey*"]
      resources = ["*"]
      principals {
        type        = "Service"
        identifiers = var.service_publishers
      }
    }
  }
}

resource "aws_kms_key" "this" {
  description             = "AIOps platform CMK (${var.name_prefix})"
  enable_key_rotation     = true
  deletion_window_in_days = var.deletion_window_in_days
  policy                  = data.aws_iam_policy_document.key.json
  tags                    = var.tags
}

resource "aws_kms_alias" "this" {
  name          = "alias/${var.name_prefix}-aiops"
  target_key_id = aws_kms_key.this.key_id
}
