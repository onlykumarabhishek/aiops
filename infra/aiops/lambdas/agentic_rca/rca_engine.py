"""Reasoning engine for the agentic RCA Lambda.

Two interchangeable modes:
  * "bedrock" — invoke Amazon Bedrock (Claude) with the Messages API and parse a JSON RCA.
  * "mcp"     — delegate to an external MCP server (e.g. a Claude/OpenAI agent) via mcp_client.

Both return the same shape:
  {
    "summary": str,
    "root_cause": str,
    "confidence": float,        # 0..1
    "severity": int,            # 1 (high) .. 4 (low)
    "suggested_runbook": {      # optional
        "name": str,
        "parameters": { "ClusterName": str, "ServiceName": str, "Approvers": [str] }
    }
  }
"""
import json
import logging
import os

import boto3

import mcp_client

LOG = logging.getLogger()

_SYSTEM = (
    "You are an SRE root-cause analysis assistant for cloud operations. "
    "Given a firing CloudWatch alarm and its context, identify the most likely root cause and, "
    "if a safe, reversible remediation exists, suggest a runbook. "
    "Respond with ONLY a JSON object matching this schema: "
    '{"summary": str, "root_cause": str, "confidence": number, "severity": number, '
    '"suggested_runbook": {"name": str, "parameters": object}}. '
    "Set confidence between 0 and 1. Omit suggested_runbook if no safe action is clear."
)


def _empty(reason: str) -> dict:
    return {
        "summary": reason,
        "root_cause": "unknown",
        "confidence": 0.0,
        "severity": 3,
        "suggested_runbook": None,
    }


def _parse_json(text: str) -> dict:
    text = text.strip()
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end == -1:
        return _empty("model returned no JSON")
    try:
        return json.loads(text[start : end + 1])
    except json.JSONDecodeError as exc:
        LOG.warning("RCA JSON parse failed: %s", exc)
        return _empty("model returned unparseable JSON")


def _bedrock(ctx: dict) -> dict:
    model_id = os.environ["BEDROCK_MODEL_ID"]
    client = boto3.client("bedrock-runtime")
    body = {
        "anthropic_version": "bedrock-2023-05-31",
        "max_tokens": 1024,
        "system": _SYSTEM,
        "messages": [
            {
                "role": "user",
                "content": "Alarm context:\n" + json.dumps(ctx, default=str, indent=2),
            }
        ],
    }
    resp = client.invoke_model(modelId=model_id, body=json.dumps(body))
    payload = json.loads(resp["body"].read())
    parts = payload.get("content", [])
    text = "".join(p.get("text", "") for p in parts if p.get("type") == "text")
    return _parse_json(text)


def analyze(ctx: dict, mode: str = "bedrock") -> dict:
    try:
        if mode == "mcp":
            return mcp_client.analyze(ctx)
        return _bedrock(ctx)
    except Exception as exc:  # never let RCA failure break the pipeline
        LOG.exception("RCA engine error")
        return _empty(f"RCA engine error: {exc}")
