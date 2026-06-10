data "aws_region" "current" {}
data "aws_caller_identity" "current" {}

data "archive_file" "lambda" {
  type        = "zip"
  source_dir  = var.source_dir
  output_path = "${path.module}/.build/llm_eval.zip"
}

resource "aws_sqs_queue" "dlq" {
  name                      = "${var.name_prefix}-eval-dlq"
  message_retention_seconds = 1209600
  kms_master_key_id         = var.kms_key_arn == "" ? null : var.kms_key_arn
  sqs_managed_sse_enabled   = var.kms_key_arn == "" ? true : null
  tags                      = var.tags
}

data "aws_iam_policy_document" "lambda" {
  #checkov:skip=CKV_AWS_356:cloudwatch:PutMetricData is not resource-scopable
  statement {
    sid       = "Metrics"
    effect    = "Allow"
    actions   = ["cloudwatch:PutMetricData"]
    resources = ["*"]
  }
  statement {
    sid       = "Params"
    effect    = "Allow"
    actions   = ["ssm:GetParameter", "ssm:PutParameter"]
    resources = ["arn:aws:ssm:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:parameter/${var.name_prefix}/llmops/*"]
  }
  statement {
    sid       = "DeadLetter"
    effect    = "Allow"
    actions   = ["sqs:SendMessage"]
    resources = [aws_sqs_queue.dlq.arn]
  }
  dynamic "statement" {
    for_each = var.sns_topic_arn == "" ? [] : [var.sns_topic_arn]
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
}

resource "aws_iam_role" "lambda" {
  name = "${var.name_prefix}-eval-lambda"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "lambda.amazonaws.com" }, Action = "sts:AssumeRole" }]
  })
  tags = var.tags
}

resource "aws_iam_role_policy" "lambda" {
  name   = "eval-policy"
  role   = aws_iam_role.lambda.id
  policy = data.aws_iam_policy_document.lambda.json
}

resource "aws_iam_role_policy_attachment" "basic" {
  role       = aws_iam_role.lambda.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_cloudwatch_log_group" "lambda" {
  name              = "/aws/lambda/${var.name_prefix}-eval"
  retention_in_days = var.log_retention_days
  kms_key_id        = var.kms_key_arn == "" ? null : var.kms_key_arn
  tags              = var.tags
}

resource "aws_lambda_function" "eval" {
  #checkov:skip=CKV_AWS_272:Code signing optional; enable with a Signer profile in production
  #checkov:skip=CKV_AWS_117:No VPC needed; the grader calls this with results
  function_name                  = "${var.name_prefix}-eval"
  role                           = aws_iam_role.lambda.arn
  runtime                        = "python3.12"
  handler                        = "handler.lambda_handler"
  filename                       = data.archive_file.lambda.output_path
  source_code_hash               = data.archive_file.lambda.output_base64sha256
  timeout                        = 60
  memory_size                    = 256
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
      METRIC_NAMESPACE     = var.metric_namespace
      EVAL_THRESHOLD_PARAM = var.eval_threshold_param
      PROMOTION_PARAM      = "/${var.name_prefix}/llmops/promotion_allowed"
      SNS_TOPIC_ARN        = var.sns_topic_arn
      PROVIDER             = var.provider_name
    }
  }

  depends_on = [aws_cloudwatch_log_group.lambda]
  tags       = var.tags
}

# Promotion decision the CI pipeline reads before shipping a prompt/model change.
resource "aws_ssm_parameter" "promotion" {
  #checkov:skip=CKV2_AWS_34:Non-sensitive operational flag (true|false)
  name      = "/${var.name_prefix}/llmops/promotion_allowed"
  type      = "String"
  value     = "false"
  overwrite = true
  tags      = var.tags
  lifecycle {
    ignore_changes = [value]
  }
}

# Guardrail policy enforced by the app/runtime (PII, jailbreak, toxicity ...).
resource "aws_ssm_parameter" "guardrail_policy" {
  #checkov:skip=CKV2_AWS_34:Non-sensitive guardrail configuration
  name  = "/${var.name_prefix}/llmops/guardrail_policy"
  type  = "String"
  value = var.guardrail_policy_json
  tags  = var.tags
}

# Periodic eval run (a real grader can also invoke the Lambda on each change).
resource "aws_cloudwatch_event_rule" "schedule" {
  name                = "${var.name_prefix}-eval-schedule"
  schedule_expression = var.schedule_expression
  tags                = var.tags
}

resource "aws_cloudwatch_event_target" "schedule" {
  rule      = aws_cloudwatch_event_rule.schedule.name
  target_id = "eval-lambda"
  arn       = aws_lambda_function.eval.arn
}

resource "aws_lambda_permission" "schedule" {
  statement_id  = "AllowEventBridge"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.eval.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.schedule.arn
}

# Alarm when the eval pass-rate drops below target.
resource "aws_cloudwatch_metric_alarm" "eval_pass_rate" {
  alarm_name          = "${var.name_prefix}-eval-pass-rate-low"
  alarm_description   = "LLM eval pass-rate below threshold for ${var.provider_name}"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = 1
  threshold           = var.eval_pass_threshold * 100
  namespace           = var.metric_namespace
  metric_name         = "EvalPassRate"
  period              = 86400
  statistic           = "Minimum"
  treat_missing_data  = "notBreaching"
  alarm_actions       = var.sns_topic_arn == "" ? [] : [var.sns_topic_arn]
  tags                = var.tags
}

# Optional Amazon Bedrock Guardrail (Claude path). Off by default.
resource "aws_bedrock_guardrail" "this" {
  count                     = var.enable_bedrock_guardrail ? 1 : 0
  name                      = "${var.name_prefix}-guardrail"
  blocked_input_messaging   = "This request was blocked by guardrails."
  blocked_outputs_messaging = "This response was blocked by guardrails."
  description               = "AIOps LLMOps guardrail"

  content_policy_config {
    filters_config {
      input_strength  = "HIGH"
      output_strength = "HIGH"
      type            = "HATE"
    }
    filters_config {
      input_strength  = "HIGH"
      output_strength = "HIGH"
      type            = "PROMPT_ATTACK"
    }
  }

  tags = var.tags
}
