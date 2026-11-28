"""F13 client tests: every call goes to an httpx.MockTransport, never the vendor."""
import asyncio
import base64
import json
import time

import httpx
import pytest

from app import config, f13
from app.f13 import F13Client, F13Error, RateLimiter

pytestmark = pytest.mark.asyncio
KEY = "test-key-not-real"
SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 10 10"><rect/></svg>'
PNG = b"\x89PNG\r\n\x1a\nfake"


@pytest.fixture(autouse=True)
def no_real_keys(monkeypatch, tmp_path):
    # A developer's .env must never turn a test into a paid call
    monkeypatch.setattr(config, "settings", config.Settings(cache_dir=tmp_path / "cache",
                                                            f13_log_path=tmp_path / "log.jsonl"))


def ok(content=SVG, photo=False):
    body = {"choices": [{"index": 0, "message": {"role": "assistant", "content": content}}]}
    if photo:
        body["generated_image"] = {"svg": content, "image": {"format": "png", "b64_json": base64.b64encode(PNG).decode()}}
    return httpx.Response(200, json=body)


def err(status, code, message="nope", headers=None):
    return httpx.Response(status, json={"error": {"message": message, "code": code}}, headers=headers)


class Script:
    """Answers requests from a list and records what was sent."""

    def __init__(self, *responses):
        self.responses = list(responses)
        self.sent = []

    def __call__(self, request: httpx.Request):
        self.sent.append(json.loads(request.content))
        self.headers = request.headers
        r = self.responses.pop(0) if len(self.responses) > 1 else self.responses[0]
        # A fresh Response each time: one is consumed per request
        return httpx.Response(r.status_code, content=r.content, headers=r.headers)


async def no_sleep(_):
    return None


def client(tmp_path, script, **kw):
    kw.setdefault("limiter", RateLimiter(1000, 1.0))
    return F13Client(KEY, cache_dir=tmp_path / "cache", log_path=tmp_path / "log.jsonl",
                     transport=httpx.MockTransport(script), sleep=no_sleep, **kw)


def log_lines(tmp_path):
    return [json.loads(line) for line in (tmp_path / "log.jsonl").read_text().splitlines()]


async def test_success_parses_svg_and_sends_vendor_body(tmp_path):
    s = Script(ok("```svg\n" + SVG + "\n```"))
    c = client(tmp_path, s)
    r = await c.draw("the human heart, labelled", labels=True, language="de")
    assert r.svg == SVG and r.photo_png is None and not r.cached and not r.mock
    assert r.request == "the human heart, labelled"
    assert s.sent[0] == {"model": "espresso", "messages": [{"role": "user", "content": "the human heart, labelled"}],
                         "labels": True, "language": "de", "photo": False}
    assert s.headers["authorization"] == f"Bearer {KEY}"
    await c.aclose()


async def test_photo_present_and_absent(tmp_path):
    c = client(tmp_path, Script(ok(photo=True)))
    assert (await c.draw("a heart", photo=True)).photo_png == PNG
    c2 = client(tmp_path, Script(ok()))
    assert (await c2.draw("a kidney", photo=True)).photo_png is None


async def test_cache_hit_skips_transport(tmp_path):
    s = Script(ok(photo=True))
    c = client(tmp_path, s)
    await c.draw("the human heart, labelled", photo=True)
    r = await c.draw("the human heart, labelled", photo=True)
    assert len(s.sent) == 1
    assert r.cached and r.latency_s == 0 and r.svg == SVG and r.photo_png == PNG
    lines = log_lines(tmp_path)
    assert len(lines) == 2 and lines[1]["cached"] is True and lines[1]["status"] == 0


async def test_unknown_language_falls_back_to_en(tmp_path):
    s = Script(ok())
    await client(tmp_path, s).draw("a heart", language="klingon")
    assert s.sent[0]["language"] == "en"


async def test_429_honours_retry_after(tmp_path):
    slept = []

    async def sleep(d):
        slept.append(d)

    s = Script(err(429, "rate_limit_exceeded", headers={"Retry-After": "3"}), err(429, "rate_limit_exceeded"), ok())
    c = F13Client(KEY, cache_dir=tmp_path / "cache", log_path=tmp_path / "log.jsonl",
                  transport=httpx.MockTransport(s), sleep=sleep, limiter=RateLimiter(1000, 1.0))
    r = await c.draw("a heart")
    assert r.svg == SVG and slept == [3.0, 1.0] and len(s.sent) == 3


async def test_429_gives_up_after_bounded_waits(tmp_path):
    s = Script(err(429, "rate_limit_exceeded"))
    with pytest.raises(F13Error) as e:
        await client(tmp_path, s).draw("a heart")
    assert e.value.status == 429 and len(s.sent) == f13.MAX_429_WAITS + 1


async def test_502_retried_twice_then_error(tmp_path):
    s = Script(err(502, "generation_failed"))
    with pytest.raises(F13Error) as e:
        await client(tmp_path, s).draw("a heart")
    assert e.value.status == 502 and e.value.code == "generation_failed" and len(s.sent) == 3
    assert not list(tmp_path.glob("cache/*.svg"))


async def test_200_without_svg_is_retried_like_502(tmp_path):
    s = Script(ok("I cannot draw that"), ok())
    r = await client(tmp_path, s).draw("a heart")
    assert r.svg == SVG and len(s.sent) == 2


async def test_422_rephrases_once_and_uses_new_text(tmp_path):
    calls = []

    async def rephrase(request, error):
        calls.append((request, error))
        return "cross-section of the human knee joint, labelled"

    s = Script(err(422, "unsupported_request", "can't be drawn"), ok())
    r = await client(tmp_path, s, rephrase=rephrase).draw("how does my knee feel")
    assert calls == [("how does my knee feel", "can't be drawn")]
    assert s.sent[1]["messages"][0]["content"] == "cross-section of the human knee joint, labelled"
    assert r.request == "cross-section of the human knee joint, labelled"


async def test_422_after_rephrase_raises(tmp_path):
    calls = []

    async def rephrase(request, error):
        calls.append(request)
        return "something else"

    s = Script(err(422, "unsupported_request"))
    with pytest.raises(F13Error) as e:
        await client(tmp_path, s, rephrase=rephrase).draw("hello")
    assert e.value.status == 422 and len(calls) == 1 and len(s.sent) == 2


async def test_422_without_rephrase_raises(tmp_path):
    s = Script(err(422, "unsupported_request"))
    with pytest.raises(F13Error) as e:
        await client(tmp_path, s).draw("hello, how are you")
    assert e.value.status == 422 and e.value.code == "unsupported_request" and len(s.sent) == 1


async def test_401_message_names_expired_key(tmp_path):
    with pytest.raises(F13Error) as e:
        await client(tmp_path, Script(err(401, "invalid_api_key"))).draw("a heart")
    assert e.value.status == 401 and "48 hours" in str(e.value) and "ESPRESSO_API_KEY" in str(e.value)


async def test_other_4xx_carries_status_and_code(tmp_path):
    with pytest.raises(F13Error) as e:
        await client(tmp_path, Script(err(400, "invalid_request"))).draw("a heart")
    assert e.value.status == 400 and e.value.code == "invalid_request"


async def test_request_validation(tmp_path):
    c = client(tmp_path, Script(ok()))
    with pytest.raises(F13Error):
        await c.draw("   ")
    with pytest.raises(F13Error):
        await c.draw("x" * 8001)


async def test_limiter_reservations_with_fake_clock():
    now = [0.0]
    lim = RateLimiter(2, 1.0, clock=lambda: now[0])
    starts = [lim.reserve() + now[0] for _ in range(6)]
    assert starts == [0.0, 0.0, 1.0, 1.0, 2.0, 2.0]


async def test_global_limiter_is_two_per_second():
    assert f13.GLOBAL_LIMITER.limit == 2 and f13.GLOBAL_LIMITER.window == 1.0


async def test_limiter_under_six_concurrent_draws(tmp_path):
    window = 0.3  # scaled-down second so the test stays fast; same code path as the global 2/s
    starts = []

    def handler(request):
        starts.append(time.monotonic())
        return ok()

    lim = RateLimiter(2, window)
    clients = [F13Client(KEY, cache_dir=tmp_path / f"c{i}", log_path=tmp_path / "log.jsonl",
                         transport=httpx.MockTransport(handler), limiter=lim) for i in range(2)]
    await asyncio.gather(*(clients[i % 2].draw(f"picture {i}") for i in range(6)))
    starts.sort()
    for i, t in enumerate(starts):
        in_window = [u for u in starts[i:] if u - t < window - 0.02]
        assert len(in_window) <= 2
    assert starts[-1] - starts[0] >= 2 * window - 0.05


async def test_log_one_flat_line_per_attempt_without_key(tmp_path):
    s = Script(err(502, "generation_failed"), err(429, "rate_limit_exceeded"), ok())
    await client(tmp_path, s).draw("a heart", labels=True)
    text = (tmp_path / "log.jsonl").read_text()
    assert KEY not in text
    lines = log_lines(tmp_path)
    assert [l["status"] for l in lines] == [502, 429, 200]
    assert [l["attempt"] for l in lines] == [1, 2, 3]
    for l in lines:
        assert all(isinstance(v, (str, int, float, bool)) for v in l.values())
        assert {"ts", "request", "labels", "language", "photo", "status", "code", "latency_ms", "cached", "mock",
                "attempt", "svg_bytes", "has_photo", "request_sha", "error"} <= set(l)
    assert lines[0]["code"] == "generation_failed" and lines[2]["svg_bytes"] == len(SVG)


async def test_mock_mode_picks_knee_or_heart_fixture(tmp_path):
    c = F13Client("", cache_dir=tmp_path / "cache", log_path=tmp_path / "log.jsonl", mock_delay=0)
    knee = await c.draw("cross-section of the knee showing the ACL")
    heart = await c.draw("the human heart, labelled")
    menisc = await c.draw("torn MENISCUS")
    assert knee.mock and heart.mock and not knee.cached
    assert knee.svg == (f13.FIXTURES / "knee.svg").read_text()
    assert menisc.svg == knee.svg
    assert heart.svg == (f13.FIXTURES / "heart_cut.svg").read_text()
    assert not (tmp_path / "cache").exists()
    assert all(l["mock"] for l in log_lines(tmp_path))


async def test_no_key_argument_reads_settings(tmp_path):
    assert F13Client(mock_delay=0).mock
