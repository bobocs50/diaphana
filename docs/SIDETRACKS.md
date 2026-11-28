# Side tracks and partner tech

We need **4 partner technologies** anyway, so pick side prizes that fit the build.

| Side prize | Prize | Fit for an offline Distil app | Fit for Open track |
|---|---|---|---|
| Aikido (most secure build) | €1,000 | High: connect the repo early, costs nothing | High |
| Gradium (voice) | €500 | Medium: on-device Phonon voice. Ask Gradium on site whether it counts, since their speech-to-text is cloud only | High |
| Tavily (search) | not stated | Low–medium: use it to gather training data | High |
| Vonage 2FA | not stated | Low | Medium (approval flows) |
| ClickHouse | not stated | Low | Medium (live rankings, analytics) |

## Planned stack per option
- **Amtsbrief offline (Distil):** Distil, Gradium Phonon (read the summary aloud), Aikido, Tavily (training data).
- **Scam-call guard (Distil):** Distil, Gradium/whisper.cpp, Aikido, Tavily.
- **OSS scout with receipts (Open):** Tavily, Aikido, ClickHouse, Distil (+ Gradium voice optional).

## Open-track side-prize ideas from the board
- Software supply-chain twin: mark a package compromised and watch the blast radius. Aikido scan, Vonage 2FA to approve the fix, Gradium alert.
- Supplier news radar: Tavily maps news onto your parts list.
- Hackathon judge simulator: an AI judge panel scores your demo on the real criteria.
- Repo to podcast: a 5-min audio walkthrough with Gradium voices.
- Agent skill firewall: blocks malicious MCP servers and skills before install (Aikido prize).
