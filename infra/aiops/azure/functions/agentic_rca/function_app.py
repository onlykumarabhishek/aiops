"""Azure agentic RCA Function (HTTP-triggered by the alert action group).

Reasoning via Azure OpenAI (REST + the Function App's managed-identity AAD token from IMDS) or an
external MCP agent. Propose-only: it records the RCA; the approval-guarded Automation runbook acts.
"""
import json
import logging
import os
import urllib.request

import azure.functions as func

app = func.FunctionApp()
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


def _imds_token(resource):
    url = "http://169.254.169.254/metadata/identity/oauth2/token?api-version=2019-08-01&resource=" + resource
    req = urllib.request.Request(url)
    req.add_header("Metadata", "true")
    with urllib.request.urlopen(req, timeout=5) as r:
        return json.loads(r.read())["access_token"]


def _azure_openai(ctx):
    endpoint = os.environ["AZURE_OPENAI_ENDPOINT"].rstrip("/")
    deployment = os.environ["AZURE_OPENAI_DEPLOYMENT"]
    api_version = os.environ.get("AZURE_OPENAI_API_VERSION", "2024-06-01")
    token = _imds_token("https://cognitiveservices.azure.com")
    url = f"{endpoint}/openai/deployments/{deployment}/chat/completions?api-version={api_version}"
    body = {
        "messages": [
            {"role": "system", "content": SYSTEM},
            {"role": "user", "content": "Incident:\n" + json.dumps(ctx, default=str)},
        ],
        "response_format": {"type": "json_object"},
        "max_tokens": 800,
    }
    req = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST")
    req.add_header("authorization", f"Bearer {token}")
    req.add_header("content-type", "application/json")
    with urllib.request.urlopen(req, timeout=60) as r:
        payload = json.loads(r.read())
    return _parse(payload["choices"][0]["message"]["content"])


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
    mode = os.environ.get("RCA_MODE", "azure_openai")
    try:
        return _mcp(ctx) if mode == "mcp" else _azure_openai(ctx)
    except Exception as exc:  # noqa: BLE001
        LOG.exception("RCA failed")
        return _empty(f"RCA error: {exc}")


@app.function_name(name="rca")
@app.route(route="rca", auth_level=func.AuthLevel.FUNCTION)
def rca(req: func.HttpRequest) -> func.HttpResponse:
    try:
        ctx = req.get_json()
    except ValueError:
        ctx = {}
    result = analyze(ctx)
    LOG.info("RCA: %s", json.dumps(result))
    return func.HttpResponse(json.dumps(result), mimetype="application/json")
