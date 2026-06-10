# Claude LLMOps — scaffold

Observability for a **Claude-based** GenAI application: cost (token/inference), p95 latency and
error-rate alarms (incl. native cost-anomaly band), a CloudWatch dashboard, and SSM-held eval /
guardrail gates. The app emits JSON/EMF telemetry to the configured log group.

Extend with: an eval harness (CodeBuild/Step Functions) gated on `eval_pass_threshold`, Amazon
Bedrock Guardrails, semantic caching, and the MCP hook so Claude also powers cross-cloud RCA
(`rca_mode = "mcp"` in `aws-pilot`). API keys remain in client custody.
