data "aws_region" "current" {}
data "aws_caller_identity" "current" {}

data "archive_file" "lambda" {
  type        = "zip"
  source_dir  = var.source_dir
  output_path = "${path.module}/.build/llm_rca.zip"
}

resource "aws_sqs_queue" "dlq" {
  name                      = "${var.name_prefix}-llmrca-dlq"
  message_retention_seconds = 1209600
  kms_master_key_id         = var.kms_key_arn == "" ? null : var.kms_key_arn
  sqs_managed_sse_enabled   = var.kms_key_arn == "" ? true : null
  tags                      = var.tags
}

data "aws_iam_policy_document" "lambda" {
  #checkov:skip=CKV_AWS_356:Read-only metric/describe APIs are not resource-scopable
  statement {
    sid       = "Observe"
    effect    = "Allow"
    actions   = ["cloudwatch:GetMetricData", "cloudwatch:DescribeAlarms"]
    resources = ["*"]
  }
  statement {
    sid       = "Reason"
    effect    = "Allow"
    actions   = ["bedrock:InvokeModel"]
    resources = ["arn:aws:bedrock:${data.aws_region.current.name}::foundation-model/${var.bedrock_model_id}"]
  }
  statement {
    sid       = "Params"
    effect    = "Allow"
    actions = ["ssm:GetParameter", "ssm:PutParameter"]
    resources = [
      "arn:aws:ssm:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:parameter/${var.name_prefix}/llmops/*",
      "arn:aws:ssm:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:parameter/${var.name_prefix}/automation/*",
    ]
  }
  statement {
    sid       = "DeadLetter"
    effect    = "Allow"
    actions   = ["sqs:SendMessage"]
    resources = [aws_sqs_queue.dlq.arn]
  }
  dynamic "statement" {
    for_each = var.remediation_document_name == "" ? [] : [1]
    content {
      sid       = "StartRemediation"
      effect    = "Allow"
      actions   = ["ssm:StartAutomationExecution"]
      resources = ["arn:aws:ssm:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:automation-definition/${var.remediation_document_name}:*"]
    }
  }
  dynamic "statement" {
    for_each = var.automation_role_arn == "" ? [] : [var.automation_role_arn]
    content {
      sid       = "PassAutomationRole"
      effect    = "Allow"
      actions   = ["iam:PassRole"]
      resources = [statement.value]
      condition {
        test     = "StringEquals"
        variable = "iam:PassedToService"
        values   = ["ssm.amazonaws.com"]
      }
    }
  }
  dynamic "statement" {
    for_each = var.notify_topic_arn == "" ? [] : [var.notify_topic_arn]
    content {
      sid       = "Notify"
      effect    = "Allow"
      actions   = ["sns:Publish"]
      resources = [statement.value]
    }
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
  name = "${var.name_prefix}-llmrca-lambda"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "lambda.amazonaws.com" }, Action = "sts:AssumeRole" }]
  })
  tags = var.tags
}

resource "aws_iam_role_policy" "lambda" {
  name   = "llmrca-policy"
  role   = aws_iam_role.lambda.id
  policy = data.aws_iam_policy_document.lambda.json
}

resource "aws_iam_role_policy_attachment" "basic" {
  role       = aws_iam_role.lambda.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_cloudwatch_log_group" "lambda" {
  name              = "/aws/lambda/${var.name_prefix}-llmrca"
  retention_in_days = var.log_retention_days
  kms_key_id        = var.kms_key_arn == "" ? null : var.kms_key_arn
  tags              = var.tags
}

resource "aws_lambda_function" "rca" {
  #checkov:skip=CKV_AWS_272:Code signing optional; enable with a Signer profile in production
  #checkov:skip=CKV_AWS_117:No VPC needed; reaches CloudWatch/Bedrock via AWS APIs
  function_name                  = "${var.name_prefix}-llmrca"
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

  environment {
    variables = {
      PROVIDER             = var.provider_name
      RCA_MODE             = var.rca_mode
      BEDROCK_MODEL_ID     = var.bedrock_model_id
      MCP_ENDPOINT         = var.mcp_endpoint
      MCP_SECRET_ARN       = var.mcp_secret_arn
      NAME_PREFIX          = var.name_prefix
      KILL_SWITCH_PARAM    = var.kill_switch_param
      NOTIFY_TOPIC_ARN     = var.notify_topic_arn
      REMEDIATION_DOCUMENT = var.remediation_document_name
      AUTOMATION_ROLE_ARN  = var.automation_role_arn
      APPROVAL_TOPIC_ARN   = var.approval_topic_arn
      APPROVER_ARNS        = join(",", var.approver_arns)
      AUTO_REMEDIATE       = tostring(var.auto_remediate)
      LOG_LEVEL            = "INFO"
    }
  }

  depends_on = [aws_cloudwatch_log_group.lambda]
  tags       = var.tags
}

# Trigger on any LLMOps alarm for this pilot (prefix match).
resource "aws_cloudwatch_event_rule" "alarms" {
  name        = "${var.name_prefix}-llm-alarm-to-rca"
  description = "Route LLMOps alarm state changes to the LLM RCA Lambda."
  event_pattern = jsonencode({
    source        = ["aws.cloudwatch"]
    "detail-type" = ["CloudWatch Alarm State Change"]
    detail = {
      alarmName = [{ prefix = "${var.name_prefix}-" }]
      state     = { value = ["ALARM"] }
    }
  })
  tags = var.tags
}

resource "aws_cloudwatch_event_target" "rca" {
  rule      = aws_cloudwatch_event_rule.alarms.name
  target_id = "llm-rca"
  arn       = aws_lambda_function.rca.arn
}

resource "aws_lambda_permission" "events" {
  statement_id  = "AllowEventBridgeInvoke"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.rca.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.alarms.arn
}
