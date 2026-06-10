"""Test harness for the RCA handlers/engines.

Sets the env vars the modules read at import, stubs the cloud Function frameworks
(functions_framework, azure.functions) so the GCP/Azure handlers import without the SDKs, and
exposes a loader for the (name-clashing) handler.py files.
"""
import importlib.util
import os
import sys
import types
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# --- env required at import time ---
os.environ.setdefault("AWS_DEFAULT_REGION", "eu-west-1")
os.environ.setdefault("KILL_SWITCH_PARAM", "/aiops-pilot/automation/enabled")
os.environ.setdefault("NAME_PREFIX", "aiops-pilot")
os.environ.setdefault("METRIC_NAMESPACE", "AIOps/LLM/claude")
os.environ.setdefault("EVAL_THRESHOLD_PARAM", "/aiops-pilot/llmops/eval_pass_threshold")
os.environ.setdefault("PROMOTION_PARAM", "/aiops-pilot/llmops/promotion_allowed")
os.environ.setdefault("BEDROCK_MODEL_ID", "anthropic.claude-3-5-sonnet-20240620-v1:0")
os.environ.setdefault("PROVIDER", "claude")

# --- stub cloud Function frameworks ---
ff = types.ModuleType("functions_framework")
ff.cloud_event = lambda f: f
sys.modules.setdefault("functions_framework", ff)

azure_mod = types.ModuleType("azure")
azfunc = types.ModuleType("azure.functions")


class _FunctionApp:
    def function_name(self, *a, **k):
        return lambda f: f

    def route(self, *a, **k):
        return lambda f: f


class _AuthLevel:
    FUNCTION = "function"


azfunc.FunctionApp = lambda *a, **k: _FunctionApp()
azfunc.AuthLevel = _AuthLevel
azfunc.HttpRequest = object
azfunc.HttpResponse = lambda *a, **k: ("response", a, k)
azure_mod.functions = azfunc
sys.modules.setdefault("azure", azure_mod)
sys.modules.setdefault("azure.functions", azfunc)

# --- make sibling imports resolve (rca_engine, llm_rca_engine, mcp_client, rca_agent, main, function_app) ---
for rel in [
    "lambdas/agentic_rca", "lambdas/llm_rca", "lambdas/llm_eval",
    "mcp-server", "gcp/functions/agentic_rca", "azure/functions/agentic_rca",
]:
    p = str(ROOT / rel)
    if p not in sys.path:
        sys.path.insert(0, p)


def load(rel_path, name):
    """Load a module by file path under a unique name (avoids handler.py clashes)."""
    spec = importlib.util.spec_from_file_location(name, str(ROOT / rel_path))
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


import pytest


@pytest.fixture
def conftest_load():
    return load
