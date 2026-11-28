// Live mode: microphone or typed transcript -> /api/live/prompt (Gemini) -> the 3D body points at the structures (D-022).
(function () {
  "use strict";
  var $ = function (s) { return document.querySelector(s); };
  var ta = $("#transcript"), interim = $("#interim"), lastSent = "", busy = false, again = false;
  // One visit per page load, so /api/live/answer and /api/live/summary can be tried on what was said here.
  var VISIT = "live-" + Date.now().toString(36);
  var REGION_NAMES = { "left-knee": "Left knee", "right-knee": "Right knee", "lumbar-spine": "Lumbar spine", "body": "Whole body" };
  // ?region=left-knee carries over what the MRI intake found.
  var want = new URLSearchParams(location.search).get("region");
  if (REGION_NAMES[want]) $("#region").value = want;

  // Sample scripts written for this page, not a real visit.
  var SCRIPTS = {
    knee: "Hello, thanks for coming in. So I have looked at your MRI. Your left knee has a partial tear of the anterior cruciate ligament, the ACL. That is the band inside the knee that keeps the shin bone from sliding forward. The menisci look fine.",
    shoulder: "Hello, I have looked at the MRI of your right shoulder. The supraspinatus, one of the rotator cuff muscles, has a full tear. The other muscles of the rotator cuff look fine.",
    spine: "Hello, I have looked at the MRI of your lower back. The bones themselves are fine. The disc between L4 and L5 is herniated, it has slipped out a little and presses on a nerve. The disc below it, L5-S1, looks normal.",
  };

  // ---- speech to text: Gemini hears the live transcript (D-024); Gradium and the browser's own recognition stay as fallbacks
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition, rec = null, listening = false;
  var health = fetch("/api/health").then(function (r) { return r.json(); }).catch(function () { return {}; });
  // The other engines stay selectable as fallbacks for the stage: ?stt=browser or ?stt=gradium starts on that one.
  var sttPick = $("#stt"), wantStt = new URLSearchParams(location.search).get("stt");
  function sttNote() {
    $("#micBtn").disabled = !sttPick.value;
    $("#micNote").textContent = sttPick.value === "gemini" ? "Speech recognition: Gemini, a phrase at a time."
      : sttPick.value === "gradium" ? "Speech recognition: Gradium, a phrase at a time."
      : sttPick.value ? "Speech recognition: the browser's own (Chrome sends the audio to Google)."
      : "No speech recognition here: add a Gemini key, open the page in Chrome, or type.";
  }
  health.then(function (h) {
    var mic = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia), can = { gemini: !!h.gemini && mic, gradium: !!h.gradium && mic, browser: !!SR };
    Array.prototype.forEach.call(sttPick.options, function (o) { o.disabled = !can[o.value]; });
    sttPick.value = can[wantStt] ? wantStt : can.gemini ? "gemini" : can.browser ? "browser" : can.gradium ? "gradium" : "";
    sttNote();
  });
  sttPick.addEventListener("change", function () { if (listening) stopMic(); sttNote(); });
  function setListening(on) {
    listening = on; $("#micBtn").textContent = on ? "Stop listening" : "Start listening"; $("#micBtn").className = on ? "rec" : "primary";
    if (!on) interim.textContent = "";
  }
  // A spoken phrase points at once: waiting for two full stops would wait on punctuation the recogniser may not write.
  function addFinal(text) { if (!text) return; ta.value = (ta.value + " " + text.trim()).trim(); draw(); }
  $("#micBtn").addEventListener("click", function () {
    if (listening) { stopMic(); return; }
    if (sttPick.value === "browser") startBrowser(); else startPhrases(PHRASE[sttPick.value]);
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

  // Gemini and Gradium: record 24 kHz mono PCM, cut it at pauses, send each phrase to the server in order.
  var PHRASE = {
    gemini: { name: "Gemini", url: function () { return "/api/live/transcribe"; } },
    gradium: { name: "Gradium", url: function () { return "/api/transcribe"; } },
  };
  function startPhrases(engine) {
    navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }).then(function (stream) {
      // the device's own rate, not 24 kHz: Firefox cannot connect a microphone to a context of another rate
      var ctx = new (window.AudioContext || window.webkitAudioContext)();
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
          return fetch(engine.url(), { method: "POST", headers: { "Content-Type": "audio/pcm" }, body: body })
            .then(function (r) { return r.json(); }).then(function (j) { if (j.text) { showErr(""); addFinal(j.text); } else showErr(j.error ? j.error.message : engine.name + " heard that phrase but returned no words."); })
            .catch(function () { showErr(engine.name + " could not be reached."); })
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
        // a phrase ends at a pause of 0.4 s, or after 10 s of talking
        if ((voiced > 0.5 && silent > 0.4) || voiced + silent > 10) flush();
        if (voiced === 0 && chunks.length > 4) chunks.shift();
      };
      src.connect(proc); proc.connect(ctx.destination);
      stopMic = function () { flush(); proc.disconnect(); src.disconnect(); stream.getTracks().forEach(function (tr) { tr.stop(); }); ctx.close(); setListening(false); };
      setListening(true); interim.textContent = "Listening";
    }).catch(function () { $("#micNote").textContent = "The microphone is blocked. Allow it in the browser and try again."; });
  }
  function resample(pcm, from, to) {
    // each output sample is the mean of the input samples it covers, so high hiss does not fold into the voice
    var step = from / to, out = new Int16Array(Math.floor(pcm.length / step));
    for (var i = 0; i < out.length; i++) {
      var a = Math.floor(i * step), b = Math.max(a + 1, Math.min(pcm.length, Math.floor((i + 1) * step))), sum = 0;
      for (var j = a; j < b; j++) sum += pcm[j];
      out[i] = sum / (b - a);
    }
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

  // ---- when to point: every two new sentences, or on demand
  function sentences(s) { return (s.match(/[.!?](\s|$)/g) || []).length; }
  function maybeDraw() { if (sentences(ta.value) - sentences(lastSent) >= 2) draw(); }
  ta.addEventListener("input", function () { clearTimeout(ta._t); ta._t = setTimeout(maybeDraw, 900); });
  $("#drawBtn").addEventListener("click", function () { draw(); });
  $("#clearBtn").addEventListener("click", function () { ta.value = ""; lastSent = ""; clearAll(); });
  document.querySelectorAll("[data-script]").forEach(function (b) {
    b.addEventListener("click", function () { playScript(SCRIPTS[b.dataset.script]); });
  });
  // ?script=knee plays that sample straight away, for a rehearsed demo
  var auto = new URLSearchParams(location.search).get("script");
  if (Object.prototype.hasOwnProperty.call(SCRIPTS, auto)) setTimeout(function () { playScript(SCRIPTS[auto]); }, 0);
  function playScript(text) {
    ta.value = ""; lastSent = ""; $("#region").value = "";
    var words = text.split(" "), i = 0;
    (function tick() {
      if (i >= words.length) { draw(); return; }
      ta.value += (i ? " " : "") + words[i++]; if (/[.!?]$/.test(words[i - 1])) maybeDraw();
      setTimeout(tick, 70);
    })();
  }

  // ---- transcript -> the structures to point at
  function post(url, body) {
    return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error((j.error && j.error.message) || ("HTTP " + r.status)); return j; }); });
  }
  function draw() {
    var text = ta.value.trim(); if (!text) return;
    if (busy) { again = true; return; }
    busy = true; lastSent = text; showErr("");
    var t0 = performance.now();
    post("/api/live/prompt", { visitId: VISIT, transcript: text, region: $("#region").value || undefined, level: $("#level").value }).then(function (a) {
      var src = $("#source"); src.hidden = false; src.textContent = a.source === "gemini" ? "Gemini" : "Sample: word rules, no Gemini key";
      $("#timing").textContent = REGION_NAMES[a.region] + ", " + ((performance.now() - t0) / 1000).toFixed(1) + " s";
      window.liveScene.focus(a); marks(a); facts(a); said(a);
    }).catch(function (e) { showErr(e.message); }).then(function () {
      busy = false; if (again) { again = false; draw(); }
    });
  }

  // ---- render
  function clearAll() { ["#marks", "#facts", "#said"].forEach(function (s) { $(s).replaceChildren(); }); $("#saidHead").hidden = true; $("#speakBtn").hidden = true; $("#timing").textContent = ""; window.liveScene.reset(); }
  function marks(a) {
    $("#marks").replaceChildren.apply($("#marks"), a.marks.map(function (m) {
      var chip = document.createElement("span");
      chip.className = "pill " + (m.kind === "damaged" ? "red" : "amber");
      chip.textContent = m.label + (m.note ? ": " + m.note : "");
      return chip;
    }));
  }
  function facts(a) {
    $("#facts").replaceChildren.apply($("#facts"), (a.facts || []).map(function (f) {
      var li = document.createElement("li"), b = document.createElement("b");
      b.textContent = f.head; li.append(b, " " + f.body); return li;
    }));
    $("#speakBtn").hidden = !(a.facts || []).length;
  }
  // The doctor's own sentences with the structures each one names: what the take-home report is built from.
  function said(a) {
    var label = {}; a.marks.forEach(function (m) { label[m.id] = m.label; });
    $("#said").replaceChildren.apply($("#said"), a.segments.map(function (s) {
      var li = document.createElement("li"), q = document.createElement("q");
      q.textContent = s.text;
      li.append(q, " " + s.ids.map(function (id) { return label[id] || id.replace(/_/g, " "); }).join(", "));
      return li;
    }));
    $("#saidHead").hidden = !a.segments.length;
  }
  $("#speakBtn").addEventListener("click", readAloud);
  function showErr(m) { var e = $("#err"); e.textContent = m || ""; e.hidden = !m; }
})();
