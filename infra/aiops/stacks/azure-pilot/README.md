# Azure pilot — full parity

End-to-end AIOps pilot on Azure:

```
Azure Monitor / App Insights (metric SLO + KQL anomaly) ─▶ Action groups
        ├─ email (notify)
        └─ remediation action group ─▶ Automation runbook webhook
                                          └─ aws:approve-equivalent: kill-switch + approval
                                             Automation variables guard the PowerShell runbook
RCA: HTTP-triggered Function App (Azure OpenAI / MCP), propose-only.
```

Human-in-the-loop: the runbook refuses to act unless `aiops-automation-enabled = enabled`
**and** an approver sets `aiops-approval-granted = true` (reset to `false` after each run).

```bash
terraform init && terraform apply -var subscription_id=<sub-id>
```

Notes: deploy the Function code with `func azure functionapp publish` (or zip deploy in CI).
Microsoft Copilot in Azure / Azure SRE Agent are enabled in the portal.
