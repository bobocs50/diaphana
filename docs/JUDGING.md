# Judging: Big Berlin Hack

> Distil jury details: see JUDGES.md. Official brief: $200 credits (not $50+$150), ~350M models for classification, 4B for voice/long answers. Bonus: Vibes.

Source: team game-plan board (screenshot). Names of individual judges were **not** on the board, so ask the organisers on site.

## Our two candidate tracks

| | Distil Labs: Going Offline | Open Innovation |
|---|---|---|
| Prize | €2,500 | not stated on the board |
| Brief | Fine-tune a small model, run it on a laptop or phone, and beat the base model on held-out examples | Build anything with partner tech |
| Criteria | **40% technical execution · 30% real-world usefulness · 30% creativity** | Creativity + technical complexity; bonus for partner tech |
| Competition | Only teams in the Distil track | Every team not in a partner track |

## The final
- 8 teams pitch for 5 minutes: the Open Innovation winner plus the 7 partner-track winners (Almedia, Arbio, Cortea, Distil Labs, F13, Qontext, Reonic).
- 1st place: **€10,000**.
- Winning the Distil track gets us to the final against a smaller field. Per the rules page the Distil winner pitches; confirm with the organisers.

## Rules and deadlines
- Submit by **Sun 14:00** (aim for 13:45).
- 2-min demo video, public repo with README, **at least 4 partner technologies**, max 5 people.

## What the Distil judges will want to see
- A held-out eval table: base vs teacher vs ours vs cloud. The platform scores cloud models on the same test set, so the cloud row costs nothing.
- A live demo with Wi-Fi off.
- Something not already in Distil's catalogue. They have published their own smart-home, PII, shell-command and voice-banking models and will recognise those ideas.

## Distil track facts
- Guide: https://github.com/distil-labs/hackathon. Students 0.6B–4B, teacher GLM 5.3.
- Label tasks: 0.6B–0.8B. JSON or tool calls: 2B–4B. Labels go through question answering (classification is rejected).
- One training run takes 1–1.5 h, so we get 4–6 runs. Start a ~1,500-row run on Saturday.
- Credits: $50 at signup, plus $150 for posting the account email in Slack #general.
- Tested on a 16 GB Apple-silicon Mac with GGUF via llama-server. A 4B model at 4-bit needs ~2.5 GB RAM.

## Schedule
| When | What |
|---|---|
| Sat 10:00 | Doors open |
| Sat 10:45 | Opening, matchmaking |
| Sat 13:00 | Lunch |
| Sat 19:00 | Pizza |
| **Sun 14:00** | **Submission + opt-in deadline** |
| Sun 15:30 | Live demos |
| Sun 16:30 | Awards |
