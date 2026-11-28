# Platform constraints

<!--
Status: register
Checked against: cef12ea
-->

Vendor facts. VERIFIED has a source link; ASSERTED does not yet.

| Vendor | Fact | Status | Source |
|---|---|---|---|
| F13 | Model natively emits vector graphics, fast; unreleased | ASSERTED | F13 track brief |
| F13 | Unlimited credits during the hackathon; help on Discord | ASSERTED | F13 track brief |
| F13 | API at api.f13.com: `POST /v1/generations` streams SVG as server-sent events; bearer key from app.f13.com, keep it on the server | VERIFIED | https://docs.f13.com |
| F13 | A `diagram` frame lists each part's id (same as in the SVG) with its name | VERIFIED | https://docs.f13.com |
| F13 | 120 requests/min per key, 600 per workspace, 30 s timeout | VERIFIED | https://docs.f13.com |
| F13 | Edits via `parentAssetId` only on models that support it; `f13-illustrative` does not | VERIFIED | https://docs.f13.com |
| F13 | ~1.8 s and ~3 cents per image (docs example values) | ASSERTED | https://docs.f13.com |
| Aikido | Free plan: 2 users, 10 repos, 10 AutoFixes/month; PR Security Review from Basic plan up | VERIFIED | https://www.aikido.dev/pricing |
| human-atlas | 2,234 meshes, 15 systems, 3,432 named concepts; code MIT | VERIFIED | https://github.com/ashemag/human-atlas |
| BodyParts3D | Anatomy data CC BY 4.0, attribution required | VERIFIED | https://github.com/ashemag/human-atlas |

Further F13 detail: notes/F13.md. Aikido: notes/AIKIDO_*.md.
