// ---- small helpers for a scene somebody walks about in. They draw nothing and need no page.
FuseEngine.ladder = ladder;
// Floors: which storey somebody is standing on. A building adds itself once: near(x, z) is a quick "is this spot mine", floorAt(x, z, y) is the floor under feet
// at height y (null: not mine), and shows(x, z, y), if it has one, says whether somebody at that height can be seen just now (false on a storey opened up to look in).
// levels(x, z), if it has one, lists the heights of its storeys: then somebody can say which storey they are on, and everybody puts them on their own copy of it, whatever two devices make of the ground.
FuseEngine.floors = ({ snap = .35, near = .2, far = 3, rate = 18 } = {}) => {
  const list = new Map, num = v => typeof v === 'number' && isFinite(v), levels = (x, z) => { for (const p of list.values()) if (p.levels && p.near(x, z)) { const v = p.levels(x, z); if (v) return v; } return null; }; const self = {
    add(id, place) { if (!place || typeof place.near !== 'function' || typeof place.floorAt !== 'function') throw new FuseError('unsupported', 'A place needs near(x, z) and floorAt(x, z, y).'); list.delete(id); list.set(id, place); }, remove(id) { return list.delete(id); },
    at(x, z, y) { for (const p of list.values()) if (p.near(x, z)) { const v = p.floorAt(x, z, y); if (num(v)) return v; } return null; },
    shows(x, z, y) { for (const p of list.values()) if (p.shows && p.near(x, z) && !p.shows(x, z, y)) return false; return true; },
    // What to send to other people: nothing on the ground, otherwise the height to the centimetre.
    send(y, ground) { return num(y) && num(ground) && Math.abs(y - ground) > .05 ? Math.round(y * 100) / 100 : undefined; },
    // Where the feet go this frame. was: last frame's height; sent: the height that came in; floor: the floor found for it, or null. Close to a floor means standing on it.
    // Anything else (a lift, a jump, a fall) follows the height that was sent.
    stand(was, sent, floor, dt) { const on = num(floor) && Math.abs(sent - floor) <= snap, want = on ? floor : sent, d = want - was; return !num(was) || Math.abs(d) > far || on && Math.abs(d) <= near ? want : was + d * easeBy(rate, Math.max(0, dt)); },
    // The storey somebody is standing on, to send along with the height, or undefined: on the stairs, in a lift, in the air, outside.
    level(x, z, y) { const L = levels(x, z), i = L ? L.findIndex(h => Math.abs(h - y) < .06) : -1; return i < 0 ? undefined : i; },
    // Where to put somebody, from the height and storey they sent: { height, floor } to give to stand(). last: what this gave for them before, so in a lift they keep the little their building and this one differ by.
    put(last, x, z, sent, level) { const L = levels(x, z), y = L && level != null ? L[level] : NaN, on = Math.abs(y - sent) < 1.4, off = on ? y - sent : L && last ? last.off : 0; return { height: sent + off, floor: on ? y : self.at(x, z, sent + off), off }; }
  }; return self;
};
// Answers worked out ahead of time. Placing thousands of things on a slope asks how high the ground is thousands of times, and the answers are the same for everybody.
// record() writes them down in order; replay() reads them back. Every 64th answer carries a check of the questions so far and one in 16 is worked out afresh, so
// a file that no longer fits is dropped and the real sum takes over.
const TAPE = 0x31545546, EVERY = 64, f64 = new Float64Array(1), u32 = new Uint32Array(f64.buffer), mixIn = (h, a) => { h = Math.imul(h ^ a.length, 16777619); for (const v of a) { f64[0] = +v || 0; h = Math.imul(h ^ u32[0], 16777619); h = Math.imul(h ^ h >>> 13 ^ u32[1], 16777619); } return h; };
FuseEngine.record = (work, { scale = 1024 } = {}) => {
  if (!(scale > 0 && isFinite(scale))) throw new FuseError('unsupported', 'The scale must be above nought.'); const out = [], word = v => { for (let i = 0; i < 4; i++) out.push(v >>> i * 8 & 255); }; let n = 0, prev = 0, sum = 0, busy = false; return {
    ask(...q) { if (busy) return work(...q); if (n % EVERY === 0) word(sum); let v; busy = true; try { v = Math.round(work(...q) * scale); } finally { busy = false; } if (!(Math.abs(v) <= 2 ** 40)) throw new FuseError('unsupported', 'That answer is not a number I can write down.'); sum = mixIn(sum, q); const d = v - prev; let z = d < 0 ? -d * 2 - 1 : d * 2; prev = v; n++; while (z > 127) { out.push(z % 128 + 128); z = Math.floor(z / 128); } out.push(z); return v / scale; }, // rounded here too, so a cut-off falls the same way both times
    bytes() { const a = new Uint8Array(20 + out.length), d = new DataView(a.buffer); d.setUint32(0, TAPE, true); d.setUint32(4, n, true); d.setFloat64(8, scale, true); d.setUint32(16, sum >>> 0, true); a.set(out, 20); return a; }
  };
};
FuseEngine.replay = (bytes, work, { check = 16, tolerance } = {}) => {
  let a = null, n = 0, scale = 1, end = 0, at = 20, i = 0, prev = 0, sum = 0, fresh = 0, why = '', busy = false; try { a = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes); const d = new DataView(a.buffer, a.byteOffset, a.byteLength); if (d.getUint32(0, true) !== TAPE) throw 0; n = d.getUint32(4, true); scale = d.getFloat64(8, true); end = d.getUint32(16, true); if (!(scale > 0 && isFinite(scale))) throw 0; } catch { why = 'not a file of answers'; }
  const near = tolerance ?? 1 / scale, real = q => { busy = true; try { return work(...q); } finally { busy = false; } }, drop = (w, q) => { why = w; a = null; return real(q); }; return {
    ask(...q) {
      if (busy) return work(...q); if (why) return real(q); if (i >= n) return drop('more questions than answers', q); if (i % EVERY === 0) { if (at + 4 > a.length) return drop('cut short', q); const h = (a[at] | a[at + 1] << 8 | a[at + 2] << 16 | a[at + 3] << 24) >>> 0; at += 4; if (h !== sum >>> 0) return drop('different questions', q); }
      let z = 0, k = 1, b; do { if (at >= a.length || k > 2 ** 49) return drop('cut short', q); b = a[at++]; z += (b & 127) * k; k *= 128; } while (b > 127); sum = mixIn(sum, q); prev += z % 2 ? -(z + 1) / 2 : z / 2; const v = prev / scale;
      if (check > 0 && i % check === 0) { fresh++; const t = +real(q); if (!(Math.abs(t - v) <= near)) { why = 'different answers'; a = null; return t; } } i++; return v;
    },
    // Call when the work is done. False means some answers may have been wrong: throw the result away and do the work again, which now uses the real sum.
    done() { if (!why && (i !== n || sum >>> 0 !== end)) why = i !== n ? 'fewer questions than answers' : 'different questions'; return !why; }, get why() { return why; }, get asked() { return i; }, get checked() { return fresh; }
  };
};
