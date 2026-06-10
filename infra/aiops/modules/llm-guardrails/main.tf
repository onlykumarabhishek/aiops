# Claude path: native Amazon Bedrock Guardrail (content filters + PII).
resource "aws_bedrock_guardrail" "this" {
  count                     = var.provider_name == "claude" ? 1 : 0
  name                      = "${var.name_prefix}-guardrail"
  description               = "AIOps LLMOps guardrail for Claude workloads"
  blocked_input_messaging   = "This request was blocked by guardrails."
  blocked_outputs_messaging = "This response was blocked by guardrails."

  content_policy_config {
    filters_config {
      input_strength  = "HIGH"
      output_strength = "HIGH"
      type            = "HATE"
    }
    filters_config {
      input_strength  = "HIGH"
      output_strength = "HIGH"
      type            = "VIOLENCE"
    }
    filters_config {
      input_strength  = "HIGH"
      output_strength = "NONE"
      type            = "PROMPT_ATTACK"
    }
  }

  sensitive_information_policy_config {
    pii_entities_config {
      action = "ANONYMIZE"
      type   = "EMAIL"
    }
    pii_entities_config {
      action = "BLOCK"
      type   = "CREDIT_DEBIT_CARD_NUMBER"
    }
  }

  tags = var.tags
}

resource "aws_bedrock_guardrail_version" "this" {
  count         = var.provider_name == "claude" ? 1 : 0
  guardrail_arn = aws_bedrock_guardrail.this[0].guardrail_arn
  description   = "v1"
}

# OpenAI / Azure path (and a portable record for Claude): thresholds the app/runtime enforces
# via OpenAI moderation or Azure AI Content Safety.
resource "aws_ssm_parameter" "thresholds" {
  #checkov:skip=CKV2_AWS_34:Non-sensitive guardrail thresholds
  name  = "/${var.name_prefix}/llmops/guardrail_thresholds"
  type  = "String"
  value = var.thresholds_json
  tags  = var.tags
}
