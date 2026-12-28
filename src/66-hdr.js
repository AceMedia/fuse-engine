// ---- Radiance .hdr pictures, for lighting a scene with a photograph of a real place
// Read a row at a time and made smaller on the way by averaging, so a small bright sun keeps all its light and a big file never fills the memory.
async function readHdr(b, most = Infinity) {
  let at = 0; const line = () => { let s = ''; while (at < b.length && b[at] !== 10) s += String.fromCharCode(b[at++]); at++; return s.trim(); }, short = () => { throw bad('This HDR picture is cut short.'); };
  if (b[0] !== 35 || b[1] !== 63) throw bad('This is not a Radiance .hdr picture.'); line(); let exposure = 1, size = null;
  for (let n = 0; n < 200 && !size; n++) {
    const s = line(); if (/^FORMAT=/.test(s) && !/32-bit_rle_rgbe/.test(s)) throw bad('Only RGB HDR pictures can be opened.'); if (/^EXPOSURE=/.test(s)) exposure *= +s.slice(9) || 1; size = /^-Y (\d+) \+X (\d+)$/.exec(s);
    if (!size && /^[+-][XY] \d+ [+-][XY] \d+$/.test(s)) throw bad('This HDR picture is stored sideways or upside down. Save it again the usual way up.');
  }
  const H = size ? +size[1] : 0, W = size ? +size[2] : 0; if (!W || !H) throw bad('This HDR picture does not say how big it is.'); if (W * H > 1.4e8) throw new FuseError('too-big', 'This HDR picture is too big to open.'); if (b.length - at < H * 4) short();
  const width = Math.min(W, most), height = width === W ? H : Math.max(1, Math.round(H * width / W)), data = new Float32Array(width * height * 3), row = new Uint8Array(W * 4), sum = new Float64Array(width * 3), wide = new Uint32Array(width), to = new Uint32Array(W);
  for (let x = 0; x < width; x++) { const a = Math.floor(x * W / width), z = Math.floor((x + 1) * W / width); wide[x] = z - a; to.fill(x * 3, a, z); }
  for (let y = 0, out = 0, rows = 0, t = performance.now(); y < H; y++) {
    if (at + 4 > b.length) short();
    if (W >= 8 && W < 32768 && b[at] === 2 && b[at + 1] === 2 && (b[at + 2] << 8 | b[at + 3]) === W) { // each of the four numbers by itself, in runs
      at += 4; for (let c = 0; c < 4; c++) for (let x = 0; x < W;) { if (at >= b.length) short(); let n = b[at++]; if (n > 128) { n -= 128; if (x + n > W || at >= b.length) short(); const v = b[at++]; while (n--) row[x++ * 4 + c] = v; } else { if (!n || x + n > W || at + n > b.length) short(); while (n--) row[x++ * 4 + c] = b[at++]; } }
    } else for (let x = 0, shift = 0; x < W;) { // plain dots, or the older kind of run
      if (at + 4 > b.length) short(); if (x && b[at] === 1 && b[at + 1] === 1 && b[at + 2] === 1) { for (let n = b[at + 3] * 2 ** shift; n > 0 && x < W; n--, x++) row.copyWithin(x * 4, x * 4 - 4, x * 4); shift += 8; } else { for (let c = 0; c < 4; c++) row[x * 4 + c] = b[at + c]; x++; shift = 0; } at += 4;
    }
    for (let x = 0; x < W; x++) { const e = row[x * 4 + 3]; if (!e) continue; const k = 2 ** (e - 136) / exposure, o = to[x]; sum[o] += row[x * 4] * k; sum[o + 1] += row[x * 4 + 1] * k; sum[o + 2] += row[x * 4 + 2] * k; } rows++;
    if (y + 1 === Math.floor((out + 1) * H / height)) { for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++) data[(out * width + x) * 3 + c] = sum[x * 3 + c] / (wide[x] * rows); sum.fill(0); rows = 0; out++; }
    if (performance.now() - t > 12) { await soon(); t = performance.now(); } // a big one takes a while: let the page breathe
  }
  return { width, height, data };
}
