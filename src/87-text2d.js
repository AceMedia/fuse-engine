// ---- writing for flat games: a font is part of a sheet, and its letters are squares like any sprite, so everything written with one font is one draw. The font comes from a grid of letters, from a BMFont file (.fnt as text, XML or JSON), or is made here from any font the page has.
// A distance field holds how far each dot is from the edge of its letter, so the edge is sharp at any size. It is drawn by a shader of its own, which is only compiled when there is such a font.
const TYPE_FS = HEAD + `in vec2 vUv; flat in vec4 vR,vC; out vec4 o; uniform sampler2D uC; uniform vec2 uSize; uniform vec4 uTint,uFlash,uEdge; uniform float uRange,uWide;
void main(){ vec2 w=max(fwidth(vUv),vec2(1e-6)); vec3 t=texture(uC,clamp(vUv,vR.xy+.5,vR.zw-.5)/uSize).rgb; float d=max(min(t.r,t.g),min(max(t.r,t.g),t.b))-.5,k=max(1.,uRange/max(w.x,w.y)),a=clamp(d*k+.5,0.,1.); vec4 c=vC*uTint; o=c*a; if(uWide>0.)o+=uEdge*c.a*clamp((d+uWide/uRange)*k+.5,0.,1.)*(1.-a); if(uFlash.a>0.)o.rgb=mix(o.rgb,uFlash.rgb*o.a,uFlash.a); }`;
PROGRAMS.type2 = [FLAT_VS, TYPE_FS];
const ALIGNS = ['left', 'centre', 'right'], LETTERS = (() => { let s = ''; for (let i = 32; i < 256; i++) if (i < 127 || i > 160) s += String.fromCharCode(i); return s; })();

// { line, glyphs, kern, gap, range, outline } for a sheet. A glyph is { f: its part of the picture or null, x, y: from where the pen is and the top of the line, adv: how far the pen goes on, right: where it ends }. All in dots, y down
function fontFrom(d, s) {
  if (typeof d === 'string' || d && Array.isArray(d.chars) && d.common) d = { data: d }; if (!d || typeof d !== 'object') throw unsure('font is { chars } for a grid of letters, { data } for a BMFont file, or { css } for a font the page has.');
  const F = { line: 0, glyphs: new Map, kern: new Map, gap: 0, range: 0, outline: null }, pivot = [.5, .5], add = (ch, box, x, y, adv, right = adv) => F.glyphs.set(ch, { f: box && box[2] > 0 && box[3] > 0 ? frameFrom(box, s.w, s.h, ch, pivot) : null, x, y, adv, right });
  if (d.data) {
    const B = readFnt(d.data); if (B.pages > 1) throw unsure(`This font is spread over ${B.pages} pictures, and it must be in one.`); F.line = B.line; F.range = B.range; for (const c of B.chars) add(String.fromCodePoint(c.id), [c.x, c.y, c.width, c.height], c.xoffset || 0, c.yoffset || 0, c.xadvance); for (const k of B.kernings) F.kern.set(String.fromCodePoint(k.first, k.second), k.amount);
  } else {
    if (typeof d.chars !== 'string' || !d.chars) throw unsure('chars is the letters in the sheet, in order.'); const all = [...d.chars], first = d.first || 0, one = s.frames[first]; if (!s.frames[first + all.length - 1]) throw unsure(`There are ${all.length} letters in chars, and the sheet has ${s.frames.length - first} squares for them.`); F.line = one.h; F.gap = d.gap ?? (d.fixed ? 0 : 1); const px = d.fixed ? null : dotsFrom(s.image).data;
    all.forEach((ch, i) => { const f = s.frames[first + i]; let a = 0, b = f.w; if (px) { const full = x => { for (let y = 0; y < f.h; y++) if (px[((f.y + y) * s.w + f.x + x) * 4 + 3] > 25) return true; return false; }; while (a < b && !full(a)) a++; while (b > a && !full(b - 1)) b--; } add(ch, [f.x + a, f.y, b - a, f.h], 0, 0, b - a + F.gap, b - a); }); const sp = d.space ?? (d.fixed ? one.w : Math.max(1, Math.round(one.w * .4))); if (!F.glyphs.has(' ') || !d.fixed) add(' ', null, 0, 0, sp + F.gap, sp);
  }
  for (const [k, v] of Object.entries(d.kerning || {})) { if ([...k].length !== 2 || !Number.isFinite(v)) throw unsure("kerning is pairs of letters and how many dots to move the second: { 'AV': -1 }."); F.kern.set(k, v); } if (d.line !== undefined) F.line = d.line; if (!(F.line > 0)) throw unsure('The font has no height for a line.'); if (d.range !== undefined) F.range = d.range; if (!(F.range >= 0)) throw unsure('range is how many dots the distance field goes across an edge.');
  if (d.outline) { if (!F.range) throw unsure('Only a font made from a distance field can be given an outline: draw it in the letters instead.'); const wide = d.outline.width ?? 1; if (!(wide > 0 && wide <= F.range / 2)) throw unsure(`This font's outline can be up to ${F.range / 2} dots wide.`); F.outline = { wide, ink: inkParts(inkOf(d.outline.colour || [0, 0, 0, 1]), 1) }; } return F;
}
// a BMFont file, as text, XML or JSON
function readFnt(d) {
  if (typeof d === 'string' && /^\s*\{/.test(d)) { try { d = JSON.parse(d); } catch { throw unsure('That is not a font file that can be read.'); } }
  if (typeof d === 'object') { if (!Array.isArray(d.chars) || !d.common) throw unsure('That is not a font file from BMFont.'); return { line: d.common.lineHeight, range: d.distanceField ? d.distanceField.distanceRange : 0, pages: d.common.pages || 1, chars: d.chars, kernings: d.kernings || [] }; }
  const all = { common: [], char: [], kerning: [], distanceField: [] }; for (const [, tag, rest] of d.matchAll(/(?:^|\n)\s*<?(common|char|kerning|distanceField)\s([^\n>]*)/g)) { const o = {}; for (const [, k, v] of rest.matchAll(/(\w+)=("[^"]*"|\S+)/g)) o[k] = +v.replace(/["/]/g, ''); all[tag].push(o); } if (!all.common.length || !all.char.length) throw unsure('That is not a font file from BMFont, or it is a binary one: save it as text.');
  return { line: all.common[0].lineHeight, range: all.distanceField[0] ? all.distanceField[0].distanceRange : 0, pages: all.common[0].pages || 1, chars: all.char, kernings: all.kerning };
}
// A font the page has, drawn letter by letter and turned into distances. Gives the picture and the file that goes with it
function drawnFont({ css, chars = LETTERS, range = 8 }) {
  const size = parseFloat((/([\d.]+)px/.exec(css) || [])[1]); if (!(size >= 8 && size <= 200)) throw unsure("css is a font as in a style sheet, 8 to 200 pixels high, such as '600 40px sans-serif'."); if (!(range >= 2 && range <= 64)) throw unsure('range is from 2 to 64 dots.');
  const K = 3 /* measured on a finer drawing than is kept, so that curves stay smooth */, c = blankCanvas(), pad = Math.ceil(range / 2) + 1, pen = c.getContext('2d', { willReadFrequently: true }), dress = () => { pen.font = css; pen.textBaseline = 'alphabetic'; pen.fillStyle = '#fff'; }; dress(); const M0 = pen.measureText('Mg'), up = Math.ceil(M0.fontBoundingBoxAscent || size), down = Math.ceil(M0.fontBoundingBoxDescent || size * .25), H = up + down + 2 * pad, cells = [], wide = Math.min(2048, Math.max(256, Math.ceil(Math.sqrt([...chars].length * H * (size * .6 + 2 * pad)) * 1.1))); let x = 0, y = 0;
  for (const ch of new Set(chars)) { const m = pen.measureText(ch), l = Math.ceil(m.actualBoundingBoxLeft) + pad, w = l + Math.ceil(m.actualBoundingBoxRight) + pad, none = m.actualBoundingBoxRight + m.actualBoundingBoxLeft <= 0; if (none) { cells.push({ ch, x: 0, y: 0, w: 0, h: 0, l: 0, adv: m.width }); continue; } if (x + w > wide) { x = 0; y += H; } cells.push({ ch, x, y, w, h: H, l, adv: m.width }); x += w; }
  const high = y + H, data = new Uint8ClampedArray(wide * high * 4).fill(255); for (let i = 3; i < data.length; i += 4) data[i] = 0; for (const q of cells) { if (!q.w) continue; c.width = q.w * K; c.height = H * K; dress(); pen.scale(K, K); pen.fillText(q.ch, q.l, up + pad); const W = q.w * K, far = nearestEdge(pen.getImageData(0, 0, W, H * K).data, W, H * K); for (let j = 0; j < H; j++) for (let i = 0; i < q.w; i++) data[((q.y + j) * wide + q.x + i) * 4 + 3] = (.5 - far[(j * K + 1) * W + i * K + 1] / K / range) * 255; }
  return { image: { width: wide, height: high, data }, data: { common: { lineHeight: up + down }, distanceField: { distanceRange: range }, chars: cells.map(q => ({ id: q.ch.codePointAt(0), x: q.x, y: q.y, width: q.w, height: q.h, xoffset: -q.l, yoffset: -pad, xadvance: q.adv })) } };
}
// how far each dot is from the edge of what is drawn, in dots, below zero inside (after Felzenszwalb and Huttenlocher)
function nearestEdge(px, w, h) {
  const run = inside => { const D = new Float64Array(w * h), n = Math.max(w, h), f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1); for (let i = 0; i < D.length; i++) { const a = px[i * 4 + 3] / 255, k = inside ? a : 1 - a; D[i] = k <= 0 ? 0 : k >= 1 ? 1e12 : Math.max(0, k - .5) ** 2; }
    const line = (at, by, m) => { for (let i = 0; i < m; i++) f[i] = D[at + i * by]; let k = 0; v[0] = 0; z[0] = -1e30; z[1] = 1e30; for (let q = 1; q < m; q++) { let s; do { const r = v[k]; s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1); k++; v[k] = q; z[k] = s; z[k + 1] = 1e30; } k = 0; for (let q = 0; q < m; q++) { while (z[k + 1] < q) k++; D[at + q * by] = f[v[k]] + (q - v[k]) ** 2; } }; for (let x = 0; x < w; x++) line(x, w, h); for (let y = 0; y < h; y++) line(y * w, 1, w); return D; }, A = run(false), B = run(true); return A.map((v, i) => Math.sqrt(v) - Math.sqrt(B[i]));
}

// Where every letter of a piece of writing goes: { print, list: [[glyph, x, y, which letter]], lines, frame }, in the font's dots from the top left. frame is the whole of it, for the code that stands sprites up
function layText(it, s) {
  const F = s.font, k = it.tall ? it.tall * s.ppu / F.line : 1, room = it.wrap ? Math.max(1, Math.floor(it.wrap * s.ppu / k + 1e-6)) : Infinity, high = Math.round(F.line * it.lineHeight), lines = [], of = ch => F.glyphs.get(ch) || F.glyphs.get(ch.toUpperCase()) || F.glyphs.get('?') || F.glyphs.get(' ') || { f: null, x: 0, y: 0, adv: 0, right: 0 }; let line = [], x = 0, was = null, gap = -1;
  const end = () => { lines.push(line); line = []; x = 0; was = null; gap = -1; }, chars = [...it.text]; chars.forEach((ch, i) => {
    if (ch === '\n') { end(); return; } const g = of(ch); x += was === null ? 0 : F.kern.get(was + ch) || 0; if (x + g.right > room && ch !== ' ' && line.length) { const at = gap; if (at >= 0) { const rest = line.slice(at + 1); line.length = at; const from = rest.length ? rest[0][1] : x, pen = x - from; end(); line = rest.map(e => [e[0], e[1] - from, e[2]]); x = pen; } else end(); }
    if (ch === ' ') gap = line.length; line.push([g, x, i]); x += g.adv + it.spacing; was = ch;
  }); lines.push(line); const ends = lines.map(l => { let e = l.length - 1; while (e >= 0 && !l[e][0].f) e--; return e < 0 ? 0 : l[e][1] + l[e][0].right; }), W = Math.max(1, it.wrap ? room : Math.max(...ends)), H = (lines.length - 1) * high + F.line, list = []; lines.forEach((l, n) => { const by = it.align === 'left' ? 0 : it.align === 'right' ? W - ends[n] : Math.floor((W - ends[n]) / 2); for (const [g, x, i] of l) if (g.f) list.push([g, by + x + g.x, n * high + g.y, i]); });
  return { print: s.print, list, lines: lines.length, letters: chars.length, frame: { name: null, x: 0, y: 0, w: W, h: H, trim: [0, 0, W * k, H * k], pivot: [.5, .5], slice: null, turned: false } };
}
const PLAIN2 = { name: null, x: 0, y: 0, w: 1, h: 1, trim: [0, 0, 1, 1], pivot: [.5, .5], slice: null };
// the part of a sheet that something shows: all of its writing, one frame, or a plain square
const frameOf = (it, s) => { if (it.text == null) return s ? s.frames[it.frame] : PLAIN2; if (!it.laid || it.laid.print !== s.print) it.laid = layText(it, s); return it.laid.frame; };

Object.assign(Scene2D.prototype, {
  // how big a piece of writing is, in units before scale, and how many lines and letters
  textSize(id) { const it = this.items.get(id); if (!it || it.text == null) return null; const f = frameOf(it, this.sheets.get(it.sheet)), { ppu } = this.sheets.get(it.sheet); return { width: f.trim[2] / ppu, height: f.trim[3] / ppu, lines: it.laid.lines, letters: it.laid.letters }; }
});
Object.assign(Engine.prototype, {
  writeText2d(q, it, f, i, j) {
    const { o, x, y } = T2, a0 = o[0] + x[0] * i + y[0] * j, a1 = o[1] + x[1] * i + y[1] * j, a2 = o[2] + x[2] * i + y[2] * j, n = it.reveal ?? Infinity; for (const [{ f: g }, px, py, no] of it.laid.list) { if (no >= n) break; const l = px / f.w, b = 1 - (py + g.h) / f.h, w = g.w / f.w, h = g.h / f.h; q.put(a0 + x[0] * l + y[0] * b, a1 + x[1] * l + y[1] * b, a2 + x[2] * l + y[2] * b, x[0] * w, x[1] * w, x[2] * w, y[0] * h, y[1] * h, y[2] * h, g.x, g.y, g.x + g.w, g.y + g.h, it.rgba); }
  }
});
