# glendonC design survey

<!--
Status: snapshot - read 2026-11-28 from github.com/glendonC repos by four agents; values quoted with file paths
Checked against: 068ae8e
-->

Our chosen direction is in docs/DESIGN.md. This is the raw evidence per repo.

## Design system extraction: glendonC/1321 and glendonC/halfturn-hack
Clones: ./1321, ./halfturn-hack (shallow, code not run). Paths relative to each repo.

## 1321 (web, light "paper + teal glass")
- Frameworks: Astro ^7 + @astrojs/react, React ^19.2.7, motion ^12.42.2 (`motion/react`), @xyflow/react, d3-hierarchy, astro-icon + @iconify-json/ph (Phosphor icons), zustand. No Tailwind; plain CSS in `src/styles/*.css` (package.json).
- Fonts: Instrument Sans 300/400/500 + IBM Plex Mono 400/500 via Google Fonts `<link>` in `src/layouts/SiteLayout.astro:31-34` (display=swap). Tokens `--font-sans: "Instrument Sans","Helvetica Neue",Helvetica,Arial,sans-serif`, `--font-mono: "IBM Plex Mono",ui-monospace,...`; weights `--weight-thin 300/regular 400/medium 500` (`src/styles/tokens.css`). Body: antialiased, `text-rendering: geometricPrecision`, `font-synthesis: none` (`base.css`).
- Colours (`src/styles/tokens.css`): ink #161d1b (soft .72, muted .5 alpha); paper #f7faf8, elevated #ffffff, soft #eef4f1; line rgba(22,29,27,.1)/.16. Palette triplets (color/ink/soft): coral #f16b50/#9f3f2d/#ffe1d8; citron #dce75b/#687316/#eef1c8; blue #a9cae6/#3f7098/#e2eef5; lilac #d7b8dd/#76558d/#eee2f3; peach #f3c7a6/#9b5c25/#f6e1c9; teal (default/accent) #2a6b66/#1d5752/#cce8dc, selected via `data-palette`. Accent control gradient 180deg #357f79 -> #2a6b66 (hover #3d8b84 -> #2f746e). gold #b8963f/#8a6f2a; flag #8c342a; stop #e23d2d (hot #c9301f); hold #5f6f6b; player-deep #10201d.
- Type scale: hero h1 `clamp(2.35rem,4.2vw,3.35rem)` weight 300 (mobile `clamp(1.95rem,10.4vw,2.35rem)`); hero lede 1.1rem; buttons 0.9rem/500/+0.01em; small labels 0.72-0.86rem; mono uppercase eyebrows .65-.72rem, letter-spacing .04-.06em (`hero.css`, `buttons.css`, `studio/runtime/production/*.css`).
- Spacing: `--page-x: clamp(20px,5vw,72px)`, `--interior-main-start: 132px` (116px <=640px); button padding 0 18px, min-height 42px.
- Radii: `--radius 10px`, `--control-radius 12px`, `--squircle-radius 22px`; header 18px; others 9/11/14px, pills 999px.
- Glass: blur 16px (compact) / 30px (panel), saturate 1.35 / 1.7; header & panels `blur(22px) saturate(1.25-1.55)`; `--glass-shadow: inset 0 1px 1px rgba(255,255,255,.72), inset 0 -1px 2px rgba(23,59,58,.08), 0 18px 55px rgba(26,70,66,.12)`; glass borders rgba(255,255,255,.58/.72/.88).
- Buttons (`buttons.css`): `.button` radius 12px, inline-flex, hover translateY(-1px), transitions 160ms ease. Variants: primary (white glass gradient 135deg .94->.72, blur 18px sat 1.4, text #16342e), accent (teal gradient, text #f4fbf9), quiet (1px line border, rgba(255,255,255,.52)). Labels sentence case ("Open Studio", "Return home"). Keyboard hints: `<kbd>space</kbd>` in `src/studio/Dock.tsx:108`, `<kbd>Esc</kbd>` in `AgentPanel.tsx:545`, aria-keyshortcuts ArrowLeft/Right.
- Nav (`src/components/GlassNav.astro`, `header.css`): fixed, wordmark "1321" + breadcrumb; links Method / Journey / Benchmarks / Outcomes / API + CTA "Open Studio"; on scroll becomes floating pill: top 10px, padding 8px 10px 8px 14px, bg rgba(247,250,248,.76), blur 22px sat 1.35, shadow `inset 0 1px rgba(255,255,255,.8), 0 12px 36px rgba(22,29,27,.08)`; 220ms ease transitions.
- Hero: full-bleed photo (100svh) + radial teal scrims, white text #fbfff9 with text-shadow `0 2px 26px rgba(4,30,24,.3)` (`hero.css`).
- Motion: CSS 160ms/200ms/220ms ease, `cubic-bezier(0.22,1,0.36,1)`; motion/react variants 0.12/0.18/0.32/0.42s (`AgentPanel.tsx:55-77`); reduced-motion forces 0.01ms.
- 3D/canvas: no three.js. Custom WebGL2 GLSL 300 es shaders: `src/components/atmosphere/{renderer.ts,shaders.ts,AtmosphereField.astro}` (rAF loop) and per-agent material `src/studio/agentMeshRenderer.ts` (caustics, grain, noise).
- Copy tone: sentence case, plain, code comments are reasoned prose ("the stop: the one control that interrupts work, so it is the one bright red"); uppercase only for mono eyebrows/table heads.

## halfturn-hack (mobile, Expo / React Native)
- Frameworks: Expo 54, React Native 0.81.5, expo-router 6, react-native-web, zustand, lucide-react-native icons, expo-blur, expo-glass-effect (native iOS 26 GlassView), expo-linear-gradient, react-native-svg, expo-haptics, vision-camera + mediapipe pose (package.json). No CSS/Tailwind; tokens in `src/theme/*.ts`.
- Fonts: no custom fonts; system (`System` iOS / `sans-serif` Android), mono Menlo/monospace (`src/theme/typography.ts`, `glass.ts`).
- Two themes. Dark drill HUD (`colors.ts`): ink900 #070A0E, ink800 #0B0F14 (bg), ink700 #141B24, ink600 #1C2630, ink500 #27323D, ink400 #3A4854, slate400 #5E6E7C, slate300 #9BAAB8, slate100 #D7E0E8, white #F5F8FA; teal #2DD4BF (primary), cyan #22D3EE (left), orange #FB923C (right), lime #A3E635, rose #FB7185, red #F43F5E, purple #C084FC, amber #FACC15, green #34D399.
  Light "Liquid Glass" (`glass.ts`): bloomWarm #FBF7F0, base #F6F2FA, mist #EDE7F6; ink #181425, inkSoft #403A50, inkMuted #6D6780, inkFaint #9A94A8; bloom gradient #C9C3DF -> #E6E1F1 -> #F2EFF6 -> #EFECF5 (0/.26/.56/1); section accent gradients e.g. home #FCEBA4,#F2D9E6,#CDBEF5,#B7C3F4 solid #8E77E6; audio #BEF3E4->#A6D8F2 #1FB49A; voice #E7D8FB->#C6B3F7 #7C60E4; vocab #FCE9A6->#F7C9A0 #D89A2E; field #C3ECFB->#AFC4F7 #4386DE; feedback #FAD1E4->#DCC7F5 #DB5F9E; data #FBCBC0->#F6B8C4 #E05A54; underglow #A085F6.
- Type: dark scale 12/14/16/18/22/28/40/56/88 (weights 500/600/400/600/700/800/800/900). Glass scale: hero 72/200/-1.5, display 48/200, numeral 40/200 tabular, title 24/600, subtitle 17/600, body 15/400, label 13/600, overline 11/700 +1.6 UPPERCASE, caption 12/500.
- Spacing 4pt: 0/4/8/12/16/24/32/48/64; hitSlop 12 (`spacing.ts`). Radii: 8/12/16/24/999; glass chip 16, card 24, lozenge 26, squircle 20, pill 999, `borderCurve: 'continuous'`.
- Glass/shadow: fills rgba(255,255,255,.36/.55/.74/.30), border rgba(255,255,255,.75), BlurView intensity 26/48/74, sheen .55->.12->0; shadows card #2A2340 op .08 r22 y10, floating #251E3C op .14 r30 y14 (`glass.ts`, `components/glass/GlassSurface.tsx`).
- Buttons (`src/components/Button.tsx`): radius 16, paddingH 24, sizes md/lg/xl use font 18/22/28; also GlassPill, GlassIconButton. Labels mostly sentence case ("Clear data", "Keep screen awake"), stat labels UPPERCASE ("AVG SESSION", "CUES FIRED"). No keyboard hints (mobile).
- Nav: custom `GlassTabBar` in `app/(tabs)/_layout.tsx`; tabs index/stats/history/profile.
- Motion (`src/theme/motion.ts`): durations 160/220/320ms, LayoutAnimation easeInEaseOut fade/scaleXY; haptics.
- 3D/canvas: none; SVG (HalfTurnArc, Sparkline, PoseOverlay, TrackingRing).
- Copy: terse coaching labels, sentence case, cue colour-coded (left cyan / right orange).

## Design systems: glendonC/many-minions and glendonC/mercature
Shallow clones at scratchpad/glendon/{many-minions,mercature}. Code was read, never run.

## 1. many-minions
**Stack** (package.json): Next ^16.3.2, React ^19.2.8, plain CSS Modules (no Tailwind), lucide-react ^1.34.0 icons, motion ^13.4.2, @visx/* ^4 charts, border-beam ^1.3.0, thinking-orbs 0.3.1.
**Fonts** are loaded in src/app/layout.tsx from `@fontsource-variable/hanken-grotesk/wght.css` and `@fontsource-variable/source-sans-3/wght.css`.
- `--font-display: "Hanken Grotesk Variable", "Arial Narrow", "Helvetica Neue", sans-serif`
- `--font-body: "Source Sans 3 Variable", ui-sans-serif, system-ui, ...`
- Weights: `--weight-regular: 400`, `--weight-medium: 450`, `--weight-strong: 500`. h1–h6, b, strong and th are set to 500 (from globals.css). Nothing is heavier than 500.
- Body: 1rem, line-height 1.55, antialiased.

**Colour** (src/app/globals.css :root, light theme). Neutrals follow the Notion warm grey scale.
- bg/map-paper `#f7f7f5`, bg-subtle `#fbfbfa`, bg-muted `#efeeeb`, surface `#ffffff`, text/graphite/action `#1f1e1b`, action-hover `#000000`, text-secondary/slate `#6b6a65`, slate-dark `#48463f`, hairline `#e3e2e0`, mark-plate `#e9e8e4`, stage `#191919`
- Single accent "route-teal" (actually blue): `#3b5bdb`, dark variant `#2f4ac0`, route-mist `#e8edfc`. Coral `#f06445`, coral-mist `#f1ded9`
- Status: danger `#b0362a`, success `#2e703f`, warn `#8a5a12`
- Brand: minion-blue `#4546c8`, minion-yellow `#f5b82e`, minion-green `#55ad68`, minion-coral `#f06445`. Vendor: `#4c78c2` `#756ba9` `#347361` `#a85a50`
- Pastel tints: lilac `#d9cdf7`, sky `#c9def5`, mint `#c8ecd9`, peach `#f6d9c4`, rose `#f5cfdc`, lemon `#f3ebbd`
- hover-fill `rgb(31 30 27 / 6%)`, selected-fill `rgb(31 30 27 / 9%)`. Tooltip bg `#1f1e1b`
- Dark theme (prefers-color-scheme plus `data-theme`): bg `#111111`, surface `#202020`, raised `#252525`, text `#ededec`, secondary `#a8a7a3`, hairline `#2f2f2f`, accent `#8fa6ff`, danger `#f0736a`, success `#6fcf8a`, warn `#e0a83c`
- Grain: an SVG feTurbulence noise data-URI (`--mesh-grain`)

**Type scale**: no token scale. These are the most frequent literal sizes across src/**/*.css: 0.8125rem (58), 0.78rem (47), 0.75rem (44), 0.72rem (41), 0.82rem, 0.875rem, 0.9375rem, 1rem. UI text is small, 12–15px. Letter-spacing values: -0.02em, -0.01em, -0.045em (display), and 0.14em/0.06em for the 20 uppercase labels.
**Layout and spacing**: `--container: 80rem`, `--gutter: clamp(1.25rem, 4vw, 4rem)`. Rail is 3.5rem compact and 14rem open, icon box 2.1rem (ProductChrome.module.css:574-577).
**Radii**: `--row-radius 0.625rem`, `--card-radius 0.875rem`, `--glass-radius 0.9rem`, button 0.5rem, plus 999px pills and 50% circles.
**Shadows and glass**: `--surface-shadow: 0 6px 24px rgb(0 0 0/8%), 0 1px 3px rgb(0 0 0/6%)`, `--panel-shadow: 0 24px 60px rgb(0 0 0/14%), 0 2px 8px rgb(0 0 0/6%)`, focus ring `0 0 0 2px surface, 0 0 0 4px #3b5bdb`. Glass is turned off: a comment says the theme "is flat now" and `--glass-blur: none`. Only a few backdrop-filter blur(10–14px) uses remain.
**Buttons** (src/components/ui/Button.module.css): heights 28px default, 24px sm, 32px lg. Radius 8px, 13px type at weight 400, 14px lucide icons, gap 6px. Kinds: ghost, secondary (hairline border), tonal (6% ink fill), solid (ink bg, white text, at most one per surface), danger (soft coral). Pressed state is `scale(0.97)`. No lift. Labels use sentence case ("Get started").
**Keyboard hints**: `<kbd>⌘</kbd><kbd>K</kbd>` on CommandSearch with aria-keyshortcuts "Meta+K Control+K". Sheets and menus show an Esc kbd.
**Nav**: a left product rail (ProductChrome) that collapses and expands at 180ms `cubic-bezier(0.22,0.78,0.2,1)`. The public header pill has the links "Meet / Why / How" (siteHeaderCopy.ts).
**Panels and cards**: opaque white, hairline border, small shadow, 0.875–0.9rem radius. Scrims are 12% (panel) and 20% (dialog).
**Motion**: `--ease-out cubic-bezier(0.23,1,0.32,1)`, `--ease-in-out cubic-bezier(0.77,0,0.175,1)`, 140ms/220ms, 40ms stagger. `[data-enter]` fades up from 4px using `@starting-style`. Reduced motion zeroes all of it. The motion library is used in settings, usage and operations.
**Canvas and 3D**: 2D canvas only (DotField, GraphSurface, RunCanvas). Animated "minion" mascots are built from SVG/CSS (components/brand). No WebGL dependency.
**Copy tone**: plain sentence case and calm statements. Copy lives in *Copy.ts files. Examples: "Your autonomous team for commerce work.", "Get started", "Works with". Example requests are real-sounding tasks ("Which products have no stock left?").

## 2. mercature
**Stack**: Vite 8.3.1, React 19.3.0, plain global CSS (no Tailwind, no UI library), a hand-rolled icon set (src/ui/icons.tsx) and primitives (src/ui/*). Also onnxruntime-web, @huggingface/tokenizers, bot-avatars, thinking-orbs 0.3.2. No animation library.
**Fonts**: Outfit, self-hosted woff2 at weights 300, 400 and 500, `font-display: swap` (src/style.css:1-18). Stack: `Outfit, system-ui, sans-serif`. The theme-color meta is `#f6f7f7` (index.html).
**Colour** (src/style.css :root, light theme; no prefers-color-scheme block found):
- paper `#f6f7f7`, surface `#ffffff`, ink `#1d2125`, muted `#5d6369`, field `#8a9095`, line `rgb(29 33 37/0.12)`, hairline `/0.1`, hairline-strong `/0.18`, ground `color-mix(ink 4%, paper)`
- Primary is a gradient: `linear-gradient(145deg, #3a3f43, #202427 55%, #141618)`, hover `#474d52…`, on-primary `#f3f4f5`, ui-primary-hover `#30353a`
- Status: reachable/accent `#1f5fa8` (fill `#cfe0f5`), blocked `#a6501c` (fill `#f6d2b8`), unknown `#5f6368`, error `#a33b2e` / `#fdf0ec`, barrier `#e0905f`
- 17 "kind" hues, e.g. steps `#b48cff`, kerb `#f2d13b`, broken `#ff7a9c`, ramp `#5fd47a`, handrail `#33d1d6`
**Type scale**: xs 13, s 14, m 15, l 17, xl 22px, guide 18px, display `clamp(40px, 6vw, 84px)`. Leading 1.2/1.4/1.5. Tracking -0.01em, -0.02em (titles), 0.08em (caps). A comment says "Nothing reads below 13 px".
**Spacing**: 2/4/8/12/16/24/32/48px (`--space-0..7`). Tap target 44px.
**Radii**: xs 6, s 8, m 12, panel 14, sheet 16, l 20, pill 999px.
**Shadows and glass**: shadow-s `0 1px 2px rgb(20 22 24/.06), 0 4px 12px rgb(20 22 24/.06)`, shadow-panel `0 2px 6px -2px …/.08, 0 16px 40px -10px …/.22`, shadow-lift. Glass is central: `--glass-filter: blur(24px) saturate(160%)`. glass-charcoal `rgb(27 30 33/0.82)` has 0.5px inset edges, glass-light `rgb(250 251 251/0.76)`. Text on the map uses a multi-layer halo text-shadow.
**Buttons** (src/ui/ui.css:48-70): every button has a 44px hit box with a slimmer ::before shape drawn inset 7px. Text button radius 8px. The primary is a pill with 18px padding, an ink fill, an inset highlight and a small shadow. Icon button is a circle with an 18px icon and can sit on a charcoal-glass surface. Labels are 14px at weight 500, letter-spacing -0.005em. Icons are 16px. Disabled opacity is 0.4.
**Keyboard hints**: `.ui-kbd` is a 20px keycap with 5px radius and an inset hairline plus a bottom edge, 13px at weight 500 (ui.css:88). Kbds sit inside the primary button.
**Panels**: `.ui-panel` is charcoal glass by default, radius 14px, padding 2px 14px 8px, 52px header, 15px/500 title. `data-tone=light` and a `data-size=card` variant (radius 12px). Panels enter with a 240ms translateY(4px) scale(.985) animation.
**Nav**: no app shell. It is a map-first spatial workspace with a floating top bar (60px gradient fade in kit.css) and floating panels and sheets.
**Motion**: `--ease cubic-bezier(0.2,0.7,0.2,1)`, ease-in-out `cubic-bezier(0.45,0,0.2,1)`, hover 120ms, fast 160ms, panel 240ms, slow 400ms. Press scale 0.97, 100ms. Hover lift -1.5px. 60 CSS @keyframes.
**3D and canvas**: WebGL2 renderer (src/space3d/render.ts:206, `getContext('webgl2', …)`), 2D FxCanvas, labelled photos, map.
**Copy tone**: sentence case and conversational, with a game-style guide dialogue ("What is there now?", "Is that right?", "In your words", "Is the ticket booth step-free?"). Uppercase is used only 4 times.

## Design system: glendonC/siterra and glendonC/boopy
Paths relative to scratchpad/glendon/<repo>. Only values read from files; "not found" means not checked/located.

## siterra (web app: apps/web)
- Stack (apps/web/package.json): Next 16.4.1, React 19.3.1, three 0.169.0, maplibre-gl 6.14.0 + maplibre-contour 0.1.1, motion 14.1.0, zod. No Tailwind, no UI kit: CSS Modules (components/**/*.module.css) + CSS custom properties.
- Fonts: @fontsource-variable/ibm-plex-sans (variable), @fontsource/ibm-plex-mono 400 + 500, imported in apps/web/app/layout.tsx. Stacks (design/tokens/siterra.css): --font-sans "IBM Plex Sans", "IBM Plex Sans Arabic", "Noto Sans Tifinagh", system-ui...; --font-condensed "IBM Plex Sans Condensed"; --font-mono "IBM Plex Mono", ui-monospace, "SF Mono", Menlo.
- Token sources: design/tokens/siterra.css (generated from siterra.tokens.json, v1.3; light default, data-theme="dark"); app/daylight.css (in use: --paper/--ink etc.); app/obsidian.css (data-theme="obsidian" for instrument views).
- Core colours (light): paper/canvas #f2efea, ink/text-primary #2b2925, secondary #6b6762, tertiary #6a6764, surface/card #fdfdfc, subtle #efeeed, accent/selected #b5561f, border-default #a8a6a3, control border #878481, hairline rgb(43 41 37/0.16), card-glass rgba(253,253,252,0.78), veil rgba(242,239,234,0.72). Status: danger #b53e35/#fee9e5, warning #8f5c16/#fdebd8, success #1d773b/#e2f4e5, info #226bac/#e3f0fe.
- Dark (siterra.css): canvas #171513, sunken #1f1d1b, surface #272623, overlay #302e2c, text #efefed / #d8d7d4 / #bfbebb, focus ring #cfab6d.
- OKLCH "triad" (obsidian.css) light: blue #1d6fe8, red #d94838, yellow #d48817, green #1e824c (soft = 12% alpha); obsidian dark: #4d9bff, #f26b5b, #f2b238, #3dbe7a. Keycap bg #3d4248, ink #ffffff.
- Data ramps: NDVI #f3e7a7 #d4c157 #a0a818 #60920c #217825 #0e572d #19341f; categorical #cb5a1a #6b359b #1a9388; rain #a0cff7 #6ba1dc #4273bb.
- Type scale (siterra.css): display 28/34 w500 -0.56px; title 22/28 w500 -0.22px; heading 16/22 w500; body 14/20 w400; label 12/16 w500; small 12/16; identifier 12/16 mono; hero-opening 48/52 w400; hero-sky 48/54 -0.24px; hero-figure 44/50 w300; hero-statement 22/30; hero-command 17/24; hero-body 15/22; hero-range 12/16 w500 +1.2px; credit 10/14 mono. Weights used: 300, 400, 500 only.
- Spacing: 0,2,4,8,12,16,20,24,32,40,48,64px (--space-*).
- Radii tokens: island 12, card 0, control 8, chip 6, pill 999, key 3. Actual CSS most frequent: 2.5px(14), 2px(13), 4px(11), 6px(10), 3px(9), 1px(9), 999px(8) -> near-square, sharp.
- Shadows: island 0 1px 2px rgb(43 41 37/.08), 0 8px 28px rgb(43 41 37/.1); popover ...0 6px 18px .1; dialog ...0 12px 40px .18; control 0 8px 24px rgb(43 41 37/.08). Dark island 0 8px 24px rgb(0 0 0/.36), 0 1px 2px rgb(0 0 0/.24).
- Glass: backdrop-filter blur(20px) saturate(1.25); blur(20px) saturate(1.22) brightness(1.04); blur(14px) saturate(1.08); blur(26px) saturate(1.06); blur(18px) saturate(0.6); blur(6px). Atmosphere gradient --detroit-atmosphere (obsidian.css).
- Buttons (components/controls/Control.module.css): .control 34px tall, padding 0 14px, 1px hairline border, radius 2px, transparent, 400 13px/18px; hover fill rgb(43 41 37/.05). .primary: text only, no border, 500 13.5px, +0.01em, hover -> triad blue. .withKey: standalone 22x22 keycap (radius 3px, mono 500 12px, +0.03em) left of plain grey text, no outer border. Transitions 140ms ease-out. Keycap glyphs seen: ESC, SPACE, ↵, ⌫, CLICK, DRAG, Esc (uppercase). text-transform: uppercase used 9x.
- Layout tokens: island inset 16, hit target 44 (min 24), sheets 400/440/480px, legend 280, case card 440, stack-below 960px.
- Motion: durations feedback 120, reveal 220, panel 280, compose 360, camera 900/2400, arrival 2800, stagger 40ms; easing standard cubic-bezier(0.22,1,0.36,1), exit cubic-bezier(0.4,0,1,1). motion lib dependency present.
- 3D: three.js scenes in lib/instruments/valley/scene/* (terrain, cutaway, layer-stack, sheets, stage), lib/overview/scene/*; MapLibre map with hillshade/contours (map-* tokens).
- Tone: precise, sourced, scientific (comments cite contrast ratios "5.2:1", "VC-01" rules; title "Siterra").

## boopy (Meta Quest 3 Unity app + Node service; no web frontend)
- Stack: Unity 6000.3.25f1, Meta XR SDK core + MR Utility Kit, XR Hands, OpenXR (quest/Packages/manifest.json); TextMeshPro. service/: Node >=24.15, Biome, no UI.
- Fonts: IBM Plex Sans Regular + Medium, IBM Plex Sans KR Regular + Medium as TTF in quest/Assets/Boopy/Resources/Fonts/.
- Colours (quest/Assets/Boopy/Runtime/SpatialTheme.cs): Panel rgb(16,17,18) @0.94 alpha; Control rgb(36,38,40); Emphasis rgb(52,55,58); Text rgb(243,244,243); Secondary rgb(184,188,191); Porcelain rgb(232,235,233); Cyan (0.43,0.89,0.94) [~#6de3f0]; ActionRest same @0.55; Amber (0.914,0.773,0.541); Ember rgb(229,185,140).
- Type (world units, TMP): Title 0.27, Body 0.23, Utility 0.20; panel Width 0.56m, Padding 0.015, Gap 0.014, Target 0.060.
- Motion: RevealSeconds 0.320. Chips: Packages/com.boopy.client/Runtime/ChipStyle.cs (not detailed).
- Tone (README.md): plain, second person, short sentences ("Point at something through Quest 3...").

## glendonC misc repos: design-system extraction
All paths relative to scratchpad/glendon/. Only values read from files.

## clankybuddy (web game, vanilla JS + Vite ^7)
- Framework: vanilla JS + Vite (packages/web/package.json). Canvas/stage game (packages/web/src/main.js, styles/stage.css).
- Fonts: Inter + InterDisplay via https://rsms.me/inter/inter.css (packages/web/index.html:10); mono "SF Mono", ui-monospace... (styles/tokens.css)
- Colours (dark, styles/tokens.css): --bg #08080a, --surface #101013, --surface-2 #16161a, --border #1c1c22, --border-2 #2a2a31, --fg #ededf0, --fg-2 #888892, --fg-3 #5a5a63, --mood-positive #34d399, --mood-negative #f87171, --char-accent #ededf0, --char-accent-glow rgba(237,237,240,0.22), --surface-overlay rgba(10,10,14,0.96), --surface-translucent rgba(10,10,14,0.78). Light theme redefined lower in same file.
- Type scale: 11 / 12 / 13 / 15 / 20 / 30px (--t-xs..--t-xl), weights 400/600; display roles 24-44px, stat hero clamp(28px,3vw,40px).
- Radii (most used in styles/): 999px (24x), 4px, 6px, 8px, 50%, 3px.
- Shadows: --shadow-popover inset 0 1px 0 rgba(255,255,255,0.06), 0 18px 48px rgba(0,0,0,0.42); --shadow-tooltip 0 12px 32px rgba(0,0,0,0.5); slot buttons use bevel gradient + inset highlights (--slot-bg, --slot-shadow).
- Motion: --ease cubic-bezier(0.25,0.1,0.25,1), --ease-spring cubic-bezier(0.16,1,0.3,1), 140/220/320ms.
- Tone: irreverent meme ("Beat up filthy clankers", "chud ngmi developers").

## mobile-surfaces (iOS Live Activities lib; Astro docs site + Expo app)
- Site: Astro ^5 + Tailwind v4 (apps/site/package.json, apps/site/src/styles/global.css). App: Expo ~55, React Native 0.83.6.
- Fonts: Geist + Geist Mono via @fontsource-variable (global.css).
- Site colours (@theme): ink #0a0a0a, paper #fafaf7, cream #f5efe0, coral #ffd6cc, mint #d6efd9, lavender #e0d8f4, rose #fcd6e3, sky #d4e4f7. Pastel bento.
- Radii: --radius-tile 28px, --radius-card 16px. Hairline border rgba(10,10,10,0.08).
- App palette (apps/mobile/src/theme.ts): surface #F7F5F0, surfaceElevated #FFFFFF, primary #7BA591, accent #C97B63, inkPrimary #1F1B16, inkSecondary #6B6359, success #6E9F7E, warning #D4A24C, dangerSurface #FDE2DD, dangerText #7A2922, disabled #CFCEC9.
- No 3D. packages/tokens is push tokens, not design tokens.
- Tone: dry technical ("wire format for iOS Live Activities... every silent-failure mode enforced as a CI invariant").

## albedian (3D astronomy app; React 19 + three 0.187 + Vite 6, plus webgpu-spike)
- Fonts: self-hosted Geist / Geist Mono variable woff2 (apps/web/src/styles/fonts.css; /fonts/geist/Geist-wght.woff2).
- "Look" tokens (apps/web/src/styles/look-tokens.css): field #000000, ink #f4f3ef, night #0b0b0b, ink-2 rgba(244,243,239,0.66), ink-3 0.48, hair 0.14, line 0.88, wash 0.1; evidence colours observed #f4f3ef, catalog #c9daff, predicted #f5b83d, simulated #a78bfa; tracking -0.01em; logo weight 600, tracking -0.048em, 21px.
- HUD (albedian.css): --alb-bg #07080a, glass rgba(13,15,20,0.82), glass-strong rgba(10,12,16,0.92), border rgba(200,206,216,0.14), text #edeff2 / #8e95a2 / #5e6572, accent #8ab4d8, gold #d4b483.
- Controls: heights 36/48/44px with font 15/17/16px; tags 28px h, 13px. Radii (hud-tokens.css): pill 100px, palette 12px, item 8px, key 5px.
- Blur: backdrop-filter blur(14px) most used; also 8/12/16px.
- Motion: spring cubic-bezier(0.175,1.4,0.32,1) 1200ms; standard (0.4,0,0.2,1); frame-in (0.16,1,0.3,1) 400ms; words-in 300ms delayed 120ms rising 6px, 20ms stagger; press scale 0.97 / 150ms; sheet (0.37,0.37,0.08,1.05) 500ms; reduced-motion block present.
- Tone: poetic tagline "See (Beyond) the Night Sky. Start from your photograph, not an anonymous universe."

## isogon (wildfire simulation site; React 19 + three ^0.187 + Vite 6)
- Fonts: Geist 300-700 + IBM Plex Mono 400/500 via Google Fonts (css2 URL in website/).
- Tokens (website/src/styles/system.css): night #080b11, plate rgba(8,11,17,0.82) with blur(12px), ink #f3f4f6 / #c3c8d1 / #9aa1ad / off #6b7280, edge #7c8392, rule #2b303a, focus #d6f1ff, detection #8fd6f5, modis #ff7a45, caution #e9c46a, fail #ffb08a.
- Type: display 40/44, title 22/28, body 15/22, label 13/18, fine 12/16; weights 300/400/500.
- Spacing 4/8/12/16/24/32/48/64, gutter clamp(16px,1.7vw,32px). Corner brackets 8px, 1.5px stroke, 4px gap (instead of rounded cards).
- Motion: cubic-bezier(0.22,1,0.36,1), 160ms / 420ms.
- Tone: sober scientific, numbers-first ("graded against... VIIRS, which it never saw").

