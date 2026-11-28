// Live mode: microphone or typed transcript -> /api/live/prompt (Gemini) -> /api/diagram (F13) -> marked SVG.
(function () {
  "use strict";
  var $ = function (s) { return document.querySelector(s); };
  var ta = $("#transcript"), interim = $("#interim"), lastSent = "", lastPrompt = "", busy = false, again = false;

  var SCRIPTS = {
    knee: "Hello, thanks for coming in. So I have looked at your MRI. Your left knee has a partial tear of the anterior cruciate ligament, the ACL. That is the band inside the knee that keeps the shin bone from sliding forward. The menisci look fine.",
    mi: "Good morning. The tests show you had a small heart attack. One of the coronary arteries, the left one, was blocked by a clot. Part of the heart muscle did not get enough oxygen for a while. We opened the artery with a stent.",
    af: "Your ECG shows atrial fibrillation. The two upper chambers of your heart, the atria, are quivering instead of beating in a steady rhythm. That is why your pulse feels irregular and you feel tired.",
  };

  // ---- speech to text: Gradium when the server has its key, otherwise the browser's own recognition (Chrome)
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition, rec = null, listening = false, useGradium = false;
  var health = fetch("/api/health").then(function (r) { return r.json(); }).catch(function () { return {}; });
  health.then(function (h) {
    useGradium = !!h.gradium && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    if (useGradium) { $("#micNote").textContent = "Speech recognition: Gradium."; return; }
    if (!SR) { $("#micBtn").disabled = true; $("#micNote").textContent = "No speech recognition here: open the page in Chrome, add a Gradium key, or type."; }
    else $("#micNote").textContent = "Speech recognition: the browser's own (Chrome sends the audio to Google).";
  });
  function setListening(on) {
    listening = on; $("#micBtn").textContent = on ? "Stop listening" : "Start listening"; $("#micBtn").className = on ? "rec" : "primary";
    if (!on) interim.textContent = "";
  }
  function addFinal(text) { if (!text) return; ta.value = (ta.value + " " + text.trim()).trim(); maybeDraw(); }
  $("#micBtn").addEventListener("click", function () {
    if (listening) { stopMic(); return; }
    if (useGradium) startGradium(); else startBrowser();
  });
  var stopMic = function () {};

  function startBrowser() {
    if (!SR) return;
    rec = new SR(); rec.lang = "en-GB"; rec.continuous = true; rec.interimResults = true;
    rec.onresult = function (e) {
      var fin = "", mid = "";
      for (var i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) fin += e.results[i][0].transcript; else mid += e.results[i][0].transcript;
      }
      addFinal(fin); interim.textContent = mid;
    };
    rec.onerror = function (e) { $("#micNote").textContent = "Speech recognition stopped: " + e.error + "."; };
    rec.onend = function () { setListening(false); };
    stopMic = function () { rec.stop(); };
    rec.start(); setListening(true);
  }

  // Gradium: record 24 kHz mono PCM, cut it at pauses, send each phrase to /api/transcribe in order.
  function startGradium() {
    navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }).then(function (stream) {
      var ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });
      var src = ctx.createMediaStreamSource(stream), proc = ctx.createScriptProcessor(4096, 1, 1);
      var rate = ctx.sampleRate, chunks = [], voiced = 0, silent = 0, floor = 0.004, queue = Promise.resolve();
      function flush() {
        if (!chunks.length) return;
        var n = chunks.reduce(function (s, c) { return s + c.length; }, 0), pcm = new Int16Array(n), o = 0;
        chunks.forEach(function (c) { for (var i = 0; i < c.length; i++) { var v = Math.max(-1, Math.min(1, c[i])); pcm[o++] = v < 0 ? v * 0x8000 : v * 0x7fff; } });
        chunks = []; voiced = 0; silent = 0;
        var body = rate === 24000 ? pcm.buffer : resample(pcm, rate, 24000).buffer;
        interim.textContent = "Transcribing";
        queue = queue.then(function () {
          return fetch("/api/transcribe", { method: "POST", headers: { "Content-Type": "audio/pcm" }, body: body })
            .then(function (r) { return r.json(); }).then(function (j) { if (j.text) addFinal(j.text); else if (j.error) showErr(j.error.message); })
            .catch(function () { showErr("Gradium could not be reached."); })
            .then(function () { if (listening) interim.textContent = "Listening"; });
        });
      }
      proc.onaudioprocess = function (e) {
        var d = e.inputBuffer.getChannelData(0), sum = 0;
        for (var i = 0; i < d.length; i++) sum += d[i] * d[i];
        var rms = Math.sqrt(sum / d.length), secs = d.length / rate, speaking = rms > Math.max(0.012, floor * 3);
        if (!speaking) floor = floor * 0.95 + rms * 0.05;
        if (speaking || voiced > 0) chunks.push(new Float32Array(d));
        if (speaking) { voiced += secs; silent = 0; } else if (voiced > 0) silent += secs;
        // a phrase ends at a pause of 0.7 s, or after 10 s of talking
        if ((voiced > 0.5 && silent > 0.7) || voiced + silent > 10) flush();
        if (voiced === 0 && chunks.length > 4) chunks.shift();
      };
      src.connect(proc); proc.connect(ctx.destination);
      stopMic = function () { flush(); proc.disconnect(); src.disconnect(); stream.getTracks().forEach(function (tr) { tr.stop(); }); ctx.close(); setListening(false); };
      setListening(true); interim.textContent = "Listening";
    }).catch(function () { $("#micNote").textContent = "The microphone is blocked. Allow it in the browser and try again."; });
  }
  function resample(pcm, from, to) {
    var out = new Int16Array(Math.floor(pcm.length * to / from));
    for (var i = 0; i < out.length; i++) out[i] = pcm[Math.min(pcm.length - 1, Math.round(i * from / to))];
    return out;
  }

  // ---- read the facts aloud: Gradium when available, otherwise the browser's voice
  var player = null;
  function readAloud() {
    var text = Array.prototype.map.call(document.querySelectorAll("#facts li"), function (li) { return li.textContent; }).join(". ");
    if (!text) return;
    health.then(function (h) {
      if (!h.gradium) { try { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(text)); } catch (e) {} return; }
      $("#speakBtn").disabled = true;
      fetch("/api/speak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: text, level: $("#level").value }) })
        .then(function (r) { if (!r.ok) throw new Error("Gradium could not read this aloud."); return r.blob(); })
        .then(function (b) { if (player) player.pause(); player = new Audio(URL.createObjectURL(b)); return player.play(); })
        .catch(function (e) { showErr(e.message); })
        .then(function () { $("#speakBtn").disabled = false; });
    });
  }

  // ---- when to draw: every two new sentences, or on demand
  function sentences(s) { return (s.match(/[.!?](\s|$)/g) || []).length; }
  function maybeDraw() { if (sentences(ta.value) - sentences(lastSent) >= 2) draw(); }
  ta.addEventListener("input", function () { clearTimeout(ta._t); ta._t = setTimeout(maybeDraw, 900); });
  $("#drawBtn").addEventListener("click", function () { draw(true); });
  $("#clearBtn").addEventListener("click", function () { ta.value = ""; lastSent = ""; lastPrompt = ""; show(null); });
  document.querySelectorAll("[data-script]").forEach(function (b) {
    b.addEventListener("click", function () { playScript(SCRIPTS[b.dataset.script]); });
  });
  function playScript(text) {
    ta.value = ""; lastSent = ""; lastPrompt = "";
    var words = text.split(" "), i = 0;
    (function tick() {
      if (i >= words.length) { draw(); return; }
      ta.value += (i ? " " : "") + words[i++]; if (/[.!?]$/.test(words[i - 1])) maybeDraw();
      setTimeout(tick, 70);
    })();
  }

  // ---- transcript -> prompt -> drawing
  function post(url, body) {
    return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error((j.error && j.error.message) || ("HTTP " + r.status)); return j; }); });
  }
  function draw(force) {
    var text = ta.value.trim(); if (!text) return;
    if (busy) { again = true; return; }
    busy = true; lastSent = text; showErr("");
    var t0 = performance.now();
    post("/api/live/prompt", { transcript: text, level: $("#level").value }).then(function (plan) {
      var src = $("#source"); src.hidden = false; src.textContent = plan.source === "gemini" ? "Gemini" : "Sample answer, no Gemini key";
      if (!plan.f13Prompt) { $("#timing").textContent = "No body part named yet"; return null; }
      var t1 = performance.now();
      if (plan.f13Prompt === lastPrompt && !force) { mark(plan); facts(plan); return null; }
      lastPrompt = plan.f13Prompt; $("#prompt").textContent = plan.f13Prompt;
      $("#timing").textContent = "Drawing";
      return post("/api/diagram", { request: plan.f13Prompt }).then(function (d) {
        $("#timing").textContent = "Transcript to request " + ((t1 - t0) / 1000).toFixed(1) + " s, drawing " + d.seconds + " s";
        show(d.svg); mark(plan); facts(plan);
      });
    }).catch(function (e) { showErr(e.message); }).then(function () {
      busy = false; if (again) { again = false; draw(); }
    });
  }

  // ---- render
  function show(svgText) {
    var box = $("#diagram"); box.innerHTML = "";
    if (!svgText) { box.innerHTML = '<span class="muted">Waiting for the doctor to name a body part.</span>'; $("#marks").innerHTML = ""; $("#facts").innerHTML = ""; return; }
    var doc = new DOMParser().parseFromString(svgText, "image/svg+xml"), svg = doc.documentElement;
    if (!svg || svg.nodeName.toLowerCase() !== "svg") { showErr("F13 returned something that is not a drawing."); return; }
    // F13 output is untrusted: animate/set can rewrite an href to javascript: after this pass, and style or iframe can load other sites
    svg.querySelectorAll("script,foreignObject,style,iframe,a,animate,animateMotion,animateTransform,set").forEach(function (n) { n.remove(); });
    svg.querySelectorAll("*").forEach(function (n) { Array.prototype.slice.call(n.attributes).forEach(function (a) { if (/^on/i.test(a.name) || /^(href|xlink:href|src)$/i.test(a.name) && !/^#/.test(a.value.trim()) || /javascript:|url\(\s*(?!['"]?#)/i.test(a.value)) n.removeAttribute(a.name); }); });
    svg.removeAttribute("width"); svg.removeAttribute("height");
    box.appendChild(document.importNode(svg, true));
  }
  function words(s) { return String(s).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean); }
  function sameOrClose(a, b) { if (a === b) return true; var x = words(a), y = words(b); return x.length && x.every(function (w) { return y.indexOf(w) >= 0; }); }
  function mark(plan) {
    var svg = $("#diagram svg"), chips = $("#marks");
    chips.replaceChildren();
    (plan.marks || []).forEach(function (m) {
      var hit = false;
      if (svg) svg.querySelectorAll("g[data-part]").forEach(function (g) {
        if (!sameOrClose(m.partId, g.getAttribute("data-part"))) return;
        hit = true; g.classList.add("mk");
        g.querySelectorAll("*").forEach(function (el) { var f = el.getAttribute("fill"); if (f && f !== "none" && f !== "#000000") el.setAttribute("fill", m.kind === "damaged" ? "#e5484d" : "#f5a623"); });
      });
      var chip = document.createElement("span");
      chip.className = "pill " + (m.kind === "damaged" ? "red" : "");
      chip.textContent = String(m.partId).replace(/-/g, " ") + (m.note ? ": " + m.note : "") + (hit ? "" : " (not found in the drawing)");
      chips.appendChild(chip);
    });
  }
  function facts(plan) {
    $("#facts").replaceChildren.apply($("#facts"), (plan.facts || []).map(function (f) {
      var li = document.createElement("li"), b = document.createElement("b");
      b.textContent = f.head; li.append(b, " " + f.body); return li;
    }));
    $("#speakBtn").hidden = !(plan.facts || []).length;
  }
  $("#speakBtn").addEventListener("click", readAloud);
  function showErr(m) { var e = $("#err"); e.textContent = m || ""; e.hidden = !m; }
})();
