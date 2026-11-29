# Third-party work

<!--
Status: current - moved here from the README (captain, 2026-11-29); changes when a model, dataset or asset is added
-->

What this repository uses from others, under which licence, and what we changed.

- **Anatomy geometry:** BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International. https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html
- **Simplified, browser-ready form of that geometry:** the human-atlas project (MIT code), https://github.com/ashemag/human-atlas. `tools/extract_heart.py` reads its model files and writes the heart and great vessels (17 groups, about 85,000 triangles) into `prototype/heart.json`. Our changes: selection of heart structures, recentring, scaling and packing.
- **Knee anatomy:** SPL Knee Atlas, Surgical Planning Laboratory, Brigham and Women's Hospital (Harvard), via Open Anatomy, under the 3D Slicer License (research use). `tools/knee_atlas_pack.py` turns its 48 MRI-derived structures into `frontend/public/anatomy/knee.glb`. Details: `frontend/public/anatomy/ATTRIBUTION.md`.
- **Sample knee MRI:** Shahare P, Dwidmuthe S, Das D, Reddy H. "A Unique Presentation of Bilateral Posterolateral Corner Injury With Right Posterior Cruciate Ligament and Left Anterior Cruciate Ligament Tears", Cureus 2026, https://doi.org/10.7759/cureus.106046, Figure 3, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Cropped into four panels; the red marks are the authors'. In `web/public/samples/mri/knee-acl-left/`; its one-line report is sample text we shortened from the article, not a radiologist's report.
- **Sample lumbar spine MRI:** SPIDER lumbar spine MRI dataset, van der Graaf et al., CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), https://zenodo.org/records/10159290. Five middle sagittal T2 slices of patient 4 and of patient 12, cut and rescaled by `tools/mri_slices.py`, in `web/public/samples/mri/spine-spider-4/` and `web/src/live/samples/mri/`. The spine reader in `mri/spine/` was trained and tested on this dataset; its report texts in `web/src/live/samples/mri/` are sample text written from the dataset's grades, not a radiologist's report.
- **Sample knee MRI for the knee reader:** KneeMRI dataset, Clinical Hospital Centre Rijeka, Štajduhar et al. 2017, https://zenodo.org/records/14789903, CC BY-NC-ND 4.0 (https://creativecommons.org/licenses/by-nc-nd/4.0/). Five middle sagittal slices of volume 482432-6 in `web/public/samples/mri/knee-kneemri-482432/`, unchanged apart from contrast scaling and resizing; non-commercial use.
- **Scan readers:** the knee reader runs the open model Volkopat/rsna-knee-2026-c9cu (CC BY-NC 4.0, research use, https://huggingface.co/Volkopat/rsna-knee-2026-c9cu); its weights are downloaded by `mri/knee/setup.sh` and are not in this repository. The optional spine segmenter is TotalSpineSeg (LGPL-3.0, https://github.com/neuropoly/totalspineseg), fetched by `mri/spine/setup.sh --segmenter`. Details and measured results: `mri/knee/README.md`, `mri/spine/README.md`.
- **3D rendering:** three.js r128 (MIT), loaded from a CDN.
- **Take-home whiteboard sketches:** drawn by the Google Gemini image model `gemini-3-pro-image` from the prompts in `tools/whiteboard_sketches.mjs` (2026-11-29), trimmed and saved as WebP in `web/src/stage/sketches/`. Not checked by a clinician.
- **Brand:** the diaphana mark (the "one-line knee") was drawn for this project; files in `docs/brand/`. The word in the lockup is set in Figtree Medium (SIL Open Font License 1.1) and turned into outlines, so the files need no font.

More organs can be packed the same way by extending the group list in the tool.
