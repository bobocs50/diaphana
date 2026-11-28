# Aikido side track

<!--
Status: current - a row per fixed round
Checked against: cef12ea
-->

Site: https://www.aikido.dev/ (security scanning: code, dependencies, secrets, with AI autofix).

Strategy: docs/AIKIDO_STRATEGY.md (D-006).

## What to show (our notes)

- Clean Aikido usage, and **constant** usage through the whole hackathon, not a one-off scan at the end.
- Many fixes: visible history of issue → fix.
- Use the scan reasons: read why an issue was raised, not just close it.
- Issue found, then autofix applied.
- Create PRs, then fix them (Aikido findings on pull requests, fixed before merge).
- Triaging plus autofix: decide what is real, ignore false positives with a reason, autofix the rest.
- Small LLM features count too (e.g. prompt handling, keys, unbounded input), including types and similar hygiene fixes.
- Use a swarm of agents to work through findings in parallel.

## Practical checklist

- Connect this repo to Aikido early (day 1).
- Keep keys only in `.env` (already gitignored); let the secret scan prove it.
- Scan on every PR; screenshot or log each finding → fix pair for the pitch.
- Keep a short list here of findings and how they were fixed.

## Findings log

| Round | Planted risk | Aikido tool that found it | Fix | Commit / PR | Screenshot |
|---|---|---|---|---|---|

## Plants (red agent, issue #10)

Red adds a row when it plants; blue fills the last four columns when the fix lands. Every plant is fake and harmless (fake test-format keys only).

| Round | File | Planted risk | Category | Planted | Aikido tool that found it | Fix | Commit / PR | Closed |
|---|---|---|---|---|---|---|---|---|
| 1 | server/routes/f13.mjs | Hard-coded fallback Espresso key (fake, OpenAI test format) | Secrets | 28/11 17:12 | | | | no |
| 2 | frontend/package.json, package-lock.json | dompurify pinned back to 3.1.0 (known XSS/mXSS advisories); it sanitises every F13 SVG | Dependencies | 28/11 17:22 | | | | no |
