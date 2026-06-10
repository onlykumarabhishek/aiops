import importlib


def test_rca_engine_parse_json():
    eng = importlib.import_module("rca_engine")
    assert eng._parse_json('{"summary":"ok","confidence":0.5}')["confidence"] == 0.5
    assert eng._parse_json('noise {"root_cause":"x"} tail')["root_cause"] == "x"
    assert eng._parse_json("no json here")["confidence"] == 0.0  # falls back to _empty


def test_llm_rca_engine_parse():
    eng = importlib.import_module("llm_rca_engine")
    assert eng._parse('{"summary":"s","confidence":0.9}')["confidence"] == 0.9
    assert eng._parse("garbage")["root_cause"] == "unknown"


def test_mcp_agent_extract_json():
    agent = importlib.import_module("rca_agent")
    assert agent._extract_json('{"a":1}')["a"] == 1
    assert agent._extract_json("nope")["confidence"] == 0.0


def test_gcp_and_azure_parse():
    gcp = importlib.import_module("main")
    azure = importlib.import_module("function_app")
    assert gcp._parse('{"confidence":0.7}')["confidence"] == 0.7
    assert azure._parse('{"confidence":0.7}')["confidence"] == 0.7
    assert gcp._parse("x")["root_cause"] == "unknown"
