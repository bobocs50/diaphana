// Voice assistant: one hold-to-talk button that sits on the stage next to the body.
// Hold, ask, let go: 24 kHz PCM -> /api/transcribe -> /api/assistant -> /api/speak, then the answer is played
// and shown with its sources (docs/CONTRACTS.md "Ask out loud"). No build step: import it as an ES module.
//   import { mountAssistant } from "/assistant/assistant.js";
//   mountAssistant(el, { visitId, diagnosis, level, getPartId: () => partId, onAnswer: (a) => flyTo(a.partId) });

const RATE = 24000;
const MAX_SECONDS = 14; // /api/transcribe takes at most 15 s
const CSS = `
.asst{font:inherit;color:inherit;display:flex;flex-direction:column;align-items:center;gap:10px;max-width:360px}
.asst-btn{width:88px;height:88px;border-radius:50%;border:0;background:var(--accent,#3b5bdb);color:#fff;font-size:13px;font-weight:600;
  cursor:pointer;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;touch-action:none;box-shadow:0 4px 16px rgba(0,0,0,.18);transition:transform .12s}
.asst-btn:disabled{opacity:.6;cursor:default}
.asst[data-state=listening] .asst-btn{transform:scale(1.12);background:#e03131}
.asst[data-state=thinking] .asst-btn,.asst[data-state=speaking] .asst-btn{background:var(--accent-2,#495057)}
.asst-state{font-size:13px;opacity:.75;min-height:1.2em;text-align:center}
.asst-out{font-size:14px;line-height:1.45;width:100%}
.asst-q{font-style:italic;opacity:.75;margin:0 0 6px}
.asst-head{font-weight:600;margin:0 0 4px}
.asst-body{margin:0 0 8px}
.asst-doc{margin:0 0 8px;font-weight:600}
.asst-src{margin:0;padding-left:18px;font-size:13px}
.asst-src a{color:var(--accent,#3b5bdb)}
.asst-note{font-size:11px;opacity:.6;margin-top:6px}`;

const LABELS = { idle: "Hold to ask", listening: "Listening", thinking: "Thinking", speaking: "Speaking" };

function injectCss() {
  if (document.getElementById("asst-css")) return;
  const s = document.createElement("style"); s.id = "asst-css"; s.textContent = CSS; document.head.appendChild(s);
}

function toPcm16(chunks, rate) {
  const n = chunks.reduce((s, c) => s + c.length, 0), f = new Float32Array(n);
  let o = 0; for (const c of chunks) { f.set(c, o); o += c.length; }
  const len = rate === RATE ? n : Math.floor(n * RATE / rate), pcm = new Int16Array(len);
  for (let i = 0; i < len; i++) {
    const v = Math.max(-1, Math.min(1, f[rate === RATE ? i : Math.min(n - 1, Math.round(i * rate / RATE))]));
    pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return pcm;
}

async function postJson(url, body) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || `The server answered ${r.status}.`);
  return j;
}

export function mountAssistant(el, opts = {}) {
  injectCss();
  const o = Object.assign({ visitId: "", diagnosis: "", level: "adult", getPartId: () => null, onAnswer: () => {} }, opts);
  el.innerHTML = `<div class="asst" data-state="idle">
    <button class="asst-btn" type="button" aria-label="Hold to ask a question out loud">${LABELS.idle}</button>
    <div class="asst-state" aria-live="polite">Hold the button, ask about your scan, let go.</div>
    <div class="asst-out" hidden></div></div>`;
  const root = el.firstElementChild, btn = root.querySelector(".asst-btn"), state = root.querySelector(".asst-state"), out = root.querySelector(".asst-out");
  let ctx = null, stream = null, src = null, proc = null, chunks = [], seconds = 0, holding = false, playing = null, busy = false;

  function set(s, note) { root.dataset.state = s; btn.textContent = LABELS[s]; if (note !== undefined) state.textContent = note; }

  // The AudioContext is made and resumed inside the press, so iOS lets the answer play later through it.
  function audio() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: RATE });
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  async function start() {
    if (busy) return;
    holding = true; chunks = []; seconds = 0;
    if (playing) { try { playing.stop(); } catch {} playing = null; }
    const c = audio();
    set("listening", "Listening. Let go when you are done.");
    try {
      stream = stream || await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    } catch { set("idle", "The microphone is blocked. Allow it in the browser and try again."); holding = false; return; }
    if (!holding) return; // let go while the permission prompt was open
    src = c.createMediaStreamSource(stream); proc = c.createScriptProcessor(4096, 1, 1);
    proc.onaudioprocess = (e) => {
      if (!holding) return;
      const d = e.inputBuffer.getChannelData(0); chunks.push(new Float32Array(d)); seconds += d.length / c.sampleRate;
      if (seconds >= MAX_SECONDS) stop();
    };
    src.connect(proc); proc.connect(c.destination);
  }

  async function stop() {
    if (!holding) return;
    holding = false;
    if (proc) { proc.disconnect(); src.disconnect(); proc = null; src = null; }
    if (seconds < 0.4) { set("idle", "Hold the button a little longer while you ask."); return; }
    busy = true; btn.disabled = true;
    try {
      set("thinking", "Listening back");
      const pcm = toPcm16(chunks, ctx.sampleRate); chunks = [];
      const t = await fetch("/api/transcribe", { method: "POST", headers: { "Content-Type": "audio/pcm" }, body: pcm.buffer }).then((r) => r.json());
      if (t.error) throw new Error(t.error.message);
      if (!t.text) { set("idle", "I did not catch that. Hold the button and ask again."); return; }
      set("thinking", `"${t.text}"`);
      const a = await postJson("/api/assistant", { visitId: o.visitId, question: t.text, partId: o.getPartId(), diagnosis: o.diagnosis, level: o.level, language: "en" });
      show(a); o.onAnswer(a);
      await speak(a.speech);
      set("idle", "Hold to ask another question.");
    } catch (e) { set("idle", e.message || "Something went wrong. Try again."); }
    finally { busy = false; btn.disabled = false; }
  }

  async function speak(text) {
    if (!text) return;
    set("speaking", "Speaking");
    const r = await fetch("/api/speak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, level: o.level }) });
    if (!r.ok) { state.textContent = "The answer could not be read aloud; it is written below."; return; }
    const buf = await ctx.decodeAudioData(await r.arrayBuffer());
    await new Promise((done) => {
      playing = ctx.createBufferSource(); playing.buffer = buf; playing.connect(ctx.destination);
      playing.onended = done; playing.start();
    });
    playing = null;
  }

  // The question is the patient's own speech and the answer is model text, so both go in as text nodes, never as HTML
  function show(a) {
    const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
    const parts = [node("p", "asst-q", `"${a.question ?? ""}"`)];
    if (a.head) parts.push(node("p", "asst-head", a.head));
    if (a.body) parts.push(node("p", "asst-body", a.body));
    if (a.askDoctor) parts.push(node("p", "asst-doc", "Ask your doctor at the next visit."));
    // a javascript: link would survive as text, so only https pages become links
    const sources = (a.sources || []).filter((s) => /^https:\/\//i.test(String(s.url)));
    if (sources.length) {
      const ol = node("ol", "asst-src");
      for (const s of sources) {
        const li = node("li"), link = node("a", null, s.title);
        link.href = s.url; link.target = "_blank"; link.rel = "noopener noreferrer";
        li.append(link, s.sample ? " (sample)" : "");
        ol.append(li);
      }
      parts.push(ol);
    }
    parts.push(node("div", "asst-note", "Based on your visit. Not medical advice."));
    out.replaceChildren(...parts);
    out.hidden = false;
  }

  btn.addEventListener("pointerdown", (e) => { e.preventDefault(); btn.setPointerCapture(e.pointerId); start(); });
  btn.addEventListener("pointerup", stop);
  btn.addEventListener("pointercancel", stop);
  btn.addEventListener("contextmenu", (e) => e.preventDefault());
  btn.addEventListener("keydown", (e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); start(); } });
  btn.addEventListener("keyup", (e) => { if (e.key === " " || e.key === "Enter") stop(); });

  return {
    update(next) { Object.assign(o, next); },
    destroy() { if (stream) stream.getTracks().forEach((t) => t.stop()); if (ctx) ctx.close(); el.innerHTML = ""; },
  };
}

if (typeof window !== "undefined") window.mountAssistant = mountAssistant;
