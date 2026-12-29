// ---- picking more than the top one: everything under a point, and every sprite in a box dragged on the canvas. For editors.
Object.assign(Engine.prototype, {
  // Every sprite and tile under a point, the topmost first. The settings are those of pick2d
  pickAll2d(x, y, opt) { return this.under2dAt(x, y, opt); },
  // The sprites in a box on the canvas, in CSS pixels, by any two of its corners, the topmost first. whole: only those that are all inside it. Ones that repeat are left out, as they are everywhere.
  pickBox2d(x0, y0, x1, y1, { whole = false, ignore = [] } = {}) {
    numbers([x0, y0, x1, y1], 'The box', 4, 1); if (this.dead || !this.flat) return []; const S = this.scene2d, { cam } = this.sight(), box = [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)], out = [], all = S.sorted(it => this.spot2d(cam, it, S.layerOf(it.layer)), p => V.dot(V.sub(p, cam.eye), cam.fwd));
    for (let i = all.length - 1; i >= 0; i--) {
      const { it, L, on, tiles } = all[i]; if (!on || tiles || it.repeat || ignore.includes(it.id)) continue; const s = it.sheet == null ? null : S.sheets.get(it.sheet), f = s ? s.frames[it.frame] : { trim: [0, 0, 1, 1], pivot: [.5, .5] }; if (!this.stand2d(cam, it, L, f, s)) continue;
      const { o, x, y } = T2, q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => this.project([0, 1, 2].map(k => o[k] + x[k] * a + y[k] * b))); if (!cam.flat && q.some(p => p.distance <= 0)) continue;
      if (whole ? q.every(p => p.x >= box[0] && p.x <= box[2] && p.y >= box[1] && p.y <= box[3]) : meetsBox(q, box)) out.push({ type: 'sprite', id: it.id, node: it.node, frame: s ? f.name : null });
    } return out;
  }
});
// Does a four-sided shape touch a box? They do unless a line along one of their sides has them on either side of it.
function meetsBox(q, [l, t, r, b]) {
  const xs = q.map(p => p.x), ys = q.map(p => p.y); if (Math.max(...xs) < l || Math.min(...xs) > r || Math.max(...ys) < t || Math.min(...ys) > b) return false; const c = [[l, t], [r, t], [r, b], [l, b]];
  return q.every((p, i) => { const n = q[(i + 1) % 4], a = p.y - n.y, d = n.x - p.x, side = (x, y) => (x - p.x) * a + (y - p.y) * d, m = q.map(k => side(k.x, k.y)), k = c.map(([x, y]) => side(x, y)); return Math.max(...k) >= Math.min(...m) && Math.min(...k) <= Math.max(...m); });
}
