"""RCA reasoning for the reference MCP server.

Calls Anthropic (Claude) or OpenAI with the alarm context and returns the standard RCA JSON
contract shared with the AWS Lambda:

  {"summary", "root_cause", "confidence" (0..1), "severity" (1..4), "suggested_runbook"?}

Dependency-light: standard library only (urllib). Provider API keys are read from the
environment and stay with the operator — never hard-coded.
"""
import json
import logging
import os
import urllib.request

LOG = logging.getLogger("rca_agent")

SYSTEM = (
    "You are an SRE root-cause analysis assistant. Given a firing alarm and its context, "
    "identify the most likely root cause and, if a safe reversible remediation exists, suggest a "
    "runbook. Respond with ONLY a JSON object: {\"summary\": str, \"root_cause\": str, "
    "\"confidence\": number, \"severity\": number, \"suggested_runbook\": {\"name\": str, "
    "\"parameters\": object}}. Omit suggested_runbook if no safe action is clear."
)


def _empty(reason: str) -> dict:
    return {"summary": reason, "root_cause": "unknown", "confidence": 0.0, "severity": 3, "suggested_runbook": None}


def _extract_json(text: str) -> dict:
    s, e = text.find("{"), text.rfind("}")
    if s == -1 or e == -1:
        return _empty("model returned no JSON")
    try:
        return json.loads(text[s : e + 1])
    except json.JSONDecodeError:
        return _empty("model returned unparseable JSON")


def _anthropic(ctx: dict) -> dict:
    key = os.environ["ANTHROPIC_API_KEY"]
    model = os.environ.get("ANTHROPIC_MODEL", "claude-3-5-sonnet-latest")
    body = json.dumps({
        "model": model,
        "max_tokens": 1024,
        "system": SYSTEM,
        "messages": [{"role": "user", "content": "Alarm context:\n" + json.dumps(ctx, default=str)}],
    }).encode()
    req = urllib.request.Request("https://api.anthropic.com/v1/messages", data=body, method="POST")
    req.add_header("content-type", "application/json")
    req.add_header("x-api-key", key)
    req.add_header("anthropic-version", "2023-06-01")
    with urllib.request.urlopen(req, timeout=60) as r:
        payload = json.loads(r.read())
    text = "".join(p.get("text", "") for p in payload.get("content", []) if p.get("type") == "text")
    return _extract_json(text)


def _openai(ctx: dict) -> dict:
    key = os.environ["OPENAI_API_KEY"]
    model = os.environ.get("OPENAI_MODEL", "gpt-4o-mini")
    body = json.dumps({
        "model": model,
        "messages": [
            {"role": "system", "content": SYSTEM},
            {"role": "user", "content": "Alarm context:\n" + json.dumps(ctx, default=str)},
        ],
        "response_format": {"type": "json_object"},
    }).encode()
    req = urllib.request.Request("https://api.openai.com/v1/chat/completions", data=body, method="POST")
    req.add_header("content-type", "application/json")
    req.add_header("authorization", f"Bearer {key}")
    with urllib.request.urlopen(req, timeout=60) as r:
        payload = json.loads(r.read())
    text = payload["choices"][0]["message"]["content"]
    return _extract_json(text)


def analyze(ctx: dict) -> dict:
    provider = os.environ.get("PROVIDER", "claude").lower()
    try:
        return _openai(ctx) if provider == "openai" else _anthropic(ctx)
    except Exception as exc:  # noqa: BLE001
        LOG.exception("RCA failed")
        return _empty(f"RCA error: {exc}")
