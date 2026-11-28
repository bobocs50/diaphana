"""Put three KneeMRI demo volumes and their labels in mri/data/kneemri/ (gitignored). Called by setup.sh.

    python -I fetch_demo.py OUT_DIR [--from DIR]

KneeMRI is CC BY-NC-ND 4.0: the volumes are fetched from Zenodo onto this machine and never committed (Q-015).
The archive is one solid 7z, so a volume cannot be downloaded alone: the first LZMA2 block is streamed and decoded
in memory until the last wanted volume has gone past (about 430 MB of download), and only those volumes are written.
"""
import argparse
import csv
import hashlib
import json
import lzma
import shutil
import sys
import time
import urllib.request
from pathlib import Path

RECORD = "https://zenodo.org/api/records/14789903/files"
ARCHIVE = RECORD + "/volumetric_data.7z/content"
METADATA = RECORD + "/metadata.csv/content"
METADATA_SHA256 = "f54946655fca2fb6a59d507022e95006f8d83368db1e314aae91f2220fe45c78"
# 7z signature header is 32 bytes; the first folder's packed stream starts right after it (read from the archive header).
BLOCK1_START, BLOCK1_LEN, DICT_SIZE = 32, 2_390_499_451, 1 << 24

# Each is the knee whose ACL score sat closest to its label's median over the 160 we measured (searched among the 30 we
# had on disk), so the demo shows a typical knee of each kind rather than the most convincing one.
# start/size are offsets in the unpacked archive stream, read from the 7z header.
DEMO = [
    {"file": "1007800-5.pck", "start": 76_656_784, "size": 7_082_096,
     "sha256": "03e7634677745c0538cbea65e9d3a2ae82ab9ad0680184352a1e140b44f04004", "acl_score_in_our_test": 0.297},
    {"file": "1026420-5.pck", "start": 315_234_126, "size": 6_828_765,
     "sha256": "820c942d54af784686a0001a99b91fbf5c526eeafce1e728e741b3f057d6b9be", "acl_score_in_our_test": 0.56},
    {"file": "482432-6.pck", "start": 759_466_689, "size": 8_055_619,
     "sha256": "e2ccf76a8480fc8c45c7df2c35113d2913815c3853d4f545f2ce1dfb7c13aefa", "acl_score_in_our_test": 0.935},
]
LABELS = {0: "healthy", 1: "partially injured", 2: "completely ruptured"}   # aclDiagnosis, as the dataset's READ.ME words it
UA = {"User-Agent": "mri-knee-setup/1"}


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def ok(path, digest):
    return path.is_file() and sha256(path) == digest


def write_checked(dst, data, digest):
    tmp = dst.with_suffix(dst.suffix + ".part")
    tmp.write_bytes(data)
    if sha256(tmp) != digest:
        tmp.unlink()
        raise SystemExit(f"sha256 mismatch for {dst.name}: not kept")
    tmp.replace(dst)


def fetch_metadata(out):
    dst = out / "metadata.csv"
    if not ok(dst, METADATA_SHA256):
        with urllib.request.urlopen(urllib.request.Request(METADATA, headers=UA), timeout=60) as r:
            write_checked(dst, r.read(), METADATA_SHA256)
    with open(dst, newline="") as f:
        return {r["volumeFilename"]: r for r in csv.DictReader(f)}


def stream_volumes(out, want):
    want = sorted(want, key=lambda w: w["start"])
    end = want[-1]["start"] + want[-1]["size"]
    hdr = dict(UA, Range=f"bytes={BLOCK1_START}-{BLOCK1_START + BLOCK1_LEN - 1}")
    dec = lzma.LZMADecompressor(format=lzma.FORMAT_RAW, filters=[{"id": lzma.FILTER_LZMA2, "dict_size": DICT_SIZE}])
    pos, buf, wi, nin, t0, last = 0, bytearray(), 0, 0, time.time(), 0
    log(f"streaming KneeMRI archive from Zenodo until {end / 1e6:.0f} MB unpacked (about {end * 0.56 / 1e6:.0f} MB download)")
    with urllib.request.urlopen(urllib.request.Request(ARCHIVE, headers=hdr), timeout=120) as r:
        while wi < len(want):
            chunk = r.read(1 << 20)
            if not chunk:
                raise SystemExit("archive stream ended before every demo volume was found")
            nin += len(chunk)
            buf += dec.decompress(chunk)
            while wi < len(want) and pos + len(buf) >= want[wi]["start"] + want[wi]["size"]:
                w = want[wi]
                a = w["start"] - pos
                write_checked(out / w["file"], bytes(buf[a:a + w["size"]]), w["sha256"])
                log(f"  {w['file']} ok")
                wi += 1
            if wi < len(want):   # keep memory flat: drop what lies before the next wanted volume
                cut = max(0, min(len(buf), want[wi]["start"] - pos))
                del buf[:cut]
                pos += cut
            if nin - last > 50e6:
                last = nin
                log(f"  {nin / 1e6:.0f} MB in, {time.time() - t0:.0f} s")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("out")
    ap.add_argument("--from", dest="src", help="a folder that already holds these .pck files (copied after the sha256 check)")
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    meta = fetch_metadata(out)
    missing = []
    for w in DEMO:
        dst = out / w["file"]
        if ok(dst, w["sha256"]):
            continue
        src = Path(a.src) / w["file"] if a.src else None
        if src and ok(src, w["sha256"]):
            shutil.copyfile(src, dst)
            log(f"  {w['file']} copied from {a.src}")
        else:
            missing.append(w)
    if missing:
        stream_volumes(out, missing)
    cases = []
    for w in DEMO:
        m = meta[w["file"]]
        label = int(m["aclDiagnosis"])
        cases.append({
            "file": w["file"], "label": label, "label_text": LABELS[label], "kneeLR": int(m["kneeLR"]),
            # kneeLR orders the slices for the reader; the dataset does not say which value is the left knee, so no side is claimed
            "side": None,
            "acl_score_in_our_test": w["acl_score_in_our_test"],
            "source": "KneeMRI, Clinical Hospital Centre Rijeka (Stajduhar et al. 2017), CC BY-NC-ND 4.0, sample for private testing",
        })
    (out / "cases.json").write_text(json.dumps(cases, indent=1) + "\n")
    log(f"KneeMRI demo volumes ready in {out}: " + ", ".join(f"{c['file']} ({c['label_text']})" for c in cases))


if __name__ == "__main__":
    main()
