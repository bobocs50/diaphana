"""Boundary checks over source text. Files are read, never imported: nothing here can pay.
Cost: free - reads tracked files, makes no network call."""
import re, subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKIP = {".git", ".claude", "node_modules", "__pycache__", "dist", ".venv", "venv", "models"}


def git_files(*args):
    out = subprocess.run(["git", "ls-files", "-z", *args], cwd=ROOT,
                         capture_output=True, text=True, check=True).stdout
    return set(out.split("\0")) - {""}


KNOWN = git_files("--cached", "--others", "--exclude-standard")


def expect(label, ok, detail=()):
    print(("  ok   " if ok else "  FAIL ") + label + "".join("\n         " + d for d in detail))
    return ok


def main():
    ok = True
    reg = [f"docs/{n}.md" for n in ("REQUIREMENTS", "DECISIONS", "OPEN_QUESTIONS")]
    # 0. self-guard: a moved or emptied register passes every check vacuously
    if not all(r in KNOWN for r in reg):
        raise SystemExit("SELF-GUARD TRIPPED: register files missing - nothing below is meaningful")
    heads = []
    for r in reg:
        heads += re.findall(r"(?m)^## (R\d+|D-\d{3}|Q-\d{3}) ", (ROOT / r).read_text(encoding="utf-8"))
    ids, dups = set(heads), sorted({i for i in heads if heads.count(i) > 1})
    ok &= expect(f"register has {len(ids)} ids, none defined twice", bool(ids) and not dups, dups)
    # 1. every cited id and docs/ path resolves (notes/ is research prose, not held to it)
    dangling = []
    for f in sorted(KNOWN):
        p = ROOT / f
        if SKIP & set(Path(f).parts) or f.startswith("notes/") or p.suffix not in {".py", ".ts", ".tsx", ".js", ".md", ".sh"}:
            continue
        text = p.read_text(encoding="utf-8")
        for c in set(re.findall(r"(?<![\w-])(R\d{1,3}|D-\d{3}|Q-\d{3})(?![\w-])", text)) - ids:
            dangling.append(f"{f}: {c}")
        for doc in set(re.findall(r"(?<![\w/])docs/([A-Za-z_]+\.md)", text)):
            if f"docs/{doc}" not in KNOWN:
                dangling.append(f"{f}: docs/{doc}")
    ok &= expect("every cited id and docs/ path resolves", not dangling, dangling)
    # 2. AGENTS.md loads into every context
    a = ROOT / "AGENTS.md"
    ok &= expect("AGENTS.md <= 8192 bytes", a.exists() and a.stat().st_size <= 8192)
    # 3. no secrets, model weights or env files tracked (AGENTS.md Gates)
    env_like = lambda name: name == ".env" or (name.startswith(".env.") and name != ".env.example")  # nested and .env.local too
    bad = sorted(f for f in git_files("--cached") if env_like(Path(f).name) or f.endswith((".gguf", ".safetensors")))
    ok &= expect("no .env or model weights tracked", not bad, bad)
    print("\nALL PASSED" if ok else "\nSOME FAILED")
    raise SystemExit(0 if ok else 1)


if __name__ == "__main__":
    main()
