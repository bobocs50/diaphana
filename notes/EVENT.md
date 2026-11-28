# Big Berlin Hack: tracks, partners, prizes (research notes)

<!--
Status: snapshot - public pages only; tracks/challenges behind login
Checked against: 2026-11-27
-->

Gathered 2026-11-27. **The main-track definitions, side-challenge briefs (including Aikido and Tavily), prize breakdown and judging criteria were NOT publicly accessible.** Get them from the logged-in dashboard or the Notion manual in a browser (see "Could not access" below).

## Event basics (source: https://luma.com/bigberlinhack)
- Second edition of the Big Berlin Hack, an AI weekend hackathon. The title says "April 2026" and Luma lists it as a past event (710 attended).
- Hosted by {Tech: Europe}, CODE University (CODE Events) and The Delta Campus. The venue in Berlin is shown only after registration.
- Event titles: "Big Berlin Hack: >300 Builders & >50k in Prizes" (Luma) and "Big Berlin Hack – 350 builders from all over Europe" (dashboard slug).
- Prize pool: "> EUR 50k across cash, hardware and credits" (Notion page title and snippet). An older page and the manual snippet say "25k EUR+, 36 hours", which is probably the first edition.
- Ticket types (approval required): Founder, Pre-Founder, Engineer, Researcher/Student, Product/Design/Commercial.

## Schedule (Luma)
- **Sat:** 10:00 doors open and networking, 10:30 opening and team matchmaking, 12:30 lunch, 18:30 dinner
- **Sun:** 12:30 lunch, **14:00 PROJECT SUBMISSION DEADLINE**, 15:00 finalists announced, 15:15 finalist pitches, 16:30 award ceremony

## Partners
**Infrastructure / tool partners** (these usually run side challenges and hand out credits):
- Google DeepMind: frontier multimodal models (Gemini)
- Lovable: build apps and sites by chatting with AI
- Gradium: real-time voice AI (TTS/STT)
- Entire: developer platform for agent-human collaboration
- **Tavily:** real-time search, extract, research and crawl API ("single, secure API")
- Pioneer by Fastino Labs: models that train themselves
- **Aikido:** security tooling ("Secure everything, compromise nothing")
- More to be announced

**Track partners** (probably one challenge track each):
- Buena: property management
- Qontext: context layer for AI
- Inca: agentic AI for insurance
- Hera: AI motion design
- Peec AI: AI search analytics
- Reonic: AI OS for renewable installers
- telli: AI customer calls
- ai-coustics: real-time audio intelligence
- More to be announced

**Community partner:** Arbio, an AI-native short-term rental property manager

## Aikido / Tavily specifics
No public source gives the challenge brief, prize or credit amount. Earlier Tech: Europe events gave Tavily API credits for 1st to 3rd place (different event, not confirmed for this one). Check the dashboard "competition" tab.

## Judging criteria / submission rules
Not found publicly. The Notion manual has a section titled "Hackathon Tracks, Side Challenges & Prizes" (seen in search snippets) but its body was not retrievable.

## Could not access
| URL | Result |
|---|---|
| https://hackathons.techeurope.io/dashboard/hackathons/big-berlin-hack-350-builders-from-all-over-europe?tab=competition | HTTP 200, but the page is a client-rendered app shell with only "Sign in / Register". **Login needed.** |
| same URL without ?tab, with tab=overview / partners / schedule / prizes | All HTTP 200 with the same shell. **Login needed / JS-rendered.** |
| https://techeurope.notion.site/bigberlinhack | Notion renders client-side, so the fetch returned no content. Open it in a browser. |
| https://techeurope.notion.site/Hackathon-Manual-Big-Berlin-Hack-2706dbf0dcd780ce9622f02a9862c47c | Same: no content. **This is the most likely source for tracks, prizes and rules.** |
| https://luma.com/big-berlin-hack | 404 (old edition) |

A fetch through Notion's public API was blocked by the local permission classifier, so it was not done.

## Sources
- https://luma.com/bigberlinhack
- https://techeurope.notion.site/bigberlinhack (search snippet only)
- https://techeurope.notion.site/Hackathon-Manual-Big-Berlin-Hack-2706dbf0dcd780ce9622f02a9862c47c (search snippet only)
