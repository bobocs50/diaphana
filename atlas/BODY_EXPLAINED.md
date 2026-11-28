# This folder

The human-atlas viewer (https://github.com/ashemag/human-atlas, upstream commit 1c38bf3, MIT licence in
`LICENSE`, anatomy data BodyParts3D 4.0 under CC BY 4.0 as credited in `public/ATTRIBUTION.md`), copied
as it is, with the patient's case added for Body Explained:

- `app/anatomy.ts`: a `case` field in the scene state (region and marked structures).
- `app/scene.tsx`: when a case is set, the camera flies to the region, the body fades back, the body
  bones the detailed pack replaces are hidden, the pack from `public/anatomy/` is placed by
  `regions.json`, and the marked structures pulse red. Clearing the case flies back.
- `app/page.tsx`: the "Patient's case" panel, three demo cases, and `window.bodyFocus.show(text)` /
  `.reset()` plus `postMessage({ type: "body-focus", text })` for other pages.
- `app/globals.css`: the panel's styles.
- `public/anatomy/`: the detailed knee (SPL Knee Atlas) and its placement, built by
  `tools/knee_atlas_pack.py` and `tools/body_atlas_pack.py`; credits in `public/anatomy/ATTRIBUTION.md`.
- Left out: the uncompressed `public/models/body-*.bin`. The viewer loads the `.gz` files in every
  browser that has DecompressionStream.

Run: `cd atlas && npm ci && node_modules/.bin/vite --config vite.config.ts --port 3016`, then open http://localhost:3016.
Name the config explicitly: a wrapper around the command (such as a shell alias) can start vite without it, and then every page answers "not found".
