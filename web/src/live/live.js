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

  // ---- speech to text (the browser's own recognition; works in Chrome)
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition, rec = null, listening = false;
  if (!SR) { $("#micBtn").disabled = true; $("#micNote").textContent = "This browser has no speech recognition. Open the page in Chrome, or type, or use a demo script."; }
  $("#micBtn").addEventListener("click", function () {
    if (!SR) return;
    if (listening) { rec.stop(); return; }
    rec = new SR(); rec.lang = "en-GB"; rec.continuous = true; rec.interimResults = true;
    rec.onresult = function (e) {
      var fin = "", mid = "";
      for (var i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) fin += e.results[i][0].transcript; else mid += e.results[i][0].transcript;
      }
      if (fin) { ta.value = (ta.value + " " + fin.trim()).trim(); maybeDraw(); }
      interim.textContent = mid;
    };
    rec.onerror = function (e) { $("#micNote").textContent = "Speech recognition stopped: " + e.error + ". Chrome needs microphone permission."; };
    rec.onend = function () { listening = false; $("#micBtn").textContent = "Start listening"; $("#micBtn").className = "primary"; interim.textContent = ""; };
    rec.start(); listening = true; $("#micBtn").textContent = "Stop listening"; $("#micBtn").className = "rec";
    $("#micNote").textContent = "Listening. Chrome sends the audio to Google for recognition.";
  });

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
    svg.querySelectorAll("script,foreignObject").forEach(function (n) { n.remove(); });
    svg.querySelectorAll("*").forEach(function (n) { Array.prototype.slice.call(n.attributes).forEach(function (a) { if (/^on/i.test(a.name) || /^(href|xlink:href)$/i.test(a.name) && !/^#/.test(a.value)) n.removeAttribute(a.name); }); });
    svg.removeAttribute("width"); svg.removeAttribute("height");
    box.appendChild(document.importNode(svg, true));
  }
  function words(s) { return String(s).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean); }
  function sameOrClose(a, b) { if (a === b) return true; var x = words(a), y = words(b); return x.length && x.every(function (w) { return y.indexOf(w) >= 0; }); }
  function mark(plan) {
    var svg = $("#diagram svg"), chips = "";
    (plan.marks || []).forEach(function (m) {
      var hit = false;
      if (svg) svg.querySelectorAll("g[data-part]").forEach(function (g) {
        if (!sameOrClose(m.partId, g.getAttribute("data-part"))) return;
        hit = true; g.classList.add("mk");
        g.querySelectorAll("*").forEach(function (el) { var f = el.getAttribute("fill"); if (f && f !== "none" && f !== "#000000") el.setAttribute("fill", m.kind === "damaged" ? "#e5484d" : "#f5a623"); });
      });
      chips += '<span class="pill ' + (m.kind === "damaged" ? "red" : "") + '">' + esc(m.partId.replace(/-/g, " ")) + (m.note ? ": " + esc(m.note) : "") + (hit ? "" : " (not found in the drawing)") + "</span>";
    });
    $("#marks").innerHTML = chips;
  }
  function facts(plan) { $("#facts").innerHTML = (plan.facts || []).map(function (f) { return "<li><b>" + esc(f.head) + "</b> " + esc(f.body) + "</li>"; }).join(""); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function showErr(m) { var e = $("#err"); e.textContent = m || ""; e.hidden = !m; }
})();
