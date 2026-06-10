from unittest.mock import MagicMock


def _mock_clients(h, threshold="0.9"):
    h.cw = MagicMock()
    h.sns = MagicMock()
    ssm = MagicMock()
    ssm.get_parameter.return_value = {"Parameter": {"Value": threshold}}
    h.ssm = ssm
    return ssm


def test_pass_gate(conftest_load):
    h = conftest_load("lambdas/llm_eval/handler.py", "eval_handler")
    ssm = _mock_clients(h, "0.8")
    out = h.lambda_handler({"results": [{"passed": True}] * 9 + [{"passed": False}]}, None)
    assert out["pass_rate"] == 0.9
    assert out["promotion_allowed"] is True
    ssm.put_parameter.assert_called()  # wrote promotion flag
    h.cw.put_metric_data.assert_called()


def test_fail_gate(conftest_load):
    h = conftest_load("lambdas/llm_eval/handler.py", "eval_handler2")
    _mock_clients(h, "0.95")
    out = h.lambda_handler({"passed": 7, "total": 10}, None)
    assert out["promotion_allowed"] is False


def test_noop_when_empty(conftest_load):
    h = conftest_load("lambdas/llm_eval/handler.py", "eval_handler3")
    _mock_clients(h)
    out = h.lambda_handler({"total": 0}, None)
    assert out["status"] == "noop"
