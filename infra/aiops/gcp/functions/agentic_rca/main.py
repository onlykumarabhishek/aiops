"""GCP agentic RCA Cloud Function (gen2), Pub/Sub-triggered by a Cloud Monitoring alert.

Reasoning via Vertex AI Gemini (REST + the function's service-account token from the metadata
server) or an external MCP agent. Propose-only: it records the RCA; humans approve remediation.
"""
import base64
import json
import logging
import os
import urllib.request

import functions_framework

logging.basicConfig(level=os.environ.get("LOG_LEVEL", "INFO"))
LOG = logging.getLogger("agentic-rca")

SYSTEM = (
    "You are an SRE root-cause analysis assistant. Given a firing alert and its context, identify "
    "the most likely root cause and, if a safe reversible remediation exists, suggest a runbook. "
    "Respond with ONLY JSON: {\"summary\": str, \"root_cause\": str, \"confidence\": number, "
    "\"severity\": number, \"suggested_runbook\": {\"name\": str, \"parameters\": object}}."
)


def _empty(reason):
    return {"summary": reason, "root_cause": "unknown", "confidence": 0.0, "severity": 3, "suggested_runbook": None}


def _parse(text):
    s, e = text.find("{"), text.rfind("}")
    if s == -1 or e == -1:
        return _empty("model returned no JSON")
    try:
        return json.loads(text[s : e + 1])
    except json.JSONDecodeError:
        return _empty("model returned unparseable JSON")


def _metadata_token():
    req = urllib.request.Request(
        "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token"
    )
    req.add_header("Metadata-Flavor", "Google")
    with urllib.request.urlopen(req, timeout=5) as r:
        return json.loads(r.read())["access_token"]


def _vertex(ctx):
    project = os.environ["GCP_PROJECT"]
    region = os.environ.get("VERTEX_REGION", "us-central1")
    model = os.environ.get("GEMINI_MODEL", "gemini-1.5-pro")
    url = (
        f"https://{region}-aiplatform.googleapis.com/v1/projects/{project}"
        f"/locations/{region}/publishers/google/models/{model}:generateContent"
    )
    body = {
        "system_instruction": {"parts": [{"text": SYSTEM}]},
        "contents": [{"role": "user", "parts": [{"text": "Incident:\n" + json.dumps(ctx, default=str)}]}],
        "generationConfig": {"temperature": 0.2, "responseMimeType": "application/json"},
    }
    req = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST")
    req.add_header("authorization", f"Bearer {_metadata_token()}")
    req.add_header("content-type", "application/json")
    with urllib.request.urlopen(req, timeout=60) as r:
        payload = json.loads(r.read())
    parts = payload["candidates"][0]["content"]["parts"]
    return _parse("".join(p.get("text", "") for p in parts))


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


def analyze(ctx):
    mode = os.environ.get("RCA_MODE", "vertex")
    try:
        return _mcp(ctx) if mode == "mcp" else _vertex(ctx)
    except Exception as exc:  # noqa: BLE001
        LOG.exception("RCA failed")
        return _empty(f"RCA error: {exc}")


@functions_framework.cloud_event
def handle_alert(cloud_event):
    data = cloud_event.data or {}
    raw = (data.get("message") or {}).get("data")
    payload = {}
    if raw:
        try:
            payload = json.loads(base64.b64decode(raw).decode())
        except Exception:  # noqa: BLE001
            payload = {"raw": str(raw)}
    LOG.info("Alert received: %s", json.dumps(payload)[:1000])
    rca = analyze(payload)
    LOG.info("RCA: %s", json.dumps(rca))
    return rca
