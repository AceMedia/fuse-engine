// ---- for scenes that are built while somebody is already in them: sharing out the work, waiting when far away, shaders ahead of time, and heights worked out before.
// One time limit a frame for every job that builds a piece at a time. Each job taking "only" a few milliseconds soon adds up to a long frame.
// ask(id, want) is how long that job may take now, 0 for not this frame. Then say what it took with spent(ms). A job that has been turned away `turns` frames running goes ahead of those
// that have waited less, whatever order they ask in, so nothing starves and nobody has to break the limit to be heard.
FuseEngine.share = ({ ms = 7, turns = 2, now = () => performance.now() } = {}) => {
  let used = 0, n = 0; const jobs = new Map; const it = {
    frame() { used = 0; n++; }, get used() { return used; },
    ask(id, want = ms) {
      const me = jobs.get(id) || { waits: 0, at: n }; if (me.at < n - 1) me.waits = 0; me.at = n; jobs.set(id, me); let go = used < ms;
      if (go) for (const q of jobs.values()) if (q !== me && q.waits >= turns && q.waits > me.waits && q.at === n - 1) { go = false; break; } // it asked last frame and has yet to ask in this one, so I leave it the room
      if (go) { me.waits = 0; return want; } me.waits++; return 0;
    },
    spent(t) { if (t > 0) used += t; },
    // both at once: work(ms) is called if there is time, and timed. True if it was called.
    run(id, work, want = ms) { const left = it.ask(id, want); if (!left) return false; const t = now(); try { work(left); } finally { it.spent(now() - t); } return true; },
    forget(id) { jobs.delete(id); }
  }; return it;
};
// Gather up changes and redo the work once in a while, not every time. mark() says something changed; due(far) is true when it is time: at once when near, every `ms` when far.
FuseEngine.pace = ({ ms = 700, now = () => performance.now() } = {}) => {
  let old = true, at = -Infinity; return { mark() { old = true; }, get waiting() { return old; }, due(far = true) { const t = now(); if (!old || far && t - at < ms) return false; old = false; at = t; return true; }, clear() { old = true; at = -Infinity; } };
};
// Keep a sorted list of what is in view for a few frames and draw it again. Make the list with wider edges (engine.inView(pad)), and keep(camera) says whether it will still do.
// turn: radians it may turn; move: how far it may travel; lens: how much the zoom may change, as a share.
FuseEngine.hold = ({ frames = 3, ms = 100, turn = .055, move = 1.5, lens = .05, now = () => performance.now() } = {}) => {
  const look = c => { const m = c.matrix || M.look(c.position || [0, 0, 5], c.target || [0, 0, 0], c.up), k = [0, 4, 8].map(o => V.norm([m[o], m[o + 1], m[o + 2]])), t = c.projectionMatrix ? 1 / c.projectionMatrix[5] : c.projection === 'orthographic' ? c.orthoHeight || 2 : c.lens ? 1 / c.lens : Math.tan((c.fovY || .69) / 2); return { at: [m[12], m[13], m[14]], fwd: k[2], up: k[1], t, kind: c.projectionMatrix ? c.projectionMatrix[11] : c.projection }; };
  let was = null, n = 0, at = 0, held = 0, made = 0; const angle = (a, b) => 2 * Math.asin(clamp(V.len(V.sub(a, b)) / 2, 0, 1)); return {
    // true: draw the last list again. False: make a new one now, which this takes as made for the camera it was given.
    keep(camera) { const c = look(camera), t = now(); if (was && n < frames && t - at <= ms && c.kind === was.kind && angle(c.fwd, was.fwd) <= turn && angle(c.up, was.up) <= turn && V.len(V.sub(c.at, was.at)) <= move && Math.abs(c.t / was.t - 1) <= lens) { n++; held++; return true; } was = c; n = 0; at = t; made++; return false; },
    clear() { was = null; }, get held() { return held; }, get made() { return made; }
  };
};
// Shaders of your own, built in the background before they are first needed. A finished program can still be built again by its first draw, into two targets or from whole-number
// corners for one, so a rehearsal draws it once out of sight: three corners on one spot, into targets of a single dot.
FuseEngine.shaders = (gl, { every = 30 } = {}) => {
  const list = new Map, par = gl.getExtension('KHR_parallel_shader_compile'); let timer = 0, dead = false; const waiting = [];
  const settled = q => q.state === 'ready' || q.state === 'failed', kick = () => { if (par && !timer && !dead) timer = setTimeout(settle, every); };
  const finish = q => {
    if (settled(q) || gl.isContextLost()) return; if (!gl.getProgramParameter(q.p, gl.LINK_STATUS)) { q.why = q.parts.map(s => gl.getShaderInfoLog(s) || '').join('\n') + (gl.getProgramInfoLog(q.p) || ''); q.state = 'failed'; gl.deleteProgram(q.p); q.p = null; }
    else { gl.getUniformLocation(q.p, 'fuse'); if (q.rehearse && par) try { rehearse(gl, q.p, q.rehearse); } catch (e) { q.unrehearsed = String(e.message || e); } q.state = 'ready'; } q.parts.forEach(s => gl.deleteShader(s)); q.parts = [];
  };
  const launch = q => { if (settled(q)) return; q.p = gl.createProgram(); q.parts = q.from.map(([k, src]) => { const s = gl.createShader(k); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(q.p, s); return s; }); gl.linkProgram(q.p); };
  // no extension: one at a time, for the reason given at Line
  const line = par ? null : new Line(gl, launch, finish, () => waiting.splice(0).forEach(f => f()));
  const settle = () => { timer = 0; if (dead) return; let left = false; if (!gl.isContextLost()) for (const q of list.values()) { if (settled(q)) continue; if (gl.getProgramParameter(q.p, par.COMPLETION_STATUS_KHR)) { finish(q); if ([...list.values()].some(x => !settled(x))) left = true; break; } left = true; } // one a turn, so the page breathes in between
    if (left) kick(); else waiting.splice(0).forEach(f => f()); };
  const need = name => { const q = list.get(name); if (!q) throw new FuseError('unsupported', `There is no shader called ${name} here.`); return q; };
  return {
    add(name, vertex, fragment, { rehearse = null } = {}) { if (list.has(name)) throw new FuseError('unsupported', `There is already a shader called ${name}.`); const q = { p: null, from: [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]], parts: [], rehearse: rehearse === true ? {} : rehearse, state: 'building', why: '' }; list.set(name, q); if (line) line.add(q); else { launch(q); kick(); } },
    // Finished, rehearsed and safe to use without a wait? Leave the effect out until it is.
    ready(name) { const q = need(name); if (line) line.first(q); return q.state === 'ready'; },
    // The program, and it is yours from here. If it is not ready yet this waits for it, as if you had built it there and then.
    take(name) { const q = need(name); if (gl.isContextLost()) return null; if (!q.p && q.state === 'building') launch(q); finish(q); list.delete(name); if (q.state === 'failed') throw new FuseError('unsupported', `The ${name} shader did not compile here: ${q.why.slice(0, 1500)}`); return q.p; },
    all() { return new Promise(k => { if ([...list.values()].every(settled)) k(); else { waiting.push(k); kick(); } }); }, get failed() { return [...list].filter(([, q]) => q.state === 'failed').map(([name, q]) => ({ name, why: q.why })); },
    dispose() { dead = true; line?.stop(); clearTimeout(timer); for (const q of list.values()) { q.parts.forEach(s => gl.deleteShader(s)); if (q.p) gl.deleteProgram(q.p); } list.clear(); waiting.splice(0).forEach(f => f()); }
  };
};
// how: colours, the formats drawn into ([RGBA8] unless told; [] for depth alone); depth: a depth format; attributes: { aJoints: { size: 4, type: gl.UNSIGNED_BYTE, integer: false, normalized: false } }.
// Everything it touches is put back.
function rehearse(gl, p, how) {
  const get = k => gl.getParameter(k), old = { p: get(gl.CURRENT_PROGRAM), v: get(gl.VERTEX_ARRAY_BINDING), d: get(gl.DRAW_FRAMEBUFFER_BINDING), r: get(gl.READ_FRAMEBUFFER_BINDING), a: get(gl.ARRAY_BUFFER_BINDING), k: get(gl.RENDERBUFFER_BINDING), u: get(gl.ACTIVE_TEXTURE), b: get(gl.UNIFORM_BUFFER_BINDING), w: get(gl.VIEWPORT) };
  const S = [gl.SAMPLER_2D_SHADOW, gl.SAMPLER_2D_ARRAY_SHADOW, gl.SAMPLER_CUBE_SHADOW], ANY = [gl.SAMPLER_2D, gl.SAMPLER_3D, gl.SAMPLER_CUBE, gl.SAMPLER_2D_ARRAY, gl.INT_SAMPLER_2D, gl.INT_SAMPLER_3D, gl.INT_SAMPLER_CUBE, gl.INT_SAMPLER_2D_ARRAY, gl.UNSIGNED_INT_SAMPLER_2D, gl.UNSIGNED_INT_SAMPLER_3D, gl.UNSIGNED_INT_SAMPLER_CUBE, gl.UNSIGNED_INT_SAMPLER_2D_ARRAY, ...S], KINDS = [[gl.TEXTURE_2D, gl.TEXTURE_BINDING_2D], [gl.TEXTURE_2D_ARRAY, gl.TEXTURE_BINDING_2D_ARRAY], [gl.TEXTURE_3D, gl.TEXTURE_BINDING_3D], [gl.TEXTURE_CUBE_MAP, gl.TEXTURE_BINDING_CUBE_MAP]];
  const colours = how.colours || [gl.RGBA8], fb = gl.createFramebuffer(), rbs = [], buf = gl.createBuffer(), vao = gl.createVertexArray(), units = [], blocks = [], generic = [], keep = [], depths = []; const top = get(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS) - 1;
  try {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); const target = (fmt, at) => { const r = gl.createRenderbuffer(); rbs.push(r); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorage(gl.RENDERBUFFER, fmt, 1, 1); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r); };
    colours.forEach((f, i) => target(f, gl.COLOR_ATTACHMENT0 + i)); if (how.depth || !colours.length) target(how.depth || gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT); gl.drawBuffers(colours.length ? colours.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]); gl.viewport(0, 0, 1, 1); gl.useProgram(p);
    // a unit to itself for every texture the shader reads, counted down from the last: empty, or a depth picture of one dot for a shadow map
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); if (!ANY.includes(a.type)) continue; for (let j = 0; j < a.size; j++) { const l = gl.getUniformLocation(p, a.name.replace(/\[0\]$/, '') + (a.size > 1 ? `[${j}]` : '')), u = top - units.length; if (!l || u < 0) continue; keep.push([l, gl.getUniform(p, l)]); gl.activeTexture(gl.TEXTURE0 + u); units.push([u, KINDS.map(([, b]) => get(b)), get(gl.SAMPLER_BINDING)]); gl.bindSampler(u, null); KINDS.forEach(([k]) => gl.bindTexture(k, null)); if (S.includes(a.type)) { const k = a.type === gl.SAMPLER_2D_SHADOW ? gl.TEXTURE_2D : a.type === gl.SAMPLER_CUBE_SHADOW ? gl.TEXTURE_CUBE_MAP : gl.TEXTURE_2D_ARRAY, t = gl.createTexture(); depths.push(t); gl.bindTexture(k, t); if (k === gl.TEXTURE_2D_ARRAY) gl.texStorage3D(k, 1, gl.DEPTH_COMPONENT16, 1, 1, 1); else gl.texStorage2D(k, 1, gl.DEPTH_COMPONENT16, 1, 1); gl.texParameteri(k, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(k, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(k, gl.TEXTURE_MAG_FILTER, gl.NEAREST); } gl.uniform1i(l, u); } }
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORM_BLOCKS); i < n; i++) { const at = gl.getActiveUniformBlockParameter(p, i, gl.UNIFORM_BLOCK_BINDING), b = gl.createBuffer(); blocks.push([at, gl.getIndexedParameter(gl.UNIFORM_BUFFER_BINDING, at), gl.getIndexedParameter(gl.UNIFORM_BUFFER_START, at), gl.getIndexedParameter(gl.UNIFORM_BUFFER_SIZE, at), b]); gl.bindBuffer(gl.UNIFORM_BUFFER, b); gl.bufferData(gl.UNIFORM_BUFFER, gl.getActiveUniformBlockParameter(p, i, gl.UNIFORM_BLOCK_DATA_SIZE), gl.STATIC_DRAW); gl.bindBufferBase(gl.UNIFORM_BUFFER, at, b); }
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, 256, gl.STATIC_DRAW); const INTS = [gl.INT, gl.INT_VEC2, gl.INT_VEC3, gl.INT_VEC4], UINTS = [gl.UNSIGNED_INT, gl.UNSIGNED_INT_VEC2, gl.UNSIGNED_INT_VEC3, gl.UNSIGNED_INT_VEC4];
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i < n; i++) { const a = gl.getActiveAttrib(p, i), l = gl.getAttribLocation(p, a.name), h = how.attributes && how.attributes[a.name], whole = INTS.includes(a.type) ? gl.INT : UINTS.includes(a.type) ? gl.UNSIGNED_INT : 0; if (l < 0) continue; const columns = { [gl.FLOAT_MAT2]: 2, [gl.FLOAT_MAT3]: 3, [gl.FLOAT_MAT4]: 4 }[a.type] || 1;
      for (let c = 0; c < columns; c++) { gl.enableVertexAttribArray(l + c); if (whole || h && h.integer) gl.vertexAttribIPointer(l + c, h && h.size || 4, h && h.type || whole, 0, 0); else gl.vertexAttribPointer(l + c, h && h.size || 4, h && h.type || gl.FLOAT, !!(h && h.normalized), 0, 0); } generic.push(l); }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  } finally {
    gl.useProgram(p); keep.forEach(([l, v]) => gl.uniform1i(l, v)); units.forEach(([u, t, s]) => { gl.activeTexture(gl.TEXTURE0 + u); KINDS.forEach(([k], i) => gl.bindTexture(k, t[i])); gl.bindSampler(u, s); }); gl.activeTexture(old.u);
    blocks.forEach(([at, b, from, size, mine]) => { if (b && size) gl.bindBufferRange(gl.UNIFORM_BUFFER, at, b, from, size); else gl.bindBufferBase(gl.UNIFORM_BUFFER, at, b); gl.deleteBuffer(mine); }); gl.bindBuffer(gl.UNIFORM_BUFFER, old.b);
    gl.useProgram(old.p); gl.bindVertexArray(old.v); gl.bindBuffer(gl.ARRAY_BUFFER, old.a); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, old.d); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, old.r); gl.bindRenderbuffer(gl.RENDERBUFFER, old.k); gl.viewport(...old.w); gl.deleteVertexArray(vao); gl.deleteBuffer(buf); gl.deleteFramebuffer(fb); rbs.forEach(r => gl.deleteRenderbuffer(r)); depths.forEach(t => gl.deleteTexture(t));
  }
}
// Heights of the ground on a grid, remembered to the last digit, and written to a file so the next visitor need not work them out. Unlike record and replay they can be asked for in any order.
// key names the ground: put into it everything the heights depend on. A file for another key, a damaged one, or one with a single height that differs from the real sum is left alone.
const HEIGHTS = 0x32485546, SIDE = 2 ** 25, markOf = (a, h = 2166136261, from = 0) => { for (let i = from; i < a.length; i++) h = Math.imul(h ^ a[i], 16777619); return h >>> 0; }, nameOf = key => { const b = new TextEncoder().encode(String(key)); return [markOf(b), markOf(b, 0x9747b28c)]; };
FuseEngine.heights = (work, { step = .25, key = '', most = 2e5, check = 64 } = {}) => {
  if (!(step > 0 && isFinite(step))) throw new FuseError('unsupported', 'The step must be above nought.'); const notes = new Map; let name = nameOf(key), sums = 0, state = 'working them out';
  const spot = (i, j) => (i + SIDE) * 2 * SIDE + j + SIDE, sum = (i, j) => { sums++; return +work(i * step, j * step); }, inside = i => i >= -SIDE && i < SIDE;
  const corner = (i, j) => { if (!inside(i) || !inside(j)) return sum(i, j); const k = spot(i, j); let v = notes.get(k); if (v === undefined) { v = sum(i, j); if (notes.size >= most) notes.clear(); notes.set(k, v); } return v; };
  const read = bytes => {
    const a = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), d = new DataView(a.buffer, a.byteOffset, a.byteLength); if (a.length < 32 || d.getUint32(0, true) !== HEIGHTS) return 'not a file of heights'; const n = d.getUint32(4, true); if (markOf(a, 2166136261, 32) !== d.getUint32(24, true)) return 'damaged'; if (d.getFloat64(8, true) !== step || d.getUint32(16, true) !== name[0] || d.getUint32(20, true) !== name[1]) return 'other ground'; if (!n || n > most || n * 9 > a.length - 32) return n > most ? 'too many heights' : 'damaged';
    const K = new Float64Array(n), H = new Float64Array(n), o = new Uint8Array(H.buffer); let p = 32, k = 0; for (let i = 0; i < n; i++) { let m = 1, c; do { if (p >= a.length || m > 2 ** 49) return 'damaged'; c = a[p++]; k += (c & 127) * m; m *= 128; } while (c > 127); K[i] = k; } if (a.length - p !== n * 8) return 'damaged'; for (let b = 0; b < 8; b++) for (let i = 0; i < n; i++) o[i * 8 + b] = a[p++]; return [K, H];
  };
  return {
    corner, // the height at a corner of the grid, by its two whole numbers
    at(x, z) { const u = x / step, v = z / step, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, a = corner(i, j), b = s ? corner(i + 1, j) : a, c = t ? corner(i, j + 1) : a, e = s && t ? corner(i + 1, j + 1) : s ? b : c; return (a * (1 - s) + b * s) * (1 - t) + (c * (1 - s) + e * s) * t; }, // anywhere, evenly between the four corners round it
    // Hand over a file. True if its heights are in use now. `why` says what happened; false costs nothing but the time, and every height is a sum as before.
    offer(bytes) {
      let r; try { r = read(bytes); } catch { r = 'not a file of heights'; } if (typeof r === 'string') { state = r; return false; } const [K, H] = r, n = K.length, each = Math.max(1, Math.floor(n / Math.max(1, check)));
      for (let q = 0; q < n; q++) { let v = notes.get(K[q]); if (v === undefined && q % each === 0) v = sum(Math.floor(K[q] / (2 * SIDE)) - SIDE, K[q] % (2 * SIDE) - SIDE); if (v !== undefined && !Object.is(v, H[q])) { state = 'different heights'; return false; } } if (notes.size + n > most) notes.clear(); for (let q = 0; q < n; q++) notes.set(K[q], H[q]); state = 'ready made'; return true;
    },
    // Everything asked so far, as a file. It squeezes well, so serve it compressed.
    bytes() { const all = [...notes].filter(([, v]) => isFinite(v)).sort((a, b) => a[0] - b[0]), n = all.length, H = new Float64Array(all.map(x => x[1])), o = new Uint8Array(H.buffer), out = []; let last = 0; for (const [k] of all) { let d = k - last; last = k; while (d > 127) { out.push(d % 128 + 128); d = Math.floor(d / 128); } out.push(d); } const a = new Uint8Array(32 + out.length + n * 8), d = new DataView(a.buffer); a.set(out, 32); let p = 32 + out.length; for (let b = 0; b < 8; b++) for (let i = 0; i < n; i++) a[p++] = o[i * 8 + b]; d.setUint32(0, HEIGHTS, true); d.setUint32(4, n, true); d.setFloat64(8, step, true); d.setUint32(16, name[0], true); d.setUint32(20, name[1], true); d.setUint32(24, markOf(a, 2166136261, 32), true); return a; },
    // The ground has changed: forget the lot. Give the new key if there is one.
    clear(next) { notes.clear(); if (next !== undefined) name = nameOf(next); state = 'working them out'; }, get why() { return state; }, get known() { return notes.size; }, get sums() { return sums; }
  };
};
