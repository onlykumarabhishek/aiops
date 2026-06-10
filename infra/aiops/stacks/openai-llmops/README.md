# OpenAI LLMOps — scaffold

Observability for an **OpenAI / Azure OpenAI** GenAI application: cost, latency and error-rate
alarms, dashboard, and SSM-held eval / guardrail gates, via the shared `llm-observability` module.

Extend with: OpenAI Evals-style harness gated on `eval_pass_threshold`, OpenAI moderation / Azure
AI Content Safety guardrails, prompt-caching & model tiering, and the MCP hook so an OpenAI agent
can drive cross-cloud RCA. API keys remain in client custody.
