import importlib
import io
import json


class _FakeBody:
    def __init__(self, payload):
        self._b = json.dumps(payload).encode()

    def read(self):
        return self._b


def test_bedrock_analyze(monkeypatch):
    eng = importlib.import_module("rca_engine")
    rca_json = '{"summary":"db saturation","root_cause":"connection pool","confidence":0.82,"severity":2}'
    fake_payload = {"content": [{"type": "text", "text": rca_json}]}

    class FakeClient:
        def invoke_model(self, **kw):
            return {"body": _FakeBody(fake_payload)}

    monkeypatch.setattr(eng.boto3, "client", lambda *a, **k: FakeClient())
    out = eng.analyze({"alarm": "x"}, mode="bedrock")
    assert out["confidence"] == 0.82
    assert out["root_cause"] == "connection pool"


def test_mcp_mode(monkeypatch):
    eng = importlib.import_module("rca_engine")
    monkeypatch.setattr(eng.mcp_client, "analyze", lambda ctx: {"summary": "via mcp", "confidence": 0.6})
    out = eng.analyze({"alarm": "x"}, mode="mcp")
    assert out["summary"] == "via mcp"


def test_engine_error_is_safe(monkeypatch):
    eng = importlib.import_module("rca_engine")

    def boom(*a, **k):
        raise RuntimeError("no bedrock")

    monkeypatch.setattr(eng.boto3, "client", boom)
    out = eng.analyze({"alarm": "x"}, mode="bedrock")
    assert out["confidence"] == 0.0
    assert "error" in out["summary"].lower()
