// ---- drawing the live view at another size than the screen, and an upscaler for when it is smaller. The upscaler comes in a file of its own (upscale/fuse-upscale.js): two shaders and a number. Without one the picture is stretched smoothly, as it is for `resolution`.
const MOVING = 180; // milliseconds after the last change that a view still counts as moving
const ONCE = 40; // and a change that is over sooner than this is one change, drawn whole at once
const growers = new Map; // the shaders of an upscaler -> the names they are built under
Object.assign(Engine.prototype, {
  // { grow, crisp, sharpness }, as FuseUpscale.create() gives, or null for none
  setUpscaler(u) {
    if (u && !(typeof u.grow === 'string' && typeof u.crisp === 'string')) throw unsure('An upscaler has two shaders, grow and crisp: use FuseUpscale.create(), from fuse-upscale.js.'); if (u && !(u.sharpness == null || u.sharpness >= 0 && u.sharpness <= 1)) throw unsure('sharpness is a number from 0 to 1.');
    if (!u) { this.upscaler = null; if (this.big) this.g.free(this.big.t, this.big.f); this.big = null; } else { const key = u.grow + '\n' + u.crisp; let n = growers.get(key); if (!n) { growers.set(key, n = ['grow' + growers.size, 'crisp' + growers.size]); PROGRAMS[n[0]] = [FULL, FULLFRAG(u.grow)]; PROGRAMS[n[1]] = [FULL, FULLFRAG(u.crisp)]; } this.upscaler = { names: n, sharpness: u.sharpness ?? .5 }; if (this.g && !this.lost) for (const k of n) this.g.start(k); } this.touch();
  },
  // How much of the screen's dots to draw now. Under 1 only counts while something moves, unless sharpStill is off; over 1 always does
  scaleNow(now, playing, traced) { const o = this.options, k = Math.min(clamp(+o.renderScale || 1, .25, 2), this.g.maxRb / Math.max(this.canvas.width, this.canvas.height, 1)); return k < 1 && o.sharpStill && (traced || !(playing || now - this.still < MOVING && this.still - this.since > ONCE)) ? 1 : k; },
  // The live view's targets. While the scale comes and goes both sizes are kept, so nothing is made again in the middle of a move
  liveSet(w, h, ms) { const L = this.live, fits = F => F && F.w === w && F.h === h && F.ms === ms; if (this.options.renderScale === 1 && !this.upscaler) { if (L.spare) { this.dropFrame(L.spare); L.spare = null; } return this.frameSet(w, h, L.F, ms); } if (fits(L.F)) return L.F; if (fits(L.spare)) { const F = L.spare; L.spare = L.F; return F; } this.dropFrame(L.spare); L.spare = L.F; return this.frameSet(w, h, null, ms); },
  // Put a small picture on the canvas with the upscaler. false when there is none, it is not built yet, or the picture is not small
  grown(tex, box, size) {
    const { g, gl, canvas: c, upscaler: u } = this; if (!u || !size) return false; const w = Math.round(size[0] * box[0]), h = Math.round(size[1] * box[1]); if (w >= c.width * .99 && h >= c.height * .99 || !g.all(u.names)) return false; const [grow, crisp] = u.names;
    if (!u.sharpness) { const q = g.use(grow); g.flat(null, c.width, c.height); g.set(q, { uC: tex, uBox: [w, h] }); g.tri(); return true; }
    let B = this.big; if (!B || B.g !== g || B.w !== c.width || B.h !== c.height) { if (B && B.g === g) g.free(B.t, B.f); const t = g.tex2(c.width, c.height, gl.RGBA8, 0, 0, null, gl.NEAREST); B = this.big = { g, w: c.width, h: c.height, t, f: g.fbo([t]) }; }
    let q = g.use(grow); g.flat(B.f, B.w, B.h); g.set(q, { uC: tex, uBox: [w, h] }); g.tri(); q = g.use(crisp); g.flat(null, c.width, c.height); g.set(q, { uC: B.t, uBox: [B.w, B.h], uSharp: u.sharpness }); g.tri(); return true;
  }
});
