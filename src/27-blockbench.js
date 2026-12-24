// ---- Blockbench .bbmodel: boxes and loose meshes with small pixel pictures on them. The file is plain JSON with its
// pictures inside. Sixteen units are one metre. Only shapes, pictures and where things sit are read; animations are not.
const bbBad = m => new FuseError('bad-file', m), BB_UNIT = 1 / 16, BB_MAX = 200000;
const BB_COLOURS = [[.55, .6, .9], [.9, .7, .35], [.5, .8, .55], [.9, .5, .5], [.6, .8, .9], [.8, .55, .85], [.85, .85, .5], [.7, .7, .74]];
const BB_FACES = { // the four corners of each side, seen from outside: top left, top right, bottom right, bottom left (0 is "from", 1 is "to")
  north: [[1, 1, 0], [0, 1, 0], [0, 0, 0], [1, 0, 0]], south: [[0, 1, 1], [1, 1, 1], [1, 0, 1], [0, 0, 1]], east: [[1, 1, 1], [1, 1, 0], [1, 0, 0], [1, 0, 1]],
  west: [[0, 1, 0], [0, 1, 1], [0, 0, 1], [0, 0, 0]], up: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]], down: [[0, 0, 1], [1, 0, 1], [1, 0, 0], [0, 0, 0]] };
async function loadBlockbench(d, opt) {
  let j; try { j = JSON.parse(text(d)); } catch { throw bbBad('This Blockbench file could not be read. Try saving it again.'); }
  if (!j || typeof j !== 'object' || !Array.isArray(j.elements)) throw bbBad('This does not look like a Blockbench model file.'); if (j.elements.length > BB_MAX) throw bbBad('This model has too many pieces to open here.');
  const num = (v, def = 0) => Number.isFinite(+v) ? +v : def, vec = (v, def = [0, 0, 0]) => Array.isArray(v) && v.length >= 3 ? [num(v[0]), num(v[1]), num(v[2])] : [...def], warnings = [], files = opt.files || {};
  // turns: Blockbench turns about Z, then Y, then X, round a pivot
  const rot = r => { const [x, y, z] = r.map(a => a * Math.PI / 180), cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z); return [cy * cz, -cy * sz, sy, cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy, sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy]; };
  const turn = (R, o, p) => { const x = p[0] - o[0], y = p[1] - o[1], z = p[2] - o[2]; return [R[0] * x + R[1] * y + R[2] * z + o[0], R[3] * x + R[4] * y + R[5] * z + o[1], R[6] * x + R[7] * y + R[8] * z + o[2]]; };
  const chain = new Map(); let groups = 0; const walk = (list, above, depth) => { if (!Array.isArray(list) || depth > 64) return; for (const c of list) { if (typeof c === 'string') chain.set(c, above); else if (c && typeof c === 'object') { groups++; if (c.visibility === false) { hide(c.children, 0); continue; } const r = vec(c.rotation); walk(c.children, r.some(Boolean) ? [...above, { R: rot(r), o: vec(c.origin) }] : above, depth + 1); } } };
  const hidden = new Set(), hide = (list, depth) => { if (Array.isArray(list) && depth < 64) for (const c of list) typeof c === 'string' ? hidden.add(c) : c && hide(c.children, depth + 1); }; walk(j.outliner, [], 0);
  // pictures: only ones inside the file, or ones chosen along with it. Nothing is fetched.
  const res = j.resolution || {}, pictures = [], mats = [], sets = [], texMat = new Map(), list = Array.isArray(j.textures) ? j.textures.slice(0, 256) : [];
  for (let i = 0; i < list.length; i++) { const t = list[i] || {}; let blob = null; const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(typeof t.source === 'string' ? t.source : '');
    if (m) { try { blob = new Blob([b64(m[2])], { type: 'image/' + m[1] }); } catch { } } else if (t.name) { const f = findFile(files, String(t.name)); if (f) blob = f instanceof Blob ? f : new Blob([f]); }
    if (!blob) { warnings.push(`Picture ${t.name || i + 1} is not inside the file, so its faces are shown plain.`); continue; }
    try { pictures.push({ bitmap: await openPicture(blob) }); } catch { warnings.push(`Picture ${t.name || i + 1} could not be opened.`); continue; }
    const mat = { ...MATERIAL(), name: String(t.name || 'Picture ' + (i + 1)).replace(/\.png$/i, ''), roughness: .9, alphaMode: 'MASK', alphaCutoff: .5, doubleSided: true }; mat.tex.colour = { ...PLAIN(pictures.length - 1), nearest: true };
    texMat.set(i, mats.length); mats.push(mat); sets.push({ pos: [], nrm: [], uv: [], idx: [], w: num(t.uv_width) || num(res.width) || 16, h: num(t.uv_height) || num(res.height) || 16 }); }
  const plain = new Map(), plainSet = c => { c = ((c | 0) % 8 + 8) % 8; if (!plain.has(c)) { plain.set(c, mats.length); mats.push({ ...MATERIAL(), name: 'Colour ' + (c + 1), colour: [...BB_COLOURS[c].map(lin), 1], roughness: .9, doubleSided: true }); sets.push({ pos: [], nrm: [], uv: [], idx: [], w: 16, h: 16 }); } return sets[plain.get(c)]; };
  const face = (set, pts, uvs) => { const a = pts[0], b = pts[1], c = pts[pts.length - 1], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n); if (!(l > 1e-12)) return false; n = n.map(x => x / l);
    const base = set.pos.length / 3; pts.forEach((p, i) => { set.pos.push(p[0] * BB_UNIT, p[1] * BB_UNIT, p[2] * BB_UNIT); set.nrm.push(...n); set.uv.push(uvs[i][0] / set.w, uvs[i][1] / set.h); }); for (let i = 1; i < pts.length - 1; i++) set.idx.push(base, base + i, base + i + 1); return true; };
  const tally = { cubes: 0, meshes: 0, faces: 0, textures: pictures.length, groups, skipped: 0 };
  for (const e of j.elements) { if (!e || typeof e !== 'object') continue; const kind = e.type || 'cube'; if (kind !== 'cube' && kind !== 'mesh') { tally.skipped++; continue; } if (e.visibility === false || hidden.has(e.uuid)) continue;
    const o = vec(e.origin), r = vec(e.rotation), own = r.some(Boolean) ? [{ R: rot(r), o }] : [], steps = [...own, ...[...(chain.get(e.uuid) || [])].reverse()], place = p => { for (const s of steps) p = turn(s.R, s.o, p); return p; };
    const setFor = f => { const t = f && f.texture; return typeof t === 'number' && texMat.has(t) ? sets[texMat.get(t)] : t === null && pictures.length ? null : plainSet(e.color); }; let any = false;
    if (kind === 'cube') { const g = num(e.inflate), a = vec(e.from).map(x => x - g), b = vec(e.to).map(x => x + g), box = [a, b];
      for (const side in BB_FACES) { const f = e.faces && e.faces[side]; if (!f) continue; const set = setFor(f); if (!set) continue; const q = Array.isArray(f.uv) && f.uv.length >= 4 ? f.uv.map(x => num(x)) : [0, 0, set.w, set.h]; let uvs = [[q[0], q[1]], [q[2], q[1]], [q[2], q[3]], [q[0], q[3]]]; const k = ((Math.round(num(f.rotation) / 90) % 4) + 4) % 4; if (k) uvs = uvs.map((_, i) => uvs[(i + 4 - k) % 4]);
        const c = BB_FACES[side].map(s => place([box[s[0]][0], box[s[1]][1], box[s[2]][2]])); if (face(set, [c[0], c[3], c[2], c[1]], [uvs[0], uvs[3], uvs[2], uvs[1]])) { tally.faces++; any = true; } }
      if (any) tally.cubes++; }
    else { const V = e.vertices && typeof e.vertices === 'object' ? e.vertices : {}, at = id => { const p = vec(V[id]); return place([p[0] + o[0], p[1] + o[1], p[2] + o[2]]); };
      for (const id in e.faces || {}) { const f = e.faces[id]; if (!f || !Array.isArray(f.vertices) || f.vertices.length < 3 || f.vertices.length > 4 || f.vertices.some(v => !V[v])) continue; const set = setFor(f); if (!set) continue; let ids = f.vertices.slice();
        if (ids.length === 4) { const P = ids.map(at), u = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], w = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], side = (A, B, C) => { const x = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], y = [C[0] - A[0], C[1] - A[1], C[2] - A[2]]; return (x[1] * y[2] - x[2] * y[1]) * n[0] + (x[2] * y[0] - x[0] * y[2]) * n[1] + (x[0] * y[1] - x[1] * y[0]) * n[2]; };
          if (side(P[1], P[2], P[3]) < 0) ids = [ids[0], ids[1], ids[3], ids[2]]; else if (side(P[0], P[2], P[3]) < 0) ids = [ids[0], ids[2], ids[1], ids[3]]; } // put the four corners in order round the edge
        if (face(set, ids.map(at), ids.map(v => { const q = f.uv && f.uv[v]; return Array.isArray(q) ? [num(q[0]), num(q[1])] : [0, 0]; }))) { tally.faces++; any = true; } }
      if (any) tally.meshes++; } }
  const keep = sets.map((s, i) => ({ s, i })).filter(q => q.s.idx.length); if (!keep.length) throw bbBad('We could not find any shapes in this file.');
  const out = simple(opt.name || 'model', 'blockbench', keep.map(q => ({ name: mats[q.i].name, pos: new Float32Array(q.s.pos), nrm: new Float32Array(q.s.nrm), uv: new Float32Array(q.s.uv), idx: new Uint32Array(q.s.idx), material: q.i })), mats); out.pictures = pictures; out.warnings.push(...warnings);
  if (Array.isArray(j.animations) && j.animations.length) out.warnings.push(j.animations.length === 1 ? '1 animation was left out. The model is shown standing still.' : `${j.animations.length} animations were left out. The model is shown standing still.`);
  if (tally.skipped) out.warnings.push(tally.skipped === 1 ? '1 helper piece (such as a marker) was left out.' : `${tally.skipped} helper pieces (such as markers) were left out.`); out.blockbench = tally; return out;
}
