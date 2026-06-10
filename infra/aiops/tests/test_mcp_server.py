import importlib
import io
import json


def test_anthropic(monkeypatch):
    agent = importlib.import_module("rca_agent")
    monkeypatch.setenv("PROVIDER", "claude")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test")
    resp = {"content": [{"type": "text", "text": '{"summary":"ok","confidence":0.7}'}]}

    class FakeResp:
        def read(self):
            return json.dumps(resp).encode()

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

    monkeypatch.setattr(agent.urllib.request, "urlopen", lambda *a, **k: FakeResp())
    out = agent.analyze({"alarm": "x"})
    assert out["confidence"] == 0.7


def test_openai(monkeypatch):
    agent = importlib.import_module("rca_agent")
    monkeypatch.setenv("PROVIDER", "openai")
    monkeypatch.setenv("OPENAI_API_KEY", "test")
    resp = {"choices": [{"message": {"content": '{"summary":"ok","confidence":0.4}'}}]}

    class FakeResp:
        def read(self):
            return json.dumps(resp).encode()

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

    monkeypatch.setattr(agent.urllib.request, "urlopen", lambda *a, **k: FakeResp())
    out = agent.analyze({"alarm": "x"})
    assert out["confidence"] == 0.4
