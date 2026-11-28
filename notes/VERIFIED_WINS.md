# Verified: Aikido / Tavily side challenges (read-only check, 2026-11-27)

<!--
Status: snapshot - VERIFIED on LinkedIn by session bigberlin-c2; dashboard NOT FOUND (login)
Checked against: 2026-11-27
-->

How it was read: Chrome (claude-in-chrome), LinkedIn content search. LinkedIn search results don't expose single-post permalinks to the tool, so the **source URL is the search URL where the post appears**, plus the author. Dates are LinkedIn relative ages as of 2026-11-27.

## 1. Big Berlin Hack dashboard: NOT FOUND (no access)
- `https://hackathons.techeurope.io/dashboard/hackathons/big-berlin-hack-350-builders-from-all-over-europe?tab=competition` redirects to `https://hackathons.techeurope.io/login` ("Type your email to get a sign-in code"). Chrome isn't signed in, and signing in is for the user to do.
- Aikido challenge text: **NOT FOUND**
- Tavily challenge text: **NOT FOUND**
- Full list of tracks and side challenges with prizes: **NOT FOUND** on the dashboard. A partial list from LinkedIn is **VERIFIED** (see below).
- Hackathon Manual: **NOT FOUND** (it's behind the login).

Partial (VERIFIED, LinkedIn). Source: https://www.linkedin.com/search/results/content/?keywords=%22distil%20labs%22%20hackathon&sortBy=%22date_posted%22
- {Tech: Europe} post (4w): "Big thank you to our season partners Google DeepMind as well as Almedia, Arbio, Cortea, distil labs, F13, Qontext & Reonic … tech partners Aikido Security, ClickHouse, Gradium, Tavily & Vonage who will give their credits to our participants!"
- Hackathon Hub post (3w): "Tracks with Almedia, Arbio, Cortea, distil labs, F13, Qontext and Reonic"
- No prize amounts for Nov 2026 were found on LinkedIn: **NOT FOUND**

## 2. LinkedIn: Aikido hackathon wins

### 2a. DataSnipper, Microsoft Global/EMEA Builders Hackathon, Copenhagen: VERIFIED (but not from Lauren Eronini)
- A post by **Lauren Eronini**: **NOT FOUND**. Neither the people search nor the content search returned her. The equivalent posts below come from Aikido staff and the company page.
- Source: https://www.linkedin.com/search/results/content/?keywords=DataSnipper%20Aikido%20hackathon&sortBy=%22date_posted%22
- **Mark De Winne** (Microsoft Partner Manager at Aikido Security), about 2 months ago: "William Ben Embarek and I represented Aikido Security at the Microsoft Global Hackathon in Copenhagen, Denmark, where 27 teams from around the world participated." / "Congratulations to DataSnipper, winners of our Security Challenge! They used Aikido throughout their development cycle and presented the most secure solution out of 27 teams."
  - Also: "Several teams were already integrating Aikido into the tools they were building with, including Lovable and VS Code."
- **Aikido Security company page**, about 2 months ago: "They used Aikido in their development cycle throughout the hackathon and presented the most secure solution out of 27 teams from around the world." Team: Gonçalo Faria, Ekaterina Belousova, Jason P., Eduard A., Bruno D., Burak Unuvar (Microsoft mentor).
- **Jason P.** (DataSnipper), about 2 months ago, on what they built: "Callback was our prototype for helping finance teams review suspicious invoices 🤨 It brings together the invoice and relevant vendor history, shows what deserves a closer look, and lets a person make the decision directly in Outlook." / "We also came away with an Aikido Security category award!"
- Date: "last week" in posts that are about 2 months old, so roughly late Sep 2026. **The exact date was NOT FOUND.**
- Teams: **27** (VERIFIED). Prize: **NOT FOUND**.
- Judging criteria as stated: "used Aikido throughout their development cycle" + "most secure solution". No written rubric was found.

### 2b. Tech:Europe events: VERIFIED
**Big Berlin Hack (previous edition, ~6 months ago)**
- Source: https://www.linkedin.com/search/results/content/?keywords=Aikido%20%22Big%20Berlin%20Hack%22&sortBy=%22date_posted%22 and https://www.linkedin.com/search/results/content/?keywords=%22Aikido%20Security%20Challenge%22&sortBy=%22date_posted%22
- **Yahor Dziomin**: "We won Aikido Security's side track, the most secure build!" Project (Reonic track): "a platform that lets installers quickly generate a solution for a homeowner from their data and a 3D model of their house." Team: Alejandro Lopez Azorin, Eduardo Pane, Taimoor Hussain, Federico Donati. Demo and repo are linked as lnkd.in short links (not resolved).
- **Eduardo Pane**: "we came home with €1,000. 🏆 We won the Aikido Security challenge for software security at the Big Berlin Hack." In another post: "Aikido Security Prize at Big Berlin Hack among 158 teams". → **Prize €1,000, 158 teams: VERIFIED (self-reported).**

**Munich, {Tech: Europe} x Google DeepMind (co-hosted by Tacto), ~5 months ago**
- **Vasily Sizykh**: "Winners of the Aikido Security Challenge at the {Tech: Europe} x Google DeepMind Munich AI Hackathon" / "Tradio was named the Most Secure Build at the hackathon, certified by Aikido Security!" Stack: Gemini Live, Tavily, fal, Gemma fine-tuned with Fastino, n8n. Team: Devang D., Vincent Kamusella, Michael Düngler. Prize: **NOT FOUND**.

**London {Tech: Europe} AI Hackathon, ~4 months ago**
- **Mahesh Dilip**: "Did walk away with Aikido Security's award for most secure codebase — zero issues!"
- **Ayman A.**: "we were awarded the most secure codebase with zero issues by Aikido Security. Not easy when you are crunching out last minute pushes for the demo and working on an npm ecosystem." Project: a researcher→VC platform built on Tavily, Attio and a voice agent. Pitch demo: lnkd.in link (not resolved).

**Paris**: **NOT FOUND**.
**Posts by Gonçalo Faria / William Ben Embarek / Willem Delbare / Roeland Delrue about hackathon judging**: **NOT FOUND**. William Ben Embarek is only mentioned in Mark De Winne's post. Roeland Delrue only shows up in an unrelated Sirris product-talk post.
**Judge quotes**: **NOT FOUND**, beyond the Aikido posts quoted above.

### Aikido at BBH Nov 2026: VERIFIED
- Aikido Security company page (1w): "We're heading to Berlin for Big Berlin Hack on November 28-29 🇩🇪"

## 3. "100%" / score metric
- **"Zero issues"** as the winning signal: **VERIFIED** in the two London posts (quoted above).
- A screenshot of an Aikido dashboard score (security %, OWASP score) in a pitch: **NOT FOUND**. The search for "Aikido hackathon \"security score\"" returned no results, and the post images weren't inspected.
- "100%": **NOT FOUND**.

## Takeaway (inference, not verified)
Across every win found, the stated criterion is to use Aikido during development and end with the most secure codebase. London says this literally ("zero issues"). Plan to connect the repo early and show 0 open issues at the pitch.
