// ---- the search tree the path tracer walks: boxes inside boxes, split where it saves most work (binned surface-area rule).
// Self-contained on purpose: its own source text is what runs in the worker. A node is 16 numbers holding both children's boxes.
// Child reference: 0 or more = another node; below 0 = a leaf that starts at triangle -(ref + 1), with its count alongside.
function buildTree(pos, stride, idx, STACK, Bounds = Float32Array) {
  const n = idx.length / 3, B = 16, LEAF = 4, box = new Bounds(n * 6), mid = new Float32Array(n * 3), order = new Uint32Array(n);
  for (let i = 0; i < n; i++) { order[i] = i; const a = idx[i * 3] * stride, b = idx[i * 3 + 1] * stride, c = idx[i * 3 + 2] * stride; for (let k = 0; k < 3; k++) { const x = pos[a + k], y = pos[b + k], z = pos[c + k], lo = x < y ? x < z ? x : z : y < z ? y : z, hi = x > y ? x > z ? x : z : y > z ? y : z; box[i * 6 + k] = lo; box[i * 6 + 3 + k] = hi; mid[i * 3 + k] = (lo + hi) / 2; } }
  const nodes = new Bounds(Math.max(1, n) * 16), cnt = new Uint32Array(B), bb = new Float64Array(B * 6), right = new Float64Array(B), area = (a, b, c) => a < 0 ? 0 : a * b + b * c + c * a;
  const bounds = (s, e) => { const r = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30]; for (let i = s; i < e; i++) { const o = order[i] * 6; for (let k = 0; k < 3; k++) { if (box[o + k] < r[k]) r[k] = box[o + k]; if (box[o + 3 + k] > r[3 + k]) r[3 + k] = box[o + 3 + k]; } } return r; };
  let used = 1, deep = 0; const todo = []; // node, side, start, end, depth
  function split(s, e, depth) { // returns the middle, or -1 for a leaf
    const m = e - s; if (m <= 2) return -1; const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; for (let i = s; i < e; i++) { const o = order[i] * 3; for (let k = 0; k < 3; k++) { const v = mid[o + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } }
    let best = Infinity, ax = -1, cut = 0; if (STACK - depth > Math.ceil(Math.log2(m)) + 1) for (let k = 0; k < 3; k++) {
      const w = hi[k] - lo[k]; if (!(w > 0) || m < 24 && w < Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2])) continue; cnt.fill(0); for (let b = 0; b < B; b++) { bb[b * 6] = bb[b * 6 + 1] = bb[b * 6 + 2] = 1e30; bb[b * 6 + 3] = bb[b * 6 + 4] = bb[b * 6 + 5] = -1e30; } const q = B / w * .99999;
      for (let i = s; i < e; i++) { const t = order[i], b = (mid[t * 3 + k] - lo[k]) * q | 0, o = b * 6, p = t * 6; cnt[b]++; for (let j = 0; j < 3; j++) { if (box[p + j] < bb[o + j]) bb[o + j] = box[p + j]; if (box[p + 3 + j] > bb[o + 3 + j]) bb[o + 3 + j] = box[p + 3 + j]; } }
      let a = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30], c = 0; const grow = b => { for (let j = 0; j < 3; j++) { a[j] = Math.min(a[j], bb[b * 6 + j]); a[3 + j] = Math.max(a[3 + j], bb[b * 6 + 3 + j]); } c += cnt[b]; }, cost = () => c * area(a[3] - a[0], a[4] - a[1], a[5] - a[2]);
      for (let b = B - 1; b > 0; b--) { grow(b); right[b] = c ? cost() : Infinity; } a = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30]; c = 0; for (let b = 0; b < B - 1; b++) { grow(b); if (!c || c === m) continue; const v = cost() + right[b + 1]; if (v < best) { best = v; ax = k; cut = lo[k] + (b + 1) / q; } }
    }
    if (ax >= 0 && m <= LEAF) { const b = bounds(s, e), whole = area(b[3] - b[0], b[4] - b[1], b[5] - b[2]); if (best + whole * 1.2 >= m * whole) return -1; }
    if (ax >= 0) { let i = s, j = e - 1; while (i <= j) if (mid[order[i] * 3 + ax] < cut) i++; else { const t = order[i]; order[i] = order[j]; order[j--] = t; } if (i > s && i < e) return i; }
    if (m <= LEAF) return -1; const w = [0, 1, 2].map(k => hi[k] - lo[k]), k = w.indexOf(Math.max(...w)), part = order.slice(s, e).sort((a, b) => mid[a * 3 + k] - mid[b * 3 + k]); order.set(part, s); return s + e >> 1;
  }
  const child = (node, side, s, e, depth) => { const b = bounds(s, e), o = node * 16 + side * 8; for (let k = 0; k < 3; k++) { nodes[o + k] = b[k]; nodes[o + 4 + k] = b[3 + k]; } if (depth > deep) deep = depth; const m = e > s ? split(s, e, depth) : -1; if (m < 0) { nodes[o + 3] = -(s + 1); nodes[o + 7] = e - s; } else { nodes[o + 3] = used; todo.push(used++, s, m, e, depth + 1); } };
  const m = split(0, n, 0); if (m < 0) { child(0, 0, 0, n, STACK); for (let k = 8; k < 16; k++) nodes[k] = k < 12 ? 1e30 : -1e30; nodes[11] = -1; nodes[15] = 0; } else { todo.push(0, 0, m, n, 1); while (todo.length) { const d = todo.pop(), e = todo.pop(), c = todo.pop(), s = todo.pop(), o = todo.pop(); child(o, 0, s, c, d); child(o, 1, c, e, d); } }
  return { nodes: nodes.slice(0, used * 16), order, count: used, depth: deep };
}
const STACK = 32;
let worker = null, jobs = new Map, jobId = 0;
function treeFor(flat) { // in a worker where the page allows it, otherwise here
  const n = flat.vertices, pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const o = i * STRIDE; pos[i * 3] = flat.f[o]; pos[i * 3 + 1] = flat.f[o + 1]; pos[i * 3 + 2] = flat.f[o + 2]; } const idx = flat.idx.slice(), here = () => buildTree(pos, 3, idx, STACK);
  if (typeof Worker === 'undefined' || flat.triangles < 3000) return Promise.resolve(here());
  try { if (!worker) { const u = URL.createObjectURL(new Blob([`${buildTree.toString()};onmessage=e=>{const d=e.data;try{const r=buildTree(d.pos,3,d.idx,d.stack);postMessage({id:d.id,r},[r.nodes.buffer,r.order.buffer])}catch(x){postMessage({id:d.id,bad:String(x)})}}`], { type: 'text/javascript' })); worker = new Worker(u); URL.revokeObjectURL(u); worker.onmessage = e => { const j = jobs.get(e.data.id); jobs.delete(e.data.id); if (j) e.data.r ? j.ok(e.data.r) : j.no(e.data.bad); }; worker.onerror = () => { worker = 0; for (const j of jobs.values()) j.no('worker'); jobs.clear(); }; } } catch { worker = 0; }
  if (!worker) return Promise.resolve(here()); return new Promise((ok, no) => { const id = ++jobId; jobs.set(id, { ok, no }); worker.postMessage({ id, pos, idx, stack: STACK }); }).catch(here);
}
