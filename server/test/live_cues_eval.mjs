// Eval for the spoken cues that move the live knee walk-throughs on: each phrasing is spoken by several macOS `say`
// voices, sent to the transcribe route the browser uses, and the answer is tested against the cue regex of its step.
// The speech is generated sample audio, not a person: it measures accent, speed and hall noise, not a real doctor.
// Not a *.test.mjs file on purpose: every phrase is a paid Gemini call, and the free gate must never make one (D-005).
// Usage: node server/test/live_cues_eval.mjs [--base http://localhost:8787] [--audio <dir>] [--json <file>]
//   [--fixture <file>] [--voices Samantha,Daniel] [--conditions clean,hall,fast] [--concurrency 8] [--snr 10]
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const run = promisify(execFile);
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const BASE = (opt("--base") || "http://localhost:8787").replace(/\/+$/, "");
const AUDIO = opt("--audio") || path.join(tmpdir(), "live-cues-audio");
const JSON_OUT = opt("--json");
const FIXTURE = opt("--fixture");
const CONCURRENCY = Number(opt("--concurrency")) || 8;
const SNR_DB = Number(opt("--snr") ?? 10);
const RATE = 24_000;

// A copy of the cue table the stage listens with (`CUES` in web/src/stage/liveAnimation.ts, D-045); when that
// table changes, change this one with it.
const CUES = {
  "acl-job": /\b(stops?|stopping|prevents?|steadies|studies|steady|stabili\w*|job|function|role|purpose|keeps?( the| your| it)? (shin\w*|knee|tibia|it)|what (it|the acl|the ligament) does)\b/,
  injury: /\b((?<!what )happen\w*|how (it|you|this|the acl) (tore|got|was)|twisted|land(s|ed|ing)?|jump\w*|tackl\w*|collision|contact|hit\w*|blow|buckl\w*|(chang\w*|other|another) direction)\b/,
  "slides-forward": /\b(slides? (further |too far |more )?forward|slid\w* (more|further)|further forward|(moves?|goes) (more|further)|more (to )?(the )?(front|forward)|torn through|without (it|the acl|the ligament|an acl))\b|^(?!.*\b(stop|keep|prevent)).*\bsliding forward\b/,
  "pivot-shift": /\b(pivot\w*|gives? way|giving way|gave way|slips?|slipp\w*|out of place|drops? back|jumps? (out|forward))\b/,
  "harvest-hamstring": /\b(hamstrings?|harvest\w*|semitendinosus|gracilis|stripper|upper (shin\w*|tibia)|graft is taken|take the graft)\b/,
  "clear-remnant": /\b(clear(s|ed|ing)?|remains|remnants?|clean(s|ed|ing)?|tid(y|ies|ied)|shav\w*|what('s| is| stays) left|old (broken |torn )?(ligament|acl))\b/,
  tunnels: /\b(tunnels?|holes?|drill\w*)\b/,
  "pass-graft": /\b(pull\w*|thread\w*|feed\w*|pass(es|ed|ing)? the (graft|new)|(is|gets|are) passed|bring\w* (it|the graft|the new ligament)|graft goes (in|through)|through the (tunnel|hole))\b/,
  "fix-hamstring": /\b(fix\w*|screws?|buttons?|secur\w*|anchor\w*)\b/,
  "graft-heals": /\b(heal\w*|weeks|months|recover\w*|remodel\w*|year)\b/,
  "graft-holds": /\b((it|knee|ligament|graft) (holds|keeps|is holding)|holds (again|it|the shin\w*|the knee|the tibia)|stable|steady|test\w*|shin\w*( bone)? is pulled|pull (the|on the) (shin\w*|tibia))\b/,
};

// The first phrasing of each step is its cue-card line. The rest only reword what server/treatments/knee.json says
// about that step (graft-holds has no step there yet, so its lines stay with the shot: the new ligament holds the knee).
const PHRASES = {
  "acl-job": [
    "It stops the shin bone sliding forward.",
    "Its job is to stop the shin sliding forward.",
    "It steadies the knee when it turns.",
    "The ACL keeps the shin bone from sliding forward.",
    "It prevents the shin bone sliding forward.",
  ],
  injury: [
    "You twisted it when you landed.",
    "It tore when you changed direction quickly.",
    "This is how it happened.",
    "You landed badly from a jump.",
    "Your knee buckled inward and the ligament tore.",
  ],
  "slides-forward": [
    "Without it, the shin bone slides forward.",
    "Now the shin bone slides further forward.",
    "Without the ACL, the shin slides forward.",
    "Watch the shin bone sliding forward.",
    "It slides further than in a healthy knee.",
  ],
  "pivot-shift": [
    "This is the pivot shift.",
    "The shin bone slips forward and drops back.",
    "That is why your knee gives way.",
    "This is what you feel as giving way.",
    "Doctors call this the pivot shift.",
  ],
  "harvest-hamstring": [
    "We take a piece of your hamstring.",
    "First we harvest a hamstring tendon.",
    "The graft comes from your hamstring tendons.",
    "We harvest the graft through a small cut.",
    "We use a tendon from your hamstrings.",
  ],
  "clear-remnant": [
    "We clear away the remains.",
    "We remove what is left of the torn ACL.",
    "The remnants of the torn ACL are removed.",
    "We clean away the torn ACL.",
    "We're clearing out the old ligament.",
  ],
  tunnels: [
    "Next we drill two tunnels.",
    "We drill a tunnel in each bone.",
    "A tunnel in the thigh bone and the shin.",
    "Now we're drilling into the bone.",
    "The tunnels sit where the old ACL was.",
  ],
  "pass-graft": [
    "The graft is pulled through.",
    "We pass the graft through the tunnels.",
    "We pull it up into the thigh bone.",
    "The graft is threaded through the shin bone first.",
    "Now we pull the new ligament through.",
  ],
  "fix-hamstring": [
    "We fix it with a screw and a button.",
    "The graft is fixed at both ends.",
    "A small screw holds it in the bone.",
    "We secure it with a small metal button.",
    "Then we fix both ends in place.",
  ],
  "graft-heals": [
    "Over the next weeks it heals.",
    "The graft heals into the bone.",
    "Over the following weeks the ends attach to bone.",
    "Healing inside the joint can take over a year.",
    "The ends heal and attach to the bone.",
  ],
  "graft-holds": [
    "And now the knee holds again.",
    "The new ligament holds the knee.",
    "Now the new ligament is holding it.",
    "Now the knee is stable again.",
    "The new graft keeps the knee steady.",
  ],
};

// US, UK and Indian English, then a German and a Brazilian voice reading the English text: the demo doctor may
// speak English with either accent.
const VOICES = (opt("--voices") || "Samantha,Daniel,Rishi,Anna,Luciana").split(",");
const CONDITIONS = (opt("--conditions") || "clean,hall,fast").split(",");

// Hall chatter made of other `say` voices; none of these lines may hold a cue word, or the noise itself could
// move a step on and the score would credit the wrong speaker.
const BABBLE = [
  ["Fred", "Has anyone seen the charger for the laptop? I left it near the coffee machine this morning."],
  ["Karen", "The pizza is on the second floor, next to the big screen. Grab some before it is gone."],
  ["Moira", "Our team is building a tool for invoices. We need one more person who knows databases."],
  ["Tessa", "Can you test the projector before the judges arrive? The cable is under the table."],
  ["Aman", "I have not slept since Friday, but the demo finally works on my phone."],
  ["Reed (English (US))", "Where is the bathroom? Is it down the corridor or up the stairs by the entrance?"],
];
for (const [, line] of BABBLE) for (const [step, re] of Object.entries(CUES)) {
  if (re.test(line.toLowerCase())) throw new Error(`babble line holds a ${step} cue: ${line}`);
}
for (const [step, list] of Object.entries(PHRASES)) for (const said of list) {
  if (!CUES[step].test(said.toLowerCase())) throw new Error(`phrase holds no ${step} cue: ${said}`);
}

const exists = (f) => access(f).then(() => true, () => false);

// `say` writes extra chunks (FLLR, LIST) before the samples on some voices, so the samples are found by walking the
// chunks rather than by assuming a 44-byte header.
function wavSamples(buf) {
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") throw new Error("not a RIFF/WAVE file");
  let at = 12, fmt = null;
  while (at + 8 <= buf.length) {
    const id = buf.toString("ascii", at, at + 4), size = buf.readUInt32LE(at + 4), body = at + 8;
    if (id === "fmt ") fmt = { format: buf.readUInt16LE(body), channels: buf.readUInt16LE(body + 2), rate: buf.readUInt32LE(body + 4), bits: buf.readUInt16LE(body + 14) };
    if (id === "data") {
      if (!fmt || fmt.format !== 1 || fmt.channels !== 1 || fmt.rate !== RATE || fmt.bits !== 16) throw new Error(`unexpected WAV format ${JSON.stringify(fmt)}`);
      const end = Math.min(buf.length, body + size);
      const out = new Float32Array((end - body) >> 1);
      for (let i = 0; i < out.length; i++) out[i] = buf.readInt16LE(body + 2 * i) / 32768;
      return out;
    }
    at = body + size + (size & 1);
  }
  throw new Error("no data chunk");
}

async function speak(voice, text, rate, file) {
  if (!(await exists(file))) {
    await run("say", ["-v", voice, "-o", file, "--file-format=WAVE", "--data-format=LEI16@24000", ...(rate ? ["-r", String(rate)] : []), text]);
  }
  return wavSamples(await readFile(file));
}

// Seeded, so a rerun mixes the same noise under the same phrase and two runs can be compared.
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rms = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / Math.max(1, x.length));

// The level of speech is taken over the 20 ms frames that carry it, so the quiet head and tail `say` leaves around a
// phrase do not make the voice look softer than it is and push the real SNR below the one asked for.
function speechLevel(x) {
  const n = 480, frames = [];
  for (let i = 0; i + n <= x.length; i += n) frames.push(rms(x.subarray(i, i + n)));
  const top = Math.max(...frames, 1e-9);
  const voiced = frames.filter((f) => f > top * 0.1);
  return Math.sqrt(voiced.reduce((s, f) => s + f * f, 0) / Math.max(1, voiced.length));
}

// Six talkers at once plus pink noise: a crowd where no single sentence can be followed, over the hum of a hall.
async function hallNoise() {
  const seconds = 40, len = seconds * RATE, mix = new Float32Array(len), r = rng(7);
  for (const [i, [voice, text]] of BABBLE.entries()) {
    const talk = await speak(voice, text, 175 + 10 * i, path.join(AUDIO, `babble-${i}.wav`));
    const gain = 1 / Math.max(1e-6, speechLevel(talk));
    let at = Math.floor(r() * talk.length);
    for (let k = 0; k < len; k++) { mix[k] += talk[at] * gain; at = (at + 1) % talk.length; }
  }
  // Paul Kellet's filter turns white noise into pink, closer to the rumble of a big room than white hiss.
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  const pink = new Float32Array(len);
  for (let k = 0; k < len; k++) {
    const w = r() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
    pink[k] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362; b6 = w * 0.115926;
  }
  // Pink sits 6 dB under the babble, so the crowd dominates the way it does next to a busy table.
  const pg = (rms(mix) / rms(pink)) * 0.5;
  for (let k = 0; k < len; k++) mix[k] += pink[k] * pg;
  return mix;
}

// The browser keeps a little audio before the first word and sends the 0.4 s pause that ended the phrase
// (web/src/live/phrases.ts), so every phrase carries the same lead and tail here.
const LEAD = Math.round(0.2 * RATE), TAIL = Math.round(0.4 * RATE);
function toPcm(speech, noise, seed) {
  const len = LEAD + speech.length + TAIL, out = new Float32Array(len);
  out.set(speech, LEAD);
  if (noise) {
    const r = rng(seed), start = Math.floor(r() * (noise.length - len));
    const seg = noise.subarray(start, start + len);
    const gain = speechLevel(speech) / (rms(seg) * 10 ** (SNR_DB / 20));
    for (let k = 0; k < len; k++) out[k] += seg[k] * gain;
  }
  const peak = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const scale = peak > 0.98 ? 0.98 / peak : 1;
  const pcm = Buffer.alloc(len * 2);
  for (let k = 0; k < len; k++) pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(out[k] * scale * 32767))), k * 2);
  return pcm;
}

async function transcribe(pcm) {
  const t = Date.now();
  try {
    const r = await fetch(`${BASE}/api/live/transcribe`, { method: "POST", headers: { "Content-Type": "audio/pcm" }, body: pcm, signal: AbortSignal.timeout(30_000) });
    const body = await r.text();
    let json = null; try { json = JSON.parse(body); } catch {}
    return { status: r.status, text: json && typeof json.text === "string" ? json.text : null, seconds: (Date.now() - t) / 1000, error: r.ok ? null : body.slice(0, 120) };
  } catch (e) { return { status: 0, text: null, seconds: (Date.now() - t) / 1000, error: e.name || "fetch failed" }; }
}

async function pool(items, n, work) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (next < items.length) await work(items[next++]); }));
}

await mkdir(AUDIO, { recursive: true });
const noise = CONDITIONS.includes("hall") ? await hallNoise() : null;
const jobs = [];
for (const condition of CONDITIONS) for (const voice of VOICES) for (const [step, list] of Object.entries(PHRASES)) {
  list.forEach((said, i) => jobs.push({ condition, voice, step, i, said }));
}
const slug = (s) => s.replace(/[^a-z0-9]+/gi, "_");
let done = 0;
await pool(jobs, CONCURRENCY, async (j) => {
  const fast = j.condition === "fast";
  const speech = await speak(j.voice, j.said, fast ? 220 : null, path.join(AUDIO, `${slug(j.voice)}-${fast ? "r220" : "r0"}-${j.step}-${j.i}.wav`));
  const pcm = toPcm(speech, j.condition === "hall" ? noise : null, 1000 + jobs.indexOf(j));
  Object.assign(j, { audioSeconds: pcm.length / 2 / RATE }, await transcribe(pcm));
  j.heard = j.text ?? "";
  j.match = CUES[j.step].test(j.heard.toLowerCase());
  if (++done % 50 === 0) process.stderr.write(`${done}/${jobs.length}\n`);
});

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN; };
console.log(`\nmatched / total, per step and condition (${VOICES.join(", ")}; hall = babble + pink at ${SNR_DB} dB SNR)`);
console.log(["step".padEnd(18), ...CONDITIONS.map((c) => c.padStart(8))].join(" "));
for (const step of Object.keys(PHRASES)) {
  console.log([step.padEnd(18), ...CONDITIONS.map((c) => { const r = jobs.filter((j) => j.step === step && j.condition === c); return `${r.filter((j) => j.match).length}/${r.length}`.padStart(8); })].join(" "));
}
console.log("\nmatched / total, per voice and condition");
for (const voice of VOICES) {
  console.log([voice.padEnd(18), ...CONDITIONS.map((c) => { const r = jobs.filter((j) => j.voice === voice && j.condition === c); return `${r.filter((j) => j.match).length}/${r.length}`.padStart(8); })].join(" "));
}
console.log("\nlatency of the route, seconds");
for (const c of CONDITIONS) {
  const s = jobs.filter((j) => j.condition === c).map((j) => j.seconds);
  console.log(`${c.padEnd(8)} median ${median(s).toFixed(2)}  worst ${Math.max(...s).toFixed(2)}  n=${s.length}`);
}
const misses = jobs.filter((j) => !j.match);
console.log(`\nmisses (${misses.length})`);
for (const j of misses) console.log(`${j.step} | ${j.voice} | ${j.condition} | said: ${j.said} | heard: ${JSON.stringify(j.heard)}${j.error ? ` | ${j.status} ${j.error}` : ""}`);
const empty = jobs.filter((j) => !j.heard.trim());
console.log(`\nempty or failed answers (${empty.length})`);
for (const j of empty) console.log(`${j.step} | ${j.voice} | ${j.condition} | said: ${j.said} | status ${j.status}${j.error ? ` ${j.error}` : ""}`);

if (JSON_OUT) await writeFile(JSON_OUT, JSON.stringify(jobs.map(({ condition, voice, step, said, heard, match, seconds, status, error }) => ({ condition, voice, step, said, heard, match, seconds, status, error })), null, 1));
if (FIXTURE) {
  const rows = jobs.filter((j) => j.condition === "clean" && j.i === 0).map(({ step, voice, said, heard }) => ({ step, voice, said, heard }));
  const note = `Generated speech, not a person: macOS say (${VOICES.join(", ")}) reading each step's cue-card line, clean, ` +
    `sent as 24 kHz PCM to POST /api/live/transcribe (server/routes/live.mjs, Gemini) by server/test/live_cues_eval.mjs on ${new Date().toISOString().slice(0, 10)}.`;
  await writeFile(FIXTURE, JSON.stringify({ sample: true, note, rows }, null, 2) + "\n");
}
