from unittest.mock import MagicMock


def test_classify(conftest_load):
    h = conftest_load("lambdas/llm_rca/handler.py", "llm_handler")
    assert h._classify("aiops-pilot-cost-anomaly") == "cost_spike"
    assert h._classify("aiops-pilot-latency-p95") == "latency"
    assert h._classify("aiops-pilot-error-rate") == "error_rate"
    assert h._classify("aiops-pilot-eval-pass-rate-low") == "quality_regression"
    assert h._classify("something-else") == "unknown"


def test_handler_propose_only(conftest_load, monkeypatch):
    h = conftest_load("lambdas/llm_rca/handler.py", "llm_handler2")
    h.ssm = MagicMock()
    h.sns = MagicMock()
    h.AUTO_REMEDIATE = False
    monkeypatch.setattr(
        h.llm_rca_engine, "analyze",
        lambda ctx, mode="bedrock": {"summary": "cost", "confidence": 0.9, "suggested_runbook": {"action": "enable_cache"}},
    )
    event = {"detail": {"alarmName": "aiops-pilot-cost-anomaly", "state": {"value": "ALARM"}}}
    out = h.lambda_handler(event, None)
    assert out["incident_type"] == "cost_spike"
    assert out["remediation"]["started"] is False
    h.ssm.put_parameter.assert_called()  # stored last_rca
