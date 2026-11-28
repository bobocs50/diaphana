"""Cut the slim body pack for the stage out of the human-atlas BodyParts3D chunks (docs/FRONTEND.md 6.2):
a point cloud sampled over the skin, weighted by area, plus the left knee bones as meshes and the
outline of the left leg around the knee, so the rings know how wide the limb is at each height.
Writes body.json (offsets, credit) and body.bin (Int16 positions in a unit cube, Uint16 indices).
Usage: python3 -I extract_body_pack.py MODELS_DIR OUT_DIR
MODELS_DIR holds atlas.json and body-*.bin.gz from github.com/ashemag/human-atlas public/models.
Cost: free - reads local files, makes no network call."""
import sys, json, gzip, struct, random, bisect
from array import array
from pathlib import Path

POINTS = 48000            # FRONTEND.md 6.2 asks for 30-60k
SEED = 20261128           # fixed, so a rebuild gives the same pack
# The bones both the atlas and the F13 drawing name (FRONTEND.md 6.4); ids are the F13 data-part names.
KNEE_BONES = [('femur', 'Left femur'), ('tibia', 'Left tibia'), ('fibula', 'Left fibula'), ('patella', 'Left patella')]
SECTION_STEP = 0.01       # metres between leg outlines
SECTION_REACH = 0.16      # metres above and below the knee

src = Path(sys.argv[1]); out = Path(sys.argv[2])
atlas = json.loads((src / 'atlas.json').read_text())
_chunks = {}
def chunk(k):
    if k not in _chunks:
        name = atlas['chunks'][k]['url'].split('/')[-1]
        raw, gz = src / name, src / (name + '.gz')
        _chunks[k] = raw.read_bytes() if raw.exists() else gzip.decompress(gz.read_bytes())
    return _chunks[k]
def one(name):
    found = [p for p in atlas['parts'] if p['name'] == name]
    if len(found) != 1: raise SystemExit('expected exactly one part named %r, found %d' % (name, len(found)))
    return found[0]
def read(p):
    b = chunk(p['chunk'])
    return (struct.unpack_from('<%df' % (p['vertexCount'] * 3), b, p['positions']),
            struct.unpack_from('<%dI' % p['indexCount'], b, p['indices']))

skin = one('Skin')
pos, idx = read(skin)
lo, hi = skin['bounds']
centre = [(lo[k] + hi[k]) / 2 for k in range(3)]
half = max((hi[k] - lo[k]) / 2 for k in range(3))
def quant(values):
    return [max(-32767, min(32767, round((values[i] - centre[i % 3]) / half * 32767))) for i in range(len(values))]

# 1. body points: pick triangles by area, then a uniform point inside each
def tri(t): return [pos[idx[t * 3 + c] * 3: idx[t * 3 + c] * 3 + 3] for c in range(3)]
cum = []; total = 0.0
for t in range(len(idx) // 3):
    a, b, c = tri(t)
    u = [b[k] - a[k] for k in range(3)]; v = [c[k] - a[k] for k in range(3)]
    n = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
    total += 0.5 * (n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) ** 0.5
    cum.append(total)
rng = random.Random(SEED)
cloud = []
for _ in range(POINTS):
    a, b, c = tri(bisect.bisect_left(cum, rng.random() * total))
    r1, r2 = rng.random(), rng.random()
    if r1 + r2 > 1: r1, r2 = 1 - r1, 1 - r2
    cloud.extend(a[k] + r1 * (b[k] - a[k]) + r2 * (c[k] - a[k]) for k in range(3))

# 2. the knee: where the femur meets the tibia, in front of it the patella
bones = [(bid, one(name)) for bid, name in KNEE_BONES]
by = dict(bones)
knee_y = (by['femur']['bounds'][0][1] + by['tibia']['bounds'][1][1]) / 2
pat = by['patella']['bounds']
left = centre[0] < (pat[0][0] + pat[1][0]) / 2   # the pack is for the patient's left leg: +x in this atlas

# 3. leg outlines: cut the skin with a level plane and box the cut on the knee's side of the body
def section(y):
    xs = []; zs = []
    for t in range(len(idx) // 3):
        p = tri(t)
        if min(q[1] for q in p) > y or max(q[1] for q in p) < y: continue
        for i in range(3):
            a, b = p[i], p[(i + 1) % 3]
            if (a[1] - y) * (b[1] - y) > 0 or a[1] == b[1]: continue
            f = (y - a[1]) / (b[1] - a[1])
            x = a[0] + f * (b[0] - a[0])
            if (x > centre[0]) != left: continue
            xs.append(x); zs.append(a[2] + f * (b[2] - a[2]))
    if not xs: raise SystemExit('no skin at height %.3f' % y)
    return {'y': round(y, 4), 'cx': round((min(xs) + max(xs)) / 2, 4), 'cz': round((min(zs) + max(zs)) / 2, 4),
            'rx': round((max(xs) - min(xs)) / 2, 4), 'rz': round((max(zs) - min(zs)) / 2, 4)}
steps = round(SECTION_REACH / SECTION_STEP)
sections = [section(knee_y + k * SECTION_STEP) for k in range(-steps, steps + 1)]
mid = sections[steps]

blob = bytearray()
def put(values, fmt):
    while len(blob) % 4: blob.append(0)
    off = len(blob); blob.extend(array(fmt, values).tobytes()); return off
points = {'p': put(quant(cloud), 'h'), 'count': POINTS}
meshes = []
for bid, p in bones:
    mp, mi = read(p)
    if p['vertexCount'] > 65535: raise SystemExit('too many vertices for uint16: ' + p['id'])
    meshes.append({'id': bid, 'src': p['id'], 'name': p['name'], 'p': put(quant(mp), 'h'), 'v': p['vertexCount'],
                   'i': put(mi, 'H'), 'n': p['indexCount']})
out.mkdir(parents=True, exist_ok=True)
(out / 'body.bin').write_bytes(blob)
(out / 'body.json').write_text(json.dumps({
    'source': 'BodyParts3D 4.0, (c) The Database Center for Life Science, CC BY 4.0, geometry as simplified in the human-atlas project (MIT)',
    'axes': 'metres, y up, +x is the patient\'s left, +z is the front',
    'centre': [round(c, 6) for c in centre], 'half': round(half, 6),
    'points': points,
    'knee': {'side': 'left', 'centre': [mid['cx'], round(knee_y, 4), mid['cz']], 'sections': sections},
    'meshes': meshes,
}, separators=(',', ':')))
print('points', POINTS, 'skin triangles', len(idx) // 3, 'area m2', round(total, 3))
print('knee centre', [mid['cx'], round(knee_y, 4), mid['cz']], 'sections', len(sections), 'first', sections[0], 'last', sections[-1])
print('bones', [(m['id'], m['v'], m['n'] // 3) for m in meshes], 'bin bytes', len(blob))
