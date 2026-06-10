resource "aws_sns_topic" "this" {
  name              = var.name
  kms_master_key_id = var.kms_master_key_id == "" ? null : var.kms_master_key_id
  tags              = var.tags
}

data "aws_iam_policy_document" "topic" {
  count = length(var.allow_publish_services) > 0 ? 1 : 0

  statement {
    sid       = "AllowServicePublish"
    effect    = "Allow"
    actions   = ["sns:Publish"]
    resources = [aws_sns_topic.this.arn]

    principals {
      type        = "Service"
      identifiers = var.allow_publish_services
    }
  }
}

resource "aws_sns_topic_policy" "this" {
  count  = length(var.allow_publish_services) > 0 ? 1 : 0
  arn    = aws_sns_topic.this.arn
  policy = data.aws_iam_policy_document.topic[0].json
}

resource "aws_sns_topic_subscription" "email" {
  for_each  = toset(var.email_subscriptions)
  topic_arn = aws_sns_topic.this.arn
  protocol  = "email"
  endpoint  = each.value
}
