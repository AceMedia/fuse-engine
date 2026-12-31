// ---- a small, repeatable physics world for games: solid shapes, triggers, rays, and characters who walk. It needs no page and no engine.
//   const { createWorld, addBody, step, shapes } = FuseEngine.physics, world = createWorld();
//   addBody(world, { id: 'floor', shape: shapes.box(20, 1, 20), p: [0, -.5, 0] }); addBody(world, { id: 'ball', kind: 'dynamic', shape: shapes.sphere(.5), p: [0, 4, 0] });
//   for (const e of step(world)) if (e.type === 'collision') console.log(e.a, 'met', e.b);
// Lifted from Fuse Forge's play mode. The first half works out where shapes touch; the second moves the world.
// A body is a { shape, p, R }: a place, a turn as 3 by 3 rows, and one of
//   { type: 'sphere', r }  { type: 'capsule', r, h }  { type: 'box', h: [x, y, z] }  { type: 'mesh', data }
// A capsule stands along its own Y and h is half the straight part. A mesh is a shell: only the front of a face is solid.
// Contacts are { p, n, s }: a world point, the direction from the first body to the second, and the gap (negative when overlapping).
FuseEngine.physics = (() => {
const EPS = 1e-9;
const hypot = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z); // several times quicker than Math.hypot
const { dot, sub, cross } = V;
const along = (p, d, t) => [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t];
const neg = (a) => [-a[0], -a[1], -a[2]];
const axis = (R, i) => [R[i], R[3 + i], R[6 + i]];
const turn = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
const unturn = (R, v) => [R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]];

// ---- meshes: triangles, which edges stick out, and a tree of boxes to search them

/** Prepares a mesh for collision. `points` are already scaled; `tris` are index triples. Nothing here changes afterwards. */
function buildMesh(points, tris, precise = false) {
  const seen = new Map(), v = [], ids = points.map((p) => {
    const key = p.map((n) => Math.round(n * 1e5)).join();
    if (!seen.has(key)) { seen.set(key, v.length / 3); if (precise) v.push(...p); else v.push(Math.fround(p[0]), Math.fround(p[1]), Math.fround(p[2])); }
    return seen.get(key);
  });
  const at = (i) => [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]];
  const tri = [], n = [], edges = new Map();
  for (const t of tris) {
    const [a, b, c] = t.map((i) => ids[i]), N = cross(sub(at(b), at(a)), sub(at(c), at(a))), l = hypot(...N);
    if (l < 1e-12) continue;
    const index = tri.length / 3;
    tri.push(a, b, c); n.push(N[0] / l, N[1] / l, N[2] / l);
    [[a, b], [b, c], [c, a]].forEach(([x, y], k) => { const key = x < y ? `${x}_${y}` : `${y}_${x}`; if (!edges.has(key)) edges.set(key, []); edges.get(key).push([index, k]); });
  }
  const count = tri.length / 3, sharp = new Array(count * 3).fill(true); // sharp: an edge that sticks out, or an open border
  for (const uses of edges.values()) {
    if (uses.length !== 2) continue;
    const [[t, k], [u, m]] = uses, far = at(tri[u * 3 + (m + 2) % 3]), near = at(tri[t * 3 + k]);
    sharp[t * 3 + k] = sharp[u * 3 + m] = dot(n.slice(t * 3, t * 3 + 3), sub(far, near)) < -1e-4;
  }
  const corner = new Array(v.length / 3).fill(false); // corners that at least one sharp edge runs into
  for (let i = 0; i < sharp.length; i++) if (sharp[i]) corner[tri[i]] = corner[i % 3 === 2 ? tri[i - 2] : tri[i + 1]] = true;
  // The boxes are worked out from the same places as the corners, so none is ever a hair too small.
  const { nodes, order } = buildTree(v, 3, tri, STACK, precise ? Float64Array : Float32Array), lo = [0, 0, 0], hi = [0, 0, 0];
  if (count) for (let k = 0; k < 3; k++) { lo[k] = Infinity; hi[k] = -Infinity; for (const i of tri) { lo[k] = Math.min(lo[k], v[i * 3 + k]); hi[k] = Math.max(hi[k], v[i * 3 + k]); } }
  return { v, tri, n, sharp, corner, order, nodes, lo, hi };
}

/** Calls back with each triangle in a leaf whose box passes `test`. A box is three numbers from i, and three from i + 4. */
function search(mesh, test, found) {
  const { nodes, order } = mesh;
  if (!mesh.tri.length) return;
  const stack = [0];
  while (stack.length) {
    const node = stack.pop() * 16;
    for (let i = node; i < node + 16; i += 8) {
      if (!test(nodes, i)) continue;
      const ref = nodes[i + 3];
      if (ref >= 0) stack.push(ref); else for (let k = 0; k < nodes[i + 7]; k++) found(order[k - ref - 1]);
    }
  }
}
const near = (lo, hi) => (b, i) => b[i] <= hi[0] && b[i + 4] >= lo[0] && b[i + 1] <= hi[1] && b[i + 5] >= lo[1] && b[i + 2] <= hi[2] && b[i + 6] >= lo[2];
/** For search(): does a line from o along d, no longer than most(), pass within e of a box? */
const crosses = (o, d, most, e = [0, 0, 0]) => (q, i) => {
  let lo = 0, hi = most();
  for (let k = 0; k < 3; k++) {
    const a = q[i + k] - e[k], b = q[i + 4 + k] + e[k];
    if (Math.abs(d[k]) < 1e-12) { if (o[k] < a || o[k] > b) return false; continue; }
    const x = (a - o[k]) / d[k], y = (b - o[k]) / d[k];
    lo = Math.max(lo, Math.min(x, y)); hi = Math.min(hi, Math.max(x, y));
  }
  return lo <= hi + 1e-9;
};
const corners = (mesh, t) => [0, 1, 2].map((k) => { const i = mesh.tri[t * 3 + k] * 3; return [mesh.v[i], mesh.v[i + 1], mesh.v[i + 2]]; });

// ---- closest points

/** Closest point of a triangle: [point, feature], where feature is 0 to 2 a corner, 3 to 5 the edge after that corner, 6 the face. */
function closestOnTriangle(p, a, b, c) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return [a, 0];
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return [b, 1];
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return [along(a, ab, d1 / (d1 - d3)), 3];
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return [c, 2];
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return [along(a, ac, d2 / (d2 - d6)), 5];
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return [along(b, sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6))), 4];
  const k = 1 / (va + vb + vc);
  return [along(along(a, ab, vb * k), ac, vc * k), 6];
}

/** Gap from a point to a box at the origin, and the way out. */
function pointBox(p, h) {
  const q = [clamp(p[0], -h[0], h[0]), clamp(p[1], -h[1], h[1]), clamp(p[2], -h[2], h[2])], d = sub(p, q), l = hypot(d[0], d[1], d[2]);
  if (l > EPS) return { d: l, n: [d[0] / l, d[1] / l, d[2] / l] };
  let best = 0, depth = Infinity;
  for (let k = 0; k < 3; k++) { const e = h[k] - Math.abs(p[k]); if (e < depth) { depth = e; best = k; } }
  const n = [0, 0, 0]; n[best] = p[best] < 0 ? -1 : 1;
  return { d: -depth, n };
}

/** Where a function with a single dip is lowest between 0 and 1. */
function lowest(f) {
  let a = 0, b = 1;
  for (let i = 0; i < 24; i++) { const x = a + (b - a) / 3, y = b - (b - a) / 3; if (f(x) <= f(y)) b = y; else a = x; }
  return (a + b) / 2;
}

function closestOnSegments(p1, d1, p2, d2) {
  const r = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r);
  if (a < EPS && e < EPS) return [0, 0];
  if (a < EPS) return [0, clamp(f / e, 0, 1)];
  const c = dot(d1, r);
  if (e < EPS) return [clamp(-c / a, 0, 1), 0];
  const b = dot(d1, d2), k = a * e - b * b;
  let s = k > 1e-9 * a * e ? clamp((b * f - c * e) / k, 0, 1) : 0, t = (b * s + f) / e;
  if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
  return [s, t];
}

// ---- pairs of shapes

const spine = (b) => { // the line down the middle of a round shape: its start and its whole length
  if (b.shape.type === 'sphere') return [b.p, [0, 0, 0]];
  const u = axis(b.R, 1), h = b.shape.h;
  return [along(b.p, u, -h), [u[0] * 2 * h, u[1] * 2 * h, u[2] * 2 * h]];
};

function roundRound(A, B, margin, out) {
  const [a, da] = spine(A), [b, db] = spine(B), ra = A.shape.r, rb = B.shape.r, tried = [];
  const add = (s, t) => {
    const p = along(a, da, s), q = along(b, db, t), d = sub(q, p), l = hypot(d[0], d[1], d[2]), gap = l - ra - rb;
    if (gap > margin || tried.some(([x, y]) => Math.abs(x - s) < 0.02 && Math.abs(y - t) < 0.02)) return;
    tried.push([s, t]);
    const n = l > EPS ? [d[0] / l, d[1] / l, d[2] / l] : [0, 1, 0];
    out.push({ p: along(p, n, ra + gap / 2), n, s: gap });
  };
  const [s, t] = closestOnSegments(a, da, b, db);
  add(s, t);
  const la = dot(da, da), lb = dot(db, db);
  if (la < EPS || lb < EPS || dot(da, db) ** 2 < 0.9 * la * lb) return;
  for (const k of [0, 1]) { add(k, clamp(dot(sub(along(a, da, k), b), db) / lb, 0, 1)); add(clamp(dot(sub(along(b, db, k), a), da) / la, 0, 1), k); }
}

function roundBox(A, B, margin, out) {
  const [a, d] = spine(A), r = A.shape.r, h = B.shape.h, p0 = unturn(B.R, sub(a, B.p)), dir = unturn(B.R, d), long = A.shape.type === 'capsule';
  const add = (t, best = Infinity) => {
    const { d: gap, n } = pointBox(along(p0, dir, t), h), s = gap - r;
    if (s > margin || s > best) return s;
    const N = neg(turn(B.R, n));
    out.push({ p: along(along(a, d, t), N, r + s / 2), n: N, s });
    return s;
  };
  if (!long) { add(0); return; }
  const e0 = add(0), e1 = add(1), t = lowest((x) => pointBox(along(p0, dir, x), h).d);
  if (t > 0.02 && t < 0.98) add(t, Math.min(e0, e1) - 1e-3);
}

function roundMesh(A, mesh, margin, out) {
  const [a, d] = spine(A), r = A.shape.r, reach = r + margin, end = along(a, d, 1), lo = [], hi = [];
  for (let k = 0; k < 3; k++) { lo[k] = Math.min(a[k], end[k]) - reach; hi[k] = Math.max(a[k], end[k]) + reach; }
  const lists = [[], [], []], long = A.shape.type === 'capsule';
  search(mesh, near(lo, hi), (t) => {
    const c = corners(mesh, t), n = mesh.n.slice(t * 3, t * 3 + 3);
    const look = (x, list, best = Infinity) => {
      const p = along(a, d, x);
      if (dot(sub(p, c[0]), n) < 0) return Infinity; // behind the face
      const [q, part] = closestOnTriangle(p, ...c), e = sub(p, q), l = hypot(e[0], e[1], e[2]);
      const feature = l < 1e-7 || dot(e, n) > l * 0.99999 ? 6 : part; // straight above an edge counts as the face
      if (l <= reach && l < best) lists[list].push({ t, l, feature, q, n: feature === 6 ? n : [e[0] / l, e[1] / l, e[2] / l] });
      return l;
    };
    const e0 = look(0, 0);
    if (!long) return;
    const e1 = look(1, 1), x = lowest((k) => { const p = along(a, d, k), q = closestOnTriangle(p, ...c)[0]; return hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); });
    if (x > 0.02 && x < 0.98) look(x, 2, Math.min(e0, e1) - 1e-3);
  });
  // Nearest first. Once a face is touched its own edges and corners say nothing new, which is what stops
  // a ball catching on the joins between the triangles of a flat floor.
  for (const list of lists) {
    const spent = new Set();
    for (const c of list.sort((x, y) => x.l - y.l || x.t - y.t)) {
      const id = [0, 1, 2].map((k) => mesh.tri[c.t * 3 + k]), edge = (k) => { const x = id[k], y = id[(k + 1) % 3]; return x < y ? `${x}_${y}` : `${y}_${x}`; };
      if (c.feature < 3 ? !mesh.corner[id[c.feature]] : c.feature < 6 && !mesh.sharp[c.t * 3 + c.feature - 3]) continue; // a neighbouring face says it better
      if (c.feature < 6 && spent.has(c.feature < 3 ? id[c.feature] : edge(c.feature - 3))) continue;
      if (c.feature === 6) for (let k = 0; k < 3; k++) spent.add(id[k]).add(edge(k));
      else if (c.feature > 2) spent.add(id[c.feature - 3]).add(id[(c.feature - 2) % 3]).add(edge(c.feature - 3));
      else spent.add(id[c.feature]);
      out.push({ p: along(c.q, c.n, (c.l - r) / 2), n: neg(c.n), s: c.l - r });
    }
  }
}

/** Cuts a flat polygon to the side of a plane where n.p <= d. */
function cut(poly, n, d) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], x = dot(n, a) - d, y = dot(n, b) - d;
    if (x <= 0) out.push(a);
    if ((x < 0 && y > 0) || (x > 0 && y < 0)) out.push(along(a, sub(b, a), x / (x - y)));
  }
  return out;
}
const boxAxes = (b) => [axis(b.R, 0), axis(b.R, 1), axis(b.R, 2)];
const spread = (U, h, n) => Math.abs(dot(U[0], n)) * h[0] + Math.abs(dot(U[1], n)) * h[1] + Math.abs(dot(U[2], n)) * h[2];
/** The four corners of the face of a box that looks most along n. */
function boxFace(c, U, h, n) {
  let k = 0, best = -1;
  for (let i = 0; i < 3; i++) { const d = Math.abs(dot(U[i], n)); if (d > best + 1e-6) { best = d; k = i; } }
  const m = along(c, U[k], dot(U[k], n) < 0 ? -h[k] : h[k]), i = (k + 1) % 3, j = (k + 2) % 3;
  return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => along(along(m, U[i], h[i] * x), U[j], h[j] * y));
}
/** Cuts a polygon to the column that rises from face k of a box. */
function cutToBox(poly, c, U, h, k) {
  for (let i = 0; i < 3 && poly.length; i++) if (i !== k) { const o = dot(U[i], c); poly = cut(cut(poly, U[i], o + h[i]), neg(U[i]), h[i] - o); }
  return poly;
}
/** Middle of the shortest line between two endless lines. */
function between(p, d, q, e) {
  const r = sub(p, q), a = dot(d, d), b = dot(d, e), c = dot(e, e), k = a * c - b * b || EPS;
  const x = along(p, d, (b * dot(e, r) - c * dot(d, r)) / k), y = along(q, e, (a * dot(e, r) - b * dot(d, r)) / k);
  return [(x[0] + y[0]) / 2, (x[1] + y[1]) / 2, (x[2] + y[2]) / 2];
}

function boxBox(A, B, margin, out) {
  const U = boxAxes(A), V = boxAxes(B), g = A.shape.h, h = B.shape.h, d = sub(B.p, A.p);
  let faceA = -Infinity, ka = 0, faceB = -Infinity, kb = 0;
  for (let k = 0; k < 3; k++) {
    const s = Math.abs(dot(d, U[k])) - g[k] - spread(V, h, U[k]);
    if (s > margin) return;
    if (s > faceA + 1e-6) { faceA = s; ka = k; }
  }
  for (let k = 0; k < 3; k++) {
    const s = Math.abs(dot(d, V[k])) - h[k] - spread(U, g, V[k]);
    if (s > margin) return;
    if (s > faceB + 1e-6) { faceB = s; kb = k; }
  }
  let edge = -Infinity, en = null, ei = 0, ej = 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    let n = cross(U[i], V[j]); const l = hypot(n[0], n[1], n[2]);
    if (l < 0.05) continue;
    n = [n[0] / l, n[1] / l, n[2] / l];
    const o = dot(d, n), s = Math.abs(o) - spread(U, g, n) - spread(V, h, n);
    if (s > margin) return;
    if (s > edge + 1e-6) { edge = s; en = o < 0 ? neg(n) : n; ei = i; ej = j; }
  }
  const face = Math.max(faceA, faceB), slack = 0.005 + 0.02 * Math.min(...g, ...h);
  if (en && edge > face + slack) {
    let p = A.p, q = B.p;
    for (let k = 0; k < 3; k++) { if (k !== ei) p = along(p, U[k], dot(U[k], en) < 0 ? -g[k] : g[k]); if (k !== ej) q = along(q, V[k], dot(V[k], en) < 0 ? h[k] : -h[k]); }
    out.push({ p: between(p, U[ei], q, V[ej]), n: en, s: edge });
    return;
  }
  const onA = faceA >= faceB - 1e-3; // steady choice, so contacts do not swap sides every step
  const [c, W, w, k, c2, W2, w2] = onA ? [A.p, U, g, ka, B.p, V, h] : [B.p, V, h, kb, A.p, U, g];
  const o = onA ? dot(d, W[k]) : -dot(d, W[k]), n = o < 0 ? neg(W[k]) : W[k], top = dot(n, c) + w[k];
  for (const p of cutToBox(boxFace(c2, W2, w2, neg(n)), c, W, w, k)) {
    const s = dot(n, p) - top;
    if (s <= margin) out.push({ p: along(p, n, -s / 2), n: onA ? n : neg(n), s });
  }
}

function boxMesh(A, mesh, margin, out) {
  const U = boxAxes(A), h = A.shape.h, c = A.p, lo = [], hi = [];
  for (let k = 0; k < 3; k++) { const e = Math.abs(U[0][k]) * h[0] + Math.abs(U[1][k]) * h[1] + Math.abs(U[2][k]) * h[2] + margin; lo[k] = c[k] - e; hi[k] = c[k] + e; }
  const slack = 0.005 + 0.02 * Math.min(...h);
  search(mesh, near(lo, hi), (t) => {
    const T = corners(mesh, t), N = mesh.n.slice(t * 3, t * 3 + 3), height = dot(sub(c, T[0]), N);
    if (height < 0) return;
    const flat = height - spread(U, h, N);
    if (flat > margin) return;
    // n points out of the triangle and into the box
    const gap = (n) => dot(c, n) - spread(U, h, n) - Math.max(dot(T[0], n), dot(T[1], n), dot(T[2], n));
    let side = -Infinity, sn = null, sk = 0;
    for (let k = 0; k < 3; k++) for (const n of [U[k], neg(U[k])]) { const s = gap(n); if (s > margin) return; if (s > side + 1e-6) { side = s; sn = n; sk = k; } }
    let edge = -Infinity, en = null, ei = 0, ej = 0;
    const E = [sub(T[1], T[0]), sub(T[2], T[1]), sub(T[0], T[2])];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const x = cross(U[i], E[j]), l = hypot(x[0], x[1], x[2]);
      if (l < 0.05 * hypot(...E[j])) continue;
      for (const f of [1 / l, -1 / l]) { const n = [x[0] * f, x[1] * f, x[2] * f], s = gap(n); if (s > margin) return; if (s > edge + 1e-6) { edge = s; en = n; ei = i; ej = j; } }
    }
    const add = (p, n, s) => { if (s <= margin) out.push({ p, n: neg(n), s }); };
    if (flat >= side - slack && flat >= edge - slack) {
      let poly = boxFace(c, U, h, neg(N));
      for (let k = 0; k < 3 && poly.length; k++) { const n = cross(E[k], N); poly = cut(poly, n, dot(n, T[k]) + 1e-6); }
      for (const p of poly) { const s = dot(sub(p, T[0]), N); add(along(p, N, -s / 2), N, s); }
      return;
    }
    const n = side >= edge - slack ? sn : en;
    if (dot(n, N) < -0.01) return;
    // Only edges that stick out can push sideways; the joins inside a flat floor cannot.
    const reach = T.map((p) => dot(p, n)), most = Math.max(...reach), at = [0, 1, 2].filter((k) => reach[k] > most - 1e-4);
    const sharp = (k) => mesh.sharp[t * 3 + k];
    if (at.length === 1 && !sharp(at[0]) && !sharp((at[0] + 2) % 3)) return;
    if (at.length === 2 && !sharp((at[0] + 1) % 3 === at[1] ? at[0] : at[1])) return;
    if (n === sn) {
      const top = dot(c, n) - h[sk];
      for (const p of cutToBox(T, c, U, h, sk)) { const s = top - dot(p, n); add(along(p, n, s / 2), n, s); }
    } else {
      let p = c;
      for (let k = 0; k < 3; k++) if (k !== ei) p = along(p, U[k], dot(U[k], n) < 0 ? h[k] : -h[k]);
      add(between(p, U[ei], T[ej], E[ej]), n, edge);
    }
  });
}

/** Keeps four contacts for each direction: the deepest, then the ones that spread the load widest. Up to four more that have gone in stay too, or it rocks from one to the next and never rests. */
function thin(list) {
  if (list.length <= 4) return list;
  const groups = [];
  for (const c of list) { const g = groups.find((x) => dot(x[0].n, c.n) > 0.98); if (g) g.push(c); else groups.push([c]); }
  const out = [];
  for (const g of groups) {
    if (g.length <= 4) { out.push(...g); continue; }
    const take = (score) => { let best = 0, top = -Infinity; g.forEach((c, i) => { const v = score(c); if (v > top + 1e-9) { top = v; best = i; } }); return g.splice(best, 1)[0]; };
    const far = (a, b) => (a.p[0] - b.p[0]) ** 2 + (a.p[1] - b.p[1]) ** 2 + (a.p[2] - b.p[2]) ** 2;
    const a = take((c) => -c.s), b = take((c) => far(c, a)), area = (c) => dot(cross(sub(b.p, a.p), sub(c.p, a.p)), a.n);
    const c = take((x) => Math.abs(area(x))), sign = Math.sign(area(c)) || 1, e = take((x) => -sign * area(x));
    out.push(a, b, c, e, ...g.filter((x) => x.s < 0).slice(0, 4));
  }
  return out;
}

const KINDS = ['static', 'dynamic', 'kinematic', 'character'], RANK = { sphere: 0, capsule: 0, box: 1, mesh: 2, parts: 3 };
/** The single shapes a body is made of, each as a body of its own. */
const piecesOf = (b) => b.shape.type !== 'parts' ? [b] : b.shape.list.map(({ shape, p }) => ({ shape, p: V.add(b.p, turn(b.R, p)), R: b.R }));
/** Does a shape start inside any one part of a body? Then a ray or a slide ignores all of it, as it does a single shape. */
const within = (b, A) => piecesOf(b).some((x) => collide(A, x, 0).some((k) => k.s < -2 * SKIN));
/** Contacts between two bodies that are within `margin` of each other. */
function collide(A, B, margin) {
  if (A.shape.type === 'parts' || B.shape.type === 'parts') {
    const near = [], a = piecesOf(A), b = piecesOf(B), boxes = b.map((y) => boundsOfBody(y, margin));
    for (const x of a) { const p = boundsOfBody(x); b.forEach((y, i) => { const q = boxes[i]; if (p[0] <= q[3] && p[3] >= q[0] && p[1] <= q[4] && p[4] >= q[1] && p[2] <= q[5] && p[5] >= q[2]) near.push(...collide(x, y, margin)); }); }
    return thin(near);
  }
  const a = RANK[A.shape.type], b = RANK[B.shape.type];
  if (a > b) return collide(B, A, margin).map((c) => ({ p: c.p, n: neg(c.n), s: c.s }));
  const out = [];
  if (a === 0 && b === 0) roundRound(A, B, margin, out);
  else if (a === 0 && b === 1) roundBox(A, B, margin, out);
  else if (a === 1 && b === 1) boxBox(A, B, margin, out);
  else if (b === 2 && a < 2) { // work in the mesh's own space, which is only moved and turned, so lengths hold
    const R = A.R, S = B.R, local = { shape: A.shape, p: unturn(S, sub(A.p, B.p)), R: [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => S[i] * R[j] + S[3 + i] * R[3 + j] + S[6 + i] * R[6 + j])) };
    (a === 0 ? roundMesh : boxMesh)(local, B.shape.data, margin, out);
    for (const c of out) { const p = turn(S, c.p); c.p = [p[0] + B.p[0], p[1] + B.p[1], p[2] + B.p[2]]; c.n = turn(S, c.n); }
  }
  return thin(out);
}

/** World box around a body, grown by `margin`. */
function boundsOfBody(b, margin = 0) {
  const { shape: s, R, p } = b;
  if (s.type === 'parts') { const all = piecesOf(b).map((x) => boundsOfBody(x, margin)); return all[0].map((_, k) => (k < 3 ? Math.min : Math.max)(...all.map((x) => x[k]))); }
  if (s.type === 'mesh') {
    const { lo, hi } = s.data, c = turn(R, [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2]), h = [(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2];
    const e = [0, 3, 6].map((i) => Math.abs(R[i]) * h[0] + Math.abs(R[i + 1]) * h[1] + Math.abs(R[i + 2]) * h[2] + margin);
    return [p[0] + c[0] - e[0], p[1] + c[1] - e[1], p[2] + c[2] - e[2], p[0] + c[0] + e[0], p[1] + c[1] + e[1], p[2] + c[2] + e[2]];
  }
  let x, y, z;
  if (s.type === 'box') {
    const h = s.h;
    x = Math.abs(R[0]) * h[0] + Math.abs(R[1]) * h[1] + Math.abs(R[2]) * h[2];
    y = Math.abs(R[3]) * h[0] + Math.abs(R[4]) * h[1] + Math.abs(R[5]) * h[2];
    z = Math.abs(R[6]) * h[0] + Math.abs(R[7]) * h[1] + Math.abs(R[8]) * h[2];
  } else { const h = s.type === 'capsule' ? s.h : 0; x = Math.abs(R[1]) * h + s.r; y = Math.abs(R[4]) * h + s.r; z = Math.abs(R[7]) * h + s.r; }
  x += margin; y += margin; z += margin;
  return [p[0] - x, p[1] - y, p[2] - z, p[0] + x, p[1] + y, p[2] + z];
}

/** Where a ray (unit direction) first meets a body from outside: { t, n } or null. */
function rayBody(b, from, dir, max) {
  if (b.shape.type === 'parts') return within(b, { shape: { type: 'sphere', r: 0 }, p: from, R: b.R }) ? null : piecesOf(b).map((x) => rayBody(x, from, dir, max)).reduce((x, y) => (!x || (y && y.t < x.t) ? y : x), null);
  const o = unturn(b.R, sub(from, b.p)), d = unturn(b.R, dir), s = b.shape;
  let t = Infinity, n = null;
  if (s.type === 'box') {
    let lo = -Infinity, hi = Infinity, k = 0;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-12) { if (Math.abs(o[i]) > s.h[i]) return null; continue; }
      const x = (-s.h[i] - o[i]) / d[i], y = (s.h[i] - o[i]) / d[i];
      if (Math.min(x, y) > lo) { lo = Math.min(x, y); k = i; }
      hi = Math.min(hi, Math.max(x, y));
    }
    if (lo < 0 || lo > hi) return null;
    t = lo; n = [0, 0, 0]; n[k] = d[k] > 0 ? -1 : 1;
  } else if (s.type === 'mesh') {
    const m = s.data;
    search(m, crosses(o, d, () => Math.min(t, max)), (i) => {
      const N = m.n.slice(i * 3, i * 3 + 3), k = dot(N, d);
      if (k >= -1e-12) return;
      const T = corners(m, i), x = dot(sub(T[0], o), N) / k;
      if (x < 0 || x >= t) return;
      const p = along(o, d, x);
      for (let e = 0; e < 3; e++) if (dot(cross(sub(T[(e + 1) % 3], T[e]), sub(p, T[e])), N) < -1e-9) return;
      t = x; n = N;
    });
  } else {
    const h = s.type === 'capsule' ? s.h : 0;
    const inside = hypot(o[0], o[1] - clamp(o[1], -h, h), o[2]) < s.r;
    if (inside) return null;
    const ball = (y) => {
      const q = [o[0], o[1] - y, o[2]], k = dot(q, d), e = k * k - dot(q, q) + s.r * s.r;
      if (e < 0) return;
      const x = -k - Math.sqrt(e);
      if (x >= 0 && x < t) { t = x; const p = along(q, d, x); n = [p[0] / s.r, p[1] / s.r, p[2] / s.r]; }
    };
    const a = d[0] * d[0] + d[2] * d[2], k = o[0] * d[0] + o[2] * d[2], e = k * k - a * (o[0] * o[0] + o[2] * o[2] - s.r * s.r);
    if (h && a > 1e-12 && e >= 0) {
      const x = (-k - Math.sqrt(e)) / a, p = along(o, d, x);
      if (x >= 0 && Math.abs(p[1]) <= h) { t = x; n = [p[0] / s.r, 0, p[2] / s.r]; }
    }
    if (!n) { ball(h); if (h) ball(-h); }
  }
  return n && t <= max ? { t, n: turn(b.R, n) } : null;
}

// ---- sliding a shape until it meets another. Each is a hard middle (a point, a line, a box or a triangle) with a round skin.

const SKIN = 0.001; // a box has a millimetre of it, so that one resting on a floor still has a gap to measure
function middleOf(b) {
  const s = b.shape;
  if (s.type === 'sphere') return { r: s.r, far: () => b.p };
  if (s.type === 'capsule') { const u = axis(b.R, 1); return { r: s.r, far: (d) => along(b.p, u, dot(d, u) < 0 ? -s.h : s.h) }; }
  const U = boxAxes(b), r = Math.min(SKIN, ...s.h.map((x) => x / 2));
  return { r, far: (d) => { let p = b.p; for (let k = 0; k < 3; k++) p = along(p, U[k], dot(d, U[k]) < 0 ? r - s.h[k] : s.h[k] - r); return p; } };
}
const triangleMiddle = (T) => ({ r: 0, far: (d) => { const x = T.map((p) => dot(d, p)); return T[x[0] >= x[1] ? (x[0] >= x[2] ? 0 : 2) : x[1] >= x[2] ? 1 : 2]; } });

const ORIGIN = [0, 0, 0];
/** The part of up to four points that is nearest the origin: { v, keep: [point], share: [how much of each] }, or null when they go all round it. */
function nearestOf(S) {
  if (S.length === 1) return { v: S[0].w, keep: S, share: [1] };
  if (S.length === 2) { const d = sub(S[1].w, S[0].w), t = clamp(-dot(S[0].w, d) / (dot(d, d) || 1), 0, 1); return t === 0 ? nearestOf([S[0]]) : t === 1 ? nearestOf([S[1]]) : { v: along(S[0].w, d, t), keep: S, share: [1 - t, t] }; }
  if (S.length === 3) {
    const [a, b, c] = S, n = cross(sub(b.w, a.w), sub(c.w, a.w));
    if (dot(n, n) < 1e-24) return [[a, b], [b, c], [c, a]].map(nearestOf).reduce((x, y) => (dot(y.v, y.v) < dot(x.v, x.v) ? y : x));
    const [v, part] = closestOnTriangle(ORIGIN, a.w, b.w, c.w);
    if (part < 3) return nearestOf([S[part]]);
    if (part < 6) return nearestOf([S[part - 3], S[(part - 2) % 3]]);
    const k = 1 / dot(n, n), y = dot(cross(sub(v, a.w), sub(c.w, a.w)), n) * k, z = dot(cross(sub(b.w, a.w), sub(v, a.w)), n) * k;
    return { v, keep: S, share: [1 - y - z, y, z] };
  }
  let inside = true, best = null;
  for (let i = 0; i < 4; i++) {
    const f = S.filter((_, k) => k !== i), n = cross(sub(f[1].w, f[0].w), sub(f[2].w, f[0].w)), here = -dot(n, f[0].w), there = dot(n, sub(S[i].w, f[0].w));
    if (!(here * there > 1e-18)) inside = false;
    const x = nearestOf(f);
    if (!best || dot(x.v, x.v) < dot(best.v, best.v)) best = x;
  }
  return inside ? null : best;
}
/** The gap between two middles, A moved by `by`: { d, n: from A to B, q: the place on B }, or null when they cross. */
function gapBetween(A, B, by) {
  const add = (d) => { const a = A.far(d), q = B.far(neg(d)); return { w: [q[0] - a[0] - by[0], q[1] - a[1] - by[1], q[2] - a[2] - by[2]], q }; };
  let now = nearestOf([add([1, 0, 0])]);
  for (let i = 0; i < 48; i++) {
    const size = dot(now.v, now.v);
    if (size < 1e-18) return null;
    const next = add(now.v);
    if (size - dot(now.v, next.w) <= 1e-11 * size + 1e-16 || now.keep.some((k) => k.w[0] === next.w[0] && k.w[1] === next.w[1] && k.w[2] === next.w[2])) break;
    const better = nearestOf([...now.keep, next]);
    if (!better) return null;
    if (dot(better.v, better.v) >= size) break;
    now = better;
  }
  const d = hypot(...now.v), q = [0, 0, 0];
  now.keep.forEach((k, i) => { for (let a = 0; a < 3; a++) q[a] += k.q[a] * now.share[i]; });
  return { d, n: now.v.map((x) => x / d), q };
}
/** How far A can go along d before it meets B: { t, n: out of B, p } or null. Between round and straight-sided shapes no step can overshoot. */
function castMiddle(A, B, d, max) {
  let t = 0, last = null;
  for (let i = 0; i < 64; i++) {
    const g = gapBetween(A, B, [d[0] * t, d[1] * t, d[2] * t]);
    if (!g) break;
    const s = g.d - A.r - B.r, closing = dot(d, g.n);
    if (i === 0 && s < -2 * SKIN) return null; // it starts inside
    if (closing <= 1e-6) return null; // going past, or away
    last = { t, n: neg(g.n), p: along(g.q, g.n, -B.r) };
    if (s <= 1e-6) return last;
    t += s / closing;
    if (t > max) return null;
  }
  return last;
}
function castBody(A, B, d, max) {
  if (B.shape.type === 'parts') return within(B, A) ? null : piecesOf(B).map((x) => castBody(A, x, d, max)).reduce((x, y) => (!x || (y && y.t < x.t) ? y : x), null);
  if (B.shape.type !== 'mesh') return castMiddle(middleOf(A), middleOf(B), d, max);
  const S = B.R, m = B.shape.data, D = unturn(S, d), local = { shape: A.shape, p: unturn(S, sub(A.p, B.p)), R: [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => S[i] * A.R[j] + S[3 + i] * A.R[3 + j] + S[6 + i] * A.R[6 + j])) };
  const a = middleOf(local), x = boundsOfBody(local), size = [x[3] - local.p[0], x[4] - local.p[1], x[5] - local.p[2]]; let best = null;
  search(m, crosses(local.p, D, () => (best ? best.t : max), size.map((e) => e + 1e-3)), (i) => {
    const N = m.n.slice(i * 3, i * 3 + 3), T = corners(m, i);
    if (dot(N, D) >= 0 || dot(sub(local.p, T[0]), N) < 0) return; // only the front of a face is solid
    const hit = castMiddle(a, triangleMiddle(T), D, best ? best.t : max);
    if (hit && (!best || hit.t < best.t)) best = hit;
  });
  return best && { t: best.t, n: turn(S, best.n), p: V.add(turn(S, best.p), B.p) };
}

// ---- the world. It is plain data (bodies, contacts, clock), so snapshot() and restore() bring it back exactly.
// Each step finds contacts once, then solves them in four short soft-contact substeps. Contacts are found ahead of
// time by however far a body can travel in the step, which is what stops fast things passing through thin ones.
// Boxes turn freely (they are not axis aligned). Things that fall cannot use a mesh collider.

const STEP = 1 / 60;
const SUBSTEPS = 4, TOUCH = 0.01, SLEEP_AFTER = 0.5, SLEEP_SPEED = 0.05;
const MOST_TURN = 0.8; // radians a step (about 7.5 turns a second): the contact sums assume small turns
const DEG = 180 / Math.PI;

// ---- turning

const quatMul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const quatNorm = (q) => { const l = Math.hypot(...q) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
const matrixOf = ([x, y, z, w]) => [
  1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
  2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
  2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
/** Rotation rows back to degrees: X, then Y, then Z. */
function eulerOf(R) {
  const s = Math.max(-1, Math.min(1, -R[6]));
  if (Math.abs(s) > 0.999999) return { rx: Math.atan2(-R[5], R[4]) * DEG, ry: Math.asin(s) * DEG, rz: 0 };
  return { rx: Math.atan2(R[7], R[8]) * DEG, ry: Math.asin(s) * DEG, rz: Math.atan2(R[3], R[0]) * DEG };
}
/** Degrees, X then Y then Z, to a turn as [x, y, z, w]. */
function quatOf({ rx = 0, ry = 0, rz = 0 }) {
  const one = (k, a) => { const q = [0, 0, 0, Math.cos(a / DEG / 2)]; q[k] = Math.sin(a / DEG / 2); return q; };
  return quatMul(one(2, rz), quatMul(one(1, ry), one(0, rx)));
}
// A place is given either way: { t: [x, y, z], r: [x, y, z, w] } as a node has it, or { px, py, pz, rx, ry, rz } with the turn in degrees.
const byNode = (at) => !!(at.t || at.r);

// ---- the world and what is in it

const caches = new WeakMap(); // look-ups worked out from the bodies; never part of the state
function lookup(world) {
  let c = caches.get(world);
  if (!c || c.version !== world.version || c.bodies !== world.bodies) {
    c = { version: world.version, bodies: world.bodies, byId: new Map(world.bodies.map((b) => [b.id, b])) };
    c.sources = world.bodies.filter(b => b.pull);
    c.fixed = world.bodies.filter((b) => b.kind === 'static').map((b) => ({ b, box: boundsOfBody(b) })).sort((x, y) => x.box[0] - y.box[0]);
    caches.set(world, c);
  }
  return c;
}

/**
 * apart: pairs of layers that pass through one another, as { 'one|other': true } with the names in order.
 * stay: also tell, every step, of whatever is still touching.
 */
function createWorld({ gravity = [0, -9.81, 0], apart = null, stay = false } = {}) {
  return { gravity: [...gravity], apart: apart && { ...apart }, stay, time: 0, left: 0, version: 0, next: 1, bodies: [], contacts: [], touching: [], meshes: {}, warnings: [] };
}

const meets = (world, a, b) => !world.apart || !world.apart[a.layer < b.layer ? `${a.layer}|${b.layer}` : `${b.layer}|${a.layer}`];

/** How far a body reaches from its middle along a direction. */
const reachAlong = (b, n) => { const s = b.shape; return s.type === 'box' ? spread(boxAxes(b), s.h, n) : s.r + (s.type === 'capsule' ? Math.abs(dot(axis(b.R, 1), n)) * s.h : 0); };
/** Is one of these a one-way platform that the other is on the open side of, coming up through, or dropping through? Judged from where they are when a step begins. */
function passes(world, a, b) {
  if (!a.oneWay === !b.oneWay) return false;
  const [p, o] = a.oneWay ? [a, b] : [b, a], n = turn(p.R, p.oneWay);
  if (RANK[o.shape.type] > 1) return false;
  if (o.through > world.time) return true;
  const gap = dot(n, sub(o.p, p.p)) - reachAlong(p, n) - reachAlong(o, n);
  return gap < -0.05 || (gap < -1e-3 && dot(n, sub(o.v, p.v)) > 0.5);
}

const bodyOf = (world, id) => lookup(world).byId.get(id) || null;

function massOf(shape, mass) {
  const m = Math.max(mass, 1e-6);
  let i;
  if (shape.type === 'parts') i = shape.spread.map((x) => x * m);
  else if (shape.type === 'box') { const [x, y, z] = shape.h; i = [(y * y + z * z) * m / 3, (x * x + z * z) * m / 3, (x * x + y * y) * m / 3]; }
  else {
    const r = shape.r, L = 2 * (shape.h || 0), tube = L * r * r, balls = 4 / 3 * r ** 3, mt = m * tube / (tube + balls), mb = m - mt;
    const side = mt * (r * r / 4 + L * L / 12) + mb * (0.4 * r * r + L * L / 4 + 0.375 * L * r);
    i = [side, mt * r * r / 2 + mb * 0.4 * r * r, side];
  }
  return { invMass: 1 / m, invInertia: i.map((x) => 1 / Math.max(x, 1e-9)) };
}

/**
 * Adds a body and returns it. kind: static | dynamic | kinematic | character. `offset` is from the thing's own middle to
 * the shape's, before turning. `hold` is the turn a character is drawn with, as its capsule always stands up straight.
 * `near` is how far off (in metres) it starts to meet things. Left out, that grows with its speed, so nothing fast is missed. Give a small
 * number for a kinematic body the game steps about by itself (up a step in one go), which must not ram what it only stepped past.
 */
function addBody(world, { id, kind = 'static', shape, p = [0, 0, 0], q = [0, 0, 0, 1], scale = [1, 1, 1], offset = [0, 0, 0], mass = 1, friction = 0.6, bounce = 0, gravityScale = 1, lockMove = [false, false, false], lockTurn = [false, false, false], trigger = false, layer = 'default', character = null, hold = null, node = null, oneWay = null, pull = null, damping = null, near = null }) {
  if (bodyOf(world, id)) throw unsure(`There is already a body for ${id}`);
  if (!KINDS.includes(kind)) throw unsure(`A body is ${KINDS.join(', ')}, not ${kind}.`);
  if (!shape || !(shape.type in RANK)) throw unsure('A body needs a shape: box, sphere, capsule, mesh or parts.');
  if (kind === 'dynamic' && shape.type === 'mesh') throw unsure('A mesh collider cannot fall. Use a box, sphere or capsule.');
  if (kind === 'character' && shape.type !== 'capsule') throw unsure('A character needs a capsule.');
  if (oneWay && RANK[shape.type] > 1) throw unsure('A one-way platform cannot be a mesh or parts. Use a box, sphere or capsule.');
  if (trigger && shape.type === 'mesh') throw unsure('A trigger cannot be a mesh. Use a box, sphere or capsule.');
  if (near != null && !(Number.isFinite(near) && near >= 0)) throw unsure('near is a number of metres, 0 or more: how far off a body starts to meet things.');
  if (damping != null && !(damping.length === 2 && [...damping].every((x) => Number.isFinite(x) && x >= 0))) throw unsure('damping is two numbers, 0 or more: how fast moving and turning slow down.');
  if (kind === 'character') { hold = hold || { q: quatNorm(q) }; q = [0, 0, 0, 1]; character = character || {}; }
  if (pull) {
    const { r, g = 1, reach = r, c = [0, 0, 0] } = pull;
    if (kind !== 'static' || trigger || ![r, g, reach].every(Number.isFinite) || r <= 0 || g < 0 || reach < 0 || !Array.isArray(c) || c.length !== 3 || !c.every(Number.isFinite)) throw unsure('Gravity needs a solid static body, a positive radius, non-negative strength and reach and a centre of three numbers.');
    pull = g ? { r, g, reach, c: [...c] } : null;
  }
  const R = matrixOf(q), o = turn(R, offset);
  const body = {
    ...(pull && { pull }), id, n: world.next++, kind, shape, p: [p[0] + o[0], p[1] + o[1], p[2] + o[2]], q: [...q], R, offset: [...offset], scale: [...scale],
    v: [0, 0, 0], w: [0, 0, 0], force: [0, 0, 0], ...(kind === 'dynamic' ? massOf(shape, mass) : { invMass: 0, invInertia: [0, 0, 0] }), mass,
    friction, bounce, gravityScale, lockMove: [...lockMove], lockTurn: [...lockTurn], trigger, layer, asleep: false, still: 0, target: null, driven: false,
    character: character && { speed: 5, jump: 1.2, stepHeight: 0.3, maxSlope: 50, move: [0, 0, 0], wantsJump: false, grounded: false, ground: null, normal: [0, 1, 0], ...character }, hold, node, oneWay: oneWay && [...oneWay], through: 0, damping: damping && [...damping], ...(near != null && { near })
  };
  if (shape.type === 'mesh') world.meshes[id] = shape.data;
  world.bodies.push(body); world.version++;
  if (pull) wakeAround(world, body);
  if (body.kind === 'character') alignCharacter(world, body);
  return body;
}

/** Changes how a body is moved: a thing that stood still may fall, and one that fell may be carried. A mesh can only stand still or be carried. */
function setKind(world, id, kind) {
  const b = bodyOf(world, id);
  if (!b) return false;
  if (!KINDS.includes(kind) || kind === 'character' || b.kind === 'character') throw unsure('A body can change between static, dynamic and kinematic.');
  if (kind === 'dynamic' && b.shape.type === 'mesh') throw unsure('A mesh collider cannot fall. Use a box, sphere or capsule.');
  if (b.pull && kind !== 'static') throw unsure('A body with a pull of its own has to stay still.');
  if (kind === b.kind) return true;
  wakeAround(world, b); b.kind = kind; Object.assign(b, kind === 'dynamic' ? massOf(b.shape, b.mass) : { invMass: 0, invInertia: [0, 0, 0] });
  b.v = [0, 0, 0]; b.w = [0, 0, 0]; b.force = [0, 0, 0]; b.target = null; b.driven = false; wake(b); world.version++;
  return true;
}

function wake(body) { if (body) { body.asleep = false; body.still = 0; } }
function wakeAround(world, body) {
  if (body.pull) { for (const o of world.bodies) if (o.invMass) wake(o); return; }
  for (const c of world.contacts) { if (c.a === body.n || c.b === body.n) for (const o of world.bodies) if (o.n === c.a || o.n === c.b) wake(o); }
  const x = boundsOfBody(body, 0.05);
  for (const o of world.bodies) if (o.asleep) { const y = boundsOfBody(o); if (x[0] <= y[3] && x[3] >= y[0] && x[1] <= y[4] && x[4] >= y[1] && x[2] <= y[5] && x[5] >= y[2]) wake(o); }
}

function removeBody(world, id) {
  const body = bodyOf(world, id);
  if (!body) return false;
  wakeAround(world, body);
  world.bodies.splice(world.bodies.indexOf(body), 1); delete world.meshes[id];
  world.contacts = world.contacts.filter((c) => c.a !== body.n && c.b !== body.n);
  world.touching = world.touching.filter((c) => c.a !== id && c.b !== id);
  for (const o of world.bodies) if (o.character?.ground === id) { o.character.ground = null; o.character.grounded = false; }
  world.version++;
  return true;
}

function poseFrom(body, at) {
  const node = byNode(at), t = node ? at.t || placeOfBody(body).t : [at.px || 0, at.py || 0, at.pz || 0], turned = node ? (at.r ? quatNorm(at.r) : localTurn(body)) : quatOf(at);
  const q = body.kind === 'character' ? [0, 0, 0, 1] : turned, R = matrixOf(q), o = turn(R, body.offset);
  return { p: [t[0] + o[0], t[1] + o[1], t[2] + o[2]], q, R, ...(body.hold ? { hold: node ? { q: turned } : { rx: at.rx || 0, ry: at.ry || 0, rz: at.rz || 0 } } : {}) };
}
/** Puts a body somewhere at once. Its speed is kept. Scale is fixed when the body is made. */
function setTransform(world, id, t) {
  const body = bodyOf(world, id);
  if (!body) return false;
  wakeAround(world, body);
  Object.assign(body, poseFrom(body, t)); body.target = null;
  if (body.kind === 'character') { delete body.horizon; alignCharacter(world, body); }
  wake(body); wakeAround(world, body); if (body.kind === 'static') world.version++;
  return true;
}
/** Carries a kinematic body to a place over the next step, pushing and carrying what it meets. A move of more than `jump` metres puts it there with no speed, so it flings nothing. */
function moveTo(world, id, t, { jump = Infinity } = {}) {
  const body = bodyOf(world, id);
  if (!body) return false;
  if (body.kind !== 'kinematic') return setTransform(world, id, t);
  const { p, q } = poseFrom(body, t);
  if (hypot(p[0] - body.p[0], p[1] - body.p[1], p[2] - body.p[2]) > jump) { setTransform(world, id, t); body.v = [0, 0, 0]; body.w = [0, 0, 0]; body.driven = false; return true; }
  body.target = { p, q };
  return true;
}

const localTurn = b => b.hold ? b.hold.q || quatOf(b.hold) : b.q;
const turnOf = b => b.radial ? quatMul(b.horizon || b.q, localTurn(b)) : localTurn(b);
const placeOfBody = (b) => { const o = turn(b.R, b.offset); return { t: [b.p[0] - o[0], b.p[1] - o[1], b.p[2] - o[2]], r: [...turnOf(b)], s: [...b.scale] }; };
/** Where the thing now is, as a node has it: { t, r, s }. */
const placeOf = (world, id) => { const b = bodyOf(world, id); return b && placeOfBody(b); };
/** Where the thing now is, in nine numbers with the turn in degrees. */
function transformOf(world, id) {
  const b = bodyOf(world, id);
  if (!b) return null;
  const { t, s } = placeOfBody(b), { rx, ry, rz } = b.hold && !b.hold.q && !b.radial ? b.hold : eulerOf(matrixOf(turnOf(b)));
  return { px: t[0], py: t[1], pz: t[2], rx, ry, rz, sx: s[0], sy: s[1], sz: s[2] };
}
/** Turns a character to face a way, in radians about Y, where 0 is +Z. It disturbs nothing, so it can be done every step. */
function face(world, id, angle) { const b = bodyOf(world, id); if (!b?.hold) return false; b.hold = { q: [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)] }; return true; }

function setVelocity(world, id, v, w) { const b = bodyOf(world, id); if (!b || b.kind === 'static') return false; b.v = [...v]; if (w) b.w = [...w]; b.driven = false; if (b.character && dot(axis(b.R, 1), v) > 0) b.character.grounded = false; wake(b); return true; }
/** A push for the whole of the next step, in newtons. */
function applyForce(world, id, f) { const b = bodyOf(world, id); if (!b?.invMass) return false; for (let k = 0; k < 3; k++) b.force[k] += f[k]; wake(b); return true; }
/** A sudden knock, in newton seconds, through the middle or at a world point. */
function applyImpulse(world, id, j, at = null) {
  const b = bodyOf(world, id);
  if (!b) return false;
  if (b.character) { for (let k = 0; k < 3; k++) b.v[k] += j[k] / b.mass; if (dot(axis(b.R, 1), j) > 0) b.character.grounded = false; return true; }
  if (!b.invMass) return false;
  for (let k = 0; k < 3; k++) if (!b.lockMove[k]) b.v[k] += j[k] * b.invMass;
  if (at) {
    const r = [at[0] - b.p[0], at[1] - b.p[1], at[2] - b.p[2]], t = unturn(b.R, [r[1] * j[2] - r[2] * j[1], r[2] * j[0] - r[0] * j[2], r[0] * j[1] - r[1] * j[0]]);
    turn(b.R, t.map((x, k) => x * b.invInertia[k])).forEach((x, k) => { if (!b.lockTurn[k]) b.w[k] += x; });
  }
  wake(b);
  return true;
}
/** What a character is trying to do: a speed across the ground in metres a second, and whether to jump. Kept until changed; a jump is used once. */
function setCharacterInput(world, id, { move, jump } = {}) {
  const c = bodyOf(world, id)?.character;
  if (!c) return false;
  if (move) c.move = [move[0], 0, move.length > 2 ? move[2] : move[1]];
  if (jump !== undefined) c.wantsJump = !!jump;
  return true;
}

const unit = (d) => { const l = hypot(...d); return l > 0 && Number.isFinite(l) ? d.map((x) => x / l) : null; };
/** Which bodies a question is about: not the ones to ignore, nor triggers unless asked, nor a layer that `layer` passes through. */
const asked = (world, { ignore = [], triggers = false, layer = null }) => world.bodies.filter((b) => (!b.trigger || triggers) && !ignore.includes(b.id) && (layer === null || meets(world, b, { layer })));
/** The first thing along a ray: { id, distance, point, normal } or null. Rays that start inside something ignore it. */
function raycast(world, from, direction, max = 1000, options = {}) {
  const d = unit(direction);
  if (!d) return null;
  let best = null; const far = () => (best ? best.distance : max), passes = crosses(from, d, far);
  for (const b of asked(world, options)) {
    const x = boundsOfBody(b);
    if (!passes([x[0], x[1], x[2], 0, x[3], x[4], x[5]], 0)) continue;
    if (b.oneWay && dot(d, turn(b.R, b.oneWay)) >= 0) continue; // it is open from this side
    const hit = rayBody(b, from, d, far());
    if (hit && (!best || hit.t < best.distance)) best = { id: b.id, distance: hit.t, point: along(from, d, hit.t), normal: hit.n };
  }
  return best;
}
/** A shape standing somewhere, for sweep() and overlaps(). at: [x, y, z] or { t, r }. */
function stood(shape, at) {
  if (!shape || !(shape.type in RANK) || RANK[shape.type] > 1) throw unsure('Only a box, a sphere or a capsule can be tried out.');
  return { shape, p: Array.isArray(at) ? [...at] : at.t || [0, 0, 0], R: matrixOf(quatNorm((!Array.isArray(at) && at.r) || [0, 0, 0, 1])) };
}
/** The first thing a shape would meet if it were slid along, without turning: { id, distance, point, normal } or null. One that it starts inside is ignored. */
function sweep(world, shape, at, direction, max = 1000, options = {}) {
  const d = unit(direction), A = stood(shape, at);
  if (!d) return null;
  const x = boundsOfBody(A), size = [(x[3] - x[0]) / 2, (x[4] - x[1]) / 2, (x[5] - x[2]) / 2];
  let best = null; const far = () => (best ? best.distance : max), passes = crosses(A.p, d, far, size.map((e) => e + 1e-3));
  for (const b of asked(world, options)) {
    const y = boundsOfBody(b);
    if (!passes([y[0], y[1], y[2], 0, y[3], y[4], y[5]], 0)) continue;
    if (b.oneWay && dot(d, turn(b.R, b.oneWay)) >= 0) continue;
    const hit = castBody(A, b, d, far());
    if (hit && (!best || hit.t < best.distance)) best = { id: b.id, distance: hit.t, point: hit.p, normal: hit.n };
  }
  return best;
}
/** The names of everything a shape would be touching or inside if it stood somewhere. */
function overlaps(world, shape, at, options = {}) {
  const A = stood(shape, at), x = boundsOfBody(A);
  return asked(world, options).filter((b) => { const y = boundsOfBody(b); return x[0] <= y[3] && x[3] >= y[0] && x[1] <= y[4] && x[4] >= y[1] && x[2] <= y[5] && x[5] >= y[2] && collide(A, b, 0).some((c) => c.s <= 0); }).map((b) => b.id);
}

/** A copy of everything that changes. Mesh colliders never change, so they are shared rather than copied. */
function snapshot(world) {
  const bodies = world.bodies.map(({ shape, ...b }) => ({ ...structuredClone(b), shape }));
  const { meshes, bodies: _, ...rest } = world;
  return { ...structuredClone(rest), bodies, meshes: { ...meshes } };
}
/** Puts a world back exactly as it was. The snapshot can be used again. */
function restore(world, snap) {
  for (const k of Object.keys(world)) delete world[k];
  Object.assign(world, snapshot(snap));
  caches.delete(world);
  return world;
}

// ---- characters: a capsule that is slid along what it meets, in moves too short to pass through anything

// Of the worlds in range, the nearest surface wins. The centre is measured in the source body's own axes.
function fieldAt(world, p) {
  let best = Infinity, found = null;
  for (const body of lookup(world).sources) {
    const { r, g, reach, c } = body.pull, delta = sub(sub(p, body.p), turn(body.R, c)), d = hypot(...delta);
    const gap = Math.abs(d - r);
    if (d < EPS || d > r + reach || gap >= best) continue;
    best = gap; found = { up: delta.map(x => x / d), g: g * (hypot(...world.gravity) || 9.81), id: body.id };
  }
  return found;
}
function gravityAt(world, p) {
  const f = fieldAt(world, p);
  return f ? f.up.map(x => -x * f.g) : [...world.gravity];
}
// Transport the previous heading by the shortest turn. At the antipode use the character's right axis.
function alignCharacter(world, b) {
  const f = fieldAt(world, b.p);
  if (!f) {
    if (b.radial) { delete b.radial; delete b.horizon; b.q = [0, 0, 0, 1]; b.R = matrixOf(b.q); }
    return null;
  }
  const before = axis(b.R, 1), k = 1 + dot(before, f.up);
  const arc = k < EPS ? [...axis(b.R, 0), 0] : quatNorm([...cross(before, f.up), k]);
  b.q = quatNorm(quatMul(arc, b.q)); b.R = matrixOf(b.q); b.radial = true;
  return f;
}
// The collision capsule follows gravity at once. The visible character and camera turn together on a transfer.
function horizon(b, dt) {
  if (!b.radial) return;
  const from = b.horizon || b.q, d = from.reduce((sum, x, i) => sum + x * b.q[i], 0);
  const angle = Math.acos(Math.min(1, Math.abs(d))), step = 2.4 * dt;
  if (angle <= step) { b.horizon = [...b.q]; return; }
  const a = Math.sin(angle - step), z = Math.sin(step) * (d < 0 ? -1 : 1);
  b.horizon = quatNorm(from.map((x, i) => x * a + b.q[i] * z));
}
function moveCharacter(world, b, dt) {
  const field = alignCharacter(world, b);
  const hoped = hypot(b.v[0], b.v[1], b.v[2]) + hypot(...b.character.move) + 20, area = boundsOfBody(b, hoped * dt + b.character.stepHeight + 0.1);
  const others = world.bodies.filter((o) => { if (o === b || o.trigger || !meets(world, o, b) || passes(world, o, b)) return false; const x = boundsOfBody(o); return x[0] <= area[3] && x[3] >= area[0] && x[1] <= area[4] && x[4] >= area[1] && x[2] <= area[5] && x[5] >= area[2]; });
  if (!field) return walkCapsule(world, b, dt, others, world.gravity[1]);
  // Work in metres relative to the capsule. Mesh triangles stay in their own space, even on very large planets.
  const R = b.R, origin = b.p, local = o => {
    const rows = [0, 1, 2].flatMap(i => unturn(o.R, axis(R, i)));
    return { ...o, R: rows, p: unturn(R, sub(o.p, origin)), v: unturn(R, o.v), w: unturn(R, o.w), source: o };
  };
  const walker = local(b), nearby = others.map(local);
  const touched = walkCapsule(world, walker, dt, nearby, -field.g, R);
  b.p = along(origin, turn(R, walker.p), 1); b.v = turn(R, walker.v);
  b.character.normal = turn(R, b.character.normal);
  alignCharacter(world, b); horizon(b, dt);
  return touched;
}
function walkCapsule(world, b, dt, others, gravity, frame = null) {
  const c = b.character, { r, h } = b.shape, steep = Math.cos(c.maxSlope / DEG), g = gravity * b.gravityScale, begin = [...b.p];
  const touches = (margin) => others.flatMap((o) => collide(b, o, margin).map((k) => ({ o, p: k.p, n: [-k.n[0], -k.n[1], -k.n[2]], s: k.s })));
  const foot = () => b.p[1] - h - r, met = new Set();
  /** The top of whatever is just beyond a contact, if it is low enough to step on and flat enough to stand on. */
  const topOf = (k) => {
    const l = hypot(k.n[0], k.n[2]);
    if (l < 1e-6) return null;
    const from = [k.p[0] - k.n[0] / l * 0.02, foot() + c.stepHeight + 0.02, k.p[2] - k.n[2] / l * 0.02], hit = rayBody(k.o, from, [0, -1, 0], c.stepHeight + 0.05);
    return hit && hit.n[1] >= steep ? from[1] - hit.t : null;
  };
  const standable = (k) => k.n[1] >= steep || (k.n[1] > 0.05 && topOf(k) !== null);

  const under = c.ground === null ? null : frame ? others.find(o => o.id === c.ground) : lookup(world).byId.get(c.ground), carry = [0, 0, 0];
  if (c.grounded && under?.kind === 'kinematic') {
    const e = [b.p[0] - under.p[0], b.p[1] - under.p[1], b.p[2] - under.p[2]], w = under.w;
    carry[0] = under.v[0] + w[1] * e[2] - w[2] * e[1]; carry[1] = under.v[1]; carry[2] = under.v[2] + w[0] * e[1] - w[1] * e[0];
  }
  const was = c.grounded, rate = (was ? 80 : 25) * dt, dx = c.move[0] - b.v[0], dz = c.move[2] - b.v[2], change = hypot(dx, dz), part = change > rate ? rate / change : 1;
  b.v[0] += dx * part; b.v[2] += dz * part;
  const jumping = c.wantsJump && was && g < 0;
  c.wantsJump = false;
  let walking = was && !jumping, rise = 0;
  if (jumping) b.v[1] = Math.sqrt(2 * (frame ? (hypot(...world.gravity) || 9.81) * b.gravityScale : -g) * c.jump) + Math.max(0, carry[1]);
  else if (walking) b.v[1] = 0;
  if (!walking) { rise = b.v[1] * dt + g * dt * dt / 2; b.v[1] += g * dt; }
  const go = [(b.v[0] + carry[0]) * dt, walking ? carry[1] * dt : rise, (b.v[2] + carry[2]) * dt];
  const pieces = Math.min(512, Math.max(1, Math.ceil(hypot(...go) / (r * 0.5))));
  let ground = null;
  const land = (k) => { ground = k; if (b.v[1] < 0) b.v[1] = 0; };
  for (let i = 0; i < pieces; i++) {
    for (let k = 0; k < 3; k++) b.p[k] += go[k] / pieces;
    for (let turnNo = 0; turnNo < 8; turnNo++) {
      let k = null;
      for (const x of touches(0)) if (x.s < -1e-5 && (!k || x.s < k.s)) k = x;
      if (!k) break;
      met.add(k.o.id);
      if (standable(k) && (walking || b.v[1] <= 0)) { b.p[1] -= k.s / k.n[1]; land(k); if (go[1] < 0) go[1] = 0; continue; }
      if (walking) {
        const top = topOf(k);
        if (top !== null && top - foot() <= c.stepHeight + 1e-3) {
          const y = b.p[1];
          b.p[1] += Math.max(top - foot(), 0) + 1e-3;
          if (!touches(0).some((x) => x.s < -0.01)) continue;
          b.p[1] = y;
        }
      }
      let n = k.n, push = -k.s;
      const flat = hypot(n[0], n[2]);
      if (walking && n[1] > 0 && flat > 0.05) { n = [n[0] / flat, 0, n[2] / flat]; push /= flat; } // a steep slope is a wall to someone on foot
      for (let a = 0; a < 3; a++) b.p[a] += n[a] * push;
      const into = b.v[0] * n[0] + b.v[1] * n[1] + b.v[2] * n[2];
      if (into < 0) {
        if (k.o.invMass) { // lean on it: heavy things move slowly
          const share = Math.min(1, b.mass / (b.mass + 1 / k.o.invMass)), have = -(k.o.v[0] * n[0] + k.o.v[2] * n[2]), more = -into * share - have;
          if (more > 0 && frame) {
            const real = k.o.source, shove = turn(frame, [n[0], 0, n[2]]);
            for (let a = 0; a < 3; a++) if (!real.lockMove[a]) real.v[a] -= shove[a] * more;
            k.o.v = unturn(frame, real.v); wake(real);
          } else if (more > 0) { for (const a of [0, 2]) if (!k.o.lockMove[a]) k.o.v[a] -= n[a] * more; wake(k.o); }
        }
        for (let a = 0; a < 3; a++) b.v[a] -= n[a] * into;
      }
      const left = go[0] * n[0] + go[1] * n[1] + go[2] * n[2];
      if (left < 0) for (let a = 0; a < 3; a++) go[a] -= n[a] * left;
    }
  }
  if (touches(0).some((k) => k.s < -r * 0.5)) { b.p = [...begin]; b.v = [0, 0, 0]; } // squeezed: better to stay put than to pop out
  // Walking down a slope or a step: follow the ground, but only as far as a step.
  if (walking && !ground) {
    const y = b.p[1], most = c.stepHeight + 0.02;
    let gone = 0;
    for (let i = 0; i < 16 && gone < most; i++) {
      let free = most - gone;
      const stops = [];
      for (const k of touches(free + 0.01)) if (k.n[1] > 0.02) { const s = Math.max(k.s, 0) / k.n[1]; free = Math.min(free, s); if (k.s < 2e-3) stops.push(k); }
      const on = stops.find(standable);
      if (on) { ground = on; break; }
      if (free < 1e-4) break;
      b.p[1] -= free; gone += free;
    }
    if (!ground) { b.p[1] = y; walking = false; }
  } else if (!ground && b.v[1] <= 0) ground = touches(2e-3).find(standable) || null;
  c.grounded = !!ground; c.ground = ground ? ground.o.id : null; c.normal = ground ? [...ground.n] : [0, 1, 0];
  if (ground) met.add(ground.o.id);
  return met;
}

// ---- solving. Numbers for each moving thing and each contact sit in flat arrays while a step runs.

const SLOTS = 21; // v3 w3 moved3 turned3 invMass3 invInertia6
const P = 57; // three directions of [u3 ra×u3 rb×u3 Ia3 Ib3 mass], then gap, three pushes, first speed, most push, friction, bounce, fixed
let bodyData = new Float64Array(SLOTS * 64), pointData = new Float64Array(P * 256), ends = new Int32Array(512);

function relative(p, v, o, a, b) {
  return p[o] * (v[b] - v[a]) + p[o + 1] * (v[b + 1] - v[a + 1]) + p[o + 2] * (v[b + 2] - v[a + 2])
    + p[o + 6] * v[b + 3] + p[o + 7] * v[b + 4] + p[o + 8] * v[b + 5] - p[o + 3] * v[a + 3] - p[o + 4] * v[a + 4] - p[o + 5] * v[a + 5];
}
function push(p, v, o, a, b, j) {
  v[a] -= p[o] * j * v[a + 12]; v[a + 1] -= p[o + 1] * j * v[a + 13]; v[a + 2] -= p[o + 2] * j * v[a + 14];
  v[a + 3] -= p[o + 9] * j; v[a + 4] -= p[o + 10] * j; v[a + 5] -= p[o + 11] * j;
  v[b] += p[o] * j * v[b + 12]; v[b + 1] += p[o + 1] * j * v[b + 13]; v[b + 2] += p[o + 2] * j * v[b + 14];
  v[b + 3] += p[o + 12] * j; v[b + 4] += p[o + 13] * j; v[b + 5] += p[o + 14] * j;
}
function direction(o, a, b, x, y, z, ra, rb) {
  const p = pointData, v = bodyData;
  p[o] = x; p[o + 1] = y; p[o + 2] = z;
  const A = p[o + 3] = ra[1] * z - ra[2] * y, B = p[o + 4] = ra[2] * x - ra[0] * z, C = p[o + 5] = ra[0] * y - ra[1] * x;
  const D = p[o + 6] = rb[1] * z - rb[2] * y, E = p[o + 7] = rb[2] * x - rb[0] * z, F = p[o + 8] = rb[0] * y - rb[1] * x;
  let i = a + 15;
  p[o + 9] = v[i] * A + v[i + 1] * B + v[i + 2] * C; p[o + 10] = v[i + 1] * A + v[i + 3] * B + v[i + 4] * C; p[o + 11] = v[i + 2] * A + v[i + 4] * B + v[i + 5] * C;
  i = b + 15;
  p[o + 12] = v[i] * D + v[i + 1] * E + v[i + 2] * F; p[o + 13] = v[i + 1] * D + v[i + 3] * E + v[i + 4] * F; p[o + 14] = v[i + 2] * D + v[i + 4] * E + v[i + 5] * F;
  const k = x * x * (v[a + 12] + v[b + 12]) + y * y * (v[a + 13] + v[b + 13]) + z * z * (v[a + 14] + v[b + 14])
    + A * p[o + 9] + B * p[o + 10] + C * p[o + 11] + D * p[o + 12] + E * p[o + 13] + F * p[o + 14];
  p[o + 15] = k > 1e-12 ? 1 / k : 0;
}

function softness(hertz, h) {
  const omega = 2 * Math.PI * hertz, a1 = 20 + h * omega, a2 = h * omega * a1, a3 = 1 / (1 + a2);
  return { rate: omega / a1, mass: a2 * a3, give: a3 };
}

function solveContacts(count, h, firm, soft, fixed) {
  const p = pointData, v = bodyData;
  for (let i = 0; i < count; i++) {
    const o = i * P, a = ends[i * 2], b = ends[i * 2 + 1], s = p[o + 56] ? fixed : soft;
    const n1 = o + 16, n2 = o + 32, mu = p[o + 54] * p[o + 49];
    // Friction first, held to what the contact was carrying.
    let j1 = p[o + 50] - p[n1 + 15] * relative(p, v, n1, a, b), j2 = p[o + 51] - p[n2 + 15] * relative(p, v, n2, a, b);
    const l = hypot(j1, j2);
    if (l > mu) { const k = l > 0 ? mu / l : 0; j1 *= k; j2 *= k; }
    push(p, v, n1, a, b, j1 - p[o + 50]); push(p, v, n2, a, b, j2 - p[o + 51]); p[o + 50] = j1; p[o + 51] = j2;
    // The gap now, from how far both ends have come this step.
    const gap = p[o + 48] + p[o] * (v[b + 6] - v[a + 6]) + p[o + 1] * (v[b + 7] - v[a + 7]) + p[o + 2] * (v[b + 8] - v[a + 8])
      + p[o + 6] * v[b + 9] + p[o + 7] * v[b + 10] + p[o + 8] * v[b + 11] - p[o + 3] * v[a + 9] - p[o + 4] * v[a + 10] - p[o + 5] * v[a + 11];
    let bias = 0, mass = 1, give = 0;
    if (gap > 0) bias = gap / h;
    else if (firm) { bias = Math.max(s.rate * gap, -3); mass = s.mass; give = s.give; }
    const old = p[o + 49], j = Math.max(0, old - p[o + 15] * mass * (relative(p, v, o, a, b) + bias) - give * old);
    push(p, v, o, a, b, j - old); p[o + 49] = j;
    if (j > p[o + 53]) p[o + 53] = j;
  }
}

function tick(world, dt) {
  const events = [], { fixed, sources } = lookup(world), g = world.gravity;
  // Kinematic bodies: the speed that brings them to where they were asked to be.
  for (const b of world.bodies) if (b.kind === 'kinematic') {
    if (b.target) {
      const { p, q } = b.target, d = quatMul(q, [-b.q[0], -b.q[1], -b.q[2], b.q[3]]), side = d[3] < 0 ? -1 : 1, l = hypot(d[0], d[1], d[2]), angle = 2 * Math.atan2(l, Math.abs(d[3]));
      b.v = p.map((x, k) => (x - b.p[k]) / dt); b.w = l > 1e-9 ? [0, 1, 2].map((k) => d[k] / l * side * angle / dt) : [0, 0, 0];
      b.driven = true;
    } else if (b.driven) { b.v = [0, 0, 0]; b.w = [0, 0, 0]; b.driven = false; }
  }
  const met = [], places = new Map();
  for (const b of world.bodies) if (b.kind === 'character') {
    const from = [...b.p];
    for (const id of moveCharacter(world, b, dt)) met.push([b, id]);
    places.set(b, b.p);
    b.shown = b.v; b.v = b.p.map((x, k) => (x - from[k]) / dt); b.p = from; // the solver sees it as something moving at the speed it really went
  }

  // Pairs that are close enough to matter this step.
  const movers = [];
  for (const b of world.bodies) {
    if (b.kind === 'static') continue;
    const s = b.shape, size = s.type === 'parts' ? s.reach : s.type === 'box' ? hypot(...s.h) : s.type === 'mesh' ? hypot(...s.data.hi) + hypot(...s.data.lo) : s.r + (s.h || 0);
    const speed = hypot(b.v[0], b.v[1], b.v[2]), spin = hypot(b.w[0], b.w[1], b.w[2]);
    const reach = b.near ?? (b.asleep ? 0.01 : 0.01 + (speed + (b.invMass ? (sources.length ? hypot(...gravityAt(world, b.p)) : hypot(...g)) * Math.abs(b.gravityScale) * dt + hypot(...b.force) * b.invMass * dt : 0) + spin * size) * dt);
    movers.push({ b, reach, box: boundsOfBody(b, reach), active: b.kind === 'dynamic' ? !b.asleep : speed + spin > 1e-9 });
  }
  movers.sort((x, y) => x.box[0] - y.box[0] || x.b.n - y.b.n);
  const old = new Map(world.contacts.map((c) => [c.a * 67108864 + c.b, c])), contacts = [], inside = [];
  const consider = (x, y) => {
    const p = x.box, q = y.box;
    if (p[1] > q[4] || p[4] < q[1] || p[2] > q[5] || p[5] < q[2]) return;
    let A = x.b, B = y.b;
    if (A.n > B.n) [A, B] = [B, A];
    if (!meets(world, A, B) || passes(world, A, B)) return;
    if (A.trigger || B.trigger) {
      if (A.trigger && B.trigger) return;
      const [t, o] = A.trigger ? [A, B] : [B, A];
      if (collide(A, B, 0).some((c) => c.s <= 0)) inside.push([t, o]);
      return;
    }
    if (A.kind !== 'dynamic' && B.kind !== 'dynamic') return;
    const before = old.get(A.n * 67108864 + B.n);
    if (!x.active && !y.active) { if (before) contacts.push({ ...before, A, B }); return; }
    const found = collide(A, B, x.reach + (y.reach || 0));
    if (!found.length) return;
    const points = found.map(({ p: at, n, s }) => {
      const ra = [at[0] - A.p[0], at[1] - A.p[1], at[2] - A.p[2]], rb = [at[0] - B.p[0], at[1] - B.p[1], at[2] - B.p[2]];
      let j = 0, j1 = 0, j2 = 0;
      if (before) { // the same contact as last step carries its load over
        let best = 0.0025, same = null;
        for (const o of before.points) {
          const d = Math.min((o.ra[0] - ra[0]) ** 2 + (o.ra[1] - ra[1]) ** 2 + (o.ra[2] - ra[2]) ** 2, (o.rb[0] - rb[0]) ** 2 + (o.rb[1] - rb[1]) ** 2 + (o.rb[2] - rb[2]) ** 2);
          if (d < best && o.n[0] * n[0] + o.n[1] * n[1] + o.n[2] * n[2] > 0.95) { best = d; same = o; }
        }
        if (same) ({ j, j1, j2 } = same);
      }
      return { ra, rb, n, s, j, j1, j2 };
    });
    contacts.push({ a: A.n, b: B.n, A, B, points });
  };
  for (let i = 0; i < movers.length; i++) {
    const x = movers[i];
    for (let k = i + 1; k < movers.length && movers[k].box[0] <= x.box[3]; k++) consider(x, movers[k]);
    for (const y of fixed) { if (y.box[0] > x.box[3]) break; if (y.box[3] >= x.box[0]) consider(x, y); }
  }

  // Groups that touch fall asleep and wake together.
  const parent = new Map(world.bodies.map((b) => [b, b]));
  const root = (b) => { while (parent.get(b) !== b) { parent.set(b, parent.get(parent.get(b))); b = parent.get(b); } return b; };
  for (const c of contacts) {
    if (!c.points.some((p) => p.s <= TOUCH)) continue;
    if (c.A.invMass && c.B.invMass) parent.set(root(c.A), root(c.B));
    else { const other = c.A.invMass ? c.B : c.A, mine = c.A.invMass ? c.A : c.B; if (other.kind !== 'static' && hypot(...other.v) + hypot(...other.w) > 0.01) wake(mine); }
  }
  const lively = new Set(world.bodies.filter((b) => b.invMass && !b.asleep).map(root));
  for (const b of world.bodies) if (b.asleep && lively.has(root(b))) b.asleep = false;

  // Load the arrays. Slot 0 is the world itself, which never moves.
  const h = dt / SUBSTEPS, awake = [], slot = new Map();
  for (const b of world.bodies) if (b.kind !== 'static' && !(b.kind === 'dynamic' && b.asleep)) { slot.set(b, SLOTS * (awake.length + 1)); awake.push(b); }
  if (bodyData.length < SLOTS * (awake.length + 1)) bodyData = new Float64Array(SLOTS * (awake.length + 1) * 2);
  const v = bodyData; v.fill(0, 0, SLOTS);
  for (const b of awake) {
    const o = slot.get(b);
    v.fill(0, o, o + SLOTS);
    for (let k = 0; k < 3; k++) { v[o + k] = b.v[k]; v[o + 3 + k] = b.w[k]; v[o + 12 + k] = b.lockMove[k] ? 0 : b.invMass; }
    if (!b.invMass) continue;
    const R = b.R, I = b.invInertia, at = (i, j) => (b.lockTurn[i] || b.lockTurn[j] ? 0 : R[i * 3] * R[j * 3] * I[0] + R[i * 3 + 1] * R[j * 3 + 1] * I[1] + R[i * 3 + 2] * R[j * 3 + 2] * I[2]);
    v[o + 15] = at(0, 0); v[o + 16] = at(0, 1); v[o + 17] = at(0, 2); v[o + 18] = at(1, 1); v[o + 19] = at(1, 2); v[o + 20] = at(2, 2);
  }
  let count = 0; const live = [];
  for (const c of contacts) if ((c.A.invMass && slot.has(c.A)) || (c.B.invMass && slot.has(c.B))) { live.push(c); count += c.points.length; }
  if (pointData.length < P * count) { pointData = new Float64Array(P * count * 2); ends = new Int32Array(count * 4); }
  const p = pointData; let i = 0;
  for (const c of live) {
    const a = slot.get(c.A) || 0, b = slot.get(c.B) || 0, mu = Math.sqrt(c.A.friction * c.B.friction), bounce = Math.max(c.A.bounce, c.B.bounce);
    for (const k of c.points) {
      const o = i * P, [x, y, z] = k.n, m = hypot(x, z), tx = m > 0.5 ? z / m : 0, tz = m > 0.5 ? -x / m : 0;
      // Two directions along the surface, chosen the same way every step.
      let u = [tx, 0, tz];
      if (m <= 0.5) { const q = hypot(y, z); u = [0, z / q, -y / q]; }
      ends[i * 2] = a; ends[i * 2 + 1] = b;
      direction(o, a, b, x, y, z, k.ra, k.rb); direction(o + 16, a, b, u[0], u[1], u[2], k.ra, k.rb);
      direction(o + 32, a, b, y * u[2] - z * u[1], z * u[0] - x * u[2], x * u[1] - y * u[0], k.ra, k.rb);
      p[o + 48] = k.s; p[o + 49] = k.j; p[o + 50] = k.j1; p[o + 51] = k.j2; p[o + 52] = relative(p, v, o, a, b); p[o + 53] = 0; p[o + 54] = mu; p[o + 55] = bounce;
      p[o + 56] = c.A.invMass && c.B.invMass ? 0 : 1;
      i++;
    }
  }

  const hertz = Math.min(30, 0.25 / h), soft = softness(hertz, h), hard = softness(hertz * 2, h);
  for (let sub = 0; sub < SUBSTEPS; sub++) {
    for (let n = 0; n < awake.length; n++) {
      const b = awake[n], o = SLOTS * (n + 1);
      if (!b.invMass) continue;
      const gravity = sources.length ? gravityAt(world, b.p) : g;
      const slow = 1 / (1 + (b.damping ? b.damping[0] : 0.01) * h), slower = 1 / (1 + (b.damping ? b.damping[1] : 0.3) * h);
      for (let k = 0; k < 3; k++) { if (!b.lockMove[k]) v[o + k] = (v[o + k] + (gravity[k] * b.gravityScale + b.force[k] * b.invMass) * h) * slow; else v[o + k] = 0; v[o + 3 + k] *= b.lockTurn[k] ? 0 : slower; }
    }
    for (let n = 0; n < count; n++) { const o = n * P, a = ends[n * 2], b = ends[n * 2 + 1]; push(p, v, o, a, b, p[o + 49]); push(p, v, o + 16, a, b, p[o + 50]); push(p, v, o + 32, a, b, p[o + 51]); }
    solveContacts(count, h, true, soft, hard);
    for (let n = 0; n < awake.length; n++) {
      const b = awake[n], o = SLOTS * (n + 1);
      if (b.invMass) { const spin = hypot(v[o + 3], v[o + 4], v[o + 5]), most = MOST_TURN / dt; if (spin > most) for (let k = 3; k < 6; k++) v[o + k] *= most / spin; }
      for (let k = 0; k < 6; k++) v[o + 6 + k] += v[o + k] * h;
    }
    solveContacts(count, h, false, soft, hard);
  }
  for (let n = 0; n < count; n++) {
    const o = n * P, a = ends[n * 2], b = ends[n * 2 + 1];
    if (!p[o + 55] || p[o + 52] > -0.5 || !p[o + 53]) continue;
    const was = p[o + 49], j = Math.max(0, was - p[o + 15] * (relative(p, v, o, a, b) + p[o + 55] * p[o + 52]));
    push(p, v, o, a, b, j - was); p[o + 49] = j;
  }

  // Back to the bodies.
  for (const b of awake) {
    const o = slot.get(b);
    if (b.kind === 'character') { b.p = places.get(b); b.v = b.shown; delete b.shown; continue; }
    if (b.target) { b.p = b.target.p; b.q = b.target.q; b.R = matrixOf(b.q); b.target = null; continue; }
    const w = [v[o + 9], v[o + 10], v[o + 11]], angle = hypot(...w);
    const by = [v[o + 6], v[o + 7], v[o + 8]], far = hypot(...by), core = b.shape.type === 'parts' ? b.shape.core : b.shape.type === 'box' ? Math.min(...b.shape.h) : b.shape.r || 0;
    if (b.invMass && far > core * 0.5) { // a last guard for fast tumbling things: the middle may not cross a still surface
      const d = by.map((x) => x / far); let stop = far;
      for (const y of fixed) { if (y.b.trigger || !meets(world, y.b, b) || passes(world, y.b, b)) continue; const hit = rayBody(y.b, b.p, d, far); if (hit) stop = Math.min(stop, Math.max(0, hit.t - core * 0.5)); }
      for (let k = 0; k < 3; k++) by[k] = d[k] * stop;
    }
    b.p = [b.p[0] + by[0], b.p[1] + by[1], b.p[2] + by[2]];
    if (angle > 1e-12) { const s = Math.sin(angle / 2) / angle; b.q = quatNorm(quatMul([w[0] * s, w[1] * s, w[2] * s, Math.cos(angle / 2)], b.q)); b.R = matrixOf(b.q); }
    b.force = [0, 0, 0];
    if (b.kind !== 'dynamic') continue;
    b.v = [v[o], v[o + 1], v[o + 2]]; b.w = [v[o + 3], v[o + 4], v[o + 5]];
    b.still = hypot(...b.v) < SLEEP_SPEED && hypot(...b.w) < SLEEP_SPEED * 2 ? b.still + dt : 0;
  }
  const knocks = new Map(); i = 0;
  for (const c of live) {
    let speed = 0, hit = false, best = null;
    for (const k of c.points) {
      const o = i++ * P;
      k.j = p[o + 49]; k.j1 = p[o + 50]; k.j2 = p[o + 51];
      if (p[o + 53] > 0) hit = true;
      if (!best || k.s < best.s) best = k;
      speed = Math.max(speed, -p[o + 52]);
    }
    knocks.set(c, { speed, hit, best });
  }
  const rest = new Map();
  for (const b of world.bodies) if (b.invMass && !b.asleep) { const r = root(b); rest.set(r, Math.min(rest.get(r) ?? Infinity, b.still)); }
  for (const b of world.bodies) if (b.invMass && !b.asleep && rest.get(root(b)) >= SLEEP_AFTER) { b.asleep = true; b.v = [0, 0, 0]; b.w = [0, 0, 0]; }

  // Who started and stopped touching.
  const now = [], names = new Set(), before = new Set(world.touching.map((t) => `${t.kind}|${t.a}|${t.b}`));
  const note = (kind, a, b, more) => {
    const key = `${kind}|${a}|${b}`;
    if (names.has(key)) return;
    names.add(key); now.push({ kind, a, b });
    if (before.has(key)) { if (world.stay) events.push({ type: kind === 'trigger' ? 'trigger-stay' : 'collision-stay', a, b }); } else events.push({ type: kind === 'trigger' ? 'trigger-enter' : 'collision', a, b, ...more() });
  };
  for (const [t, o] of inside) note('trigger', t.id, o.id, () => ({}));
  for (const c of contacts) {
    const k = knocks.get(c), key = `solid|${c.A.id}|${c.B.id}`, near = Math.min(...c.points.map((x) => x.s));
    if (!(k?.hit || near <= (before.has(key) ? 2 * TOUCH : 0.001))) continue;
    if (c.A.kind === 'character' || c.B.kind === 'character') continue; // told below, by the character itself
    note('solid', c.A.id, c.B.id, () => { const at = k?.best || c.points[0]; return { point: at.ra.map((x, n) => x + c.A.p[n]), normal: [...at.n], speed: k?.speed || 0 }; });
  }
  for (const [b, id] of met) if (!names.has(`solid|${id}|${b.id}`)) note('solid', b.id, id, () => ({ point: [...b.p], normal: [0, -1, 0], speed: 0 }));
  for (const t of world.touching) if (!names.has(`${t.kind}|${t.a}|${t.b}`)) events.push({ type: t.kind === 'trigger' ? 'trigger-exit' : 'collision-end', a: t.a, b: t.b });
  world.touching = now;
  world.contacts = contacts.map(({ a, b, points }) => ({ a, b, points }));
  world.time += dt;
  return events;
}

/**
 * Moves the world on and returns what happened, in order. Steps longer than a sixtieth are split, so a long wait cannot upset it.
 * In a trigger event `a` is the trigger. In a collision, `normal` points from a to b and `speed` is how hard they met.
 */
function step(world, dt = STEP) {
  if (!(dt > 0)) return [];
  const parts = Math.max(1, Math.ceil(dt / STEP - 1e-6)), events = [];
  for (let i = 0; i < parts; i++) events.push(...tick(world, dt / parts));
  return events;
}
/**
 * For a game loop: moves the world on by the real time gone by, in steps of exactly a sixtieth, and keeps what is over in
 * world.left. each(dt) is called before every step, which is where a character is told what to do. After a long wait at
 * most `most` steps are taken and the rest is dropped.
 */
function advance(world, seconds, { each = null, most = 5 } = {}) {
  const events = [];
  world.left += Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  let n = 0;
  for (; world.left >= STEP - 1e-9 && n < most; n++) { if (each) each(STEP); events.push(...step(world, STEP)); world.left = Math.max(0, world.left - STEP); }
  if (world.left >= STEP) world.left = 0;
  return events;
}

// ---- shapes, and fitting one round a model

const shapes = {
  box: (x, y = x, z = x) => ({ type: 'box', h: [x / 2, y / 2, z / 2] }),
  sphere: (r) => ({ type: 'sphere', r }),
  /** height is the whole of it, round ends and all. */
  capsule: (r, height) => ({ type: 'capsule', r, h: Math.max(height / 2 - r, 0) }),
  /** positions: three numbers a corner. indices: three a triangle, or left out when the corners are already in threes. */
  mesh(positions, indices = null, scale = [1, 1, 1], { precise = false } = {}) {
    const points = [], tris = [], flip = scale[0] * scale[1] * scale[2] < 0, n = indices ? indices.length : positions.length / 3;
    for (let i = 0; i < positions.length; i += 3) points.push([positions[i] * scale[0], positions[i + 1] * scale[1], positions[i + 2] * scale[2]]);
    for (let i = 0; i + 2 < n; i += 3) { const [a, b, c] = indices ? [indices[i], indices[i + 1], indices[i + 2]] : [i, i + 1, i + 2]; tris.push(flip ? [a, c, b] : [a, b, c]); }
    return { type: 'mesh', data: buildMesh(points, tris, precise) };
  },
  /** One body of several boxes, balls and capsules, for things that fall: a car, a table. list: { shape, p }, p from the thing's own middle.
   *  Give the shape's `middle` to addBody as its offset: it is where the weight is. */
  parts(list) {
    if (!list.length || list.some((x) => !(RANK[x.shape?.type] < 2))) throw unsure('Parts are boxes, spheres and capsules.');
    const size = list.map(({ shape: s }) => s.type === 'box' ? 8 * s.h[0] * s.h[1] * s.h[2] : Math.PI * s.r * s.r * (2 * (s.h || 0) + 4 / 3 * s.r)), all = size.reduce((a, b) => a + b, 0), middle = [0, 1, 2].map((k) => list.reduce((a, x, i) => a + x.p[k] * size[i], 0) / all), spread = [0, 0, 0]; let reach = 0;
    const own = list.map(({ shape, p }, i) => { const q = sub(p, middle), I = massOf(shape, 1).invInertia, d = dot(q, q); for (let k = 0; k < 3; k++) spread[k] += (1 / I[k] + d - q[k] * q[k]) * size[i] / all; reach = Math.max(reach, hypot(...q) + (shape.type === 'box' ? hypot(...shape.h) : shape.r + (shape.h || 0))); return { shape, p: q }; });
    return { type: 'parts', list: own, middle, spread, reach, core: Math.max(...list.map(({ shape: s }) => s.type === 'box' ? Math.min(...s.h) : s.r)) };
  }
};
/** A shape round some geometry: { shape, offset } for addBody. type: box | sphere | capsule | mesh. */
function fit({ positions, indices = null }, type = 'box', scale = [1, 1, 1]) {
  if (type === 'mesh') return { shape: shapes.mesh(positions, indices, scale), offset: [0, 0, 0] };
  if (!(RANK[type] < 2)) throw unsure(`There is no shape called ${type}. Use box, sphere, capsule or mesh.`);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) { const k = i % 3; if (positions[i] < lo[k]) lo[k] = positions[i]; if (positions[i] > hi[k]) hi[k] = positions[i]; }
  if (!positions.length) { lo.fill(0); hi.fill(0); }
  const S = scale.map((x) => Math.max(Math.abs(x), 1e-6)), size = hi.map((x, k) => Math.max(x - lo[k], 0.001)), offset = hi.map((x, k) => (x + lo[k]) / 2 * scale[k]);
  if (type === 'sphere') return { shape: shapes.sphere(Math.max(...size) / 2 * Math.max(...S)), offset };
  if (type === 'capsule') { const tall = size[1] * S[1]; return { shape: shapes.capsule(Math.min(Math.max(size[0], size[2]) / 2 * Math.max(S[0], S[2]), tall / 2), tall), offset }; }
  return { shape: { type: 'box', h: size.map((x, k) => Math.max(x * S[k] / 2, 0.0005)) }, offset };
}

/** A matrix as a place, a turn and a size. A lean, from uneven sizes above a turned node, is left out. */
function partsOfMatrix(m) {
  const s = [0, 4, 8].map((c) => hypot(m[c], m[c + 1], m[c + 2]) || 1e-9); if (M.det3(m) < 0) s[0] = -s[0];
  const a = (r, c) => m[c * 4 + r] / s[c], k = a(0, 0) + a(1, 1) + a(2, 2); let q;
  if (k > 0) { const w = Math.sqrt(k + 1) * 2; q = [(a(2, 1) - a(1, 2)) / w, (a(0, 2) - a(2, 0)) / w, (a(1, 0) - a(0, 1)) / w, w / 4]; }
  else { const i = a(0, 0) > a(1, 1) ? (a(0, 0) > a(2, 2) ? 0 : 2) : a(1, 1) > a(2, 2) ? 1 : 2, j = (i + 1) % 3, l = (i + 2) % 3, w = Math.sqrt(Math.max(1e-12, 1 + a(i, i) - a(j, j) - a(l, l))) * 2; q = [0, 0, 0, (a(l, j) - a(j, l)) / w]; q[i] = w / 4; q[j] = (a(j, i) + a(i, j)) / w; q[l] = (a(l, i) + a(i, l)) / w; }
  return { t: [m[12], m[13], m[14]], r: quatNorm(q), s };
}
/** Nodes added or taken away a moment ago may still be waiting to be put in their places. */
const settled = (engine) => { if (engine.arrange && !engine.busy) engine.arrange(); };
/**
 * Gives a node of the model open in an engine a body, where it stands now. The shape is fitted to its mesh unless
 * `shape` is one already made. Its name in the world is `id`, or else what it was asked for by.
 */
function addNode(world, engine, target, { id = target, shape, kind = 'static', offset, ...rest } = {}) {
  settled(engine); const { model, world: places } = engine.flat, node = findIn(model.nodes, target, 'node'), { t, r, s } = partsOfMatrix(places[node]), type = shape || (kind === 'character' ? 'capsule' : 'box');
  let made = typeof type === 'object' ? { shape: type, offset: [0, 0, 0] } : null;
  if (!made) {
    const positions = [], indices = [], prims = model.meshes[model.nodes[node].mesh]?.prims;
    if (!prims) throw unsure(`${target} has no mesh to fit a shape to. Send a shape of its own.`);
    for (const p of prims) { const at = positions.length / 3; for (const x of p.pos) positions.push(x); for (const i of p.idx) indices.push(i + at); }
    made = fit({ positions, indices }, type, s);
  }
  return addBody(world, { ...rest, id, kind, node, ...made, ...(offset ? { offset } : {}), p: t, q: r, scale: s });
}
const drawn = new WeakMap();
/** Puts the nodes that have bodies where the bodies are now. Only what has moved since the last time is sent. Still ones are left alone. */
function show(world, engine) {
  const had = drawn.get(engine) || new Map(); drawn.set(engine, had); let n = 0;
  settled(engine); const { model } = engine.flat; if (had.model !== model) { had.clear(); had.model = model; }
  for (const b of world.bodies) {
    if (b.node === null || b.kind === 'static' || !model.nodes[b.node] || model.nodes[b.node].gone) continue;
    const { t, r, s } = placeOfBody(b), up = model.nodes[b.node].parent, above = up >= 0 ? engine.flat.world[up] : null, at = M.trs(t, r, s), sign = [...at, ...(above || [])].join();
    if (had.get(b.node) === sign) continue;
    engine.setTransform(b.node, above ? M.mul(M.inv(above), at) : at); had.set(b.node, sign); n++;
  }
  return n;
}
/** Lines round a body, six numbers each in the world, for engine.overlay. most: how many edges of a mesh to give. */
function outline(b, most = 6000) {
  if (b.shape.type === 'parts') return piecesOf(b).flatMap((x) => outline(x, most));
  const out = [], s = b.shape, at = (p) => V.add(turn(b.R, p), b.p), line = (p, q) => out.push(...at(p), ...at(q));
  const arc = (f, from = 0, to = 1) => { for (let i = 0; i < 32; i++) { const [x, y] = [i, i + 1].map((k) => (from + (to - from) * k / 32) * Math.PI * 2); line(f(Math.cos(x), Math.sin(x)), f(Math.cos(y), Math.sin(y))); } };
  if (s.type === 'box') { const [x, y, z] = s.h; for (const i of [-1, 1]) for (const j of [-1, 1]) { line([-x, y * i, z * j], [x, y * i, z * j]); line([x * i, -y, z * j], [x * i, y, z * j]); line([x * i, y * j, -z], [x * i, y * j, z]); } }
  else if (s.type === 'mesh') { const { v, tri } = s.data, seen = new Set(), p = (i) => v.slice(i * 3, i * 3 + 3); for (let t = 0; t < tri.length && seen.size < most; t++) { const i = tri[t], j = tri[t % 3 === 2 ? t - 2 : t + 1], key = i < j ? `${i}_${j}` : `${j}_${i}`; if (!seen.has(key)) { seen.add(key); line(p(i), p(j)); } } }
  else {
    const { r, h = 0 } = s;
    for (const y of h ? [h, -h] : [0]) arc((c, d) => [c * r, y, d * r]);
    for (const f of [(x, y) => [x, y, 0], (x, y) => [0, y, x]]) { arc((c, d) => f(c * r, d * r + h), 0, 0.5); arc((c, d) => f(c * r, d * r - h), 0.5, 1); if (h) for (const x of [r, -r]) line(f(x, h), f(x, -h)); }
  }
  return out;
}

// ---- somebody to steer: walking, turning to face, and where the camera stands for each of the three ways of seeing them

const FULL = Math.PI * 2, around = (a) => { const x = (a + Math.PI) % FULL; return (x < 0 ? x + FULL : x) - Math.PI; };
/**
 * One step of steering. x is right and y is forwards, -1 to 1, as the camera sees it. heading: the camera's turn. facing:
 * which way the character looks now. walk: a speed to add, in the world. Angles are radians. Returns { move, facing }.
 */
function steer({ x = 0, y = 0, sprint = false, heading = 0, facing = 0, speed = 5, sprintSpeed = 8, view = 'third', turnToFace = true, turnSpeed = 4 * Math.PI, walk = null, dt = STEP }) {
  const c = Math.cos(heading), s = Math.sin(heading), pace = (sprint ? Math.max(speed, sprintSpeed) : speed) / Math.max(1, hypot(x, y)), [wx, , wz] = walk || [0, 0, 0];
  const move = [(x * c - y * s) * pace + wx, 0, (-y * c - x * s) * pace + wz], first = view === 'first';
  const wanted = first ? heading + Math.PI : turnToFace && hypot(move[0], move[2]) > 0.05 ? Math.atan2(move[0], move[2]) : null; // the front of a model is +Z
  if (wanted !== null) { const off = around(wanted - facing), most = turnSpeed * dt; facing = around(facing + (first ? off : clamp(off, -most, most))); }
  return { move, facing };
}
/** How far behind `at` a camera may stand before something solid is in the way. Things that move about are not in the way, or a ball rolling past would jolt the picture. */
function roomBehind(world, id, at, back, far) {
  const hit = raycast(world, at, back, far + 0.3, { ignore: [id, ...world.bodies.filter((b) => b.kind === 'dynamic' || b.kind === 'character').map((b) => b.id)] });
  return hit ? Math.max(0.3, Math.min(far, hit.distance - 0.3)) : far;
}
const VIEWS = { third: { pitch: 0.35, distance: 6 }, first: { pitch: 0, distance: 1 }, top: { pitch: Math.PI / 3, distance: 12 } };
/**
 * Steers a character body and says where its camera stands. view: third | first | top. Call step(input) before each
 * physics step, and camera(seconds) once a frame. input: { x, y, sprint, jump, walk }.
 */
function controller(world, id, { view = 'third', yaw, pitch, distance, speed, sprintSpeed = 8, turnToFace = true, turnSpeed, aim = 0.7, eyes = 0.9, nearest = 1.5, furthest } = {}) {
  if (!VIEWS[view]) throw unsure(`There is no view called ${view}. Use third, first or top.`);
  const first = bodyOf(world, id); if (!first?.character) throw unsure(`There is no character called ${id}.`);
  alignCharacter(world, first);
  const f = turn(matrixOf(localTurn(first)), [0, 0, 1]);
  const me = {
    id, view: null, yaw: 0, pitch: 0, distance: 0, facing: Math.atan2(f[0], f[2]),
    setView(name, how = {}) {
      if (!VIEWS[name]) throw unsure(`There is no view called ${name}. Use third, first or top.`);
      me.view = name; me.yaw = how.yaw ?? (name === 'top' ? 0 : around(me.facing + Math.PI)); me.pitch = how.pitch ?? VIEWS[name].pitch; me.distance = how.distance ?? VIEWS[name].distance; at = room = null;
    },
    /** Turns the view, in radians. From above it only turns round. */
    look(across, up = 0) { me.yaw = around(me.yaw + across); if (me.view !== 'top') me.pitch = clamp(me.pitch + up, -1.55, 1.55); },
    zoom(by) { if (me.view !== 'first') me.distance = clamp(me.distance * by, nearest, furthest ?? (me.view === 'top' ? 200 : 40)); },
    step({ x = 0, y = 0, sprint = false, jump = false, walk = null } = {}) {
      const b = bodyOf(world, id); if (!b) return false;
      const to = steer({ x, y, sprint, walk, heading: me.yaw, facing: me.facing, speed: speed ?? b.character.speed, sprintSpeed, view: me.view, turnToFace, ...(turnSpeed ? { turnSpeed } : {}) });
      me.facing = to.facing; face(world, id, to.facing); return setCharacterInput(world, id, { move: to.move, ...(jump ? { jump } : {}) });
    },
    /** { position, target } for engine.setCamera(), or null when the character has gone. */
    camera(seconds = 0) {
      const b = bodyOf(world, id); if (!b) return null;
      const basis = b.horizon ? matrixOf(b.horizon) : b.R, vertical = axis(basis, 1), { r, h } = b.shape, up = k => along(b.p, vertical, (h + r) * (2 * k - 1)), c = Math.cos(me.pitch);
      const back = turn(basis, [c * Math.sin(me.yaw), Math.sin(me.pitch), c * Math.cos(me.yaw)]), roll = b.radial ? { up: vertical } : {};
      if (me.view === 'first') { const eye = up(eyes); return { position: eye, target: sub(eye, back), ...roll }; }
      const to = up(aim), k = seconds ? 1 - Math.exp(-seconds / 0.08) : 1; at = at ? at.map((x, i) => x + (to[i] - x) * k) : to;
      // In at once, so nothing is ever seen from inside a wall, and out again gently.
      const free = me.view === 'top' ? me.distance : roomBehind(world, id, at, back, me.distance); room = room === null || free <= room || me.view === 'top' ? free : room + (free - room) * (1 - Math.exp(-seconds / 0.25));
      return { position: along(at, back, room), target: [...at], ...roll };
    }
  };
  let at = null, room = null;
  me.setView(view, { yaw, pitch, distance });
  return me;
}

return { STEP, createWorld, gravityAt, addBody, setKind, addNode, removeBody, bodyOf, step, advance, show, setTransform, moveTo, placeOf, transformOf, face, setVelocity, applyForce, applyImpulse, setCharacterInput, wake, raycast, sweep, overlaps, snapshot, restore, shapes, fit, outline, steer, roomBehind, controller, collide, rayBody, buildMesh, boundsOfBody, eulerOf };
})();
