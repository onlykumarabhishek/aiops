"""Reasoning for the LLM agentic RCA Lambda (Bedrock/Claude or external MCP).

Returns the RCA contract with an LLM-specific suggested_runbook:
  {"summary","root_cause","confidence","severity",
   "suggested_runbook": {"action": one of
       [set_model_tier, enable_cache, rollback_prompt, tighten_guardrail, throttle_route],
     "value": str}}
"""
import json
import logging
import os
import urllib.request

import boto3

LOG = logging.getLogger()

SYSTEM = (
    "You are an LLMOps incident analyst. Given an alarm for a GenAI application (cost spike, "
    "latency, error rate, or eval/quality regression), give the most likely root cause and, if a "
    "safe reversible action exists, suggest one. Respond with ONLY JSON: {\"summary\": str, "
    "\"root_cause\": str, \"confidence\": number, \"severity\": number, \"suggested_runbook\": "
    "{\"action\": str, \"value\": str}}. action must be one of set_model_tier, enable_cache, "
    "rollback_prompt, tighten_guardrail, throttle_route. Omit suggested_runbook if unsure."
)


def _empty(reason):
    return {"summary": reason, "root_cause": "unknown", "confidence": 0.0, "severity": 3, "suggested_runbook": None}


def _parse(text):
    s, e = text.find("{"), text.rfind("}")
    if s == -1 or e == -1:
        return _empty("no JSON from model")
    try:
        return json.loads(text[s : e + 1])
    except json.JSONDecodeError:
        return _empty("unparseable JSON from model")


def _bedrock(ctx):
    client = boto3.client("bedrock-runtime")
    body = {
        "anthropic_version": "bedrock-2023-05-31",
        "max_tokens": 800,
        "system": SYSTEM,
        "messages": [{"role": "user", "content": "Incident:\n" + json.dumps(ctx, default=str)}],
    }
    resp = client.invoke_model(modelId=os.environ["BEDROCK_MODEL_ID"], body=json.dumps(body))
    payload = json.loads(resp["body"].read())
    text = "".join(p.get("text", "") for p in payload.get("content", []) if p.get("type") == "text")
    return _parse(text)


def _mcp(ctx):
    endpoint = os.environ["MCP_ENDPOINT"]
    req = urllib.request.Request(
        endpoint, data=json.dumps({"tool": "rca.analyze", "input": {"alarm_context": ctx}}).encode(), method="POST"
    )
    req.add_header("content-type", "application/json")
    token = os.environ.get("MCP_TOKEN", "")
    if token:
        req.add_header("authorization", f"Bearer {token}")
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read()).get("output", {})


def analyze(ctx, mode="bedrock"):
    try:
        return _mcp(ctx) if mode == "mcp" else _bedrock(ctx)
    except Exception as exc:  # noqa: BLE001
        LOG.exception("LLM RCA failed")
        return _empty(f"RCA error: {exc}")
