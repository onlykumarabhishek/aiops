# Reference MCP RCA server

The external agent the AWS agentic RCA Lambda calls when `rca_mode = "mcp"`. It performs the
root-cause reasoning with Claude or OpenAI and returns the shared RCA JSON contract, so the
`AI Ops for Claude` / `AI Ops for OpenAI` offerings can power cross-cloud RCA.

## Contract
```
POST /rca
  { "tool": "rca.analyze", "input": { "alarm_context": { ... } } }
-> { "output": { "summary", "root_cause", "confidence", "severity", "suggested_runbook"? } }
GET /healthz -> { "status": "ok" }
```

## Run
```bash
export PROVIDER=claude ANTHROPIC_API_KEY=sk-...      # or PROVIDER=openai OPENAI_API_KEY=...
export MCP_TOKEN=$(openssl rand -hex 24)             # optional bearer auth
python server.py                                     # or: docker build -t mcp-rca . && docker run -p 8080:8080 ...
```

Then point the AWS pilot at it: `rca_mode = "mcp"`, `mcp_endpoint = "https://<host>/rca"`,
and store the token in a Secrets Manager secret referenced by `mcp_secret_arn`.
Keys stay with you — the server reads them from the environment and never logs them.
