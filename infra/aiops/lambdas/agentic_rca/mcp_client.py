"""Minimal MCP (Model Context Protocol) client hook.

This lets an external agent — a Claude or OpenAI agent exposed over MCP, e.g. the
`AI Ops for Claude` / `AI Ops for OpenAI` offerings — perform the reasoning instead of
in-account Bedrock. It is intentionally a thin, dependency-free hook (urllib only);
swap in a full MCP SDK / streaming handshake for production.

Contract: POST {alarm context} to MCP_ENDPOINT and receive the standard RCA JSON shape.
Auth: optional bearer token read from a client-owned Secrets Manager secret (MCP_SECRET_ARN).
"""
import json
import logging
import os
import urllib.request

import boto3

LOG = logging.getLogger()


def _bearer_token() -> str:
    arn = os.environ.get("MCP_SECRET_ARN", "")
    if not arn:
        return ""
    secret = boto3.client("secretsmanager").get_secret_value(SecretId=arn)
    raw = secret.get("SecretString", "")
    try:
        return json.loads(raw).get("token", raw)
    except json.JSONDecodeError:
        return raw


def analyze(ctx: dict) -> dict:
    endpoint = os.environ.get("MCP_ENDPOINT", "")
    if not endpoint:
        raise RuntimeError("RCA_MODE=mcp but MCP_ENDPOINT is not set")

    request_body = json.dumps(
        {
            "tool": "rca.analyze",
            "input": {"alarm_context": ctx},
        }
    ).encode("utf-8")

    req = urllib.request.Request(endpoint, data=request_body, method="POST")
    req.add_header("Content-Type", "application/json")
    token = _bearer_token()
    if token:
        req.add_header("Authorization", f"Bearer {token}")

    with urllib.request.urlopen(req, timeout=60) as resp:
        payload = json.loads(resp.read().decode("utf-8"))

    # Accept either the RCA object directly or wrapped under "output".
    return payload.get("output", payload)
