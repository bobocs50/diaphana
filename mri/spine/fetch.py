"""Downloads for setup.sh: the demo scans (SPIDER) and, on request, the TotalSpineSeg checkpoints.

usage: python -I fetch.py spider <out_dir>
       python -I fetch.py weights <weights_dir>      (needs torch: run it with mri/.venv/bin/python)

Both sources are big zips; each wanted member is pulled with one HTTP range request, so a 5 MB scan does not
cost the 3.7 GB archive. Every member is checked against the zip's own CRC-32 and size, every archive against
its published size, and the demo scans against sha256 values pinned below.
"""
import hashlib, io, os, struct, sys, urllib.request, zipfile, zlib
from pathlib import Path

UA = {"User-Agent": "body-explained-mri-setup"}

# Sizes as published by Zenodo for record 10159290 (SPIDER, CC BY 4.0); a different size means a different file
SPIDER = {
    "images": ("https://zenodo.org/api/records/10159290/files/images.zip/content", 3700562886),
    "masks": ("https://zenodo.org/api/records/10159290/files/masks.zip/content", 58222897),
}
# Patients 4 and 12 are the app's two sample cases; 57 is a held-out patient with one graded herniation (L4-L5)
# that TotalSpineSeg was not trained on, so it is the fair case for the segmenter path.
# All three are in the experiment's held-out set (model/split.json), so the model never saw them.
DEMO = {
    "4_t2.mha": {"images": "c8ab569fb0f23fdc2a59797e6c5fa7106ec166a616ffc9ed7ca61f2c53644e98",
                 "masks": "6d3c61cb598752bd43b00b69921e9a76df7e96b7bcba92541ce77f5a759e7e9b"},
    "12_t2.mha": {"images": "29ebc16b73fb52bc2f36aa4d478bdd5748c73c9fd3b6073be57450fb80be0799",
                  "masks": "98e23a125831ed1734dbd9255bd36ac89f8984967b2bff48cf4c76a325139dbe"},
    "57_t2.mha": {"images": "5173460f94fe874d630751c24f1284b67d4544752cd7e61098b6424e7ddf1557",
                  "masks": "0c387c77340878f5b9461b6e234747249446572b9d3518d8d87bffd28c815d09"},
}

# Sizes as published on the GitHub release r20260730 (the weights TotalSpineSeg 20261119 points at)
TSS_RELEASE = "r20260730"
TSS = {
    "Dataset101_TotalSpineSeg_step1": 1050796717,
    "Dataset102_TotalSpineSeg_step2": 1051336160,
}
TSS_URL = "https://github.com/neuropoly/totalspineseg/releases/download/{r}/{d}_{r}.zip"


class FetchError(RuntimeError):
    pass


def _open(url, start, end, timeout=300):
    # the original URL every time: GitHub hands out signed redirect URLs that expire during a long download
    req = urllib.request.Request(url, headers={"Range": f"bytes={start}-{end}", **UA})
    return urllib.request.urlopen(req, timeout=timeout)


class _Remote(io.RawIOBase):
    """Seekable view of a remote file, only so zipfile can read the central directory at the end."""

    def __init__(self, url):
        self.url, self.pos = url, 0
        with _open(url, 0, 0) as r:
            self.size = int(r.headers["Content-Range"].split("/")[1])

    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.pos

    def seek(self, off, whence=0):
        self.pos = off if whence == 0 else self.pos + off if whence == 1 else self.size + off
        return self.pos

    def readinto(self, b):
        if self.pos >= self.size:
            return 0
        with _open(self.url, self.pos, min(self.pos + len(b), self.size) - 1) as r:
            d = r.read()
        b[:len(d)] = d
        self.pos += len(d)
        return len(d)


def listing(url, size):
    r = _Remote(url)
    if r.size != size:
        raise FetchError(f"{url} is {r.size} bytes, the source publishes {size}")
    return {i.filename: i for i in zipfile.ZipFile(io.BufferedReader(r, 1 << 16)).infolist()}


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def fetch_member(url, info, dest):
    """Stream one member to dest, inflating on the fly; dest only appears once CRC-32 and size match."""
    with _open(url, info.header_offset, info.header_offset + 29) as r:
        head = r.read()
    if head[:4] != b"PK\x03\x04":
        raise FetchError(f"no local header for {info.filename}")
    n, m = struct.unpack("<HH", head[26:30])
    start = info.header_offset + 30 + n + m
    if info.compress_type == zipfile.ZIP_DEFLATED:
        inflate = zlib.decompressobj(-15)
    elif info.compress_type == zipfile.ZIP_STORED:
        inflate = None
    else:
        raise FetchError(f"{info.filename}: zip method {info.compress_type} not handled")
    part = dest + ".part"
    os.makedirs(os.path.dirname(dest) or ".", exist_ok=True)
    crc = size = 0
    with _open(url, start, start + info.compress_size - 1) as r, open(part, "wb") as f:
        for chunk in iter(lambda: r.read(1 << 20), b""):
            data = inflate.decompress(chunk) if inflate else chunk
            crc, size = zlib.crc32(data, crc), size + len(data)
            f.write(data)
        if inflate:
            data = inflate.flush()
            crc, size = zlib.crc32(data, crc), size + len(data)
            f.write(data)
    if size != info.file_size or crc != info.CRC:
        os.remove(part)
        raise FetchError(f"{info.filename}: got {size} bytes crc {crc:08x}, zip says {info.file_size} crc {info.CRC:08x}")
    os.replace(part, dest)


def spider(out_dir):
    """images/<N>_t2.mha -> <out>/<N>_t2.mha and masks/<N>_t2.mha -> <out>/masks/<N>_t2.mha."""
    todo = []
    for name, want in DEMO.items():
        for kind in ("images", "masks"):
            dest = os.path.join(out_dir, name) if kind == "images" else os.path.join(out_dir, "masks", name)
            pinned = want[kind]
            if os.path.exists(dest) and pinned and sha256(dest) == pinned:
                print("ok (cached)", dest, file=sys.stderr)
                continue
            todo.append((kind, name, dest, pinned))
    for kind in ("images", "masks"):
        mine = [t for t in todo if t[0] == kind]
        if not mine:
            continue
        url, size = SPIDER[kind]
        infos = listing(url, size)
        for _, name, dest, pinned in mine:
            fetch_member(url, infos[f"{kind}/{name}"], dest)
            got = sha256(dest)
            if pinned and got != pinned:
                os.remove(dest)
                raise FetchError(f"{dest}: sha256 {got}, pinned {pinned}")
            print("ok" if pinned else "ok (no pinned sha256 yet)", dest, got, file=sys.stderr)


def _load_checkpoint(path):
    """Load with weights_only so a tampered checkpoint cannot run code here; the stripped copy we write back
    then holds only tensors and plain values, which matters because nnU-Net itself loads it with weights_only=False."""
    import numpy as np, torch
    from numpy._core.multiarray import scalar
    allowed = [scalar, (scalar, "numpy.core.multiarray.scalar"), np.dtype]
    allowed += [getattr(np.dtypes, n) for n in dir(np.dtypes) if n.endswith("DType")]
    names = {"numpy.core.multiarray.scalar", "numpy._core.multiarray.scalar", "numpy.dtype"}
    names |= {f"numpy.dtypes.{n}" for n in dir(np.dtypes) if n.endswith("DType")}
    extra = set(torch.serialization.get_unsafe_globals_in_checkpoint(path)) - names
    if extra:
        raise FetchError(f"{path} needs globals beyond numpy scalars: {sorted(extra)}")
    with torch.serialization.safe_globals(allowed):
        return torch.load(path, map_location="cpu", weights_only=True)


def _contained_path(root, path):
    resolved = path.resolve()
    if resolved == root or not resolved.is_relative_to(root):
        raise FetchError(f"{path} must stay inside {root}")
    return path


def weights(weights_dir):
    """Only the fold_0 checkpoint, plans and dataset files of each release zip, laid out the way TotalSpineSeg
    expects under <weights_dir>/nnUNet/results/. The optimizer state is dropped: inference reads network_weights
    only, and it halves the 1.1 GB checkpoint."""
    import torch
    weights_root = Path(weights_dir).resolve()
    root = _contained_path(weights_root, weights_root / "nnUNet" / "results").resolve()
    best = "checkpoint_best.pth"
    for ds, size in TSS.items():
        url = TSS_URL.format(r=TSS_RELEASE, d=ds)
        for i in listing(url, size).values():
            n = i.filename
            if n.endswith("/") or ".DS_Store" in n or n.endswith(".png"):
                continue
            member = Path(n)
            if not n or member.is_absolute() or ".." in member.parts or "\\" in n:
                raise FetchError(f"invalid checkpoint archive member: {n!r}")
            out = _contained_path(root, root / member)
            if n.endswith(best):
                final = _contained_path(root, out.with_name(out.name.removesuffix(best) + "checkpoint_final.pth"))
                if os.path.exists(final):
                    print("ok (cached)", final, file=sys.stderr)
                    continue
                full = _contained_path(root, out.with_name(out.name + ".full"))
                _contained_path(root, full.with_name(full.name + ".part"))
                part = _contained_path(root, final.with_name(final.name + ".part"))
                print(f"downloading {ds} checkpoint ({i.compress_size >> 20} MB)", file=sys.stderr, flush=True)
                fetch_member(url, i, str(full))
                ck = _load_checkpoint(full)
                for k in ("optimizer_state", "grad_scaler_state", "logging"):
                    ck.pop(k, None)
                torch.save(ck, part)
                os.replace(part, final)
                os.remove(full)
                print("ok", final, os.path.getsize(final) >> 20, "MB", file=sys.stderr)
            elif not os.path.exists(out):
                _contained_path(root, out.with_name(out.name + ".part"))
                fetch_member(url, i, str(out))
                print("ok", out, file=sys.stderr)


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] not in ("spider", "weights"):
        sys.exit(__doc__)
    try:
        (spider if sys.argv[1] == "spider" else weights)(sys.argv[2])
    except (FetchError, OSError) as e:
        sys.exit(f"fetch failed: {e}")
