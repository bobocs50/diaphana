# Shortlist and decision

**Recommendation (from the board):** go for the Distil track with a consumer app the jury can feel. **Amtsbrief first, scam guard second.** Pick the open-source scout (Open track) instead only if the team believes in it and someone can make the pitch really strong.

## Sharper options
1. **Amtsbrief, offline (Distil, top pick).** Snap a German official letter and get the deadline, amount, action and consequence in English. Nothing is uploaded. Model: OCR text to JSON, 2B–4B. Measure: exact match on deadline and amount vs base, teacher and cloud. Demo: airplane mode, the deadline lands in the calendar, and the summary is read aloud.
2. **Scam-call guard for parents (Distil).** The phone listens to a call and warns mid-sentence, offline. Model: transcript chunk to scam/legit, tactic and trigger quote. 0.6B–0.8B plus whisper.cpp. Measure: accuracy and latency vs cloud. Demo: a fake bank call on a speaker, with the warning inside a second.
3. **Open-source scout with receipts (Open).** Paste anything trending on X and get a verdict in 30 s, with a live ranking of real projects. Every score links to its evidence (hype vs substance). Partners: Tavily, Aikido, ClickHouse, Distil. Risk: it can look like a dashboard, so it needs one deep technical piece.
4. Glasses letter reader (stretch goal): Amtsbrief on smart glasses via the Meta Mock Device Kit. Only after the base version works.
5. Voice care-shift handover: a nurse speaks the handover and gets a structured, redacted report. Harder for a jury to feel in a minute.

## Novelty warnings
Distil already published smart-home, PII, shell-command and voice-banking models. Private-docs chat, a home assistant and personal info on the iPhone all score low on novelty. The open gap is **one document type, a strict schema and a measured score**.

## First steps on Saturday
1. Sign up for Distil Labs and post the account email in Slack #general for +$150.
2. Write the task definition, 30–50 examples and a held-out test set before lunch.
3. Start the first training run by early afternoon and build the app while it trains.
4. Install llama.cpp and run any GGUF on the demo laptop early.
5. Connect Aikido to the repo early (Most Secure Build).
6. Sunday morning: 2-min video and a README with the eval table. Submit by 13:45.
