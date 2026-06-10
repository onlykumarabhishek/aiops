"""LLM agentic RCA Lambda.

Triggered by any LLMOps alarm (cost anomaly, latency, error rate, eval pass-rate). Classifies the
incident, asks the reasoning engine for a root cause + a safe action, records it, notifies, and
(optionally) starts the approval-gated remediation runbook. Propose-only by default.
"""
import json
import logging
import os

import boto3

import llm_rca_engine

LOG = logging.getLogger()
LOG.setLevel(os.environ.get("LOG_LEVEL", "INFO"))

ssm = boto3.client("ssm")
sns = boto3.client("sns")

NAME_PREFIX = os.environ["NAME_PREFIX"]
KILL_SWITCH_PARAM = os.environ["KILL_SWITCH_PARAM"]
NOTIFY_TOPIC_ARN = os.environ.get("NOTIFY_TOPIC_ARN", "")
REMEDIATION_DOCUMENT = os.environ.get("REMEDIATION_DOCUMENT", "")
AUTOMATION_ROLE_ARN = os.environ.get("AUTOMATION_ROLE_ARN", "")
APPROVAL_TOPIC_ARN = os.environ.get("APPROVAL_TOPIC_ARN", "")
APPROVER_ARNS = [a for a in os.environ.get("APPROVER_ARNS", "").split(",") if a]
AUTO_REMEDIATE = os.environ.get("AUTO_REMEDIATE", "false").lower() == "true"


def _classify(alarm_name: str) -> str:
    n = alarm_name.lower()
    if "cost" in n:
        return "cost_spike"
    if "latency" in n:
        return "latency"
    if "error" in n:
        return "error_rate"
    if "eval" in n:
        return "quality_regression"
    return "unknown"


def _enabled() -> bool:
    try:
        return ssm.get_parameter(Name=KILL_SWITCH_PARAM)["Parameter"]["Value"].strip().lower() == "enabled"
    except Exception:  # noqa: BLE001
        return False


def lambda_handler(event, context):
    detail = event.get("detail", event)
    alarm = detail.get("alarmName", "")
    ctx = {
        "alarm": alarm,
        "incident_type": _classify(alarm),
        "state": detail.get("state", {}).get("value"),
        "reason": detail.get("state", {}).get("reason"),
        "provider": os.environ.get("PROVIDER", ""),
    }
    rca = llm_rca_engine.analyze(ctx, mode=os.environ.get("RCA_MODE", "bedrock"))
    try:
        ssm.put_parameter(
            Name=f"/{NAME_PREFIX}/llmops/last_rca", Value=json.dumps(rca)[:4000], Type="String", Overwrite=True
        )
    except Exception:  # noqa: BLE001
        LOG.warning("Could not store last_rca")

    if NOTIFY_TOPIC_ARN:
        sns.publish(
            TopicArn=NOTIFY_TOPIC_ARN, Subject=f"LLM RCA: {alarm}"[:100],
            Message=json.dumps({"context": ctx, "rca": rca}, indent=2),
        )

    result = {"alarm": alarm, "incident_type": ctx["incident_type"], "rca": rca, "remediation": {"started": False}}
    rb = rca.get("suggested_runbook") or {}
    if AUTO_REMEDIATE and _enabled() and REMEDIATION_DOCUMENT and rb.get("action") and APPROVER_ARNS:
        resp = ssm.start_automation_execution(
            DocumentName=REMEDIATION_DOCUMENT,
            Parameters={
                "Action": [rb["action"]],
                "Value": [str(rb.get("value", ""))],
                "Approvers": APPROVER_ARNS,
                "ApprovalTopicArn": [APPROVAL_TOPIC_ARN],
                "AutomationAssumeRole": [AUTOMATION_ROLE_ARN],
                "NamePrefix": [NAME_PREFIX],
                "Reason": [rca.get("summary", "LLM remediation")[:500]],
            },
        )
        result["remediation"] = {"started": True, "execution_id": resp.get("AutomationExecutionId")}
    return result
