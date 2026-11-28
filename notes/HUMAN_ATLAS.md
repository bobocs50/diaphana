# human-atlas: reference for the 3D view

<!--
Status: snapshot - read 2026-11-28 from github.com/ashemag/human-atlas
Checked against: 39211b5
-->

Repo: https://github.com/ashemag/human-atlas · demo: https://human-atlas-seven.vercel.app · code MIT, anatomy CC BY 4.0 (R5).

## 1. What it is
3D anatomy explorer: BodyParts3D 4.0 adult male, 2,234 selectable meshes, 15 systems, 3,432 named concepts. VERIFIED: README.

## 2. Stack (package.json)
React 19, three 0.159, Vite, Tailwind 4, shadcn/base-ui, TypeScript (`tsc --noEmit` as check), oxlint. Node >= 22.13. `npm run dev` on port 3016.

## 3. Files worth reading
| File | What we take from it |
|---|---|
| app/scene.tsx | three.js scene, batched geometry, per-structure GPU textures for visibility and selection: glow marked, fade rest |
| app/anatomy.ts | names, concepts, systems: the lookup for 2D part → mesh ids |
| app/agent-tools.ts | WebMCP search/inspect tools: a ready-made `findStructure` |
| app/pointer-tap.ts | tap vs drag on touch |
| app/model-download.ts | streams the ~33 MB gz chunks; preload on the patient page |
| public/models/atlas.json + body-*.bin.gz | the data; `tools/extract_heart.py` cuts one region out of it |
| public/ATTRIBUTION.md | the credit we must keep |

## 4. How we use it
Fork the viewer into web/, drop the explode/inventory UI, keep select/isolate/camera. Drive it from our marks (ARCHITECTURE.md 2.4).
