// ---- Fuse Terrain: land from a seed, all the way round a ball or across a flat rectangle. It needs no page and no graphics card.
//   const world = FuseTerrain.create({ preset: 'earth', seed: 4, sea: .6 }, { round: true, radius: 200 });
//   world.height(0, 1, 0)                       // metres above the sea at the north pole. Any point on the way out from the middle will do
//   const { positions, normals, colours, indices } = world.build({ detail: 64 });       // one joined mesh, 64 squares along each of the six sides of a ball
//   const water = world.water({ detail: 64 });  // the sea, or null when it is dry
//   FuseTerrain.create({ preset: 'desert', island: true }, { half: [50, 30] })          // flat: 100 by 60 metres, facing up
// A recipe gives the same land in every browser, to far less than a millimetre: heights are worked out in doubles, from whole numbers for luck and plain sums.
// The sea lies on the radius, or on the plane, whatever the recipe says, so a world is as big as the shape it is made from.

const clampTo = (x, a, b) => x < a ? a : x > b ? b : x, mixTo = (a, b, t) => a + (b - a) * t, ease = (a, b, x) => { const t = clampTo((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// relief: how far the highest land is above the sea, and feature: how wide the largest shapes are, both as a share of the radius (or of half the longer side).
// sea: the share of the surface that is under water. colours: shore, low land, lush land, dry land, rock, tops, sea bed, shallow water, deep water.
const PRESETS = {
  earth: { label: 'Earth like', sea: .6, relief: .08, feature: 1.1, cold: .75, colours: ['#d8c793', '#6f9445', '#3f6f33', '#b9a566', '#7b746c', '#f4f7fa', '#8d8462', '#3f9fb0', '#12395f'] },
  desert: { label: 'Desert', sea: 0, relief: .06, feature: .9, cold: 0, colours: ['#e3c58f', '#d9b071', '#c79a58', '#e0b97a', '#9c5f3c', '#c98a5a', '#b98f5c', '#4aa59a', '#1c5a66'] },
  ice: { label: 'Ice', sea: .35, relief: .07, feature: 1, cold: 1.6, colours: ['#cfe0ea', '#e6eff5', '#dbe8f0', '#cbdde8', '#7f95a6', '#ffffff', '#5d7f95', '#7fc3d8', '#1d4c70'] },
  moon: { label: 'Moon', sea: 0, relief: .05, feature: .8, cold: 0, colours: ['#8b8a87', '#8f8e8b', '#7d7c7a', '#a3a29e', '#6d6c6a', '#b5b4b0', '#5c5b5a', '#7f98a8', '#33475a'] },
  lava: { label: 'Lava', sea: .3, relief: .09, feature: .8, cold: 0, glow: true, colours: ['#4a2a20', '#3a3232', '#2f2929', '#4b3d38', '#231f20', '#5a5252', '#7a2a10', '#ff8a1e', '#d8320a'] }
};
const LIMITS = { seed: [0, 1e6], sea: [0, .95], relief: [0, .5], feature: [.1, 4] }, NAMES = ['shore', 'low', 'lush', 'dry', 'rock', 'top', 'bed', 'shallow', 'deep'];

/** A whole recipe from part of one: what is missing comes from the preset, and what is out of reach is brought back. */
function settings(from = {}) {
  const preset = Object.hasOwn(PRESETS, from.preset) ? from.preset : 'earth', p = PRESETS[preset], out = { preset, island: !!from.island };
  for (const [k, [lo, hi]] of Object.entries(LIMITS)) { const x = from[k] === undefined ? p[k] ?? 1 : +from[k]; out[k] = clampTo(Number.isFinite(x) ? x : p[k] ?? 1, lo, hi); }
  out.seed = Math.round(out.seed); out.colours = p.colours.map((c, i) => /^#[0-9a-f]{6}$/i.test(from.colours?.[i] || '') ? from.colours[i] : c);
  return out;
}

// ---- luck
/** Whole numbers mixed up: 0 up to 1. */
const chance = (x, y, z, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 15), 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Smooth noise in space, about -1 to 1, the same for the same seed. */
function noiseFrom(seed) {
  const order = new Uint8Array(512); for (let i = 0; i < 256; i++) order[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(chance(i, 17, 5, seed) * (i + 1)), a = order[i]; order[i] = order[j]; order[j] = a; }
  for (let i = 0; i < 256; i++) order[i + 256] = order[i];
  const pull = (h, x, y, z) => { h &= 15; const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z; return (h & 1 ? -u : u) + (h & 2 ? -v : v); };
  return (x, y, z) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), X = xi & 255, Y = yi & 255, Z = zi & 255; x -= xi; y -= yi; z -= zi;
    const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10);
    const A = order[X] + Y, B = order[X + 1] + Y, a = order[A & 255] + Z, b = order[(A + 1) & 255] + Z, c = order[B & 255] + Z, d = order[(B + 1) & 255] + Z;
    const low = mixTo(mixTo(pull(order[a], x, y, z), pull(order[c], x - 1, y, z), u), mixTo(pull(order[b], x, y - 1, z), pull(order[d], x - 1, y - 1, z), u), v);
    return mixTo(low, mixTo(mixTo(pull(order[a + 1], x, y, z - 1), pull(order[c + 1], x - 1, y, z - 1), u), mixTo(pull(order[b + 1], x, y - 1, z - 1), pull(order[d + 1], x - 1, y - 1, z - 1), u), v), w);
  };
}

/** How the land of each preset goes up and down, on a ball of radius 1. q: a place, already in features. fine: the smallest thing worth working out, in features. */
function shaper(preset, seed) {
  // CREST: what a layer of crests comes to on the whole. Those too fine to work out count as that, so the land does not sink or rise as it sharpens
  const noise = noiseFrom(seed), cos = .8, sin = .6, CREST = .5;
  // Each finer layer is turned a little, so that the squares the noise is made on do not line up. gain below a half keeps small things gentle.
  const layers = (x, y, z, size, most, gain, ridged, fine) => { let sum = 0, a = 1, s = size, o = 0; for (; o < most && (o < 2 || s > fine); o++) { const n = noise(x / s + o * 7.31, y / s - o * 3.17, z / s + o * 11.7); sum += a * (ridged ? 1 - 2 * Math.sqrt(n * n + 1e-4) : n); a *= gain; s /= 2.03; const t = x * cos - z * sin; z = x * sin + z * cos; x = t; const q = x * cos - y * sin; y = x * sin + y * cos; x = q; } if (ridged) for (; o < most; o++, a *= gain) sum += a * CREST; return sum * (1 - gain) / (1 - gain ** most); };
  /** Hollows with a rim, scattered about. One in each cube of space that has one. */
  const craters = (x, y, z, size, salt) => {
    x /= size; y /= size; z /= size; const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let sum = 0;
    for (let i = X - 1; i <= X + 1; i++) for (let j = Y - 1; j <= Y + 1; j++) for (let k = Z - 1; k <= Z + 1; k++) {
      const r = .18 + .3 * chance(i, j, k, seed + salt), dx = i + .5 + .5 * (chance(i, j, k, seed + salt + 1) - .5) - x, dy = j + .5 + .5 * (chance(i, j, k, seed + salt + 2) - .5) - y, dz = k + .5 + .5 * (chance(i, j, k, seed + salt + 3) - .5) - z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) / r;
      if (d < 1.6) sum += r * (d < 1 ? -1 + 1.45 * d * d * d : .45 * (1 - (d - 1) / .6) * (1 - (d - 1) / .6));
    }
    return sum;
  };
  const bent = (x, y, z, by) => [x + by * noise(x * 1.3 + 5.2, y * 1.3, z * 1.3), y + by * noise(x * 1.3, y * 1.3 + 9.7, z * 1.3), z + by * noise(x * 1.3, y * 1.3, z * 1.3 + 13.1)];
  const kinds = {
    earth(x, y, z, fine) {
      const [a, b, c] = bent(x, y, z, .35), land = layers(a, b, c, .9, 12, .46, false, fine), where = ease(-.05, .3, land + .35 * noise(x * .9 + 31, y * .9, z * .9)), high = ease(-.2, .95, layers(a, b, c, .42, 10, .45, true, fine));
      return land + .75 * where * high * high + .05 * layers(x, y, z, .16, 8, .45, false, fine);
    },
    desert(x, y, z, fine) {
      const land = layers(x, y, z, 1, 10, .42, false, fine), shelf = layers(x + 40, y, z, .5, 7, .42, false, fine), [a, b, c] = bent(x * 2, y * 2, z * 2, .5), dunes = 1 - Math.sqrt(noise(a * 6, b * 2.2, c * 6) ** 2 + .002);
      return .5 * land + .16 * ease(.1, .17, shelf) + .12 * ease(.24, .3, shelf) + .035 * dunes * (1 - ease(.05, .15, shelf));
    },
    ice(x, y, z, fine) { const [a, b, c] = bent(x, y, z, .5), land = layers(a, b, c, .9, 10, .44, false, fine), cracks = 1 - Math.sqrt(noise(a * 3, b * 3, c * 3) ** 2 + .0004); return land + .3 * ease(-.2, 1, layers(x, y, z, .5, 9, .45, true, fine)) * ease(-.1, .3, land) - .09 * ease(.94, .99, cracks); },
    moon(x, y, z, fine) { let h = .45 * layers(x, y, z, 1.1, 12, .44, false, fine); for (let s = .9, k = 10; k < 60 && s > fine; s /= 2.3, k += 10) h += .55 * craters(x, y, z, s, k) * s; return h; },
    lava(x, y, z, fine) { const [a, b, c] = bent(x, y, z, .6), land = layers(a, b, c, .8, 10, .46, false, fine), sharp = ease(0, 1, layers(x, y, z, .45, 10, .48, true, fine)); return .8 * land + .55 * sharp * sharp; }
  };
  return { land: kinds[preset], noise };
}

const linear = (hex) => [1, 3, 5].map(i => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });

/**
 * A world from a recipe and the shape it goes on: { round: true, radius, centre } or { half: [across, along], centre, up: [axis, sign] }.
 * up is the way a flat one faces: axis 0, 1 or 2 and 1 or -1. across and along are the next two axes round from it: for one facing up (axis 1), z and then x.
 */
function create(recipe, { round = false, radius = 1, half = [1, 1], centre = [0, 0, 0], up = [1, 1] } = {}, edits) {
  const set = settings(recipe), { land, noise } = shaper(set.preset, set.seed), reach = round ? radius : Math.max(half[0], half[1]), look = PRESETS[set.preset], [axis, sign] = up, A = (axis + 1) % 3, B = (axis + 2) % 3;
  if (!(reach > 0) || !Number.isFinite(reach)) throw RangeError('A world needs a size');
  // far: flat worlds are a cut through the noise away from its middle, where all seeds are alike
  const { feature } = set, colours = set.colours.map(linear), far = 13.7;
  /** Up and down before it is measured: at a place on a ball of radius 1, or on a flat one whose longer side goes from -1 to 1. */
  const raw = (x, y, z, fine) => {
    const h = land(x / feature + far, y / feature + far, z / feature + far, fine / feature); if (round || !set.island) return h;
    const p = [x, y, z], a = p[A] * reach / half[0], b = p[B] * reach / half[1], e = Math.min(1, Math.sqrt((a * a + b * b) * .6 + .4 * Math.max(a * a, b * b))), wild = noise(x * 1.7 + 3, y * 1.7, z * 1.7 + 8) + .45 * noise(x * 4.3 + 3, y * 4.3, z * 4.3 + 8);
    // the coast wanders inland, and never as far as the edge
    return mixTo(h, -1.4, ease(.3, .95, e + .75 * wild * (1 - e)));
  };
  // Where the sea lies and how high the land goes, from places spread evenly over the whole of it. They do not depend on the detail, so the sea stays where it is as a world sharpens.
  const some = [], N = 4096;
  if (round) for (let i = 0; i < N; i++) { const y = 1 - (2 * i + 1) / N, r = Math.sqrt(1 - y * y), t = i * 2.399963229728653; some.push(raw(r * Math.cos(t), y, r * Math.sin(t), .06)); }
  else for (let i = 0; i < N; i++) { const p = [0, 0, 0]; p[A] = ((i % 64 + .5) / 32 - 1) * half[0] / reach; p[B] = ((Math.floor(i / 64) + .5) / 32 - 1) * half[1] / reach; some.push(raw(p[0], p[1], p[2], .06)); }
  some.sort((a, b) => a - b);
  const wet = set.sea > 0, level = some[Math.floor((wet ? set.sea : .5) * (N - 1))], scale = set.relief * reach / Math.max(some[N - 1] - level, 1e-6);
  const rise = (x, y, z, fine) => { const h=(raw(x, y, z, fine) - level) * scale, delta=edits&&edits.rise(x,y,z); return delta?h+delta*reach:h; };
  /** Metres above the sea, or above the middling ground of a dry world, at a point in its own space. fine: the smallest thing to work out, in metres. */
  function height(x, y, z, fine = 0) {
    x -= centre[0]; y -= centre[1]; z -= centre[2]; let l = reach;
    if (round) { l = Math.sqrt(x * x + y * y + z * z); if (!l) return 0; } else { const p = [x, y, z]; p[axis] = 0; [x, y, z] = p; }
    return rise(x / l, y / l, z / l, fine / reach);
  }
  /** The colour of the land, as light, not as on a screen: x, y, z as raw() has them, its height in metres and how level it is, from 0 to 1. */
  function colour(x, y, z, h, level, out, at) {
    const t = set.relief ? h / (set.relief * reach) : 0, n = noise(x * 5.3 + 2, y * 5.3, z * 5.3), damp = .5 + .9 * noise(x * 1.7 + 50, y * 1.7, z * 1.7) + .25 * n, lat = round ? Math.sqrt(y * y) : .35, heat = 1 - lat * lat - Math.max(0, t) * .55 + .12 * n;
    const wetness = ease(.3, .75, damp), arid = ease(.55, .8, heat) * (1 - ease(.25, .5, damp)), steep = ease(.93, .8, level + .04 * n), snow = look.cold ? ease(look.cold * .3 + .02, look.cold * .3 - .06, heat) : ease(.72, .95, t + .1 * n), beach = wet ? ease(.045, .02, t + .008 * n) : 0, deep = wet ? ease(0, -.12, t) : 0, shade = 1 + .1 * n + .08 * noise(x * 23, y * 23 + 7, z * 23);
    if (!out) return { wetness, arid, steep, snow, beach };
    const [shore, low, lush, dry, rock, top, bed] = colours;
    for (let k = 0; k < 3; k++) { let c = mixTo(low[k], lush[k], wetness); c = mixTo(c, dry[k], arid); c = mixTo(c, top[k], snow * (1 - steep * .7)); c = mixTo(c, rock[k], steep * (1 - snow * .4)); c = mixTo(c, shore[k], beach * (1 - snow) * (1 - steep)); out[at + k] = clampTo(mixTo(c, bed[k] * .6, deep) * shade, 0, 1); }
    if(edits)edits.paint(x,y,z,out,at);
  }
  // The whole surface and its patches use the same winding and grid diagonals.
  function quad(tri, a, b, c, d) {
    if (round || sign > 0) tri.push(a,b,c,a,c,d);
    else tri.push(a,d,c,a,c,b);
  }
  function grid(tri, a, b, ids) {
    for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) {
      const k = j * (a + 1) + i, r = k + a + 1;
      if (ids) quad(tri, ids[k], ids[k + 1], ids[r + 1], ids[r]);
      else quad(tri, k, k + 1, r + 1, r);
    }
  }
  /** Points and triangles of the plain shape: a cube blown up into a ball, or a grid. Points on the edges of the cube are shared, so there are no seams. */
  function plain(detail) {
    const n = Math.max(2, Math.min(400, Math.round(detail))), p = [], tri = [];
    if (round) {
      const w = n + 1, ids = new Map(), bend = Float64Array.from({ length: w }, (_, i) => i === 0 ? -1 : i === n ? 1 : 2 * i === n ? 0 : Math.tan((2 * i / n - 1) * Math.PI / 4)), at = [0, 0, 0];
      const point = () => { const key = (at[0] * w + at[1]) * w + at[2]; let id = ids.get(key); if (id === undefined) { ids.set(key, id = p.length / 3); const x = bend[at[0]], y = bend[at[1]], z = bend[at[2]], l = Math.sqrt(x * x + y * y + z * z); p.push(x / l, y / l, z / l); } return id; };
      for (let a = 0; a < 3; a++) for (const s of [0, n]) {
        const u = (a + (s ? 1 : 2)) % 3, v = (a + (s ? 2 : 1)) % 3, corners = new Uint32Array(w * w); at[a] = s;
        for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { at[u] = i; at[v] = j; corners[j * w + i] = point(); }
        grid(tri, n, n, corners);
      }
    } else {
      const long = Math.max(...half), a = Math.max(1, Math.round(n * half[0] / long)), b = Math.max(1, Math.round(n * half[1] / long));
      for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) p.push(...sample(0,i,j,a,b));
      grid(tri, a, b);
    }
    return { p, indices: Uint32Array.from(tri), cell: (round ? Math.PI / 2 : 2) / n };
  }
  /** A point of the plain shape, h metres out from it. */
  const put = (p, i, h, out) => { if (round) { const r = radius + h; for (let k = 0; k < 3; k++) out[i + k] = p[i + k] * r + centre[k]; } else for (let k = 0; k < 3; k++) out[i + k] = p[i + k] * reach + centre[k] + (k === axis ? h * sign : 0); };
  /** The land as one mesh. detail: how many squares there are along a side of the ball (it has six), or along the longer side of a flat one. */
  function build({ detail = 64 } = {}) {
    return surface(plain(detail));
  }
  function surface({ p, indices, cell }, origin, precise) {
    const count = p.length / 3, positions = new (precise ? Float64Array : Float32Array)(p.length), normals = new Float32Array(p.length), out = new Float32Array(p.length), heights = new Float32Array(count), sums = new Float64Array(p.length), places = new Float64Array(p.length); let low = Infinity, high = -Infinity;
    for (let i = 0; i < count; i++) { const h = heights[i] = rise(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], cell * 1.5); low = Math.min(low, h); high = Math.max(high, h); put(p, i * 3, h, places); }
    if (origin) for (let i = 0; i < places.length; i++) places[i] -= origin[i % 3];
    positions.set(places);
    for (let t = 0; t < indices.length; t += 3) {
      const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3, ux = places[b] - places[a], uy = places[b + 1] - places[a + 1], uz = places[b + 2] - places[a + 2], vx = places[c] - places[a], vy = places[c + 1] - places[a + 1], vz = places[c + 2] - places[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      for (const i of [a, b, c]) { sums[i] += x; sums[i + 1] += y; sums[i + 2] += z; }
    }
    for (let i = 0; i < count; i++) {
      const k = i * 3, x = sums[k], y = sums[k + 1], z = sums[k + 2], l = Math.sqrt(x * x + y * y + z * z) || 1; normals[k] = x / l; normals[k + 1] = y / l; normals[k + 2] = z / l;
      colour(p[k], p[k + 1], p[k + 2], heights[i], round ? (x * p[k] + y * p[k + 1] + z * p[k + 2]) / l : sums[k + axis] * sign / l, out, k);
    }
    return { positions, normals, colours: out, indices, heights, low, high };
  }
  /** The sea as one mesh, or null. It is lighter where it is shallow, and pale where it would be frozen. glows says it is lava. */
  function water({ detail = 64 } = {}) {
    if (!wet) return null;
    return sea(plain(detail));
  }
  function sea({ p, indices, cell }, origin, heights) {
    const count = p.length / 3, positions = new Float32Array(p.length), normals = new Float32Array(p.length), out = new Float32Array(p.length), [, , , , , top, , shallow, deep] = colours;
    const q = origin ? [] : positions;
    for (let i = 0; i < p.length; i += 3) {
      const h = heights ? heights[i/3] : rise(p[i], p[i + 1], p[i + 2], cell * 1.5);
      put(p, i, 0, q);
      if (origin) for (let k=0;k<3;k++) positions[i+k] = q[i+k] - origin[k]; if (round) for (let k = 0; k < 3; k++) normals[i + k] = p[i + k]; else normals[i + axis] = sign;
      const d = ease(0, .3, -h / (set.relief * reach || 1)), n = noise(p[i] * 6, p[i + 1] * 6, p[i + 2] * 6), ice = look.cold && round ? ease(look.cold * .3 - .1, look.cold * .3 - .2, 1 - p[i + 1] * p[i + 1] + .1 * n) : 0;
      for (let k = 0; k < 3; k++) out[i + k] = mixTo(mixTo(shallow[k], deep[k], look.glow ? clampTo(.5 + n * 1.2, 0, 1) : d), top[k], ice);
    }
    return { positions, normals, colours: out, indices, count, glows: !!look.glow };
  }
  // Patches use the same axes and angular spacing as plain(). Exact end points keep the six faces together.
  const side = 32, faces = round ? 6 : 1, span = (round ? Math.PI / 2 : 2) * reach;
  const depth = Math.max(0, Math.min(20, Math.ceil(Math.log2(span / (side * .5)))));
  function sample(face, i, j, n, rows = n) {
    const q = [0, 0, 0];
    if (!round) { q[A] = (2 * i / n - 1) * half[0] / reach; q[B] = (2 * j / rows - 1) * half[1] / reach; return q; }
    const a = face >> 1, positive = face & 1;
    const bend = t => t === 0 ? -1 : t === n ? 1 : Math.tan((2 * t / n - 1) * Math.PI / 4);
    q[a] = positive ? 1 : -1;
    q[(a + (positive ? 1 : 2)) % 3] = bend(i);
    q[(a + (positive ? 2 : 1)) % 3] = bend(j);
    const l = Math.sqrt(q[0] ** 2 + q[1] ** 2 + q[2] ** 2);
    return q.map(x => x / l);
  }
  // Keep a bounded set of centres. The same tiles are reconsidered as the eye moves.
  const centres = new Map();
  function tile(face, level, x, y) {
    const n = 2 ** level;
    if (![face, level, x, y].every(Number.isInteger) || face < 0 || face >= faces || level < 0 || level > depth || x < 0 || x >= n || y < 0 || y >= n) throw RangeError('Invalid terrain patch');
    const key = face + '/' + level + '/' + x + '/' + y;
    let origin = centres.get(key);
    if (!origin) {
      origin = [];
      put(sample(face, 2 * x + 1, 2 * y + 1, 2 * n), 0, 0, origin);
      if (centres.size >= 512) centres.clear();
      centres.set(key, origin);
    }
    return { face, level, x, y, key, origin: origin.slice(), cell: span / (side * n) };
  }
  /** Select whole groups of four. Keep the parent until the last child arrives. */
  function patches({ eye, pixels, limit = 128, previous = [], ready = () => true }) {
    if (eye?.length !== 3 || !Array.from(eye).every(Number.isFinite) || !Number.isFinite(pixels) || pixels <= 0 || !Number.isInteger(limit) || limit < faces || limit > 128) throw RangeError('Invalid terrain view');
    const split = new Set(), was = new Set(previous), pending = [], leaves = new Map();
    const add = t => {
      const d = Math.hypot(t.origin[0] - eye[0], t.origin[1] - eye[1], t.origin[2] - eye[2]);
      const distance = Math.max(t.cell, d - t.cell * side * .75);
      const error = pixels * t.cell * (.15 + set.relief) / distance;
      t.priority = error / (was.has(t.key) ? 1.6 : 2.2);
      leaves.set(t.key, t);
    };
    for (let f = 0; f < faces; f++) add(tile(f, 0, 0, 0));
    while (leaves.size + 3 <= limit) {
      let best;
      for (const t of leaves.values()) if (t.level < depth && t.priority > 1 && (!best || t.priority > best.priority)) best = t;
      if (!best) break;
      const { face, level, x, y } = best, children = [];
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) children.push(tile(face, level + 1, x * 2 + i, y * 2 + j));
      const missing = children.filter(t => !ready(t));
      if (missing.length) { pending.push(...missing); best.priority = 0; continue; }
      leaves.delete(best.key); split.add(best.key); children.forEach(add);
    }
    return { draw: [...leaves.values()], pending, split: [...split] };
  }
  /** Local coordinates for drawing and for collision. The optional skirt is for drawing only. */
  function patch({ face, level, x, y }, { skirt = true, water = false } = {}) {
    const info = tile(face, level, x, y), n = side * 2 ** level, w = side + 1, p = [], tri = [], edge = [];
    for (let j = 0; j <= side; j++) for (let i = 0; i <= side; i++) p.push(...sample(face, side * x + i, side * y + j, n));
    grid(tri, side, side);
    const mesh = surface({ p, indices: Uint32Array.from(tri), cell: 0 }, info.origin, !skirt);
    // Use the same slope on both sides of an edge, even across faces or levels.
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
      if (i && i < side && j && j < side) continue;
      const k = (j * w + i) * 3, r = p.slice(k, k + 3), up = round ? r : [0,0,0], e = .25 / reach;
      if (!round) up[axis] = sign;
      const gradient = r.map((_, c) => {
        const at = d => {
          const b = r.slice(); b[c] += d;
          const l = round ? Math.hypot(...b) : 1;
          return rise(b[0]/l, b[1]/l, b[2]/l, 0);
        };
        return (at(e) - at(-e)) / (.5 * (round ? 1 + mesh.heights[k/3] / reach : 1));
      });
      const normal = up.map((v,c) => !round && c === axis ? v : v - gradient[c]);
      const l = Math.hypot(...normal) || 1;
      let slope = 0;
      for (let c = 0; c < 3; c++) { mesh.normals[k+c] = normal[c]/l; slope += up[c]*mesh.normals[k+c]; }
      colour(...r, mesh.heights[k/3], slope, mesh.colours, k);
    }
    if (!skirt) return { ...info, ...mesh };
    if (water && wet && mesh.low < 0) mesh.water = sea({p, indices:mesh.indices},info.origin,mesh.heights);
    for (let i = 0; i < side; i++) edge.push(i);
    for (let i = 0; i < side; i++) edge.push(i * w + side);
    for (let i = 0; i < side; i++) edge.push(w * w - 1 - i);
    for (let i = 0; i < side; i++) edge.push((side - i) * w);
    const count = w * w, drop = info.cell * 2;
    for (const name of ['positions', 'normals', 'colours', 'heights']) {
      const src = mesh[name], stride = name === 'heights' ? 1 : 3, dst = new Float32Array((count + edge.length) * stride);
      dst.set(src);
      edge.forEach((k, i) => {
        for (let c = 0; c < stride; c++) {
          const down = name === 'positions' ? (round ? p[k * 3 + c] : c === axis ? sign : 0) : name === 'heights' ? 1 : 0;
          dst[(count + i) * stride + c] = src[k * stride + c] - down * drop;
        }
      });
      mesh[name] = dst;
    }
    edge.forEach((k, i) => { const j = (i + 1) % edge.length; quad(tri, edge[j], k, count + i, count + j); });
    return { ...info, ...mesh, indices: Uint32Array.from(tri) };
  }
  // Decoration has its own grid. Splitting a visible ground patch never rerolls a tree.
  const scatterLevel = Math.max(0, depth - 1);
  function scatter(face, x, y, density = 1) {
    tile(face, scatterLevel, x, y);
    if (!Number.isFinite(density) || density < 0 || density > 1) throw RangeError('Invalid scatter density');
    const cells = 8, n = cells * 2 ** scatterLevel, places = [];
    const vertical = [0, 0, 0]; vertical[axis] = sign;
    const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
    const area = round ? 1 : half[0] * half[1] / (reach * reach);
    for (let i = x*cells; i < (x+1)*cells; i++) for (let j = y*cells; j < (y+1)*cells; j++) {
      const draw = k => chance(i, j, face*16+k, set.seed);
      if (draw(1) >= density * area * Math.min(1, (span/n/3)**2)) continue;
      const q = sample(face, i+.12+.76*draw(2), j+.12+.76*draw(3), n);
      const h = rise(...q, 0);
      if (wet && h <= 0) continue;
      const p = [], up = round ? q : vertical;
      put(q, 0, h, p);
      const r = cross(up, Math.abs(up[1]) < .9 ? [0,1,0] : [1,0,0]), length = Math.hypot(...r);
      const right = r.map(v => v / length), forward = cross(right, up);
      const slope = v => (height(...p.map((a,k) => a + .25*v[k])) - h) * 4;
      const level = 1 / Math.hypot(1, slope(right), slope(forward));
      if (level < .72) continue;
      const { wetness, arid, steep, snow, beach } = colour(...q, h, level);
      const growth = set.preset === 'earth' ? (1-arid)*(1-steep)*(1-snow)*(1-beach) : 0;
      const roll = draw(4);
      const kind = roll < .12 ? 'rock' : roll < .12+.22*growth*wetness ? 'tree' : roll < .12+.8*growth ? 'grass' : null;
      if (!kind) continue;
      places.push({ kind, p, up, size: .65 + draw(5)*.7, angle: draw(6)*Math.PI*2 });
    }
    return places;
  }
  return { scatterLevel, scatter, heightBound: 32 * scale + (edits ? edits.bound*reach : 0), patches, patch, settings: set, round, radius: round ? radius : null, reach, centre: [...centre], half: [...half], up: [axis, sign], relief: set.relief * reach, height, build, water };
}
