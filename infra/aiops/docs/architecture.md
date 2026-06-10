# AIOps Platform — architecture

![Architecture](architecture.svg)

```mermaid
flowchart TB
  subgraph Clouds["1 · Workloads & telemetry"]
    direction LR
    AWS["AWS<br/>App Signals · CloudWatch<br/>X-Ray · DevOps Guru"]
    AZ["Azure<br/>Azure Monitor · App Insights<br/>Log Analytics (KQL)"]
    GCP["GCP<br/>Cloud Operations<br/>Logging · Trace"]
  end
  Clouds --> Detect["2 · Detection<br/>anomaly alarms + ML insights / SLOs"]
  Detect --> Route["3 · Event routing<br/>EventBridge · Action Groups · Pub/Sub"]
  Route --> RCA["4 · Agentic RCA<br/>Lambda · Function App · Cloud Function"]
  RCA --> Brain{{"Reasoning<br/>Bedrock·Claude / Azure OpenAI / Vertex<br/>— or — external MCP agent"}}
  MCP["MCP RCA server<br/>Claude / OpenAI"] --- Brain
  LLMOps["LLMOps — AI Ops for Claude & OpenAI<br/>cost · latency · evals · guardrails<br/>eval-gate -> promotion"] --> MCP
  Brain --> Remediate["5 · Remediation — HUMAN approval required<br/>SSM Automation · Automation runbook · Cloud Workflows"]
  Remediate --> Outcomes(["Outcomes<br/>MTTR -40 to -60% · cost -20 to -40% · less toil"])
  FinOps["FinOps<br/>cost anomaly · budgets"] --> Outcomes

  Gov["Governance & safety<br/>kill switch · HITL approval<br/>least-privilege · KMS · audit · versioning"]
  Gov -. guards .-> Route
  Gov -. guards .-> RCA
  Gov -. guards .-> Remediate
```

## LLMOps loop (Claude & OpenAI)

![LLMOps loop](llmops-loop.svg)

```mermaid
flowchart LR
  App["GenAI app<br/>Claude / OpenAI"] --> Tel["Telemetry<br/>cost · latency · tokens · quality"]
  Tel --> Alarms["Alarms<br/>cost anomaly · latency · errors · eval"]
  Alarms --> RCA["llm-agentic-rca<br/>Bedrock·Claude or MCP"]
  RCA --> Rem["llm-remediation<br/>HUMAN approve (SSM runbook)"]
  Rem --> Cfg["App config (SSM)<br/>model tier · cache · prompt ver · guardrail · throttle"]
  Cfg -. app reads new config .-> App
  GR["llm-guardrails"] -.-> App
  EV["llm-evalgate → promotion"] -.-> Cfg
  FO["llm-finops budget / spend cap"] -.-> Rem
  PR["llm-prompt-registry (DynamoDB)"] -.-> Cfg
```
