#!/bin/sh
# Make the knee reader runnable on this machine. Safe to re-run: what is already in place and checks out is kept.
#   sh mri/knee/setup.sh
# Optional, to skip downloads when the files already sit on this machine (they are still sha256-checked):
#   KNEE_WEIGHTS_FROM=DIR   a folder laid out like the Hugging Face repo (DIR/code/..., DIR/weights/soups2/...)
#   KNEEMRI_VOLS=DIR        a folder holding the KneeMRI .pck files
# Disk: about 0.8 GB for the packages (shared venv), 0.9 GB weights, 22 MB demo volumes. Network: about 0.9 GB from
# Hugging Face and about 430 MB streamed from Zenodo on a first run.
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
MRI=$(dirname "$HERE")
VENV=${KNEE_VENV:-$MRI/.venv}
PY=$VENV/bin/python
UV=$(command -v uv || true)
[ -n "$UV" ] || { echo "setup.sh needs uv (https://docs.astral.sh/uv/)" >&2; exit 1; }

# The venv is shared with the spine reader: create it only when missing and only ever add to it, never recreate it.
[ -x "$PY" ] || "$UV" venv --python 3.12 --allow-existing "$VENV"
"$UV" pip install --python "$PY" -q -r "$HERE/requirements.txt"

# Model code and weights are CC BY-NC 4.0 (research use only): downloaded here, gitignored, never committed (Q-016).
REV=e01bced8433188bc3572168d9b8ff0753a9e4dae
BASE=https://huggingface.co/Volkopat/rsna-knee-2026-c9cu/resolve/$REV
sha() { "$PY" -I -c 'import hashlib,sys;h=hashlib.sha256();f=open(sys.argv[1],"rb");[h.update(b) for b in iter(lambda:f.read(1<<20),b"")];print(h.hexdigest())' "$1"; }
grep -v '^#' "$HERE/weights.sha256" | while read -r sum path; do
    [ -n "$path" ] || continue
    dst="$HERE/weights/${path#weights/}"
    if [ -f "$dst" ] && [ "$(sha "$dst")" = "$sum" ]; then continue; fi
    mkdir -p "$(dirname "$dst")"
    if [ -n "${KNEE_WEIGHTS_FROM:-}" ] && [ -f "$KNEE_WEIGHTS_FROM/$path" ]; then
        cp "$KNEE_WEIGHTS_FROM/$path" "$dst.part"
    else
        echo "downloading $path" >&2
        curl -sfL --retry 3 -o "$dst.part" "$BASE/$path"
    fi
    got=$(sha "$dst.part")
    if [ "$got" != "$sum" ]; then rm -f "$dst.part"; echo "sha256 mismatch for $path: removed" >&2; exit 1; fi
    mv "$dst.part" "$dst"
done
echo "weights ok: $HERE/weights" >&2

# KneeMRI demo volumes are CC BY-NC-ND 4.0: kept in the gitignored mri/data/, never committed (Q-015).
"$PY" -I "$HERE/fetch_demo.py" "$MRI/data/kneemri" ${KNEEMRI_VOLS:+--from "$KNEEMRI_VOLS"}
echo "knee reader ready: $PY $HERE/read.py $MRI/data/kneemri/482432-6.pck" >&2
