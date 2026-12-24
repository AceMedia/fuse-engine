// ---- fog, and volumes inside closed meshes or boxes of dots. Row 0 of the table is the world's fog; each material with a volume has a row of its own.
const three = (v, d = 0) => Array.isArray(v) && v.length === 3 ? v.map(x => Number.isFinite(+x) ? Math.max(0, +x) : d) : [d, d, d];
const volumeOf = v => v && typeof v === 'object' ? { scatter: three(v.scatter), absorb: three(v.absorb), emission: three(v.emission), anisotropy: clamp(+v.anisotropy || 0, -.99, .99) } : null;
const thick = v => !!v && [...v.scatter, ...v.absorb, ...v.emission].some(x => x > 0);
// a material that is only a volume: rays pass straight through its surface
const volumeMaterial = (v, name) => ({ ...MATERIAL(), name: name || 'Volume', colour: [1, 1, 1, 0], alphaMode: 'BLEND', volume: v });
// a box of dots: how thick the volume is at each place, and if wanted how brightly it glows
function gridOf(g, data, glow) {
  const n = (g.size || []).map(Math.round), all = n[0] * n[1] * n[2], ok = d => d && d.length === all; if (n.length !== 3 || !n.every(v => v >= 1 && v <= 2048) || !ok(data) || glow && !ok(glow)) throw bad('A volume in this file has the wrong number of dots.');
  const top = d => { let m = 0; if (d) for (let i = 0; i < all; i++) if (d[i] > m) m = d[i]; return m; }, whole = d => d instanceof Uint8Array || d instanceof Uint8ClampedArray, small = whole(data) && (!glow || whole(glow)); return { size: n, data, glow: glow || null, small, tops: [top(data) / (whole(data) ? 255 : 1), top(glow) / (whole(glow) ? 255 : 1)], matrix: Array.isArray(g.matrix) && g.matrix.length === 16 ? g.matrix.map(Number) : M.id() };
}
// the box round the dots, wound so it faces outwards
function gridBox(m) { const pos = new Float32Array(24); for (let i = 0; i < 8; i++) pos.set(M.point(m, [i & 1, i >> 1 & 1, i >> 2]), i * 3); return { pos, nrm: null, tan: null, uv: null, uv1: null, col: null, joints: null, weights: null, targets: [], idx: Uint32Array.from([0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]) }; }
// how much a closed mesh holds; below zero means it faces inwards
function holds(pos, idx) { let v = 0; for (let i = 0; i < idx.length; i += 3) { const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3; v += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) + pos[a + 1] * (pos[b + 2] * pos[c] - pos[b] * pos[c + 2]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]); } return v; }
const outward = p => { if (holds(p.pos, p.idx) < 0) for (let i = 0; i < p.idx.length; i += 3) { const t = p.idx[i + 1]; p.idx[i + 1] = p.idx[i + 2]; p.idx[i + 2] = t; } };
// which volumes a place is inside, one bit each: count the walls met going one way
function insideOf(flat, P) {
  const D = V.norm([.5377, .7351, .4129]), { f, idx } = flat; let bits = 0; for (const it of flat.items) { const j = flat.materials[it.material].slot; if (!j) continue; let n = 0; for (let i = it.i; i < it.i + it.count; i += 3) { const [a, b, c] = [0, 1, 2].map(k => { const o = idx[i + k] * STRIDE; return [f[o], f[o + 1], f[o + 2]]; }), e = V.sub(b, a), g = V.sub(c, a), h = V.cross(D, g), t = V.dot(e, h); if (!t) continue; const q = V.sub(P, a), u = V.dot(q, h) / t; if (u < 0 || u > 1) continue; const w = V.cross(q, e), v = V.dot(D, w) / t; if (v < 0 || u + v > 1 || V.dot(g, w) / t <= 0) continue; n += t > 0 ? -1 : 1; } if (n > 0) bits |= 1 << j; } return bits >>> 0;
}
// eight texels a row: light turned aside and which way it leans, light lost and the most there can be, glow and kind, three rows from the world to the box, where its dots are, their scale
function volumeTable(flat, fog, size) {
  const rows = [fog || volumeOf({}), ...flat.volumes.map(m => m.volume)], T = new Float32Array(rows.length * 32), R = flat.bounds.radius; rows.forEach((v, j) => {
    const g = j && flat.volumes[j - 1].grid, top = g ? g.tops[0] : 1, lit = g && g.glow ? g.tops[1] : top, glows = v.emission.some(x => x > 0) && lit > 0, most = Math.max(...v.scatter.map((x, k) => x + v.absorb[k])) * top, m = !g ? M.id() : M.inv(M.mul(flat.world[flat.volumes[j - 1].node] || M.id(), g.matrix));
    T.set([...v.scatter, v.anisotropy, ...v.absorb, glows ? Math.max(most, 3 / R) : most, ...v.emission, g ? g.glow ? 2 : 1 : 0, m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14], ...(g ? [...g.size, g.at] : [1, 1, 1, 0]), ...(g ? g.scale : [1, 1]), 0, 0], j * 32); }); void size; return { T, n: rows.length };
}
// every box of dots goes in one block, one behind another
function packGrids(list, max) {
  const size = [1, 1, 0]; for (const g of list) { g.at = size[2]; size[0] = Math.max(size[0], g.size[0]); size[1] = Math.max(size[1], g.size[1]); size[2] += g.size[2]; } if (size.some(v => v > max)) throw new FuseError('too-big', 'The smoke in this scene has too many dots for this graphics card.');
  const small = list.every(g => g.small), out = small ? new Uint8Array(size[0] * size[1] * size[2] * 2) : new Float32Array(size[0] * size[1] * size[2] * 2); for (const g of list) { g.scale = small ? [1, 1] : g.tops.map(t => t || 1); const k = [g.data, g.glow].map((d, i) => small ? 1 : (d instanceof Float32Array || d instanceof Float64Array ? 1 : 1 / 255) / g.scale[i]); let n = 0; for (let z = 0; z < g.size[2]; z++) for (let y = 0; y < g.size[1]; y++) { let o = (((g.at + z) * size[1] + y) * size[0]) * 2; for (let x = 0; x < g.size[0]; x++, n++, o += 2) { out[o] = Math.max(0, g.data[n] || 0) * k[0]; if (g.glow) out[o + 1] = Math.max(0, g.glow[n] || 0) * k[1]; } } }
  return { size, small, data: out };
}
// the share of light a cloth surface sends back, all directions together, by how steeply it is seen
function clothBack(nv, r) { const i = 1 / Math.max(1e-3, r * r), so = Math.sqrt(1 - nv * nv), N = 40; let s = 0; for (let a = 0; a < N; a++) { const e = (a + .5) / N, nl = e * e, sl = Math.sqrt(1 - nl * nl); for (let b = 0; b < N; b++) { const p = (b + .5) / N * Math.PI, x = so + sl * Math.cos(p), y = sl * Math.sin(p), z = nv + nl; s += (2 + i) * Math.pow(Math.max(0, 1 - z * z / (x * x + y * y + z * z)), i / 2) / (4 * (nl + nv - nl * nv)) * nl * 2 * e; } } return s / N / N; }
