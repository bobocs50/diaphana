# Distil Labs track: who judges, what they care about

Track: **Going Offline by Distil Labs, €2,500.** Contact on the brief: **Lev Konstantinovskiy** (#distil-labs).
Researched via web search on 2026-11-27. Chrome wasn't connected, so LinkedIn wasn't read directly. Check the names on site.

## People
| Person | Role | Background | What it means for us |
|---|---|---|---|
| **Lev Konstantinovskiy** | Track contact (likely judge) | Former maintainer of **gensim** (Python NLP). Engineering Manager at **Explosion** (spaCy/**Prodigy** annotation tool). Head of Engineering at **Synthflow** (Berlin AI voice agents). PyCon DE speaker. His move to Distil is unconfirmed online. | A classic NLP engineer who cares about annotation and data quality. **Voice agents** background. Show clean labels, a real held-out set, and honest error analysis. |
| **Selim Nowicki** | Co-founder & CEO | Former Data Lead at Project A Ventures. Speaks at WeAreDevelopers ("small model training made simple"). | Values product and business: "Who saves money or privacy with this?" |
| **Dr. Jacek Golebiowski** | Co-founder & CTO | Former Senior Applied Scientist at **AWS** and built foundations of **AWS Q**. PyData Berlin 2025 talk on **synthetic data curation** for SLMs. | Will check the eval rigour and the teacher→student setup. Bring numbers: base vs teacher vs ours vs cloud. |
| Jonas Verschueren | Founding Engineer | — | Likely on site for help. |
| Usman Zafar | Founding ML Engineer | — | Likely on site for help. |
| Vineeth | Founders Associate | Built their Phonon voice demo (below) | Someone to ask about voice and Phonon. |

Company: Distil Labs GmbH, Berlin, founded July 2024, ~10–12 people. Backed by Project A, NAP and helloworld VC.

## Have they sponsored before?
- **Builders Night (Berlin, GTC week)**, co-hosted with Langfuse and Runpod, **€1,000 cash prize**. Teams trained a small model from Langfuse traces with Distil's data tools plus "autoresearch", then served it on Runpod. **No winners were published.** https://luma.com/ahiyw2gp
- Webinar "How to train your own SLMs" (Selim and Jacek). https://lu.ma/pkgn7lny
- I found **no published winners** for any earlier Distil challenge. This matches the board: "No published winners found for any earlier Distil Labs challenge."
- The closest proxy is GenieLM, which won Munich Jun 2026 overall with a local fine-tuned Qwen 4B (see PAST_WINS.md).

## What they're publishing right now (likely judge taste)
From distillabs.ai/blog, Sep–Oct 2026:
- **"How we use Gradium's Phonon to chat with you about your SLM use case"** (22 Oct). They fine-tuned Qwen3.5-4B on their docs and use **Phonon-31m** for speech. "Both small enough to run on a laptop." Held-out score **0.89 vs 0.80 for teacher Kimi K3**.
  → **Gradium Phonon + Distil is a combination they already endorse.** Use it to read the Amtsbrief summary aloud. It also counts as a partner tech.
- NeurIPS 2026 SLM-Agents workshop paper accepted.
- "Autoresearch": let your agent iterate on building SLMs.
- Nemotron demos, the Knowunity case study, "when a small model needs to reason".
- Benchmarks: Qwen3-4B-Instruct is the best student after tuning, and **LFM2-350M** is the most tunable tiny model.

## How to pitch to this jury
1. **Open with the number:** "Our 4B beats the base by X pts and matches the cloud model at Y, offline." Technical execution is 40%.
2. **Demo with Wi-Fi visibly off.**
3. **Show the eval loop:** task definition → seed examples → teacher data → held-out test. Mention how you used *mutators* or *autoresearch* if you did, since those are their own features.
4. **Pick a task that isn't on their idea list** (inbox sorter, shell, redactor, bank categorizer, scam filter). Amtsbrief is new. A scam filter is on their list, so it scores lower on creativity.
5. **Bonus "Vibes":** make it fun and visible (voice via Phonon, a calendar entry appearing).
6. **Talk to Lev and the engineers on Saturday morning** to validate the task definition. It's free signal on what they'll reward.

## Still to check (on site / LinkedIn)
- [ ] Confirm the actual jury list for the Distil track.
- [ ] Is Lev now at Distil, or a guest judge?
- [ ] Does on-device Phonon count for the Gradium side prize?

Sources: [PyCon DE – Lev](https://pycon.de/archive/2024/speakers/8BJ7S9/), [theorg – Synthflow](https://theorg.com/org/synthflow-ai/org-chart/lev-konstantinovskiy), [Jacek LinkedIn](https://www.linkedin.com/in/jacek-golebiowski/), [PyData Berlin 2025](https://cfp.pydata.org/berlin2025/speaker/7B9VSH/), [Selim – WeAreDevelopers](https://www.wearedevelopers.com/@selim-nowicki), [gritt.io funding](https://www.gritt.io/company/distil-labs/), [devworld exhibitor](https://app.swapcard.com/event/devworld-conference-2025-1/exhibitor/RXhoaWJpdG9yXzIxNDkzMzQ=), [Builders Night](https://luma.com/ahiyw2gp), [Distil blog](https://www.distillabs.ai/blog/), [12-SLM benchmark](https://www.distillabs.ai/learn/how-we-benchmarked-12-small-language-models/), [BBH Luma](https://luma.com/bbh)

## LinkedIn check (Chrome, 2026-11-27)
**Jury: NOT confirmed for anyone.** No post names judges for the Distil track. The user's guess is that the Berlin-based founders, Selim and Jacek, will judge; that's plausible but unverified.

| Person | Profile / activity URL | VERIFIED findings (last ~3 months) |
|---|---|---|
| Jacek Golebiowski (CTO) | https://www.linkedin.com/in/jacek-golebiowski/recent-activity/all/ | Reposted distil's BBH post (4w): "join us and let's train some custom models!" Promoted Builders Night (€1,000 prize). Highlighted overnight **autoresearch** on Nemotron 3.5 Super VL: 35 jobs, the agent read the confusion table and fixed the labelling, one question went "0.10 to 0.56", and 4B students matched Jev on 3 of 4 benchmarks for ~$19 of teacher tokens. Other posts: NeurIPS SLM-Agents paper "Turnslide" (multi-turn tool-call data); "The best model on a benchmark is probably not the best model for your company … we start with the job the model needs to do and evaluate it on that"; sovereign AI ("can your team run, evaluate and improve the model themselves?"); ETH Zürich visit (1w). Tagged as the distil contact on Bela Wiertz's BBH announcement. |
| Selim Nowicki (CEO) | https://www.linkedin.com/in/selim-nowicki/recent-activity/all/ | Hosted Warsaw SLM Builders Night (4w): "train their expertise into small language models they own, control and improve". Reposted the Alibaba Cloud / Qwen MOU (5h) and a Nebius clip of Jacek on open models (1w). NVIDIA GTC post-training recognition. Wrote the "every AI feature built on a model API has a landlord" post (3mo; deprecation/latency risk of rented models). |
| Lev Konstantinovskiy | https://www.linkedin.com/in/levkonst/ | **VERIFIED at distil labs** (headline "Post-Training", current company distil labs, Berlin; "Glad to have joined the right company!", 1mo). Wrote a post (3mo) on rented-model risk: gpt-4o latency "1.15 seconds vs 600 milliseconds on launch day". He's the track contact; whether he judges is unconfirmed. |
| Jonas Verschueren | https://www.linkedin.com/in/jonas-verschueren-7821a4136/recent-activity/all/ | Launched **continual post-training** (1mo): "ship a better version of your model every day", using production traffic → traces → autoresearch → deploy with the LLM as fallback. Employee #1, PhD from Imperial. |
| Bartek Kruszczynski | https://www.linkedin.com/in/kruszczynski/recent-activity/all/ | Full Stack Developer at distil. Only reshares (NVIDIA recognition, the Nemotron/Jev post). |
| distil labs page | https://www.linkedin.com/company/distil-labs/posts/ | The feed didn't render via the tool. Posts seen through reposts: BBH announcement, Phonon voice demo at GTC ("small model we post-trained on our docs in under 6 hours"), autoresearch ("Two of the 0.6B models reached their 120B teacher's score"), continual post-training. |

**Themes they praise (verified, repeated):** evaluating on the real task rather than benchmarks; small models you own (sovereignty, cost, latency, no "landlord"); agent-driven iteration loops (autoresearch); learning from production traffic; voice and on-device demos (Phonon).

## 5 pitch tips (inference from the above)
1. **Show the eval table on your own task:** base vs teacher vs fine-tuned, on held-out data. Builders Night shows a table alone doesn't win (41→90 lost), so pair it with tip 2.
2. **Frame it as "a model you own, offline".** Say it plainly: no API landlord, no deprecation, latency that stays the same. That's Selim and Lev's thesis.
3. **Show one iteration with autoresearch or a labelling fix:** "the first run failed on X, the agent changed Y, the score went from A to B". Jacek's favourite story is exactly this.
4. **Pick the smallest model that works (0.6B–4B) and quote the cost** (teacher $, latency on the laptop).
5. **Make the demo visible and offline**, with Wi-Fi off and ideally voice (Phonon, which they already demoed). Close with a path to continual improvement from usage.
