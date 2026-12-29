// ---- the look of the finished picture: bloom, contrast, colour and dark corners. All of it is off until asked for, and then the programs without it are used, so nothing changes.
const LOOK = { bloom: [0, 10], threshold: [0, 100], radius: [0, 1], contrast: [0, 4], saturation: [0, 4], temperature: [-1, 1], tint: [-1, 1], vignette: [0, 1] };
function checkLook(d) {
  if (d == null) return {}; if (typeof d !== 'object') throw unsure('A look is a list of settings: bloom, contrast, saturation and so on.'); const o = {};
  for (const k in d) { if (d[k] === undefined) continue; if (!LOOK[k]) throw unsure(`A look has no setting called ${k}: it has ${Object.keys(LOOK).join(', ')}.`); const [a, b] = LOOK[k]; if (!(d[k] >= a && d[k] <= b)) throw unsure(`${k} is a number from ${a} to ${b}.`); o[k] = +d[k]; } return o;
}
const TAMED = 64; // the brightest a dot may count as, so that one stray dot does not light up the picture

Object.assign(Engine.prototype, {
  // null puts everything back. exposure and view are the same settings as in setOptions
  setLook(d) {
    if (d == null) { this.setOptions({ look: { ...DEFAULTS.look }, exposure: DEFAULTS.exposure, view: DEFAULTS.view }); return; } if (typeof d !== 'object') throw unsure('A look is a list of settings: bloom, contrast, saturation and so on.');
    const { exposure, view, ...rest } = d, o = { look: checkLook(rest) }; if (exposure !== undefined) { if (!Number.isFinite(exposure)) throw unsure('exposure is a number of stops.'); o.exposure = exposure; } if (view !== undefined) o.view = oneOf(view, VIEWS, 'view'); this.setOptions(o); if (this.lookFor({ options: this.options })) for (const n of ['join2', 'grade', 'glow']) this.g.start(n);
  },
  getLook() { return { ...DEFAULTS.look, ...this.options.look, exposure: this.options.exposure, view: this.options.view }; },
  // what a picture asks for, or null when that is nothing. Raw light is handed over as it is.
  lookFor(s) { if (s.linear) return null; const k = { ...DEFAULTS.look, ...s.options.look }; return k.bloom > 0 || k.contrast !== 1 || k.saturation !== 1 || k.temperature || k.tint || k.vignette > 0 ? k : null; },
  // spot: which part of the whole picture this is, as [x, y, width, height] in parts of one
  gradeOf(k, glow, spot = [0, 0, 1, 1]) {
    const t = k.temperature, n = k.tint, c = [.5 * t + .2 * n, -.4 * n, -.5 * t + .2 * n].map(v => 2 ** v), l = lum(c); return { uGrade: true, uTone: [k.contrast, k.saturation, k.vignette], uTint: c.map(v => v / l), uGlow: glow, uGlowK: glow ? k.bloom : 0, uSpot: spot };
  },
  // room for the light that spreads: half the size, then half of that and so on, until it is a few dots high
  glowSet(w, h, old) {
    const { g, gl } = this; if (old && old.w === w && old.h === h) return old; if (old) g.free(...old.held); const G = { w, h, held: [], at: [] }; let a = Math.max(1, Math.ceil(w / 2)), b = Math.max(1, Math.ceil(h / 2)); const put = () => { const t = g.tex2(a, b, gl.RGBA16F, 0, 0, null, gl.LINEAR), f = g.fbo([t]); G.held.push(t, f); return { t, f, w: a, h: b }; };
    G.from = put(); do { G.at.push(put()); a = Math.max(1, Math.ceil(a / 2)); b = Math.max(1, Math.ceil(b / 2)); } while (G.at.length < 9 && Math.min(a, b) > 3); return G;
  },
  // The bright parts of a picture in linear light, spread out. size: how much of the texture is the picture. How far it spreads goes by the picture's height, so a big picture looks like a small one: the finest levels, which only a big one has, count for little.
  spread(G, tex, size, k, exposure) {
    const { g, gl } = this, q = g.use('glow'), n = G.at.length, reach = .01 + k.radius * k.radius * .5, w = G.at.map((d, i) => { const x = 2 ** (i + 1) / G.h; return x / (x + .03) / (1 + (x / reach) ** 2); }), sum = w.reduce((a, b) => a + b, 0); let from = { t: tex, box: size };
    G.at.forEach((d, i) => { g.flat(d.f, d.w, d.h); const s = i ? G.at[i - 1] : null, e = s ? [1 / s.w, 1 / s.h] : [size[0] / d.w / 2, size[1] / d.h / 2]; g.set(q, { uC: from.t, uStep: i ? 1 : 0, uE: e, uBox: from.box, uCut: [k.threshold, exposure, TAMED] }); g.tri(); from = { t: d.t, box: [1, 1] }; });
    gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.CONSTANT_COLOR); for (let i = n - 2; i >= 0; i--) { const d = G.at[i], s = G.at[i + 1]; g.flat(d.f, d.w, d.h); gl.enable(gl.BLEND); { const v = w[i] / sum; gl.blendColor(v, v, v, v); } g.set(q, { uC: s.t, uStep: 2, uE: [1 / s.w, 1 / s.h], uBox: [1, 1], uCut: [i === n - 2 ? w[n - 1] / sum : 1, 0, 0] }); g.tri(); } gl.disable(gl.BLEND); return G.at[0].t;
  },
  // A big picture is traced in pieces, but light spreads across all of it, so the look is put on at the end. px: linear, bottom row first
  async gradeWhole(px, w, h, s, k) {
    const { g, gl } = this, o = s.options, exp = 2 ** o.exposure, held = [], out = new Float32Array(px.length); let G = null, glow = null; try {
      if (k.bloom > 0) { const f = Math.max(1, Math.ceil(Math.max(w, h) / 2048)), a = Math.ceil(w / f), b = Math.ceil(h / f), low = new Float32Array(a * b * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, j = ((y / f | 0) * a + (x / f | 0)) * 4; for (let c = 0; c < 3; c++) low[j + c] += Math.min(px[i + c], TAMED / exp); low[j + 3]++; } for (let j = 0; j < low.length; j += 4) { for (let c = 0; c < 3; c++) low[j + c] /= low[j + 3]; low[j + 3] = 1; } this.plainDots(); const t = g.tex2(a, b, gl.RGBA16F, gl.RGBA, gl.FLOAT, low, gl.LINEAR); held.push(t); G = this.glowSet(a, b, null); glow = this.spread(G, t, [1, 1], k, exp); }
      const S = Math.min(1024, g.max), from = g.tex2(S, S, gl.RGBA32F, 0, 0, null, gl.NEAREST), to = g.tex2(S, S, gl.RGBA16F, 0, 0, null, gl.NEAREST), fb = g.fbo([to]); held.push(from, to, fb);
      for (let y = 0; y < h; y += S) for (let x = 0; x < w; x += S) { const a = Math.min(S, w - x), b = Math.min(S, h - y); this.plainDots(); gl.bindTexture(gl.TEXTURE_2D, from); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, w); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, a, b, gl.RGBA, gl.FLOAT, px, (y * w + x) * 4); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); g.flat(fb, a, b); g.set(g.use('grade'), { uC: from, uExp: exp, uView: viewNo(o.view), ...this.gradeOf(k, glow, [x / w, y / h, a / w, b / h]) }); g.tri(); const d = await g.read(fb, 0, 0, a, b, true); for (let r = 0; r < b; r++) out.set(d.subarray(r * a * 4, (r + 1) * a * 4), ((y + r) * w + x) * 4); }
    } finally { g.free(held, G ? G.held : []); } return out;
  }
});
