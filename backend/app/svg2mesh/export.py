"""Write one GLB per picture: one node per part, named exactly as the manifest says (D-014).

Hand-written rather than through trimesh so that each part stays ONE node with ONE primitive,
keeps its analytic normals, and can carry per-vertex colours when the SVG painted the part in
several fills (trimesh's exporter would either drop the material or the colours)."""
from __future__ import annotations

import json
import struct
from dataclasses import dataclass

import numpy as np


@dataclass
class PartMesh:
    name: str
    label: str
    kind: str               # "region" | "tube"
    vertices: np.ndarray    # (n, 3) float
    faces: np.ndarray       # (m, 3) int
    normals: np.ndarray     # (n, 3)
    face_colors: np.ndarray  # (m, 3) sRGB 0..1
    color: str              # manifest colour: the fill covering the largest area
    opacity: float = 1.0    # below 1 for a part the picture shows only as an outline (see builder)


def hex_to_rgb(h: str) -> np.ndarray:
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)])


def _linear(c: np.ndarray) -> np.ndarray:
    # glTF colours are linear; SVG fills are sRGB.
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def _unweld_by_colour(p: PartMesh):
    """Duplicate vertices along colour seams so every face keeps its own fill crisply."""
    cols, cid = np.unique(np.round(p.face_colors, 4), axis=0, return_inverse=True)
    cid = cid.ravel()
    if len(cols) <= 1:
        return p.vertices, p.faces, p.normals, None
    pairs = np.column_stack([p.faces.ravel(), np.repeat(cid, 3)])
    uniq, inv = np.unique(pairs, axis=0, return_inverse=True)
    inv = inv.ravel()
    verts = p.vertices[uniq[:, 0]]
    norms = p.normals[uniq[:, 0]]
    vcol = cols[uniq[:, 1]]
    return verts, inv.reshape(-1, 3), norms, vcol


def build_glb(parts: list[PartMesh]) -> bytes:
    blob = bytearray()
    views, accessors, meshes, nodes, materials = [], [], [], [], []

    def add(data: bytes, target: int | None) -> int:
        while len(blob) % 4:
            blob.append(0)
        view = {"buffer": 0, "byteOffset": len(blob), "byteLength": len(data)}
        if target:
            view["target"] = target
        blob.extend(data)
        views.append(view)
        return len(views) - 1

    for p in parts:
        verts, faces, norms, vcol = _unweld_by_colour(p)
        verts = verts.astype(np.float32)
        norms = norms.astype(np.float32)
        idx = faces.astype(np.uint32).ravel()
        attrs = {}
        v = add(verts.tobytes(), 34962)
        accessors.append({"bufferView": v, "componentType": 5126, "count": len(verts), "type": "VEC3",
                          "min": verts.min(axis=0).tolist(), "max": verts.max(axis=0).tolist()})
        attrs["POSITION"] = len(accessors) - 1
        v = add(norms.tobytes(), 34962)
        accessors.append({"bufferView": v, "componentType": 5126, "count": len(norms), "type": "VEC3"})
        attrs["NORMAL"] = len(accessors) - 1
        if vcol is not None:
            rgba = np.column_stack([_linear(vcol), np.ones(len(vcol))])
            v = add(np.round(rgba * 255).astype(np.uint8).tobytes(), 34962)
            accessors.append({"bufferView": v, "componentType": 5121, "normalized": True,
                              "count": len(rgba), "type": "VEC4"})
            attrs["COLOR_0"] = len(accessors) - 1
            base = [1.0, 1.0, 1.0, float(p.opacity)]  # glTF multiplies factor by COLOR_0; white keeps fills true
        else:
            base = _linear(hex_to_rgb(p.color)).tolist() + [float(p.opacity)]
        v = add(idx.tobytes(), 34963)
        accessors.append({"bufferView": v, "componentType": 5125, "count": len(idx), "type": "SCALAR"})
        material = {"name": p.name, "pbrMetallicRoughness": {
            "baseColorFactor": base, "metallicFactor": 0.0, "roughnessFactor": 0.5}}
        if p.opacity < 1.0:
            # See-through, so the parts drawn behind it stay visible, as they are in the picture
            material["alphaMode"] = "BLEND"
            material["doubleSided"] = True
        materials.append(material)
        meshes.append({"name": p.name, "primitives": [{
            "attributes": attrs, "indices": len(accessors) - 1, "material": len(materials) - 1, "mode": 4}]})
        nodes.append({"name": p.name, "mesh": len(meshes) - 1})

    while len(blob) % 4:
        blob.append(0)
    gltf = {"asset": {"version": "2.0", "generator": "body-explained svg2mesh"},
            "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}],
            "nodes": nodes, "meshes": meshes, "materials": materials,
            "accessors": accessors, "bufferViews": views,
            "buffers": [{"byteLength": len(blob)}]}
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    total = 12 + 8 + len(js) + 8 + len(blob)
    return b"".join([struct.pack("<4sII", b"glTF", 2, total),
                     struct.pack("<I4s", len(js), b"JSON"), js,
                     struct.pack("<I4s", len(blob), b"BIN\x00"), bytes(blob)])


def manifest(parts: list[PartMesh]) -> list[dict]:
    out = []
    for p in parts:
        v = p.vertices
        lo, hi = v.min(axis=0), v.max(axis=0)
        entry = {"id": p.name, "name": p.name, "label": p.label, "color": p.color, "kind": p.kind,
                 "centroid": [round(float(x), 5) for x in v.mean(axis=0)],
                 "bbox": [[round(float(x), 5) for x in lo], [round(float(x), 5) for x in hi]]}
        if p.opacity < 1.0:
            entry["ghost"] = True
        out.append(entry)
    return out
