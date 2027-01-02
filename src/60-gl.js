// ---- the graphics card: programs that compile in the background, targets, tables, and a record of what is held so it can all be freed
const hidden = () => typeof document !== 'undefined' && document.hidden;
// Why a browser would not start WebGL 2: a fixed word for a page to act on, and a plain sentence to show people.
const REFUSED = {
  'no-webgl2': 'This browser has no WebGL 2, or it is switched off in the browser\u2019s settings. A current version of the browser with its usual settings should work.',
  'blocked-by-browser': 'This browser can show 3D, but it has turned WebGL 2 off on this device. Its graphics settings, or a newer graphics driver, may bring it back.',
  'acceleration-off': 'This browser can show 3D, but its graphics acceleration is off or did not start. Turn it on in the browser\u2019s settings, then open the browser again.',
  busy: 'The graphics card is too busy to show 3D here, or too many 3D views are open. Close some of them and try again.',
  lost: 'The graphics card stopped, and the browser is holding 3D back for now. Reload the page, and if that does not help, restart your browser.',
  'missing-feature': 'This graphics card or browser is missing something the viewer needs (float pictures). A newer device should work.',
  unknown: 'The browser would not start 3D here, and did not give a reason we know. Trying again, or opening the browser again, may help.'
};
let drew = false; // 3D has worked on this page, so a refusal now is not about what the browser can do
const whyNot = said => typeof WebGL2RenderingContext === 'undefined' ? 'no-webgl2' : /context loss/i.test(said) ? 'lost' : drew || /too many|out of memory|resources|timed? ?out/i.test(said) ? 'busy' : /0xffff|bindtocurrentsequence|gpu process|exhausted|software/i.test(said) ? 'acceleration-off' : /webgl2:false|restrict|block|allowed|disabled/i.test(said) ? 'blocked-by-browser' : 'unknown';
const refusal = (reason, detail = '', code = 'unsupported') => Object.assign(new FuseError(code, REFUSED[reason]), { reason, detail });
// Is the browser drawing in software, without the card? The card's name cannot say: Firefox gives a made-up one. So it is first asked for a context that must not be slow. Only when that is refused, and the same wishes without it are granted, is it slow.
const SLOW = 'This browser is drawing without your graphics card, so 3D will be slow. Restart your browser. If that does not help, turn on graphics acceleration in its settings.', SOFT = /swiftshader|llvmpipe|softpipe|basic render|software/i;
const slowHere = () => { const ask = most => { const gl = blankCanvas().getContext('webgl2', { failIfMajorPerformanceCaveat: most }); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return !!gl; }; return !ask(true) && ask(false); };
// A browser may refuse one set of wishes and grant the next, so gentler ones follow the first. The same canvas will do: a refused one is left as it was, and only belongs to a kind of drawing once that has started.
const asked = new WeakMap; // a canvas used before gives the context it had, whatever is asked, so what was found then still counts
function askFor(canvas, power = 'high-performance') {
  let said = ''; const hear = e => { said = e.statusMessage || said; }, wish = { alpha: true, antialias: false, depth: false, premultipliedAlpha: true, preserveDrawingBuffer: false }; canvas.addEventListener?.('webglcontextcreationerror', hear);
  try { for (const [i, more] of [{ powerPreference: power, failIfMajorPerformanceCaveat: true }, { powerPreference: power }, {}, { powerPreference: 'low-power', failIfMajorPerformanceCaveat: false }].entries()) { const gl = canvas.getContext('webgl2', { ...wish, ...more }); if (gl) { if (!asked.has(canvas)) asked.set(canvas, i === 1); return { gl, slow: asked.get(canvas), known: i < 2 }; } } } finally { canvas.removeEventListener?.('webglcontextcreationerror', hear); }
  throw refusal(whyNot(said), said.replace(/\s+/g, ' ').trim().slice(0, 300));
}
// For a browser that cannot say whether a program is finished (Firefox has no KHR_parallel_shader_compile). Asking waits for that program and for all that were begun before it: sixteen begun at once stopped
// the page for two seconds. So they are built one after another. A fence behind each tells when the card has got that far, without waiting, and only in a later turn is it asked how it went.
// No more than a few milliseconds of a frame are spent here, but one program cannot be cut into pieces: where the fence does not cover the work, the longest stop is that one program.
// While one is being built the card does nothing else, and a browser about to show a canvas that was just drawn on stops the page for it. So the live view skips its turn while busy, and gets a frame to itself before the next is begun.
const SHARE = 4, aFrame = () => new Promise(k => { const t = setTimeout(k, 100); if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { clearTimeout(t); k(); }); }).then(() => soon());
class Line {
  constructor(gl, begin, end, rest = () => { }) { Object.assign(this, { gl, begin, end, rest, list: [], on: false, dead: false, held: 0, busy: false, view: false }); }
  add(q) { this.list.push(q); if (!this.on) this.run(); }
  first(q) { const i = this.list.indexOf(q); if (i > 0) this.list.unshift(...this.list.splice(i, 1)); }
  stop() { this.dead = true; this.list.length = 0; }
  async run() {
    const { gl } = this, gone = () => this.dead || gl.isContextLost(); let spent = 0; const timed = (f, q) => { const t = performance.now(); f(q); spent += performance.now() - t; }, turn = async () => { if (spent <= SHARE) return soon(); await new Promise(k => setTimeout(k, 16)); spent = 0; };
    this.on = true; try { while (true) {
      await turn(); if (this.list.length && this.view) { this.view = false; await aFrame(); } while (this.held && !gone()) { await soon(true); if (!this.held) await aFrame(); } const q = this.list.shift(); if (!q || gone()) break; this.busy = true; if (!q.p) timed(this.begin, q); const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), t = performance.now(); gl.flush();
      do await soon(performance.now() - t > 30); while (!gone() && f && gl.clientWaitSync(f, 0, 0) === gl.TIMEOUT_EXPIRED); this.busy = false; if (gone()) break; if (f) gl.deleteSync(f); await turn(); if (gone()) break; timed(this.end, q);
    } } finally { this.on = this.busy = false; this.rest(); }
  }
}
class GL {
  constructor(canvas, opt) {
    const got = askFor(canvas, opt.powerPreference), gl = this.gl = got.gl; if (gl.isContextLost()) throw refusal('lost', '', 'context-lost');
    if (!gl.getExtension('EXT_color_buffer_float')) throw refusal('missing-feature'); drew = true;
    this.blend32 = !!gl.getExtension('EXT_float_blend'); this.par = gl.getExtension('KHR_parallel_shader_compile'); this.aniso = gl.getExtension('EXT_texture_filter_anisotropic'); this.max = gl.getParameter(gl.MAX_TEXTURE_SIZE); this.deep = Math.min(2048, gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS) || 256); this.maxRb = Math.min(this.max, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)); this.held = new Map; this.bytes = 0; this.progs = {}; const ms = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES); this.ms = ms && ms.length ? Math.min(4, ms[0]) : 0; const m8 = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA8, gl.SAMPLES); this.ms8 = m8 && m8.length ? Math.min(4, m8[0]) : 0; this.finest = this.aniso ? Math.min(8, gl.getParameter(this.aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) : 1; // all asked now: in Firefox a question later on waits for whatever shader is being built
    this.none = this.tex2(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); this.noneA = this.arr(1, 1, 1, gl.RGBA8, 1, gl.LINEAR); this.noneU = this.tex2(1, 1, gl.RGBA32UI, gl.RGBA_INTEGER, gl.UNSIGNED_INT, new Uint32Array(4)); this.noneS = this.shadows(1, 1); this.none3 = this.block([1, 1, 1], new Uint8Array(2)); this.vao = this.hold('VertexArray', gl.createVertexArray(), 0);
    const x = gl.getExtension('WEBGL_debug_renderer_info'); this.card = x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); this.slow = SOFT.test(this.card) || (got.known && !opt.back ? got.slow : slowHere());
    if (!this.par) this.line = new Line(gl, q => this.launch(q), q => this.finish(q));
  }
  hold(kind, o, bytes) { if (!o) throw new FuseError('context-lost', 'The graphics card stopped responding.'); this.held.set(o, { kind, bytes }); this.bytes += bytes; return o; }
  free(...all) { for (const o of all.flat()) { const h = o && this.held.get(o); if (!h) continue; this.held.delete(o); this.bytes -= h.bytes; this.gl['delete' + h.kind](o); } }
  freeAll() { this.line?.stop(); for (const o of [...this.held.keys()]) this.free(o); for (const k in this.progs) this.gl.deleteProgram(this.progs[k].p); this.progs = {}; }
  // start: begin compiling. ready: finished, without waiting. all: the same for several, and they go first. until: wait for them with the page free. use: finished, waiting if need be.
  start(name) {
    if (this.progs[name]) return this.progs[name]; const q = this.progs[name] = { name, p: null, sh: [], u: null, over: false, at: 0 }; if (this.line) this.line.add(q); else this.launch(q); return q;
  }
  launch(q) {
    const gl = this.gl, { name } = q, [kind, on] = name.split(':'), vs = PROGRAMS[kind][0], want = on == null ? null : on.split(','), fs = trim(PROGRAMS[kind][1], want).replace('//parts', partsOf(want)), p = gl.createProgram(), sh = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([t, s]) => { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); return h; }); if (PROGRAMS[kind][2]) gl.transformFeedbackVaryings(p, PROGRAMS[kind][2], gl.INTERLEAVED_ATTRIBS); gl.linkProgram(p); q.p = p; q.sh = sh; q.at = performance.now();
  }
  ready(name) { const q = this.start(name); return !!q.u || !!q.linked || (this.par ? q.linked = !!this.gl.getProgramParameter(q.p, this.par.COMPLETION_STATUS_KHR) : q.over); }
  first(names) { if (this.line) for (const n of [...names].reverse()) this.line.first(this.start(n)); }
  // for the live view: may it draw now? The line then leaves room for it
  mayDraw() { const l = this.line; if (l) l.view = true; return !l || !l.busy; }
  // a card can put off part of the work until a program's first draw, and showing the canvas would wait for that too
  // Where the browser builds them all at once nothing else stops it queueing that first draw and the showing of it as one long piece, with no frame of the page in between. So the page gets one there.
  async calm() { const l = this.line; if (l) l.held++; try { if (this.fresh) { this.fresh = false; await this.done(); if (!l) await aFrame(); } } finally { if (l) { l.held--; l.view = true; } } }
  // before first draws out of sight: let the page show what the live view has just drawn, or that would wait for them
  async clear() { if (this.line && this.fresh) await aFrame(); }
  all(names) { names.forEach(n => this.start(n)); this.first(names); return names.every(n => this.ready(n)); }
  async until(names, stop = () => { }) { while (!this.all(names)) { await soon(true); stop(); } }
  // the leanest finished program that can do all of this, or null
  best(kind, on) { const want = made(kind, on).slice(kind.length + 1).split(','); let b = null, n = 99; for (const k in this.progs) { if (!k.startsWith(kind + ':')) continue; const has = k.slice(kind.length + 1).split(','); if (has.length < n && want.every(p => !p || has.includes(p)) && !has.some(p => RARE.includes(p) && !want.includes(p)) && this.ready(k)) { b = k; n = has.length; } } return b; }
  use(name) {
    const gl = this.gl, q = this.start(name); if (!q.u) { if (!q.p) this.launch(q); this.settle(q); } else gl.useProgram(q.p);
    if (q.u.uGrassTime) this.set(q, { uGrassTime: this.grassTime ?? -1, uContact: this.grassMap?.contactTex || this.none, uContactInfo: this.grassMap?.contactInfo || [0,0,0,0] });
    if (q.u.uFold) gl.uniform1f(q.u.uFold.l, this.fold ?? -1);
    return q;
  }
  // From the line, between two frames: whoever was drawing gets their own program back. One that failed says why when it is used.
  finish(q) { if (q.u) return; const gl = this.gl, was = gl.getParameter(gl.CURRENT_PROGRAM); try { this.settle(q); } catch { /* told by use() */ } finally { q.over = true; gl.useProgram(was); } }
  settle(q) {
    const gl = this.gl, { name } = q; if (!gl.getProgramParameter(q.p, gl.LINK_STATUS)) { if (gl.isContextLost()) throw new FuseError('context-lost', 'The graphics card stopped responding.'); throw new FuseError('unsupported', `The ${name} shader did not compile here: ` + q.sh.map(h => gl.getShaderInfoLog(h)).join('\n').slice(0, 1500) + (gl.getProgramInfoLog(q.p) || '').slice(0, 500)); }
    q.ms = performance.now() - q.at; q.sh.forEach(h => gl.deleteShader(h)); q.u = {}; this.fresh = true; let unit = 0; gl.useProgram(q.p); const n = gl.getProgramParameter(q.p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(q.p, i), nm = a.name.replace('[0]', ''), l = gl.getUniformLocation(q.p, a.name), smp = { [gl.SAMPLER_2D]: [gl.TEXTURE_2D, this.none], [gl.SAMPLER_2D_ARRAY]: [gl.TEXTURE_2D_ARRAY, this.noneA], [gl.UNSIGNED_INT_SAMPLER_2D]: [gl.TEXTURE_2D, this.noneU], [gl.SAMPLER_2D_ARRAY_SHADOW]: [gl.TEXTURE_2D_ARRAY, this.noneS], [gl.SAMPLER_3D]: [gl.TEXTURE_3D, this.none3] }[a.type]; if (smp) { gl.uniform1i(l, unit); q.u[nm] = { unit: unit++, target: smp[0], none: smp[1] }; } else q.u[nm] = { l, t: a.type }; }
  }
  set(q, vals) {
    const gl = this.gl; for (const k in vals) { const u = q.u[k], v = vals[k]; if (!u || v === undefined && !u.target) continue; if (u.target) { gl.activeTexture(gl.TEXTURE0 + u.unit); gl.bindTexture(u.target, v || u.none); continue; }
      switch (u.t) { case gl.FLOAT: v.length ? gl.uniform1fv(u.l, v) : gl.uniform1f(u.l, v); break; case gl.UNSIGNED_INT: gl.uniform1ui(u.l, v); break; case gl.INT: case gl.BOOL: gl.uniform1i(u.l, v); break; case gl.FLOAT_VEC2: gl.uniform2fv(u.l, v); break; case gl.FLOAT_VEC3: gl.uniform3fv(u.l, v); break; case gl.FLOAT_VEC4: gl.uniform4fv(u.l, v); break; case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.l, false, v); break; } }
  }
  tex2(w, h, ifmt, fmt, type, data, filter, levels = 1) { const gl = this.gl, t = gl.createTexture(), size = { [gl.RGBA8]: 4, [gl.SRGB8_ALPHA8]: 4, [gl.RGBA16F]: 8, [gl.RGBA32F]: 16, [gl.RGBA32UI]: 16 }[ifmt]; this.hold('Texture', t, w * h * size * (levels > 1 ? 4 / 3 : 1)); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, levels, ifmt, w, h); const f = filter || gl.NEAREST; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); if (data) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, fmt, type, data); return t; }
  arr(w, h, n, ifmt, levels, filter) { const gl = this.gl, t = gl.createTexture(); this.hold('Texture', t, w * h * n * (ifmt === gl.RGBA16F ? 8 : 4) * (levels > 1 ? 4 / 3 : 1)); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, ifmt, w, h, n); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : filter); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, filter); return t; }
  shadows(s, n) { const gl = this.gl, t = gl.createTexture(); this.hold('Texture', t, s * s * n * 4); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT24, s, s, n); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); return t; }
  // a block of dots, two numbers each
  block(n, data) { const gl = this.gl, t = gl.createTexture(), small = data instanceof Uint8Array; this.hold('Texture', t, n[0] * n[1] * n[2] * (small ? 2 : 4)); gl.bindTexture(gl.TEXTURE_3D, t); gl.texStorage3D(gl.TEXTURE_3D, 1, small ? gl.RG8 : gl.RG16F, ...n); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.CLAMP_TO_EDGE); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); const page = n[0] * n[1] * 2; for (let z = 0; z < n[2]; z += 16) gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, z, n[0], n[1], Math.min(16, n[2] - z), gl.RG, small ? gl.UNSIGNED_BYTE : gl.FLOAT, data, z * page); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); return t; }
  // a long list as a table 4096 texels wide
  table(data, ints) { const gl = this.gl, n = Math.max(1, data.length / 4), w = Math.min(4096, this.max), h = Math.ceil(n / w), t = this.tex2(w, h, ints ? gl.RGBA32UI : gl.RGBA32F, 0, 0, null); if (h > this.max) throw new FuseError('too-big', 'This model is too big for this graphics card.'); this.fill(t, data, ints); return t; }
  fill(t, data, ints) { const gl = this.gl, w = Math.min(4096, this.max), n = data.length / 4, full = Math.floor(n / w), rest = n - full * w, f = ints ? gl.RGBA_INTEGER : gl.RGBA, y = ints ? gl.UNSIGNED_INT : gl.FLOAT; gl.bindTexture(gl.TEXTURE_2D, t); const CH = 512; for (let r = 0; r < full; r += CH) { const h = Math.min(CH, full - r); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, r, w, h, f, y, data, r * w * 4); } if (rest) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, full, rest, 1, f, y, data, full * w * 4); }
  rb(w, h, fmt, ms, size) { const gl = this.gl, r = gl.createRenderbuffer(); this.hold('Renderbuffer', r, w * h * size * Math.max(1, ms)); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, ms, fmt, w, h); return r; }
  fbo(cols, depth) { const gl = this.gl, f = this.hold('Framebuffer', gl.createFramebuffer(), 0); gl.bindFramebuffer(gl.FRAMEBUFFER, f); cols.forEach((c, i) => c instanceof WebGLTexture ? gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, c, 0) : gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.RENDERBUFFER, c)); if (depth) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth); if (cols.length > 1) gl.drawBuffers(cols.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); if (this.line && [...cols, depth].every(c => !c || this.held.get(c)?.bytes < 1.3e8)) return f; /* the same wait, and only a huge one can fail: every kind used here has to work */ const s = gl.checkFramebufferStatus(gl.FRAMEBUFFER); if (s === gl.FRAMEBUFFER_UNSUPPORTED || s === 0) throw new FuseError('context-lost', 'The graphics card stopped responding.'); /* a card that has just gone answers this a moment before isContextLost() says so, and one that has no room says INCOMPLETE_ATTACHMENT */ if (s !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new FuseError('too-big', 'This picture is too big for this graphics card.'); return f; }
  flat(fbo, w, h) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, w, h); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true); gl.depthMask(true); if (!fbo && this.at) { gl.viewport(...this.at); gl.enable(gl.SCISSOR_TEST); gl.scissor(...this.at); } /* one display's share of the canvas (89) */ }
  tri() { this.gl.bindVertexArray(this.vao); this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }
  // wait for the card without stopping the page
  async done(alive = () => true) { const gl = this.gl, t0 = performance.now(), f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); try { while (true) { if (gl.isContextLost()) throw new FuseError('context-lost', 'The graphics card stopped responding.'); const r = gl.clientWaitSync(f, 0, 0); if (r === gl.ALREADY_SIGNALED || r === gl.CONDITION_SATISFIED) return performance.now() - t0; if (r === gl.WAIT_FAILED) throw new FuseError('context-lost', 'The graphics card stopped responding.'); if (!alive()) return performance.now() - t0; await soon(performance.now() - t0 > 30); } } finally { gl.deleteSync(f); } }
  // no shader is begun until the numbers are back, or fetching them would wait for it
  async read(...a) { if (!this.line) return this.fetch(...a); this.line.held++; try { return await this.fetch(...a); } finally { this.line.held--; } }
  async fetch(fbo, x, y, w, h, float) { const gl = this.gl, b = gl.createBuffer(), out = float ? new Float32Array(w * h * 4) : new Uint8Array(w * h * 4); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbo); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.bufferData(gl.PIXEL_PACK_BUFFER, out.byteLength, gl.STREAM_READ); gl.readPixels(x, y, w, h, gl.RGBA, float ? gl.FLOAT : gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); await this.done(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, out); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.deleteBuffer(b); return out; }
}
// a posted message comes round far sooner than Windows' 15 ms timer
let chan = null; const waiting = [];
const soon = slow => new Promise(k => { if (slow || typeof MessageChannel === 'undefined') { setTimeout(k, 1); return; } if (!chan) { chan = new MessageChannel; chan.port1.onmessage = () => { const f = waiting.shift(); if (f) f(); }; } waiting.push(k); chan.port2.postMessage(0); });
const PROGRAMS = { shade: [DRAW_VS, SHADE_FS], geo: [DRAW_VS, GEO_FS], shadow: [DRAW_VS, SHADOW_FS], line: [DRAW_VS, LINE_FS], join: [FULL, JOIN_FS], copy: [FULL, COPY_FS], resize: [FULL, RESIZE_FS], spec: [FULL, SPEC_FS], trace: [FULL, TRACE_FS], guide: [FULL, GUIDE_FS], clean0: [FULL, CLEAN0_FS], clean: [FULL, CLEAN_FS], show: [FULL, SHOW_FS], over: [OVER_VS, OVER_FS], mask: [DRAW_VS, MASK_FS], around: [FULL, AROUND_FS], sprite: [SPRITE_VS, SPRITE_FS], join2: [FULL, JOIN2_FS], grade: [FULL, GRADE_FS], glow: [FULL, GLOW_FS], mote: [MOTE_VS, MOTE_FS], bend: [BEND_VS, NONE_FS, ['oP', 'oN', 'oU', 'oT', 'oC', 'oV', 'oM', 'oO']] }; // the third: what a program writes back into a list
