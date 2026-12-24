// ---- small maths. Matrices are 16 numbers, column-major. Y is up, metres, right-handed, as in glTF.
const V = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(a[0], a[1], a[2]), norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
};
const M = {
  id: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  mul(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; },
  inv(a) {
    const o = new Array(16), b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4], b03 = a[1] * a[6] - a[2] * a[5], b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6],
      b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12], b08 = a[8] * a[15] - a[11] * a[12], b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
    let d = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06; if (!d) return M.id(); d = 1 / d;
    o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * d; o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * d; o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * d; o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * d;
    o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * d; o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * d; o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * d; o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * d;
    o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * d; o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * d; o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * d; o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * d;
    o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * d; o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * d; o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * d; o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * d; return o;
  },
  trs(t, q, s) { const [x, y, z, w] = q, [a, b, c] = s; return [(1 - 2 * (y * y + z * z)) * a, 2 * (x * y + z * w) * a, 2 * (x * z - y * w) * a, 0, 2 * (x * y - z * w) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + x * w) * b, 0, 2 * (x * z + y * w) * c, 2 * (y * z - x * w) * c, (1 - 2 * (x * x + y * y)) * c, 0, t[0], t[1], t[2], 1]; },
  look(eye, at, up = [0, 1, 0]) { const z = V.norm(V.sub(eye, at)); let x = V.cross(up, z); if (V.len(x) < 1e-6) x = V.cross(Math.abs(z[1]) > .9 ? [0, 0, -Math.sign(z[1])] : [0, 1, 0], z); x = V.norm(x); const y = V.cross(z, x); return [...x, 0, ...y, 0, ...z, 0, ...eye, 1]; },
  point: (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]],
  det3: m => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]),
  // a view with half-width hw, half-height hh and centre (ox, oy), at one metre away (perspective) or anywhere (flat)
  proj(hw, hh, ox, oy, n, f, flat) { return flat ? [1 / hw, 0, 0, 0, 0, 1 / hh, 0, 0, 0, 0, -2 / (f - n), 0, -ox / hw, -oy / hh, -(f + n) / (f - n), 1] : [1 / hw, 0, 0, 0, 0, 1 / hh, 0, 0, ox / hw, oy / hh, -(f + n) / (f - n), -1, 0, 0, -2 * f * n / (f - n), 0]; }
};
// two 16-bit numbers for a direction; the lowest bit of the second carries a sign (tangents need one)
function pack(x, y, z, sign = 1) {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let u = x / l, v = y / l; if (z < 0) { const a = (1 - Math.abs(v)) * (u < 0 ? -1 : 1); v = (1 - Math.abs(u)) * (v < 0 ? -1 : 1); u = a; }
  const p = Math.round(u * 32767) & 65535, q = (Math.round(v * 32767) & 65534) | (sign < 0 ? 1 : 0); return (p | q << 16) >>> 0;
}
const lin = c => c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), lum = c => c[0] * .2126 + c[1] * .7152 + c[2] * .0722;
class FuseError extends Error { constructor(code, message) { super(message); this.code = code; this.name = code === 'abort' ? 'AbortError' : 'FuseError'; } }
