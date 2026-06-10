#!/usr/bin/env bash
# Package Lambda source into a deployable zip. Terraform's archive_file provider does this
# automatically at plan time; this script is for manual/CI packaging.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/lambdas/agentic_rca"
OUT="$ROOT/lambdas/agentic_rca.zip"
rm -f "$OUT"
(cd "$SRC" && zip -r "$OUT" . -x '*.pyc' -x '__pycache__/*')
echo "Wrote $OUT"
