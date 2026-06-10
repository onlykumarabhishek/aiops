#!/usr/bin/env python3
"""Local, offline validation: HCL syntax (python-hcl2), Python compile, YAML lint.

This is a syntax/sanity gate for environments without the Terraform CLI. It does NOT replace
`terraform validate`/`plan`, which check provider schemas. Run those before deploying.
"""
import sys
import py_compile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
errors = []

try:
    import hcl2
except ImportError:
    print("python-hcl2 not installed: pip install python-hcl2")
    sys.exit(2)

tf = list(ROOT.rglob("*.tf"))
for f in tf:
    if ".terraform" in f.parts:
        continue
    try:
        with open(f) as fh:
            hcl2.load(fh)
    except Exception as exc:  # noqa: BLE001
        errors.append(f"HCL  {f.relative_to(ROOT)}: {exc}")

for f in ROOT.rglob("*.py"):
    if f.name == "validate.py":
        continue
    try:
        py_compile.compile(str(f), doraise=True)
    except py_compile.PyCompileError as exc:
        errors.append(f"PY   {f.relative_to(ROOT)}: {exc}")

try:
    import yaml
    for f in ROOT.rglob("*.yml"):
        try:
            yaml.safe_load(open(f))
        except Exception as exc:  # noqa: BLE001
            errors.append(f"YAML {f.relative_to(ROOT)}: {exc}")
except ImportError:
    pass

print(f"Checked {len(tf)} .tf files + Python + YAML")
if errors:
    print(f"\n{len(errors)} issue(s):")
    for e in errors:
        print("  -", e)
    sys.exit(1)
print("All syntax checks passed.")
