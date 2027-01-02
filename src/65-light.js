// ---- worlds and lamps, made in code
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const boxes = [[[-.75, .55, .55], .52, .34, [1, .97, .92], 7], [[.95, .22, .15], .18, .62, [.82, .9, 1], 5], [[.1, .35, -1], .7, .16, [.9, .95, 1], 4], [[0, 1, .05], .6, .6, [1, 1, 1], 2.6]].map(([d, w, h, c, k]) => { const n = V.norm(d), x = V.norm(V.cross(Math.abs(n[1]) > .9 ? [0, 0, 1] : [0, 1, 0], n)), y = V.cross(n, x); return { n, x, y, w, h, c, k }; });
const SKIES = {
  studio(d) { let c = mix3([.07, .07, .08], [.30, .31, .33], smooth(-.6, .9, d[1])); for (const b of boxes) { const z = V.dot(d, b.n); if (z < .1) continue; const x = Math.abs(V.dot(d, b.x) / z) / b.w, y = Math.abs(V.dot(d, b.y) / z) / b.h, k = (1 - smooth(.86, 1, x)) * (1 - smooth(.86, 1, y)) * b.k * .7; c = [c[0] + b.c[0] * k, c[1] + b.c[1] * k, c[2] + b.c[2] * k]; } return c; },
  sky(d) { const y = d[1]; if (y < 0) return mix3([.42, .41, .38], [.20, .19, .17], smooth(0, .35, -y)); return mix3([.95, 1.0, 1.05], [.20, .42, .85], Math.pow(smooth(-.05, .9, y), .55)); },
  kitchen(d) { // the room of the doughnut render test: a barred window on the left, a strip light, warm lamps far off, seen from the middle of the table
    const o = [0, 3, 0], panel = (c, w, h, up, aim) => { const n = V.norm(V.sub(aim, c)), x = V.norm(V.cross(up, n)), y = V.cross(n, x), k = V.dot(d, n); if (k > -1e-4) return null; const t = V.dot(V.sub(c, o), n) / k; if (t < 0) return null; const p = V.sub(V.add(o, V.mul(d, t)), c), q = [V.dot(p, x) / w, V.dot(p, y) / h]; return Math.abs(q[0]) > 1 || Math.abs(q[1]) > 1 ? null : q; };
    let q = panel([-12.1, 85.5, -46.2], 9, 52, [.25, 1, 0], [0, 3, 0]); if (q) { const e = (1 - smooth(.8, 1, Math.abs(q[0]))) * (1 - smooth(.93, 1, Math.abs(q[1]))) * 13 * (.75 + .25 * Math.exp(-q[0] * q[0] * 3)); return [1.08 * e, e, .88 * e]; }
    q = panel([-104, 70, -58], 50, 46, [0, 1, 0], [0, 8, 0]); if (q) { const y = q[1] * .5 + .5, bar = smooth(.04, .055, Math.abs(q[0])) * smooth(.045, .062, Math.abs(Math.abs(q[1] - .02) - .34)) * (1 - smooth(.965, 1, Math.abs(q[0]))) * (1 - smooth(.955, 1, Math.abs(q[1]))), g = smooth(.20, .32, y + .05 * Math.sin(q[0] * 7) + .03 * Math.sin(q[0] * 17 + 2)), k = bar * 21 * (.82 + .18 * Math.sin(q[0] * 1.7 + 1)) * (.2 + .8 * g), s = mix3([1.06, 1, .93], [.80, .93, 1.12], smooth(.25, 1, y)), f = mix3([.8, .95, .7], [1, 1, 1], g); return s.map((v, i) => v * f[i] * k + .05); }
    const lo = [-170, -76, -210], hi = [190, 165, 190], T = d.map((v, i) => Math.abs(v) < 1e-9 ? 1e9 : ((v > 0 ? hi[i] : lo[i]) - o[i]) / v), t = Math.min(...T), p = V.add(o, V.mul(d, t)), r = V.sub(p, [-104, 70, -58]), g = 1 / (1 + V.dot(r, r) / 9000), rnd = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); }; let c;
    if (t === T[1]) c = d[1] > 0 ? V.mul([.50, .49, .47], .25 + 1.6 * g) : V.mul([.13, .09, .06], .3 + 1.2 * g);
    else { c = V.mul([.40, .39, .37], (.20 + 1.35 * g) * (.55 + .7 * smooth(-70, 150, p[1])));
      if (t === T[2] && d[2] < 0) { c = [c[0] * .62, c[1] * .72, c[2] * .74]; const sh = p[0] > 20 && p[0] < 150, yy = (p[1] + 20) / 34, fy = yy - Math.floor(yy); if (sh && yy > 0 && yy < 3.1 && fy < .1) c = V.mul(c, .35); const k = rnd(Math.floor(p[0] / 9), Math.floor(yy)); if (sh && yy > 0 && yy < 3 && fy > .12 && fy < .35 + .45 * k && k > .35) c = [.32, .20, .12].map((v, i) => v * (.4 + k) * (.3 + 1.6 * g) * (k > .7 ? [.6, 1.2, 1.4][i] : 1)); for (let i = 0; i < 3; i++) { const l = Math.hypot(p[0] + 40 - i * 62, p[1] - 34 - 7 * (i % 2)), a = 5.5 * (1 - smooth(5.5, 6.5, l)), b = .10 * Math.exp(-l * l / 900); c = [c[0] + a + b, c[1] + .55 * a + .6 * b, c[2] + .22 * a + .3 * b]; } }
      if (t === T[0] && d[0] > 0) { const e = (1 - smooth(70, 95, Math.abs(p[2] + 5))) * (1 - smooth(55, 75, Math.abs(p[1] - 45))) * 1.5; c = [c[0] + e, c[1] + .97 * e, c[2] + .92 * e]; } if (t === T[2] && d[2] > 0) c = [c[0] * 1.15, c[1] * 1.08, c[2]]; }
    return V.mul(c, 1.05); },
  sunset(d) { const y = d[1], w = Math.pow(Math.max(0, V.dot(d, V.norm([.6, .1, -.8]))), 5); if (y < 0) return mix3([.24, .16, .15], [.07, .06, .07], smooth(0, .3, -y)); const c = mix3([1.0, .45, .22], [.10, .13, .30], Math.pow(smooth(0, .8, y), .5)); return [c[0] + 1.6 * w, c[1] + .65 * w, c[2] + .18 * w]; }
};
// A painted cloudscape: high sheets that run away to the horizon and a bank of heaped clouds along it, in a few flat tones with a dithered edge.
// It is an ordinary world picture, so it lights the model as well and every style can draw it. w: cover, storm, night (0 to 1), sun (towards it), drift (seconds of wind), top and horizon (linear colours).
const cloudsOf = w => { const n = (v, d) => clamp(isFinite(v) && v != null ? +v : d, 0, 1), col = (v, d) => Array.isArray(v) && v.length >= 3 && v.every(isFinite) ? v.slice(0, 3).map(x => clamp(x, 0, 100)) : d, sun = Array.isArray(w.sun) && w.sun.length >= 3 && w.sun.every(isFinite) && V.len(w.sun) > 1e-6 ? V.norm(w.sun) : V.norm([.5, .8, .42]), night = n(w.night, 0), warm = Math.max(0, 1 - Math.abs(sun[1]) / .42) * (1 - night); return { skyDip: clamp(Number.isFinite(w.skyDip) ? w.skyDip : 0, 0, 45), cover: n(w.cover, .45), storm: n(w.storm, 0), night, sun, warm, drift: isFinite(w.drift) ? +w.drift || 0 : 0, top: col(w.top, mix3(mix3([.20, .42, .85], [.13, .20, .46], warm), [.004, .007, .020], night)), horizon: col(w.horizon, mix3(mix3([.85, .92, 1], [1, .50, .26], warm), [.012, .018, .040], night)) }; };
// The same equations run in either context. Keep the noise tile local
// to the painter and send only the normalised settings across to it.
function cloudKernel(clamp, mix3) {
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  let puffs = null; // a tile of noise that repeats without a seam: the first number is billowy and detailed, the second broad and soft
  function puffTile() {
    if (puffs) return puffs; const N = 128, a = new Float32Array(N * N * 2); let s = 7; const rnd = () => { s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0; let v = s; v = Math.imul(v ^ v >>> 13, 3266489917); return ((v ^ v >>> 16) >>> 0) / 4294967296; };
    const layer = n => { const g = Float32Array.from({ length: n * n }, rnd); return (x, y) => { x *= n / N; y *= n / N; const i = x | 0, j = y | 0, i1 = (i + 1) % n, j1 = (j + 1) % n; let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (g[j * n + i] * (1 - u) + g[j * n + i1] * u) * (1 - v) + (g[j1 * n + i] * (1 - u) + g[j1 * n + i1] * u) * v; }; }, L = [5, 10, 20, 40].map(layer), W = [.5, .27, .15, .08];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let r = 0, g = 0; for (let k = 0; k < 4; k++) { const v = L[k](x, y); r += W[k] * (k ? 1 - Math.abs(v * 2 - 1) : v); if (k < 2) g += v * (k ? .3 : .7); } a[(y * N + x) * 2] = clamp((r - .12) * 1.294, 0, 1); a[(y * N + x) * 2 + 1] = clamp((g - .1) * 1.255, 0, 1); } return puffs = a;
  }
  function cloudPicture(w) {
    const { skyDip, cover, storm, night, sun, warm, drift, top, horizon } = w, N = puffTile(), W = 1024, H = 512, a = new Float32Array(W * H * 4), show = c => c.map(v => Math.pow(v, 1 / 2.2)), T = show(top), Z = show(horizon), grey = [.27, .30, .34].map(v => v * (1 - .97 * night)), edge = mix3(horizon, grey, storm * .8), BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + .5) / 16);
    const puff = (u, v, k) => { u = (u - Math.floor(u)) * 128 - .5; v = (v - Math.floor(v)) * 128 - .5; const i = Math.floor(u), j = Math.floor(v), x = u - i, y = v - j, i0 = i & 127, i1 = i + 1 & 127, j0 = (j & 127) * 128, j1 = (j + 1 & 127) * 128; return (N[(j0 + i0) * 2 + k] * (1 - x) + N[(j0 + i1) * 2 + k] * x) * (1 - y) + (N[(j1 + i0) * 2 + k] * (1 - x) + N[(j1 + i1) * 2 + k] * x) * y; };
    const ax = drift * .00042, ay = drift * .00013, bx = drift * .00005, sheet = (x, y) => puff(x * .045 + ax, y * .045 + ay, 0) * .62 + puff(x * .13 + ax * 1.7 + .37, y * .13 + ay * 1.7 + .37, 0) * .26 + puff(x * .41 + ax * 2.3 + .11, y * .41 + ay * 2.3 + .11, 0) * .12;
    // The bank is on a drum round the world. Every count across it is whole, so it meets itself behind without a seam.
    const bank = (x, y) => { const h = y * 2.3; return puff(x * .5 + bx, .2, 1) * 1.25 + (puff(x * 2 + bx * 2, h * .5, 0) * .7 + puff(x * 5 + bx * 3, h * 1.3, 0) * .3) * .55 - h * 1.15; };
    const white = mix3([1, .99, .96], [1, .80, .62], warm), shade = mix3([T[0] * .55 + .26, T[1] * .55 + .25, T[2] * .55 + .33], [Z[0] * .62, Z[1] * .50, Z[2] * .62], warm), dim = 1 - .2 * warm, foot = .50 + .34 * (1 - cover), cut = .69 - .36 * cover - storm * .26, low = mix3([.42, .41, .38], [.20, .19, .17], .5), gloom = (1 - .985 * night) * (1 - .55 * storm);
    // Over a globe the visible horizon falls below the tangent plane.
    // Move the cloud bands with it, keeping the sun at its true elevation.
    const dip = skyDip * Math.PI / 180;
    // Share the azimuth between rows and the horizon colour between
    // columns. Keep doubles until the final write to the texture.
    const sx = new Float64Array(W), sz = new Float64Array(W), c = [0, 0, 0];
    for (let x = 0; x < W; x++) {
      const g = ((x + .5) / W - .5) * 2 * Math.PI;
      sx[x] = Math.sin(g); sz[x] = -Math.cos(g);
    }
    for (let y = 0; y < H; y++) {
      const t = (y + .5) / H * Math.PI, s = Math.sin(t), elevation = Math.cos(t);
      const dy = dip ? Math.cos(t - dip * s) : elevation;
      if (dy < 0) {
        const k = smooth(0, .12, -dy), lowRow = edge.map((v,i) => v * (1 - k) + low[i] * gloom * k);
        for (let x = 0, o = y * W * 4; x < W; x++, o += 4) {
          a[o] = lowRow[0]; a[o+1] = lowRow[1]; a[o+2] = lowRow[2]; a[o+3] = 1;
        }
        continue;
      }
      let row = mix3(horizon, top, Math.pow(smooth(-.05, .9, dy), dip ? .37 : .55));
      if (storm) row = mix3(row, grey, storm * .8);
      for (let x = 0; x < W; x++) {
      const dx = sx[x] * s, dz = sz[x] * s, o = (y * W + x) * 4; a[o + 3] = 1;
      const toSun = Math.max(0, dx * sun[0] + elevation * sun[1] + dz * sun[2]);
      const halo = toSun ? Math.pow(toSun, 24) : 0;
      const k = night < 1 && toSun ? (Math.pow(toSun, 600) * 6 + halo * .25) * (1 - night) * (1 - storm) : 0;
      for (let i = 0; i < 3; i++) c[i] = row[i] + white[i] * k;
      if (dy > .004) { const b = BAYER[(y & 3) * 4 + (x & 3)], px = dx / (dy + .05) * 2, pz = dz / (dy + .05) * 2, n = sheet(px, pz), az = Math.atan2(dx, dz) / Math.PI, m = bank(az, dy); let far = smooth(.02, .16, dy), layer = (n - cut) / .08 * (far + (smooth(.004, .07, dy) - far) * storm), on = dip ? layer > 0 : layer > b, lit = 0;
        const bankLayer = (m - foot) / .05 * smooth(.004, .035, dy);
        const coverage = dip ? smooth(0, 1, Math.max(bankLayer, layer)) : 1;
        if (dip ? bankLayer > Math.max(0, layer) : bankLayer > b) { on = true; lit = clamp(.36 + (m - bank(az - Math.sign(sun[0] * dz - sun[2] * dx) * .012, dy + .035)) * 2.6, 0, 1); far = smooth(0, .22, dy) * .7 + .3; } else if (on) lit = clamp(.62 + (n - sheet(px + sun[0] * 1.1, pz + sun[2] * 1.1)) * 3.4 - Math.max(0, n - cut) * 1.5, 0, 1);
        if (on) { lit *= 1 - .55 * storm; if (!dip) lit = Math.floor(lit * 4 + b) / 4; const glow = halo * .22 * (1 - night), haze = coverage * smooth(0, .075, dy) * (.55 + .45 * far); for (let i = 0; i < 3; i++) { let v = shade[i] + (white[i] - shade[i]) * lit + white[i] * glow; const lid = ([.36, .39, .45][i] + [.42, .42, .40][i] * lit) * dim; v += (lid - v) * storm * .9; v += (T[i] * 1.3 + [.030, .036, .055][i] + lit * .055 - v) * night; c[i] += (Math.pow(clamp(v, 0, 1.2), 2.2) - c[i]) * haze; } } }
      a[o] = c[0]; a[o + 1] = c[1]; a[o + 2] = c[2]; } } return { w: W, h: H, a };
  }
  // what the shaders need to know about a world: where its light is strongest, and its soft overall colour
  function worldTables(p) {
    const W = Math.min(256, p.w), H = Math.min(128, p.h), L = new Float64Array(W * H), sh = Array.from({ length: 9 }, () => [0, 0, 0]); let area = 0, mean = [0, 0, 0];
    const sx = new Float64Array(p.w), sz = new Float64Array(p.w);
    for (let x = 0; x < p.w; x++) {
      const angle = ((x + .5) / p.w - .5) * 2 * Math.PI;
      sx[x] = Math.sin(angle); sz[x] = -Math.cos(angle);
    }
    for (let y = 0; y < p.h; y++) { const t = (y + .5) / p.h * Math.PI, s = Math.sin(t), c = Math.cos(t), dw = s * 2 * Math.PI * Math.PI / p.w / p.h, by = Math.min(H - 1, Math.floor((y + .5) * H / p.h)); for (let x = 0; x < p.w; x++) { const o = (y * p.w + x) * 4, r = p.a[o], g = p.a[o + 1], b = p.a[o + 2], X = sx[x] * s, Y = c, Z = sz[x] * s; L[by * W + Math.min(W - 1, Math.floor((x + .5) * W / p.w))] += (r * .2126 + g * .7152 + b * .0722) * s; area += dw; const B = [1, Y, Z, X, X * Y, Y * Z, 3 * Z * Z - 1, X * Z, X * X - Y * Y]; for (let i = 0; i < 9; i++) { const k = B[i] * dw; sh[i][0] += r * k; sh[i][1] += g * k; sh[i][2] += b * k; } mean[0] += r * dw; mean[1] += g * dw; mean[2] += b * dw; } }
    const K = [.282095, .488603, .488603, .488603, 1.092548, 1.092548, .315392, 1.092548, .546274], A = [1, 2 / 3, 2 / 3, 2 / 3, .25, .25, .25, .25, .25], SH = new Float32Array(27); sh.forEach((c, i) => c.forEach((v, j) => SH[i * 3 + j] = v * K[i] * K[i] * A[i]));
    const T = new Float32Array(W * (H + 1) * 4), rows = new Float64Array(H); let all = 0; for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) rows[y] += L[y * W + x]; all += rows[y]; }
    const flatY = all <= 0; let run = 0; for (let y = 0; y < H; y++) { const sy = flatY ? Math.sin((y + .5) / H * Math.PI) : 0; let r = 0; const tot = flatY ? sy * W : rows[y]; for (let x = 0; x < W; x++) { const v = flatY ? sy : L[y * W + x]; r += v; const o = (y * W + x) * 4; T[o] = tot > 0 ? r / tot : (x + 1) / W; T[o + 1] = flatY ? sy * Math.PI / 2 : v / all * W * H; } run += flatY ? sy : rows[y]; T[(H * W + y) * 4] = run; } for (let y = 0; y < H; y++) T[(H * W + y) * 4] /= run || 1;
    return { W, H, T, SH, mean: mean.map(v => v / 4 / Math.PI) };
  }
  return { cloudPicture, worldTables };
}
const { cloudPicture, worldTables } = cloudKernel(clamp, mix3);

function skyWorker() {
  const code = `const {cloudPicture, worldTables} = (${cloudKernel})(${clamp}, ${mix3});
    self.onmessage = ({data}) => {
      const p = cloudPicture(data), t = worldTables(p);
      self.postMessage({p, t}, [p.a.buffer, t.T.buffer, t.SH.buffer]);
    };`;
  const url = URL.createObjectURL(new Blob([code], {type:'text/javascript'}));
  try { return new Worker(url, {name:'Fuse clouds'}); }
  finally { URL.revokeObjectURL(url); }
}
const WORLDS = ['studio', 'sky', 'sunset', 'kitchen', 'colour', 'equirect', 'clouds'];
// what makes one world picture different from another
const picId = v => v.id == null ? v.data : 'id:' + v.id; // a picture with a name is known by it, so another copy of its dots is not worked through again
const worldId = w => w.type === 'equirect' ? picId(w) : w.type === 'clouds' ? 'clouds' + JSON.stringify(cloudsOf(w)) : w.type;
const dotsIn = v => v && v.data && v.width > 0 && v.height > 0 && [3, 4].includes(v.data.length / v.width / v.height);
function checkWorld(w) { // said when a world is chosen, not when it is drawn
  if (w.beams != null) {
    const triple = (a, lo, hi) => Array.isArray(a) && a.length === 3 && [0,1,2].every(i => Number.isFinite(a[i]) && a[i] >= lo && a[i] <= hi);
    const valid = b => b && triple(b.from,-1e7,1e7) && triple(b.to,-1e7,1e7) &&
      Math.hypot(...b.from.map((x,i) => x-b.to[i])) >= .01 && triple(b.colour,0,100) &&
      Number.isFinite(b.width) && b.width >= .001 && b.width <= 100;
    if (!Array.isArray(w.beams) || w.beams.length > 8 || !Array.from(w.beams).every(valid))
      throw new FuseError('unsupported', 'Use up to eight beams with distinct endpoints, a positive width and linear RGB colour.');
  }
  if (w.grassTime != null && (!Number.isFinite(w.grassTime) || w.grassTime < 0)) throw new FuseError('unsupported', 'Use non-negative seconds for grass.');
  if (w.fold != null && (!Number.isFinite(w.fold) || w.fold < 0 || w.fold > 1)) throw new FuseError('unsupported', 'Use a fold amount from 0 to 1.');
  if (w.prism != null) {
    const { strength, seconds = 0, distance = 0, still = false } = w.prism;
    if (![strength,seconds,distance].every(Number.isFinite) || strength < 0 || strength > 1 || seconds < 0 || seconds > 1e7 || distance < 0 || distance > 1e7 || typeof still !== 'boolean')
      throw new FuseError('unsupported', 'Prism needs strength from 0 to 1, non-negative seconds and distance up to 10000000, and an optional still flag.');
  }
  if (w.flame != null) {
    const { position, seconds = 0, size = 1, folded = false, radialLogs = false } = w.flame;
    if (typeof folded !== 'boolean' || typeof radialLogs !== 'boolean')
      throw new FuseError('unsupported', 'Flame folded and radialLogs settings must be boolean.');
    if (!Array.isArray(position) || position.length !== 3 || ![0,1,2].every(i => Number.isFinite(position[i]) && Math.abs(position[i]) <= 1e7) ||
        !Number.isFinite(seconds) || seconds < 0 || seconds > 1e7 || !Number.isFinite(size) || size < .01 || size > 100)
      throw new FuseError('unsupported', 'A flame needs a base position, a non-negative clock and a size from .01 to 100.');
  }
  if (w.mist != null) {
    const { height, radius, density, seconds = 0, colour } = w.mist;
    const within = (v, max) => Number.isFinite(v) && v >= 0 && v <= max;
    if (!within(height, 200) || !within(radius, 2000) || !within(density, .5) || !Number.isFinite(seconds) ||
        !Array.isArray(colour) || colour.length !== 3 || ![0, 1, 2].every(i => within(colour[i], 1e6)))
      throw new FuseError('unsupported', 'Mist needs height, radius, density, a linear RGB colour and a finite clock.');
  }
  if (w.skyDip != null && !(Number.isFinite(w.skyDip) && w.skyDip >= 0 && w.skyDip <= 45)) throw new FuseError('unsupported', 'Cloud horizon dip goes from 0 to 45 degrees.');
  if (w.shafts != null && !(Number.isFinite(w.shafts) && w.shafts >= 0 && w.shafts <= 1)) throw new FuseError('unsupported', 'Sun shafts go from 0 to 1.');
  if (w.shadowRadius != null && !(Number.isFinite(w.shadowRadius) && w.shadowRadius >= 0 && w.shadowRadius <= 200)) throw new FuseError('unsupported', 'Shadow radius goes from 0 to 200 metres.');
  if (!WORLDS.includes(w.type)) throw new FuseError('unsupported', `There is no world called ${w.type}.`); if (w.type === 'equirect' && !dotsIn(w)) throw new FuseError('unsupported', 'An equirect world needs width, height and data, with three or four numbers for each dot.');
  if (w.backgroundStrength != null && !(w.backgroundStrength >= 0 && w.backgroundStrength < 1e9)) throw new FuseError('unsupported', 'backgroundStrength is a number, 0 or above.'); if (w.backgroundBlur != null && !(w.backgroundBlur >= 0 && w.backgroundBlur <= 1)) throw new FuseError('unsupported', 'backgroundBlur goes from 0 to 1.'); return w;
}
const worldColour = w => w.type === 'colour' ? w.colour || [.05, .05, .05] : w.colour || [1, 1, 1];
const skyOf = w => [...V.mul(worldColour(w), w.backgroundStrength ?? w.strength ?? 1).slice(0, 3), (w.backgroundBlur || 0) * .5];
function worldPicture(w) {
  if (w.type === 'clouds') return cloudPicture(cloudsOf(w));
  if (w.type === 'equirect') { const n = w.width * w.height, k = w.data.length / n, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) { for (let j = 0; j < 3; j++) a[i * 4 + j] = clamp(w.data[i * k + j] || 0, 0, 60000); a[i * 4 + 3] = 1; } return { w: w.width, h: w.height, a }; }
  if (w.type === 'colour') { const a = new Float32Array(16 * 8 * 4); for (let i = 0; i < 128; i++) a.set([1, 1, 1, 1], i * 4); return { w: 16, h: 8, a }; }
  const f = SKIES[w.type] || SKIES.studio, W = 768, H = 384, a = new Float32Array(W * H * 4); for (let y = 0; y < H; y++) { const t = (y + .5) / H * Math.PI, s = Math.sin(t), c = Math.cos(t); for (let x = 0; x < W; x++) { const p = ((x + .5) / W - .5) * 2 * Math.PI, v = f([Math.sin(p) * s, c, -Math.cos(p) * s]), o = (y * W + x) * 4; a[o] = v[0]; a[o + 1] = v[1]; a[o + 2] = v[2]; a[o + 3] = 1; } } return { w: W, h: H, a };
}
// lamps become five rows each: kind, chance, size | place or direction | colour | two axes. They shine along their own -Z.
const KINDS = { sun: 0, point: 1, spot: 2, area: 3 };
const checkLight = l => { if (l.range != null && !(l.range > 0)) throw new FuseError('unsupported', 'The range of a light is in metres, above 0.'); return l; };
function plainLight(l) {
  checkLight(l); let m = l.matrix; const at = l.position || (m ? [m[12], m[13], m[14]] : [0, 0, 0]); if (!m) { const d = l.direction || (l.target ? V.sub(l.target, at) : [0, -1, 0]); m = M.look([0, 0, 0], d); } const x = V.norm([m[0], m[1], m[2]]), y = V.norm([m[4], m[5], m[6]]); let z = V.norm([m[8], m[9], m[10]]); if (V.dot(V.cross(x, y), z) < 0) for (let i = 0; i < 3; i++) x[i] = -x[i];
  const c = l.colour || [1, 1, 1], ty = KINDS[l.type]; if (ty == null) throw new FuseError('unsupported', `There is no light called ${l.type}.`); const o = { type: ty, at, x, y, z, shadow: l.shadow !== false, range: l.type === 'sun' ? 1e30 : Math.min(l.range ?? 1e30, 1e30), a: 0, b: 0, disc: 0, outer: -1, inner: -1, rgb: c };
  if (ty === 0) { const w = l.angle ?? .009; o.a = 0; o.b = w > 1e-4 ? Math.cos(Math.min(w, 3.1) / 2) : 1; o.rgb = V.mul(c, l.strength ?? 1); }
  else if (ty === 3) { const w = Math.max(1e-5, l.width ?? l.size ?? 1), h = Math.max(1e-5, l.height ?? w); o.a = w / 2; o.b = h / 2; o.disc = l.shape === 'disc' ? 1 : 0; const A = w * h * (o.disc ? Math.PI / 4 : 1); o.rgb = V.mul(c, l.radiance ?? (l.power ?? 10) / (Math.PI * A)); o.size = Math.sqrt(A / Math.PI); }
  else { o.a = l.radius || 0; o.rgb = V.mul(c, l.intensity ?? (l.power ?? 10) / (4 * Math.PI)); if (ty === 2) { const k = Math.cos(Math.min(3.1, l.angle ?? .8) / 2); o.outer = k; o.inner = k + (1 - k) * clamp(l.blend ?? .15, 0, 1); } } return o;
}
// The last number of the two axes is the range, below zero where there is no shadow.
// one row a lamp, six texels; the last is a ball round it, for a quick miss. mark: a sun's chance, or the way to a lamp through the light tree
const lampPower = l => lum(l.rgb) * (l.type === 3 ? l.a * l.b * (l.disc ? Math.PI : 4) : 1), lampReach = l => l.type === 3 ? l.a * l.a + l.b * l.b : l.a * l.a;
function lightTable(list, mark) { const T = new Float32Array(Math.max(1, list.length) * 24); list.forEach((l, i) => T.set([l.type, mark[i] || 0, l.a, l.b, ...(l.type === 0 ? l.z : l.at), l.disc, ...l.rgb, l.outer, ...l.x, l.inner, ...l.y, l.shadow ? l.range : -l.range, ...l.at, l.type === 0 ? 0 : lampReach(l)], i * 24)); return T; }
// a tree over glowing things, so a surface mostly feels for the ones that are strong and near.
// Three texels a branch: middle and squared reach of each side, then both powers and both next steps (below zero: -1 - thing). way: the turnings that lead to each thing, lowest bit first.
function lightTree(C, R, W) {
  const n = W.length, MOST = 22, id = Uint32Array.from({ length: n }, (_, i) => i), way = new Uint32Array(n), nodes = new Float32Array(Math.max(1, n - 1) * 12), B = 16; let used = 0;
  const box = (a, b) => { const q = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30]; let w = 0; for (let i = a; i < b; i++) { const t = id[i], r = Math.sqrt(R[t]); w += W[t]; for (let k = 0; k < 3; k++) { const v = C[t * 3 + k]; if (v - r < q[k]) q[k] = v - r; if (v + r > q[k + 3]) q[k + 3] = v + r; } } const c = [0, 1, 2].map(k => (q[k] + q[k + 3]) / 2); return { c, r: b - a === 1 ? R[id[a]] : ((q[3] - q[0]) ** 2 + (q[4] - q[1]) ** 2 + (q[5] - q[2]) ** 2) / 4, w }; };
  const all = n ? box(0, n) : { c: [0, 0, 0], r: 0, w: 0 }, next = (a, b, o) => b - a === 1 ? -1 - id[a] : (work.push([a, b, o]), o.at = used++), work = []; const put = (at, k, q, r) => { nodes.set([...q.c, q.r], at * 12 + k * 4); nodes[at * 12 + 8 + k] = q.w; nodes[at * 12 + 10 + k] = r; };
  if (n === 1) put(0, 0, all, -1); if (n > 1) next(0, n, { depth: 0, way: 0 });
  while (work.length) {
    const [a, b, o] = work.pop(), lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; for (let i = a; i < b; i++) for (let k = 0; k < 3; k++) { const v = C[id[i] * 3 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } const ax = [0, 1, 2].reduce((m, k) => hi[k] - lo[k] > hi[m] - lo[m] ? k : m, 0), wide = hi[ax] - lo[ax], most = 2 ** (MOST - o.depth - 1); let mid = -1;
    if (wide > 0 && b - a > 2) { // the split that keeps bright things in small balls
      const cnt = new Float64Array(B), w = new Float64Array(B), q = Array.from({ length: B }, () => [1e30, 1e30, 1e30, -1e30, -1e30, -1e30]), bin = t => Math.min(B - 1, Math.floor((C[t * 3 + ax] - lo[ax]) / wide * B)); for (let i = a; i < b; i++) { const t = id[i], z = bin(t); cnt[z]++; w[z] += W[t]; for (let k = 0; k < 3; k++) { const v = C[t * 3 + k]; q[z][k] = Math.min(q[z][k], v); q[z][k + 3] = Math.max(q[z][k + 3], v); } }
      const side = d => { const out = [], g = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30]; let sw = 0, sc = 0; for (let i = d > 0 ? 0 : B - 1; i >= 0 && i < B; i += d) { sw += w[i]; sc += cnt[i]; for (let k = 0; k < 3; k++) { g[k] = Math.min(g[k], q[i][k]); g[k + 3] = Math.max(g[k + 3], q[i][k + 3]); } out[i] = [sc, sc ? sw * ((g[3] - g[0]) ** 2 + (g[4] - g[1]) ** 2 + (g[5] - g[2]) ** 2) : 0]; } return out; }, L = side(1), H = side(-1); let best = Infinity, cut = -1; for (let i = 0; i < B - 1; i++) if (L[i][0] && H[i + 1][0] && L[i][0] <= most && H[i + 1][0] <= most && L[i][1] + H[i + 1][1] < best) { best = L[i][1] + H[i + 1][1]; cut = i; }
      if (cut >= 0) { let x = a, y = b - 1; while (x <= y) if (bin(id[x]) <= cut) x++; else { const t = id[x]; id[x] = id[y]; id[y--] = t; } mid = x; } }
    if (mid <= a || mid >= b) { id.subarray(a, b).sort((x, y) => C[x * 3 + ax] - C[y * 3 + ax]); mid = (a + b) >> 1; }
    [[a, mid], [mid, b]].forEach(([x, y], k) => { const c = { depth: o.depth + 1, way: o.way + (k ? 2 ** o.depth : 0) }; if (y - x === 1) way[id[x]] = c.way; put(o.at, k, box(x, y), next(x, y, c)); });
  }
  return { nodes, way, n, c: all.c, r: all.r, w: all.w };
}
// lamps on one side of the first branch, glowing triangles on the other
function joinTrees(A, B) { const a = Math.max(0, A.n > 1 ? A.n - 1 : A.n), b = Math.max(0, B.n > 1 ? B.n - 1 : B.n), T = new Float32Array((1 + a + b) * 12); T.set([...A.c, A.r, ...B.c, B.r, A.w, B.w, 1, 1 + a]); const add = (t, n, o) => { T.set(t.nodes.subarray(0, n * 12), o * 12); for (let i = o; i < o + n; i++) for (const k of [10, 11]) if (T[i * 12 + k] >= 0) T[i * 12 + k] += o; }; add(A, a, 1); add(B, b, 1 + a); return T; }
const strengthAt = (l, c, R) => { const k = lum(l.rgb); if (l.type === 0) return k; const d2 = Math.max(V.dot(V.sub(l.at, c), V.sub(l.at, c)), R * R * .25); return l.type === 3 ? k * l.a * l.b * (l.disc ? Math.PI : 4) / d2 : k / d2; };
function rig(world, b) { const C = b.centre, R = b.radius; if (world.type === 'studio') { const d = V.norm([-.62, .95, .72]), p = V.add(C, V.mul(d, R * 3.2)); return [{ type: 'area', position: p, target: C, width: R * 2.2, height: R * 2.2, radiance: 2.9 * (world.strength ?? 1), colour: [1, .97, .93] }]; } if (world.type === 'kitchen') return [{ type: 'sun', direction: [104, -67, 58], strength: 4.5 * (world.strength ?? 1), colour: [.94, .97, 1], angle: .03, stand: true }]; if (world.type === 'sky') return [{ type: 'sun', direction: [-.5, -.8, -.42], strength: 3.4 * (world.strength ?? 1), colour: [1, .95, .86], angle: .02 }]; if (world.type === 'sunset') return [{ type: 'sun', direction: [-.6, -.32, .8], strength: 3 * (world.strength ?? 1), colour: [1, .58, .30], angle: .035 }]; if (world.type === 'clouds') { const k = cloudsOf(world), up = k.sun[1] > 0 ? smooth(0, .12, k.sun[1]) : 0; return [{ type: 'sun', direction: V.mul(k.sun, -1), strength: 3.4 * (world.strength ?? 1) * up * (1 - .97 * k.night) * (1 - .85 * k.storm), colour: mix3([1, .95, .86], [1, .62, .36], k.warm), angle: .02 }]; } return []; }
