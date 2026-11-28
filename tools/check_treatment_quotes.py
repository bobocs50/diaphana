"""Fetch every source of server/treatments/*.json and check that each quote is on the page.

A treatment sentence may only say what its quotes say (D-029), and a quote nobody can find
on its page backs nothing. This is the check that the quotes are real; it does not judge
whether a sentence follows from its quote: that is the clinician's review (Q-018).

Cost: free - reads public pages, no key. Needs the network and `pdftotext`, so it is not in
scripts/gate.sh. Run it after any edit to a quote or a source:
    python3 tools/check_treatment_quotes.py            # all files
    python3 tools/check_treatment_quotes.py --cache DIR  # keep the fetched pages
"""
import html, json, re, subprocess, sys, tempfile, time, unicodedata, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
AGENT = "Mozilla/5.0 (compatible; quote-check)"


def squash(text):
    """Letters and digits only: tags, entities, quote styles and line breaks differ between a page and a quote."""
    text = unicodedata.normalize("NFKD", html.unescape(text))
    return re.sub(r"[^a-z0-9]", "", text.lower())


def fetch(url, cache):
    name = cache / (re.sub(r"[^A-Za-z0-9]+", "_", url)[-150:])
    if not name.exists():
        req = urllib.request.Request(url, headers={"User-Agent": AGENT, "Accept": "*/*"})
        with urllib.request.urlopen(req, timeout=60) as r:
            name.write_bytes(r.read())
        time.sleep(0.5)
    raw = name.read_bytes()
    if raw[:5] == b"%PDF-":
        # both reading orders: a two-column leaflet reads right in one, a table in the other
        return "".join(subprocess.run(["pdftotext", *mode, str(name), "-"], capture_output=True, check=True).stdout.decode("utf-8", "replace")
                       for mode in (["-layout"], []))
    text = raw.decode("utf-8", "replace")
    text = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", text)
    return re.sub(r"<[^>]+>", "", text)


def claims_of(node, path=""):
    if isinstance(node, dict):
        here = f"{path}/{node['id']}" if isinstance(node.get("id"), str) else path
        for c in node.get("claims", []):
            yield here, c
        for k, v in node.items():
            if k != "claims":
                yield from claims_of(v, here if k in ("steps", "tradeoffs", "varies", "chapters", "treatments") else f"{here}/{k}")
    elif isinstance(node, list):
        for v in node:
            yield from claims_of(v, path)


def main():
    cache = Path(sys.argv[sys.argv.index("--cache") + 1]) if "--cache" in sys.argv else Path(tempfile.mkdtemp())
    cache.mkdir(parents=True, exist_ok=True)
    bad = total = 0
    for f in sorted((ROOT / "server" / "treatments").glob("*.json")):
        lib = json.loads(f.read_text(encoding="utf-8"))
        pages = {}
        for where, claim in claims_of(lib):
            total += 1
            src = lib["sources"].get(claim["source"])
            if not src:
                bad += 1; print(f"FAIL {where}: unknown source {claim['source']}"); continue
            url = src.get("textUrl") or src["url"]
            if url not in pages:
                try:
                    pages[url] = squash(fetch(url, cache))
                except Exception as e:  # a page that will not load backs nothing
                    pages[url] = None; print(f"FETCH FAILED {claim['source']}: {url}: {e}")
            page = pages[url]
            if page is None or squash(claim["quote"]) not in page:
                bad += 1; print(f"FAIL {where} [{claim['source']}]: {claim['quote'][:90]}")
    print(f"{total - bad} of {total} quotes found on their source page")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
