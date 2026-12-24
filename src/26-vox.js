// ---- MagicaVoxel .vox: coloured blocks on a grid. Every model in the file is set in its place, only the faces that
// show are kept, and flat runs of one colour are joined into single rectangles. One block is a tenth of a metre.
const voxBad = m => new FuseError('bad-file', m), VOX_CUT = 'This file stops early. Try saving it again.', VOX_UNIT = .1, VOX_MAX_CELLS = 48e6, VOX_MAX_BLOCKS = 6e6;
function loadVox(d, opt) {
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength); if (d.length < 20 || text(d.subarray(0, 4)) !== 'VOX ') throw voxBad('This does not look like a MagicaVoxel file.');
  let o = 8, size = null, pal = null; const models = [], nodes = new Map(), matl = new Map();
  const int = () => { if (o + 4 > d.length) throw voxBad(VOX_CUT); const v = dv.getInt32(o, true); o += 4; return v; };
  const str = () => { const n = int(); if (n < 0 || o + n > d.length) throw voxBad(VOX_CUT); const s = text(d.subarray(o, o + n)); o += n; return s; };
  const dict = () => { const n = int(), r = {}; if (n < 0 || n > 4096) throw voxBad(VOX_CUT); for (let i = 0; i < n; i++) { const k = str(); r[k] = str(); } return r; };
  while (o + 12 <= d.length) {
    const id = text(d.subarray(o, o + 4)), n = dv.getInt32(o + 4, true), start = o + 12, end = start + n; if (id === 'MAIN') { o = start + Math.max(0, n); continue; }
    if (n < 0 || end > d.length) throw voxBad(VOX_CUT); o = start;
    if (id === 'SIZE') size = [int(), int(), int()];
    else if (id === 'XYZI') { const k = int(); if (!size || k < 0 || o + k * 4 > end) throw voxBad(VOX_CUT); models.push({ size, n: k, at: o }); size = null; }
    else if (id === 'RGBA') { if (n < 1024) throw voxBad(VOX_CUT); pal = d.subarray(start, start + 1024); }
    else if (id === 'nTRN') { const node = int(), hid = dict()._hidden === '1'; const child = int(); int(); int(); const frames = int(); let f = {}; for (let i = 0; i < frames; i++) { const q = dict(); if (!i) f = q; } nodes.set(node, { kind: 't', hid, child, t: (f._t || '0 0 0').trim().split(/\s+/).map(Number), r: f._r == null ? 4 : +f._r }); }
    else if (id === 'nGRP') { const node = int(); dict(); const k = int(), kids = []; if (k < 0 || k > 1e6) throw voxBad(VOX_CUT); for (let i = 0; i < k; i++) kids.push(int()); nodes.set(node, { kind: 'g', kids }); }
    else if (id === 'nSHP') { const node = int(); dict(); const k = int(), ids = []; if (k < 0 || k > 1e6) throw voxBad(VOX_CUT); for (let i = 0; i < k; i++) { ids.push(int()); dict(); } nodes.set(node, { kind: 's', ids }); }
    else if (id === 'MATL') { const i = int(); matl.set(i, dict()); }
    o = end;
  }
  if (!models.length) throw voxBad('We could not find any blocks in this file.');
  // where each model sits: a turn (whole quarter turns only) and a move, from the file's tree, or all at the middle in an old file
  const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1], turn = b => { const a = b & 3, c = (b >> 2) & 3, e = 3 - a - c, m = [0, 0, 0, 0, 0, 0, 0, 0, 0]; if (a === c || e < 0 || e > 2) return I3; m[a] = b & 16 ? -1 : 1; m[3 + c] = b & 32 ? -1 : 1; m[6 + e] = b & 64 ? -1 : 1; return m; };
  const mul3 = (A, B) => { const r = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r.push(A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]); return r; }, app = (A, v) => [A[0] * v[0] + A[1] * v[1] + A[2] * v[2], A[3] * v[0] + A[4] * v[1] + A[5] * v[2], A[6] * v[0] + A[7] * v[1] + A[8] * v[2]];
  const placed = []; if (nodes.has(0)) { const seen = new Set(), walk = (id, R, T, depth) => { const q = nodes.get(id); if (!q || depth > 64 || seen.has(id)) return; seen.add(id);
      if (q.kind === 't') { if (q.hid) { seen.delete(id); return; } const t = app(R, q.t.length === 3 && q.t.every(Number.isFinite) ? q.t : [0, 0, 0]); walk(q.child, mul3(R, turn(q.r)), [T[0] + t[0], T[1] + t[1], T[2] + t[2]], depth + 1); }
      else if (q.kind === 'g') for (const k of q.kids) walk(k, R, T, depth + 1); else for (const m of q.ids) if (models[m]) placed.push({ m: models[m], R, T }); seen.delete(id); }; walk(0, I3, [0, 0, 0], 0); }
  if (!placed.length) for (const m of models) placed.push({ m, R: I3, T: [0, 0, 0] });
  // every block into one grid
  let total = 0; const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], cell = (p, x, y, z) => { const s = p.m.size, v = app(p.R, [x + .5 - (s[0] >> 1), y + .5 - (s[1] >> 1), z + .5 - (s[2] >> 1)]); return [Math.floor(v[0] + p.T[0]), Math.floor(v[1] + p.T[1]), Math.floor(v[2] + p.T[2])]; };
  for (const p of placed) { total += p.m.n; if (!p.m.n) continue; const s = p.m.size; for (const x of [0, s[0] - 1]) for (const y of [0, s[1] - 1]) for (const z of [0, s[2] - 1]) { const c = cell(p, x, y, z); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], c[k]); hi[k] = Math.max(hi[k], c[k]); } } }
  if (!total) throw voxBad('We could not find any blocks in this file.'); if (total > VOX_MAX_BLOCKS) throw voxBad('This model has too many blocks to open here.');
  const W = hi[0] - lo[0] + 1, H = hi[1] - lo[1] + 1, D = hi[2] - lo[2] + 1; if (!(W > 0 && H > 0 && D > 0) || W * H * D > VOX_MAX_CELLS) throw voxBad('This model is too big to open here.');
  const G = new Uint8Array(W * H * D), dim = [W, H, D]; let blocks = 0, outside = 0;
  for (const p of placed) for (let i = 0; i < p.m.n; i++) { const a = p.m.at + i * 4, ci = d[a + 3], s = p.m.size; if (!ci || d[a] >= s[0] || d[a + 1] >= s[1] || d[a + 2] >= s[2]) { outside++; continue; } const c = cell(p, d[a], d[a + 1], d[a + 2]), k = c[0] - lo[0] + W * (c[1] - lo[1] + H * (c[2] - lo[2])); if (!G[k]) blocks++; G[k] = ci; }
  if (!blocks) throw voxBad('We could not find any blocks in this file.');
  // colours and what they are made of
  const colourOf = i => pal ? [pal[(i - 1) * 4], pal[(i - 1) * 4 + 1], pal[(i - 1) * 4 + 2]] : (h => [0, 8, 4].map(n => { const k = (n + h * 12) % 12; return Math.round(255 * (.55 - .35 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }))((i * 47 % 255) / 255);
  const glass = new Uint8Array(256), mats = new Map(), groups = new Map();
  const material = i => { let k = mats.get(i); if (k != null) return k; const c = colourOf(i).map(v => lin(v / 255)), q = matl.get(i) || {}, num = (key, def) => Number.isFinite(+q[key]) && q[key] !== undefined && q[key] !== '' ? +q[key] : def, m = { ...MATERIAL(), name: 'Colour ' + i, colour: [...c, 1], roughness: clamp(num('_rough', .8), .02, 1) };
    if (q._type === '_metal') m.metallic = clamp(num('_metal', num('_weight', 1)), 0, 1); else if (q._type === '_emit') m.emission = c.map(v => Math.min(60, v * Math.max(.5, num('_emit', num('_weight', 1)) * Math.pow(10, clamp(num('_flux', 0), 0, 4)) * 2)));
    else if (q._type === '_glass' || q._type === '_blend' || q._type === '_media') { const see = clamp(num('_trans', num('_alpha', num('_weight', .5))), 0, .95); if (see > 0) { m.colour[3] = 1 - see; m.alphaMode = 'BLEND'; m.roughness = clamp(num('_rough', .1), .02, 1); } }
    k = mats.size; mats.set(i, k); groups.set(i, { m, pos: [], nrm: [], idx: [] }); return k; };
  for (const [i, q] of matl) if (i > 0 && i < 256 && (q._type === '_glass' || q._type === '_blend' || q._type === '_media') && +(q._trans ?? q._alpha ?? q._weight ?? .5) > 0) glass[i] = 1;
  // the faces that show, slice by slice, with flat runs of one colour joined
  const at = (x, y, z) => x < 0 || y < 0 || z < 0 || x >= W || y >= H || z >= D ? 0 : G[x + W * (y + H * z)], out3 = v => [(v[0] + lo[0]) * VOX_UNIT, (v[2] + lo[2]) * VOX_UNIT, -(v[1] + lo[1]) * VOX_UNIT]; let quads = 0;
  for (let a = 0; a < 3; a++) { const u = (a + 1) % 3, v = (a + 2) % 3, U = dim[u], V = dim[v], mask = new Uint8Array(U * V), p = [0, 0, 0];
    for (const dir of [-1, 1]) for (let s = 0; s < dim[a]; s++) { let any = false; p[a] = s;
      for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { p[u] = i; p[v] = j; const c = at(p[0], p[1], p[2]); let show = 0; if (c) { p[a] = s + dir; const nb = at(p[0], p[1], p[2]); p[a] = s; if (!nb || (glass[nb] && nb !== c)) show = c; } mask[i + U * j] = show; if (show) any = true; }
      if (!any) continue;
      for (let j = 0; j < V; j++) for (let i = 0; i < U;) { const c = mask[i + U * j]; if (!c) { i++; continue; } let w = 1; while (i + w < U && mask[i + w + U * j] === c) w++; let h = 1; grow: for (; j + h < V; h++) for (let k = 0; k < w; k++) if (mask[i + k + U * (j + h)] !== c) break grow;
        for (let y = 0; y < h; y++) mask.fill(0, i + U * (j + y), i + w + U * (j + y)); material(c); const g = groups.get(c), base = g.pos.length / 3, q = [0, 0, 0], n = [0, 0, 0]; n[a] = dir; const N = out3([n[0] - lo[0], n[1] - lo[1], n[2] - lo[2]]).map(x => Math.round(x / VOX_UNIT));
        for (const [du, dw] of dir > 0 ? [[0, 0], [w, 0], [w, h], [0, h]] : [[0, 0], [0, h], [w, h], [w, 0]]) { q[a] = s + (dir > 0 ? 1 : 0); q[u] = i + du; q[v] = j + dw; g.pos.push(...out3(q)); g.nrm.push(...N); }
        g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3); quads++; i += w; } } }
  const list = [...groups.values()], res = simple(opt.name || 'model', 'vox', list.map(g => ({ name: g.m.name, pos: new Float32Array(g.pos), nrm: new Float32Array(g.nrm), idx: new Uint32Array(g.idx), material: 0 })), list.map(g => g.m)); res.meshes.forEach((m, i) => { m.prims[0].material = i; });
  res.vox = { blocks, models: placed.length, size: [W, D, H], colours: list.length, faces: quads };
  if (!pal) res.warnings.push('This file has no colours of its own, so a standard set was used.'); if (outside) res.warnings.push(`${outside} blocks were outside their model and were left out.`);
  return res;
}
