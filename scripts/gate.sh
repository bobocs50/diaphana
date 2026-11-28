#!/usr/bin/env bash
# The free gate. Run before every commit (AGENTS.md "Gates").
set -euo pipefail
cd "$(dirname "$0")/.."
python3 scripts/boundary_check.py
# Mock mode on purpose: the gate must never make a paid call
if [ -x backend/.venv/bin/python ] && ls backend/tests/test_*.py >/dev/null 2>&1; then
  (cd backend && ESPRESSO_API_KEY= F13_API_KEY= GEMINI_API_KEY= .venv/bin/python -m pytest -q)
fi
if [ -d frontend/node_modules ]; then
  (cd frontend && npm run --silent build)
fi
