#!/usr/bin/env bash
# Sets up the lumbar spine reader. Safe to run again: it only adds what is missing.
#   mri/spine/setup.sh               packages for the reader + the three demo scans with their expert masks
#   mri/spine/setup.sh --segmenter   also TotalSpineSeg and its two checkpoints (about 2.1 GB download, 1.1 GB kept)
set -euo pipefail
cd "$(dirname "$0")/../.."
SEG=0
for a in "$@"; do
  case "$a" in
    --segmenter) SEG=1 ;;
    *) echo "usage: mri/spine/setup.sh [--segmenter]" >&2; exit 2 ;;
  esac
done
command -v uv >/dev/null || { echo "uv is needed: https://docs.astral.sh/uv/" >&2; exit 1; }

PY=mri/.venv/bin/python
# The knee reader shares this venv: create it only when absent, never recreate it, only add packages
if [ ! -x "$PY" ]; then
  uv venv --python 3.12 mri/.venv
fi
uv pip install --python "$PY" -r mri/spine/requirements.txt
if [ "$SEG" = 1 ]; then
  uv pip install --python "$PY" -r mri/spine/requirements-segmenter.txt
fi

# -I: the downloads are untrusted data, so nothing from the current folder may shadow an import
"$PY" -I mri/spine/fetch.py spider mri/data/spider
if [ "$SEG" = 1 ]; then
  "$PY" -I mri/spine/fetch.py weights mri/spine/weights
fi
echo "spine reader ready: $PY mri/spine/read.py mri/data/spider/4_t2.mha --mask mri/data/spider/masks/4_t2.mha" >&2
