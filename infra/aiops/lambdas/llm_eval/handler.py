"""LLMOps eval gate.

Computes an eval pass-rate for a Claude/OpenAI app, compares it to the threshold held in SSM,
emits an `EvalPassRate` CloudWatch metric, and writes a promotion decision to SSM that CI reads
before promoting a prompt/model change. Notifies operators via SNS.

Invoke with either:
  {"results": [{"passed": true}, {"passed": false}, ...]}   # per-case grades
  {"passed": 18, "total": 20}                                # pre-aggregated
A scheduled run with no results is a safe no-op.

The grading itself (calling the app + provider with your eval dataset) stays client-side because
API keys remain in client custody; wire your grader to call this with results.
"""
import json
import logging
import os

import boto3

LOG = logging.getLogger()
LOG.setLevel(os.environ.get("LOG_LEVEL", "INFO"))

cw = boto3.client("cloudwatch")
ssm = boto3.client("ssm")
sns = boto3.client("sns")

METRIC_NAMESPACE = os.environ["METRIC_NAMESPACE"]
EVAL_THRESHOLD_PARAM = os.environ["EVAL_THRESHOLD_PARAM"]
PROMOTION_PARAM = os.environ["PROMOTION_PARAM"]
SNS_TOPIC_ARN = os.environ.get("SNS_TOPIC_ARN", "")
PROVIDER = os.environ.get("PROVIDER", "")


def _threshold() -> float:
    try:
        return float(ssm.get_parameter(Name=EVAL_THRESHOLD_PARAM)["Parameter"]["Value"])
    except Exception as exc:  # noqa: BLE001
        LOG.warning("threshold read failed (%s); defaulting to 0.9", exc)
        return 0.9


def lambda_handler(event, context):
    results = event.get("results")
    if results is not None:
        total = len(results)
        passed = sum(1 for r in results if (r.get("passed") if isinstance(r, dict) else bool(r)))
    else:
        passed = int(event.get("passed", 0))
        total = int(event.get("total", 0))

    if total == 0:
        LOG.info("No eval results supplied; nothing to gate.")
        return {"status": "noop", "reason": "no results"}

    pass_rate = passed / total
    threshold = _threshold()
    allowed = pass_rate >= threshold

    cw.put_metric_data(
        Namespace=METRIC_NAMESPACE,
        MetricData=[{"MetricName": "EvalPassRate", "Value": pass_rate * 100, "Unit": "Percent"}],
    )
    ssm.put_parameter(Name=PROMOTION_PARAM, Value=str(allowed).lower(), Type="String", Overwrite=True)

    summary = {
        "provider": PROVIDER,
        "pass_rate": round(pass_rate, 4),
        "threshold": threshold,
        "passed": passed,
        "total": total,
        "promotion_allowed": allowed,
    }
    if SNS_TOPIC_ARN:
        sns.publish(
            TopicArn=SNS_TOPIC_ARN,
            Subject=f"LLM eval gate {'PASS' if allowed else 'FAIL'} ({PROVIDER})"[:100],
            Message=json.dumps(summary, indent=2),
        )
    LOG.info("Eval gate: %s", json.dumps(summary))
    return summary
