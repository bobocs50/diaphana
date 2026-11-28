# Design

<!--
Status: current - changes when the look changes; tokens here are what web/ uses
Checked against: 068ae8e
-->

## 1. Direction
Calm, light, lavender liquid glass with a particle body, modelled on glendonC's seorak site (frontend_references/12, 13), with the live-room layout of equipped (frontend_references/01-03). Medical without hospital coldness: soft, readable, trustworthy. Evidence per repo: notes/DESIGN_SURVEY.md.

**Update 2026-11-28 (knee demo):** the field is now the saturated violet of equipped (frontend_references/16-22), not this light lavender; exact colours, glass, pills and mark colours are in docs/FRONTEND.md section 4, which wins where the two differ. The glass recipes below (5, 5.1-5.3) still hold. Second mark colour is blue, not yellow (D-019).

## 2. Stack
- React 19 + TypeScript + Vite (matches human-atlas, notes/HUMAN_ATLAS.md).
- Plain CSS with custom properties and CSS Modules. No Tailwind, no UI kit: every glendonC web repo does this (notes/DESIGN_SURVEY.md).
- motion (Framer Motion successor) for UI transitions; three.js for 3D.
- Icons: lucide-react.

## 3. Type
| Role | Font | Weights | Notes |
|---|---|---|---|
| Display + body | Figtree | 300, 400, 500 | seorak; headline 300-400, large, tight leading |
| Mono (labels, ids, timings, code) | IBM Plex Mono | 400, 500 | seorak, siterra, 1321 |

Load via @fontsource (`@fontsource/figtree`, `@fontsource/ibm-plex-mono`). Never above 500. Eyebrow labels: mono, uppercase, tracking .14em.

## 4. Colour (from seorak.app CSS, VERIFIED 2026-11-28)
```css
--field: #fbfbfc;               /* page */
--ink: #121317;
--muted: rgba(18,19,23,.58);
--faint: rgba(18,19,23,.40);
--hairline: rgba(18,19,23,.08);
--accent: #a896d4;              /* lavender; alt #b9a8e0 */
--mesh: radial-gradient(120% 78% at 50% -10%, rgba(168,150,212,.32) 0%, transparent 56%),
        radial-gradient(72% 56% at 6% 0%,   rgba(150,182,222,.30) 0%, transparent 52%),
        radial-gradient(72% 56% at 94% -2%, rgba(228,196,214,.28) 0%, transparent 52%),
        linear-gradient(180deg, #f5f2fa 0%, #fbfbfc 50%, #f6f3fb 100%);
```
Medical marks on top of this: damaged `#e23d2d` (1321 stop red), important `#3b5bdb` (blue, D-019: F13 draws the ligaments yellow), unclear status `#f5b82e` on cards and rings only. Use them only for marks, never for chrome.

## 5. Liquid glass (the clean buttons)
No framework: it is plain CSS. Four layers: a gradient fill with a white highlight, a gradient rim drawn with the mask-composite border trick, inset highlight shadows, and backdrop blur.
```css
--glass-fill: radial-gradient(132% 92% at 16% -14%, rgba(255,255,255,.6) 0%, rgba(255,255,255,0) 46%),
  linear-gradient(168deg, color-mix(in srgb, var(--accent) 16%, rgba(255,255,255,.72)) 0%,
                  rgba(255,255,255,.5) 48%, rgba(248,248,252,.46) 100%);
--glass-rim: linear-gradient(145deg, rgba(190,198,214,.5) 0%, rgba(255,255,255,.95) 30%,
  rgba(206,198,220,.46) 50%, rgba(255,255,255,.92) 70%, rgba(186,194,212,.5) 100%);
--glass-shadow: 0 14px 34px rgba(15,18,28,.12), 0 1px 0 rgba(255,255,255,.72) inset, 0 -1px 0 rgba(255,255,255,.4) inset;
--glass-blur: blur(26px) saturate(135%);
--glass-fill-live: /* selected chip: accent 40% -> 20% */;
--glass-glow: 0 0 0 1px color-mix(in srgb, var(--accent) 42%, transparent), 0 8px 22px color-mix(in srgb, var(--accent) 28%, transparent);

.glass { position: relative; isolation: isolate; border: 0; border-radius: 14px;
  background: var(--glass-fill); box-shadow: var(--glass-shadow);
  backdrop-filter: var(--glass-blur); -webkit-backdrop-filter: var(--glass-blur); }
.glass::before { content: ""; position: absolute; inset: 0; border-radius: inherit; padding: 1px;
  background: var(--glass-rim);
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor; mask-composite: exclude; pointer-events: none; }
.glass.is-live { background: var(--glass-fill-live); box-shadow: var(--glass-shadow), var(--glass-glow); }
```
### 5.1 Where the buttons come from (1321)
No framework and no library. glendonC writes them by hand in plain CSS in his repo glendonC/1321 (commit fd774b8):
- `src/styles/buttons.css`: `.button`, `.button-primary`, `.button-accent` and `.button-quiet`
- `src/styles/tokens.css` lines 79-99: the `--glass-*` tokens
- `src/styles/studio/identity.css` ~line 97: the gradient rim, drawn with `mask-composite: exclude`

The trick has three parts: (1) inset white top highlight and dark bottom shadow, (2) a soft drop shadow, (3) a translucent white gradient with `backdrop-filter` blur and saturation.
```css
.button { position: relative; display: inline-flex; min-height: 42px; align-items: center;
  padding: 0 18px; border-radius: 12px; font-size: .9rem; font-weight: 500; letter-spacing: .01em;
  box-shadow: inset 0 1px 1px rgba(255,255,255,.8), inset 0 -1px 2px rgba(19,54,52,.1), 0 14px 34px rgba(5,31,26,.14);
  transition: transform 160ms ease, background-color 160ms ease, color 160ms ease; }
.button:hover, .button:focus-visible { transform: translateY(-1px); }
.button-primary { background: linear-gradient(135deg, rgba(255,255,255,.94), rgba(255,255,255,.72)), rgba(255,255,255,.72);
  backdrop-filter: blur(18px) saturate(1.4); -webkit-backdrop-filter: blur(18px) saturate(1.4); }
.button-quiet { border: 1px solid var(--line-strong); background: rgba(255,255,255,.52);
  box-shadow: inset 0 1px rgba(255,255,255,.8), 0 8px 22px rgba(22,29,27,.05); }
/* 1321 glass shadow for panels */
--glass-shadow: inset 0 1px 1px rgba(255,255,255,.72), inset 0 -1px 2px rgba(23,59,58,.08), 0 18px 55px rgba(26,70,66,.12);
--glass-blur-compact: 16px; --glass-saturation-compact: 1.35;   /* buttons, chips */
--glass-blur-panel: 30px;   --glass-saturation-panel: 1.7;      /* panels */
```
For our lavender look, swap the teal-tinted shadow colours for the seorak values above and keep the shape. The glass only shows if there is something behind it to blur (the mesh gradient and particles).

### 5.2 The glass nav pill ("Method" on a blue sky, frontend_references/14)
Source: glendonC/1321 `src/styles/header.css` `.nav-link:hover` and `.cta-link`. The trick is a **radial white spot in the top-left** (a light reflection) over a diagonal white gradient, with a 1px white border, the glass shadow, and a strong backdrop blur and saturation.
```css
.nav-link { min-height: 32px; padding: 0 11px; border: 1px solid transparent; border-radius: 11px;
  font-size: .84rem; letter-spacing: .01em; transition: background-color 160ms ease, border-color 160ms ease, box-shadow 160ms ease; }
.nav-link:hover, .nav-link[aria-current="page"] {
  border-color: rgba(255,255,255,.5);
  background: radial-gradient(circle at 22% 8%, rgba(255,255,255,.72), transparent 30%),
              linear-gradient(135deg, rgba(255,255,255,.34), rgba(255,255,255,.1));
  color: rgba(255,255,255,.96);
  box-shadow: inset 0 1px 1px rgba(255,255,255,.72), inset 0 -1px 2px rgba(23,59,58,.08), 0 18px 55px rgba(26,70,66,.12);
  backdrop-filter: blur(22px) saturate(1.55); -webkit-backdrop-filter: blur(22px) saturate(1.55); }

/* stronger CTA pill */
.cta-link { min-height: 38px; padding: 0 16px; border: 1px solid rgba(255,255,255,.7); border-radius: 11px;
  background: radial-gradient(circle at 22% 0%, rgba(255,255,255,.95), transparent 32%),
              linear-gradient(135deg, rgba(255,255,255,.74), rgba(255,255,255,.34));
  box-shadow: inset 0 1px 1px rgba(255,255,255,.86), inset 0 -1px 2px rgba(25,55,54,.1), 0 14px 38px rgba(16,57,61,.16);
  backdrop-filter: blur(28px) saturate(1.7) brightness(1.05); }
/* hover: fade in a brighter ::before (gradients cannot be transitioned), lift 1px, saturate(1.9) brightness(1.12) */
```
It only looks like liquid glass over a coloured, blurry background (1321 uses a sky photo or WebGL atmosphere). For us that background is the lavender mesh plus the particle body.

### 5.3 Dark glass panels over a 3D scene (glendonchin.com, frontend_references/11, 15)
Source: the live CSS of https://glendonchin.com, read 2026-11-28. These panels are simpler than the 1321 ones: a dark navy fill at about 48% alpha, a 1px inner white edge drawn with `inset 0 0 0 1px`, a deep drop shadow, and blur(18px) saturate(150%). The site is built with three.js, using `InstancedMesh` and `PointsMaterial` for the particle animals. Its font is Aspekta (a variable font, 100-900).
```css
--glass: #0d101c7a;  --glass-hover: #121626a3;  --glass-edge: #ffffff29;
--glass-active: #ffffff29; --glass-active-edge: #ffffff52;
--ink: #f3f5fb; --ink-dim: #f3f5fbb8; --ink-faint: #f3f5fb7a;
--radius: 10px; --control: 36px; --ease: cubic-bezier(.22,1,.36,1);
.panel { border-radius: var(--radius); background: var(--glass);
  box-shadow: inset 0 0 0 1px var(--glass-edge), 0 20px 50px #00000040;
  backdrop-filter: blur(18px) saturate(150%); -webkit-backdrop-filter: blur(18px) saturate(150%); }
.showcase { /* the project card */ background: var(--glass);
  box-shadow: inset 0 0 0 1px var(--glass-edge), 0 24px 60px #0000004d;
  backdrop-filter: blur(22px) saturate(150%); transition: opacity .35s var(--ease); }
.segmented .is-active { background: var(--glass-active); box-shadow: inset 0 0 0 1px var(--glass-active-edge); }
```
Use this dark glass for the side panel and info cards that sit on top of the 3D body in live doctor mode. Use the light glass (5, 5.1, 5.2) for buttons and chips on the lavender pages.

Nav: a 48px square mark + a 48px pill (padding 5px 7px, radius 13px) + a 48px menu, all glass (seorak `navMark`, `navPill`).

## 6. Shape and space
- Radii: buttons and cards 14px, small controls 10px, chips pill (999px).
- Spacing: 4, 8, 12, 18, 28, 34 (seorak); page padding 56px desktop, 20px mobile.
- Hairlines over shadows for tables; glass only for floating things.

## 7. Motion
- Default ease `cubic-bezier(.25,.1,.25,1)` (seorak); entrances `cubic-bezier(.22,1,.36,1)` (1321, siterra, isogon).
- Durations 140 / 220 / 320 ms; camera moves 900-1800 ms.
- Enter: fade up 4-6px; press scales to .97 (many-minions, mercature, albedian).
- Words follow the frame by 120 ms with 20 ms per line (albedian) for board text.
- Respect prefers-reduced-motion.

## 8. 3D and the particle body
- Body in three.js from human-atlas meshes, drawn as points (frontend_references/03, 11, 12): sample mesh vertices into a `BufferGeometry` of points, small dark dots on the light field, depth fade.
- Marked structures switch from points to a solid glowing mesh in the mark colour; the rest stays as faint particles. That contrast is the wow moment.
- seorak checks WebGL support and hides the canvas on screens under 820px; we do the same with a static SVG fallback.

## 9. Layout per mode (D-009)
- Live doctor mode: equipped room layout (frontend_references/01). Left: F13 diagram + marking tools. Right: particle body. Bottom bar: glass pills (Send to patient, style, stop).
- Agent progress: exulanica / verifier pattern (frontend_references/06, 07): step list with mono timings, checker rows with pass/withheld tags.
- Home exploration: seorak hero (frontend_references/12): big Figtree headline in plain words, particle body centre, question chips on the right ("Why did this happen?", "Simpler please") as glass buttons, the selected one live.
- Age styles: equipped board (frontend_references/02): same content as Sketch, Cartoon, Words.

## 10. Copy
Sentence case, calm, second person, short. Mono uppercase only for small labels. No medical jargon without its plain version beside it.
