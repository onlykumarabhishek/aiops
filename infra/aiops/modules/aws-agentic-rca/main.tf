data "aws_region" "current" {}
data "aws_caller_identity" "current" {}

data "archive_file" "lambda" {
  type        = "zip"
  source_dir  = var.source_dir
  output_path = "${path.module}/.build/agentic_rca.zip"
}

# Encrypted dead-letter queue for asynchronous invocation failures.
resource "aws_sqs_queue" "dlq" {
  name                      = "${var.name_prefix}-rca-dlq"
  message_retention_seconds = 1209600 # 14 days
  kms_master_key_id         = var.kms_key_arn == "" ? null : var.kms_key_arn
  sqs_managed_sse_enabled   = var.kms_key_arn == "" ? true : null
  tags                      = var.tags
}

data "aws_iam_policy_document" "lambda" {
  #checkov:skip=CKV_AWS_356:Read-only describe/get APIs (GetMetricData, X-Ray, etc.) are not resource-scopable in IAM
  statement {
    sid    = "Observe"
    effect = "Allow"
    actions = [
      "cloudwatch:GetMetricData",
      "cloudwatch:DescribeAlarms",
      "cloudwatch:DescribeAlarmHistory",
      "logs:FilterLogEvents",
      "logs:StartQuery",
      "logs:GetQueryResults",
      "xray:GetTraceSummaries",
      "xray:BatchGetTraces",
    ]
    resources = ["*"]
  }

  statement {
    sid = "XRayWrite"
    actions = [
      "xray:PutTraceSegments",
      "xray:PutTelemetryRecords",
      "xray:GetSamplingRules",
      "xray:GetSamplingTargets",
    ]
    resources = ["*"]
  }

  statement {
    sid       = "Reason"
    effect    = "Allow"
    actions   = ["bedrock:InvokeModel"]
    resources = ["arn:aws:bedrock:${data.aws_region.current.name}::foundation-model/${var.bedrock_model_id}"]
  }

  statement {
    sid       = "KillSwitch"
    effect    = "Allow"
    actions   = ["ssm:GetParameter"]
    resources = ["arn:aws:ssm:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:parameter/${var.name_prefix}/automation/*"]
  }

  statement {
    sid       = "OpsItems"
    effect    = "Allow"
    actions   = ["ssm:CreateOpsItem"]
    resources = ["*"]
  }

  statement {
    sid       = "StartApprovedRemediation"
    effect    = "Allow"
    actions   = ["ssm:StartAutomationExecution"]
    resources = ["arn:aws:ssm:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:automation-definition/${var.remediation_document_name}:*"]
  }

  statement {
    sid       = "PassAutomationRole"
    effect    = "Allow"
    actions   = ["iam:PassRole"]
    resources = [var.automation_role_arn]
    condition {
      test     = "StringEquals"
      variable = "iam:PassedToService"
      values   = ["ssm.amazonaws.com"]
    }
  }

  statement {
    sid       = "Notify"
    effect    = "Allow"
    actions   = ["sns:Publish"]
    resources = var.notify_topic_arns
  }

  statement {
    sid       = "DeadLetter"
    effect    = "Allow"
    actions   = ["sqs:SendMessage"]
    resources = [aws_sqs_queue.dlq.arn]
  }

  dynamic "statement" {
    for_each = var.kms_key_arn == "" ? [] : [var.kms_key_arn]
    content {
      sid       = "UseCmk"
      effect    = "Allow"
      actions   = ["kms:Decrypt", "kms:GenerateDataKey"]
      resources = [statement.value]
    }
  }

  dynamic "statement" {
    for_each = var.mcp_secret_arn == "" ? [] : [var.mcp_secret_arn]
    content {
      sid       = "McpSecret"
      effect    = "Allow"
      actions   = ["secretsmanager:GetSecretValue"]
      resources = [statement.value]
    }
  }
}

resource "aws_iam_role" "lambda" {
  name                 = "${var.name_prefix}-rca-lambda"
  permissions_boundary = var.permissions_boundary_arn

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })

  tags = var.tags
}

resource "aws_iam_role_policy" "lambda" {
  name   = "rca-policy"
  role   = aws_iam_role.lambda.id
  policy = data.aws_iam_policy_document.lambda.json
}

resource "aws_iam_role_policy_attachment" "basic" {
  role       = aws_iam_role.lambda.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_iam_role_policy_attachment" "vpc" {
  count      = length(var.vpc_subnet_ids) > 0 ? 1 : 0
  role       = aws_iam_role.lambda.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaVPCAccessExecutionRole"
}

resource "aws_cloudwatch_log_group" "lambda" {
  name              = "/aws/lambda/${var.name_prefix}-rca"
  retention_in_days = var.log_retention_days
  kms_key_id        = var.kms_key_arn == "" ? null : var.kms_key_arn
  tags              = var.tags
}

resource "aws_lambda_function" "rca" {
  #checkov:skip=CKV_AWS_272:Code signing is optional supply-chain hardening; enable with a Signer profile in production
  #checkov:skip=CKV_AWS_117:Serverless by default; set vpc_subnet_ids to run inside a VPC for private workloads
  function_name                  = "${var.name_prefix}-rca"
  role                           = aws_iam_role.lambda.arn
  runtime                        = "python3.12"
  handler                        = "handler.lambda_handler"
  filename                       = data.archive_file.lambda.output_path
  source_code_hash               = data.archive_file.lambda.output_base64sha256
  timeout                        = 120
  memory_size                    = 512
  reserved_concurrent_executions = var.reserved_concurrency
  kms_key_arn                    = var.kms_key_arn == "" ? null : var.kms_key_arn

  tracing_config {
    mode = "Active"
  }

  dead_letter_config {
    target_arn = aws_sqs_queue.dlq.arn
  }

  dynamic "vpc_config" {
    for_each = length(var.vpc_subnet_ids) > 0 ? [1] : []
    content {
      subnet_ids         = var.vpc_subnet_ids
      security_group_ids = var.vpc_security_group_ids
    }
  }

  environment {
    variables = {
      RCA_MODE             = var.rca_mode
      BEDROCK_MODEL_ID     = var.bedrock_model_id
      MCP_ENDPOINT         = var.mcp_endpoint
      MCP_SECRET_ARN       = var.mcp_secret_arn
      KILL_SWITCH_PARAM    = "/${var.name_prefix}/automation/enabled"
      REMEDIATION_DOCUMENT = var.remediation_document_name
      AUTOMATION_ROLE_ARN  = var.automation_role_arn
      APPROVAL_TOPIC_ARN   = var.approval_topic_arn
      APPROVER_ARNS        = join(",", var.approver_arns)
      NOTIFY_TOPIC_ARN     = length(var.notify_topic_arns) > 0 ? var.notify_topic_arns[0] : ""
      AUTO_REMEDIATE       = tostring(var.auto_remediate)
      CONFIDENCE_THRESHOLD = tostring(var.confidence_threshold)
      LOG_LEVEL            = var.log_level
    }
  }

  depends_on = [aws_cloudwatch_log_group.lambda]
  tags       = var.tags
}
