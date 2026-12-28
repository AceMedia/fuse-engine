// ---- for editors: paint on a picture of the loaded model
// The part of a copy that a patch of the picture can show in. The copy is w by h dots; lod is how far down the picture it reads, and each step down reads twice as far to the sides.
function reachOf(r, W, H, w, h, lod) { const m = 2 ** (Math.ceil(lod) + 1) + 1, x = clamp(Math.floor((r.x - m) * w / W) - 1, 0, w), y = clamp(Math.floor((r.y - m) * h / H) - 1, 0, h); return [x, y, clamp(Math.ceil((r.x + r.width + m) * w / W) + 1, 0, w) - x, clamp(Math.ceil((r.y + r.height + m) * h / H) + 1, 0, h) - y]; }
function checkPatch({ width: W, height: H }, pixels, rect) {
  const own = pixels && pixels.data && pixels.width > 0 ? pixels : null, data = own ? own.data : pixels, q = rect || {}, x = q.x ?? 0, y = q.y ?? 0, width = q.width ?? (own ? own.width : W - x), height = q.height ?? (own ? own.height : H - y);
  if (!(data instanceof Uint8Array || data instanceof Uint8ClampedArray)) throw unsure('pixels must be a Uint8Array or Uint8ClampedArray with four numbers for each dot, or an ImageData.');
  if (![x, y, width, height].every(Number.isInteger) || x < 0 || y < 0 || width < 1 || height < 1 || x + width > W || y + height > H) throw unsure(`That patch is outside the picture, which is ${W} by ${H} dots.`);
  if (own && (own.width !== width || own.height !== height)) throw unsure(`The pixels are ${own.width} by ${own.height} dots, and the patch is ${width} by ${height}.`); if (data.length !== width * height * 4) throw unsure(`A patch of ${width} by ${height} dots needs ${width * height * 4} numbers, not ${data.length}.`); return { x, y, width, height, data };
}
Object.assign(Engine.prototype, {
  updateTexture(target, pixels, rect) {
    if (this.dead || !this.flat) return this.edit(() => { }); const all = this.flat.pictures, i = findIn(all, target, 'picture'), p = checkPatch(all[i].bitmap, pixels, rect); this.edit(() => this.paint(i, p), () => { p.data = p.data.slice(); });
  },
  paint(i, r) {
    const { flat, m } = this; if (!flat.pictures[i].own) { // the first edit takes a copy, kept in plain memory: the card may lose its own, and the list may be shared
      const was = flat.pictures[i], b = was.bitmap, data = this.dotsOf(b); flat.pictures = flat.pictures.slice(); flat.pictures[i] = { ...was, bitmap: { width: b.width, height: b.height, data }, own: true }; if (b.close) b.close(); }
    const b = flat.pictures[i].bitmap; for (let y = 0, w = r.width * 4; y < r.height; y++) b.data.set(r.data.subarray(y * w, (y + 1) * w), ((r.y + y) * b.width + r.x) * 4);
    if (this.onCard) for (const q of m.places) if (q.picture === i) this.repaint(q, b, r); this.shadowKey = null; /* a cut-out may have changed shape */ this.touch();
  },
  dotsOf(b) {
    const { width: w, height: h } = b; if (b.data && !b.close) return new Uint8ClampedArray(b.data); const { g, gl } = this;
    if (this.onCard) { this.plainDots(); const t = g.tex2(w, h, gl.RGBA8, 0, 0, null), out = new Uint8Array(w * h * 4); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, b); const fb = g.fbo([t]); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, out); g.free(fb, t); return new Uint8ClampedArray(out.buffer); }
    const c = blankCanvas(); c.width = w; c.height = h; const x = c.getContext('2d'); x.drawImage(b, 0, 0); return x.getImageData(0, 0, w, h).data; // no card just now
  },
  plainDots() { const { gl } = this; gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); },
  // Send the patch, make the same square and the same smaller sizes that opening the model does, and put only what changed into the picture's place in the stack. The first time, the whole picture.
  repaint(q, { width: W, height: H, data }, r) {
    const { g, gl, m } = this, stack = m[q.kind], size = m.sizes[q.kind === 'colours' ? 0 : 1], big = Math.max(W, H), lod = q.as && q.as[0] === W ? 0 : Math.max(0, Math.log2(big / size)), exact = !q.as && W === size && H === size, steps = Math.floor(Math.log2(size)) + 1;
    if (!q.tex) { q.tex = g.tex2(W, H, q.ifmt, 0, 0, null, q.nearest ? gl.NEAREST : gl.LINEAR, Math.floor(Math.log2(big)) + 1); q.square = q.as ? null : exact ? q.tex : g.tex2(size, size, q.ifmt, 0, 0, null, gl.LINEAR, steps); r = { x: 0, y: 0, width: W, height: H }; }
    this.plainDots(); gl.bindTexture(gl.TEXTURE_2D, q.tex); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, W); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, r.x); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, r.y); gl.texSubImage2D(gl.TEXTURE_2D, 0, r.x, r.y, r.width, r.height, gl.RGBA, gl.UNSIGNED_BYTE, data); for (const k of [gl.UNPACK_ROW_LENGTH, gl.UNPACK_SKIP_PIXELS, gl.UNPACK_SKIP_ROWS]) gl.pixelStorei(k, 0); if (lod > 0 || exact) gl.generateMipmap(gl.TEXTURE_2D);
    const fb = g.hold('Framebuffer', gl.createFramebuffer(), 0), [w, h] = q.as || [size, size], at = reachOf(r, W, H, w, h, lod);
    if (!exact) { const p = g.use('resize'); g.flat(fb, w, h); if (q.as) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, stack, 0, q.layer); else gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, q.square, 0); g.set(p, { uC: q.tex, uLod: lod }); gl.enable(gl.SCISSOR_TEST); gl.scissor(...at); g.tri(); gl.disable(gl.SCISSOR_TEST); if (!q.as) { gl.bindTexture(gl.TEXTURE_2D, q.square); gl.generateMipmap(gl.TEXTURE_2D); } }
    if (!q.as) { const c = { x: at[0], y: at[1], width: at[2], height: at[3] }; gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.bindTexture(gl.TEXTURE_2D_ARRAY, stack); for (let k = 0; k < steps; k++) { const n = Math.max(1, size >> k), [x, y, a, b] = k ? reachOf(c, size, size, n, n, k) : at; gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, q.square, k); gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, k, x, y, q.layer, x, y, a, b); } } g.free(fb);
  }
});
