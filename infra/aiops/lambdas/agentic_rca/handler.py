"""Agentic RCA Lambda.

Triggered by EventBridge on a CloudWatch *Alarm State Change* (ALARM). It:
  1. checks the automation kill switch,
  2. gathers context for the firing alarm (metric, recent datapoints, alarm reason),
  3. asks the reasoning engine (Amazon Bedrock/Claude or an external MCP agent) for a
     root cause + a suggested remediation runbook,
  4. records an OpsItem and notifies operators,
  5. optionally STARTS the approval-gated SSM remediation runbook (never bypasses the
     human aws:approve step inside the document).

Safety: read-only by default; remediation is only *proposed* unless AUTO_REMEDIATE=true,
and even then the SSM document still requires a human approver.
"""
import json
import logging
import os

import boto3

import rca_engine

LOG = logging.getLogger()
LOG.setLevel(os.environ.get("LOG_LEVEL", "INFO"))

cw = boto3.client("cloudwatch")
ssm = boto3.client("ssm")
sns = boto3.client("sns")

KILL_SWITCH_PARAM = os.environ["KILL_SWITCH_PARAM"]
REMEDIATION_DOCUMENT = os.environ.get("REMEDIATION_DOCUMENT", "")
AUTOMATION_ROLE_ARN = os.environ.get("AUTOMATION_ROLE_ARN", "")
APPROVAL_TOPIC_ARN = os.environ.get("APPROVAL_TOPIC_ARN", "")
NOTIFY_TOPIC_ARN = os.environ.get("NOTIFY_TOPIC_ARN", "")
AUTO_REMEDIATE = os.environ.get("AUTO_REMEDIATE", "false").lower() == "true"
CONFIDENCE_THRESHOLD = float(os.environ.get("CONFIDENCE_THRESHOLD", "0.7"))
APPROVER_ARNS = [a for a in os.environ.get("APPROVER_ARNS", "").split(",") if a]


def _automation_enabled() -> bool:
    try:
        val = ssm.get_parameter(Name=KILL_SWITCH_PARAM)["Parameter"]["Value"]
        return val.strip().lower() == "enabled"
    except Exception as exc:  # fail safe: if we cannot read the switch, do not act
        LOG.warning("Kill switch read failed (%s); treating automation as DISABLED", exc)
        return False


def _alarm_context(detail: dict) -> dict:
    """Extract a compact, model-friendly context object from the alarm event."""
    cfg = detail.get("configuration", {})
    metrics = cfg.get("metrics", [])
    ctx = {
        "alarm_name": detail.get("alarmName"),
        "state": detail.get("state", {}).get("value"),
        "reason": detail.get("state", {}).get("reason"),
        "timestamp": detail.get("state", {}).get("timestamp"),
        "description": cfg.get("description"),
        "metrics": metrics,
    }
    # Best-effort: pull the alarm definition for thresholds/dimensions.
    try:
        described = cw.describe_alarms(AlarmNames=[ctx["alarm_name"]]).get("MetricAlarms", [])
        if described:
            a = described[0]
            ctx["namespace"] = a.get("Namespace")
            ctx["metric_name"] = a.get("MetricName")
            ctx["threshold"] = a.get("Threshold")
            ctx["dimensions"] = {d["Name"]: d["Value"] for d in a.get("Dimensions", [])}
    except Exception as exc:
        LOG.warning("describe_alarms failed: %s", exc)
    return ctx


def _create_ops_item(ctx: dict, rca: dict) -> str:
    title = f"AIOps RCA: {ctx.get('alarm_name')}"[:1000]
    resp = ssm.create_ops_item(
        Title=title,
        Description=(rca.get("summary") or "Automated root-cause analysis.")[:1024],
        Source="aiops-agentic-rca",
        OperationalData={
            "/aws/rca": {"Type": "SearchableString", "Value": json.dumps(rca)[:1024]},
        },
        Severity=str(rca.get("severity", "3")),
        Category="Performance",
    )
    return resp.get("OpsItemId", "")


def _notify(subject: str, message: dict) -> None:
    if not NOTIFY_TOPIC_ARN:
        return
    sns.publish(TopicArn=NOTIFY_TOPIC_ARN, Subject=subject[:100], Message=json.dumps(message, indent=2))


def _propose_remediation(ctx: dict, rca: dict) -> dict:
    """Start the approval-gated runbook. The SSM document still requires a human approver."""
    runbook = rca.get("suggested_runbook") or {}
    params = runbook.get("parameters", {})
    cluster = params.get("ClusterName")
    service = params.get("ServiceName")
    approvers = params.get("Approvers") or APPROVER_ARNS
    if not (REMEDIATION_DOCUMENT and cluster and service):
        return {"started": False, "why": "missing runbook parameters or document"}
    if not approvers:
        return {"started": False, "why": "no approvers configured (set approver_arns)"}

    resp = ssm.start_automation_execution(
        DocumentName=REMEDIATION_DOCUMENT,
        Parameters={
            "ClusterName": [cluster],
            "ServiceName": [service],
            "Approvers": approvers,
            "ApprovalTopicArn": [APPROVAL_TOPIC_ARN],
            "AutomationAssumeRole": [AUTOMATION_ROLE_ARN],
            "Reason": [rca.get("summary", "AIOps-suggested remediation")[:512]],
        },
    )
    return {"started": True, "execution_id": resp.get("AutomationExecutionId")}


def lambda_handler(event, context):
    LOG.info("Event: %s", json.dumps(event)[:2000])
    detail = event.get("detail", event)
    ctx = _alarm_context(detail)

    rca = rca_engine.analyze(ctx, mode=os.environ.get("RCA_MODE", "bedrock"))
    LOG.info("RCA: %s", json.dumps(rca)[:2000])

    ops_item_id = _create_ops_item(ctx, rca)
    result = {"alarm": ctx.get("alarm_name"), "ops_item": ops_item_id, "rca": rca}

    enabled = _automation_enabled()
    confident = float(rca.get("confidence", 0)) >= CONFIDENCE_THRESHOLD
    has_runbook = bool(rca.get("suggested_runbook"))

    if AUTO_REMEDIATE and enabled and confident and has_runbook:
        result["remediation"] = _propose_remediation(ctx, rca)
    else:
        result["remediation"] = {
            "started": False,
            "why": "auto_remediate disabled / kill-switch off / low confidence / no runbook",
            "automation_enabled": enabled,
            "confident": confident,
        }

    _notify(f"AIOps RCA — {ctx.get('alarm_name')}", result)
    return result
