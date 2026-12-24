// ---- Roblox places and models (.rbxl, .rbxm, .rbxlx, .rbxmx): shapes, places, colours and materials only.
// Our own reader, written from the published descriptions of the formats (the rbx-dom project's documents, RFC 8878 for
// Zstandard, the LZ4 block format). Nothing in a file is ever run: script text is not even decoded. Models and pictures
// that live on Roblox's servers are not fetched; a mesh is drawn from the simple outline saved in the file, or as a box.
const RBX_CAP = 256 * 1024 * 1024, RBX_STUD = .28, rbxBad = m => new FuseError('bad-file', m);

function rbxLz4(src, n) {
  if (n > RBX_CAP) throw rbxBad('This file is too big to open here.');
  const out = new Uint8Array(n), L = src.length; let i = 0, o = 0;
  while (i < L) {
    const t = src[i++]; let l = t >> 4; if (l === 15) for (; ;) { const b = src[i++]; l += b; if (b !== 255) break; }
    if (o + l > n || i + l > L) throw rbxBad('This file is damaged.'); out.set(src.subarray(i, i + l), o); i += l; o += l; if (i >= L) break;
    const off = src[i] | src[i + 1] << 8; i += 2; let m = t & 15; if (m === 15) for (; ;) { const b = src[i++]; m += b; if (b !== 255) break; }
    m += 4; let s = o - off; if (!off || s < 0 || o + m > n) throw rbxBad('This file is damaged.'); for (let k = 0; k < m; k++) out[o++] = out[s++];
  }
  if (o !== n) throw rbxBad('This file is damaged.'); return out;
}

// Zstandard, decoding only (RFC 8878). No dictionaries, which these files never use.
const ZLL = [4, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 2, 1, 1, 1, 1, 1, -1, -1, -1, -1];
const ZML = [1, 4, 3, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1, -1, -1];
const ZOF = [1, 1, 1, 1, 1, 1, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1];
const ZLLB = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32, 40, 48, 64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384, 32768, 65536];
const ZLLX = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
const ZMLB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 37, 39, 41, 43, 47, 51, 59, 67, 83, 99, 131, 259, 515, 1027, 2051, 4099, 8195, 16387, 32771, 65539];
const ZMLX = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
const zHigh = v => 31 - Math.clz32(v);
// bits [p, p+n) of d, counted from the first byte's lowest bit; bits before the start read as nought
function zBits(d, p, n) { let v = 0, m = 1; for (let k = 0; k < n; k++, p++, m *= 2) if (p >= 0 && d[p >> 3] >> (p & 7) & 1) v += m; return v; }
function zBack(d) { const last = d[d.length - 1]; if (!d.length || !last) throw rbxBad('This file is damaged.'); return { d, p: (d.length - 1) * 8 + zHigh(last), get(n) { this.p -= n; return zBits(this.d, this.p, n); } }; }
function zFseTable(norm, al) {
  const size = 1 << al, sym = new Uint8Array(size), nb = new Uint8Array(size), base = new Uint16Array(size), next = new Uint16Array(norm.length); let high = size - 1;
  for (let s = 0; s < norm.length; s++) if (norm[s] === -1) { sym[high--] = s; next[s] = 1; } else next[s] = norm[s];
  const step = (size >> 1) + (size >> 3) + 3, mask = size - 1; let pos = 0;
  for (let s = 0; s < norm.length; s++) for (let k = 0; k < norm[s]; k++) { sym[pos] = s; do pos = pos + step & mask; while (pos > high); }
  if (pos) throw rbxBad('This file is damaged.');
  for (let i = 0; i < size; i++) { const x = next[sym[i]]++; nb[i] = al - zHigh(x); base[i] = (x << nb[i]) - size; }
  return { al, sym, nb, base };
}
// reads a table of likelihoods from the front of d; returns the table and how many bytes it took
function zFseRead(d, at, maxAl, maxSym) {
  let p = at * 8; const al = zBits(d, p, 4) + 5; p += 4; if (al > maxAl) throw rbxBad('This file is damaged.');
  let remaining = (1 << al) + 1, threshold = 1 << al, bits = al + 1; const norm = [];
  while (remaining > 1 && norm.length <= maxSym) {
    const max = 2 * threshold - 1 - remaining, low = zBits(d, p, bits - 1); let count;
    if (low < max) { count = low; p += bits - 1; } else { count = zBits(d, p, bits); if (count >= threshold) count -= max; p += bits; }
    count--; remaining -= Math.abs(count); norm.push(count);
    if (!count) for (; ;) { const r = zBits(d, p, 2); p += 2; for (let k = 0; k < r; k++) norm.push(0); if (r !== 3) break; }
    while (remaining < threshold) { bits--; threshold >>= 1; }
  }
  if (remaining !== 1 || norm.length > maxSym + 1) throw rbxBad('This file is damaged.');
  return { table: zFseTable(norm, al), used: (p + 7 >> 3) - at };
}
function zHuffRead(d, at) {
  const hb = d[at]; let w = [], used;
  if (hb >= 128) { const n = hb - 127; used = 1 + (n + 1 >> 1); for (let i = 0; i < n; i++) { const b = d[at + 1 + (i >> 1)]; w.push(i & 1 ? b & 15 : b >> 4); } }
  else {
    used = 1 + hb; const f = zFseRead(d, at + 1, 6, 255), t = f.table, r = zBack(d.subarray(at + 1 + f.used, at + 1 + hb)); let a = r.get(t.al), b = r.get(t.al);
    for (; ;) {
      w.push(t.sym[a]); if (r.p < t.nb[a]) { w.push(t.sym[b]); break; } a = t.base[a] + r.get(t.nb[a]);
      w.push(t.sym[b]); if (r.p < t.nb[b]) { w.push(t.sym[a]); break; } b = t.base[b] + r.get(t.nb[b]);
      if (w.length > 255) throw rbxBad('This file is damaged.');
    }
  }
  let sum = 0; for (const x of w) if (x) sum += 1 << x - 1; if (!sum) throw rbxBad('This file is damaged.');
  const maxBits = zHigh(sum) + 1, left = (1 << maxBits) - sum; if (left & left - 1) throw rbxBad('This file is damaged.'); w.push(zHigh(left) + 1);
  const size = 1 << maxBits, sym = new Uint8Array(size), nb = new Uint8Array(size); let pos = 0;
  for (let x = 1; x <= maxBits; x++) for (let s = 0; s < w.length; s++) if (w[s] === x) { const len = 1 << x - 1; sym.fill(s, pos, pos + len); nb.fill(maxBits + 1 - x, pos, pos + len); pos += len; }
  return { huff: { maxBits, sym, nb }, used };
}
function zHuffStream(h, d, out, o, n) {
  const r = zBack(d), mb = h.maxBits; let state = r.get(mb);
  for (let i = 0; i < n; i++) { out[o + i] = h.sym[state]; const k = h.nb[state]; state = (state << k & (1 << mb) - 1) + r.get(k); }
  if (r.p < -mb) throw rbxBad('This file is damaged.');
}
function rbxZstd(src, want) {
  let at = 0; const parts = []; let total = 0;
  while (at < src.length) {
    const magic = (src[at] | src[at + 1] << 8 | src[at + 2] << 16 | src[at + 3] << 24) >>> 0;
    if ((magic & 0xfffffff0) === 0x184d2a50) { at += 8 + (src[at + 4] | src[at + 5] << 8 | src[at + 6] << 16 | src[at + 7] << 24); continue; }
    if (magic !== 0xfd2fb528) throw rbxBad('This file is damaged.');
    const fd = src[at + 4]; at += 5; const single = fd >> 5 & 1, fcs = fd >> 6; if (fd & 3) throw rbxBad('This file uses a kind of squashing this viewer cannot open.');
    if (!single) at++; at += fcs === 0 ? single : fcs === 1 ? 2 : fcs === 2 ? 4 : 8;
    let out = new Uint8Array(Math.max(want || 0, 1 << 16)), o = 0; const rep = [1, 4, 8]; let huff = null, tl = null, to = null, tm = null;
    const room = n => { if (o + n > RBX_CAP) throw rbxBad('This file is too big to open here.'); if (o + n > out.length) { const b = new Uint8Array(Math.max(out.length * 2, o + n)); b.set(out.subarray(0, o)); out = b; } };
    for (; ;) {
      const bh = src[at] | src[at + 1] << 8 | src[at + 2] << 16; at += 3; const last = bh & 1, type = bh >> 1 & 3, size = bh >> 3;
      if (type === 0) { room(size); out.set(src.subarray(at, at + size), o); o += size; at += size; }
      else if (type === 1) { room(size); out.fill(src[at], o, o + size); o += size; at++; }
      else if (type === 2) {
        const end = at + size; let p = at; const b0 = src[p], lt = b0 & 3, sf = b0 >> 2 & 3; let lit, regen, comp = 0, streams = 1;
        if (lt < 2) {
          if (!(sf & 1)) { regen = b0 >> 3; p += 1; } else if (sf === 1) { regen = (b0 >> 4) + (src[p + 1] << 4); p += 2; } else { regen = (b0 >> 4) + (src[p + 1] << 4) + (src[p + 2] << 12); p += 3; }
          if (lt === 0) { lit = src.subarray(p, p + regen); p += regen; } else { lit = new Uint8Array(regen).fill(src[p]); p++; }
        } else {
          if (sf < 2) { const v = (b0 | src[p + 1] << 8 | src[p + 2] << 16) >>> 4; regen = v & 1023; comp = v >> 10; streams = sf ? 4 : 1; p += 3; }
          else if (sf === 2) { const v = (b0 | src[p + 1] << 8 | src[p + 2] << 16 | src[p + 3] << 24) >>> 4; regen = v & 16383; comp = v >>> 14; streams = 4; p += 4; }
          else { const v = (b0 | src[p + 1] << 8 | src[p + 2] << 16 | src[p + 3] << 24) >>> 4; regen = v & 262143; comp = (v >>> 18) + src[p + 4] * 1024; streams = 4; p += 5; }
          const stop = p + comp; if (lt === 2) { const h = zHuffRead(src, p); huff = h.huff; p += h.used; } if (!huff) throw rbxBad('This file is damaged.');
          lit = new Uint8Array(regen);
          if (streams === 1) zHuffStream(huff, src.subarray(p, stop), lit, 0, regen);
          else {
            const s1 = src[p] | src[p + 1] << 8, s2 = src[p + 2] | src[p + 3] << 8, s3 = src[p + 4] | src[p + 5] << 8; p += 6; const q = regen + 3 >> 2;
            zHuffStream(huff, src.subarray(p, p + s1), lit, 0, q); zHuffStream(huff, src.subarray(p + s1, p + s1 + s2), lit, q, q);
            zHuffStream(huff, src.subarray(p + s1 + s2, p + s1 + s2 + s3), lit, 2 * q, q); zHuffStream(huff, src.subarray(p + s1 + s2 + s3, stop), lit, 3 * q, regen - 3 * q);
          }
          p = stop;
        }
        let ns = src[p++]; if (ns >= 128) { if (ns === 255) { ns = src[p] + (src[p + 1] << 8) + 0x7f00; p += 2; } else ns = (ns - 128 << 8) + src[p++]; }
        let lp = 0;
        if (ns) {
          const modes = src[p++], pick = (mode, old, norm, al, maxAl, maxSym) => {
            if (mode === 0) return zFseTable(norm, al); if (mode === 1) { const s = src[p++]; return { al: 0, sym: Uint8Array.of(s), nb: Uint8Array.of(0), base: Uint16Array.of(0) }; }
            if (mode === 2) { const f = zFseRead(src, p, maxAl, maxSym); p += f.used; return f.table; } if (!old) throw rbxBad('This file is damaged.'); return old;
          };
          tl = pick(modes >> 6, tl, ZLL, 6, 9, 35); to = pick(modes >> 4 & 3, to, ZOF, 5, 8, 31); tm = pick(modes >> 2 & 3, tm, ZML, 6, 9, 52);
          const r = zBack(src.subarray(p, end)); let sl = r.get(tl.al), so = r.get(to.al), sm = r.get(tm.al);
          for (let i = 0; i < ns; i++) {
            const oc = to.sym[so], mc = tm.sym[sm], lc = tl.sym[sl]; if (oc > 31 || mc > 52 || lc > 35) throw rbxBad('This file is damaged.');
            const ov = 2 ** oc + r.get(oc), ml = ZMLB[mc] + r.get(ZMLX[mc]), ll = ZLLB[lc] + r.get(ZLLX[lc]); let off;
            if (ov > 3) { off = ov - 3; rep[2] = rep[1]; rep[1] = rep[0]; rep[0] = off; }
            else { const k = ov - 1 + (ll ? 0 : 1); if (k === 0) off = rep[0]; else { off = k === 3 ? rep[0] - 1 : rep[k]; if (k > 1) rep[2] = rep[1]; rep[1] = rep[0]; rep[0] = off; } }
            if (i < ns - 1) { sl = tl.base[sl] + r.get(tl.nb[sl]); sm = tm.base[sm] + r.get(tm.nb[sm]); so = to.base[so] + r.get(to.nb[so]); }
            if (lp + ll > lit.length || off < 1 || off > o + ll) throw rbxBad('This file is damaged.');
            room(ll + ml); out.set(lit.subarray(lp, lp + ll), o); o += ll; lp += ll; let s = o - off; for (let k = 0; k < ml; k++) out[o++] = out[s++];
          }
        }
        room(lit.length - lp); out.set(lit.subarray(lp), o); o += lit.length - lp; at = end;
      } else throw rbxBad('This file is damaged.');
      if (last) break;
    }
    if (fd & 4) at += 4; parts.push(out.subarray(0, o)); total += o;
  }
  if (parts.length === 1) return parts[0]; const all = new Uint8Array(total); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; } return all;
}

// The properties we read. Everything else in a file, scripts included, is stepped over without being decoded.
const RBX_WANT = new Set(['Name', 'size', 'Size', 'CFrame', 'Color3uint8', 'Color', 'Transparency', 'Material', 'shape', 'PhysicalConfigData', 'PhysicsData', 'InitialSize', 'MeshType', 'Scale']);
const RBX_AX = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]];
function rbxBinary(d) {
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength); let at = 32; const inst = new Map(), types = new Map(), shared = [];
  const reader = b => {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), r = {
      p: 0, b, u8: () => b[r.p++], u32: () => { const x = dv.getUint32(r.p, true); r.p += 4; return x; }, f32: () => { const x = dv.getFloat32(r.p, true); r.p += 4; return x; },
      bytes: () => { const n = r.u32(); if (r.p + n > b.length) throw rbxBad('This file is damaged.'); const s = b.subarray(r.p, r.p + n); r.p += n; return s; }, str: () => text(r.bytes()),
      inter: n => { if (r.p + n * 4 > b.length) throw rbxBad('This file is damaged.'); const o = new Uint32Array(n); for (let i = 0; i < n; i++) o[i] = (b[r.p + i] << 24 | b[r.p + n + i] << 16 | b[r.p + 2 * n + i] << 8 | b[r.p + 3 * n + i]) >>> 0; r.p += n * 4; return o; },
      i32s: n => Array.from(r.inter(n), x => x >>> 1 ^ -(x & 1)), refs: n => { let a = 0; return r.i32s(n).map(x => a += x); },
      f32s: n => { const u = r.inter(n), f = new Float32Array(n), w = new Uint32Array(f.buffer); for (let i = 0; i < n; i++) w[i] = u[i] >>> 1 | (u[i] & 1) << 31; return f; },
    }; return r;
  };
  const cframes = (r, n) => {
    const rot = []; for (let i = 0; i < n; i++) { const t = r.u8(); if (t) { const x = RBX_AX[(t - 1) / 6 | 0], y = RBX_AX[(t - 1) % 6]; if (!x) throw rbxBad('This file is damaged.'); const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]; rot.push([x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]]); } else { const m = []; for (let k = 0; k < 9; k++) m.push(r.f32()); rot.push(m); } }
    const x = r.f32s(n), y = r.f32s(n), z = r.f32s(n); return rot.map((m, i) => ({ pos: [x[i], y[i], z[i]], rot: m }));
  };
  const values = (r, t, n) => {
    if (t === 1) { const o = []; for (let i = 0; i < n; i++) o.push(r.bytes()); return o; }
    if (t === 2) { const o = []; for (let i = 0; i < n; i++) o.push(!!r.u8()); return o; }
    if (t === 4) return Array.from(r.f32s(n)); if (t === 0x12) return Array.from(r.inter(n));
    if (t === 0xc || t === 0xe) { const x = r.f32s(n), y = r.f32s(n), z = r.f32s(n); return Array.from(x, (_, i) => [x[i], y[i], z[i]]); }
    if (t === 0x10) return cframes(r, n);
    if (t === 0x1a) { const o = []; for (let i = 0; i < n; i++) o.push([r.b[r.p + i], r.b[r.p + n + i], r.b[r.p + 2 * n + i]]); r.p += 3 * n; return o; }
    if (t === 0x1c) return Array.from(r.inter(n), i => shared[i] || null);
    return null; // a kind we have no use for
  };
  for (let guard = 0; guard < 4e6; guard++) {
    if (at + 16 > d.length) throw rbxBad('This file stops early. Try saving it again.');
    const name = text(d.subarray(at, at + 4)).replace(/\0+$/, ''), c = v.getUint32(at + 4, true), u = v.getUint32(at + 8, true); at += 16; if (u > RBX_CAP || at + (c || u) > d.length) throw rbxBad('This file is damaged or too big.');
    const raw = d.subarray(at, at + (c || u)); at += c || u; if (name === 'END') break; if (name !== 'INST' && name !== 'PROP' && name !== 'PRNT' && name !== 'SSTR') continue;
    const b = !c ? raw : raw[0] === 0x28 && raw[1] === 0xb5 && raw[2] === 0x2f && raw[3] === 0xfd ? rbxZstd(raw, u) : rbxLz4(raw, u); if (b.length !== u) throw rbxBad('This file is damaged.');
    const q = reader(b);
    if (name === 'SSTR') { q.u32(); const n = q.u32(); for (let i = 0; i < n; i++) { q.p += 16; shared.push(q.bytes()); } }
    else if (name === 'INST') { const t = q.u32(), cls = q.str(); q.u8(); const n = q.u32(), refs = q.refs(n); types.set(t, { cls, refs }); for (const x of refs) inst.set(x, { cls, p: {}, parent: -1, id: x }); }
    else if (name === 'PROP') {
      const t = q.u32(), prop = q.str(), ty = types.get(t); if (!ty || !RBX_WANT.has(prop) || q.p >= b.length) continue;
      const kind = q.u8(); let vs = null; try { vs = values(q, kind, ty.refs.length); } catch { vs = null; }
      if (vs) ty.refs.forEach((x, i) => { inst.get(x).p[prop] = vs[i]; });
    } else { q.u8(); const n = q.u32(), a = q.refs(n), p = q.refs(n); a.forEach((x, i) => { const it = inst.get(x); if (it) it.parent = p[i]; }); }
  }
  for (const it of inst.values()) if (it.p.Name instanceof Uint8Array) it.p.Name = text(it.p.Name);
  return inst;
}
// The XML kind. A small reader of our own, so it works the same everywhere and never builds a page from the file.
function rbxXml(d) {
  const s = text(d), inst = new Map(), shared = new Map(), stack = []; let id = 0, prop = null, sub = null, inProps = 0, sharedKey = null;
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([A-Za-z0-9_]+)((?:\s+[A-Za-z0-9_:]+\s*=\s*"[^"]*")*)\s*(\/?)>|([^<]+)/g, attr = (a, k) => { const m = new RegExp('\\s' + k + '\\s*=\\s*"([^"]*)"').exec(a || ''); return m ? m[1] : ''; };
  const num = t => { const x = +t; return Number.isFinite(x) ? x : /^-?INF$/i.test(t) ? (t[0] === '-' ? -1e30 : 1e30) : 0; }, un = t => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const done = () => {
    const it = stack[stack.length - 1], p = prop; prop = null; sub = null; if (!it || !p || !RBX_WANT.has(p.name)) return; const t = p.text.trim(), f = p.f;
    let val = null;
    if (p.tag === 'string') val = un(t); else if (p.tag === 'float' || p.tag === 'double' || p.tag === 'token' || p.tag === 'int') val = num(t); else if (p.tag === 'bool') val = t === 'true';
    else if (p.tag === 'Vector3') val = [num(f.X), num(f.Y), num(f.Z)]; else if (p.tag === 'Color3') val = f.R !== undefined ? [num(f.R), num(f.G), num(f.B)] : (x => [(x >> 16 & 255) / 255, (x >> 8 & 255) / 255, (x & 255) / 255])(num(t));
    else if (p.tag === 'Color3uint8') { const x = num(t); val = [x >> 16 & 255, x >> 8 & 255, x & 255]; }
    else if (p.tag === 'CoordinateFrame') val = { pos: [num(f.X), num(f.Y), num(f.Z)], rot: ['R00', 'R01', 'R02', 'R10', 'R11', 'R12', 'R20', 'R21', 'R22'].map(k => num(f[k])) };
    else if (p.tag === 'BinaryString') { try { val = b64(t.replace(/\s+/g, '')); } catch { val = null; } } else if (p.tag === 'SharedString') val = { shared: t };
    if (val !== null) it.p[p.name] = val;
  };
  let m; while ((m = re.exec(s))) {
    if (m[1] !== undefined) { if (prop && !sub && RBX_WANT.has(prop.name)) prop.text += m[1]; continue; }
    if (m[6] !== undefined) { if (sharedKey !== null) shared.set(sharedKey, (shared.get(sharedKey) || '') + m[6]); else if (prop) { if (sub) prop.f[sub] = (prop.f[sub] || '') + m[6].trim(); else if (RBX_WANT.has(prop.name)) prop.text += m[6]; } continue; }
    const close = m[2] === '/', tag = m[3], a = m[4], self = m[5] === '/';
    if (tag === 'Item') { if (close) stack.pop(); else { const it = { cls: attr(a, 'class'), p: {}, parent: stack.length ? stack[stack.length - 1].id : -1, id: id++ }; inst.set(it.id, it); if (!self) stack.push(it); } }
    else if (tag === 'Properties') inProps += close ? -1 : self ? 0 : 1;
    else if (tag === 'SharedString' && !inProps) { if (close) sharedKey = null; else if (!self) sharedKey = attr(a, 'md5'); }
    else if (inProps) { if (close) { if (sub === tag) sub = null; else if (prop && prop.tag === tag) done(); } else if (!prop) { prop = { tag, name: attr(a, 'name'), text: '', f: {} }; if (self) done(); } else if (!self) sub = tag; }
    if (inst.size > 2e6) throw rbxBad('This file has too many pieces to open here.');
  }
  for (const it of inst.values()) for (const k in it.p) if (it.p[k] && it.p[k].shared !== undefined) { const t = shared.get(it.p[k].shared); try { it.p[k] = t ? b64(t.replace(/\s+/g, '')) : null; } catch { it.p[k] = null; } }
  return inst;
}

// A mesh's simple outline, as saved in the file (version 8). The method follows the open-source rbx_mesh project
// by krakow10 (MIT or Apache-2.0); this is our own version of it. Returns null for a plain box.
function rbxOutline(b) {
  if (!b || b.length < 12 || text(b.subarray(0, 6)) !== 'CSGPHS') return null; const ver = new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(6, true); if (ver !== 8) return null;
  const d = rbxZstd(b.subarray(12)), dv = new DataView(d.buffer, d.byteOffset, d.byteLength), u = i => dv.getUint32(i, true), H = u(0), V = u(4), F = u(8), raw = u(20), nb = u(24), cl = u(28), pl = u(32); let o = 60; const out = [];
  if (H > 1e6 || V > 4e6 || F > 8e6 || pl !== V * 12) throw rbxBad('outline');
  if (raw) {
    const arr = f => { const n = u(o); o += 4; const r = []; for (let i = 0; i < n; i++, o += 4) r.push(u(o)); const m = n ? r[n - 1] : 0, vals = []; for (let i = 0; i < m; i++, o += 4) vals.push(f ? dv.getFloat32(o, true) : u(o)); return [r, vals]; };
    const [fr, fa] = arr(false), [pr, po] = arr(true); for (let i = 0; i + 1 < fr.length; i++) out.push({ pos: po.slice(pr[i], pr[i + 1]), idx: fa.slice(fr[i], fr[i + 1]) }); if (o !== 60 + raw) throw rbxBad('outline');
  }
  const words = d.subarray(o, o + cl); o += cl; let bp = 0;
  // the bits are stored most significant first within each 32-bit word's used part: rebuild that order
  const order = []; { let left = nb; for (let w = 0; w * 4 < words.length && left > 0; w++) { const k = Math.min(32, left), word = (words[w * 4] | words[w * 4 + 1] << 8 | words[w * 4 + 2] << 16 | words[w * 4 + 3] << 24) >>> 0; left -= k; for (let j = k - 1; j >= 0; j--) order.push(word / 2 ** j & 1); } }
  const sym = () => { if (bp >= order.length) throw rbxBad('outline'); if (!order[bp]) { bp++; return 'C'; } if (bp + 2 >= order.length) throw rbxBad('outline'); const c = order[bp + 1] * 2 + order[bp + 2]; bp += 3; return 'SLRE'[c]; };
  const B = -1, P = -2, U = -3, nx = e => (e / 3 | 0) * 3 + (e + 1) % 3, pv = e => (e / 3 | 0) * 3 + (e + 2) % 3; let k = 0, nf = 0;
  for (let h = 0; h < H; h++) {
    const adj = [B, U, B], ind = [0, 1, 2], stack = []; let nv = 3, cur = 1;
    const zip = e => {
      while (adj[e] === P) {
        let c = nx(e); while (adj[c] >= 0) c = nx(adj[c]); if (adj[c] !== B) break;
        adj[e] = c; adj[c] = e; e = pv(e); let pe = e; const keep = ind[pv(c)]; ind[pv(e)] = keep; let q = adj[e];
        while (q >= 0 && c !== pe) { pe = pv(q); ind[pv(pe)] = keep; q = adj[pe]; }
        while (adj[e] >= 0 && e !== c) e = pv(adj[e]);
      }
    };
    for (let guard = 0; ; guard++) {
      if (guard > 3 * F + 16) throw rbxBad('outline');
      const f = adj.length; adj.push(cur, U, U); ind.push(0, ind[pv(cur)], ind[nx(cur)]); adj[cur] = f; cur = f + 1; const y = sym();
      if (y === 'C') { ind[f] = nv++; adj[f + 2] = B; } else if (y === 'S') stack.push(f + 2); else if (y === 'L') { adj[cur] = P; cur = f + 2; } else if (y === 'R') { adj[f + 2] = P; zip(f + 2); }
      else { adj[f + 1] = P; adj[f + 2] = P; zip(f + 2); if (!stack.length) break; cur = stack.pop(); }
    }
    if (k + nv > V) throw rbxBad('outline'); const pos = []; for (let j = 0; j < nv * 3; j++) pos.push(dv.getFloat32(o + (k * 3 + j) * 4, true)); out.push({ pos, idx: ind }); k += nv; nf += ind.length / 3;
  }
  if (k !== V || nf !== F || bp !== nb) throw rbxBad('outline'); return out;
}

const RBX_METAL = { 1040: [.6, .8], 1056: [.9, .45], 1072: [1, .25], 1088: [.9, .4] }, RBX_ROUGH = { 256: .55, 272: .35, 288: .5, 1536: .15, 1568: .05, 1584: .3 };
const RBX_PARTS = new Set(['Part', 'WedgePart', 'CornerWedgePart', 'TrussPart', 'SpawnLocation', 'Seat', 'VehicleSeat', 'MeshPart', 'UnionOperation', 'PartOperation', 'IntersectOperation', 'NegateOperation']);
function loadRoblox(d, opt) {
  const xml = d[0] === 0x3c && text(d.subarray(0, 8)) !== '<roblox!'; if (!xml && text(d.subarray(0, 8)) !== '<roblox!') throw rbxBad('This does not look like a Roblox place or model file.');
  const inst = xml ? rbxXml(d) : rbxBinary(d), groups = new Map(), tally = { blocks: 0, balls: 0, cylinders: 0, wedges: 0, outlines: 0, meshBoxes: 0, hidden: 0, scripts: 0, pictures: 0, terrain: 0, other: 0 };
  const meshKids = new Map(); for (const it of inst.values()) if (it.cls === 'SpecialMesh' || it.cls === 'BlockMesh' || it.cls === 'CylinderMesh') meshKids.set(it.parent, it);
  const group = (col, mat, alpha) => {
    const key = col.join(',') + '|' + mat + '|' + alpha; let g = groups.get(key);
    if (!g) {
      const lin = col.map(c => Math.pow(c / 255, 2.2)), m = { ...MATERIAL(), name: 'Colour ' + (groups.size + 1), colour: [...lin, alpha], roughness: RBX_ROUGH[mat] ?? .85 };
      if (RBX_METAL[mat]) { m.metallic = RBX_METAL[mat][0]; m.roughness = RBX_METAL[mat][1]; } if (mat === 288) m.emission = lin.map(c => c * 2); if (alpha < 1) m.alphaMode = 'BLEND';
      groups.set(key, g = { m, pos: [], nrm: [], idx: [] });
    } return g;
  };
  let count = 0;
  const put = (g, cf, verts, faces, smooth) => { // faces: lists of corner numbers; flat faces get their own corners so edges stay sharp
    const R = cf.rot, T = cf.pos, at = (x, y, z) => [(R[0] * x + R[1] * y + R[2] * z + T[0]) * RBX_STUD, (R[3] * x + R[4] * y + R[5] * z + T[1]) * RBX_STUD, (R[6] * x + R[7] * y + R[8] * z + T[2]) * RBX_STUD], dir = (x, y, z) => [R[0] * x + R[1] * y + R[2] * z, R[3] * x + R[4] * y + R[5] * z, R[6] * x + R[7] * y + R[8] * z];
    if (smooth) { const base = g.pos.length / 3; for (let i = 0; i < verts.length; i += 3) { g.pos.push(...at(verts[i], verts[i + 1], verts[i + 2])); g.nrm.push(...dir(smooth[i], smooth[i + 1], smooth[i + 2])); } for (const i of faces) g.idx.push(base + i); count += faces.length / 3; return; }
    for (const f of faces) {
      const a = f[0] * 3, b = f[1] * 3, c = f[2] * 3, ux = verts[b] - verts[a], uy = verts[b + 1] - verts[a + 1], uz = verts[b + 2] - verts[a + 2], vx = verts[c] - verts[a], vy = verts[c + 1] - verts[a + 1], vz = verts[c + 2] - verts[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1, n = dir(nx / l, ny / l, nz / l), base = g.pos.length / 3;
      for (const i of f) { g.pos.push(...at(verts[i * 3], verts[i * 3 + 1], verts[i * 3 + 2])); g.nrm.push(...n); } for (let i = 1; i + 1 < f.length; i++) g.idx.push(base, base + i, base + i + 1); count += f.length - 2;
    }
  };
  const box = (x, y, z) => [[-x, -y, -z, x, -y, -z, x, y, -z, -x, y, -z, -x, -y, z, x, -y, z, x, y, z, -x, y, z], [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]]];
  const ball = (x, y, z) => { const v = [], n = [], f = [], A = 20, Bn = 12; for (let j = 0; j <= Bn; j++) for (let i = 0; i <= A; i++) { const t = j / Bn * Math.PI, p = i / A * 2 * Math.PI, sx = Math.sin(t) * Math.cos(p), sy = Math.cos(t), sz = Math.sin(t) * Math.sin(p); v.push(sx * x, sy * y, sz * z); const l = Math.hypot(sx / x, sy / y, sz / z) || 1; n.push(sx / x / l, sy / y / l, sz / z / l); } for (let j = 0; j < Bn; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i, b = a + A + 1; f.push(a, a + 1, b, a + 1, b + 1, b); } return [v, f, n]; };
  // A place often stands on one enormous floor. Trim it to the build, so the build fills the view instead of the floor.
  { const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30], big = []; let some = false;
    for (const it of inst.values()) { if (!RBX_PARTS.has(it.cls)) continue; const s = it.p.size || it.p.Size, cf = it.p.CFrame; if (!s || !cf || !cf.rot || ![...s, ...cf.pos].every(Number.isFinite) || it.p.Transparency > .98) continue;
      if (Math.max(s[0], s[2]) > 400) { big.push(it); continue; } const r = Math.hypot(s[0], s[1], s[2]) / 2; some = true; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], cf.pos[k] - r); hi[k] = Math.max(hi[k], cf.pos[k] + r); } }
    if (some) for (const it of big) { const s = it.p.size || it.p.Size, cf = it.p.CFrame, R = cf.rot; if (Math.abs(R[0]) < .999 || Math.abs(R[4]) < .999 || Math.abs(R[8]) < .999) continue; const ns = [...s], np = [...cf.pos];
      for (const k of [0, 2]) { const a = Math.max(cf.pos[k] - s[k] / 2, lo[k] - 24), z = Math.min(cf.pos[k] + s[k] / 2, hi[k] + 24); if (z - a > 1 && z - a < s[k]) { ns[k] = z - a; np[k] = (a + z) / 2; tally.trimmed = 1; } }
      it.p.size = ns; it.p.Size = ns; it.p.CFrame = { pos: np, rot: R }; } }
  for (const it of inst.values()) {
    const c = it.cls, p = it.p; if (/Script$/.test(c)) { tally.scripts++; continue; } if (c === 'Decal' || c === 'Texture' || c === 'SurfaceAppearance') { tally.pictures++; continue; } if (c === 'Terrain') { tally.terrain++; continue; }
    if (!RBX_PARTS.has(c)) continue; const s = p.size || p.Size, cf = p.CFrame; if (!s || !cf || !cf.rot || cf.rot.length !== 9 || ![...s, ...cf.pos, ...cf.rot].every(Number.isFinite)) { tally.other++; continue; }
    const tr = Number.isFinite(p.Transparency) ? p.Transparency : 0; if (tr > .98 || c === 'NegateOperation') { tally.hidden++; continue; }
    const col = p.Color3uint8 || (p.Color ? p.Color.map(x => Math.round(Math.min(1, Math.max(0, x)) * 255)) : [163, 162, 165]), mat = p.Material | 0, glass = mat === 1568, alpha = Math.round((glass ? Math.min(1 - tr, .35) : 1 - tr) * 20) / 20, g = group(col, mat, alpha);
    const x = s[0] / 2, y = s[1] / 2, z = s[2] / 2, kid = meshKids.get(it.id); let shape = c === 'WedgePart' ? 3 : c === 'CornerWedgePart' ? 4 : c === 'Part' ? p.shape ?? 1 : 1;
    if (kid && kid.cls === 'SpecialMesh') { const t = kid.p.MeshType; shape = t === 3 || t === 0 ? 0 : t === 4 ? 2 : t === 2 ? 3 : t === 5 ? -1 : 1; } if (kid && kid.cls === 'CylinderMesh') shape = 5;
    if (c === 'MeshPart' || /Operation$/.test(c) || shape === -1) {
      let hulls = null; try { hulls = rbxOutline(p.PhysicalConfigData || p.PhysicsData); } catch { hulls = null; }
      if (hulls && hulls.length) { const n0 = p.InitialSize, k = n0 && n0.every(v => v > 1e-6) ? [s[0] / n0[0], s[1] / n0[1], s[2] / n0[2]] : [1, 1, 1]; for (const h of hulls) { const v = h.pos.map((q, i) => q * k[i % 3]), f = []; for (let i = 0; i + 2 < h.idx.length; i += 3) f.push([h.idx[i], h.idx[i + 1], h.idx[i + 2]]); put(g, cf, v, f); } tally.outlines++; }
      else { put(g, cf, ...box(x, y, z)); tally.meshBoxes++; }
    } else if (shape === 0) { const b = ball(x, y, z); put(g, cf, b[0], b[1], b[2]); tally.balls++; }
    else if (shape === 2 || shape === 5) { // a Part's cylinder lies along its X; a CylinderMesh stands along Y
      const v = [], f = [], N = 24, up = shape === 5; for (let i = 0; i < N; i++) { const a = i / N * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a); if (up) v.push(ca * x, -y, sa * z, ca * x, y, sa * z); else v.push(-x, ca * y, sa * z, x, ca * y, sa * z); }
      const e0 = [], e1 = []; for (let i = 0; i < N; i++) { const j = (i + 1) % N; f.push(up ? [i * 2, i * 2 + 1, j * 2 + 1, j * 2] : [i * 2, j * 2, j * 2 + 1, i * 2 + 1]); e0.push(i * 2); e1.push(i * 2 + 1); } f.push(up ? e0 : e0.reverse(), up ? e1.reverse() : e1); put(g, cf, v, f); tally.cylinders++;
    } else if (shape === 3) { put(g, cf, [-x, -y, -z, x, -y, -z, x, -y, z, -x, -y, z, -x, y, z, x, y, z], [[0, 1, 2, 3], [3, 2, 5, 4], [0, 4, 5, 1], [0, 3, 4], [1, 5, 2]]); tally.wedges++; }
    else if (shape === 4) { put(g, cf, [-x, -y, -z, x, -y, -z, x, -y, z, -x, -y, z, x, y, -z], [[0, 1, 2, 3], [0, 4, 1], [1, 4, 2], [2, 4, 3], [3, 4, 0]]); tally.wedges++; }
    else { put(g, cf, ...box(x, y, z)); tally.blocks++; }
    if (count > 6e6) throw rbxBad('This place has too many pieces to open here. Try saving a smaller part of it.');
  }
  const list = [...groups.values()].filter(g => g.idx.length); if (!list.length) throw rbxBad('We could not find any blocks or shapes in this file.');
  const out = simple(opt.name || 'place', xml ? 'roblox-xml' : 'roblox', list.map((g, i) => ({ name: 'Colour ' + (i + 1), pos: new Float32Array(g.pos), nrm: new Float32Array(g.nrm), idx: new Uint32Array(g.idx), material: i })), list.map(g => g.m));
  const shown = tally.blocks + tally.balls + tally.cylinders + tally.wedges + tally.outlines + tally.meshBoxes; out.roblox = { ...tally, shown };
  if (tally.outlines) out.warnings.push(`${tally.outlines} detailed models are shown as simple outlines, because their detail is kept on Roblox, not in your file.`);
  if (tally.meshBoxes) out.warnings.push(`${tally.meshBoxes} models are shown as plain boxes, because their shape is kept on Roblox, not in your file.`);
  if (tally.pictures) out.warnings.push(`${tally.pictures} pictures and stickers are left out, because they are kept on Roblox, not in your file.`);
  if (tally.trimmed) out.warnings.push('The big floor was trimmed to fit round your build.');
  if (tally.terrain) out.warnings.push('The land (terrain) is not shown yet.'); if (tally.scripts) out.warnings.push(tally.scripts === 1 ? '1 script was skipped. Scripts are never run here.' : `${tally.scripts} scripts were skipped. Scripts are never run here.`);
  return out;
}
