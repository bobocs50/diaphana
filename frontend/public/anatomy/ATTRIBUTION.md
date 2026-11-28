# Anatomy data in this folder

## knee.glb, knee.manifest.json

SPL Knee Atlas: an MRI-based atlas of the human knee by the Surgical Planning Laboratory, Brigham and
Women's Hospital, Harvard Medical School. Distributed through Open Anatomy under the 3D Slicer License
(redistribution and usage, Part B). The licence describes the data as made for research; clinical use
is neither recommended nor advised.

- Atlas page: https://openanatomy.org/atlas-pages/atlas-spl-knee.html
- Download used: https://openanatomy.org/atlases/nac/knee-2016-09.zip
- Licence text: https://spdx.org/licenses/3D-Slicer-1.0.html

Our changes, made by `tools/knee_atlas_pack.py`: the 48 surface models were read, reduced from about
2.4 million to about 160,000 triangles, recentred, scaled, rotated from Slicer's RAS axes to Y-up,
recoloured by group for readability, and packed into one GLB with one named mesh per structure.
Muscles, vessels, nerves and fat are see-through so the joint stays visible. It shows one reference
knee, not a patient's own scan.

## body.glb, body.manifest.json, regions.json

BodyParts3D 4.0, (c) The Database Center for Life Science, licensed under CC Attribution 4.0
International (https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html), in the simplified form
prepared by the human-atlas project (https://github.com/ashemag/human-atlas, MIT code).

Our changes, made by `tools/body_atlas_pack.py`: skin, skeleton, heart, lungs and airways, digestive
organs and kidneys were taken from the 2,234 meshes, reduced to about 187,000 triangles, recoloured by
system, and packed into one GLB with one named mesh per structure. The skin is see-through. `regions.json`
says where the detailed knee sits in this body: its size comes from bone sizes both models share, its
position from the joint (top of tibia, head of fibula, bottom of femur). Adult male reference only.
