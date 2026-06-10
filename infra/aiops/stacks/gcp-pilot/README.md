# GCP pilot — full parity

End-to-end AIOps pilot on Google Cloud:

```
Cloud Monitoring alert ─▶ Pub/Sub notification channel ─▶ RCA Cloud Function (gen2)
                                                              ├─ reason: Vertex Gemini ── or ──▶ MCP agent
                                                              └─ proposes remediation
Remediation: Cloud Workflows ─▶ create_callback + await_callback (HUMAN approval) ─▶ action
Log-based 5xx metric + alert policy + dashboard + (optional) billing budget.
```

```bash
terraform init && terraform apply -var project_id=<gcp-project>
```

Notes: enable the Cloud Functions, Cloud Run, Eventarc, Workflows, Monitoring and Pub/Sub APIs.
Gemini Cloud Assist is enabled in the console; the RCA function's Vertex call is an extension point.
