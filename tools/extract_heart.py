"""Extract the heart and great vessels from the human-atlas BodyParts3D chunks
into one small pack: heart.json (groups, mesh offsets) and heart.bin
(Int16 positions scaled to a unit cube, Uint16 indices).
Usage: python3 -I extract_heart.py MODELS_DIR OUT_DIR
"""
import sys, json, re, struct
from array import array
from pathlib import Path
src = Path(sys.argv[1]); out = Path(sys.argv[2])
atlas = json.loads((src / 'atlas.json').read_text())
chunks = [(src / c['url'].split('/')[-1]).read_bytes() for c in atlas['chunks']]
parts = atlas['parts']
def by_name(rx): return [p for p in parts if re.search(rx, p['name'], re.I)]
def by_id(*ids): return [p for p in parts if p['id'] in ids]
GROUPS = [
 ('muscle', by_name(r'^Wall of ventricle$')),
 ('ra', by_name(r'^(Wall|Cavity) of right atrium$')),
 ('la', by_name(r'^(Wall|Cavity) of left atrium$')),
 ('rv', by_name(r'^Cavity of right ventricle$|papillary muscle of right ventricle')),
 ('lv', by_name(r'^Cavity of left ventricle$|papillary muscle of left ventricle')),
 ('mv', by_name(r'leaflet of mitral valve')),
 ('tv', by_name(r'leaflet of tricuspid valve')),
 ('av', by_name(r'cusp of aortic valve')),
 ('pvalve', by_name(r'cusp of pulmonary valve')),
 ('cor', by_name(r'anterior interventricular branch of left coronary|anterior descending branch of left coronary|^Trunk of left coronary artery$|Septal branch of anterior interventricular artery')),
 ('cx', by_name(r'Circumflex branch of left coronary')),
 ('rca', by_name(r'right coronary artery|^Right conus artery$|right posterior interventricular artery')),
 ('veins', by_name(r'cardiac vein|^Coronary sinus$|marginal vein|^Anterior interventricular vein$|^Posterior vein of left ventricle$')),
 ('aorta', by_id('FJ3413', 'FJ3411')),
 ('pa', by_id('FJ2966', 'FJ2924', 'FJ3019')),
 ('pv', by_id('FJ2925', 'FJ2933', 'FJ2944', 'FJ2950', 'FJ2955', 'FJ3020', 'FJ3040')),
 ('svc', by_id('FJ3645')),
]
used = set(); sel = []
for gid, ps in GROUPS:
    ps = [p for p in ps if p['id'] not in used]
    used.update(p['id'] for p in ps); sel.append((gid, ps))
allp = [p for _, ps in sel for p in ps]
lo = [min(p['bounds'][0][k] for p in allp) for k in range(3)]
hi = [max(p['bounds'][1][k] for p in allp) for k in range(3)]
# centre on the ventricles and atria so the heart, not the vessels, sits in the middle
core = [p for g, ps in sel if g in ('muscle', 'ra', 'la') for p in ps]
clo = [min(p['bounds'][0][k] for p in core) for k in range(3)]
chi = [max(p['bounds'][1][k] for p in core) for k in range(3)]
centre = [(clo[k] + chi[k]) / 2 for k in range(3)]
half = max(max(abs(lo[k] - centre[k]), abs(hi[k] - centre[k])) for k in range(3))
blob = bytearray(); groups = []; tv = tt = 0
def put(values, fmt):
    while len(blob) % 4: blob.append(0)
    off = len(blob); blob.extend(array(fmt, values).tobytes()); return off
for gid, ps in sel:
    meshes = []
    for p in ps:
        b = chunks[p['chunk']]; n = p['vertexCount']
        if n > 65535: raise SystemExit('too many vertices for uint16: ' + p['id'])
        pos = struct.unpack_from('<%df' % (n * 3), b, p['positions'])
        idx = struct.unpack_from('<%dI' % p['indexCount'], b, p['indices'])
        q = [max(-32767, min(32767, round((pos[i] - centre[i % 3]) / half * 32767))) for i in range(n * 3)]
        meshes.append({'src': p['id'], 'name': p['name'], 'p': put(q, 'h'), 'v': n, 'i': put(idx, 'H'), 'n': p['indexCount']})
        tv += n; tt += p['indexCount'] // 3
    groups.append({'id': gid, 'meshes': meshes})
    print(gid, len(meshes), 'meshes')
out.mkdir(parents=True, exist_ok=True)
(out / 'heart.bin').write_bytes(blob)
(out / 'heart.json').write_text(json.dumps({'source': 'BodyParts3D 4.0, (c) The Database Center for Life Science, CC BY 4.0, geometry as simplified in the human-atlas project', 'halfExtentMetres': half, 'groups': groups}, separators=(',', ':')))
print('vertices', tv, 'triangles', tt, 'bin bytes', len(blob), 'extent lo', [round(x, 3) for x in lo], 'hi', [round(x, 3) for x in hi])
# orientation sanity: which way is front, which side is the patient's left
def c(name, k):
    p = [x for x in parts if x['name'] == name]
    return round(sum((x['bounds'][0][k] + x['bounds'][1][k]) / 2 for x in p) / len(p), 3) if p else None
names = {x['name'] for x in parts}
for nm in ['Body of sternum', 'Sternum', 'Manubrium of sternum', 'Left fourth rib', 'Right fourth rib', 'Fourth thoracic vertebra', 'Body of fourth thoracic vertebra']:
    if nm in names: print('  ', nm, 'x', c(nm, 0), 'z', c(nm, 2))
