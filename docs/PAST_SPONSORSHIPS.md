# Distil Labs: past sponsorships & winners

Found via web search on 2026-11-27, **not** via LinkedIn in Chrome (the browser tools weren't available).
No sponsor-published winner posts found. Everything below is a public page.

| Event | Date / place | Distil role | Prize | Judges | Winners found | Links |
|---|---|---|---|---|---|---|
| Builders Night: post-train your own model (with Langfuse, Runpod) | 19 Oct 2026, Berlin (GTC week) | Host | €1,000 to the winning team | not named ("distil labs engineers will help") | **Not published.** Known entries: **pairs-signal / "News Gate"**, a small model that filters pairs-trading outliers by news (Langfuse → distil → Runpod loop). Also **pii-gateway** (same stack, link to the event unclear). | [Luma](https://luma.com/ahiyw2gp) · [pairs-signal](https://github.com/BatuCani/pairs-signal) · [its pitch PR (3 slides, 60 s script, **jury Q&A**)](https://github.com/BatuCani/pairs-signal/pull/2) · [pii-gateway](https://github.com/rishi-srinivasan/pii-gateway) · [Jonas Verschueren LinkedIn (promo post)](https://www.linkedin.com/in/jonas-verschueren-7821a4136/) |
| AI Hack Night for Finance (AI Alliance #2) | Berlin, evening 17:00–22:00 | Co-sponsor with cognee | €500 / €350 / €150 | not named | **Only a self-reported 2nd place** by a participant from Glassnode (Rafael Pina) | [Luma](https://luma.com/4bq1g9v8) · [Rafael Pina LinkedIn](https://www.linkedin.com/in/rafaalb/) |
| AI-Memory Hackathon #1 by cognee | San Francisco | Tech partner: "Best use of Distil labs" | $1,000 SLM training credits | not found | Not found | [Luma](https://luma.com/50si7fw4) · [cognee-hackathons repo](https://github.com/topoteretes/cognee-hackathons/blob/main/README.md) |
| Train & Deploy Your Own SLMs (mini-hack/tutorial) | 6 Mar 2025, Berlin (Merantix, Project A) | Host (Selim, Jacek) | — | — | — | — |
| Warsaw SLM Builders Night, GTC Berlin / AI Week talks | 2026 | Host / speaker | — | — | — | — |

## Takeaways for us
- Their own events reward the **trace → distil → deploy loop** with a measured improvement. Study the pitch and jury Q&A in `pairs-signal` PR #2 to see what a Distil-style pitch looked like.
- The events were small evening hacks with no public winner posts. Big Berlin Hack is likely their biggest judged track so far, and expect founders plus engineers (Jonas, Bartek Kruszczynski, Lev) on the jury.

## To do with Chrome/LinkedIn
- [ ] Search LinkedIn posts for "distil labs" + "Builders Night" / "won", and check Jonas's, Selim's and Jacek's activity around 19–20 Oct 2026.
- [ ] Read Rafael Pina's post for the 1st-place project and the judges at AI Hack Night.

## LinkedIn check (Chrome, 2026-11-27): VERIFIED unless marked
Search URLs used as sources (LinkedIn didn't expose permalinks to the tool):
- S1 https://www.linkedin.com/search/results/content/?keywords=%22distil%20labs%22%20hackathon&sortBy=%22date_posted%22
- S2 https://www.linkedin.com/search/results/content/?keywords=%22Builders%20Night%22%20distil&sortBy=%22date_posted%22
- S3 https://www.linkedin.com/search/results/content/?keywords=%22AI%20Hack%20Night%22%20finance%20cognee&sortBy=%22date_posted%22
- S4 https://www.linkedin.com/search/results/content/?keywords=cognee%20hackathon%20%22distil%22%20San%20Francisco&sortBy=%22date_posted%22

- **Builders Night (GTC Berlin, Oct 2026)**: the winner is still NOT FOUND. Non-winning entry (S1/S2, Shadman Arko with Marcel Simon, Leonard Wolters, Karen Mariano): invoice approval on Qwen3.5-0.8B, scoring **41 → 90/100 on 100 held-out invoices** against a GLM 5.3 teacher at 97, with "100% valid JSON". Their stack was Langfuse tracing plus vLLM on Runpod, and they "used Distil's published synthetic dataset". Quote: "We didn't take home the prize." So even a strong held-out table wasn't enough to win.
- **AI Hack Night for Finance**: held Dec 10 (2025), 17:00–22:00, teams of 3, "Win up to €1000" (Atanas Iliev, S3). **2nd place: Glindway team** (David Kaufmann, now Head of AI at b'steuern): "That we placed second was the cherry on top", built with cognee memory plus distil SLMs. The AI Alliance post tags Selim Nowicki and Jacek Golebiowski. 1st place NOT FOUND. Rafael Pina's 2nd-place post NOT FOUND (his activity shows only old posts), so the "Rafael Pina 2nd" lead is unconfirmed.
- **cognee AI-Memory Hackathon SF**: held **Feb 7 (2026)** at pebblebed HQ with Qdrant and DigitalOcean. Brief: "Build your own local finance application using cognee and SLMs by distil labs", "$3,500+ in prizes" (S4). Selim and Jacek attended (Vincent Pistor, cognee). The "Best use of Distil" winner is NOT FOUND.
- **Warsaw SLM Builders Night**: held **28 Oct 2026** (not Mar 2025), co-hosted with NAP during Poland Tech Week, at a techno club. Selim demoed live training. Projects named by NAP: "on-prem super small models for medical use", "a load balancer for self hosted models", "a coding agent written in a programming language its builder made from scratch" (S2). No prize or winners. This was a show-and-tell format.
- Jacek Golebiowski is tagged as the distil labs contact on Bela Wiertz's BBH announcement (S1). He is likely the BBH point person, but whether he judges is NOT confirmed.
- Not done: profile/activity checks for Selim, Jacek, Lev, Jonas, Bartek and the company page (interrupted by the Aikido task).

## Direct links (2026-11-27). Post URLs captured from LinkedIn's "Copy link to post"; author verified via the URL slug
### Repos
- **distil-labs/hackathon (official, for THIS weekend)**: https://github.com/distil-labs/hackathon. Fixed teacher/judge `zai.glm-5.3-low-thinking`, 0.6B–4B students, "make it match or beat its teacher". On site: Vineeth, Maciej, Lev. Its 9 example tasks (avoid copying them): commit-writer, genz-translator, invoice-extraction, personal-agent, pii-extraction, prompt-injection-guard, terminal-copilot, text-to-sql, tool-calling.
- Builders Night entry, News Gate: https://github.com/BatuCani/pairs-signal (90.5% vs teacher 79.25%, live demo https://news-gate.vercel.app, pitch PR https://github.com/BatuCani/pairs-signal/pull/2). Whether it won: NOT FOUND.
- Builders Night entry, invoice approval (lost): https://github.com/shadmanArko/rebel-alliance
- cognee SF starter: https://github.com/thierrypdamiba/cognee-qdrant-starter
### Posts
- Builders Night: Shadman Arko (invoice, "didn't take home the prize"): https://www.linkedin.com/posts/shadmanarko_machinelearning-llm-finetuning-ugcPost-7518225709987753984-kXM2/ · profile https://www.linkedin.com/in/shadmanarko/
- Warsaw: Selim https://www.linkedin.com/posts/selim-nowicki_last-night-we-brought-together-builders-ugcPost-7521571838636863488-wp73/ · NAP recap https://www.linkedin.com/posts/tech-in-a-techno-club-welcome-to-warsaw-ugcPost-7521587040530984960-ZPoW/ · distil labs https://www.linkedin.com/posts/last-night-we-brought-together-the-warsaw-ugcPost-7521571807422939137-prom/ · Mikołaj Sosnowski https://www.linkedin.com/posts/sosnowski-mikolaj_so-yesterday-was-an-absolute-blast-there-share-7521534334831570945-tpm4/ · NAP announcement https://www.linkedin.com/posts/warsaw-builders-come-build-with-us-goes-share-7516782684832997376-JJm3/
- AI Hack Night Finance: 2nd place, David Kaufmann (Glindway) https://www.linkedin.com/posts/davidkaufm_%F0%9D%97%96%F0%9D%97%BC%F0%9D%97%B1%F0%9D%97%B2-%F0%9D%97%A3%F0%9D%97%B6%F0%9D%98%87%F0%9D%98%87%F0%9D%97%AE-%F0%9D%97%AE%F0%9D%97%BB%F0%9D%97%B1-%F0%9D%97%9F%F0%9D%97%B2%F0%9D%97%AE%F0%9D%97%BF%F0%9D%97%BB%F0%9D%97%B6%F0%9D%97%BB%F0%9D%97%B4%F0%9D%98%80-ugcPost-7405240053595230208-4MKW/ · AI Alliance recap https://www.linkedin.com/posts/why-domain-specific-agents-matter-most-ugcPost-7406360571870150656-iv4T/ · announcement (Atanas Iliev) https://www.linkedin.com/posts/atanas-iliev-_techevents-aihacknight-llm-share-7402307371437469696-mXCJ/
- cognee SF: Vincent Pistor https://www.linkedin.com/posts/vincentpistor_berliners-in-sf-first-cognee-hackathon-share-7421710969808052224-XnJN/ · DigitalOcean live https://www.linkedin.com/posts/coming-to-you-live-on-a-beautiful-san-francisco-ugcPost-7426005928224645120-EupZ/
### Profiles (distil team)
Selim https://www.linkedin.com/in/selim-nowicki/ · Jacek https://www.linkedin.com/in/jacek-golebiowski/ · Lev https://www.linkedin.com/in/levkonst/ · Jonas https://www.linkedin.com/in/jonas-verschueren-7821a4136/ · Bartek https://www.linkedin.com/in/kruszczynski/

## Distil podium (only confirmed placings)
1. **AI Hack Night for Finance (cognee × distil labs × AI Alliance, Berlin, Dec 2025), 1st place: VERIFIED.** Hlib Havryliuk (https://www.linkedin.com/in/glebaz/) and Anton I. (https://www.linkedin.com/in/aiemelianov/), a two-person team of product managers. They built a "local-first finance co-pilot" that reconciles invoices, "turns messy pasted invoice text into a structured summary", "flags suspicious records and explains what to check", and spots missing invoices by vendor and period, using an SLM plus Cognee's knowledge graph. Thanked: Selim, Jacek, Usman Zafar (distil) and Luca Stromann, Vasilije Markovic, Lazar O. (cognee). Post permalink not captured: search `"distil labs" "first place"` on LinkedIn, Hlib's post from ~11 months ago. Repo: NOT FOUND.
2. **Same event, 2nd place: VERIFIED.** The Glindway team (David Kaufmann). Post: https://www.linkedin.com/posts/davidkaufm_%F0%9D%97%96%F0%9D%97%BC%F0%9D%97%B1%F0%9D%97%B2-%F0%9D%97%A3%F0%9D%97%B6%F0%9D%98%87%F0%9D%98%87%F0%9D%97%AE-%F0%9D%97%AE%F0%9D%97%BB%F0%9D%97%B1-%F0%9D%97%9F%F0%9D%97%B2%F0%9D%97%AE%F0%9D%97%BF%F0%9D%97%BB%F0%9D%97%B6%F0%9D%97%BB%F0%9D%97%B4%F0%9D%98%80-ugcPost-7405240053595230208-4MKW/ · Repo: NOT FOUND.
3. 3rd place, and the Builders Night and cognee SF winners: NOT FOUND.

### Official podium, AI Hack Night for Finance (10 Dec 2025, distil office, 40 builders, €1,000 cash): VERIFIED from the host
Source: Selim Nowicki, https://www.linkedin.com/posts/selim-nowicki_hackathon-builders-event-ugcPost-7406255119463460865-xOJu/
- 🥇 **Finance Guardian Agents**: Glib Gavryliuk (= Hlib Havryliuk, https://www.linkedin.com/in/glebaz/) & Anton I. (https://www.linkedin.com/in/aiemelianov/). Local-first finance co-pilot built on an SLM + Cognee.
- 🥈 **Procurement Pandas**: David Kaufmann, Manuel Muellerschoen, Niv Adam
- 🥉 **Finance GPT**: Aleksandr Rasskazchikov, Sara Ungureanu, Georgi Georgiev, Maria Daniela Pitulice, Anna Wawrzyniec
- cognee announcement ("Build a #local AI system that handles your finances", 1000 EUR): https://www.linkedin.com/posts/hackaton-local-share-7402046181985640452-XcNQ/
- Builders Night announcement by Selim ("If you can write a prompt, you can train a model… win €1,000"): https://www.linkedin.com/posts/selim-nowicki_if-you-can-write-a-prompt-you-can-train-share-7515667887693647872-AjR_/
- Still NOT FOUND: winners of Builders Night (Oct 2026) and cognee SF (Feb 2026).

### What the AI Hack Night podium built (searched 2026-11-27)
- 🥇 Finance Guardian Agents: **VERIFIED** (Hlib's post, quoted above). Local-first finance co-pilot: invoice reconciliation view, pasted invoice text to a structured summary, flags suspicious records with an explanation of what to check, spots missing invoices by vendor and period. SLM (distil) + Cognee knowledge graph. Built by 2 product managers. No repo or demo found.
- 🥈 Procurement Pandas: **NOT FOUND** beyond David Kaufmann's post ("cognee's AI memory system and small language models trained by distil labs", "Figuring out what we could realistically build in a few hours"). The team name suggests procurement (guessed). No repo found.
- 🥉 Finance GPT: **NOT FOUND**. Searches for its members returned nothing relevant.
- Event themes per the AI Alliance recap (VERIFIED): "Automated invoice triage and procurement workflows", "Anomaly detection and finance-specific Q&A", "Small-model, task-focused systems designed to deploy, not demo". Brief from the announcement: "invoice triage, anomaly detection, Q&A".
- Note: Hlib Havryliuk also competed solo at the April Big Berlin Hack ("Brand Intelligence Agent"). He's a repeat hackathon competitor and may be at BBH this weekend.
