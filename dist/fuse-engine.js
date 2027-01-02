// Fuse Engine 0.10.0. Draws 3D models in a browser with WebGL2. MIT licence, (c) AceMedia. https://fuse.acemedia.ninja
(function (root) {
'use strict';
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

// ---- model files. Everything becomes the same plain shape: materials, pictures, meshes, a tree of nodes, animations.
const text = b => new TextDecoder().decode(b), bytes = d => d instanceof Uint8Array ? d : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d);
const bad = m => new FuseError('bad-file', m), FILE_KINDS = 'Please choose a .glb, .gltf, .obj, .stl, .vox or .bbmodel file, or a Roblox .rbxl, .rbxlx, .rbxm or .rbxmx file.';
const partOf = q => q ? q.holdout === true ? 1 : q.shadowCatcher === true ? 2 : 0 : 0; // cut out of the picture, or only there to catch shadows
const skin = q => { const r = q && q.subsurface >= .5 && q.subsurfaceRadius; return Array.isArray(r) && r.length === 3 && r.every(v => v >= 0 && v < 1e6) ? (r[0] + r[1] + r[2]) / 3 : 0; }; // one distance for all colours
const MATERIAL = () => ({ name: '', colour: [1, 1, 1, 1], metallic: 0, roughness: .5, emission: [0, 0, 0], normalScale: 1, occlusion: 1, alphaMode: 'OPAQUE', alphaCutoff: .5, doubleSided: false, lightStrength: 1, shadowed: 0, index: 0, atlas: false, objectNormals: false, transmission: 0, ior: 1.5, thin: false, clearcoat: 0, sheen: [0, 0, 0], sheenRoughness: 0, subsurface: 0, clearcoatRoughness: .03, specular: 1, specularColour: [1, 1, 1], attenuation: [1, 1, 1], attenuationDistance: 0, unlit: false, tex: {} });
const blank = (name, format) => ({ name, format, materials: [], pictures: [], meshes: [], nodes: [], roots: [], skins: [], animations: [], warnings: [], lightScale: 1 });
const CT = { 5120: [Int8Array, 127], 5121: [Uint8Array, 255], 5122: [Int16Array, 32767], 5123: [Uint16Array, 65535], 5125: [Uint32Array, 4294967295], 5126: [Float32Array, 1] }, NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const PLAIN = p => ({ picture: p, wrapS: 0, wrapT: 0, nearest: false, uv: 0, offset: [0, 0], scale: [1, 1], rotation: 0 });
// how a picture goes on past its edges: our own number, a word, or the number WebGL and glTF use
const WRAPS = new Map([[0, 0], [1, 1], [2, 2], [10497, 0], [33071, 1], [33648, 2], ['repeat', 0], ['clamp', 1], ['mirror', 2]]), layOf = t => ({ ...PLAIN(typeof t === 'object' ? t.picture : t), ...(typeof t === 'object' && t), wrapS: WRAPS.get(t.wrapS) ?? 0, wrapT: WRAPS.get(t.wrapT) ?? 0 });
const openPicture = blob => createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });

function b64(s) { const c = atob(s), a = new Uint8Array(c.length); for (let i = 0; i < c.length; i++) a[i] = c.charCodeAt(i); return a; }
function findFile(files, uri) { let u = uri; try { u = decodeURIComponent(uri); } catch { } u = u.replace(/\\/g, '/').replace(/^\.\//, ''); if (files[u]) return files[u]; const last = u.split('/').pop().toLowerCase(); for (const k in files) if (k.split('/').pop().toLowerCase() === last) return files[k]; return null; }

const DRACO = 'This file is squashed with Draco, which this viewer cannot open. Export it again with compression turned off.';
async function loadGltf(data, opt) {
  let J, bin = null; const d = bytes(data), files = opt.files || {};
  if (d[0] === 0x67 && d[1] === 0x6c && d[2] === 0x54 && d[3] === 0x46) {
    if (d.length < 20) throw bad('This file is cut short. Try copying or exporting it again.'); const v = new DataView(d.buffer, d.byteOffset, d.byteLength); if (v.getUint32(4, true) !== 2) throw bad('This is an old glTF 1 file. Please export it again as glTF 2.0.');
    if (v.getUint32(8, true) > d.length) throw bad('This file is cut short. Try copying or exporting it again.');
    const end = v.getUint32(8, true); for (let o = 12; o + 8 <= end;) { const n = v.getUint32(o, true), t = v.getUint32(o + 4, true), part = d.subarray(o + 8, o + 8 + n); if (t === 0x4e4f534a) try { J = JSON.parse(text(part)); } catch { throw bad('This file is damaged.'); } else if (t === 0x4e4942 && !bin) bin = part; o += 8 + n; }
  } else try { J = JSON.parse(text(d)); } catch { throw bad('This does not look like a glTF file.'); }
  if (!J || !J.asset || !/^2/.test(J.asset.version)) throw bad('This does not look like a glTF 2.0 file.');
  const G = k => J[k] || [], out = blank(opt.name || 'model', bin ? 'glb' : 'gltf'), blender = /blender/i.test(J.asset.generator || ''), squash = o => o.extensions && (o.extensions.EXT_meshopt_compression || o.extensions.KHR_meshopt_compression);
  const KNOWN = ['transmission', 'ior', 'volume', 'clearcoat', 'emissive_strength', 'specular', 'unlit', 'sheen', 'pbrSpecularGlossiness'].map(k => 'KHR_materials_' + k).concat('KHR_texture_transform', 'KHR_animation_pointer', 'KHR_mesh_quantization', 'KHR_lights_punctual', 'EXT_texture_webp', 'EXT_meshopt_compression', 'KHR_meshopt_compression');
  for (const e of J.extensionsRequired || []) if (!KNOWN.includes(e)) throw new FuseError('unsupported', e === 'KHR_draco_mesh_compression' ? DRACO : `This file needs ${e}, which this viewer cannot open.`);
  for (const e of J.extensionsUsed || []) if (!KNOWN.includes(e)) out.warnings.push(`${e} is ignored`);
  const fetchUri = async uri => {
    if (/^data:/.test(uri)) { const i = uri.indexOf(','); return /;base64/i.test(uri.slice(0, i)) ? b64(uri.slice(i + 1)) : new TextEncoder().encode(decodeURIComponent(uri.slice(i + 1))); }
    const f = findFile(files, uri); if (f) return bytes(f instanceof Blob ? await f.arrayBuffer() : f);
    if (opt.base) { const u = new URL(uri, opt.base); if (u.origin !== new URL(opt.base).origin) throw bad('This model asks for a file on another website, which is not allowed here.'); const r = await fetch(u); if (r.ok) return new Uint8Array(await r.arrayBuffer()); }
    throw bad(`This model needs another file: ${uri.slice(0, 80)}. Open them together.`);
  };
  const buffers = await Promise.all(G('buffers').map((b, i) => b.uri ? fetchUri(b.uri) : i === 0 && bin ? bin : squash(b) ? null : Promise.reject(bad('This file is missing its geometry.'))));
  const cut = () => bad('This file is damaged or cut short. Try copying or exporting it again.');
  const views = G('bufferViews').map(v => { const x = squash(v); if (x) return { data: meshopt(buffers[x.buffer].subarray(x.byteOffset || 0, (x.byteOffset || 0) + x.byteLength), x), stride: v.byteStride || 0 }; const b = buffers[v.buffer]; if (!b || (v.byteOffset || 0) + v.byteLength > b.length) throw cut(); return { data: b.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength), stride: v.byteStride || 0 }; });
  function raw(view, off, ct, n, count) { const [T] = CT[ct], size = T.BYTES_PER_ELEMENT, w = views[view], step = w.stride || size * n, o = new T(count * n), dv = w.data; if (count && off + step * (count - 1) + size * n > dv.length) throw cut(); const dst = new Uint8Array(o.buffer); if (step === size * n) dst.set(dv.subarray(off, off + step * count)); else for (let i = 0; i < count; i++) dst.set(dv.subarray(off + i * step, off + i * step + size * n), i * size * n); return o; }
  function acc(i, float = true) {
    const a = G('accessors')[i]; if (!a) throw cut(); const n = NC[a.type], [T, max] = CT[a.componentType]; let r = a.bufferView == null ? new T(a.count * n) : raw(a.bufferView, a.byteOffset || 0, a.componentType, n, a.count);
    if (a.sparse) { const s = a.sparse, ix = raw(s.indices.bufferView, s.indices.byteOffset || 0, s.indices.componentType, 1, s.count), va = raw(s.values.bufferView, s.values.byteOffset || 0, a.componentType, n, s.count); for (let k = 0; k < s.count; k++) for (let j = 0; j < n; j++) r[ix[k] * n + j] = va[k * n + j]; }
    if (float && T !== Float32Array) { const f = Float32Array.from(r); if (a.normalized) for (let k = 0; k < f.length; k++) f[k] = Math.max(-1, f[k] / max); r = f; } return r;
  }
  // pictures
  const wrapOf = w => w === 33071 ? 1 : w === 33648 ? 2 : 0;
  out.pictures = await Promise.all(G('images').map(async (im, i) => { const given = opt.images && opt.images[i]; if (given) { if (!(given.width > 0 && given.height > 0) || given.data.length !== given.width * given.height * 4) throw bad(`Picture ${i} was given with the wrong number of dots.`); return { name: im.name || '', bitmap: { width: given.width, height: given.height, data: bytes(given.data) } }; } try { const b = im.bufferView != null ? views[im.bufferView].data : await fetchUri(im.uri); return { name: im.name || '', bitmap: await openPicture(new Blob([b], { type: im.mimeType || '' })) }; } catch (e) { out.warnings.push(`Picture ${im.name || i + 1} could not be opened`); return null; } }));
  const texOf = t => { const x = t && G('textures')[t.index]; if (!x) return null; const web = x.extensions && x.extensions.EXT_texture_webp, src = web ? web.source : x.source; if (src == null || !out.pictures[src]) return null; const s = G('samplers')[x.sampler] || {}, tr = t.extensions && t.extensions.KHR_texture_transform || {}; return { picture: src, wrapS: wrapOf(s.wrapS), wrapT: wrapOf(s.wrapT), nearest: s.magFilter === 9728, uv: tr.texCoord ?? t.texCoord ?? 0, offset: tr.offset || [0, 0], scale: tr.scale || [1, 1], rotation: tr.rotation || 0 }; };
  out.materials = G('materials').map((m, i) => {
    const o = MATERIAL(), own = m.extras && m.extras.fuse || {}, p = m.pbrMetallicRoughness || {}, x = m.extensions || {}, e = k => x['KHR_materials_' + k] || {}, vol = x.KHR_materials_volume, sg = x.KHR_materials_pbrSpecularGlossiness;
    Object.assign(o, { name: m.name || `Material ${i + 1}`, colour: p.baseColorFactor || [1, 1, 1, 1], metallic: p.metallicFactor ?? 1, roughness: p.roughnessFactor ?? 1, emission: V.mul(m.emissiveFactor || [0, 0, 0], e('emissive_strength').emissiveStrength ?? 1), normalScale: m.normalTexture && m.normalTexture.scale || 1, occlusion: m.occlusionTexture && m.occlusionTexture.strength != null ? m.occlusionTexture.strength : 1, alphaMode: m.alphaMode || 'OPAQUE', alphaCutoff: m.alphaCutoff ?? .5, doubleSided: !!m.doubleSided,
      transmission: e('transmission').transmissionFactor || 0, ior: e('ior').ior ?? 1.5, clearcoat: e('clearcoat').clearcoatFactor || 0, clearcoatRoughness: e('clearcoat').clearcoatRoughnessFactor || 0, specular: e('specular').specularFactor ?? 1, specularColour: e('specular').specularColorFactor || [1, 1, 1], sheen: e('sheen').sheenColorFactor || [0, 0, 0], sheenRoughness: e('sheen').sheenRoughnessFactor || 0, unlit: !!x.KHR_materials_unlit, subsurface: skin(own), index: +own.index || 0, atlas: own.atlas === true, objectNormals: own.normalSpace === 'object',
      tex: { colour: texOf(p.baseColorTexture), rough: texOf(p.metallicRoughnessTexture), normal: texOf(m.normalTexture), emission: texOf(m.emissiveTexture), occlusion: texOf(m.occlusionTexture) } });
    if (own.celInk === false) o.celInk = false;
    if (vol) { o.attenuation = vol.attenuationColor || [1, 1, 1]; o.attenuationDistance = vol.attenuationDistance || 0; } o.thin = o.transmission > 0 && (opt.solidGlass != null ? !opt.solidGlass : !(vol && vol.thicknessFactor > 0) && !blender);
    if (sg) { o.colour = sg.diffuseFactor || [1, 1, 1, 1]; o.metallic = 0; o.roughness = 1 - (sg.glossinessFactor ?? 1); o.specularColour = sg.specularFactor || [1, 1, 1]; o.tex.colour = texOf(sg.diffuseTexture); out.warnings.push(`${o.name}: old shiny-material format, shown approximately`); }
    const v = volumeOf(own.volume); if (v) return { ...volumeMaterial(v, o.name), index: o.index };
    for (const k in o.tex) if (k !== 'occlusion' && o.tex[k] && o.tex[k].uv) { out.warnings.push(`${o.name}: the second texture layout is only used for occlusion`); break; } return o;
  });
  // meshes
  let skipped = 0;
  out.meshes = G('meshes').map((m, i) => ({ name: m.name || `Mesh ${i + 1}`, weights: m.weights || null, far: farRead(m.extras && m.extras.fuse), prims: m.primitives.map(p => {
    const mode = p.mode ?? 4, A = p.attributes, get = k => A[k] != null ? acc(A[k]) : null; if (mode < 4 || A.POSITION == null) { skipped++; return null; } if (p.extensions && p.extensions.KHR_draco_mesh_compression && G('accessors')[A.POSITION].bufferView == null) throw new FuseError('unsupported', DRACO);
    const pos = get('POSITION'), n = pos.length / 3; let idx = p.indices != null ? Uint32Array.from(acc(p.indices, false)) : Uint32Array.from({ length: n }, (_, k) => k);
    if (mode > 4) { const o = []; for (let k = 2; k < idx.length; k++) if (mode === 5) k & 1 ? o.push(idx[k - 1], idx[k - 2], idx[k]) : o.push(idx[k - 2], idx[k - 1], idx[k]); else o.push(idx[0], idx[k - 1], idx[k]); idx = Uint32Array.from(o); } else if (idx.length % 3) idx = idx.slice(0, idx.length - idx.length % 3);
    for (let k = 0; k < idx.length; k++) if (idx[k] >= n) throw bad('This file is damaged: a triangle points at a corner that is not there.');
    let col = null; const c = get('COLOR_0'); if (c) { const w = c.length / n; col = new Float32Array(n * 4); for (let k = 0; k < n; k++) for (let j = 0; j < 4; j++) col[k * 4 + j] = j < w ? c[k * w + j] : 1; }
    return { pos, nrm: get('NORMAL'), tan: get('TANGENT'), uv: get('TEXCOORD_0'), uv1: get('TEXCOORD_1'), col, joints: get('JOINTS_0'), weights: get('WEIGHTS_0'), idx, material: p.material ?? -1, targets: (p.targets || []).map(t => ({ pos: t.POSITION != null ? acc(t.POSITION) : null, nrm: t.NORMAL != null ? acc(t.NORMAL) : null })) };
  }).filter(Boolean) }));
  if (skipped) out.warnings.push(`${skipped} set${skipped > 1 ? 's' : ''} of loose points or lines left out`);
  // the tree
  const pl = (J.extensions && J.extensions.KHR_lights_punctual || {}).lights || [];
  out.nodes = G('nodes').map((n, i) => ({ name: n.name || `Node ${i + 1}`, children: n.children || [], parent: -1, t: n.translation || [0, 0, 0], r: n.rotation || [0, 0, 0, 1], s: n.scale || [1, 1, 1], m: n.matrix || null, mesh: n.mesh ?? -1, skin: n.skin ?? -1, w: n.weights || null, index: +(n.extras && n.extras.fuse && n.extras.fuse.index) || 0, part: partOf(n.extras && n.extras.fuse), light: n.extensions && n.extensions.KHR_lights_punctual ? pl[n.extensions.KHR_lights_punctual.light] || null : null, camera: n.camera != null ? G('cameras')[n.camera] || null : null }));
  // boxes of smoke: a node's extras.fuse.grid becomes a mesh of its own
  G('nodes').forEach((n, i) => { const q = n.extras && n.extras.fuse && n.extras.fuse.grid; if (!q) return; const read = (k, t) => { if (k == null) return null; if (!views[k]) throw cut(); const d = views[k].data, all = (q.size || []).reduce((a, v) => a * v, 1); return d.length === all ? d : d.length === all * 4 ? new Float32Array(d.slice().buffer) : bad(t); }, data = read(q.bufferView), glow = read(q.emissionBufferView); if (!data || data instanceof Error || glow instanceof Error) throw bad('A volume in this file has the wrong number of dots.'); addGrid(out, i, q, data, glow); });
  out.nodes.forEach((n, i) => n.children.forEach(c => { if (out.nodes[c]) out.nodes[c].parent = i; })); const sc = G('scenes')[J.scene ?? 0]; out.roots = sc ? sc.nodes || [] : out.nodes.map((n, i) => i).filter(i => out.nodes[i].parent < 0);
  out.lightScale = blender ? 1 / 683 : 1; // Blender writes lamps in lumens: 683 to the watt
  out.skins = G('skins').map(s => ({ joints: s.joints, inverse: s.inverseBindMatrices != null ? acc(s.inverseBindMatrices) : null }));
  out.animations = G('animations').map((a, i) => { let end = 0; const aims = [], tracks = []; for (const c of a.channels) { const w = aimOf(c.target, out, J, pl); if (!w) continue; const s = a.samplers[c.sampler], time = acc(s.input); end = Math.max(end, time[time.length - 1] || 0); (w.what ? aims : tracks).push({ ...w, time, value: acc(s.output), how: s.interpolation || 'LINEAR' }); } return { name: a.name || `Animation ${i + 1}`, seconds: end, tracks, ...(aims.length ? { aims } : {}) }; }).filter(a => a.tracks.length || a.aims);
  return out;
}

// the published meshopt format: vertices in blocks of deltas, triangles as edge and corner codes, then an optional unpacking step
function meshopt(src, x) {
  const n = x.count, st = x.byteStride, out = new Uint8Array(n * st), leb = () => { let r = 0, s = 0, b; do { b = src[p++]; r |= (b & 127) << s; s += 7; } while (b & 128); return r >>> 0; }, zig = v => v >>> 1 ^ -(v & 1); let p = 1;
  if (x.mode === 'ATTRIBUTES') {
    if (src[0] !== 0xa0) throw new FuseError('unsupported', 'This file is squashed in a newer way than this viewer knows. Export it again without compression.');
    const per = Math.min(256, Math.floor(8192 / st) & ~15), last = src.slice(src.length - st), buf = new Uint8Array(256);
    for (let base = 0; base < n; base += per) {
      const cnt = Math.min(per, n - base), groups = Math.ceil(cnt / 16);
      for (let b = 0; b < st; b++) {
        const head = p; p += Math.ceil(groups / 4);
        for (let g = 0; g < groups; g++) { const mode = src[head + (g >> 2)] >> (g & 3) * 2 & 3, o = g * 16; if (mode === 0) buf.fill(0, o, o + 16); else if (mode === 3) { buf.set(src.subarray(p, p + 16), o); p += 16; } else { const bits = mode === 1 ? 2 : 4, top = (1 << bits) - 1; let q = p + 2 * bits; for (let i = 0; i < 16; i++) { const v = src[p + (i * bits >> 3)] >> 8 - bits - (i * bits & 7) & top; buf[o + i] = v === top ? src[q++] : v; } p = q; } }
        let prev = last[b]; for (let i = 0; i < cnt; i++) { prev = prev + zig(buf[i]) & 255; out[(base + i) * st + b] = prev; } last[b] = prev;
      }
    }
  } else {
    const I = st === 2 ? new Uint16Array(out.buffer) : new Uint32Array(out.buffer);
    if (x.mode === 'TRIANGLES') {
      if ((src[0] & 0xf0) !== 0xe0) throw bad('This file is damaged.'); const tri = n / 3, table = src.subarray(src.length - 16), E = Array.from({ length: 16 }, () => [0, 0]), F = new Array(16).fill(0), lim = src[0] & 15 ? 13 : 15; let next = 0, lastI = 0, ef = 0, vf = 0; p = 1 + tri;
      const dec = () => lastI = lastI + zig(leb()) >>> 0, pe = (a, b) => { E[ef] = [a, b]; ef = ef + 1 & 15; }, pv = v => { F[vf] = v; vf = vf + 1 & 15; }, old = k => F[vf - k & 15];
      for (let t = 0; t < tri; t++) {
        const code = src[1 + t]; let a, b, c;
        if (code < 0xf0) { [a, b] = E[ef - 1 - (code >> 4) & 15]; const f = code & 15; if (f === 0) pv(c = next++); else if (f < lim) c = old(1 + f); else pv(c = f === 15 ? dec() : lastI = lastI + (f === 13 ? -1 : 1) >>> 0); pe(c, b); pe(a, c); }
        else { const far = code === 0xff, z = code < 0xfe ? table[code & 15] : src[p++], fb = z >> 4, fc = z & 15, tail = code >= 0xfe; if (tail && z === 0) next = 0; if (!far) a = next++; b = fb === 0 ? next++ : old(fb); c = fc === 0 ? next++ : old(fc); if (far) a = dec(); if (tail && fb === 15) b = dec(); if (tail && fc === 15) c = dec(); pv(a); if (fb === 0 || tail && fb === 15) pv(b); if (fc === 0 || tail && fc === 15) pv(c); pe(b, a); pe(c, b); pe(a, c); }
        I[t * 3] = a; I[t * 3 + 1] = b; I[t * 3 + 2] = c;
      }
    } else { if ((src[0] & 0xf0) !== 0xd0) throw bad('This file is damaged.'); const L = [0, 0]; for (let i = 0; i < n; i++) { const r = leb(), k = r & 1; L[k] = L[k] + zig(r >>> 1) >>> 0; I[i] = L[k]; } }
  }
  if (x.filter === 'OCTAHEDRAL') { const T = st === 4 ? Int8Array : Int16Array, a = new T(out.buffer), m = st === 4 ? 127 : 32767; for (let i = 0; i < a.length; i += 4) { const one = a[i + 2]; let u = a[i] / one, v = a[i + 1] / one; const z = 1 - Math.abs(u) - Math.abs(v), t = Math.max(-z, 0); u -= u >= 0 ? t : -t; v -= v >= 0 ? t : -t; const l = m / Math.hypot(u, v, z); a[i] = Math.round(u * l); a[i + 1] = Math.round(v * l); a[i + 2] = Math.round(z * l); } }
  else if (x.filter === 'QUATERNION') { const a = new Int16Array(out.buffer); for (let i = 0; i < a.length; i += 4) { const k = a[i + 3], s = Math.SQRT1_2 / (k | 3), q = [a[i] * s, a[i + 1] * s, a[i + 2] * s], w = Math.sqrt(Math.max(0, 1 - q[0] * q[0] - q[1] * q[1] - q[2] * q[2])), c = k & 3; for (let j = 0; j < 3; j++) a[i + (c + 1 + j & 3)] = Math.round(q[j] * 32767); a[i + c] = Math.round(w * 32767); } }
  else if (x.filter === 'EXPONENTIAL') { const a = new Int32Array(out.buffer), f = new Float32Array(out.buffer); for (let i = 0; i < a.length; i++) { const v = a[i]; f[i] = (v << 8 >> 8) * Math.pow(2, v >> 24); } }
  return out;
}

// a volume of dots on a node. If the node has a mesh with a volume of its own, that mesh was only its box, so it is replaced.
function addGrid(out, i, q, data, glow) { const n = out.nodes[i], has = n.mesh >= 0 && out.meshes[n.mesh], old = has && has.prims.map(p => out.materials[p.material]).find(m => m && m.volume), v = q.scatter || q.absorb || q.emission ? volumeOf(q) : old ? old.volume : volumeOf(q), grid = gridOf(q, data, glow), prim = gridBox(grid.matrix); prim.material = out.materials.push({ ...volumeMaterial(v, `${n.name} volume`), grid, index: old ? old.index : 0 }) - 1; const mesh = out.meshes.push({ name: `${n.name} volume`, weights: null, prims: [prim] }) - 1; if (has && !old) { n.children = [...n.children, out.nodes.length]; out.nodes.push({ name: `${n.name} volume`, children: [], parent: i, t: [0, 0, 0], r: [0, 0, 0, 1], s: [1, 1, 1], m: null, mesh, skin: -1, w: null, index: n.index, light: null, camera: null }); } else { n.mesh = mesh; n.skin = -1; } }
const simple = (name, format, parts, materials) => { const o = blank(name, format); o.materials = materials; o.meshes = parts.map((p, i) => ({ name: p.name || `Mesh ${i + 1}`, weights: null, prims: [{ pos: p.pos, nrm: p.nrm || null, tan: null, uv: p.uv || null, uv1: p.uv1 || null, col: p.col || null, joints: null, weights: null, idx: p.idx, material: p.material ?? -1, targets: [] }] })); o.nodes = parts.map((p, i) => ({ name: o.meshes[i].name, children: [], parent: -1, t: [0, 0, 0], r: [0, 0, 0, 1], s: [1, 1, 1], part: partOf(p), m: p.matrix ? [...p.matrix] : null, mesh: i, skin: -1, w: null, light: null, camera: null })); o.roots = parts.map((_, i) => i); return o; };

async function loadObj(data, opt) {
  const src = text(bytes(data)), P = [], N = [], T = [], C = [], files = opt.files || {}, mats = [], byName = {}, parts = new Map(), warnings = [], libs = []; let cur = null, mat = -1, name = 'Object';
  const open = () => { const k = name + '|' + mat; cur = parts.get(k); if (!cur) parts.set(k, cur = { name, material: mat, v: [], map: new Map(), idx: [] }); };
  const at = (x, n) => x ? +x < 0 ? n + +x : +x - 1 : -1, corner = s => { let i = cur.map.get(s); if (i === undefined) { i = cur.v.length; cur.map.set(s, i); const [a, b, c] = s.split('/'); cur.v.push([at(a, P.length), at(b, T.length), at(c, N.length)]); } return i; };
  let from = 0; const line = () => { let to = src.indexOf('\n', from); if (to < 0) to = src.length; const l = src.slice(from, to).trim(); from = to + 1; return l; };
  while (from < src.length) {
    let l = line(); while (l.endsWith('\\') && from < src.length) l = l.slice(0, -1) + ' ' + line(); if (!l || l[0] === '#') continue; const w = l.split(/\s+/), k = w[0], rest = () => w.slice(1).join(' ');
    if (k === 'v') { P.push([+w[1], +w[2], +w[3]]); if (w.length >= 7) C[P.length - 1] = [+w[4], +w[5], +w[6]].map(lin); }
    else if (k === 'vn') N.push([+w[1], +w[2], +w[3]]); else if (k === 'vt') T.push([+w[1], 1 - +(w[2] || 0)]);
    else if (k === 'f') { if (!cur) open(); const c = w.slice(1).map(corner); for (let i = 2; i < c.length; i++) cur.idx.push(c[0], c[i - 1], c[i]); }
    else if (k === 'o' || k === 'g') { name = rest() || 'Object'; cur = null; }
    else if (k === 'usemtl') { const n = rest(); if (byName[n] == null) { byName[n] = mats.length; mats.push({ ...MATERIAL(), name: n, colour: [.7, .7, .7, 1] }); } mat = byName[n]; cur = null; }
    else if (k === 'mtllib') libs.push(rest());
  }
  const pictures = [], picIx = {}, pic = async s => { // map lines may start with settings such as "-bm 0.5"
    const f = s.trim().split(/\s+/); let i = 0; while (i < f.length - 1 && f[i][0] === '-') { i++; while (i < f.length - 1 && (!isNaN(+f[i]) || /^(on|off)$/.test(f[i]))) i++; } const n = f.slice(i).join(' '); if (picIx[n] != null) return PLAIN(picIx[n]);
    const b = findFile(files, n); if (!b) { warnings.push(`Picture ${n} was not opened with the model`); return null; } try { pictures.push({ name: n, bitmap: await openPicture(b instanceof Blob ? b : new Blob([b])) }); } catch { warnings.push(`Picture ${n} could not be opened`); return null; } return PLAIN(picIx[n] = pictures.length - 1);
  };
  for (const lib of libs) {
    const f = findFile(files, lib); if (!f) { warnings.push(`${lib} was not opened with the model, so its colours are missing`); continue; } let m = null, pr = false;
    for (const l0 of text(bytes(f instanceof Blob ? await f.arrayBuffer() : f)).split(/\r?\n/)) {
      const l = l0.trim(), i = l.search(/\s/); if (i < 0) continue; const k = l.slice(0, i), v = l.slice(i).trim(), q = v.split(/\s+/).map(Number);
      if (k === 'newmtl') { m = byName[v] != null ? mats[byName[v]] : null; pr = false; } else if (!m) continue;
      else if (k === 'Kd') m.colour = [q[0], q[1], q[2], m.colour[3]]; else if (k === 'Ke') m.emission = q.slice(0, 3); else if (k === 'Ns') { if (!pr) m.roughness = clamp(Math.pow(2 / (q[0] + 2), .25), .03, 1); } else if (k === 'Pr') { m.roughness = q[0]; pr = true; } else if (k === 'Pm') m.metallic = q[0]; else if (k === 'Ni') m.ior = clamp(q[0], 1, 3);
      else if (k === 'd' || k === 'Tr') { const a = k === 'd' ? q[0] : 1 - q[0]; m.colour[3] = a; if (a < 1) m.alphaMode = 'BLEND'; }
      else if (k === 'map_Kd') { m.tex.colour = await pic(v); if (m.tex.colour) m.colour = [1, 1, 1, m.colour[3]]; } else if (k === 'norm') m.tex.normal = await pic(v); else if (k === 'map_Ke') { m.tex.emission = await pic(v); if (m.tex.emission && !lum(m.emission)) m.emission = [1, 1, 1]; }
    }
  }
  const list = [...parts.values()].filter(p => p.idx.length); if (!list.length) throw bad('This OBJ file has no faces in it.');
  const o = simple(opt.name || 'model', 'obj', list.map(p => {
    const n = p.v.length, pos = new Float32Array(n * 3), nrm = p.v.every(c => N[c[2]]) ? new Float32Array(n * 3) : null, uv = p.v.some(c => T[c[1]]) ? new Float32Array(n * 2) : null, col = C.length ? new Float32Array(n * 4).fill(1) : null;
    p.v.forEach((c, i) => { if (!P[c[0]]) throw bad('This file is damaged: a face points at a corner that is not there.'); pos.set(P[c[0]], i * 3); if (nrm) nrm.set(N[c[2]], i * 3); if (uv && T[c[1]]) uv.set(T[c[1]], i * 2); if (col && C[c[0]]) col.set(C[c[0]], i * 4); });
    return { name: p.name, pos, nrm, uv, col, idx: Uint32Array.from(p.idx), material: p.material };
  }), mats);
  o.pictures = pictures; o.warnings = warnings; return o;
}

function loadStl(data, opt) {
  const d = bytes(data), dv = new DataView(d.buffer, d.byteOffset, d.byteLength), n = d.length >= 84 ? dv.getUint32(80, true) : -1; let P;
  if (n > 0 && d.length >= 84 + n * 50) { P = new Float32Array(n * 9); for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) P[i * 9 + k] = dv.getFloat32(96 + i * 50 + k * 4, true); }
  else { const a = [], re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g, s = text(d); let m; while (m = re.exec(s)) a.push(+m[1], +m[2], +m[3]); P = Float32Array.from(a.slice(0, a.length - a.length % 9)); }
  if (!P.length || !P.every(Number.isFinite)) throw bad('This STL file has no triangles in it, or is damaged.');
  for (let i = 0; i < P.length; i += 3) { const y = P[i + 1]; P[i + 1] = P[i + 2]; P[i + 2] = -y; } // STL files are nearly always Z up
  const w = weld(P); return simple(opt.name || 'model', 'stl', [{ name: 'Mesh', pos: w.pos, idx: w.idx, material: 0 }], [{ ...MATERIAL(), name: 'Plain', colour: [.62, .64, .67, 1], roughness: .45 }]);
}
// join corners that sit in exactly the same place
function weld(P, idx) {
  const n = idx ? idx.length : P.length / 3, size = 1 << Math.ceil(Math.log2(n * 2 + 2)), tab = new Int32Array(size).fill(-1), bits = new Uint32Array(P.buffer, P.byteOffset, P.length), out = new Uint32Array(n), first = [];
  for (let i = 0; i < n; i++) {
    const v = (idx ? idx[i] : i) * 3, a = P[v] === 0 ? 0 : bits[v], b = P[v + 1] === 0 ? 0 : bits[v + 1], c = P[v + 2] === 0 ? 0 : bits[v + 2]; let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) >>> 0; h = (h ^ h >>> 15) & size - 1;
    while (true) { const j = tab[h]; if (j < 0) { tab[h] = out[i] = first.length; first.push(v); break; } const q = first[j]; if (P[q] === P[v] && P[q + 1] === P[v + 1] && P[q + 2] === P[v + 2]) { out[i] = j; break; } h = h + 1 & size - 1; }
  }
  const pos = new Float32Array(first.length * 3); first.forEach((v, i) => { pos[i * 3] = P[v]; pos[i * 3 + 1] = P[v + 1]; pos[i * 3 + 2] = P[v + 2]; }); return { pos, idx: out };
}
// one material, and the corners of one mesh, as a scene description gives them
const farRead = q => { try { return q && 'far' in q ? farFrom(q.far) : null; } catch { return null; } }; // from a file, where a mistake is no reason not to open it
const materialFrom = (m, name) => { const o = { ...MATERIAL(), name, ...m, tex: { ...m.tex } }; for (const k in o.tex) if (o.tex[k]) o.tex[k] = layOf(o.tex[k]); o.colour = [...o.colour]; if (o.colour.length < 4) o.colour.push(1); const v = volumeOf(m.volume); return v ? { ...volumeMaterial(v, o.name), index: o.index } : o; };
function cornersFrom(m) { const n = m.positions.length / 3, c = m.colours; let col = null; if (c) { const w = c.length / n; col = new Float32Array(n * 4).fill(1); for (let i = 0; i < n; i++) for (let j = 0; j < w; j++) col[i * 4 + j] = c[i * w + j]; } return { pos: Float32Array.from(m.positions), nrm: m.normals && Float32Array.from(m.normals), uv: m.uvs && Float32Array.from(m.uvs), uv1: m.uvs1 && Float32Array.from(m.uvs1), col, idx: m.indices ? Uint32Array.from(m.indices) : Uint32Array.from({ length: n }, (_, k) => k) }; }
function loadScene(s, opt) {
  s = { ...s, meshes: s.meshes || [] };
  const mats = (s.materials || []).map((m, i) => materialFrom(m, `Material ${i + 1}`));
  const o = simple(opt.name || s.name || 'scene', 'scene', s.meshes.map(m => ({ name: m.name, ...cornersFrom(m), material: m.material ?? 0, matrix: m.matrix, holdout: m.holdout, shadowCatcher: m.shadowCatcher })), mats); s.meshes.forEach((m, i) => { if ('far' in m) o.meshes[i].far = farFrom(m.far); }); o.empty = !s.meshes.length && !(s.volumes && s.volumes.length);
  for (const q of s.volumes || []) { const i = o.nodes.push({ name: q.name || 'Smoke', children: [], parent: -1, t: [0, 0, 0], r: [0, 0, 0, 1], s: [1, 1, 1], m: null, mesh: -1, skin: -1, w: null, light: null, camera: null }) - 1; o.roots.push(i); addGrid(o, i, q, q.data, q.emissionData); }
  o.view = s.view || null; o.detail = s.detail || 0; o.pictures = s.pictures || []; o.animations = s.animations || []; if (s.nodes) { o.nodes = s.nodes.map((n, i) => ({ name: `Node ${i + 1}`, children: [], parent: -1, t: [0, 0, 0], r: [0, 0, 0, 1], s: [1, 1, 1], m: null, mesh: -1, skin: -1, w: null, light: null, camera: null, ...n })); for (const n of o.nodes) if (n.copies) n.copies = copiesFrom(n.copies); o.nodes.forEach((n, i) => n.children.forEach(c => o.nodes[c].parent = i)); o.roots = o.nodes.map((n, i) => i).filter(i => o.nodes[i].parent < 0); } return o;
}

async function readModel(source, opt = {}) {
  opt = { ...opt, files: { ...(opt.files || {}) } }; let data = source, name = opt.name;
  const list = source && typeof FileList !== 'undefined' && source instanceof FileList ? [...source] : Array.isArray(source) ? source : null;
  if (list) { for (const f of list) opt.files[f.webkitRelativePath || f.name] = f; data = list.find(f => /\.(glb|gltf)$/i.test(f.name)) || list.find(f => /\.(obj|stl)$/i.test(f.name)); if (!data) data = list.find(f => /\.(rbxl|rbxlx|rbxm|rbxmx|vox|bbmodel)$/i.test(f.name)); if (!data) throw bad(FILE_KINDS); }
  if (typeof data === 'string') { const u = new URL(data, location.href); opt.base = u.href; name = name || decodeURIComponent(u.pathname.split('/').pop()); const r = await fetch(u); if (!r.ok) throw bad(`The model could not be fetched (${r.status}).`); data = await r.arrayBuffer(); }
  if (typeof Blob !== 'undefined' && data instanceof Blob) { name = name || data.name; data = await data.arrayBuffer(); }
  if (data && (data.meshes || data.volumes)) return loadScene(data, opt);
  if (!data || !(data instanceof ArrayBuffer || ArrayBuffer.isView(data))) throw bad('There is no model to open.'); const d = bytes(data); opt.name = (name || 'model').replace(/\.(glb|gltf|obj|stl|rbxlx?|rbxmx?|vox|bbmodel)$/i, ''); if (!d.length) throw bad('This file is empty.');
  let f = (opt.format || (/\.(glb|gltf|obj|stl|rbxlx?|rbxmx?|vox|bbmodel)$/i.exec(name || '') || [])[1] || '').toLowerCase(); if (d[0] === 0x67 && d[1] === 0x6c && d[2] === 0x54) f = 'glb'; if (d[0] === 0x3c && text(d.subarray(0, 7)) === '<roblox') f = 'rbxl'; if (/^rbx/.test(f)) return loadRoblox(d, opt); if (d[0] === 0x56 && d[1] === 0x4f && d[2] === 0x58 && d[3] === 0x20) f = 'vox'; if (f === 'vox') return loadVox(d, opt); if (!f && d[0] === 0x7b && /"format_version"/.test(text(d.subarray(0, 400))) && /"meta"/.test(text(d.subarray(0, 400)))) f = 'bbmodel'; if (f === 'bbmodel') return loadBlockbench(d, opt);
  if (!f) { const h = text(d.subarray(0, 400)).trim(); f = h[0] === '{' ? 'gltf' : d.length > 84 && d.length === 84 + new DataView(d.buffer, d.byteOffset).getUint32(80, true) * 50 ? 'stl' : /^solid\s/.test(h) ? 'stl' : /(^|\n)(v|o|g|mtllib|#)\s/.test(h) ? 'obj' : ''; }
  if (f === 'glb' || f === 'gltf') return loadGltf(d, opt); if (f === 'obj') return loadObj(d, opt); if (f === 'stl') return loadStl(d, opt); throw bad('This kind of file cannot be opened. ' + FILE_KINDS);
}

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

// ---- MagicaVoxel .vox: coloured blocks on a grid. Every model in the file is set in its place, only the faces that
// show are kept, and flat runs of one colour are joined into single rectangles. One block is a tenth of a metre.
const voxBad = m => new FuseError('bad-file', m), VOX_CUT = 'This file stops early. Try saving it again.', VOX_UNIT = .1, VOX_MAX_CELLS = 48e6, VOX_MAX_BLOCKS = 6e6;
function loadVox(d, opt) {
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength); if (d.length < 20 || text(d.subarray(0, 4)) !== 'VOX ') throw voxBad('This does not look like a MagicaVoxel file.');
  let o = 8, size = null, pal = null; const models = [], nodes = new Map(), matl = new Map();
  const int = () => { if (o + 4 > d.length) throw voxBad(VOX_CUT); const v = dv.getInt32(o, true); o += 4; return v; };
  const str = () => { const n = int(); if (n < 0 || o + n > d.length) throw voxBad(VOX_CUT); const s = text(d.subarray(o, o + n)); o += n; return s; };
  const dict = () => { const n = int(), r = {}; if (n < 0 || n > 4096) throw voxBad(VOX_CUT); for (let i = 0; i < n; i++) { const k = str(); r[k] = str(); } return r; };
  while (o + 12 <= d.length) {
    const id = text(d.subarray(o, o + 4)), n = dv.getInt32(o + 4, true), start = o + 12, end = start + n; if (id === 'MAIN') { o = start + Math.max(0, n); continue; }
    if (n < 0 || end > d.length) throw voxBad(VOX_CUT); o = start;
    if (id === 'SIZE') size = [int(), int(), int()];
    else if (id === 'XYZI') { const k = int(); if (!size || k < 0 || o + k * 4 > end) throw voxBad(VOX_CUT); models.push({ size, n: k, at: o }); size = null; }
    else if (id === 'RGBA') { if (n < 1024) throw voxBad(VOX_CUT); pal = d.subarray(start, start + 1024); }
    else if (id === 'nTRN') { const node = int(), hid = dict()._hidden === '1'; const child = int(); int(); int(); const frames = int(); let f = {}; for (let i = 0; i < frames; i++) { const q = dict(); if (!i) f = q; } nodes.set(node, { kind: 't', hid, child, t: (f._t || '0 0 0').trim().split(/\s+/).map(Number), r: f._r == null ? 4 : +f._r }); }
    else if (id === 'nGRP') { const node = int(); dict(); const k = int(), kids = []; if (k < 0 || k > 1e6) throw voxBad(VOX_CUT); for (let i = 0; i < k; i++) kids.push(int()); nodes.set(node, { kind: 'g', kids }); }
    else if (id === 'nSHP') { const node = int(); dict(); const k = int(), ids = []; if (k < 0 || k > 1e6) throw voxBad(VOX_CUT); for (let i = 0; i < k; i++) { ids.push(int()); dict(); } nodes.set(node, { kind: 's', ids }); }
    else if (id === 'MATL') { const i = int(); matl.set(i, dict()); }
    o = end;
  }
  if (!models.length) throw voxBad('We could not find any blocks in this file.');
  // where each model sits: a turn (whole quarter turns only) and a move, from the file's tree, or all at the middle in an old file
  const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1], turn = b => { const a = b & 3, c = (b >> 2) & 3, e = 3 - a - c, m = [0, 0, 0, 0, 0, 0, 0, 0, 0]; if (a === c || e < 0 || e > 2) return I3; m[a] = b & 16 ? -1 : 1; m[3 + c] = b & 32 ? -1 : 1; m[6 + e] = b & 64 ? -1 : 1; return m; };
  const mul3 = (A, B) => { const r = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r.push(A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]); return r; }, app = (A, v) => [A[0] * v[0] + A[1] * v[1] + A[2] * v[2], A[3] * v[0] + A[4] * v[1] + A[5] * v[2], A[6] * v[0] + A[7] * v[1] + A[8] * v[2]];
  const placed = []; if (nodes.has(0)) { const seen = new Set(), walk = (id, R, T, depth) => { const q = nodes.get(id); if (!q || depth > 64 || seen.has(id)) return; seen.add(id);
      if (q.kind === 't') { if (q.hid) { seen.delete(id); return; } const t = app(R, q.t.length === 3 && q.t.every(Number.isFinite) ? q.t : [0, 0, 0]); walk(q.child, mul3(R, turn(q.r)), [T[0] + t[0], T[1] + t[1], T[2] + t[2]], depth + 1); }
      else if (q.kind === 'g') for (const k of q.kids) walk(k, R, T, depth + 1); else for (const m of q.ids) if (models[m]) placed.push({ m: models[m], R, T }); seen.delete(id); }; walk(0, I3, [0, 0, 0], 0); }
  if (!placed.length) for (const m of models) placed.push({ m, R: I3, T: [0, 0, 0] });
  // every block into one grid
  let total = 0; const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], cell = (p, x, y, z) => { const s = p.m.size, v = app(p.R, [x + .5 - (s[0] >> 1), y + .5 - (s[1] >> 1), z + .5 - (s[2] >> 1)]); return [Math.floor(v[0] + p.T[0]), Math.floor(v[1] + p.T[1]), Math.floor(v[2] + p.T[2])]; };
  for (const p of placed) { total += p.m.n; if (!p.m.n) continue; const s = p.m.size; for (const x of [0, s[0] - 1]) for (const y of [0, s[1] - 1]) for (const z of [0, s[2] - 1]) { const c = cell(p, x, y, z); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], c[k]); hi[k] = Math.max(hi[k], c[k]); } } }
  if (!total) throw voxBad('We could not find any blocks in this file.'); if (total > VOX_MAX_BLOCKS) throw voxBad('This model has too many blocks to open here.');
  const W = hi[0] - lo[0] + 1, H = hi[1] - lo[1] + 1, D = hi[2] - lo[2] + 1; if (!(W > 0 && H > 0 && D > 0) || W * H * D > VOX_MAX_CELLS) throw voxBad('This model is too big to open here.');
  const G = new Uint8Array(W * H * D), dim = [W, H, D]; let blocks = 0, outside = 0;
  for (const p of placed) for (let i = 0; i < p.m.n; i++) { const a = p.m.at + i * 4, ci = d[a + 3], s = p.m.size; if (!ci || d[a] >= s[0] || d[a + 1] >= s[1] || d[a + 2] >= s[2]) { outside++; continue; } const c = cell(p, d[a], d[a + 1], d[a + 2]), k = c[0] - lo[0] + W * (c[1] - lo[1] + H * (c[2] - lo[2])); if (!G[k]) blocks++; G[k] = ci; }
  if (!blocks) throw voxBad('We could not find any blocks in this file.');
  // colours and what they are made of
  const colourOf = i => pal ? [pal[(i - 1) * 4], pal[(i - 1) * 4 + 1], pal[(i - 1) * 4 + 2]] : (h => [0, 8, 4].map(n => { const k = (n + h * 12) % 12; return Math.round(255 * (.55 - .35 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }))((i * 47 % 255) / 255);
  const glass = new Uint8Array(256), mats = new Map(), groups = new Map();
  const material = i => { let k = mats.get(i); if (k != null) return k; const c = colourOf(i).map(v => lin(v / 255)), q = matl.get(i) || {}, num = (key, def) => Number.isFinite(+q[key]) && q[key] !== undefined && q[key] !== '' ? +q[key] : def, m = { ...MATERIAL(), name: 'Colour ' + i, colour: [...c, 1], roughness: clamp(num('_rough', .8), .02, 1) };
    if (q._type === '_metal') m.metallic = clamp(num('_metal', num('_weight', 1)), 0, 1); else if (q._type === '_emit') m.emission = c.map(v => Math.min(60, v * Math.max(.5, num('_emit', num('_weight', 1)) * Math.pow(10, clamp(num('_flux', 0), 0, 4)) * 2)));
    else if (q._type === '_glass' || q._type === '_blend' || q._type === '_media') { const see = clamp(num('_trans', num('_alpha', num('_weight', .5))), 0, .95); if (see > 0) { m.colour[3] = 1 - see; m.alphaMode = 'BLEND'; m.roughness = clamp(num('_rough', .1), .02, 1); } }
    k = mats.size; mats.set(i, k); groups.set(i, { m, pos: [], nrm: [], idx: [] }); return k; };
  for (const [i, q] of matl) if (i > 0 && i < 256 && (q._type === '_glass' || q._type === '_blend' || q._type === '_media') && +(q._trans ?? q._alpha ?? q._weight ?? .5) > 0) glass[i] = 1;
  // the faces that show, slice by slice, with flat runs of one colour joined
  const at = (x, y, z) => x < 0 || y < 0 || z < 0 || x >= W || y >= H || z >= D ? 0 : G[x + W * (y + H * z)], out3 = v => [(v[0] + lo[0]) * VOX_UNIT, (v[2] + lo[2]) * VOX_UNIT, -(v[1] + lo[1]) * VOX_UNIT]; let quads = 0;
  for (let a = 0; a < 3; a++) { const u = (a + 1) % 3, v = (a + 2) % 3, U = dim[u], V = dim[v], mask = new Uint8Array(U * V), p = [0, 0, 0];
    for (const dir of [-1, 1]) for (let s = 0; s < dim[a]; s++) { let any = false; p[a] = s;
      for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { p[u] = i; p[v] = j; const c = at(p[0], p[1], p[2]); let show = 0; if (c) { p[a] = s + dir; const nb = at(p[0], p[1], p[2]); p[a] = s; if (!nb || (glass[nb] && nb !== c)) show = c; } mask[i + U * j] = show; if (show) any = true; }
      if (!any) continue;
      for (let j = 0; j < V; j++) for (let i = 0; i < U;) { const c = mask[i + U * j]; if (!c) { i++; continue; } let w = 1; while (i + w < U && mask[i + w + U * j] === c) w++; let h = 1; grow: for (; j + h < V; h++) for (let k = 0; k < w; k++) if (mask[i + k + U * (j + h)] !== c) break grow;
        for (let y = 0; y < h; y++) mask.fill(0, i + U * (j + y), i + w + U * (j + y)); material(c); const g = groups.get(c), base = g.pos.length / 3, q = [0, 0, 0], n = [0, 0, 0]; n[a] = dir; const N = out3([n[0] - lo[0], n[1] - lo[1], n[2] - lo[2]]).map(x => Math.round(x / VOX_UNIT));
        for (const [du, dw] of dir > 0 ? [[0, 0], [w, 0], [w, h], [0, h]] : [[0, 0], [0, h], [w, h], [w, 0]]) { q[a] = s + (dir > 0 ? 1 : 0); q[u] = i + du; q[v] = j + dw; g.pos.push(...out3(q)); g.nrm.push(...N); }
        g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3); quads++; i += w; } } }
  const list = [...groups.values()], res = simple(opt.name || 'model', 'vox', list.map(g => ({ name: g.m.name, pos: new Float32Array(g.pos), nrm: new Float32Array(g.nrm), idx: new Uint32Array(g.idx), material: 0 })), list.map(g => g.m)); res.meshes.forEach((m, i) => { m.prims[0].material = i; });
  res.vox = { blocks, models: placed.length, size: [W, D, H], colours: list.length, faces: quads };
  if (!pal) res.warnings.push('This file has no colours of its own, so a standard set was used.'); if (outside) res.warnings.push(`${outside} blocks were outside their model and were left out.`);
  return res;
}

// ---- Blockbench .bbmodel: boxes and loose meshes with small pixel pictures on them. The file is plain JSON with its
// pictures inside. Sixteen units are one metre. Only shapes, pictures and where things sit are read; animations are not.
const bbBad = m => new FuseError('bad-file', m), BB_UNIT = 1 / 16, BB_MAX = 200000;
const BB_COLOURS = [[.55, .6, .9], [.9, .7, .35], [.5, .8, .55], [.9, .5, .5], [.6, .8, .9], [.8, .55, .85], [.85, .85, .5], [.7, .7, .74]];
const BB_FACES = { // the four corners of each side, seen from outside: top left, top right, bottom right, bottom left (0 is "from", 1 is "to")
  north: [[1, 1, 0], [0, 1, 0], [0, 0, 0], [1, 0, 0]], south: [[0, 1, 1], [1, 1, 1], [1, 0, 1], [0, 0, 1]], east: [[1, 1, 1], [1, 1, 0], [1, 0, 0], [1, 0, 1]],
  west: [[0, 1, 0], [0, 1, 1], [0, 0, 1], [0, 0, 0]], up: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]], down: [[0, 0, 1], [1, 0, 1], [1, 0, 0], [0, 0, 0]] };
async function loadBlockbench(d, opt) {
  let j; try { j = JSON.parse(text(d)); } catch { throw bbBad('This Blockbench file could not be read. Try saving it again.'); }
  if (!j || typeof j !== 'object' || !Array.isArray(j.elements)) throw bbBad('This does not look like a Blockbench model file.'); if (j.elements.length > BB_MAX) throw bbBad('This model has too many pieces to open here.');
  const num = (v, def = 0) => Number.isFinite(+v) ? +v : def, vec = (v, def = [0, 0, 0]) => Array.isArray(v) && v.length >= 3 ? [num(v[0]), num(v[1]), num(v[2])] : [...def], warnings = [], files = opt.files || {};
  // turns: Blockbench turns about Z, then Y, then X, round a pivot
  const rot = r => { const [x, y, z] = r.map(a => a * Math.PI / 180), cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z); return [cy * cz, -cy * sz, sy, cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy, sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy]; };
  const turn = (R, o, p) => { const x = p[0] - o[0], y = p[1] - o[1], z = p[2] - o[2]; return [R[0] * x + R[1] * y + R[2] * z + o[0], R[3] * x + R[4] * y + R[5] * z + o[1], R[6] * x + R[7] * y + R[8] * z + o[2]]; };
  const facts = new Map(); if (Array.isArray(j.groups)) for (const g of j.groups) if (g && g.uuid) facts.set(g.uuid, g); // from version 5 the outliner holds only ids, and the groups are kept beside it
  const chain = new Map(); let groups = 0; const walk = (list, above, depth) => { if (!Array.isArray(list) || depth > 64) return; for (let c of list) { if (typeof c === 'string') chain.set(c, above); else if (c && typeof c === 'object') { groups++; if (facts.has(c.uuid)) c = { ...facts.get(c.uuid), children: c.children }; if (c.visibility === false) { hide(c.children, 0); continue; } const r = vec(c.rotation); walk(c.children, r.some(Boolean) ? [...above, { R: rot(r), o: vec(c.origin) }] : above, depth + 1); } } };
  const hidden = new Set(), hide = (list, depth) => { if (Array.isArray(list) && depth < 64) for (const c of list) typeof c === 'string' ? hidden.add(c) : c && hide(c.children, depth + 1); }; walk(j.outliner, [], 0);
  // pictures: only ones inside the file, or ones chosen along with it. Nothing is fetched.
  const res = j.resolution || {}, pictures = [], mats = [], sets = [], texMat = new Map(), list = Array.isArray(j.textures) ? j.textures.slice(0, 256) : [];
  for (let i = 0; i < list.length; i++) { const t = list[i] || {}; let blob = null; const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(typeof t.source === 'string' ? t.source : '');
    if (m) { try { blob = new Blob([b64(m[2])], { type: 'image/' + m[1] }); } catch { } } else if (t.name) { const f = findFile(files, String(t.name)); if (f) blob = f instanceof Blob ? f : new Blob([f]); }
    if (!blob) { warnings.push(`Picture ${t.name || i + 1} is not inside the file, so its faces are shown plain.`); continue; }
    try { pictures.push({ bitmap: await openPicture(blob) }); } catch { warnings.push(`Picture ${t.name || i + 1} could not be opened.`); continue; }
    const mat = { ...MATERIAL(), name: String(t.name || 'Picture ' + (i + 1)).replace(/\.png$/i, ''), roughness: .9, alphaMode: 'MASK', alphaCutoff: .5, doubleSided: true }; mat.tex.colour = { ...PLAIN(pictures.length - 1), nearest: true };
    texMat.set(i, mats.length); if (t.uuid) texMat.set(String(t.uuid), mats.length); mats.push(mat); sets.push({ pos: [], nrm: [], uv: [], idx: [], w: num(t.uv_width) || num(res.width) || 16, h: num(t.uv_height) || num(res.height) || 16 }); }
  const plain = new Map(), plainSet = c => { c = ((c | 0) % 8 + 8) % 8; if (!plain.has(c)) { plain.set(c, mats.length); mats.push({ ...MATERIAL(), name: 'Colour ' + (c + 1), colour: [...BB_COLOURS[c].map(lin), 1], roughness: .9, doubleSided: true }); sets.push({ pos: [], nrm: [], uv: [], idx: [], w: 16, h: 16 }); } return sets[plain.get(c)]; };
  const face = (set, pts, uvs) => { const a = pts[0], b = pts[1], c = pts[pts.length - 1], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n); if (!(l > 1e-12)) return false; n = n.map(x => x / l);
    const base = set.pos.length / 3; pts.forEach((p, i) => { set.pos.push(p[0] * BB_UNIT, p[1] * BB_UNIT, p[2] * BB_UNIT); set.nrm.push(...n); set.uv.push(uvs[i][0] / set.w, uvs[i][1] / set.h); }); for (let i = 1; i < pts.length - 1; i++) set.idx.push(base, base + i, base + i + 1); return true; };
  const tally = { cubes: 0, meshes: 0, faces: 0, textures: pictures.length, groups, skipped: 0 };
  for (const e of j.elements) { if (!e || typeof e !== 'object') continue; const kind = e.type || 'cube'; if (kind !== 'cube' && kind !== 'mesh') { tally.skipped++; continue; } if (e.visibility === false || hidden.has(e.uuid)) continue;
    const o = vec(e.origin), r = vec(e.rotation), own = r.some(Boolean) ? [{ R: rot(r), o }] : [], steps = [...own, ...[...(chain.get(e.uuid) || [])].reverse()], place = p => { for (const s of steps) p = turn(s.R, s.o, p); return p; };
    const first = texMat.size ? texMat.values().next().value : -1, setFor = f => { const t = f && f.texture; return (typeof t === 'number' || typeof t === 'string') && texMat.has(t) ? sets[texMat.get(t)] : t === null && pictures.length ? null : (t === undefined || t === false) && first >= 0 ? sets[first] : plainSet(e.color); }; let any = false; // null is a face with nothing on it; a face with no choice made takes the first picture
    if (kind === 'cube') { const g = num(e.inflate), a = vec(e.from).map(x => x - g), b = vec(e.to).map(x => x + g), box = [a, b];
      for (const side in BB_FACES) { const f = e.faces && e.faces[side]; if (!f) continue; const set = setFor(f); if (!set) continue; const q = Array.isArray(f.uv) && f.uv.length >= 4 ? f.uv.map(x => num(x)) : [0, 0, set.w, set.h]; let uvs = [[q[0], q[1]], [q[2], q[1]], [q[2], q[3]], [q[0], q[3]]]; const k = ((Math.round(num(f.rotation) / 90) % 4) + 4) % 4; if (k) uvs = uvs.map((_, i) => uvs[(i + 4 - k) % 4]);
        const c = BB_FACES[side].map(s => place([box[s[0]][0], box[s[1]][1], box[s[2]][2]])); if (face(set, [c[0], c[3], c[2], c[1]], [uvs[0], uvs[3], uvs[2], uvs[1]])) { tally.faces++; any = true; } }
      if (any) tally.cubes++; }
    else { const V = e.vertices && typeof e.vertices === 'object' ? e.vertices : {}, at = id => { const p = vec(V[id]); return place([p[0] + o[0], p[1] + o[1], p[2] + o[2]]); };
      for (const id in e.faces || {}) { const f = e.faces[id]; if (!f || !Array.isArray(f.vertices) || f.vertices.length < 3 || f.vertices.length > 4 || f.vertices.some(v => !V[v])) continue; const set = setFor(f); if (!set) continue; let ids = f.vertices.slice();
        if (ids.length === 4) { const P = ids.map(at), u = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], w = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], side = (A, B, C) => { const x = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], y = [C[0] - A[0], C[1] - A[1], C[2] - A[2]]; return (x[1] * y[2] - x[2] * y[1]) * n[0] + (x[2] * y[0] - x[0] * y[2]) * n[1] + (x[0] * y[1] - x[1] * y[0]) * n[2]; };
          if (side(P[1], P[2], P[3]) < 0) ids = [ids[0], ids[1], ids[3], ids[2]]; else if (side(P[0], P[2], P[3]) < 0) ids = [ids[0], ids[2], ids[1], ids[3]]; } // put the four corners in order round the edge
        if (face(set, ids.map(at), ids.map(v => { const q = f.uv && f.uv[v]; return Array.isArray(q) ? [num(q[0]), num(q[1])] : [0, 0]; }))) { tally.faces++; any = true; } }
      if (any) tally.meshes++; } }
  const keep = sets.map((s, i) => ({ s, i })).filter(q => q.s.idx.length); if (!keep.length) throw bbBad('We could not find any shapes in this file.');
  const out = simple(opt.name || 'model', 'blockbench', keep.map(q => ({ name: mats[q.i].name, pos: new Float32Array(q.s.pos), nrm: new Float32Array(q.s.nrm), uv: new Float32Array(q.s.uv), idx: new Uint32Array(q.s.idx), material: q.i })), mats); out.pictures = pictures; out.warnings.push(...warnings);
  if (Array.isArray(j.animations) && j.animations.length) out.warnings.push(j.animations.length === 1 ? '1 animation was left out. The model is shown standing still.' : `${j.animations.length} animations were left out. The model is shown standing still.`);
  if (tally.skipped) out.warnings.push(tally.skipped === 1 ? '1 helper piece (such as a marker) was left out.' : `${tally.skipped} helper pieces (such as markers) were left out.`); out.blockbench = tally; return out;
}

// ---- from a model to flat lists the graphics card can use. One corner is 48 bytes: the same bytes are a vertex buffer and a texture.
// words: 0-2 place, 3 normal, 4-5 uv, 6 tangent, 7 colour, 8-9 second uv, 10 material, 11 object
const STRIDE = 12;
function dressCorners(it, p, f, u, start, end, list) {
  for (let q = start; q < end; q++) {
    const k = list ? list[q] : q, o = (it.v + k) * STRIDE;
    if (p.uv) { f[o + 4] = p.uv[k * 2]; f[o + 5] = p.uv[k * 2 + 1]; }
    if (p.uv1) { f[o + 8] = p.uv1[k * 2]; f[o + 9] = p.uv1[k * 2 + 1]; }
    let c = 0xffffffff; if (p.col) { c = 0; for (let j = 0; j < 4; j++) c |= Math.round(clamp(p.col[k * 4 + j], 0, 1) * 255) << j * 8; }
    u[o + 7] = c; u[o + 10] = it.material; u[o + 11] = it.object;
  }
}
// Keep the common rigid transform hot across full poses and contiguous edits.
function placeRigid(p, it, f, u, start, end, m, c, lo, hi) {
  for (let q = start; q < end; q++) {
    const k = q; const x = p.pos[k * 3], y = p.pos[k * 3 + 1], z = p.pos[k * 3 + 2], a = p.nrm[k * 3], b = p.nrm[k * 3 + 1], d = p.nrm[k * 3 + 2]; const o = (it.v + k) * STRIDE;
    const X = m[0] * x + m[4] * y + m[8] * z + m[12], Y = m[1] * x + m[5] * y + m[9] * z + m[13], Z = m[2] * x + m[6] * y + m[10] * z + m[14]; f[o] = X; f[o + 1] = Y; f[o + 2] = Z; if (X < lo[0]) lo[0] = X; if (X > hi[0]) hi[0] = X; if (Y < lo[1]) lo[1] = Y; if (Y > hi[1]) hi[1] = Y; if (Z < lo[2]) lo[2] = Z; if (Z > hi[2]) hi[2] = Z; if (X !== X || Y !== Y || Z !== Z) lo[0] = NaN;
    u[o + 3] = pack(c[0] * a + c[3] * b + c[6] * d, c[1] * a + c[4] * b + c[7] * d, c[2] * a + c[5] * b + c[8] * d);
  }
}
// Keep the scan separate from posing, so the first local edit need not compile the whole pose loop again.
function measureBlock(f, it, n, blocks, i) {
  const start = (it.v + i * 1024) * STRIDE, end = (it.v + Math.min(n, (i + 1) * 1024)) * STRIDE;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let j = start; j < end; j += STRIDE) {
    const x = f[j], y = f[j+1], z = f[j+2];
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  const base = i * 6;
  blocks[base] = x0; blocks[base+1] = y0; blocks[base+2] = z0;
  blocks[base+3] = x1; blocks[base+4] = y1; blocks[base+5] = z1;
}
function normalsFor(pos, idx) { // smooth, weighted by area, joined where corners share a place
  const w = weld(pos, null).idx, acc = new Float32Array(pos.length); for (let i = 0; i < idx.length; i += 3) { const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const k of [a, b, c]) { const j = w[k / 3] * 3; acc[j] += nx; acc[j + 1] += ny; acc[j + 2] += nz; } }
  const out = new Float32Array(pos.length); for (let i = 0; i < pos.length; i += 3) { const j = w[i / 3] * 3, l = Math.hypot(acc[j], acc[j + 1], acc[j + 2]) || 1; out[i] = acc[j] / l; out[i + 1] = acc[j + 1] / l; out[i + 2] = acc[j + 2] / l; } return out;
}
// sharp edges stay sharp: where a file has no normals, corners are split if their faces turn by more than 35 degrees
function facet(p) {
  const { pos, idx } = p, w = weld(pos, null).idx, nf = idx.length / 3, fn = new Float32Array(idx.length), head = new Int32Array(pos.length / 3).fill(-1), next = new Int32Array(idx.length);
  for (let f = 0; f < nf; f++) { const a = idx[f * 3] * 3, b = idx[f * 3 + 1] * 3, c = idx[f * 3 + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]; fn[f * 3] = uy * vz - uz * vy; fn[f * 3 + 1] = uz * vx - ux * vz; fn[f * 3 + 2] = ux * vy - uy * vx; for (let k = 0; k < 3; k++) { const j = w[idx[f * 3 + k]]; next[f * 3 + k] = head[j]; head[j] = f * 3 + k; } }
  const N = idx.length, o = { ...p, pos: new Float32Array(N * 3), nrm: new Float32Array(N * 3), uv: p.uv && new Float32Array(N * 2), uv1: p.uv1 && new Float32Array(N * 2), col: p.col && new Float32Array(N * 4), idx: new Uint32Array(N), tan: null }, COS = Math.cos(35 * Math.PI / 180);
  for (let i = 0; i < N; i++) { const v = idx[i], f = (i / 3 | 0) * 3, ax = fn[f], ay = fn[f + 1], az = fn[f + 2], al = Math.hypot(ax, ay, az) || 1; let x = 0, y = 0, z = 0, guard = 0; for (let c = head[w[v]]; c >= 0 && guard++ < 64; c = next[c]) { const g = (c / 3 | 0) * 3, bx = fn[g], by = fn[g + 1], bz = fn[g + 2], bl = Math.hypot(bx, by, bz) || 1; if ((ax * bx + ay * by + az * bz) / (al * bl) > COS) { x += bx; y += by; z += bz; } } const l = Math.hypot(x, y, z) || 1; o.idx[i] = i; for (let k = 0; k < 3; k++) o.pos[i * 3 + k] = pos[v * 3 + k]; o.nrm[i * 3] = x / l; o.nrm[i * 3 + 1] = y / l; o.nrm[i * 3 + 2] = z / l; if (o.uv) { o.uv[i * 2] = p.uv[v * 2]; o.uv[i * 2 + 1] = p.uv[v * 2 + 1]; } if (o.uv1) { o.uv1[i * 2] = p.uv1[v * 2]; o.uv1[i * 2 + 1] = p.uv1[v * 2 + 1]; } if (o.col) for (let k = 0; k < 4; k++) o.col[i * 4 + k] = p.col[v * 4 + k]; }
  return o;
}
function tangentsFor(p) {
  const { pos, uv, idx, nrm } = p, n = pos.length / 3, T = new Float32Array(n * 3), B = new Float32Array(n * 3), out = new Float32Array(n * 4);
  for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]], u1 = uv[b * 2] - uv[a * 2], v1 = uv[b * 2 + 1] - uv[a * 2 + 1], u2 = uv[c * 2] - uv[a * 2], v2 = uv[c * 2 + 1] - uv[a * 2 + 1], d = u1 * v2 - u2 * v1; if (!d) continue; const s = 1 / d; for (let k = 0; k < 3; k++) { const e1 = pos[b * 3 + k] - pos[a * 3 + k], e2 = pos[c * 3 + k] - pos[a * 3 + k], t = (e1 * v2 - e2 * v1) * s, q = (e2 * u1 - e1 * u2) * s; for (const j of [a, b, c]) { T[j * 3 + k] += t; B[j * 3 + k] += q; } } }
  for (let i = 0; i < n; i++) { const N = [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]], t = [T[i * 3], T[i * 3 + 1], T[i * 3 + 2]], q = V.norm(V.sub(t, V.mul(N, V.dot(N, t)))), b = V.cross(N, q), s = V.dot(b, [B[i * 3], B[i * 3 + 1], B[i * 3 + 2]]) > 0 ? -1 : 1; out.set([...q, s], i * 4); } return out; // glTF: v runs down the picture
}

const clearOf = q => q.alphaMode === 'BLEND' || q.transmission > 0;
class Flat {
  constructor(model, together = false, rigidWorld = null) {
    this.rigidWorld = Array.isArray(rigidWorld) ? new Set(rigidWorld) : null;
    this.model = model; this.together = together; this.materials = model.materials.slice(); this.plain = -1; this.items = this.gather(); this.number(); if (!this.triangles && !this.batches.length && !model.empty) throw bad('There are no surfaces in this file to show.'); this.room();
    for (const it of this.items) { this.join(it); this.dress(it); }
    this.know(); this.pose(null); this.pictures = model.pictures; model.materials = this.materials.slice();
  }
  // everything in the tree that has a surface, solid things first
  gather() {
    const { model, materials: mats } = this, items = []; this.bent = new Set; // meshes that have just been given tangents
    const visit = i => { const n = model.nodes[i]; if (!n || n.seen) return; n.seen = true; if (n.mesh >= 0 && model.meshes[n.mesh]) for (let p of model.meshes[n.mesh].prims) {
      if (!p.nrm) { const f = p.joints || p.targets.length ? { ...p, nrm: normalsFor(p.pos, p.idx) } : { ...facet(p), from: p.idx, given: p.pos.length / 3 }; Object.assign(p, f); } if (p.material < 0 || !mats[p.material]) { if (this.plain < 0) { this.plain = mats.length; mats.push({ ...MATERIAL(), name: 'Plain', colour: [.8, .8, .8, 1] }); } p.material = this.plain; }
      const q = mats[p.material]; if (p.uv && !p.tan && q.tex.normal && !q.objectNormals) { p.tan = tangentsFor(p); this.bent.add(p); } items.push({ node: i, prim: p, count: p.idx.length, material: p.material, object: items.length, name: n.name, clear: clearOf(q) }); } n.children.forEach(visit); };
    // each volume used gets a row in the volume table, and so a bit that says a ray is inside it
    model.nodes.forEach(n => n.seen = false); model.roots.forEach(visit); this.volumes = []; for (const q of mats) if (q.slot) q.slot = 0; for (const it of items) { const q = mats[it.material]; if (!q.volume) continue; if (!it.prim.faced) { it.prim.faced = true; outward(it.prim); } let k = this.volumes.findIndex(v => v.of === q); if (k < 0 && this.volumes.length < 31) k = this.volumes.push({ of: q, volume: q.volume, grid: q.grid, node: it.node }) - 1; q.slot = k + 1; } if (items.some(it => mats[it.material].volume && !mats[it.material].slot)) model.warnings.push('Only the first 31 volumes are drawn'); return items.sort((a, b) => a.clear - b.clear);
  }
  // where each object's corners and triangles go in the lists
  number() { this.group(); let nv = 0, ni = 0; for (const it of this.items) { it.v = nv; it.i = ni; nv += it.n = it.batch ? 0 : it.prim.pos.length / 3; ni += it.count = it.batch ? 0 : it.prim.idx.length; } if (nv > 2e7 || ni > 3e7) throw new FuseError('too-big', 'This model is too big to open here: the limit is ten million triangles.'); this.solidCount = this.items.filter(i => !i.clear).reduce((s, i) => s + i.count, 0); this.vertices = nv; this.triangles = ni / 3; }
  room() { this.buf = new ArrayBuffer(this.vertices * STRIDE * 4); this.f = new Float32Array(this.buf); this.u = new Uint32Array(this.buf); this.idx = new Uint32Array(this.triangles * 3); }
  // which objects are cut-outs or shadow catchers, and which ones the animations can move
  know() {
    const { model, items } = this; this.parts = []; for (const it of items) this.parts[it.object] = model.nodes[it.node].part || 0; for (let i = 0; i < this.parts.length; i++) this.parts[i] ||= 0;
    const mv = new Set; for (const a of model.animations) for (const t of a.tracks) mv.add(t.node); const moves = i => { for (let k = i; k >= 0; k = model.nodes[k].parent) if (mv.has(k)) return true; return false; };
    for (const it of items) { const s = model.nodes[it.node].skin; it.moves = moves(it.node) || s >= 0 && model.skins[s] && model.skins[s].joints.some(moves); }
  }
  // the corner numbers of one object; a hidden one keeps its room in the list, with every triangle shrunk to nothing, so no mode has to know about it
  join(it) { if (it.batch) { this.layCopies(it); return; } const { idx } = this, { i, v, count } = it, I = it.prim.idx; if (it.hidden) { idx.fill(v, i, i + count); return; } for (let k = 0; k < count; k++) idx[i + k] = I[k] + v; if (it.flipped) for (let k = i; k < i + count; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; } }
  // everything about an object's corners that does not move; only: a list, a contiguous {start, length}, or all
  dress(it, only) {
    if (it.batch) return; // its shape and its list of places have all that (75)
    const p = it.prim, { f, u } = this, start = only?.start ?? 0, end = only ? start + only.length : p.pos.length / 3;
    const list = only && only.start === undefined ? only : null;
    dressCorners(it, p, f, u, start, end, list);
  }
  // put every node where it belongs at one moment. Returns each node's own settings.
  stand(anim, time) {
    const N = this.model.nodes, L = N.map(n => ({ t: n.t, r: n.r, s: n.s, m: n.m, w: n.w })); if (anim) for (const tr of anim.tracks) { const l = L[tr.node]; if (!l) continue; const v = sample(tr, time); if (tr.path === 'translation') l.t = v; else if (tr.path === 'rotation') l.r = v; else if (tr.path === 'scale') l.s = v; else l.w = v; if (tr.path !== 'weights') l.m = null; }
    const W = this.world = new Array(N.length), get = i => W[i] || (W[i] = (l => N[i].parent >= 0 ? M.mul(get(N[i].parent), l) : l)(L[i].m || M.trs(L[i].t, L[i].r, L[i].s))); N.forEach((_, i) => get(i)); this.last = [anim, time]; return L;
  }
  // then work out world places. Returns what changed, in corners. only: a set of objects, or whatever the animations can move
  pose(anim, time = 0, only) {
    const L = this.stand(anim, time), W = this.world, all = !this.posed; let from = Infinity, to = 0; for (const it of this.items) if (only ? only.has(it) : all || it.moves) { if (it.batch) { this.layCopies(it); continue; } if (!all && it.byCard && this.canFold(it)) { this.fold(it); continue; } this.place(it, W, L[it.node].w); from = Math.min(from, it.v); to = Math.max(to, it.v + it.prim.pos.length / 3); } this.posed = true; this.measure(); return { from, to };
  }
  measure() {
    if (!this.items.length) { this.bounds = { min: [-1, -1, -1], max: [1, 1, 1], centre: [0, 0, 0], radius: Math.sqrt(3) }; return; } // an empty scene still needs a size, for the lamps and the camera
    const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; for (const it of this.items) if (!it.batch) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], it.lo[k]); hi[k] = Math.max(hi[k], it.hi[k]); } for (const b of this.batches) b.reach(lo, hi); if (!lo.concat(hi).every(Number.isFinite)) throw bad('This file is damaged: some of its corners are not numbers.'); this.bounds = { min: lo, max: hi, centre: V.mul(V.add(lo, hi), .5), radius: Math.max(1e-6, V.len(V.sub(hi, lo)) / 2) };
  }
  // Prepare bounds for a later edit without delaying the initial pose.
  // An interrupted scan is completed on demand by place().
  prepareBounds(it, limit = 16) {
    if (it.batch || it.late || it.n < 32768 || it.blocks) return true;
    const count = Math.ceil(it.n / 1024);
    const pending = it.pendingBounds ||= { data: new Float32Array(count * 6), next: 0 };
    const end = Math.min(count, pending.next + limit);
    for (; pending.next < end; pending.next++) measureBlock(this.f, it, it.n, pending.data, pending.next);
    if (pending.next < count) return false;
    it.blocks = pending.data;
    it.pendingBounds = null;
    return true;
  }
  place(it, W, weights, only) {
    if (it.batch) return this.layCopies(it);
    const p = it.prim, n = p.pos.length / 3, { f, u } = this, sk = this.model.nodes[it.node].skin >= 0 && p.joints && p.weights ? this.model.skins[this.model.nodes[it.node].skin] : null, mw = p.targets.length ? weights || this.model.meshes[this.model.nodes[it.node].mesh].weights || [] : [], lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; let m = W[it.node], J = null;
    const own = sk && this.byNode(this.model.nodes[it.node]) ? m : null, flip = (!sk || !!own) && M.det3(m) < 0; it.skin = this.model.nodes[it.node].skin; if (!only) it.late = false; if (sk) { J = this.jointsOf(it); m = new Array(16).fill(0); } this.turnOver(it, flip);
    // normals go by the cofactors, so uneven scaling stays right
    let c; const cof = () => { c = [m[5] * m[10] - m[6] * m[9], m[6] * m[8] - m[4] * m[10], m[4] * m[9] - m[5] * m[8], m[2] * m[9] - m[1] * m[10], m[0] * m[10] - m[2] * m[8], m[1] * m[8] - m[0] * m[9], m[1] * m[6] - m[2] * m[5], m[2] * m[4] - m[0] * m[6], m[0] * m[5] - m[1] * m[4]]; if (flip) c = c.map(x => -x); }; if (!sk) cof(); it.turn = sk ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : c;
    const start = only?.start ?? 0, end = only ? start + only.length : n;
    const list = only && only.start === undefined ? only : null;
    if (!sk && !mw.length && !list && !p.tan) placeRigid(p, it, f, u, start, end, m, c, lo, hi);
    else for (let q = start; q < end; q++) {
      const k = list ? list[q] : q; let x = p.pos[k * 3], y = p.pos[k * 3 + 1], z = p.pos[k * 3 + 2], a = p.nrm[k * 3], b = p.nrm[k * 3 + 1], d = p.nrm[k * 3 + 2]; const o = (it.v + k) * STRIDE;
      for (let j = 0; j < mw.length; j++) { const w = mw[j], t = p.targets[j]; if (!w || !t) continue; if (t.pos) { x += w * t.pos[k * 3]; y += w * t.pos[k * 3 + 1]; z += w * t.pos[k * 3 + 2]; } if (t.nrm) { a += w * t.nrm[k * 3]; b += w * t.nrm[k * 3 + 1]; d += w * t.nrm[k * 3 + 2]; } }
      if (sk) { m.fill(0); let s = 0; for (let j = 0; j < 4; j++) { const w = p.weights[k * 4 + j], q = J[p.joints[k * 4 + j]]; if (!w || !q) continue; s += w; for (let r = 0; r < 16; r++) m[r] += w * q[r]; } if (!s) for (let r = 0; r < 16; r++) m[r] = own ? own[r] : r % 5 ? 0 : 1; else if (Math.abs(s - 1) > .001) for (let r = 0; r < 16; r++) m[r] /= s; cof(); }
      const X = m[0] * x + m[4] * y + m[8] * z + m[12], Y = m[1] * x + m[5] * y + m[9] * z + m[13], Z = m[2] * x + m[6] * y + m[10] * z + m[14]; f[o] = X; f[o + 1] = Y; f[o + 2] = Z; if (X < lo[0]) lo[0] = X; if (X > hi[0]) hi[0] = X; if (Y < lo[1]) lo[1] = Y; if (Y > hi[1]) hi[1] = Y; if (Z < lo[2]) lo[2] = Z; if (Z > hi[2]) hi[2] = Z; if (X !== X || Y !== Y || Z !== Z) lo[0] = NaN;
      u[o + 3] = pack(c[0] * a + c[3] * b + c[6] * d, c[1] * a + c[4] * b + c[7] * d, c[2] * a + c[5] * b + c[8] * d);
      if (p.tan) { const e = p.tan[k * 4], g = p.tan[k * 4 + 1], h = p.tan[k * 4 + 2]; u[o + 6] = pack(m[0] * e + m[4] * g + m[8] * h, m[1] * e + m[5] * g + m[9] * h, m[2] * e + m[6] * g + m[10] * h, flip ? -p.tan[k * 4 + 3] : p.tan[k * 4 + 3]); }
    }
    // Recalculate only the blocks touched by a partial edit. A full pose
    // changes every point and invalidates all of the cached bounds.
    if (!only) it.blocks = it.pendingBounds = null;
    else if (n >= 32768) {
      const size = 1024, count = Math.ceil(n / size), dirty = new Uint8Array(count);
      if (!it.blocks || it.blocks.length !== count * 6) {
        const pending = it.pendingBounds;
        it.pendingBounds = null;
        it.blocks = pending?.data ?? new Float32Array(count * 6);
        dirty.fill(1, pending?.next ?? 0);
      }
      if (list) { for (const i of list) dirty[i >> 10] = 1; }

      else dirty.fill(1, start >> 10, Math.ceil(end / size));
      const blocks = it.blocks;
      for (let i = 0; i < count; i++) {
        const base = i * 6;
        if (dirty[i]) measureBlock(f, it, n, blocks, i);
        for (let k = 0; k < 3; k++) {
          lo[k] = i ? Math.min(lo[k],blocks[base+k]) : blocks[base+k];
          hi[k] = i ? Math.max(hi[k],blocks[base+k+3]) : blocks[base+k+3];
        }
      }
    } else for (let k = 0; k < 3; k++) { let a = 1e30, b = -1e30; for (let o = it.v * STRIDE + k, end = o + n * STRIDE; o < end; o += STRIDE) { const v = f[o]; if (v < a) a = v; if (v > b) b = v; } lo[k] = a; hi[k] = b; } it.lo = lo; it.hi = hi;
  }
}
function sample(tr, t) {
  const T = tr.time, n = T.length, w = tr.value.length / n / (tr.how === 'CUBICSPLINE' ? 3 : 1), val = (i, part = 0) => { const o = tr.how === 'CUBICSPLINE' ? (i * 3 + part) * w : i * w; return Array.from(tr.value.subarray(o, o + w)); }, mid = tr.how === 'CUBICSPLINE' ? 1 : 0; if (t <= T[0] || n < 2) return val(0, mid); if (t >= T[n - 1]) return val(n - 1, mid);
  let a = 0, b = n - 1; while (b - a > 1) { const m = a + b >> 1; if (T[m] <= t) a = m; else b = m; } const d = T[b] - T[a], s = d ? (t - T[a]) / d : 0, p = val(a, mid), q = val(b, mid); if (tr.how === 'STEP') return p;
  if (tr.how === 'CUBICSPLINE') { const m0 = val(a, 2), m1 = val(b, 0), s2 = s * s, s3 = s2 * s, r = p.map((v, i) => (2 * s3 - 3 * s2 + 1) * v + (s3 - 2 * s2 + s) * d * m0[i] + (3 * s2 - 2 * s3) * q[i] + (s3 - s2) * d * m1[i]); if (tr.path === 'rotation') { const l = Math.hypot(...r) || 1; return r.map(v => v / l); } return r; }
  if (tr.path !== 'rotation') return p.map((v, i) => v + (q[i] - v) * s); let c = p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3], g = 1; if (c < 0) { c = -c; g = -1; } let k0 = 1 - s, k1 = s; if (c < .9995) { const th = Math.acos(c), sn = Math.sin(th); k0 = Math.sin((1 - s) * th) / sn; k1 = Math.sin(s * th) / sn; } const r = p.map((v, i) => v * k0 + q[i] * g * k1), l = Math.hypot(...r) || 1; return r.map(v => v / l);
}

// ---- the search tree the path tracer walks: boxes inside boxes, split where it saves most work (binned surface-area rule).
// Self-contained on purpose: its own source text is what runs in the worker. A node is 16 numbers holding both children's boxes.
// Child reference: 0 or more = another node; below 0 = a leaf that starts at triangle -(ref + 1), with its count alongside.
function buildTree(pos, stride, idx, STACK, Bounds = Float32Array) {
  const n = idx.length / 3, B = 16, LEAF = 4, box = new Bounds(n * 6), mid = new Float32Array(n * 3), order = new Uint32Array(n);
  for (let i = 0; i < n; i++) { order[i] = i; const a = idx[i * 3] * stride, b = idx[i * 3 + 1] * stride, c = idx[i * 3 + 2] * stride; for (let k = 0; k < 3; k++) { const x = pos[a + k], y = pos[b + k], z = pos[c + k], lo = x < y ? x < z ? x : z : y < z ? y : z, hi = x > y ? x > z ? x : z : y > z ? y : z; box[i * 6 + k] = lo; box[i * 6 + 3 + k] = hi; mid[i * 3 + k] = (lo + hi) / 2; } }
  const nodes = new Bounds(Math.max(1, n) * 16), cnt = new Uint32Array(B), bb = new Float64Array(B * 6), right = new Float64Array(B), area = (a, b, c) => a < 0 ? 0 : a * b + b * c + c * a;
  const bounds = (s, e) => { const r = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30]; for (let i = s; i < e; i++) { const o = order[i] * 6; for (let k = 0; k < 3; k++) { if (box[o + k] < r[k]) r[k] = box[o + k]; if (box[o + 3 + k] > r[3 + k]) r[3 + k] = box[o + 3 + k]; } } return r; };
  let used = 1, deep = 0; const todo = []; // node, side, start, end, depth
  function split(s, e, depth) { // returns the middle, or -1 for a leaf
    const m = e - s; if (m <= 2) return -1; const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; for (let i = s; i < e; i++) { const o = order[i] * 3; for (let k = 0; k < 3; k++) { const v = mid[o + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } }
    let best = Infinity, ax = -1, cut = 0; if (STACK - depth > Math.ceil(Math.log2(m)) + 1) for (let k = 0; k < 3; k++) {
      const w = hi[k] - lo[k]; if (!(w > 0) || m < 24 && w < Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2])) continue; cnt.fill(0); for (let b = 0; b < B; b++) { bb[b * 6] = bb[b * 6 + 1] = bb[b * 6 + 2] = 1e30; bb[b * 6 + 3] = bb[b * 6 + 4] = bb[b * 6 + 5] = -1e30; } const q = B / w * .99999;
      for (let i = s; i < e; i++) { const t = order[i], b = (mid[t * 3 + k] - lo[k]) * q | 0, o = b * 6, p = t * 6; cnt[b]++; for (let j = 0; j < 3; j++) { if (box[p + j] < bb[o + j]) bb[o + j] = box[p + j]; if (box[p + 3 + j] > bb[o + 3 + j]) bb[o + 3 + j] = box[p + 3 + j]; } }
      let a = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30], c = 0; const grow = b => { for (let j = 0; j < 3; j++) { a[j] = Math.min(a[j], bb[b * 6 + j]); a[3 + j] = Math.max(a[3 + j], bb[b * 6 + 3 + j]); } c += cnt[b]; }, cost = () => c * area(a[3] - a[0], a[4] - a[1], a[5] - a[2]);
      for (let b = B - 1; b > 0; b--) { grow(b); right[b] = c ? cost() : Infinity; } a = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30]; c = 0; for (let b = 0; b < B - 1; b++) { grow(b); if (!c || c === m) continue; const v = cost() + right[b + 1]; if (v < best) { best = v; ax = k; cut = lo[k] + (b + 1) / q; } }
    }
    if (ax >= 0 && m <= LEAF) { const b = bounds(s, e), whole = area(b[3] - b[0], b[4] - b[1], b[5] - b[2]); if (best + whole * 1.2 >= m * whole) return -1; }
    if (ax >= 0) { let i = s, j = e - 1; while (i <= j) if (mid[order[i] * 3 + ax] < cut) i++; else { const t = order[i]; order[i] = order[j]; order[j--] = t; } if (i > s && i < e) return i; }
    if (m <= LEAF) return -1; const w = [0, 1, 2].map(k => hi[k] - lo[k]), k = w.indexOf(Math.max(...w)), part = order.slice(s, e).sort((a, b) => mid[a * 3 + k] - mid[b * 3 + k]); order.set(part, s); return s + e >> 1;
  }
  const child = (node, side, s, e, depth) => { const b = bounds(s, e), o = node * 16 + side * 8; for (let k = 0; k < 3; k++) { nodes[o + k] = b[k]; nodes[o + 4 + k] = b[3 + k]; } if (depth > deep) deep = depth; const m = e > s ? split(s, e, depth) : -1; if (m < 0) { nodes[o + 3] = -(s + 1); nodes[o + 7] = e - s; } else { nodes[o + 3] = used; todo.push(used++, s, m, e, depth + 1); } };
  const m = split(0, n, 0); if (m < 0) { child(0, 0, 0, n, STACK); for (let k = 8; k < 16; k++) nodes[k] = k < 12 ? 1e30 : -1e30; nodes[11] = -1; nodes[15] = 0; } else { todo.push(0, 0, m, n, 1); while (todo.length) { const d = todo.pop(), e = todo.pop(), c = todo.pop(), s = todo.pop(), o = todo.pop(); child(o, 0, s, c, d); child(o, 1, c, e, d); } }
  return { nodes: nodes.slice(0, used * 16), order, count: used, depth: deep };
}
const STACK = 32;
let worker = null, jobs = new Map, jobId = 0;
function treeFor(flat) { // in a worker where the page allows it, otherwise here
  const n = flat.vertices, pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const o = i * STRIDE; pos[i * 3] = flat.f[o]; pos[i * 3 + 1] = flat.f[o + 1]; pos[i * 3 + 2] = flat.f[o + 2]; } const idx = flat.idx.slice(), here = () => buildTree(pos, 3, idx, STACK);
  if (typeof Worker === 'undefined' || flat.triangles < 3000) return Promise.resolve(here());
  try { if (!worker) { const u = URL.createObjectURL(new Blob([`${buildTree.toString()};onmessage=e=>{const d=e.data;try{const r=buildTree(d.pos,3,d.idx,d.stack);postMessage({id:d.id,r},[r.nodes.buffer,r.order.buffer])}catch(x){postMessage({id:d.id,bad:String(x)})}}`], { type: 'text/javascript' })); worker = new Worker(u); URL.revokeObjectURL(u); worker.onmessage = e => { const j = jobs.get(e.data.id); jobs.delete(e.data.id); if (j) e.data.r ? j.ok(e.data.r) : j.no(e.data.bad); }; worker.onerror = () => { worker = 0; for (const j of jobs.values()) j.no('worker'); jobs.clear(); }; } } catch { worker = 0; }
  if (!worker) return Promise.resolve(here()); return new Promise((ok, no) => { const id = ++jobId; jobs.set(id, { ok, no }); worker.postMessage({ id, pos, idx, stack: STACK }); }).catch(here);
}

// ---- simpler versions of a mesh, for copies that are far away. Our own code, from published methods: edges are closed up in the order that moves the surface least, measured
// with sums of squared distances to planes (Garland and Heckbert, 1997), and a cloud of small loose pieces such as leaves is thinned, with those that stay made bigger (Cook and others, 2007).
// Corners only ever move onto corners that are there already, so pictures, colours and normals stay as made. The edge of a sheet moves along the edge, and a seam in the picture along the seam.
// It stands by itself, as a worker is given its text. d: { pos, nrm, uv, uv1, col, idx }, goals: how many triangles to come down to, most first.
// Returns one for each goal: the same lists, and `error`: how far the furthest corner of the mesh as given is from the new surface.
function simplify(d, goals) {
  const { pos, nrm, idx } = d, N = pos.length / 3, sets = [d.uv && [d.uv, 2], d.uv1 && [d.uv1, 2], d.col && [d.col, 4]].filter(Boolean), { min, max, abs, sqrt, imul } = Math;
  // numbers that are the same get one name: words(i) fills W
  const W = new Int32Array(16), name = (count, w, words) => { let size = 16; while (size < count * 2) size *= 2; const slot = new Int32Array(size).fill(-1), kept = new Int32Array(count * w), out = new Int32Array(count), from = []; let n = 0; for (let i = 0; i < count; i++) { words(i); let h = 0; for (let k = 0; k < w; k++) h = imul(h ^ W[k], 0x5bd1e995) ^ h >>> 15; h = (h ^ h >>> 13) & size - 1; for (; ; h = h + 1 & size - 1) { const s = slot[h]; if (s < 0) { for (let k = 0; k < w; k++) kept[n * w + k] = W[k]; slot[h] = n; from.push(i); out[i] = n++; break; } let same = true; for (let k = 0; k < w; k++) if (kept[s * w + k] !== W[k]) { same = false; break; } if (same) { out[i] = s; break; } } } return { out, n, from }; };
  const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; for (let i = 0; i < N * 3; i++) { const k = i % 3; lo[k] = min(lo[k], pos[i]); hi[k] = max(hi[k], pos[i]); } const size = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1, fine = 2 ** 20 / size;
  const at = name(N, 3, i => { for (let k = 0; k < 3; k++) W[k] = Math.round((pos[i * 3 + k] - lo[k]) * fine); }), V = at.n, P = new Float64Array(V * 3); for (let v = 0; v < V; v++) for (let k = 0; k < 3; k++) P[v * 3 + k] = pos[at.from[v] * 3 + k];
  const look = sets.length ? name(N, sets.reduce((s, q) => s + q[1], 0), i => { let k = 0; for (const [a, w] of sets) for (let j = 0; j < w; j++) W[k++] = Math.round(a[i * w + j] * 4096); }).out : new Int32Array(N);
  // T: three places for each triangle, C: which corner of the mesh as given each wears, flat: its corners all face as it does
  let n = 0, T = new Int32Array(idx.length), C = new Int32Array(idx.length), flat = new Uint8Array(idx.length / 3); const X = [0, 0, 0], face = (a, b, c) => { a *= 3; b *= 3; c *= 3; const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; X[0] = uy * vz - uz * vy; X[1] = uz * vx - ux * vz; X[2] = ux * vy - uy * vx; return sqrt(X[0] * X[0] + X[1] * X[1] + X[2] * X[2]); };
  for (let i = 0; i < idx.length; i += 3) { const a = at.out[idx[i]], b = at.out[idx[i + 1]], c = at.out[idx[i + 2]]; if (a === b || b === c || c === a) continue; T[n * 3] = a; T[n * 3 + 1] = b; T[n * 3 + 2] = c; const l = face(a, b, c) || 1; let f = 1; for (let k = 0; k < 3; k++) { const j = C[n * 3 + k] = idx[i + k]; if ((nrm[j * 3] * X[0] + nrm[j * 3 + 1] * X[1] + nrm[j * 3 + 2] * X[2]) / l < .999 || [0, 1, 2].some(r => abs(nrm[j * 3 + r] - nrm[idx[i] * 3 + r]) > 1e-3)) f = 0; } flat[n++] = f; }
  // the planes round every place, as the ten numbers of a square form and the area they stand for
  const Q = new Float64Array(V * 11), plane = (v, x, y, z, w, area) => { const o = v * 11, e = -(x * P[v * 3] + y * P[v * 3 + 1] + z * P[v * 3 + 2]); Q[o] += w * x * x; Q[o + 1] += w * x * y; Q[o + 2] += w * x * z; Q[o + 3] += w * x * e; Q[o + 4] += w * y * y; Q[o + 5] += w * y * z; Q[o + 6] += w * y * e; Q[o + 7] += w * z * z; Q[o + 8] += w * z * e; Q[o + 9] += w * e * e; Q[o + 10] += area; };
  const off = (a, b, x, y, z) => { const o = a * 11, u = b * 11, q = i => Q[o + i] + Q[u + i]; return abs(q(0) * x * x + q(4) * y * y + q(7) * z * z + 2 * (q(1) * x * y + q(2) * x * z + q(5) * y * z + q(3) * x + q(6) * y + q(8) * z) + q(9)); };
  for (let t = 0; t < n; t++) { const l = face(T[t * 3], T[t * 3 + 1], T[t * 3 + 2]); if (l) for (let k = 0; k < 3; k++) plane(T[t * 3 + k], X[0] / l, X[1] / l, X[2] / l, l / 2, l / 2); }
  const head = new Int32Array(V + 1), rep = new Int32Array(V).map((_, i) => i), end = v => { while (rep[v] !== v) v = rep[v] = rep[rep[v]]; return v; }, edge = new Uint8Array(V), mark = new Int32Array(V), busy = new Uint8Array(V); let ring = new Int32Array(n * 3), stamp = 0, first = true, worst = 0;
  const around = () => { head.fill(0); for (let i = 0; i < n * 3; i++) head[T[i] + 1]++; for (let v = 0; v < V; v++) head[v + 1] += head[v]; const at = head.slice(0, V); for (let i = 0; i < n * 3; i++) ring[at[T[i]]++] = i; };
  const has = (t, v) => T[t * 3] === v || T[t * 3 + 1] === v || T[t * 3 + 2] === v, both = (a, b) => { let s = 0; for (let i = head[a]; i < head[a + 1]; i++) if (has(ring[i] / 3 | 0, b)) s++; return s; };
  // the corner a triangle would wear at b in place of the one it wears at a: one with the same picture place on a triangle that goes. -1: the picture has a seam in between
  const wear = (c, a, b) => { let best = -1, near = -9; for (let i = head[a]; i < head[a + 1]; i++) { const o = ring[i], t = o / 3 | 0; if (!has(t, b) || look[C[o]] !== look[c]) continue; for (let k = t * 3; k < t * 3 + 3; k++) if (T[k] === b) { const j = C[k], s = nrm[j * 3] * nrm[c * 3] + nrm[j * 3 + 1] * nrm[c * 3 + 1] + nrm[j * 3 + 2] * nrm[c * 3 + 2]; if (s > near) { near = s; best = j; } } } if (best < 0 || near > .9) return best; for (let i = head[b]; i < head[b + 1]; i++) { const j = C[ring[i]]; if (look[j] !== look[best]) continue; const s = nrm[j * 3] * nrm[c * 3] + nrm[j * 3 + 1] * nrm[c * 3 + 1] + nrm[j * 3 + 2] * nrm[c * 3 + 2]; if (s > near) { near = s; best = j; } } return best; }; const worn = [];
  const close = (a, b, s) => { // move everything at a onto b, or say no
    stamp++; let shared = 0; for (let i = head[a]; i < head[a + 1]; i++) { const t = ring[i] / 3 | 0; for (let k = t * 3; k < t * 3 + 3; k++) mark[T[k]] = stamp; } mark[a] = 0; mark[b] = 0; for (let i = head[b]; i < head[b + 1]; i++) { const t = ring[i] / 3 | 0; for (let k = t * 3; k < t * 3 + 3; k++) if (mark[T[k]] === stamp) { shared++; mark[T[k]] = 0; } } if (shared !== s) return 0; // it would pinch the surface together
    worn.length = 0; for (let i = head[a]; i < head[a + 1]; i++) { const o = ring[i], t = o / 3 | 0; if (has(t, b)) continue; const k = o - t * 3, p = T[t * 3 + (k + 1) % 3], q = T[t * 3 + (k + 2) % 3], l = face(a, p, q), x = X[0], y = X[1], z = X[2], m = face(b, p, q); if (!m || x * X[0] + y * X[1] + z * X[2] < .25 * l * m) return 0; const j = wear(C[o], a, b); if (j < 0) return 0; worn.push(o, j); } // or turn a triangle over
    let went = 0; for (let i = head[a]; i < head[a + 1]; i++) { const o = ring[i], t = o / 3 | 0; for (let k = t * 3; k < t * 3 + 3; k++) busy[T[k]] = 1; if (has(t, b)) went++; } if (went === head[a + 1] - head[a] && went === head[b + 1] - head[b]) return 0; /* the last of a loose piece stays */ for (let i = head[b]; i < head[b + 1]; i++) busy[T[ring[i]]] = 1; for (let i = head[a]; i < head[a + 1]; i++) { const t = ring[i] / 3 | 0; if (has(t, b)) T[t * 3] = -1; } for (let i = 0; i < worn.length; i += 2) { T[worn[i]] = b; C[worn[i]] = worn[i + 1]; } rep[a] = b; for (let k = 0; k < 11; k++) Q[b * 11 + k] += Q[a * 11 + k]; return went;
  };
  const pack = () => { let m = 0; for (let t = 0; t < n; t++) if (T[t * 3] >= 0) { for (let k = 0; k < 3; k++) { T[m * 3 + k] = T[t * 3 + k]; C[m * 3 + k] = C[t * 3 + k]; } flat[m++] = flat[t]; } n = m; };
  const F = new Float32Array(1), U = new Uint32Array(F.buffer); const pass = goal => { // one round: every edge is given its price, and the cheap ones that are not next to each other are closed
    around(); edge.fill(0); busy.fill(0); let m = 0; const A = new Int32Array(n * 3), B = new Int32Array(n * 3), S = new Uint8Array(n * 3), D = new Uint32Array(n * 3); for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { const a = T[t * 3 + k], b = T[t * 3 + (k + 1) % 3], s = min(9, both(a, b)); if (s !== 2) edge[a] = edge[b] = 1; if (a > b && s === 2) continue; if (first && s === 1) { const l = face(a, b, T[t * 3 + (k + 2) % 3]), x = P[b * 3] - P[a * 3], y = P[b * 3 + 1] - P[a * 3 + 1], z = P[b * 3 + 2] - P[a * 3 + 2], L = x * x + y * y + z * z, r = l * sqrt(L); if (r) { const p = (y * X[2] - z * X[1]) / r, q = (z * X[0] - x * X[2]) / r, u = (x * X[1] - y * X[0]) / r; for (const v of [a, b]) plane(v, p, q, u, L * 2, 0); } } A[m] = a; B[m] = b; S[m++] = s; } first = false;
    const price = (a, b) => { const x = P[b * 3], y = P[b * 3 + 1], z = P[b * 3 + 2], dx = x - P[a * 3], dy = y - P[a * 3 + 1], dz = z - P[a * 3 + 2]; return off(a, b, x, y, z) + .01 * (Q[a * 11 + 10] + 1e-9) * (dx * dx + dy * dy + dz * dz); }; let e = 0; for (let i = 0; i < m; i++) { let a = A[i], b = B[i]; const one = S[i] !== 2, p = edge[a] && !one ? Infinity : price(a, b), q = edge[b] && !one ? Infinity : price(b, a); if (p === Infinity && q === Infinity) continue; if (q < p) { A[e] = b; B[e] = a; } else { A[e] = a; B[e] = b; } S[e] = S[i]; F[0] = min(p, q); D[e++] = U[0] >>> 15; }
    const many = new Uint32Array(65537), order = new Uint32Array(e); for (let i = 0; i < e; i++) many[D[i] + 1]++; for (let i = 0; i < 65536; i++) many[i + 1] += many[i]; for (let i = 0; i < e; i++) order[many[D[i]]++] = i; const most = max(64, e * .4); let gone = 0, done = 0; for (let i = 0; i < e && n - gone > goal && !(i > most && done > e * .02); i++) { const j = order[i], a = A[j], b = B[j]; if (busy[a] || busy[b]) continue; const w = close(a, b, S[j]); if (w) { gone += w; done++; } } pack(); return done;
  };
  // Leaves cannot be closed up any further than one by one, so some go and the others grow to fill the room
  const thin = (goal, few) => {
    const up = new Int32Array(V).map((_, i) => i), top = v => { while (up[v] !== v) v = up[v] = up[up[v]]; return v; }; for (let t = 0; t < n; t++) for (let k = 1; k < 3; k++) up[top(T[t * 3])] = top(T[t * 3 + k]); const box = new Map; for (let i = 0; i < n * 3; i++) { const v = T[i], r = top(v); let b = box.get(r); if (!b) box.set(r, b = { lo: [1e30, 1e30, 1e30], hi: [-1e30, -1e30, -1e30], n: 0, seen: [] }); b.n++; b.seen.push(v); for (let k = 0; k < 3; k++) { b.lo[k] = min(b.lo[k], P[v * 3 + k]); b.hi[k] = max(b.hi[k], P[v * 3 + k]); } }
    const small = [...box].filter(([, b]) => (b.r = Math.hypot(b.hi[0] - b.lo[0], b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]) / 2) < size * .12 && b.n <= few * 3), loose = small.reduce((s, [, b]) => s + b.n / 3, 0); if (small.length < 24 || loose < n * .3) return false; const keep = max(.12, (goal - (n - loose)) / loose); if (keep > .9) return false; const grow = min(2.2, 1 / sqrt(keep)), out = new Uint8Array(V); let owed = 0;
    small.forEach(([, b], i) => { owed += keep; const stays = owed >= 1; if (stays) owed--; for (const v of new Set(b.seen)) if (stays) for (let k = 0; k < 3; k++) { const c = (b.lo[k] + b.hi[k]) / 2; P[v * 3 + k] = c + (P[v * 3 + k] - c) * grow; } else out[v] = 1; worst = max(worst, b.r * (stays ? grow : 1.5)); }); for (let t = 0; t < n; t++) if (out[T[t * 3]]) T[t * 3] = -1; pack(); gone.push(out); return true;
  }, gone = [];
  // how far the corners as given are from the surface now: each looks at the triangles round the place it went to
  const away = () => {
    around(); let far = 0; const near = (x, y, z, t) => { const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3, bx = P[b] - P[a], by = P[b + 1] - P[a + 1], bz = P[b + 2] - P[a + 2], cx = P[c] - P[a], cy = P[c + 1] - P[a + 1], cz = P[c + 2] - P[a + 2], px = x - P[a], py = y - P[a + 1], pz = z - P[a + 2], bb = bx * bx + by * by + bz * bz, bc = bx * cx + by * cy + bz * cz, cc = cx * cx + cy * cy + cz * cz, pb = px * bx + py * by + pz * bz, pc = px * cx + py * cy + pz * cz, D = bb * cc - bc * bc, u = (cc * pb - bc * pc) / D, v = (bb * pc - bc * pb) / D, gap = (u, v) => { const dx = px - u * bx - v * cx, dy = py - u * by - v * cy, dz = pz - u * bz - v * cz; return dx * dx + dy * dy + dz * dz; }, one = q => min(1, max(0, q)); if (D > 0 && u >= 0 && v >= 0 && u + v <= 1) return gap(u, v); const w = one((bb - bc + pc - pb) / (bb - 2 * bc + cc || 1)); return min(gap(one(pb / (bb || 1)), 0), gap(0, one(pc / (cc || 1))), gap(1 - w, w)); };
    for (let v = 0; v < V; v++) { const r = end(v); if (head[r] === head[r + 1] || gone.some(o => o[r])) continue; const s = at.from[v] * 3, x = pos[s], y = pos[s + 1], z = pos[s + 2]; let b = Infinity; for (let i = head[r]; i < head[r + 1] && b > far; i++) b = min(b, near(x, y, z, ring[i] / 3 | 0)); if (b > far && b < Infinity) far = b; } return sqrt(far);
  };
  const copy = () => { // the corners that are left, each once
    const f = new Float32Array(n * 3); for (let t = 0; t < n; t++) { const l = flat[t] ? face(T[t * 3], T[t * 3 + 1], T[t * 3 + 2]) || 1 : 0; for (let k = 0; k < 3; k++) f[t * 3 + k] = l && X[k] / l; } const N3 = (i, k) => { const t = i / 3 | 0; return flat[t] ? f[t * 3 + k] : nrm[C[i] * 3 + k]; }, u = name(n * 3, 5, i => { W[0] = T[i]; W[1] = look[C[i]]; for (let k = 0; k < 3; k++) W[2 + k] = Math.round(N3(i, k) * 512); }), take = (a, w) => { if (!a) return null; const o = new Float32Array(u.n * w); u.from.forEach((i, j) => { for (let k = 0; k < w; k++) o[j * w + k] = a[C[i] * w + k]; }); return o; };
    const p = new Float32Array(u.n * 3), q = new Float32Array(u.n * 3); u.from.forEach((i, j) => { for (let k = 0; k < 3; k++) { p[j * 3 + k] = P[T[i] * 3 + k]; q[j * 3 + k] = N3(i, k); } }); return { pos: p, nrm: q, uv: take(d.uv, 2), uv1: take(d.uv1, 2), col: take(d.col, 4), idx: Uint32Array.from(u.out), error: worst = max(worst, away()) };
  };
  return goals.map(goal => { if (n > goal) thin(goal, 4); let last = n; for (let i = 0; i < 60 && n > goal; i++) { if (!pass(goal)) break; if (i > 8 && n > last * .985) break; last = n; } if (n > goal * 1.3) thin(goal, 1e9); return copy(); });
}

// ---- the ground of the live view: a grid without an end, and a backdrop behind the model
// The grid is a sum, not a mesh. For each dot of the screen: where its ray meets the ground, how wide that dot is there (worked out, not guessed
// from its neighbours, so nothing breaks up at the horizon), and from that which lines are far enough apart to draw. Lines that come too close
// together fade out as the next size up takes over, so there is always something there however far away the camera is.
const GRID = `
uniform vec4 uGrid[8]; // 0: height, cell, cells to a bigger one, how strong; 1: half size (0: no end), the least gap in dots, strength from below, smallest level; 2, 3: thin and bigger lines; 4, 5, 6: the x, y and z lines; 7: width in dots, where the horizon fades, dither, shadow floor
uniform vec4 uDrop[4]; // 0: top, kind (1 up the screen, 2 a sky); 1: bottom or ground; 2: horizon; 3: horizon below
vec4 over(vec4 a,vec4 b){ float k=a.a+b.a*(1.-a.a); return vec4((a.rgb*a.a+b.rgb*b.a*(1.-a.a))/max(k,1e-5),k); }
float rule(vec2 s,vec2 w,float c){ vec2 d=abs(fract(s/c-.5)-.5)*c/w,q=clamp(uGrid[7].x*.5+.5-d,0.,1.); return max(q.x,q.y); }
// colour and strength of the grid at a dot. z: how far in front of the camera it is, or below 0 when it lies behind everything
vec4 gridAt(vec2 uv,vec4 lens,vec2 res,float flat_,mat4 cam,out float z){
 z=-1.; vec3 f=-cam[2].xyz,q=vec3(lens.zw+(uv*2.-1.)*lens.xy,-1.),b=abs(f); bool thin=flat_>.5||lens.y<.081; int k=1; bool side=false; if(thin){ if(b.x>.9997){ k=0; side=true; } else if(b.z>.9997){ k=2; side=true; } else side=b.y>.9997; }
 vec3 O=cam[3].xyz,D=mat3(cam)*q,X=cam[0].xyz*(2.*lens.x/res.x),Y=cam[1].xyz*(2.*lens.y/res.y),D0=D; if(flat_>.5){ O+=mat3(cam)*vec3(q.xy,0.); D=f; }
 float h=k==1?uGrid[0].x:0.,den=D[k]; if(abs(den)<1e-7)return vec4(0.); float t=(h-O[k])/den; if(flat_<.5&&t<=0.)return vec4(0.); vec3 P=O+D*t,U,V; // t is the depth too, as the ray is one long along the view
 if(flat_>.5){ U=X-D*(X[k]/den); V=Y-D*(Y[k]/den); } else { U=t*(X-D*(X[k]/den)); V=t*(Y-D*(Y[k]/den)); }
 ivec2 ax=k==1?ivec2(0,2):k==0?ivec2(2,1):ivec2(0,1); vec2 s=vec2(P[ax.x],P[ax.y]),w=max(abs(vec2(U[ax.x],U[ax.y]))+abs(vec2(V[ax.x],V[ax.y])),1e-9);
 float B=uGrid[0].z,e=log(max(w.x,w.y)*uGrid[1].y/uGrid[0].y)/log(B),l=max(ceil(e),uGrid[1].w),g=clamp(l-e,0.,1.); if(l>24.)return vec4(0.); float c=uGrid[0].y*pow(B,l);
 vec4 A=uGrid[2],H=uGrid[3],r=vec4(H.rgb,H.a*rule(s,w,c*B*B)); vec4 m=mix(A,H,g); r=over(r,vec4(m.rgb,m.a*rule(s,w,c*B))); r=over(r,vec4(A.rgb,A.a*g*rule(s,w,c)));
 vec2 line=clamp(uGrid[7].x*.75+.5-abs(s)/w,0.,1.); vec4 a1=uGrid[4+ax.x],a2=uGrid[4+ax.y]; r=over(vec4(a1.rgb,a1.a*line.y),r); r=over(vec4(a2.rgb,a2.a*line.x),r);
 if(uGrid[1].x>0.){ vec2 n=clamp((uGrid[1].x-abs(s))/w+uGrid[7].x*.5+.5,0.,1.); r.a*=n.x*n.y; }
 if(!side&&flat_<.5)r.a*=smoothstep(0.,uGrid[7].y,abs(den)/length(D0)); if(k==1&&!side&&den>0.)r.a*=uGrid[1].z; r.a*=uGrid[0].w; if(!side)z=t; return r; }
float grain(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))))-.5; } // so that a slow change of tone has no steps in it
vec3 dropAt(vec2 uv,vec3 rd,vec2 px){ vec3 c; if(uDrop[0].w<1.5)c=mix(uDrop[1].rgb,uDrop[0].rgb,uv.y); else c=rd.y>0.?mix(uDrop[2].rgb,uDrop[0].rgb,pow(rd.y,.55)):mix(uDrop[3].rgb,uDrop[1].rgb,min(1.,-rd.y*3.)); return uDrop[0].rgb==uDrop[1].rgb&&uDrop[0].w<1.5?c:c+grain(px)/255.; }
`;
const GRID_OF = { height: null, step: null, big: 10, strength: 1, size: 0, gap: 5, below: .5, finer: true, colour: [.33, .33, .33, .5], bigColour: [.40, .40, .40, .6], x: [.75, .16, .18, .9], y: [.3, .6, .1, .9], z: [.15, .32, .75, .9], width: 1, horizon: .05 };
const ink4 = (c, d) => c === false ? [0, 0, 0, 0] : Array.isArray(c) ? [c[0], c[1], c[2], c[3] ?? d[3]] : d;
// options.grid as the shader takes it. floor: the height of the floor, r: the size of the model, soft: this is the live view
function gridNumbers(o, floor, r, soft) {
  const off = !o.grid, q = { ...GRID_OF, ...(o.grid && typeof o.grid === 'object' ? o.grid : {}) }, d = GRID_OF, step = q.step > 0 ? q.step : Math.pow(10, Math.round(Math.log10(r * .35))), big = Math.max(2, Math.round(q.big || 10));
  return [q.height ?? (o.floor ? floor + r * .001 : 0), step, big, off ? 0 : q.strength, q.size || 0, Math.max(2, q.gap), q.below, q.size > 0 || !q.finer ? 0 : -4, ...ink4(q.colour, d.colour), ...ink4(q.bigColour, d.bigColour), ...ink4(q.x, d.x), ...ink4(q.y, d.y), ...ink4(q.z, d.z), Math.max(1, q.width), Math.max(1e-4, q.horizon), soft ? 1 : 0, o.floor && o.floor.shadow ? 1 : 0];
}
// options.backdrop: { top, bottom } up the screen, or with horizon (and horizonLow) a plain sky that turns with the camera. Screen colours, 0 to 1.
// It is only for the live view. In Wireframe and Solid it takes the place of the world; in the others a world that can be seen comes first.
function dropNumbers(s) {
  const b = s.options.backdrop, plain = s.mode === 'solid' || s.mode === 'wireframe'; if (!b || s.options.transparent || !plain && s.back[3] === .4) return new Array(16).fill(0); const t = b.top || [.2, .2, .2], u = b.bottom || t, h = b.horizon;
  return [...t.slice(0, 3), h ? 2 : 1, ...u.slice(0, 3), 0, ...(h || u).slice(0, 3), 0, ...(b.horizonLow || h || u).slice(0, 3), 0];
}

// ---- shaders. The fullscreen triangle, the pass order and the ordered dither follow quest.js, our game engine; the rest is new.
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray; precision highp usampler2D; precision highp sampler2DArrayShadow; precision highp sampler3D;
#define PI 3.14159265359
`;
// What a scene uses. The path tracer is built with only that, because Windows takes many seconds over the whole of it.
const PARTS = ['ENV', 'SUN', 'AREA', 'BALL', 'TRI', 'TREE', 'PICS', 'BUMP', 'SEE', 'GLASS', 'COAT', 'SKIN', 'BARE', 'FLOOR', 'LENS', 'PANO', 'FOG', 'SMOKE', 'HOLD', 'CATCH', 'SHEEN', 'SEEN', 'PASS', 'BLUR'];
const HEAVY = ['FOG', 'SMOKE', 'SHEEN', 'GLASS', 'COAT', 'SKIN', 'BUMP', 'LENS', 'TRI'], GUESS = ['ENV', 'AREA', 'PICS', 'FLOOR'], STEER = ['PICS', 'BUMP', 'SEE', 'GLASS', 'BARE', 'FLOOR', 'LENS', 'PANO', 'PASS', 'HOLD']; // slow to compile, likely wanted, wanted by the guide
const RARE = PARTS.slice(PARTS.indexOf('FOG')); // fog and the like are only ever built for a picture that has them, and never lent to one that has not
const made = (kind, on) => kind + ':' + PARTS.filter(p => on.includes(p) && (kind === 'trace' || STEER.includes(p))).join(',');
// the source with a rare part's own lines left out, unless it is wanted
const trim = (src, on) => on ? src.replace(/\/\*([A-Z ]+)\*\/[^]*?\/\*-\*\//g, (all, p) => (p.startsWith('NOT ') ? !on.includes(p.slice(4)) : p.split(' ').some(q => on.includes(q))) ? all : '') : src;
const partsOf = on => PARTS.map(p => `const bool ${p}=${!on || on.includes(p)};\n`).join('');
const FULL = `#version 300 es
out vec2 vUv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); vUv=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;
const UNPACK = `
vec3 unDir(uint p){ vec2 e=vec2(int(p<<16)>>16,int(p&0xfffe0000u)>>16)/32767.; vec3 v=vec3(e,1.-abs(e.x)-abs(e.y)); float t=max(-v.z,0.); v.x+=v.x>=0.?-t:t; v.y+=v.y>=0.?-t:t; return normalize(v); }
float unSign(uint p){ return (p&0x10000u)!=0u?-1.:1.; }
`;
// what a surface is made of, from the material table (16 texels each) and the two picture stacks
const MATERIALS = `//parts
uniform sampler2D uMat; uniform sampler2DArray uTexC,uTexD; uniform vec2 uTexN;
struct Mat{ vec4 base; vec3 emit,ns,specC,atten; float metal,rough,occ,trans,ior,coat,coatR,spec,dens,cut; int mode; bool unlit,thin; };
vec4 mt(int id,int k){ int i=id*16+k; return texelFetch(uMat,ivec2(i&1023,i>>10),0); }
vec2 uvFix(vec4 t,vec2 uv,float n){ int w=int(t.y); if(w>15){ int k=int(t.w); vec2 d=vec2((k&4095)+1,(k>>12)+1); return clamp(uv*d,vec2(.5),d-.5)/n; } float h=.5/n; int s=w&3,v=(w>>2)&3; if(s==1)uv.x=clamp(uv.x,h,1.-h); else if(s==2)uv.x=1.-abs(1.-mod(uv.x,2.)); if(v==1)uv.y=clamp(uv.y,h,1.-h); else if(v==2)uv.y=1.-abs(1.-mod(uv.y,2.)); return uv; }
#ifdef GRADS
#define TEX(S,T,UV,N) textureGrad(S,vec3(uvFix(T,UV,N),T.x),T.y>15.?vec2(0.):gx,T.y>15.?vec2(0.):gy)
#else
#define TEX(S,T,UV,N) textureLod(S,vec3(uvFix(T,UV,N),T.x),0.)
#endif
vec2 turned(vec2 uv,vec4 a,vec2 r){ uv*=a.xy; return vec2(r.x*uv.x+r.y*uv.y,-r.y*uv.x+r.x*uv.y)+a.zw; }
vec2 uvMove(int id,int ob,vec2 uv){ vec4 a=mt(id,12); vec2 r=mt(id,13).xy; if(r.x<1.5)return turned(uv,a,r); vec4 q=mt(id,14); int i=int(q.y)+ob*2; return turned(turned(uv,a,q.zw),mt(0,i),mt(0,i+1).xy); } // some nodes in this material have a move of their own
vec2 cell(vec2 uv,vec2 g,float k,float n){ vec2 h=min(.5*g/n,vec2(.5)); return (clamp(fract(uv),h,1.-h)+vec2(mod(k,g.x),floor(k/g.x)))/g; } // one frame of a sheet of them
vec2 uvAt(int id,int ob,vec2 uv,float n){ uv=uvMove(id,ob,uv); float c=mt(id,7).z; return c>0.?cell(uv,vec2(c,mt(id,8).z),floor(mt(id,9).z),n):uv; }
Mat getMat(int id,vec2 uv0,vec2 uv1,vec4 col,vec3 N,vec3 T,float ts,int ob){
 Mat m; vec4 a=mt(id,0),b=mt(id,1),c=mt(id,2),d=mt(id,3),e=mt(id,4),f=mt(id,5),g=mt(id,6),t0=mt(id,7),t1=mt(id,8),t2=mt(id,9),t3=mt(id,10),t4=mt(id,11); vec2 uv=uvMove(id,ob,uv0),uf=uv;
#ifdef GRADS
 vec2 gx=dFdx(uv),gy=dFdy(uv),hx=dFdx(uv1),hy=dFdy(uv1);
#endif
 float fb=0.; if(PICS&&t0.z>0.){ vec2 s=vec2(t0.z,t1.z); float k=floor(t2.z); fb=t2.z-k; uf=cell(uv,s,mod(k+1.,t3.z),uTexN.x); uv=cell(uv,s,k,uTexN.x);
#ifdef GRADS
 gx/=s; gy/=s;
#endif
 }
 m.base=a*col; m.emit=b.rgb; m.metal=b.a; m.rough=c.x; m.occ=1.; m.cut=c.w; m.mode=int(d.x); m.trans=d.z; m.ior=d.w; m.coat=e.x; m.coatR=max(e.y,.02); m.spec=e.z; m.unlit=e.w>.5; m.atten=f.rgb; m.dens=f.a; m.specC=g.rgb; m.thin=g.a>.5; m.ns=N;
 if(PICS&&t0.x>=0.){ // A negative column count marks a second layout for the base colour only.
#ifdef GRADS
 vec2 oldX=gx,oldY=gy; if(t0.z<0.){ gx=hx; gy=hy; }
#endif
 vec4 q=TEX(uTexC,t0,(t0.z<0.?uvMove(id,ob,uv1):uv),uTexN.x);
#ifdef GRADS
 gx=oldX; gy=oldY;
#endif
 if(fb>0.)q=mix(q,TEX(uTexC,t0,uf,uTexN.x),fb); m.base*=q; }
 if(PICS&&t1.x>=0.){ vec4 r=TEX(uTexD,t1,uv,uTexN.y); m.rough*=r.g; m.metal*=r.b; }
 if(PICS&&t3.x>=0.){ vec3 q=TEX(uTexC,t3,uv,uTexN.x).rgb; if(fb>0.)q=mix(q,TEX(uTexC,t3,uf,uTexN.x).rgb,fb); m.emit*=q; }
 float ow=mt(id,13).w; if(BUMP&&t2.x>=0.&&(ow>0.||dot(T,T)>.1)){ vec3 n=TEX(uTexD,t2,uv,uTexN.y).xyz*2.-1.; if(ow>0.){ int i=int(ow)-1+ob*3; m.ns=normalize(mt(0,i).xyz*n.x+mt(0,i+1).xyz*n.y+mt(0,i+2).xyz*n.z); if(dot(m.ns,N)<0.)m.ns=-m.ns; } else { n.xy*=c.y; vec3 t=normalize(T-N*dot(T,N)+1e-6); m.ns=normalize(t*n.x+cross(N,t)*ts*n.y+N*max(n.z,.05)); } }
#ifdef GRADS
 if(t4.x>=0.){ gx=t4.z>.5?hx:gx; gy=t4.z>.5?hy:gy; m.occ=mix(1.,TEX(uTexD,t4,(t4.z>.5?uv1:uv),uTexN.y).r,c.z); }
#endif
 if(PICS&&m.unlit){ vec4 l=mt(id,15); if(l.x>.5){ // light that was worked out beforehand, on the second layout
#ifdef GRADS
 gx=hx; gy=hy;
#endif
 m.base.rgb*=TEX(uTexC,vec4(l.x-1.,l.z,0.,0.),uv1,uTexN.x).rgb*l.y; } }
 m.rough=clamp(m.rough,.03,1.); m.metal=clamp(m.metal,0.,1.); if(m.mode==0)m.base.a=1.; return m; }
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
`;
// the world around the model: one long picture, centre facing -Z, turned by uEnvT (cos, sin)
const WORLD = `
uniform sampler2D uEnv; uniform vec3 uEnvK; uniform vec2 uEnvT;
vec3 envTurn(vec3 d){ return vec3(uEnvT.x*d.x-uEnvT.y*d.z,d.y,uEnvT.y*d.x+uEnvT.x*d.z); }
vec3 envBack(vec3 d){ return vec3(uEnvT.x*d.x+uEnvT.y*d.z,d.y,-uEnvT.y*d.x+uEnvT.x*d.z); }
vec2 envUv(vec3 d){ return vec2(atan(d.x,-d.z)/(2.*PI)+.5,acos(clamp(d.y,-1.,1.))/PI); }
float tail(float d,float r){ d/=abs(r); d*=d; return max(1.-d*d,0.); } // how much of a lamp is left near the end of its range, as in glTF
`;
// the world as the backdrop, which may be brighter, dimmer or softer than the light it gives. uSky: colour, and how far each dot is spread, in radians
const BEHIND = `
vec3 behind(vec3 d){ if(uSky.w<=0.)return textureLod(uEnv,envUv(d),0.).rgb*uSky.rgb; float l=max(0.,log2(uSky.w*.63*float(textureSize(uEnv,0).y)/PI)); vec3 x=normalize(vec3(-d.z,0.,d.x)+vec3(1e-6,0.,0.)),y=cross(x,d),s=vec3(0.);
 for(int i=0;i<32;i++){ float r=uSky.w*sqrt(-2.*log(1.-(float(i)+.5)/32.)),a=float(i)*2.39996; s+=textureLod(uEnv,envUv(normalize(d+(x*cos(a)+y*sin(a))*r)),l).rgb; } return s/32.*uSky.rgb; }
`;
const GGX = `
float ggxD(float nh,float a){ float a2=a*a,d=nh*nh*(a2-1.)+1.; return a2/(PI*d*d); }
float ggxL(float nx,float a){ return sqrt(a*a+(1.-a*a)*nx*nx); }
float ggxV(float nv,float nl,float a){ return .5/max(1e-7,nl*ggxL(nv,a)+nv*ggxL(nl,a)); }
vec2 envBrdf(float nv,float r){ vec4 q=r*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04); float a=min(q.x*q.x,exp2(-9.28*nv))*q.x+q.y; return vec2(-1.04,1.04)*a+q.zw; } // the well-known Karis fit
vec3 fres(vec3 f0,float c){ float k=1.-c,k2=k*k; return f0+(1.-f0)*k2*k2*k; }
`;
const FULLFRAG = b => HEAD + `in vec2 vUv; out vec4 o;\n` + b;

// ---- drawing with triangles
const DRAW_VS = HEAD + UNPACK + `
layout(location=0) in vec3 aPos; layout(location=1) in uint aNrm; layout(location=2) in vec2 aUv; layout(location=3) in uint aTan; layout(location=4) in vec4 aCol; layout(location=5) in vec2 aUv1; layout(location=6) in uint aMat; layout(location=7) in uint aObj;
uniform mat4 uVP; out vec3 vP,vN,vT; out vec4 vUv,vCol; out float vS; flat out int vM,vO;
void main(){ vP=aPos; vN=unDir(aNrm); vT=aTan==0u?vec3(0.):unDir(aTan); vS=unSign(aTan); vUv=vec4(aUv,aUv1); vCol=aCol; vM=int(aMat); vO=int(aObj); gl_Position=uVP*vec4(aPos,1.); }`;
const INS = `in vec3 vP,vN,vT; in vec4 vUv,vCol; in float vS; flat in int vM,vO; uniform vec4 uEye; uniform vec3 uFwd; uniform vec4 uFloor; uniform vec3 uCentre; uniform float uSeed;
float noise1(vec2 p){ return fract(52.9829189*fract(dot(p+5.588238*uSeed,vec2(.06711056,.00583715)))); }
float floorFade(vec3 p){ return 1.-smoothstep(.3,1.,length(p.xz-uCentre.xz)/uFloor.y); }
vec3 facing(out vec3 V,out vec3 Ng){ V=uEye.w>.5?normalize(uEye.xyz-vP):-uFwd; Ng=normalize(cross(dFdx(vP),dFdy(vP))); if(dot(Ng,V)<0.)Ng=-Ng; vec3 N=normalize(vN); return dot(N,Ng)<0.?-N:N; }
`;
const SHADE_FS = HEAD + `#define GRADS\n` + MATERIALS + WORLD + GGX + INS + `
out vec4 o;
uniform sampler2DArray uSpec; uniform sampler2D uLights,uBehind; uniform sampler2DArrayShadow uShadow; uniform mat4 uSM[4]; uniform vec4 uSlot[4]; uniform int uLightN,uSolid; uniform vec3 uSH[9]; uniform vec2 uRes; uniform mat4 uV; uniform vec4 uSolidC; uniform float uSpecN; uniform bool uStand;
vec3 shIrr(vec3 n){ return max(vec3(0.),uSH[0]+uSH[1]*n.y+uSH[2]*n.z+uSH[3]*n.x+uSH[4]*(n.x*n.y)+uSH[5]*(n.y*n.z)+uSH[6]*(3.*n.z*n.z-1.)+uSH[7]*(n.x*n.z)+uSH[8]*(n.x*n.x-n.y*n.y)); }
vec3 envSpec(vec3 d,float r){ vec2 u=envUv(envTurn(d)); float l=sqrt(r)*(uSpecN-1.),f=floor(l); return mix(textureLod(uSpec,vec3(u,f),0.).rgb,textureLod(uSpec,vec3(u,min(f+1.,uSpecN-1.)),0.).rgb,l-f)*uEnvK; }
float shadow(int s,vec3 p,vec3 n,float nl){ float b=uSlot[s].z; vec4 q=uSM[s]*vec4(p+n*b*(1.5+2.*(1.-nl)),1.); vec3 c=q.xyz/q.w*.5+.5; if(any(lessThan(c,vec3(0.)))||any(greaterThan(c,vec3(1.))))return 1.; float k=uSlot[s].w>0.?smoothstep(0.,.08,min(min(min(c.x,1.-c.x),min(c.y,1.-c.y)),1.-c.z)):1.; float a=noise1(gl_FragCoord.xy)*6.2832,sum=0.; for(int i=0;i<12;i++){ float r=sqrt((float(i)+.5)/12.),t=a+float(i)*2.39996; sum+=texture(uShadow,vec4(c.xy+vec2(cos(t),sin(t))*r*uSlot[s].y,float(s),c.z)); } return mix(1.,sum/12.,k); } // the fade goes before the loop: after it, a Raspberry Pi drew speckles in cel
vec4 lt(int i,int k){ return texelFetch(uLights,ivec2(k,i),0); }
uniform sampler2D uContact;
uniform vec4 uContactInfo;
uniform float uGroundGrain;
void pressSurface(inout Mat m){
 if(uContactInfo.w<=0.||vM!=int(uContactInfo.z))return;
 // Both frequencies wrap an integer number of times at the meridian.
 // The repeated half tile leaves a bilinear border on every side.
 if(uGroundGrain>0.){
  vec2 q=vUv.xy*vec2(96.,48.);
  vec2 span=fwidth(q)*128.;
  float footprint=max(span.x,span.y);
  float farBand=1.-smoothstep(.7,3.2,footprint*.25);
  if(farBand>0.){
   float rock=smoothstep(.06,.29,1.-abs(m.ns.y));
   vec2 coarse=textureLod(uContact,.25+.5*fract(q*.25),0.).ba;
   float g=(mix(coarse.x,coarse.y,rock)-.502)*farBand*.96;
   float fineBand=1.-smoothstep(.75,3.,footprint);
   if(fineBand>0.){
    vec2 fine=textureLod(uContact,.25+.5*fract(q),0.).ba;
    g+=(mix(fine.x,fine.y,rock)-.502)*fineBand*1.26;
   }
   m.base.rgb*=clamp(1.+g*uGroundGrain,.33,1.7);
   m.rough=clamp(m.rough+g*uGroundGrain*.18,.1,1.);
  }
 }
 vec2 uv=.5+(vP.xz-uContactInfo.xy)*uContactInfo.w;
 if(any(greaterThan(abs(uv-.5),vec2(.499))))return;
 vec2 field=textureLod(uContact,uv,0.).rg;
 if(field.x<.002)return;
 vec2 d=1./vec2(textureSize(uContact,0));
 vec2 slope=vec2(textureLod(uContact,uv+vec2(d.x,0),0.).r-textureLod(uContact,uv-vec2(d.x,0),0.).r,
                 textureLod(uContact,uv+vec2(0,d.y),0.).r-textureLod(uContact,uv-vec2(0,d.y),0.).r);
 float a=field.x, rim=smoothstep(.01,.19,a)*(1.-smoothstep(.19,.46,a)), core=smoothstep(.18,.9,a);
 m.ns=normalize(m.ns+vec3(slope.x,0.,slope.y)*mix(-.55,1.4,smoothstep(.06,.35,a)));
 m.base.rgb=mix(m.base.rgb,m.base.rgb*mix(vec3(.34,.23,.16),vec3(.33,.49,.69),field.y),core);
 m.base.rgb+=rim*mix(vec3(.067,.046,.019),vec3(.25,.30,.36),field.y);
 m.rough=mix(m.rough,.32,core*(1.-field.y));
}
void main(){
 vec3 V,Ng,N=facing(V,Ng); Mat m=getMat(vM,vUv.xy,vUv.zw,vCol,N,vT,vS,vO); pressSurface(m); float fade=1.; if(m.mode==4)discard; if(m.mode==3)fade=floorFade(vP); bool only=m.mode==3&&uFloor.z>1.5; vec2 sun=vec2(0.); if(m.mode==1&&m.base.a<m.cut)discard;
 if(uSolid>0){ vec3 n=normalize(mat3(uV)*N),c=uSolidC.a>1.5?.35+.5*fract(vec3(.618,.755,.569)*float(vO*7+3)):uSolidC.a>.5?mt(vM,0).rgb*vCol.rgb*(mt(vM,7).x>=0.?textureLod(uTexC,vec3(uvFix(mt(vM,7),uvAt(vM,vO,mt(vM,7).z<0.?vUv.zw:vUv.xy,uTexN.x),uTexN.x),mt(vM,7).x),mt(vM,7).y>15.?0.:log2(uTexN.x)-5.).rgb:vec3(1.)):uSolidC.rgb; c=min(c,vec3(.9)); // three fixed lamps that follow the camera
  float k=max(dot(n,normalize(vec3(-.45,.75,.6))),0.),f=max(dot(n,normalize(vec3(.8,.1,.35))),0.),r=max(dot(n,normalize(vec3(.1,-.5,-.75))),0.); vec3 h=normalize(normalize(vec3(-.45,.75,.6))+vec3(0,0,1)); float s=pow(max(dot(n,h),0.),uSolid==3?60.:26.);
  vec3 L=vec3(1.,.97,.93)*k*.78+vec3(.80,.89,1.)*f*.30+vec3(.55,.6,.7)*r*.3+.17+.08*n.y; if(uSolid==2)L=mix(vec3(.30,.20,.17),vec3(1.05,.95,.88),smoothstep(-.4,1.,dot(n,normalize(vec3(-.4,.7,.6))))); if(uSolid==3)c=mix(c,vec3(.8),.5)*.6;
  o=vec4(c*L+s*(uSolid==3?.9:uSolid==2?.03:.16),1.)*fade; return; }
 if(m.unlit){ float k=mt(vM,15).w,sh=1.; if(k>0.)for(int s=0;s<4;s++){ int i=int(uSlot[s].x); if(i<0)continue; vec3 L=lt(i,0).x<.5?lt(i,1).xyz:normalize(lt(i,1).xyz-vP); float nl=dot(Ng,L); if(nl>0.)sh=min(sh,mix(1.,shadow(s,vP,Ng,nl),smoothstep(0.,.25,nl))); } // baked surfaces are darkened by what stands on them
  o=vec4(m.base.rgb*(1.-k*(1.-sh)),1.)*(m.mode==2?m.base.a:1.); return; }
 vec3 f0d=min(pow((m.ior-1.)/(m.ior+1.),2.)*m.specC*m.spec,vec3(1.)),f0=mix(f0d,m.base.rgb,m.metal),dif=m.base.rgb*(1.-m.metal)*(1.-m.trans); vec3 dn=max(abs(dFdx(N)),abs(dFdy(N))); float rough=clamp(m.rough+.25*max(dn.x,max(dn.y,dn.z)),.045,1.),al=rough*rough; // tight creases sparkle less
 N=m.ns; float nv=clamp(abs(dot(N,V)),1e-3,1.); vec2 ab=envBrdf(nv,rough); vec3 Fe=f0*ab.x+ab.y*clamp(50.*f0.g,0.,1.),ms=1.+f0*(1./(ab.x+ab.y)-1.); vec3 R=reflect(-V,N),kd=dif*(1.-Fe);
 float horizon=clamp(1.+dot(R,Ng),0.,1.); vec3 df=kd*shIrr(envTurn(N))*uEnvK*m.occ,sp=Fe*ms*envSpec(R,rough)*horizon*mix(1.,m.occ,.7); float cf=0.; vec3 cs=vec3(0.); if(m.coat>0.){ cf=m.coat*(.04+.96*pow(1.-nv,5.)); cs=envSpec(R,m.coatR)*cf; }
 float soft=mt(vM,13).z>0.?.4:0.; df*=1.+soft; // light creeps round things it can soak into
 for(int i=0;i<uLightN;i++){ vec4 a=lt(i,0),b=lt(i,1),c=lt(i,2),u=lt(i,3),v=lt(i,4); int ty=int(a.x); vec3 L,E; float w=0.; if(ty==0){ L=b.xyz; E=c.rgb; w=a.w<1.?acos(a.w):0.; } else { vec3 q=b.xyz-vP; float d2=max(dot(q,q),1e-8),d=sqrt(d2); L=q/d; float cl=dot(L,cross(u.xyz,v.xyz)); if(ty==3){ float A=a.z*a.w*(b.w>.5?PI:4.); E=c.rgb*A*max(cl,0.)/max(d2,A*.3); w=sqrt(A/PI)/d; } else { E=c.rgb/max(d2,a.z*a.z); w=a.z/d; if(ty==2)E*=smoothstep(c.a,max(u.a,c.a+1e-4),cl); } E*=tail(d,v.a); }
  float nl=dot(N,L),nd=(nl+soft)/(1.+soft); if(nd<=0.||lum(E)<=0.)continue; nl=max(nl,1e-4); float sh=1.; for(int s=0;s<4;s++)if(int(uSlot[s].x)==i)sh=shadow(s,vP,Ng,clamp(dot(Ng,L),0.,1.)); if(only)sun+=lum(E)*nd/PI*vec2(sh,1.); if(uStand)sp*=mix(.3,1.,sh); if(sh<=0.&&soft<=0.)continue; // the lamp stands in for a bright window, so its shadow hides the reflection too
  vec3 H=normalize(L+V); float nh=clamp(dot(N,H),0.,1.),vh=clamp(dot(V,H),0.,1.),a2=clamp(al+w*.35,0.,1.); vec3 F=fres(f0,vh);
  df+=kd/PI*E*nd*mix(sh,1.,soft*.5); sp+=F*ms*min(ggxD(nh,a2)*al*al/(a2*a2),200.)*ggxV(nv,nl,al)*E*nl*sh; if(m.coat>0.){ float k0=m.coatR*m.coatR,ca=clamp(k0+w*.35,0.,1.); cs+=m.coat*(.04+.96*pow(1.-vh,5.))*min(ggxD(nh,ca)*k0*k0/(ca*ca),200.)*ggxV(nv,nl,k0)*E*nl*sh; } }
 float al1=m.mode==2?m.base.a:1.; vec3 c=df*al1+sp+m.emit*al1; if(m.trans>0.){ float g=m.trans*(1.-m.metal); vec3 rd=m.thin?-V:refract(-V,N,1./m.ior); vec2 uv=gl_FragCoord.xy/uRes+(m.thin?vec2(0.):(mat3(uV)*(rd+V)).xy*vec2(uRes.y/uRes.x,1.)*.32); vec4 bh=textureLod(uBehind,clamp(uv,.001,.999),log2(uRes.y*.12)*m.rough); vec3 tint=m.base.rgb*(m.dens>0.?pow(max(m.atten,vec3(1e-3)),vec3(min(4.,uFloor.w*.3*m.dens))):vec3(1.)); c+=(bh.rgb+(1.-bh.a)*envSpec(rd,m.rough))*tint*g*(1.-fres(f0d,nv)); }
 if(only){ sun+=lum(max(shIrr(envTurn(N))*uEnvK,vec3(0.))); o=vec4(0.,0.,0.,(1.-sun.x/max(sun.y,1e-6))*fade); return; }
 c=c*(1.-cf)+cs; o=vec4(c,clamp(al1+(m.mode==2?lum(Fe):0.)*(1.-al1),0.,1.))*fade; }`;
const CUT = `vec2 uv=uvMove(vM,vO,mt(vM,7).z<0.?vUv.zw:vUv.xy); vec2 gx=dFdx(uv),gy=dFdy(uv); vec4 t=mt(vM,7); if(t.z>0.){ vec2 s=vec2(t.z,mt(vM,8).z); gx/=s; gy/=s; uv=cell(uv,s,floor(mt(vM,9).z),uTexN.x); } float a=mt(vM,0).a*vCol.a; if(t.x>=0.)a*=TEX(uTexC,t,uv,uTexN.x).a;`;
// facing and distance, for soft corners, outlines and the grid
const GEO_FS = HEAD + `#define GRADS\n` + MATERIALS + INS + `out vec4 o; uniform mat4 uV; void main(){ vec3 V,Ng,N=facing(V,Ng); int mode=int(mt(vM,3).x); if(mode==4||mode==3&&floorFade(vP)<.5)discard; if(mode==1){ ${CUT} if(a<mt(vM,2).w)discard; } o=vec4(mat3(uV)*N,-(uV*vec4(vP,1.)).z*(mode==3?-1.:1.)); }`;
const SHADOW_FS = HEAD + `#define GRADS\n` + MATERIALS + INS + `void main(){ vec4 d=mt(vM,3); if(d.x>2.5||mt(vM,4).w>.5&&mt(vM,15).w>0.)discard; if(d.x>.5||d.z>0.){ ${CUT} if(d.x==1.?a<mt(vM,2).w:(d.x<.5?1.:a)*(1.-.75*d.z)<noise1(gl_FragCoord.xy))discard; } }`;
const LINE_FS = HEAD + `out vec4 o; uniform vec4 uCol; void main(){ o=uCol; }`;

const VIEW = `
uniform float uExp; uniform int uView;
vec3 toS(vec3 c){ c=clamp(c,0.,1.); return mix(12.92*c,1.055*pow(max(c,vec3(1e-6)),vec3(1./2.4))-.055,step(.0031308,c)); }
vec3 look(vec3 c){ if(uView==4)return c; c=max(c,vec3(0.))*uExp; if(uView==3)return clamp(c,0.,1.);
 if(uView==0){ float p=max(c.r,max(c.g,c.b)); if(p>.76){ float n=1.-.0576/(p-.52); c*=n/p; c=mix(c,vec3(n),1.-1./(.15*(p-n)+1.)); } } // bright colours keep their hue, after the Khronos PBR Neutral curve (Apache 2.0)
 if(uView==5){ c=mat3(.88,.055,.05, .085,.89,.10, .035,.055,.85)*max(c,1e-6); vec3 y=1./(1.+exp(-.7316*log2(c/.18)+.02)); y=mix(y,y*y*(3.-2.*y),.42); return clamp(mat3(1.13,-.055,-.05, -.095,1.115,-.10, -.035,-.06,1.15)*y,0.,1.); } // our own film curve, from the doughnut picture
 if(uView==6){ c=mat3(.59719,.07600,.02840, .35458,.90834,.13383, .04823,.01566,.83777)*(c/.6); c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return toS(clamp(mat3(1.60475,-.10208,-.00327, -.53108,1.10813,-.07276, -.07367,-.00605,1.07602)*c,0.,1.)); } // Stephen Hill's fit of the ACES film curve
 if(uView==1){ c*=.72; c=clamp(c*(2.51*c+.03)/(c*(2.43*c+.59)+.14),0.,1.); } // Narkowicz's public-domain filmic fit
 return toS(c); }
`;
// joins the triangle picture to its corners, outlines, grid and backdrop
const JOIN_FS = FULLFRAG(WORLD + 'uniform vec4 uSky;' + BEHIND + VIEW + GRID + `
// Integrate the light reaching dust along the camera ray. The directional
// projection is affine, so each step costs one filtered shadow lookup.
// Decay and warm scatter follow Quest. Never snap to a screen grid or use
// the palette dither to decide whether the light can get through a gap.
uniform sampler2DArrayShadow uShaftMap;
uniform mat4 uShaftMatrix;
// Beer attenuation at the first visible surface. Use the depth already
// read for the ink pass. Two wind directions lift the cool bank above
// the water. Correct for the dip of the sphere under a moving tangent.
uniform vec4 uMistAir,uMistBank;
float mistOnRay(vec3 eye,vec3 ray,float depth){
 if(depth<=19.)return 0.;
 float span=depth-19.;
 vec3 p=eye+ray*depth;
 float height=p.y+dot(ray.xz,ray.xz)*depth*depth*uMistBank.y;
 float wave=sin(dot(p.xz,vec2(.066,.031))+uMistBank.w*6.);
 wave+=.42*sin(dot(p.xz,vec2(-.043,.136))-uMistBank.w*11.);
 float top=uMistBank.x*(1.+.33*wave+.44*uMistBank.z);
 float low=1.-smoothstep(.09*top,1.45*top,height);
 float wisps=1.-smoothstep(.06,.33,abs(height/top-.78));
 float thickness=.74+low*(1.52+.35*wave)+.58*wisps;
 float cloud=1.-exp(-span*uMistAir.w*thickness*(1.+.76*uMistBank.z));
 return cloud*.81*smoothstep(0.,17.,span);
}
uniform vec4 uShaftSun,uShaftTint;
vec3 sunScatter(vec3 origin,vec3 ray,float limit){
 float reach=uShaftSun.w;
 float travel=min(reach,limit);
 vec3 p=(uShaftMatrix*vec4(origin,1.)).xyz*.5+.5;
 vec3 stepUV=(uShaftMatrix*vec4(ray*travel,0.)).xyz*(.5/32.);
 float scatter=0.,fall=1.,decay=exp(-1.7*travel/(reach*32.));
 p+=stepUV*.5;
 for(int i=0;i<32;i++){
  vec3 edge=min(p,1.-p);
  float inside=smoothstep(.0,.045,min(edge.x,min(edge.y,edge.z)));
  scatter+=inside*fall*texture(uShaftMap,vec4(p.xy,uShaftTint.w,p.z));
  p+=stepUV; fall*=decay;
 }
 float mu=max(dot(ray,uShaftSun.xyz),0.);
 return uShaftTint.rgb*(scatter*travel/(32.*reach))*(.55+1.65*mu*mu*mu);
}
uniform sampler2D uC,uG; uniform vec2 uRes; uniform vec4 uLens; uniform float uFlat,uRad,uSeed; uniform mat4 uCam; uniform vec4 uBack,uFx,uCrush;
vec3 at(vec2 uv,float d){ vec2 q=uLens.zw+(uv*2.-1.)*uLens.xy; return uFlat>.5?vec3(q,-d):vec3(q*d,-d); }
uniform float uFlameSize;
uniform vec4 uFlame;
float coalHash(vec3 p){
 p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
}
float flameNoise(vec3 p){
 vec3 i=floor(p),a=fract(p);a=a*a*(3.-2.*a);
 vec2 o=vec2(0.,1.);
 return mix(mix(mix(coalHash(i),coalHash(i+o.yxx),a.x),mix(coalHash(i+o.xyx),coalHash(i+o.yyx),a.x),a.y),
 mix(mix(coalHash(i+o.xxy),coalHash(i+o.yxy),a.x),mix(coalHash(i+o.xyy),coalHash(i+o.yyy),a.x),a.y),a.z);
}
vec3 hearthLight(vec3 origin,vec3 direction,float limit){
 vec3 eye=(origin-uFlame.xyz)/uFlameSize,centre=eye-vec3(0.,.78,0.);
 float b=dot(direction,centre),disc=b*b-dot(centre,centre)+1.05;
 if(disc<=0.||b>=0.)return vec3(0.);
 float lo=max(0.,-b-sqrt(disc)),hi=min(limit/uFlameSize,-b+sqrt(disc));
 if(hi<=lo)return vec3(0.);
 float stepSize=(hi-lo)/24.,clock=uFlame.w;
 vec3 energy=vec3(0.);
 for(int i=0;i<24;i++){
  vec3 p=eye+direction*(lo+(float(i)+.5)*stepSize);
  float h=p.y;
  if(h<0.||h>1.72||dot(p.xz,p.xz)>.44)continue;
  // Follow three separate draughts out of the log pile. The broad
  // curl rises more slowly than the fine ripples on the flame front.
  vec3 q=p*vec3(4.8,2.35,4.8)-vec3(.26,3.1,.17)*clock;
  vec2 curl=vec2(flameNoise(q),flameNoise(q+11.1))-.5;
  p.xz+=curl*(.072+.26*h);
  p.x+=.073*h*sin(5.2*h-3.2*clock);
  float wave=flameNoise(q*2.21+vec3(curl.x,0.,curl.y)*1.6)-.5;
  float plume=.238-.142*h-length(p.xz);
  float fork=.29-.086*h;
  vec2 left=p.xz+vec2(fork+.06*sin(h*7.-clock*4.),.092);
  vec2 right=p.xz-vec2(fork+.05*cos(h*8.-clock*5.),.07);
  float tips=max(.166-.143*h-length(left),.175-.171*h-length(right));
  float heat=max(plume,tips)+wave*.16+.093*curl.y;
  float gas=smoothstep(-.033,.043,heat)*smoothstep(.045,.33,h)*(1.-smoothstep(1.26,1.69,h));
  float edge=1.-smoothstep(.018,.085,abs(heat-.044));
  float hot=smoothstep(.033,.16,heat+.034*wave);
  vec3 tint=mix(vec3(3.6,.24,.004),vec3(8.,5.1,1.55),hot);
  energy+=gas*(tint+edge*vec3(2.4,.73,.012))*stepSize*2.25;
 }
 return energy;
}
float hash(vec2 p){ return fract(52.9829189*fract(dot(p+5.588238*uSeed,vec2(.06711056,.00583715)))); }
float bayer(ivec2 p){ int m[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); return float(m[(p.y&3)*4+(p.x&3)])/16.-.5; }
void main(){
 vec4 c=texture(uC,vUv),g=texture(uG,vUv); bool base=g.w<0.; g.w=abs(g.w); ivec2 px=ivec2(gl_FragCoord.xy); vec2 e=1./uRes; vec3 q=vec3(uLens.zw+(vUv*2.-1.)*uLens.xy,-1.); vec3 ro=uCam[3].xyz,rd=normalize(mat3(uCam)*q); if(uFlat>.5){ ro+=mat3(uCam)*vec3(q.xy,0.); rd=-uCam[2].xyz; }
 if(g.w>0.&&uFx.x>0.){ vec3 P=at(vUv,g.w),N=normalize(g.xyz); float R=uRad*uFx.y,occ=0.,a=hash(gl_FragCoord.xy)*6.2832,pr=min((uFlat>.5?R/uLens.y:R/(g.w*uLens.y))*.5,.2); for(int i=0;i<14;i++){ float r=(float(i)+.6)/14.,t=a+float(i)*2.39996; vec2 uv=vUv+vec2(cos(t)*uRes.y/uRes.x,sin(t))*r*pr; float d=abs(texture(uG,uv).w); if(d<=0.)continue; vec3 v=at(uv,d)-P; float l=length(v)+1e-6; occ+=max(0.,dot(v/l,N)-.08)*(1.-smoothstep(R*.4,R*1.2,l)); } float dim=1.-uFx.x*min(1.,occ/14.*2.2); if(base&&uGrid[7].w>0.)c.a=1.-(1.-c.a)*dim; c.rgb*=dim; }
 if(uFx.z>0.&&g.w>0.&&!base){ vec4 l=texture(uG,vUv-vec2(e.x,0)),r=texture(uG,vUv+vec2(e.x,0)),d=texture(uG,vUv-vec2(0,e.y)),u=texture(uG,vUv+vec2(0,e.y)); float k=(r.x-l.x)+(u.y-d.y),far=max(max(abs(l.w-g.w),abs(r.w-g.w)),max(abs(d.w-g.w),abs(u.w-g.w))); if(far<uRad*.02)c.rgb*=1.+clamp(k,-.5,.5)*uFx.z*(k<0.?.9:.5); }
 float ed=0.; if(uFx.w>0.){ float w=g.w>0.?g.w:1e4; for(int i=0;i<4;i++){ vec2 j=i==0?vec2(e.x,0):i==1?vec2(-e.x,0):i==2?vec2(0,e.y):vec2(0,-e.y); vec4 s=texture(uG,vUv+j); if(base&&s.w<=0.||s.w<0.&&g.w<=0.)continue; s.w=abs(s.w); float sw=s.w>0.?s.w:1e4; if(w-sw>uRad*.05+w*.012){ if(g.w<=0.||dot(at(vUv+j,sw)-at(vUv,w),normalize(g.xyz))>uRad*.02+w*.006)ed=1.; } else if(w<9e3&&abs(w-sw)<uRad*.05+w*.02&&dot(s.xyz,g.xyz)<.55&&s.w>=g.w)ed=max(ed,.55); } }
 if(uMistAir.w>0.&&g.w>0.){
  float veil=mistOnRay(ro,rd,g.w*(uFlat>.5?1.:length(q)));
  c.rgb=mix(c.rgb,c.a*uMistAir.rgb,veil);
  ed*=1.-.88*veil;
 }
 if(uShaftSun.w>0.){
  float depth=g.w>0.?g.w*(uFlat>.5?1.:length(q)):uShaftSun.w;
  c.rgb+=sunScatter(ro,rd,depth)*((uDrop[0].w>0.||uBack.a>.25)?1.:c.a);
 }
 if(uFlame.w>=0.){
  float stopAt=g.w>0.?g.w*(uFlat>.5?1.:length(q)):1e8;
  vec3 glow=hearthLight(ro,rd,stopAt);
  c.rgb+=glow;
  if(uDrop[0].w<=0.&&uBack.a<=.25)c.a=max(c.a,1.-exp(-max(glow.r,max(glow.g,glow.b))));
 }
 float had=c.a; vec4 bg=vec4(0.); if(uDrop[0].w>0.); else if(uBack.a>.5)bg=vec4(uBack.rgb,1.); else if(uBack.a>.25)bg=vec4(behind(envTurn(rd)),1.);
 c=c+(1.-c.a)*bg; vec3 r=look(c.rgb/max(c.a,1e-4)); if(uDrop[0].w>0.){ r=mix(dropAt(vUv,rd,gl_FragCoord.xy),r,c.a); c.a=1.; } else if(uGrid[7].z>0.&&had<1.)r+=grain(gl_FragCoord.xy)/255.*(1.-had);
 if(uGrid[0].w>0.){ float z; vec4 l=gridAt(vUv,uLens,uRes,uFlat,uCam,z); if(uView==4)l.rgb=pow(l.rgb,vec3(2.2)); if(!(g.w>0.&&z>0.&&z<=g.w*(base?1.02:1.)))l.a*=1.-had; float k=l.a+c.a*(1.-l.a); r=mix(r*c.a,l.rgb,l.a)/max(k,1e-5); c.a=k; }
 r=mix(r,r*vec3(.10,.09,.16),ed*uFx.w); c.a=max(c.a,ed*uFx.w);
 if(uCrush.x>1.){ r=pow(r,vec3(.94))*vec3(1.03,1.,.96); r=(r-.5)*1.06+.5; r=floor(clamp(r+bayer(px)*uCrush.y/uCrush.x,0.,1.)*uCrush.x+.5)/uCrush.x; c.a=c.a>.5?1.:0.; }
 o=vec4(r*c.a,c.a); }`);
// Lines, dots and triangles laid over the scene. Kind 0: triangles, 1: a line as a strip facing the camera, 2: a dot, a ring or a square, 3: a line with round ends. Anything that goes behind the camera is cut there.
// Places on the screen are worked out here in full (w is 1), so what the next part is given runs evenly over the screen.
const INK = `vec4 ink(vec4 c){ c=clamp(c,0.,1.); return vec4(mix(c.rgb*12.92,1.055*pow(max(c.rgb,vec3(1e-5)),vec3(1./2.4))-.055,step(vec3(.0031308),c.rgb))*c.a,c.a); }`;
const OVER_VS = HEAD + INK + `layout(location=0) in vec3 aA; layout(location=1) in vec3 aB; layout(location=2) in vec4 aCa; layout(location=3) in vec4 aCb; layout(location=4) in float aS; uniform mat4 uVP; uniform vec2 uHalf; uniform vec4 uCol; uniform float uKind,uWide,uNear,uMore,uDot,uPx; uniform bool uPlain; out vec2 vP; out vec4 vC; flat out vec2 vL;
void main(){ vec4 a=uVP*vec4(aA,1.),ca=uPlain?vec4(1.):aCa,cb=uPlain?vec4(1.):aCb; vP=vL=vec2(0.); vC=ink(ca*uCol); if(uKind<.5){ a.z-=uNear*(a.w-a.z); gl_Position=a; return; }
 vec4 b=uKind==2.?a:uVP*vec4(aB,1.); vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; float da=a.z+a.w,db=b.z+b.w; if(da<0.&&db<0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
 if(da<0.){ float t=da/(da-db); a=mix(a,b,t); ca=mix(ca,cb,t); } else if(db<0.){ float t=db/(db-da); b=mix(b,a,t); cb=mix(cb,ca,t); }
 vec3 A=a.xyz/a.w,B=b.xyz/b.w,p=A; if(uKind==2.){ float r=aS*.5*(uPx>0.?uPx/a.w:uDot)+uMore; vP=c*(r+1.); p.xy+=vP/uHalf; vL=vec2(r,uWide); }
 else { vec2 d=(B.xy-A.xy)*uHalf; float l=length(d); vec2 t=l<1e-6?vec2(1.,0.):d/l,q=vec2(-t.y,t.x); if(c.x>0.){ p=B; ca=cb; } vC=ink(ca*uCol); if(uKind<2.)p.xy+=q*c.y*uWide/uHalf; else { float w=uWide+1.; p.xy+=(t*c.x+q*c.y)*w/uHalf; vP=vec2(c.x<0.?-w:l+w,c.y*w); vL=vec2(l,uWide); } }
 p.z-=uNear*(1.-p.z); gl_Position=vec4(p,1.); }`;
const OVER_FS = HEAD + `in vec2 vP; in vec4 vC; flat in vec2 vL; out vec4 o; uniform float uKind; uniform int uShape; void main(){ float a=1.; if(uKind==2.){ float r=length(vP); a=uShape==1?vL.y+.5-abs(r-vL.x+vL.y):vL.x+.5-(uShape==2?max(abs(vP.x),abs(vP.y)):r); } else if(uKind>2.)a=vL.y+.5-length(vec2(vP.x-clamp(vP.x,0.,vL.x),vP.y)); o=vC*clamp(a,0.,1.); }`;
// The outline of an object: its shape alone (MASK), then how far each dot is from the nearest dot of it, along the rows and then down the columns (AROUND). Red counts all of the shape, green the part that can be seen.
const MASK_FS = HEAD + `#define GRADS\n` + MATERIALS + INS + `out vec4 o; void main(){ if(mt(vM,3).x==1.){ ${CUT} if(a<mt(vM,2).w)discard; } o=vec4(1.); }`;
const AROUND_FS = HEAD + INK + `in vec2 vUv; out vec4 o; uniform sampler2D uC; uniform float uWide,uDim; uniform bool uDown; uniform vec4 uCol;
void main(){ ivec2 p=ivec2(gl_FragCoord.xy),s=textureSize(uC,0); float K=uWide+2.; int n=int(ceil(uWide))+1; vec2 d=vec2(K); for(int i=-n;i<=n;i++){ ivec2 q=p+(uDown?ivec2(0,i):ivec2(i,0)); if(any(lessThan(q,ivec2(0)))||any(greaterThanEqual(q,s)))continue; vec2 t=texelFetch(uC,q,0).rg; if(uDown){ t*=K; d=min(d,sqrt(float(i*i)+t*t)); } else d=min(d,mix(vec2(K),float(abs(i))+1.-t,step(.01,t))); }
 if(!uDown){ o=vec4(d/K,0.,1.); return; } vec2 a=clamp(uWide+1.-d,0.,1.); o=ink(uCol)*clamp(d.x,0.,1.)*max(a.y,a.x*uDim); }`;
// a label, a picture or a bar: one corner and two sides, already placed
const SPRITE_VS = HEAD + `uniform vec4 uAt,uX,uY; uniform float uNear; out vec2 vUv; void main(){ vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1); vUv=vec2(c.x,1.-c.y); vec4 p=uAt+uX*c.x+uY*c.y; p.z-=uNear*(p.w-p.z); gl_Position=p; }`;
const SPRITE_FS = HEAD + INK + `in vec2 vUv; out vec4 o; uniform sampler2D uC; uniform vec4 uCol,uBack; uniform float uFill,uFade; uniform bool uBar; void main(){ o=ink(uCol); if(uBar)o=mix(ink(uBack),o,clamp((uFill-vUv.x)/max(fwidth(vUv.x),1e-6)+.5,0.,1.)); else o*=texture(uC,vUv); o*=uFade; }`;
const COPY_FS = FULLFRAG(`uniform sampler2D uC; uniform vec4 uBox; void main(){ o=texture(uC,uBox.xy+vUv*uBox.zw); }`);
const RESIZE_FS = FULLFRAG(`uniform sampler2D uC; uniform float uLod; void main(){ o=textureLod(uC,vUv,uLod); }`);
const SPEC_FS = FULLFRAG(GGX + `uniform sampler2D uEnv; uniform float uRough,uTop; uniform vec2 uN;
vec2 envUv(vec3 d){ return vec2(atan(d.x,-d.z)/(2.*PI)+.5,acos(clamp(d.y,-1.,1.))/PI); }
void main(){ float p=(vUv.x-.5)*2.*PI,t=vUv.y*PI; vec3 N=vec3(sin(p)*sin(t),cos(t),-cos(p)*sin(t)); if(uRough<=0.){ o=vec4(textureLod(uEnv,vUv,0.).rgb,1.); return; } vec3 T=normalize(cross(abs(N.y)<.9?vec3(0,1,0):vec3(1,0,0),N)),B=cross(N,T); float a=uRough*uRough,w=0.; vec3 s=vec3(0.);
 for(int i=0;i<96;i++){ float u=(float(i)+.5)/96.,v=fract(float(i)*.61803399)*2.*PI,c=sqrt((1.-u)/(1.+(a*a-1.)*u)),q=sqrt(1.-c*c); vec3 H=T*cos(v)*q+B*sin(v)*q+N*c,L=2.*c*H-N; float nl=dot(N,L); if(nl<=0.)continue; float pdf=ggxD(c,a)*.25,lod=.5*log2(uN.x*uN.y/(2.*PI*PI)/(96.*pdf))+.8; s+=min(textureLod(uEnv,envUv(L),clamp(lod,0.,uTop)).rgb,vec3(200.))*nl; w+=nl; } o=vec4(s/max(w,1e-4),1.); }`);

// ---- the path tracer: real light, a ray at a time. One loop, one place that searches and one that shades, so Windows can compile it in reasonable time.
// One output only: Windows gets a program ready for one output ahead of time, and would start again at the first draw for more.
const TRACE_FS = HEAD + UNPACK + MATERIALS + WORLD + 'uniform vec4 uSky;/*BLUR*/' + BEHIND + '/*-*/' + GGX + `
out vec4 o; uniform int uThree,uWhat; uniform sampler2D uVols; uniform sampler3D uGrid; uniform vec3 uGridN; uniform int uVolN,uTrack,uFogB,uCatch,uPart; uniform sampler2D uSeen,uSheen; uniform uint uBits;
vec4 vo(int j,int k){ return texelFetch(uVols,ivec2(k,j),0); }
uniform sampler2D uNodes,uTris,uLights,uEmit,uCdf; uniform usampler2D uVerts,uIdx;
uniform mat4 uCam; uniform vec4 uLens,uOpt,uFloor,uPick; uniform vec2 uRes,uOff,uDof,uCdfN; uniform vec3 uCentre; uniform bool uClearG,uStill; uniform int uSuns; uniform int uFirst,uSpp,uSeed,uBounces,uMax,uLightN,uFloorM;
// uOpt: kind of camera (0 plain, 1 flat, 2 whole sphere, 3 fisheye), near, clamp, world is visible. uPick: chance of world, chance of the light tree. uFloor: height, reach, on, model radius
ivec2 at(int i){ return ivec2(i&4095,i>>12); }
uint uh(uint x){ x^=x>>16; x*=0x7feb352du; x^=x>>15; x*=0x846ca68bu; x^=x>>16; return x; }
uint rv(uint x){ x=((x>>1)&0x55555555u)|((x&0x55555555u)<<1); x=((x>>2)&0x33333333u)|((x&0x33333333u)<<2); x=((x>>4)&0x0f0f0f0fu)|((x&0x0f0f0f0fu)<<4); x=((x>>8)&0x00ff00ffu)|((x&0x00ff00ffu)<<8); return (x>>16)|(x<<16); }
uint lk(uint x,uint s){ x^=x*0x3d20adeau; x+=s; x*=(s>>16)|1u; x^=x*0x05526c56u; x^=x*0x53a22864u; return x; }
uint pix,ind,dim; // evenly spread random pairs: a shuffled, scrambled Sobol pattern (after Burley 2020)
vec2 rnd(){ uint s=uh(pix^(dim*0x9e3779b9u)); dim++; uint i=rv(lk(rv(ind),s)); uint p=i; p^=(p>>16)&0xffffu; p^=(p>>8)&0x00ff00ffu; p^=(p>>4)&0x0f0f0f0fu; p^=(p>>2)&0x33333333u; p^=(p>>1)&0x55555555u; return vec2(rv(lk(i,uh(s^0x51633e2du)))>>8,rv(lk(p,uh(s^0x68bc21ebu)))>>8)*(1./16777216.); }
// several pairs from one copy of the code, because every copy costs Windows compile time
void pairs(int n,out vec2 a,out vec2 b,out vec2 c,out vec2 d){ a=b=c=d=vec2(0.); for(int i=0;i<n;i++){ a=b; b=c; c=d; d=rnd(); } }
float tn=0.; int ti=-1; // walls of fog are met one by one along the same ray, so two in the same place are both met: how far it has got, and at which triangle
bool alone=false; // for the light a shadow catcher would get with nothing else there
float hT,hU,hV; int hI,st[${STACK}];
void find(vec3 o,vec3 d,bool any){ hI=-1; vec3 v=1./mix(d,vec3(1e-12),lessThan(abs(d),vec3(1e-12))); int sp=0,r=0;
 for(int g=0;g<6000;g++){
  if(r>=0){ vec4 a=texelFetch(uNodes,at(r*4),0),b=texelFetch(uNodes,at(r*4+1),0),c=texelFetch(uNodes,at(r*4+2),0),e=texelFetch(uNodes,at(r*4+3),0); vec3 p=(a.xyz-o)*v,q=(b.xyz-o)*v,x=min(p,q),y=max(p,q); float n0=max(max(x.x,x.y),max(x.z,0.)),f0=min(min(y.x,y.y),min(y.z,hT))*1.0000004; p=(c.xyz-o)*v; q=(e.xyz-o)*v; x=min(p,q); y=max(p,q); float n1=max(max(x.x,x.y),max(x.z,0.)),f1=min(min(y.x,y.y),min(y.z,hT))*1.0000004;
   int i=int(a.w),j=int(c.w); if(i<0)i=(i+1)*8-int(b.w)-1; if(j<0)j=(j+1)*8-int(e.w)-1; bool h=n0<=f0,k=n1<=f1; if(h&&k){ bool z=n1<n0; st[sp++]=z?i:j; r=z?j:i; continue; } if(h){ r=i; continue; } if(k){ r=j; continue; }
  } else { int z=-r-1,s=z>>3,n=z&7; for(int i=0;i<n;i++){ vec4 a=texelFetch(uTris,at((s+i)*3),0),b=texelFetch(uTris,at((s+i)*3+1),0),c=texelFetch(uTris,at((s+i)*3+2),0); /*CATCH*/if(CATCH&&alone&&b.w<1.5&&c.w<=0.)continue;/*-*/ vec3 h=cross(d,c.xyz); float t=dot(b.xyz,h); if(t==0.)continue; t=1./t; vec3 q=o-a.xyz; float u=dot(q,h)*t; if(u<0.||u>1.)continue; vec3 w=cross(q,b.xyz); float k=dot(d,w)*t; if(k<0.||u+k>1.)continue; float x=dot(c.xyz,w)*t; if(x>0.&&/*FOG*/(x>tn||x==tn&&s+i>ti)&&(x==hT&&s+i<hI||/*-*/x<hT/*FOG*/)/*-*/){ hT=x; hU=u; hV=k; hI=s+i; if(any&&b.w/*CATCH*/-2.*floor(b.w*.5)/*-*/<.5){ hI=-9; return; } } } }
  if(sp==0)break; r=st[--sp]; } }
void frame(vec3 n,out vec3 t,out vec3 b){ float s=n.z>=0.?1.:-1.,a=-1./(s+n.z),c=n.x*n.y*a; t=vec3(1.+s*n.x*n.x*a,s*c,-s*n.x); b=vec3(c,s+n.y*n.y*a,-n.y); }
vec4 lt(int i,int k){ return texelFetch(uLights,ivec2(k,i),0); }
float cdfPdf(vec3 e){ vec2 u=envUv(e); return texelFetch(uCdf,ivec2(min(u*uCdfN,uCdfN-1.)),0).g/(2.*PI*PI*max(sin(u.y*PI),1e-4)); }
float nearby(vec4 c,float w,vec3 p){ vec3 d=c.xyz-p; return w/max(dot(d,d),max(c.w,1e-10)); }
// go down the light tree by chance, mostly towards what is strong and near. q: how likely that was
float area(int i){ return i<0?1.:length(cross(texelFetch(uTris,at(i*3+1),0).xyz,texelFetch(uTris,at(i*3+2),0).xyz))*.5; }
int choose(vec3 p,float x,out float q,out bool tri){ int r=0; q=1.; tri=false; if(!TREE){ if(uSuns>=uLightN)q=0.; return uSuns; } for(int i=0;i<26;i++){ vec4 a=texelFetch(uEmit,at(r*3),0),b=texelFetch(uEmit,at(r*3+1),0),c=texelFetch(uEmit,at(r*3+2),0); float u=nearby(a,c.x,p),v=nearby(b,c.y,p),s=u/max(u+v,1e-30); bool k=x>=s; if(k){ x=(x-s)/(1.-s); q*=1.-s; } else { x/=s; q*=s; } x=min(x,.9999999); if(i==0)tri=k; r=int(k?c.w:c.z); if(r<0)break; } return -r-1; }
// how likely that walk is to end at one given thing
float chance(vec3 p,float way){ int t=int(way),r=0; float q=1.; if(!TREE)return q; for(int i=0;i<26;i++){ vec4 a=texelFetch(uEmit,at(r*3),0),b=texelFetch(uEmit,at(r*3+1),0),c=texelFetch(uEmit,at(r*3+2),0); float u=nearby(a,c.x,p),v=nearby(b,c.y,p),s=u/max(u+v,1e-30); bool k=(t&1)==1; t>>=1; q*=k?1.-s:s; r=int(k?c.w:c.z); if(r<0)break; } return q; }
// which light is wanted: 0 all, 1 2 diffuse, 3 4 glossy, 5 6 let through, 7 given off, 8 the world, 9 10 fog. Odd is direct, even has bounced again
int under=0; bool on(int b){ return !PASS/*PASS*/||uPart==0||(b==0?uPart==7:uPart!=7&&uPart!=8&&(uPart&1)==(b-under==1?1:0))/*-*/; }
// every kind of light follows the very same paths; only its share is kept, so the kinds add up exactly
vec3 part=vec3(1.),share=vec3(1.),fell=vec3(1.); vec3 pt(vec3 c){ return c/*PASS*/*part/*-*/; }
// the sky as the camera sees it, which may be a picture of its own
vec3 sky(vec3 d){ vec2 u=envUv(envTurn(d)); if(SEEN)return textureLod(uSeen,u,0.).rgb; /*BLUR*/if(BLUR)return behind(envTurn(d)); /*-*/return textureLod(uEnv,u,0.).rgb*uSky.rgb; }
float mis(float a,float b){ float x=a*a; return x/(x+b*b); }
vec3 cap(vec3 c){ return uOpt.z>0.?c*min(1.,uOpt.z/max(lum(c),1e-6)):c; }
// all the ordinary (not see-through) light a surface sends from wi to wo, times the cosine; and the chance of choosing wi
struct Surf{ vec3 n,wo,dif,f0,ms; float al,coat,ca,g,ps,pc,nv,ds,hg,kd,ks,sa,se; vec3 sheen; bool fog; };
float lean(float c,float g){ float d=1.+g*g-2.*g*c; return (1.-g*g)/(4.*PI*d*sqrt(d)); } // which way fog turns light (Henyey and Greenstein 1941)
vec4 bounceOf(Surf s,vec3 wi){ /*FOG*/if(FOG&&s.fog){ float p=lean(-dot(s.wo,wi),s.hg); if(PASS)share=vec3(s.kd); return vec4(vec3(p),p); }/*-*/ float nl=dot(s.n,wi); if(nl<=0.)return vec4(0.); vec3 h=normalize(s.wo+wi); float nh=clamp(dot(s.n,h),0.,1.),vh=clamp(dot(s.wo,h),0.,1.); vec3 F=fres(s.f0,vh); float D=ggxD(nh,s.al); vec3 f=s.dif/PI*nl+F*s.ms*D*ggxV(s.nv,nl,s.al)*nl;/*PASS SHEEN*/ vec3 df=s.dif/PI*nl;/*-*/ /*SHEEN*/if(SHEEN&&s.sa>0.){ float t=max(s.sheen.r,max(s.sheen.g,s.sheen.b)),i=1./s.sa,Ds=(2.+i)*pow(max(1.-nh*nh,0.),.5*i)/(2.*PI),u=1.-t*min(s.se,1.); vec3 w=s.sheen*(Ds/(4.*max(nl+s.nv-nl*s.nv,1e-4))*nl/max(s.se,1.)); f=f*u+w; df=df*u+w; }/*-*/ // cloth (after Estevez and Kulla 2017)
  float p=s.ps*D/(2.*(s.nv+ggxL(s.nv,s.al)))+(1.-s.ps)*s.ds*nl/PI; f*=1.-s.g; p*=1.-s.g; if(COAT&&s.coat>0.){ float D2=ggxD(nh,s.ca),fc=s.coat*(.04+.96*pow(1.-vh,5.)); f=f*(1.-fc)+fc*D2*ggxV(s.nv,nl,s.ca)*nl; /*PASS*/df*=1.-fc;/*-*/ p=p*(1.-s.pc)+s.pc*(1.-s.g)*D2/(2.*(s.nv+ggxL(s.nv,s.ca))); } /*PASS*/if(PASS){ share=clamp(df*(1.-s.g)/max(f,vec3(1e-20)),0.,1.); share=share*s.kd+(1.-share)*s.ks; }/*-*/ return vec4(f,p); }
void main(){
 ivec2 fc=ivec2(gl_FragCoord.xy+uOff); pix=uh(uint(fc.x)+uh(uint(fc.y)+uint(uSeed)*7919u)); vec4 S0=vec4(0.);
 vec3 ro=vec3(0.),rd=vec3(0,0,1),thr=vec3(0.),L=vec3(0.),al=vec3(1.),nr=vec3(0.),no=vec3(0.),nd=vec3(0,0,1),nt=vec3(0.),pend=vec3(0.),sig=vec3(0.); float dep=1.,A=0.,lp=0.,np=0.,tmax=0.; int bn=0,nee=0,nn=0,s=0,ps=0,wk=0,nw=0,nf=0; uint bits=0u,nb=0u,pb=0u; int age=0; bool wall=false; vec3 wa=vec3(1.),fr=vec3(0.); float wm=1.; bool fresh=true,sh=false;
 for(int it=0;it<uMax;it++){
  if(fresh){ if(s>=uSpp)break; ind=uint(uFirst+s); dim=0u; s++; fresh=false; sh=false; vec2 a,b,k0,k1; pairs(uThree-1,k0,k1,a,b); a=vec2(a.x<.5?sqrt(2.*a.x)-1.:1.-sqrt(2.-2.*a.x),a.y<.5?sqrt(2.*a.y)-1.:1.-sqrt(2.-2.*a.y)); if(uStill){ a=vec2(0.); b=vec2(0.); } bool hole=false; vec3 q=vec3(uLens.zw+((vec2(fc)+.5+a)/uRes*2.-1.)*uLens.xy,-1.);
   if(PANO&&uOpt.x>1.5){ if(uOpt.x<2.5)rd=vec3(sin(q.x)*cos(q.y),sin(q.y),-cos(q.x)*cos(q.y)); else { float r=length(q.xy); hole=r>uLens.x; rd=r>1e-6?vec3(q.xy/r*sin(r),-cos(r)):vec3(0,0,-1); } ro=rd*uOpt.y; } else if(uOpt.x>.5){ ro=vec3(q.xy,-uOpt.y); rd=vec3(0,0,-1); } else { vec3 e=vec3(0.); rd=q; if(LENS&&uDof.x>0.){ float r=sqrt(b.x)*uDof.x,t=b.y*2.*PI; e=vec3(cos(t)*r,sin(t)*r,0.); rd=q*uDof.y-e; } ro=e+rd*uOpt.y/-rd.z; rd=normalize(rd); } ro=(uCam*vec4(ro,1.)).xyz; rd=normalize(mat3(uCam)*rd);
   thr=vec3(hole?0.:1.); L=vec3(0.); A=0.; al=vec3(1.); nr=vec3(0.); dep=1.; bn=0; nee=0; lp=0.; sig=vec3(0.); tmax=hole?0.:1e30; ps=0; wk=0; nw=0; bits=uBits; nf=0; wall=false; age=0;/*PASS*/ if(PASS){ part=vec3(1.); under=0; }/*-*/ }
  /*FOG PASS*/if(FOG||PASS)age++;/*-*/ /*FOG*/if(FOG){ if(!wall){ tn=0.; ti=-1; } wall=false; }/*-*/ hT=tmax; if(SKIN&&wk>0)hT=-log(1.-rnd().x)*wm+(0./*FOG*/+tn/*-*/); bool fl=false; /*CATCH*/if(CATCH)alone=uCatch==2&&bn>0;/*-*/ find(ro,rd,sh); if(FLOOR&&!alone&&(!SKIN||wk==0)&&uFloor.z>.5&&rd.y<0.&&hI!=-9){ float t=(uFloor.x-ro.y)/rd.y; if(t>(0./*FOG*/+tn/*-*/)&&t<hT&&length((ro+rd*t).xz-uCentre.xz)<uFloor.y&&(SEE||float(uh(pix+ind*31u+uint(PASS?age:it)))*2.3283064e-10>smoothstep(.3,1.,length((ro+rd*t).xz-uCentre.xz)/uFloor.y))){ hT=t; fl=true; hI=-2; } }
  bool miss=hI==-1,done=false; float hg=0.;
/*lamps*/  vec3 lk=vec3(0.); float lz=0.; // light met directly along a path
  if((SUN||AREA||BALL)&&!sh&&(!SKIN||wk==0)&&bn>0&&nee<2){ float gone=distance(ro,fr),hn=0.,hp=0.,hw=-1.; vec3 hE=vec3(0.); for(int i=0;i<uLightN;i++){ if(i>=uSuns){ vec4 h=lt(i,5); vec3 q=h.xyz-ro; float t=dot(q,rd); q-=rd*t; if(h.w<=0.||t<-sqrt(h.w)||dot(q,q)>h.w)continue; } else if(!miss)continue; vec4 a=lt(i,0),b=lt(i,1),c=lt(i,2); int ty=int(a.x); vec3 E=vec3(0.); float pl=0.,hz=1e30; if(SUN&&ty==0){ if(miss&&a.w<1.&&dot(rd,b.xyz)>a.w){ pl=1./(2.*PI*(1.-a.w)); E=c.rgb*pl; } } else if(a.z>0.){ vec3 q=b.xyz-ro; vec4 u=lt(i,3),v=lt(i,4); vec3 n=cross(u.xyz,v.xyz); if(AREA&&ty==3){ float cs=dot(rd,n); if(cs>0.){ float t=dot(q,n)/cs; vec3 p=rd*t-q; float x=dot(p,u.xyz)/a.z,y=dot(p,v.xyz)/a.w; if(t>(0./*FOG*/+tn/*-*/)&&t<hT&&(b.w>.5?x*x+y*y<1.:max(abs(x),abs(y))<1.)){ E=c.rgb*tail(distance(b.xyz,fr),v.a); /*FOG*/if(FOG)hz=t; /*-*/t+=gone; pl=t*t/(cs*a.z*a.w*(b.w>.5?PI:4.)); } } } else if(BALL){ float t=dot(q,rd),d2=dot(q,q); vec3 k=q-rd*t; if(t>0.&&dot(k,k)<a.z*a.z&&t<hT&&d2>a.z*a.z&&(!FOG||t-sqrt(a.z*a.z-dot(k,k))>tn)){ /*FOG*/if(FOG)hz=t-sqrt(a.z*a.z-dot(k,k)); /*-*/q=b.xyz-fr; float s2=min(a.z*a.z/dot(q,q),.9999); pl=(1.+sqrt(1.-s2))/(2.*PI*s2); E=c.rgb/(PI*a.z*a.z)*tail(distance(b.xyz,fr),v.a); if(ty==2)E*=smoothstep(c.a,max(u.a,c.a+1e-4),dot(rd,n)); } } }
     if(pl>0.&&float(uh(pix+ind*97u+uint(i*7+(PASS?age:it))))*2.3283064e-10*++hn<1.){ hE=E;/*FOG*/ if(FOG)lz=hz;/*-*/ hp=pl; hw=i<uSuns?-a.y:a.y; } }
    if(hn>0.){ float w=nee==0?1.:mis(lp,hp*(hw<0.?-hw:uPick.y*chance(fr,hw))); /*FOG*/if(FOG)lk=hE*hn*w; else /*-*/if(on(bn))L+=pt(cap(thr*hE*hn*w)); } } // where lamps overlap, one is taken by lot and counts for all
/*FOG*/  // through fog and smoke: steps of chance to where the light is next turned aside. Shadows only grow fainter on the way.
  if(FOG&&(!SKIN||wk==0)&&hI!=-9){ float Mx=0.; bool even=true; vec3 dn=vec3(0.); for(int j=0;j<uVolN;j++)if(j==0||((bits>>uint(j))&1u)==1u){ vec4 a=vo(j,0),b=vo(j,1); Mx+=b.w; dn+=a.rgb+b.rgb; if(vo(j,2).w>0.)even=false; }
   vec3 tk=thr; if(Mx>0.){ if(sh&&even)pend*=exp(-dn*(min(hT,1e18)-tn)); else { float t=tn; uint h=uh(pix^uh(ind*7919u+uint(age)*104729u+77u)); bool got=false; tk=vec3(0.); int k=0; for(;k<uTrack;k++){
     h=uh(h+0x9e3779b9u); t-=log(1.-float(h>>8)*5.9604644e-8)/Mx; if(!got&&(t>=lz||t>=hT)){ tk=thr; got=true; } if(t>=hT)break; vec4 S=vec4(0.); vec3 X=vec3(0.),G=vec3(0.); vec3 q=ro+rd*t;
     for(int j=0;j<uVolN;j++)if(j==0||((bits>>uint(j))&1u)==1u){ vec4 a=vo(j,0),b=vo(j,1),c=vo(j,2); vec2 d=vec2(1.); if(SMOKE&&c.w>0.){ vec4 w=vec4(q,1.),z=vo(j,6); vec3 u=vec3(dot(vo(j,3),w),dot(vo(j,4),w),dot(vo(j,5),w))*z.xyz; if(any(lessThan(u,vec3(0.)))||any(greaterThan(u,z.xyz)))continue; u=clamp(u,vec3(.5),z.xyz-.5); u.z+=z.w; d=textureLod(uGrid,u/uGridN,0.).rg*vo(j,7).xy; if(c.w<1.5)d.y=d.x; } S+=vec4(a.rgb*d.x,a.w*lum(a.rgb)*d.x); X+=(a.rgb+b.rgb)*d.x; G+=c.rgb*d.y; }
     vec3 N=max(vec3(Mx)-X,vec3(0.)); if(sh){ pend*=N/Mx; if(max(pend.r,max(pend.g,pend.b))<1e-7){ hI=-9; miss=false; break; } continue; }
     vec3 e=thr*G/Mx; if(on(bn))L+=pt(bn>0?cap(e):e); float ws=dot(thr,S.rgb),wn=dot(thr,N); if(ws+wn<=0.||max(thr.r,max(thr.g,thr.b))<1e-5){ done=true; miss=false; break; }
     h=uh(h+0x9e3779b9u); if((float(h>>8)*5.9604644e-8)*(ws+wn)<ws){ thr*=S.rgb*(ws+wn)/(ws*Mx); hg=S.w/max(lum(S.rgb),1e-20); hT=t; hI=-3; miss=false; fl=false; break; } thr*=N*(ws+wn)/(wn*Mx); }
    if(k>=uTrack){ if(sh)pend=vec3(0.); else { done=true; miss=false; } } if(done&&bn==0)A=1.; } }
   if(lz>0.&&on(bn))L+=pt(cap(tk*lk)); }
/*-*//*lampsend*/  if(SKIN&&wk>0&&miss){ // light wandering about under a skin: it bounces and loses a little each time
   ro+=rd*hT; thr*=wa; vec2 r=rnd(); float z=1.-2.*r.x,q=sqrt(max(0.,1.-z*z)); rd=vec3(q*cos(2.*PI*r.y),q*sin(2.*PI*r.y),z); if(wk>6){ float k=min(1.,max(thr.r,max(thr.g,thr.b))); if(rnd().x>k)done=true; else thr/=k; } if(++wk>90)done=true; if(!done)continue; }
  else if(sh&&(miss||hI==-9)){ if(miss&&on(bn))L+=pend/*PASS*/*fell/*-*/; sh=false; if(dot(nt,nt)<=0.)done=true; else { ro=no; rd=nd; thr=nt; lp=np; nee=nn; wk=nw; tmax=1e30; if(FOG)bits=nb; continue; } }
  else if(!sh&&(!SKIN||wk==0)){ // light met directly along a path
   if(miss){ vec3 e=envTurn(rd); if(bn==0){ if(uOpt.w>.5&&(thr.r>0.||FOG&&tmax>0.)){ if(!PASS||uPart==0||uPart==8)L+=thr*sky(rd); A=1.; } else if(FOG&&tmax>0.)A=1.-dot(thr,vec3(1./3.)); } else if(nee<2&&on(bn))L+=pt(cap(thr*textureLod(uEnv,envUv(e),0.).rgb*uEnvK*(ENV&&nee==1&&uPick.x>0.?mis(lp,cdfPdf(e)*uPick.x):1.))); done=true; }
  }
  if(!done){ // a surface
   vec3 p=ro+rd*hT,ng=vec3(0,1,0),n=ng,T=vec3(0.),lift=vec3(0.); vec2 uv=vec2(0.),uv1=vec2(0.); vec4 col=vec4(1.); int ob=0,kind=0; float ts=1.,gw=0.,eps=max(abs(p.x),max(abs(p.y),abs(p.z)))*2e-6+uFloor.w*4e-6; int id=uFloorM;
   /*FOG*/bool/*-*//*NOT FOG*/const bool/*-*/ fog=FOG/*FOG*/&&hI==-3/*-*/; if(FLOOR&&fl){ col.a=1.-smoothstep(.3,1.,length(p.xz-uCentre.xz)/uFloor.y); /*CATCH*/if(CATCH&&uFloor.z>1.5)kind=2;/*-*/ }
   else if(!fog){ vec4 a=texelFetch(uTris,at(hI*3),0),b=texelFetch(uTris,at(hI*3+1),0),c=texelFetch(uTris,at(hI*3+2),0); ng=normalize(cross(b.xyz,c.xyz)); p=a.xyz+b.xyz*hU+c.xyz*hV; gw=c.w; uvec4 q=texelFetch(uIdx,at(int(a.w)),0); kind=int(q.w); n=vec3(0.); col=vec4(0.); for(int k=0;k<uThree;k++){ int v=int(k==0?q.x:k==1?q.y:q.z)*3; float w=k==0?1.-hU-hV:k==1?hU:hV; uvec4 x=texelFetch(uVerts,at(v),0),y=texelFetch(uVerts,at(v+1),0),z=texelFetch(uVerts,at(v+2),0); vec3 m=unDir(x.w); n+=w*m; if(dot(m,ng)<0.)m=-m; lift-=w*min(0.,dot(p-uintBitsToFloat(x.xyz),m))*m; uv+=w*uintBitsToFloat(y.xy); uv1+=w*uintBitsToFloat(z.xy); if(BUMP&&y.z!=0u){ T+=w*unDir(y.z); ts=unSign(y.z); } col+=w*vec4(uvec4(y.w,y.w>>8,y.w>>16,y.w>>24)&255u)/255.; id=int(z.z); ob=int(z.w); }
    n=normalize(n); if(dot(n,ng)<0.)n=-n; } // lift keeps shadow edges smooth on coarse models (after Hanika 2021)
   Mat m=getMat(id,uv,uv1,col,n,T,ts,ob); bool front=dot(ng,rd)<0.; /*FOG*/if(FOG&&!fog&&m.mode==4){ uint b=1u<<uint(mt(id,14).x); pb=bits; bits=front?bits|b:bits&~b; wall=true; tn=hT; ti=hI; continue; } if(FOG&&!fog&&tn>0.&&hT-tn<eps*8.)bits=pb; /* a wall lying on a surface does not come between */ if(fog){ m.base=vec4(1.); m.emit=vec3(0.); m.metal=0.; m.rough=1.; m.trans=0.; m.coat=0.; m.spec=0.; m.mode=0; m.unlit=false; } /*-*/if(!front){ ng=-ng; n=-n; m.ns=-m.ns; lift=vec3(0.); } vec3 wo=-rd; bool ex=SKIN&&wk>0; if(ex){ if(mt(id,13).z<=0.){ ro=p+rd*eps*2.; if(++wk<=90)continue; thr=vec3(0.); } else if(!front){ ng=-ng; n=-n; } wk=0; wo=n; m.base=vec4(1.); m.metal=0.; m.rough=1.; m.trans=0.; m.coat=0.; m.spec=0.; m.emit=vec3(0.); m.mode=0; m.unlit=false; m.ns=n; } // out again: from here it spreads like chalk
   float g=GLASS?m.trans*(1.-m.metal):0.,op=!SEE?1.:m.mode==1?(m.base.a<m.cut?0.:1.):m.mode>=2?m.base.a:1.;
   if(SEE&&!GLASS)op*=1.-.85*m.trans; // the quick tracer looks straight through glass
   if(SEE&&sh){ vec3 pass=vec3(1.-op); if(GLASS&&g>0.&&uClearG)pass+=op*g*m.base.rgb*(1.-fres(vec3(pow((m.ior-1.)/(m.ior+1.),2.)),abs(dot(m.ns,rd)))); if(GLASS&&!front&&m.dens>0.&&!m.thin)pass*=pow(max(m.atten,vec3(1e-4)),vec3(hT*m.dens)); pend*=pass; if(lum(pend)<1e-6||++ps>24){ pend=vec3(0.); tmax=0.; } else tmax-=hT; ro=p+rd*eps*2.; continue; }
   if(SEE&&op<1.&&(op<=0.||(uStill?.5:rnd().x)>=op)){ ro=p+rd*eps*2.; if(++ps>40)done=true; }
   else {
/*from*/    if(GLASS)thr*=exp(-sig*hT); if(bn==0){ A=1.; al=mix(m.base.rgb,vec3(1.),g); nr=m.ns; dep=hT/(hT+uFloor.w); }
/*HOLD CATCH*/    if((HOLD||CATCH)&&bn==0&&!fog&&(kind==1||CATCH&&(kind==2?uCatch==0:uCatch>0))){ done=true; A=0.; if(CATCH&&kind==2&&uOpt.w>.5){ if(!PASS||uPart==0||uPart==8)L+=thr*sky(rd); A=1.; } } // cut out, or standing in for real ground
    else /*-*/if(BARE&&m.unlit){ if(on(bn))L+=pt(thr*m.base.rgb); done=true; }
    else { if(lum(m.emit)>0.&&nee<2){ vec3 e=thr*m.emit; if(TRI&&nee==1&&gw>0.&&uPick.y>0.){ vec3 z=p-fr; e*=mis(lp,uPick.y*chance(fr,gw-1.)*dot(z,z)/max(abs(dot(ng,rd))*area(hI),1e-12)); } if(on(bn))L+=pt(bn>0?cap(e):e); if(bn==0)al=max(al,min(m.emit,vec3(1.))); }
     if(++bn>uBounces)done=true;
     else { Surf f; float fa=dot(m.ns,wo); f.n=fa>.02?m.ns:normalize(m.ns+wo*(.02-fa)); f.wo=wo; f.ds=1.; f.nv=max(dot(f.n,f.wo),1e-3); f.al=m.rough*m.rough; vec3 f0d=min(pow((m.ior-1.)/(m.ior+1.),2.)*m.specC*m.spec,vec3(1.)); f.f0=mix(f0d,m.base.rgb,m.metal); vec2 ab=envBrdf(f.nv,m.rough); f.ms=1.+f.f0*(1./(ab.x+ab.y)-1.); f.dif=m.base.rgb*(1.-m.metal)*(1.-min(vec3(1.),f.f0*ab.x+ab.y)); f.g=g; f.coat=COAT?m.coat*(1.-g):0.; f.ca=m.coatR*m.coatR; float ls=lum(f.f0*ab.x+ab.y),ld=lum(f.dif); f.ps=clamp(ls/max(ls+ld,1e-6),.1,ld<=1e-5?1.:.9); float ss=!SKIN||ex||fog?0.:mt(id,13).z; /*FOG*/f.fog=fog; f.hg=hg;/*-*/ f.kd=f.ks=1.; float kt=1.; /*PASS*/if(PASS&&bn==1&&uPart>0){ f.kd=fog?(uPart>8?1.:0.):uPart<3?1.:0.; f.ks=uPart==3||uPart==4?1.:0.; kt=uPart==5||uPart==6?1.:0.; }/*-*/ /*SHEEN*/f.sa=0.; f.se=0.; f.sheen=vec3(0.); if(SHEEN&&!fog){ vec4 q=mt(id,15); if(q.a>0.&&max(q.r,max(q.g,q.b))>0.){ f.sheen=q.rgb; f.sa=q.a*q.a; f.se=textureLod(uSheen,vec2(sqrt(f.nv),q.a),0.).r; f.ps=min(f.ps,.6); } }/*-*/ if(SKIN&&ss>0.){ f.ds=0.; f.dif=vec3(0.); } f.pc=f.coat>0.?clamp(f.coat*(.04+.96*pow(1.-f.nv,5.))*2.,.1,.5):0.;
      vec3 org=p+lift+ng*eps,wl=vec3(0,1,0); pend=vec3(0.); float dl=1e30,pl=0.; vec3 E=vec3(0.); bool delta=false,go=false; vec2 k,r,c,r1; pairs(g<1.?uThree+1:uThree-1,k,r,c,r1);
      if(g<1.){ // send a feeler to one light
       if(ENV&&k.x<uPick.x){ int lo=0,hi=int(uCdfN.y)-1; for(;lo<hi;){ int q=(lo+hi)>>1; if(texelFetch(uCdf,ivec2(q,int(uCdfN.y)),0).r<=r.y)lo=q+1; else hi=q; } int y=lo; lo=0; hi=int(uCdfN.x)-1; for(;lo<hi;){ int q=(lo+hi)>>1; if(texelFetch(uCdf,ivec2(q,y),0).r<=r.x)lo=q+1; else hi=q; } vec2 u=(vec2(lo,y)+fract(r*vec2(4099.,8191.)+k.y))/uCdfN; float a=(u.x-.5)*2.*PI,t=u.y*PI; wl=envBack(vec3(sin(a)*sin(t),cos(t),-cos(a)*sin(t))); E=textureLod(uEnv,u,0.).rgb*uEnvK; pl=texelFetch(uCdf,ivec2(lo,y),0).g/(2.*PI*PI*max(sin(t),1e-4))*uPick.x; }
       else { float q=0.; bool tri=false; int t=0; if(k.x<uPick.x+uPick.y){ t=choose(org,k.y,q,tri); q*=uPick.y; } else if(SUN){ float c=uPick.x+uPick.y; for(int j=0;j<uSuns;j++){ float w=lt(j,0).y; if(w<=0.)continue; t=j; q=w; c+=w; if(k.x<c)break; } } pl=q;
        if(TRI&&tri){ vec4 a=texelFetch(uTris,at(t*3),0),b=texelFetch(uTris,at(t*3+1),0),c=texelFetch(uTris,at(t*3+2),0); float sr=sqrt(r.x); vec2 w=vec2(sr*(1.-r.y),r.y*sr); vec3 z=a.xyz+b.xyz*w.x+c.xyz*w.y-org; float d=length(z); wl=z/d; dl=d*.9999-eps*2.; uvec4 ix=texelFetch(uIdx,at(int(a.w)),0); vec2 tu=vec2(0.); int mi=0,mo=0; for(int j=0;j<uThree;j++){ int v=int(j==0?ix.x:j==1?ix.y:ix.z)*3; tu+=(j==0?1.-w.x-w.y:j==1?w.x:w.y)*uintBitsToFloat(texelFetch(uVerts,at(v+1),0).xy); uvec4 y=texelFetch(uVerts,at(v+2),0); mi=int(y.z); mo=int(y.w); } E=mt(mi,1).rgb; vec4 tx=mt(mi,10); if(tx.x>=0.)E*=textureLod(uTexC,vec3(uvFix(tx,uvAt(mi,mo,tu,uTexN.x),uTexN.x),tx.x),0.).rgb; pl*=d*d*2./max(abs(dot(cross(b.xyz,c.xyz),wl)),1e-12); }
        else if((SUN||AREA||BALL)&&q>0.){ int i=t; vec4 a=lt(i,0),b=lt(i,1),e=lt(i,2),u=lt(i,3),v=lt(i,4); int ty=int(a.x); vec3 z=b.xyz-org,ln=cross(u.xyz,v.xyz); E=e.rgb*tail(length(z),v.a); if(AREA&&ty==3){ vec2 q=r*2.-1.; if(b.w>.5){ float h=sqrt(r.x),t=r.y*2.*PI; q=h*vec2(cos(t),sin(t)); } z+=u.xyz*q.x*a.z+v.xyz*q.y*a.w; float d=length(z); wl=z/d; dl=d-eps*2.; float cs=dot(wl,ln); pl=cs>0.?pl*d*d/(cs*a.z*a.w*(b.w>.5?PI:4.)):0.; }
         else if(SUN||BALL){ float cm,s2; vec3 ax; if(SUN&&(!BALL||ty==0)){ ax=b.xyz; cm=a.w; delta=cm>=1.; s2=1.-cm*cm; if(!delta)E/=2.*PI*(1.-cm); } else { float d=max(length(z),a.z*1.001+1e-9); ax=z/d; dl=max(0.,d-a.z-eps*2.); delta=a.z<=0.; E/=delta?d*d:PI*a.z*a.z; s2=min(a.z*a.z/(d*d),.9999); cm=sqrt(1.-s2); } wl=ax; if(!delta){ float om=s2/(1.+cm),ct=1.-r.x*om,sn=sqrt(max(0.,1.-ct*ct)),t=r.y*2.*PI; vec3 x,y; frame(ax,x,y); wl=normalize(x*cos(t)*sn+y*sin(t)*sn+ax*ct); pl/=2.*PI*om; } }
         if(BALL&&ty==2)E*=smoothstep(e.a,max(u.a,e.a+1e-4),dot(wl,ln)); if(v.a<0.)dl=0.; } }
       }
      // where the path goes next
      r=r1; nt=vec3(0.); np=0.; nn=1; nw=0; no=org; if(FOG)nb=bits; fr=org; bool gl=GLASS&&c.x<g,ct1=false; float al2=f.al,cy=c.y; if(!gl&&COAT){ if(cy<f.pc){ al2=f.ca; ct1=true; } else cy=(cy-f.pc)/(1.-f.pc); } vec3 X,Y,h,wi; frame(f.n,X,Y); { vec3 q=normalize(vec3(al2*dot(f.wo,X),al2*dot(f.wo,Y),f.nv)); float t=2.*PI*r.x,z=(1.-r.y)*(1.+q.z)-q.z,sn=sqrt(clamp(1.-z*z,0.,1.)); vec3 e=vec3(sn*cos(t),sn*sin(t),z)+q; e=normalize(vec3(al2*e.xy,max(e.z,1e-6))); h=X*e.x+Y*e.y+f.n*e.z; } // visible facets (after Dupuy and Benyoub 2023)
/*FOG*/      if(FOG&&fog){ float z=abs(hg)<1e-3?1.-2.*r.x:0.,q=(1.-hg*hg)/(1.-hg+2.*hg*r.x); if(abs(hg)>=1e-3)z=clamp((1.+hg*hg-q*q)/(2.*hg),-1.,1.); q=sqrt(max(0.,1.-z*z)); frame(rd,X,Y); wi=X*cos(2.*PI*r.y)*q+Y*sin(2.*PI*r.y)*q+rd*z; go=true; }
      else /*-*/if(GLASS&&gl){ float et=m.thin||front?1./m.ior:m.ior,co=clamp(dot(f.wo,h),0.,1.),k=1.-et*et*(1.-co*co),F=1.; if(k>0.){ float t=sqrt(k),e=1./et,a=(co-e*t)/(co+e*t),b=(t-e*co)/(t+e*co); F=min(1.,.5*(a*a+b*b)*m.spec); } nn=nee>0&&uClearG?2:0; if(cy<F){ wi=reflect(rd,h); if(dot(wi,ng)>0.)nt=thr*(k>0.?m.specC:vec3(1.)); nn=0; } else if(m.thin){ wi=reflect(rd,h); wi=m.rough<.05?rd:normalize(wi-2.*dot(wi,ng)*ng); if(dot(wi,ng)<0.)nt=thr*m.base.rgb; no=p-ng*eps*2.; } else { wi=normalize(et*rd+(et*co-sqrt(k))*h); if(dot(wi,ng)<0.)nt=thr*sqrt(m.base.rgb); sig=front&&m.dens>0.?-log(max(m.atten,vec3(1e-4)))*m.dens:vec3(0.); no=p-ng*eps*2.; } float nl=abs(dot(f.n,wi)); nt*=2.*nl/max(1e-6,nl+ggxL(nl,al2)); }
      else if(SKIN&&ss>0.&&!ct1&&cy>=f.ps){ float q=sqrt(r.x),t=2.*PI*r.y; vec3 A=m.base.rgb; wi=-normalize(X*q*cos(t)+Y*q*sin(t)+f.n*sqrt(max(0.,1.-r.x))); if(dot(wi,ng)<0.)nt=thr*(1.-m.metal)*(1.-min(vec3(1.),f.f0*ab.x+ab.y))/((1.-f.ps)*(1.-f.pc)); no=p-ng*eps*2.; nw=1; wm=ss; wa=1.-exp(-5.09406*A+2.61188*A*A-4.31805*A*A*A); }
      else { if(COAT&&ct1||cy<f.ps)wi=reflect(-wo,h); else { float q=sqrt(r.x),t=2.*PI*r.y; wi=normalize(X*q*cos(t)+Y*q*sin(t)+f.n*sqrt(max(0.,1.-r.x))); } go=dot(wi,ng)>0.; }
      /*PASS*/if(PASS){ fell=part; if(bn==1){ part=vec3(GLASS&&gl?kt:nw>0?f.kd:0.); under=nw>0?1:0; } }/*-*/
      for(int j=0;j<uThree-1;j++)if(j==0?pl>0.&&(fog||dot(wl,ng)>0.):go){ vec4 b=bounceOf(f,j==0?wl:wi); if(b.a>0.){ if(j==0){ pend=thr*b.rgb*E/pl*(delta?1.:mis(pl,b.a)); if(bn>1)pend=cap(pend);/*PASS*/ else if(PASS)fell=share;/*-*/ } else { nt=thr*b.rgb/b.a; np=b.a;/*PASS*/ if(PASS&&bn==1)part=share;/*-*/ } } } // both answers from one copy of the sum
      /*FOG*/if(fog&&++nf>uFogB)bn=uBounces;/*-*/ // the next thing met is the last
      nd=wi; if(bn>3){ float q=clamp(max(nt.r,max(nt.g,nt.b)),.05,1.); if(rnd().x>q)nt=vec3(0.); else nt/=q; }
      if(lum(pend)>1e-7){ sh=true; ps=0; ro=org; rd=wl; tmax=dl; } else if(dot(nt,nt)<=0.)done=true; else { ro=no; rd=nd; thr=nt; lp=np; nee=nn; wk=nw; tmax=1e30; }
     } }/*to*/ } }
  if(done){ /*CATCH*/if(CATCH&&uCatch>0&&bn==0){ L=vec3(0.); A=0.; }/*-*/ if(any(isnan(L))||any(isinf(L)))L=vec3(0.); /*sum*/S0+=vec4(L,A);/*end*/ fresh=true; } }
 if(!fresh){ /*sum*/S0+=vec4(L,A);/*end*/ }
 o=S0; }`;
// the same rays, stopped at the first surface: its colour, or which way it faces and how far off it is. The grain cleaner steers by these.
const GUIDE_FS = TRACE_FS.replace(/\/\*from\*\/[^]*?\/\*to\*\//, 'al=mix(m.base.rgb,vec3(1.),g); if(!m.unlit)al=max(al,min(m.emit,vec3(1.))); nr=m.ns; dep=hT/(hT+uFloor.w); if(uWhat==2)nr=vec3(uOpt.x>1.5?length(p-uCam[3].xyz):dot(p-uCam[3].xyz,-uCam[2].xyz),fl?0:ob+1,fl?0:id+1); if(PASS&&uWhat>3){ float v=clamp(abs(dot(m.ns,wo)),1e-3,1.); vec2 ab=envBrdf(v,m.rough); vec3 f0=mix(min(pow((m.ior-1.)/(m.ior+1.),2.)*m.specC*m.spec,vec3(1.)),m.base.rgb,m.metal),Fe=min(vec3(1.),f0*ab.x+ab.y); al=m.unlit||(HOLD&&kind==1)?vec3(0.):uWhat==4?m.base.rgb*(1.-m.metal)*(1.-Fe)*(1.-g):uWhat==5?(f0*ab.x+ab.y)*(1.+f0*(1./(ab.x+ab.y)-1.))*(1.-g)+m.coat*(1.-g)*(.04+.96*pow(1.-v,5.)):m.base.rgb*g; } done=true;').replace(/\/\*sum\*\/.*?\/\*end\*\//g, 'S0+=uWhat==0?vec4(al,1.):uWhat==1?vec4(nr,dep):uWhat==2?vec4(nr,dep<1.?1.:0.):dep<1.?vec4(al,1.):vec4(0.);').replace(/\/\*lamps\*\/[^]*?\/\*lampsend\*\//, '');
// takes grain out of a rough picture: widening blurs that stop at edges, and do less as the picture settles
// Samples go into two piles. Where the piles disagree is grain, not detail, so that is how much each place may be smoothed.
const CLEAN0_FS = FULLFRAG(`uniform sampler2D uS,uS2,uA,uN; uniform vec4 uCount; float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
void main(){ ivec2 p=ivec2(gl_FragCoord.xy),z=textureSize(uS,0)-1; float n=uCount.x+uCount.y; vec3 a=texelFetch(uA,p,0).rgb/uCount.z+.05,c=(texelFetch(uS,p,0).rgb+texelFetch(uS2,p,0).rgb)/n/a; float v=0.; if(uCount.y>0.){ float w=0.; for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ ivec2 k=clamp(p+ivec2(x,y),ivec2(0),z); vec3 b=texelFetch(uA,k,0).rgb/uCount.z+.05; float d=lum((texelFetch(uS,k,0).rgb/uCount.x-texelFetch(uS2,k,0).rgb/uCount.y)/b),g=exp(-float(x*x+y*y)*.35); v+=g*min(d*d,16.); w+=g; } v/=w*(1./uCount.x+1./uCount.y)*n; }
 if(n<12.){ float m=0.,q=0.,w=0.; vec3 r=texelFetch(uN,p,0).xyz; for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ ivec2 k=clamp(p+ivec2(x,y),ivec2(0),z); vec3 e=texelFetch(uN,k,0).xyz; float g=dot(r,e)>=.8*dot(r,r)?1.:0.,t=lum((texelFetch(uS,k,0).rgb+texelFetch(uS2,k,0).rgb)/n/(texelFetch(uA,k,0).rgb/uCount.z+.05)); m+=t*g; q+=t*t*g; w+=g; } m/=max(w,1.); v=max(v,max(0.,q/max(w,1.)-m*m)); } o=vec4(c,v); }`);
const CLEAN_FS = FULLFRAG(`uniform sampler2D uC,uN; uniform float uCount,uK; uniform int uStep; float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
void main(){ ivec2 p=ivec2(gl_FragCoord.xy),z=textureSize(uC,0); vec4 c=texelFetch(uC,p,0),n=texelFetch(uN,p,0)/uCount; float nl=length(n.xyz),l=lum(c.rgb),va=0.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)va+=(x==0?2.:1.)*(y==0?2.:1.)*texelFetch(uC,clamp(p+ivec2(x,y),ivec2(0),z-1),0).a; float sd=uK*sqrt(va/16.)+1e-5,w=1.,gz=max(abs(dFdx(n.w)),abs(dFdy(n.w))); vec4 s=c;
 for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ if(x==0&&y==0)continue; ivec2 q=p+ivec2(x,y)*uStep; if(any(lessThan(q,ivec2(0)))||any(greaterThanEqual(q,z)))continue; vec4 d=texelFetch(uC,q,0),m=texelFetch(uN,q,0)/uCount; float k=(x==0?.375:abs(x)==1?.25:.0625)*(y==0?.375:abs(y)==1?.25:.0625)/.140625,ml=length(m.xyz),a=nl<.05||ml<.05?(abs(nl-ml)<.05?1.:0.):pow(max(0.,dot(n.xyz,m.xyz)/(nl*ml)),64.),b=exp(-abs(m.w-n.w)/(.004+gz*float(uStep)*length(vec2(x,y)))),e=exp(-abs(lum(d.rgb)-l)/sd); k*=a*b*e; s+=vec4(d.rgb*k,d.a*k*k); w+=k; } o=vec4(s.rgb/w,s.a/(w*w)); }`);
const SHOW_FS = FULLFRAG(VIEW + `uniform sampler2D uX1,uX2; uniform bool uCaught; uniform sampler2D uS,uS2,uA,uC; uniform vec4 uCount; uniform float uClean; uniform vec4 uBack; void main(){ ivec2 p=ivec2(gl_FragCoord.xy); vec4 s=(texelFetch(uS,p,0)+texelFetch(uS2,p,0))/(uCount.x+uCount.y); vec3 c=s.rgb; if(uClean>0.)c=mix(c,texelFetch(uC,p,0).rgb*(texelFetch(uA,p,0).rgb/uCount.z+.05),uClean); float a=clamp(s.a,0.,1.); if(uCaught){ vec4 w=texelFetch(uX1,p,0),q=texelFetch(uX2,p,0); vec3 l=vec3(.2126,.7152,.0722); float k=dot(q.rgb,l),d=k>0.?(w.a/(uCount.x+uCount.y))*(1.-clamp(dot(w.rgb,l)/k,0.,1.)):0.; if(a>.999)c*=1.-d; a=min(a+d,1.); } if(uBack.a>.5){ c+=uBack.rgb*(1.-a); a=1.; } o=uView==4?vec4(c,a):vec4(look(c/max(a,1e-4))*a,a); }`);
// The same finish with bloom and grading in it. These are programs of their own, so a picture that asks for neither is drawn exactly as before.
const MORE = VIEW.replace('vec3 look(vec3 c){', 'vec3 plain(vec3 c){') + `
uniform bool uGrade; uniform sampler2D uGlow; uniform vec3 uTone,uTint; uniform vec4 uSpot; uniform float uGlowK; float aura=0.; // a page lays pictures over each other in display colours, so a glow on a clear background needs more cover than it has light
vec4 bloom(vec4 c){ if(uGlowK<=0.)return c; vec3 b=texture(uGlow,uSpot.xy+vUv*uSpot.zw).rgb*uGlowK; float g=min(1.,max(b.r,max(b.g,b.b))*uExp),k=1.-c.a; aura=k*(pow(g,1./2.2)-g); return vec4(c.rgb+b,c.a+k*g); }
vec3 look(vec3 c){ if(!uGrade||uView==4)return plain(c); c=max(c,vec3(0.))*uExp*uTint; c=.18*pow(max(c,vec3(1e-6))/.18,vec3(uTone.x)); c=max(mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,uTone.y),vec3(0.)); c*=1.-uTone.z*smoothstep(.25,1.05,length((uSpot.xy+vUv*uSpot.zw)*2.-1.)*.7071); return plain(c/uExp); }
`;
const put1 = (s, a, b) => { if (!s.includes(a)) throw Error('A shader has changed: ' + a); return s.replace(a, () => b); };
const JOIN2_FS = put1(put1(put1(JOIN_FS, VIEW, MORE + 'uniform sampler2D uP;'), ' c=c+(1.-c.a)*bg; vec3 r=', ' { vec4 p=texture(uP,vUv); c=p+(1.-p.a)*c; } c=bloom(c+(1.-c.a)*bg); vec3 r='), ' o=vec4(r*c.a,c.a); }', ' c.a=min(1.,c.a+aura); o=vec4(r*c.a,c.a); }'); // uP: particles, which go in front of soft corners and behind nothing
const GRADE_FS = FULLFRAG(MORE + `uniform sampler2D uC; void main(){ vec4 c=bloom(texelFetch(uC,ivec2(gl_FragCoord.xy),0)); vec3 r=look(c.rgb/max(c.a,1e-4)); c.a=min(1.,c.a+aura); o=vec4(r*c.a,c.a); }`);
// Spreading light. Step 0 keeps what is brighter than the threshold, 1 goes to half the size (13 looks), 2 comes back up (9 looks). After Jimenez, "Next generation post processing in Call of Duty", 2014.
const GLOW_FS = FULLFRAG(`uniform sampler2D uC; uniform vec2 uE,uBox; uniform vec3 uCut; uniform int uStep;
vec3 at(float x,float y){ vec3 c=texture(uC,clamp(vUv*uBox+vec2(x,y)*uE,vec2(0.),uBox-uE*.5)).rgb; if(uStep==0){ if(!(c.r>=0.&&c.g>=0.&&c.b>=0.))return vec3(0.); float l=max(c.r,max(c.g,c.b))*uCut.y,k=uCut.x*.2,s=clamp(l-uCut.x+k,0.,2.*k); s=s*s/(4.*k+1e-5); c*=max(s,l-uCut.x)/max(l,1e-5)*min(1.,uCut.z/max(l,1e-5)); } return c; }
void main(){ if(uStep==0){ o=vec4((at(-.5,-.5)+at(.5,-.5)+at(-.5,.5)+at(.5,.5))*.25,1.); return; }
 if(uStep==1){ vec3 c=at(0.,0.)*.125+(at(-1.,-1.)+at(1.,-1.)+at(-1.,1.)+at(1.,1.))*.125+(at(-2.,-2.)+at(2.,-2.)+at(-2.,2.)+at(2.,2.))*.03125+(at(0.,-2.)+at(-2.,0.)+at(2.,0.)+at(0.,2.))*.0625; o=vec4(c,1.); return; }
 o=vec4((at(0.,0.)*4.+(at(-1.,0.)+at(1.,0.)+at(0.,-1.)+at(0.,1.))*2.+at(-1.,-1.)+at(1.,-1.)+at(-1.,1.)+at(1.,1.))/16.*uCut.x,1.); }`);
// Particles. Each is three texels: where it began and when, how it set off and how long it lives, and four numbers of its own. Where it is now follows from those, so any moment can be drawn without the ones before it.
const MOTE_VS = HEAD + `layout(location=7) in uint aI; uniform sampler2D uD; uniform mat4 uVP,uAt; uniform vec4 uEye; uniform vec3 uX,uY,uFwd,uPull; uniform float uNow,uDrag,uStretch,uSpin,uWander,uVary; uniform int uFirst,uCap,uColN,uSizeN; uniform bool uSorted; uniform vec4 uCols[8]; uniform float uSizes[8]; out vec2 vUv; out vec4 vC; out float vZ;
void main(){ gl_Position=vec4(2.,2.,2.,1.); vUv=vec2(0.); vC=vec4(0.); vZ=0.; int i=uSorted?int(aI):(uFirst+gl_InstanceID)%uCap; ivec2 q=ivec2((i&511)*3,i>>9); vec4 a=texelFetch(uD,q,0),b=texelFetch(uD,q+ivec2(1,0),0),r=texelFetch(uD,q+ivec2(2,0),0);
 float t=uNow-a.w; if(t<0.||t>=b.w)return; float f=uDrag<1e-3?t:(1.-exp(-uDrag*t))/uDrag,h=uDrag<1e-3?t*t*.5:(t-f)/uDrag; vec3 p=a.xyz+b.xyz*f+uPull*h,v=b.xyz*(1.-uDrag*f)+uPull*f; vec2 w=r.zw*6.2831853,s=2.1*t*(.7+.6*r.wz); p+=uWander*vec3(sin(w.x+s.x)-sin(w.x),0.,sin(w.y+s.y)-sin(w.y));
 float l=t/b.w,k=l*float(uColN-1); int j=min(int(k),7); vC=mix(uCols[j],uCols[min(j+1,uColN-1)],k-float(j)); k=l*float(uSizeN-1); j=min(int(k),7); float z=mix(uSizes[j],uSizes[min(j+1,uSizeN-1)],k-float(j))*(1.-uVary*r.x); if(z<=0.||vC.a<=0.)return;
 p=(uAt*vec4(p,1.)).xyz; v=mat3(uAt)*v; vZ=dot(p-uEye.xyz,uFwd); if(uEye.w>.5){ if(vZ<=0.)return; vC.a*=clamp(vZ/z-.25,0.,1.); }
 vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1); vUv=vec2(c.x,1.-c.y); c-=.5; vec2 e; if(uStretch>0.){ vec2 d=vec2(dot(v,uX),dot(v,uY)); float n=length(d); d=n<1e-6?vec2(0.,1.):d/n; e=vec2(d.y,-d.x)*c.x*z+d*c.y*(z+n*uStretch); } else { float g=uSpin!=0.?r.y*6.2831853+uSpin*(r.w*2.-1.)*t:0.; vec2 d=vec2(cos(g),sin(g)); e=z*vec2(d.x*c.x-d.y*c.y,d.y*c.x+d.x*c.y); }
 vec4 P=uVP*vec4(p+uX*e.x+uY*e.y,1.); P.z=clamp(P.z,-P.w,P.w); gl_Position=P; }`; // the near and far edges fit the model, and particles may be outside them
const MOTE_FS = HEAD + VIEW + `in vec2 vUv; in vec4 vC; in float vZ; out vec4 o; uniform sampler2D uC,uGeo; uniform bool uPic,uInk,uAdd,uClear; uniform float uSoft;
void main(){ vec4 c=vC; if(uPic)c*=texture(uC,vUv); else { vec2 p=vUv*2.-1.; float d=1.-dot(p,p); if(d<=0.)discard; c.a*=d*d; }
 if(uSoft>0.){ float g=abs(texelFetch(uGeo,ivec2(gl_FragCoord.xy),0).w),k=g-vZ; if(g>0.&&k>-.1*uSoft)c.a*=clamp(k/uSoft,0.,1.); } // further behind than that, it is seen through glass
 vec3 l=uInk?look(c.rgb):c.rgb; l*=c.a; o=vec4(l,uAdd?(uClear?min(1.,max(l.r,max(l.g,l.b))):0.):c.a); }`;
// Bones: a corner at rest in, the same corner bent out, in the form of the list everything is drawn from.
const BEND_VS = HEAD + UNPACK + `layout(location=0) in vec3 aP; layout(location=1) in uint aN; layout(location=2) in vec2 aU; layout(location=3) in uint aT; layout(location=4) in uint aC; layout(location=5) in vec2 aV; layout(location=6) in uvec4 aJ; layout(location=7) in vec4 aW; uniform sampler2D uBones; uniform int uFrom,uCount,uMatNo,uObjNo; uniform float uTurned;
out vec3 oP; flat out uint oN; out vec2 oU; flat out uint oT,oC; out vec2 oV; flat out uint oM,oO;
uint packDir(vec3 v,float s){ v/=max(abs(v.x)+abs(v.y)+abs(v.z),1e-30); vec2 e=v.xy; if(v.z<0.)e=(1.-abs(v.yx))*vec2(v.x<0.?-1.:1.,v.y<0.?-1.:1.); ivec2 q=ivec2(round(e*32767.)); return uint(q.x&65535)|uint((q.y&65534)|(s<0.?1:0))<<16; }
void bone(int j,float w,inout vec4 a,inout vec4 b,inout vec4 c){ int i=uFrom+j; ivec2 q=ivec2(i%341*3,i/341); a+=w*texelFetch(uBones,q,0); b+=w*texelFetch(uBones,q+ivec2(1,0),0); c+=w*texelFetch(uBones,q+ivec2(2,0),0); }
void main(){ vec4 a=vec4(0.),b=a,c=a; float s=0.; for(int i=0;i<4;i++){ int j=int(aJ[i]); if(aW[i]>0.&&j<uCount){ s+=aW[i]; bone(j+1,aW[i],a,b,c); } } if(s>0.){ a/=s; b/=s; c/=s; } else bone(0,1.,a,b,c);
 vec4 p=vec4(aP,1.); oP=vec3(dot(a,p),dot(b,p),dot(c,p)); vec3 n=unDir(aN); oN=packDir(uTurned*vec3(dot(cross(b.xyz,c.xyz),n),dot(cross(c.xyz,a.xyz),n),dot(cross(a.xyz,b.xyz),n)),1.); if(aT==0u)oT=0u; else { vec3 t=unDir(aT); oT=packDir(vec3(dot(a.xyz,t),dot(b.xyz,t),dot(c.xyz,t)),uTurned*unSign(aT)); }
 oU=aU; oV=aV; oC=aC; oM=uint(uMatNo); oO=uint(uObjNo); gl_Position=vec4(0.); }`;
const NONE_FS = HEAD + 'void main(){}';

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
    const gl = this.gl, q = this.start(name); if (!q.u) { if (!q.p) this.launch(q); this.settle(q); } else gl.useProgram(q.p); return q;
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

// ---- worlds and lamps, made in code
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const boxes = [[[-.75, .55, .55], .52, .34, [1, .97, .92], 7], [[.95, .22, .15], .18, .62, [.82, .9, 1], 5], [[.1, .35, -1], .7, .16, [.9, .95, 1], 4], [[0, 1, .05], .6, .6, [1, 1, 1], 2.6]].map(([d, w, h, c, k]) => { const n = V.norm(d), x = V.norm(V.cross(Math.abs(n[1]) > .9 ? [0, 0, 1] : [0, 1, 0], n)), y = V.cross(n, x); return { n, x, y, w, h, c, k }; });
const SKIES = {
  studio(d) { let c = mix3([.07, .07, .08], [.30, .31, .33], smooth(-.6, .9, d[1])); for (const b of boxes) { const z = V.dot(d, b.n); if (z < .1) continue; const x = Math.abs(V.dot(d, b.x) / z) / b.w, y = Math.abs(V.dot(d, b.y) / z) / b.h, k = (1 - smooth(.86, 1, x)) * (1 - smooth(.86, 1, y)) * b.k * .7; c = [c[0] + b.c[0] * k, c[1] + b.c[1] * k, c[2] + b.c[2] * k]; } return c; },
  sky(d) { const y = d[1]; if (y < 0) return mix3([.42, .41, .38], [.20, .19, .17], smooth(0, .35, -y)); return mix3([.95, 1.0, 1.05], [.20, .42, .85], Math.pow(smooth(-.05, .9, y), .55)); },
  kitchen(d) { // the room of the doughnut render test: a barred window on the left, a strip light, warm lamps far off, seen from the middle of the table
    const o = [0, 3, 0], panel = (c, w, h, up, aim) => { const n = V.norm(V.sub(aim, c)), x = V.norm(V.cross(up, n)), y = V.cross(n, x), k = V.dot(d, n); if (k > -1e-4) return null; const t = V.dot(V.sub(c, o), n) / k; if (t < 0) return null; const p = V.sub(V.add(o, V.mul(d, t)), c), q = [V.dot(p, x) / w, V.dot(p, y) / h]; return Math.abs(q[0]) > 1 || Math.abs(q[1]) > 1 ? null : q; };
    let q = panel([-12.1, 85.5, -46.2], 9, 52, [.25, 1, 0], [0, 3, 0]); if (q) { const e = (1 - smooth(.8, 1, Math.abs(q[0]))) * (1 - smooth(.93, 1, Math.abs(q[1]))) * 13 * (.75 + .25 * Math.exp(-q[0] * q[0] * 3)); return [1.08 * e, e, .88 * e]; }
    q = panel([-104, 70, -58], 50, 46, [0, 1, 0], [0, 8, 0]); if (q) { const y = q[1] * .5 + .5, bar = smooth(.04, .055, Math.abs(q[0])) * smooth(.045, .062, Math.abs(Math.abs(q[1] - .02) - .34)) * (1 - smooth(.965, 1, Math.abs(q[0]))) * (1 - smooth(.955, 1, Math.abs(q[1]))), g = smooth(.20, .32, y + .05 * Math.sin(q[0] * 7) + .03 * Math.sin(q[0] * 17 + 2)), k = bar * 21 * (.82 + .18 * Math.sin(q[0] * 1.7 + 1)) * (.2 + .8 * g), s = mix3([1.06, 1, .93], [.80, .93, 1.12], smooth(.25, 1, y)), f = mix3([.8, .95, .7], [1, 1, 1], g); return s.map((v, i) => v * f[i] * k + .05); }
    const lo = [-170, -76, -210], hi = [190, 165, 190], T = d.map((v, i) => Math.abs(v) < 1e-9 ? 1e9 : ((v > 0 ? hi[i] : lo[i]) - o[i]) / v), t = Math.min(...T), p = V.add(o, V.mul(d, t)), r = V.sub(p, [-104, 70, -58]), g = 1 / (1 + V.dot(r, r) / 9000), rnd = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); }; let c;
    if (t === T[1]) c = d[1] > 0 ? V.mul([.50, .49, .47], .25 + 1.6 * g) : V.mul([.13, .09, .06], .3 + 1.2 * g);
    else { c = V.mul([.40, .39, .37], (.20 + 1.35 * g) * (.55 + .7 * smooth(-70, 150, p[1])));
      if (t === T[2] && d[2] < 0) { c = [c[0] * .62, c[1] * .72, c[2] * .74]; const sh = p[0] > 20 && p[0] < 150, yy = (p[1] + 20) / 34, fy = yy - Math.floor(yy); if (sh && yy > 0 && yy < 3.1 && fy < .1) c = V.mul(c, .35); const k = rnd(Math.floor(p[0] / 9), Math.floor(yy)); if (sh && yy > 0 && yy < 3 && fy > .12 && fy < .35 + .45 * k && k > .35) c = [.32, .20, .12].map((v, i) => v * (.4 + k) * (.3 + 1.6 * g) * (k > .7 ? [.6, 1.2, 1.4][i] : 1)); for (let i = 0; i < 3; i++) { const l = Math.hypot(p[0] + 40 - i * 62, p[1] - 34 - 7 * (i % 2)), a = 5.5 * (1 - smooth(5.5, 6.5, l)), b = .10 * Math.exp(-l * l / 900); c = [c[0] + a + b, c[1] + .55 * a + .6 * b, c[2] + .22 * a + .3 * b]; } }
      if (t === T[0] && d[0] > 0) { const e = (1 - smooth(70, 95, Math.abs(p[2] + 5))) * (1 - smooth(55, 75, Math.abs(p[1] - 45))) * 1.5; c = [c[0] + e, c[1] + .97 * e, c[2] + .92 * e]; } if (t === T[2] && d[2] > 0) c = [c[0] * 1.15, c[1] * 1.08, c[2]]; }
    return V.mul(c, 1.05); },
  sunset(d) { const y = d[1], w = Math.pow(Math.max(0, V.dot(d, V.norm([.6, .1, -.8]))), 5); if (y < 0) return mix3([.24, .16, .15], [.07, .06, .07], smooth(0, .3, -y)); const c = mix3([1.0, .45, .22], [.10, .13, .30], Math.pow(smooth(0, .8, y), .5)); return [c[0] + 1.6 * w, c[1] + .65 * w, c[2] + .18 * w]; }
};
// A painted cloudscape: high sheets that run away to the horizon and a bank of heaped clouds along it, in a few flat tones with a dithered edge.
// It is an ordinary world picture, so it lights the model as well and every style can draw it. w: cover, storm, night (0 to 1), sun (towards it), drift (seconds of wind), top and horizon (linear colours).
const cloudsOf = w => { const n = (v, d) => clamp(isFinite(v) && v != null ? +v : d, 0, 1), col = (v, d) => Array.isArray(v) && v.length >= 3 && v.every(isFinite) ? v.slice(0, 3).map(x => clamp(x, 0, 100)) : d, sun = Array.isArray(w.sun) && w.sun.length >= 3 && w.sun.every(isFinite) && V.len(w.sun) > 1e-6 ? V.norm(w.sun) : V.norm([.5, .8, .42]), night = n(w.night, 0), warm = Math.max(0, 1 - Math.abs(sun[1]) / .42) * (1 - night); return { skyDip: clamp(Number.isFinite(w.skyDip) ? w.skyDip : 0, 0, 45), cover: n(w.cover, .45), storm: n(w.storm, 0), night, sun, warm, drift: isFinite(w.drift) ? +w.drift || 0 : 0, top: col(w.top, mix3(mix3([.20, .42, .85], [.13, .20, .46], warm), [.004, .007, .020], night)), horizon: col(w.horizon, mix3(mix3([.85, .92, 1], [1, .50, .26], warm), [.012, .018, .040], night)) }; };
// The same equations run in either context. Keep the noise tile local
// to the painter and send only the normalised settings across to it.
function cloudKernel(clamp, mix3) {
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  let puffs = null; // a tile of noise that repeats without a seam: the first number is billowy and detailed, the second broad and soft
  function puffTile() {
    if (puffs) return puffs; const N = 128, a = new Float32Array(N * N * 2); let s = 7; const rnd = () => { s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0; let v = s; v = Math.imul(v ^ v >>> 13, 3266489917); return ((v ^ v >>> 16) >>> 0) / 4294967296; };
    const layer = n => { const g = Float32Array.from({ length: n * n }, rnd); return (x, y) => { x *= n / N; y *= n / N; const i = x | 0, j = y | 0, i1 = (i + 1) % n, j1 = (j + 1) % n; let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (g[j * n + i] * (1 - u) + g[j * n + i1] * u) * (1 - v) + (g[j1 * n + i] * (1 - u) + g[j1 * n + i1] * u) * v; }; }, L = [5, 10, 20, 40].map(layer), W = [.5, .27, .15, .08];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let r = 0, g = 0; for (let k = 0; k < 4; k++) { const v = L[k](x, y); r += W[k] * (k ? 1 - Math.abs(v * 2 - 1) : v); if (k < 2) g += v * (k ? .3 : .7); } a[(y * N + x) * 2] = clamp((r - .12) * 1.294, 0, 1); a[(y * N + x) * 2 + 1] = clamp((g - .1) * 1.255, 0, 1); } return puffs = a;
  }
  function cloudPicture(w) {
    const { skyDip, cover, storm, night, sun, warm, drift, top, horizon } = w, N = puffTile(), W = 1024, H = 512, a = new Float32Array(W * H * 4), show = c => c.map(v => Math.pow(v, 1 / 2.2)), T = show(top), Z = show(horizon), grey = [.27, .30, .34].map(v => v * (1 - .97 * night)), edge = mix3(horizon, grey, storm * .8), BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + .5) / 16);
    const puff = (u, v, k) => { u = (u - Math.floor(u)) * 128 - .5; v = (v - Math.floor(v)) * 128 - .5; const i = Math.floor(u), j = Math.floor(v), x = u - i, y = v - j, i0 = i & 127, i1 = i + 1 & 127, j0 = (j & 127) * 128, j1 = (j + 1 & 127) * 128; return (N[(j0 + i0) * 2 + k] * (1 - x) + N[(j0 + i1) * 2 + k] * x) * (1 - y) + (N[(j1 + i0) * 2 + k] * (1 - x) + N[(j1 + i1) * 2 + k] * x) * y; };
    const ax = drift * .00042, ay = drift * .00013, bx = drift * .00005, sheet = (x, y) => puff(x * .045 + ax, y * .045 + ay, 0) * .62 + puff(x * .13 + ax * 1.7 + .37, y * .13 + ay * 1.7 + .37, 0) * .26 + puff(x * .41 + ax * 2.3 + .11, y * .41 + ay * 2.3 + .11, 0) * .12;
    // The bank is on a drum round the world. Every count across it is whole, so it meets itself behind without a seam.
    const bank = (x, y) => { const h = y * 2.3; return puff(x * .5 + bx, .2, 1) * 1.25 + (puff(x * 2 + bx * 2, h * .5, 0) * .7 + puff(x * 5 + bx * 3, h * 1.3, 0) * .3) * .55 - h * 1.15; };
    const white = mix3([1, .99, .96], [1, .80, .62], warm), shade = mix3([T[0] * .55 + .26, T[1] * .55 + .25, T[2] * .55 + .33], [Z[0] * .62, Z[1] * .50, Z[2] * .62], warm), dim = 1 - .2 * warm, foot = .50 + .34 * (1 - cover), cut = .69 - .36 * cover - storm * .26, low = mix3([.42, .41, .38], [.20, .19, .17], .5), gloom = (1 - .985 * night) * (1 - .55 * storm);
    // Over a globe the visible horizon falls below the tangent plane.
    // Move the cloud bands with it, keeping the sun at its true elevation.
    const dip = skyDip * Math.PI / 180;
    // Share the azimuth between rows and the horizon colour between
    // columns. Keep doubles until the final write to the texture.
    const sx = new Float64Array(W), sz = new Float64Array(W), c = [0, 0, 0];
    for (let x = 0; x < W; x++) {
      const g = ((x + .5) / W - .5) * 2 * Math.PI;
      sx[x] = Math.sin(g); sz[x] = -Math.cos(g);
    }
    for (let y = 0; y < H; y++) {
      const t = (y + .5) / H * Math.PI, s = Math.sin(t), elevation = Math.cos(t);
      const dy = dip ? Math.cos(t - dip * s) : elevation;
      if (dy < 0) {
        const k = smooth(0, .12, -dy), lowRow = edge.map((v,i) => v * (1 - k) + low[i] * gloom * k);
        for (let x = 0, o = y * W * 4; x < W; x++, o += 4) {
          a[o] = lowRow[0]; a[o+1] = lowRow[1]; a[o+2] = lowRow[2]; a[o+3] = 1;
        }
        continue;
      }
      let row = mix3(horizon, top, Math.pow(smooth(-.05, .9, dy), dip ? .37 : .55));
      if (storm) row = mix3(row, grey, storm * .8);
      for (let x = 0; x < W; x++) {
      const dx = sx[x] * s, dz = sz[x] * s, o = (y * W + x) * 4; a[o + 3] = 1;
      const toSun = Math.max(0, dx * sun[0] + elevation * sun[1] + dz * sun[2]);
      const halo = toSun ? Math.pow(toSun, 24) : 0;
      const k = night < 1 && toSun ? (Math.pow(toSun, 600) * 6 + halo * .25) * (1 - night) * (1 - storm) : 0;
      for (let i = 0; i < 3; i++) c[i] = row[i] + white[i] * k;
      if (dy > .004) { const b = BAYER[(y & 3) * 4 + (x & 3)], px = dx / (dy + .05) * 2, pz = dz / (dy + .05) * 2, n = sheet(px, pz), az = Math.atan2(dx, dz) / Math.PI, m = bank(az, dy); let far = smooth(.02, .16, dy), layer = (n - cut) / .08 * (far + (smooth(.004, .07, dy) - far) * storm), on = dip ? layer > 0 : layer > b, lit = 0;
        const bankLayer = (m - foot) / .05 * smooth(.004, .035, dy);
        const coverage = dip ? smooth(0, 1, Math.max(bankLayer, layer)) : 1;
        if (dip ? bankLayer > Math.max(0, layer) : bankLayer > b) { on = true; lit = clamp(.36 + (m - bank(az - Math.sign(sun[0] * dz - sun[2] * dx) * .012, dy + .035)) * 2.6, 0, 1); far = smooth(0, .22, dy) * .7 + .3; } else if (on) lit = clamp(.62 + (n - sheet(px + sun[0] * 1.1, pz + sun[2] * 1.1)) * 3.4 - Math.max(0, n - cut) * 1.5, 0, 1);
        if (on) { lit *= 1 - .55 * storm; if (!dip) lit = Math.floor(lit * 4 + b) / 4; const glow = halo * .22 * (1 - night), haze = coverage * smooth(0, .075, dy) * (.55 + .45 * far); for (let i = 0; i < 3; i++) { let v = shade[i] + (white[i] - shade[i]) * lit + white[i] * glow; const lid = ([.36, .39, .45][i] + [.42, .42, .40][i] * lit) * dim; v += (lid - v) * storm * .9; v += (T[i] * 1.3 + [.030, .036, .055][i] + lit * .055 - v) * night; c[i] += (Math.pow(clamp(v, 0, 1.2), 2.2) - c[i]) * haze; } } }
      a[o] = c[0]; a[o + 1] = c[1]; a[o + 2] = c[2]; } } return { w: W, h: H, a };
  }
  // what the shaders need to know about a world: where its light is strongest, and its soft overall colour
  function worldTables(p) {
    const W = Math.min(256, p.w), H = Math.min(128, p.h), L = new Float64Array(W * H), sh = Array.from({ length: 9 }, () => [0, 0, 0]); let area = 0, mean = [0, 0, 0];
    const sx = new Float64Array(p.w), sz = new Float64Array(p.w);
    for (let x = 0; x < p.w; x++) {
      const angle = ((x + .5) / p.w - .5) * 2 * Math.PI;
      sx[x] = Math.sin(angle); sz[x] = -Math.cos(angle);
    }
    for (let y = 0; y < p.h; y++) { const t = (y + .5) / p.h * Math.PI, s = Math.sin(t), c = Math.cos(t), dw = s * 2 * Math.PI * Math.PI / p.w / p.h, by = Math.min(H - 1, Math.floor((y + .5) * H / p.h)); for (let x = 0; x < p.w; x++) { const o = (y * p.w + x) * 4, r = p.a[o], g = p.a[o + 1], b = p.a[o + 2], X = sx[x] * s, Y = c, Z = sz[x] * s; L[by * W + Math.min(W - 1, Math.floor((x + .5) * W / p.w))] += (r * .2126 + g * .7152 + b * .0722) * s; area += dw; const B = [1, Y, Z, X, X * Y, Y * Z, 3 * Z * Z - 1, X * Z, X * X - Y * Y]; for (let i = 0; i < 9; i++) { const k = B[i] * dw; sh[i][0] += r * k; sh[i][1] += g * k; sh[i][2] += b * k; } mean[0] += r * dw; mean[1] += g * dw; mean[2] += b * dw; } }
    const K = [.282095, .488603, .488603, .488603, 1.092548, 1.092548, .315392, 1.092548, .546274], A = [1, 2 / 3, 2 / 3, 2 / 3, .25, .25, .25, .25, .25], SH = new Float32Array(27); sh.forEach((c, i) => c.forEach((v, j) => SH[i * 3 + j] = v * K[i] * K[i] * A[i]));
    const T = new Float32Array(W * (H + 1) * 4), rows = new Float64Array(H); let all = 0; for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) rows[y] += L[y * W + x]; all += rows[y]; }
    const flatY = all <= 0; let run = 0; for (let y = 0; y < H; y++) { const sy = flatY ? Math.sin((y + .5) / H * Math.PI) : 0; let r = 0; const tot = flatY ? sy * W : rows[y]; for (let x = 0; x < W; x++) { const v = flatY ? sy : L[y * W + x]; r += v; const o = (y * W + x) * 4; T[o] = tot > 0 ? r / tot : (x + 1) / W; T[o + 1] = flatY ? sy * Math.PI / 2 : v / all * W * H; } run += flatY ? sy : rows[y]; T[(H * W + y) * 4] = run; } for (let y = 0; y < H; y++) T[(H * W + y) * 4] /= run || 1;
    return { W, H, T, SH, mean: mean.map(v => v / 4 / Math.PI) };
  }
  return { cloudPicture, worldTables };
}
const { cloudPicture, worldTables } = cloudKernel(clamp, mix3);

function skyWorker() {
  const code = `const {cloudPicture, worldTables} = (${cloudKernel})(${clamp}, ${mix3});
    self.onmessage = ({data}) => {
      const p = cloudPicture(data), t = worldTables(p);
      self.postMessage({p, t}, [p.a.buffer, t.T.buffer, t.SH.buffer]);
    };`;
  const url = URL.createObjectURL(new Blob([code], {type:'text/javascript'}));
  try { return new Worker(url, {name:'Fuse clouds'}); }
  finally { URL.revokeObjectURL(url); }
}
const WORLDS = ['studio', 'sky', 'sunset', 'kitchen', 'colour', 'equirect', 'clouds'];
// what makes one world picture different from another
const picId = v => v.id == null ? v.data : 'id:' + v.id; // a picture with a name is known by it, so another copy of its dots is not worked through again
const worldId = w => w.type === 'equirect' ? picId(w) : w.type === 'clouds' ? 'clouds' + JSON.stringify(cloudsOf(w)) : w.type;
const dotsIn = v => v && v.data && v.width > 0 && v.height > 0 && [3, 4].includes(v.data.length / v.width / v.height);
function checkWorld(w) { // said when a world is chosen, not when it is drawn
  if (w.flame != null) {
    const { position, seconds = 0, size = 1 } = w.flame;
    if (!Array.isArray(position) || position.length !== 3 || ![0,1,2].every(i => Number.isFinite(position[i]) && Math.abs(position[i]) <= 1e7) ||
        !Number.isFinite(seconds) || seconds < 0 || seconds > 1e7 || !Number.isFinite(size) || size < .01 || size > 100)
      throw new FuseError('unsupported', 'A flame needs a base position, a non-negative clock and a size from .01 to 100.');
  }
  if (w.mist != null) {
    const { height, radius, density, seconds = 0, colour } = w.mist;
    const within = (v, max) => Number.isFinite(v) && v >= 0 && v <= max;
    if (!within(height, 200) || !within(radius, 2000) || !within(density, .5) || !Number.isFinite(seconds) ||
        !Array.isArray(colour) || colour.length !== 3 || ![0, 1, 2].every(i => within(colour[i], 1e6)))
      throw new FuseError('unsupported', 'Mist needs height, radius, density, a linear RGB colour and a finite clock.');
  }
  if (w.skyDip != null && !(Number.isFinite(w.skyDip) && w.skyDip >= 0 && w.skyDip <= 45)) throw new FuseError('unsupported', 'Cloud horizon dip goes from 0 to 45 degrees.');
  if (w.shafts != null && !(Number.isFinite(w.shafts) && w.shafts >= 0 && w.shafts <= 1)) throw new FuseError('unsupported', 'Sun shafts go from 0 to 1.');
  if (w.shadowRadius != null && !(Number.isFinite(w.shadowRadius) && w.shadowRadius >= 0 && w.shadowRadius <= 200)) throw new FuseError('unsupported', 'Shadow radius goes from 0 to 200 metres.');
  if (!WORLDS.includes(w.type)) throw new FuseError('unsupported', `There is no world called ${w.type}.`); if (w.type === 'equirect' && !dotsIn(w)) throw new FuseError('unsupported', 'An equirect world needs width, height and data, with three or four numbers for each dot.');
  if (w.backgroundStrength != null && !(w.backgroundStrength >= 0 && w.backgroundStrength < 1e9)) throw new FuseError('unsupported', 'backgroundStrength is a number, 0 or above.'); if (w.backgroundBlur != null && !(w.backgroundBlur >= 0 && w.backgroundBlur <= 1)) throw new FuseError('unsupported', 'backgroundBlur goes from 0 to 1.'); return w;
}
const worldColour = w => w.type === 'colour' ? w.colour || [.05, .05, .05] : w.colour || [1, 1, 1];
const skyOf = w => [...V.mul(worldColour(w), w.backgroundStrength ?? w.strength ?? 1).slice(0, 3), (w.backgroundBlur || 0) * .5];
function worldPicture(w) {
  if (w.type === 'clouds') return cloudPicture(cloudsOf(w));
  if (w.type === 'equirect') { const n = w.width * w.height, k = w.data.length / n, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) { for (let j = 0; j < 3; j++) a[i * 4 + j] = clamp(w.data[i * k + j] || 0, 0, 60000); a[i * 4 + 3] = 1; } return { w: w.width, h: w.height, a }; }
  if (w.type === 'colour') { const a = new Float32Array(16 * 8 * 4); for (let i = 0; i < 128; i++) a.set([1, 1, 1, 1], i * 4); return { w: 16, h: 8, a }; }
  const f = SKIES[w.type] || SKIES.studio, W = 768, H = 384, a = new Float32Array(W * H * 4); for (let y = 0; y < H; y++) { const t = (y + .5) / H * Math.PI, s = Math.sin(t), c = Math.cos(t); for (let x = 0; x < W; x++) { const p = ((x + .5) / W - .5) * 2 * Math.PI, v = f([Math.sin(p) * s, c, -Math.cos(p) * s]), o = (y * W + x) * 4; a[o] = v[0]; a[o + 1] = v[1]; a[o + 2] = v[2]; a[o + 3] = 1; } } return { w: W, h: H, a };
}
// lamps become five rows each: kind, chance, size | place or direction | colour | two axes. They shine along their own -Z.
const KINDS = { sun: 0, point: 1, spot: 2, area: 3 };
const checkLight = l => { if (l.range != null && !(l.range > 0)) throw new FuseError('unsupported', 'The range of a light is in metres, above 0.'); return l; };
function plainLight(l) {
  checkLight(l); let m = l.matrix; const at = l.position || (m ? [m[12], m[13], m[14]] : [0, 0, 0]); if (!m) { const d = l.direction || (l.target ? V.sub(l.target, at) : [0, -1, 0]); m = M.look([0, 0, 0], d); } const x = V.norm([m[0], m[1], m[2]]), y = V.norm([m[4], m[5], m[6]]); let z = V.norm([m[8], m[9], m[10]]); if (V.dot(V.cross(x, y), z) < 0) for (let i = 0; i < 3; i++) x[i] = -x[i];
  const c = l.colour || [1, 1, 1], ty = KINDS[l.type]; if (ty == null) throw new FuseError('unsupported', `There is no light called ${l.type}.`); const o = { type: ty, at, x, y, z, shadow: l.shadow !== false, range: l.type === 'sun' ? 1e30 : Math.min(l.range ?? 1e30, 1e30), a: 0, b: 0, disc: 0, outer: -1, inner: -1, rgb: c };
  if (ty === 0) { const w = l.angle ?? .009; o.a = 0; o.b = w > 1e-4 ? Math.cos(Math.min(w, 3.1) / 2) : 1; o.rgb = V.mul(c, l.strength ?? 1); }
  else if (ty === 3) { const w = Math.max(1e-5, l.width ?? l.size ?? 1), h = Math.max(1e-5, l.height ?? w); o.a = w / 2; o.b = h / 2; o.disc = l.shape === 'disc' ? 1 : 0; const A = w * h * (o.disc ? Math.PI / 4 : 1); o.rgb = V.mul(c, l.radiance ?? (l.power ?? 10) / (Math.PI * A)); o.size = Math.sqrt(A / Math.PI); }
  else { o.a = l.radius || 0; o.rgb = V.mul(c, l.intensity ?? (l.power ?? 10) / (4 * Math.PI)); if (ty === 2) { const k = Math.cos(Math.min(3.1, l.angle ?? .8) / 2); o.outer = k; o.inner = k + (1 - k) * clamp(l.blend ?? .15, 0, 1); } } return o;
}
// The last number of the two axes is the range, below zero where there is no shadow.
// one row a lamp, six texels; the last is a ball round it, for a quick miss. mark: a sun's chance, or the way to a lamp through the light tree
const lampPower = l => lum(l.rgb) * (l.type === 3 ? l.a * l.b * (l.disc ? Math.PI : 4) : 1), lampReach = l => l.type === 3 ? l.a * l.a + l.b * l.b : l.a * l.a;
function lightTable(list, mark) { const T = new Float32Array(Math.max(1, list.length) * 24); list.forEach((l, i) => T.set([l.type, mark[i] || 0, l.a, l.b, ...(l.type === 0 ? l.z : l.at), l.disc, ...l.rgb, l.outer, ...l.x, l.inner, ...l.y, l.shadow ? l.range : -l.range, ...l.at, l.type === 0 ? 0 : lampReach(l)], i * 24)); return T; }
// a tree over glowing things, so a surface mostly feels for the ones that are strong and near.
// Three texels a branch: middle and squared reach of each side, then both powers and both next steps (below zero: -1 - thing). way: the turnings that lead to each thing, lowest bit first.
function lightTree(C, R, W) {
  const n = W.length, MOST = 22, id = Uint32Array.from({ length: n }, (_, i) => i), way = new Uint32Array(n), nodes = new Float32Array(Math.max(1, n - 1) * 12), B = 16; let used = 0;
  const box = (a, b) => { const q = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30]; let w = 0; for (let i = a; i < b; i++) { const t = id[i], r = Math.sqrt(R[t]); w += W[t]; for (let k = 0; k < 3; k++) { const v = C[t * 3 + k]; if (v - r < q[k]) q[k] = v - r; if (v + r > q[k + 3]) q[k + 3] = v + r; } } const c = [0, 1, 2].map(k => (q[k] + q[k + 3]) / 2); return { c, r: b - a === 1 ? R[id[a]] : ((q[3] - q[0]) ** 2 + (q[4] - q[1]) ** 2 + (q[5] - q[2]) ** 2) / 4, w }; };
  const all = n ? box(0, n) : { c: [0, 0, 0], r: 0, w: 0 }, next = (a, b, o) => b - a === 1 ? -1 - id[a] : (work.push([a, b, o]), o.at = used++), work = []; const put = (at, k, q, r) => { nodes.set([...q.c, q.r], at * 12 + k * 4); nodes[at * 12 + 8 + k] = q.w; nodes[at * 12 + 10 + k] = r; };
  if (n === 1) put(0, 0, all, -1); if (n > 1) next(0, n, { depth: 0, way: 0 });
  while (work.length) {
    const [a, b, o] = work.pop(), lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; for (let i = a; i < b; i++) for (let k = 0; k < 3; k++) { const v = C[id[i] * 3 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } const ax = [0, 1, 2].reduce((m, k) => hi[k] - lo[k] > hi[m] - lo[m] ? k : m, 0), wide = hi[ax] - lo[ax], most = 2 ** (MOST - o.depth - 1); let mid = -1;
    if (wide > 0 && b - a > 2) { // the split that keeps bright things in small balls
      const cnt = new Float64Array(B), w = new Float64Array(B), q = Array.from({ length: B }, () => [1e30, 1e30, 1e30, -1e30, -1e30, -1e30]), bin = t => Math.min(B - 1, Math.floor((C[t * 3 + ax] - lo[ax]) / wide * B)); for (let i = a; i < b; i++) { const t = id[i], z = bin(t); cnt[z]++; w[z] += W[t]; for (let k = 0; k < 3; k++) { const v = C[t * 3 + k]; q[z][k] = Math.min(q[z][k], v); q[z][k + 3] = Math.max(q[z][k + 3], v); } }
      const side = d => { const out = [], g = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30]; let sw = 0, sc = 0; for (let i = d > 0 ? 0 : B - 1; i >= 0 && i < B; i += d) { sw += w[i]; sc += cnt[i]; for (let k = 0; k < 3; k++) { g[k] = Math.min(g[k], q[i][k]); g[k + 3] = Math.max(g[k + 3], q[i][k + 3]); } out[i] = [sc, sc ? sw * ((g[3] - g[0]) ** 2 + (g[4] - g[1]) ** 2 + (g[5] - g[2]) ** 2) : 0]; } return out; }, L = side(1), H = side(-1); let best = Infinity, cut = -1; for (let i = 0; i < B - 1; i++) if (L[i][0] && H[i + 1][0] && L[i][0] <= most && H[i + 1][0] <= most && L[i][1] + H[i + 1][1] < best) { best = L[i][1] + H[i + 1][1]; cut = i; }
      if (cut >= 0) { let x = a, y = b - 1; while (x <= y) if (bin(id[x]) <= cut) x++; else { const t = id[x]; id[x] = id[y]; id[y--] = t; } mid = x; } }
    if (mid <= a || mid >= b) { id.subarray(a, b).sort((x, y) => C[x * 3 + ax] - C[y * 3 + ax]); mid = (a + b) >> 1; }
    [[a, mid], [mid, b]].forEach(([x, y], k) => { const c = { depth: o.depth + 1, way: o.way + (k ? 2 ** o.depth : 0) }; if (y - x === 1) way[id[x]] = c.way; put(o.at, k, box(x, y), next(x, y, c)); });
  }
  return { nodes, way, n, c: all.c, r: all.r, w: all.w };
}
// lamps on one side of the first branch, glowing triangles on the other
function joinTrees(A, B) { const a = Math.max(0, A.n > 1 ? A.n - 1 : A.n), b = Math.max(0, B.n > 1 ? B.n - 1 : B.n), T = new Float32Array((1 + a + b) * 12); T.set([...A.c, A.r, ...B.c, B.r, A.w, B.w, 1, 1 + a]); const add = (t, n, o) => { T.set(t.nodes.subarray(0, n * 12), o * 12); for (let i = o; i < o + n; i++) for (const k of [10, 11]) if (T[i * 12 + k] >= 0) T[i * 12 + k] += o; }; add(A, a, 1); add(B, b, 1 + a); return T; }
const strengthAt = (l, c, R) => { const k = lum(l.rgb); if (l.type === 0) return k; const d2 = Math.max(V.dot(V.sub(l.at, c), V.sub(l.at, c)), R * R * .25); return l.type === 3 ? k * l.a * l.b * (l.disc ? Math.PI : 4) / d2 : k / d2; };
function rig(world, b) { const C = b.centre, R = b.radius; if (world.type === 'studio') { const d = V.norm([-.62, .95, .72]), p = V.add(C, V.mul(d, R * 3.2)); return [{ type: 'area', position: p, target: C, width: R * 2.2, height: R * 2.2, radiance: 2.9 * (world.strength ?? 1), colour: [1, .97, .93] }]; } if (world.type === 'kitchen') return [{ type: 'sun', direction: [104, -67, 58], strength: 4.5 * (world.strength ?? 1), colour: [.94, .97, 1], angle: .03, stand: true }]; if (world.type === 'sky') return [{ type: 'sun', direction: [-.5, -.8, -.42], strength: 3.4 * (world.strength ?? 1), colour: [1, .95, .86], angle: .02 }]; if (world.type === 'sunset') return [{ type: 'sun', direction: [-.6, -.32, .8], strength: 3 * (world.strength ?? 1), colour: [1, .58, .30], angle: .035 }]; if (world.type === 'clouds') { const k = cloudsOf(world), up = k.sun[1] > 0 ? smooth(0, .12, k.sun[1]) : 0; return [{ type: 'sun', direction: V.mul(k.sun, -1), strength: 3.4 * (world.strength ?? 1) * up * (1 - .97 * k.night) * (1 - .85 * k.storm), colour: mix3([1, .95, .86], [1, .62, .36], k.warm), angle: .02 }]; } return []; }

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

// ---- fog, and volumes inside closed meshes or boxes of dots. Row 0 of the table is the world's fog; each material with a volume has a row of its own.
const three = (v, d = 0) => Array.isArray(v) && v.length === 3 ? v.map(x => Number.isFinite(+x) ? Math.max(0, +x) : d) : [d, d, d];
const volumeOf = v => v && typeof v === 'object' ? { scatter: three(v.scatter), absorb: three(v.absorb), emission: three(v.emission), anisotropy: clamp(+v.anisotropy || 0, -.99, .99) } : null;
const thick = v => !!v && [...v.scatter, ...v.absorb, ...v.emission].some(x => x > 0);
// a material that is only a volume: rays pass straight through its surface
const volumeMaterial = (v, name) => ({ ...MATERIAL(), name: name || 'Volume', colour: [1, 1, 1, 0], alphaMode: 'BLEND', volume: v });
// a box of dots: how thick the volume is at each place, and if wanted how brightly it glows
function gridOf(g, data, glow) {
  const n = (g.size || []).map(Math.round), all = n[0] * n[1] * n[2], ok = d => d && d.length === all; if (n.length !== 3 || !n.every(v => v >= 1 && v <= 2048) || !ok(data) || glow && !ok(glow)) throw bad('A volume in this file has the wrong number of dots.');
  const top = d => { let m = 0; if (d) for (let i = 0; i < all; i++) if (d[i] > m) m = d[i]; return m; }, whole = d => d instanceof Uint8Array || d instanceof Uint8ClampedArray, small = whole(data) && (!glow || whole(glow)); return { size: n, data, glow: glow || null, small, tops: [top(data) / (whole(data) ? 255 : 1), top(glow) / (whole(glow) ? 255 : 1)], matrix: Array.isArray(g.matrix) && g.matrix.length === 16 ? g.matrix.map(Number) : M.id() };
}
// the box round the dots, wound so it faces outwards
function gridBox(m) { const pos = new Float32Array(24); for (let i = 0; i < 8; i++) pos.set(M.point(m, [i & 1, i >> 1 & 1, i >> 2]), i * 3); return { pos, nrm: null, tan: null, uv: null, uv1: null, col: null, joints: null, weights: null, targets: [], idx: Uint32Array.from([0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]) }; }
// how much a closed mesh holds; below zero means it faces inwards
function holds(pos, idx) { let v = 0; for (let i = 0; i < idx.length; i += 3) { const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3; v += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) + pos[a + 1] * (pos[b + 2] * pos[c] - pos[b] * pos[c + 2]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]); } return v; }
const outward = p => { if (holds(p.pos, p.idx) < 0) for (let i = 0; i < p.idx.length; i += 3) { const t = p.idx[i + 1]; p.idx[i + 1] = p.idx[i + 2]; p.idx[i + 2] = t; } };
// which volumes a place is inside, one bit each: count the walls met going one way
function insideOf(flat, P) {
  const D = V.norm([.5377, .7351, .4129]), { f, idx } = flat; let bits = 0; for (const it of flat.items) { const j = flat.materials[it.material].slot; if (!j) continue; let n = 0; for (let i = it.i; i < it.i + it.count; i += 3) { const [a, b, c] = [0, 1, 2].map(k => { const o = idx[i + k] * STRIDE; return [f[o], f[o + 1], f[o + 2]]; }), e = V.sub(b, a), g = V.sub(c, a), h = V.cross(D, g), t = V.dot(e, h); if (!t) continue; const q = V.sub(P, a), u = V.dot(q, h) / t; if (u < 0 || u > 1) continue; const w = V.cross(q, e), v = V.dot(D, w) / t; if (v < 0 || u + v > 1 || V.dot(g, w) / t <= 0) continue; n += t > 0 ? -1 : 1; } if (n > 0) bits |= 1 << j; } return bits >>> 0;
}
// eight texels a row: light turned aside and which way it leans, light lost and the most there can be, glow and kind, three rows from the world to the box, where its dots are, their scale
function volumeTable(flat, fog, size) {
  const rows = [fog || volumeOf({}), ...flat.volumes.map(m => m.volume)], T = new Float32Array(rows.length * 32), R = flat.bounds.radius; rows.forEach((v, j) => {
    const g = j && flat.volumes[j - 1].grid, top = g ? g.tops[0] : 1, lit = g && g.glow ? g.tops[1] : top, glows = v.emission.some(x => x > 0) && lit > 0, most = Math.max(...v.scatter.map((x, k) => x + v.absorb[k])) * top, m = !g ? M.id() : M.inv(M.mul(flat.world[flat.volumes[j - 1].node] || M.id(), g.matrix));
    T.set([...v.scatter, v.anisotropy, ...v.absorb, glows ? Math.max(most, 3 / R) : most, ...v.emission, g ? g.glow ? 2 : 1 : 0, m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14], ...(g ? [...g.size, g.at] : [1, 1, 1, 0]), ...(g ? g.scale : [1, 1]), 0, 0], j * 32); }); void size; return { T, n: rows.length };
}
// every box of dots goes in one block, one behind another
function packGrids(list, max) {
  const size = [1, 1, 0]; for (const g of list) { g.at = size[2]; size[0] = Math.max(size[0], g.size[0]); size[1] = Math.max(size[1], g.size[1]); size[2] += g.size[2]; } if (size.some(v => v > max)) throw new FuseError('too-big', 'The smoke in this scene has too many dots for this graphics card.');
  const small = list.every(g => g.small), out = small ? new Uint8Array(size[0] * size[1] * size[2] * 2) : new Float32Array(size[0] * size[1] * size[2] * 2); for (const g of list) { g.scale = small ? [1, 1] : g.tops.map(t => t || 1); const k = [g.data, g.glow].map((d, i) => small ? 1 : (d instanceof Float32Array || d instanceof Float64Array ? 1 : 1 / 255) / g.scale[i]); let n = 0; for (let z = 0; z < g.size[2]; z++) for (let y = 0; y < g.size[1]; y++) { let o = (((g.at + z) * size[1] + y) * size[0]) * 2; for (let x = 0; x < g.size[0]; x++, n++, o += 2) { out[o] = Math.max(0, g.data[n] || 0) * k[0]; if (g.glow) out[o + 1] = Math.max(0, g.glow[n] || 0) * k[1]; } } }
  return { size, small, data: out };
}
// the share of light a cloth surface sends back, all directions together, by how steeply it is seen
function clothBack(nv, r) { const i = 1 / Math.max(1e-3, r * r), so = Math.sqrt(1 - nv * nv), N = 40; let s = 0; for (let a = 0; a < N; a++) { const e = (a + .5) / N, nl = e * e, sl = Math.sqrt(1 - nl * nl); for (let b = 0; b < N; b++) { const p = (b + .5) / N * Math.PI, x = so + sl * Math.cos(p), y = sl * Math.sin(p), z = nv + nl; s += (2 + i) * Math.pow(Math.max(0, 1 - z * z / (x * x + y * y + z * z)), i / 2) / (4 * (nl + nv - nl * nv)) * nl * 2 * e; } } return s / N / N; }

// ---- the engine
const MODES = ['wireframe', 'solid', 'preview', 'rendered', 'stylised'], VIEWS = ['natural', 'filmic', 'standard', 'raw', 'photo', 'aces'], viewNo = v => v === 'photo' ? 5 : v === 'aces' ? 6 : Math.max(0, VIEWS.indexOf(v));
const PRESETS = { quick: { resolution: .5, samples: 16 }, normal: { resolution: 1, samples: 128 }, good: { resolution: 1, samples: 512 }, best: { resolution: 1, samples: 2000 } };
const DEFAULTS = { resolution: 1, renderScale: 1, sharpStill: true, samples: 256, bounces: 6, volumeBounces: 64, clamp: 10, denoise: true, clearGlassShadows: true, exposure: 0, view: 'natural', look: { bloom: 0, threshold: 1, radius: .5, contrast: 1, saturation: 1, temperature: 0, tint: 0, vignette: 0 }, grid: false, backdrop: null, transparent: false, steady: false, cull: true, farShadows: 0, shadows: null, floor: false, wire: { colour: [.82, .85, .9], hidden: false, width: 1 }, solid: { colour: 'material', single: [.75, .75, .77], cavity: true, light: 'studio' }, stylised: { rows: 270, levels: 16, dither: 1, outline: 1, style: 'pixel', cel: { bands: 3, soft: 0, shadow: .55, line: 2, lineColour: [.05, .04, .08], creases: 1, rim: .25, fade: 0, hull: 0, flat: 0, pop: 0, hatch: 0, dots: 0, shadowColour: [.58, .69, 1] }, handheld: { rows: 144, palette: 'green', dither: 1, contrast: 1.2, outline: 1 }, console: { rows: 240, snap: 1, affine: 1, texels: 256, levels: 32, dither: 1, outline: 0, fog: 0, fogColour: null } } };
const mergeOptions = (a, b) => { const o = { ...a }; for (const k in b || {}) if (k in DEFAULTS && b[k] !== undefined) o[k] = a[k] && typeof a[k] === 'object' && !Array.isArray(a[k]) && b[k] && typeof b[k] === 'object' && k !== 'floor' && k !== 'backdrop' ? { ...a[k], ...b[k] } : b[k]; if (b && b.stylised && a.stylised) for (const k of ['cel', 'handheld', 'console']) o.stylised[k] = { ...a.stylised[k], ...b.stylised[k] }; return o; };
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

// light sorted by what the first surface did with it, and the colour that goes with each
const LIGHT = { diffuseDirect: [1, 'diffuseColour'], diffuseIndirect: [2, 'diffuseColour'], glossyDirect: [3, 'glossyColour'], glossyIndirect: [4, 'glossyColour'], transmissionDirect: [5, 'transmissionColour'], transmissionIndirect: [6, 'transmissionColour'], emission: [7], environment: [8], volumeDirect: [9], volumeIndirect: [10] };

// Work to leave out when frames run long, a step at a time. It never steps back by itself, so nothing flickers; reset() starts again.
// slow: milliseconds that count as long, wait: how many frames each step is judged by; one hitch among them does not count for much.
const ladder = ({ steps = 3, slow = 22, wait = 90 } = {}) => { let step = 0, sum = 0, n = 0; return { get step() { return step; }, frame(ms) { if (!(ms >= 0)) return step; sum += Math.min(ms, 60); if (++n >= wait) { if (sum / n > slow && step < steps) step++; sum = n = 0; } return step; }, reset() { step = n = sum = 0; } }; };
// Is a box in view? Six edges from a camera's matrix; pad widens the four sides, so a list made now still does when the view has turned a little.
const edgesOf = (m, pad = 0) => { const row = i => [m[i], m[i + 4], m[i + 8], m[i + 12]], w = row(3), W = w.map(v => v * (1 + pad)), P = []; [0, 1].forEach(i => { const r = row(i); P.push(W.map((v, k) => v + r[k]), W.map((v, k) => v - r[k])); }); const z = row(2); P.push(w.map((v, k) => v + z[k]), w.map((v, k) => v - z[k])); return (lo, hi) => { for (const p of P) if (p[0] * (p[0] > 0 ? hi[0] : lo[0]) + p[1] * (p[1] > 0 ? hi[1] : lo[1]) + p[2] * (p[2] > 0 ? hi[2] : lo[2]) + p[3] < 0) return false; return true; }; };
const RUN = 4096 * 3, CULL_FROM = 65536 * 3; // corners in one part of a big model, and how many make it worth it
// A big model in parts, each with a box round it. The parts are runs of the list the card already has, in its own order, so leaving some out cannot change the picture.
function partsIn(flat) { const { idx, f, items } = flat, n = Math.ceil(idx.length / RUN), box = new Float32Array(n * 6), moves = new Uint8Array(n); for (let p = 0; p < n; p++) { let a = Infinity, b = Infinity, c = Infinity, d = -Infinity, e = -Infinity, g = -Infinity; for (let i = p * RUN, to = Math.min(idx.length, i + RUN); i < to; i++) { const o = idx[i] * STRIDE, x = f[o], y = f[o + 1], z = f[o + 2]; if (x < a) a = x; if (x > d) d = x; if (y < b) b = y; if (y > e) e = y; if (z < c) c = z; if (z > g) g = z; } box.set([a, b, c, d, e, g], p * 6); } for (const it of items) if ((it.moves || it.byCard) && it.count) for (let p = Math.floor(it.i / RUN); p <= Math.floor((it.i + it.count - 1) / RUN); p++) moves[p] = 1; return { n, box, moves }; }
const STEADY = [1, .8, .65, .5]; // how much of the live view's resolution each step keeps while it moves

// each edge once, even where corners are doubled up, and not the diagonal across a flat face
function edgesIn(pos, I) {
  const w = weld(pos, null).idx, N = pos.length / 3, key = new Float64Array(I.length), rep = new Uint32Array(N); for (let i = 0; i < N; i++) rep[w[i]] = i; for (let i = 0; i < I.length; i++) { const a = w[I[i]], b = w[I[i % 3 === 2 ? i - 2 : i + 1]]; key[i] = Math.min(a, b) * 134217728 + Math.max(a, b); } const T = I.length / 3, nr = new Float32Array(T * 3); for (let t = 0; t < T; t++) { const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1; nr[t * 3] = x / l; nr[t * 3 + 1] = y / l; nr[t * 3 + 2] = z / l; }
  const by = new Uint32Array(I.length); for (let i = 0; i < by.length; i++) by[i] = i; by.sort((p, q) => key[p] - key[q]); const e = new Uint32Array(I.length * 2); let n = 0;
      for (let i = 0, j; i < by.length; i = j) { const k = key[by[i]]; for (j = i + 1; j < by.length && key[by[j]] === k; j++); const a = Math.floor(k / 134217728), b = k - a * 134217728; if (a === b) continue;
      if (j - i === 2) { const p = Math.floor(by[i] / 3) * 3, q = Math.floor(by[i + 1] / 3) * 3; if (nr[p] * nr[q] + nr[p + 1] * nr[q + 1] + nr[p + 2] * nr[q + 2] > .9995) continue; } // the diagonal across a flat face is not drawn
      e[n++] = rep[a]; e[n++] = rep[b]; }
  return e.slice(0, n);
}
class Engine {
  constructor(canvas, opt) {
    this.opt = { maxPixelRatio: 2, textureBudgetMB: 256, maxTextureSize: 2048, warm: true, ...opt }; this.canvas = canvas; this.own = !!opt.own; this.options = mergeOptions(DEFAULTS, {}); this.mode = 'preview'; this.lights = null; this.world = { type: 'studio', strength: 1, rotation: 0, visible: false, background: null }; this.camera = { position: [3, 2, 5], target: [0, 0, 0], fovY: .69 }; this.ears = {}; this.flat = null; this.info = null; this.running = false; this.n = 0; this.queue = Promise.resolve(); this.job = 0; this.cost = 0; this.pace = ladder({ steps: STEADY.length - 1 }); this.anim = { index: 0, time: 0, playing: false, last: 0 }; this.later = []; this.overlay = new Overlay(() => { this.overDirty = true; this.wake(); }); this.sprites = new Sprites(() => { this.overDirty = true; this.wake(); }); this.scene2d = new Scene2D(() => { this.overDirty = true; this.wake(); }); this.particles = new Particles(() => { this.overDirty = true; if (this.traced) this.wake(); else this.touch(); }, fn => { if (this.busy) this.later.push(fn); else fn(); }, it => this.moteAt(it));
    this.setup(); this.onLost = e => { e.preventDefault(); this.lost = true; this.emit('lost', { message: 'The graphics card stopped for a moment. Trying to bring the picture back.' }); }; this.onBack = () => { this.lost = false; try { this.setup(true); if (this.flat) this.upload(); this.touch(); this.emit('restored', { software: this.software, notice: this.notice }); } catch (e) { this.emit('error', e); } };
    canvas.addEventListener('webglcontextlost', this.onLost); canvas.addEventListener('webglcontextrestored', this.onBack);
  }
  setup(back) { this.g = new GL(this.canvas, { ...this.opt, back }); this.gl = this.g.gl; this.live = null; this.shot = null; this.worldKey = null; this.shadowKey = null; this.lightKey = null; this.seenOf = null; this.sheenT = null; this.m = null; this.treeAt = -1; this.treeJob = -1; this.shownBy = null; for (const k of ['shade', 'join', 'copy', 'geo', 'shadow', 'spec', 'resize']) this.g.start(k); if (this.opt.warm) for (const k of [made('trace', GUESS), made('guide', GUESS), 'show', 'clean0', 'clean']) this.g.start(k); this.wanted = new Set; }
  // drawing without the graphics card, and the sentence to show people when it is
  get software() { return this.g.slow; }
  get notice() { return this.g.slow ? SLOW : ''; }
  // the programs a picture is drawn with, so that they can be waited for with the page free
  drawsWith(mode, s) {
    const o = s.options, k = this.lookFor(s), st = STYLES[styleFor(mode, o)] || STYLES.pixel, glow = k && k.bloom > 0 && 'glow', dots = this.motesFor(s).length > 0, many = !!this.flat && this.flat.batches.length > 0, bend = this.flat && this.flat.waiting && this.flat.waiting.size && 'bend';
    if (mode === 'rendered') return ['spec', 'show', ...(s.live ? o.grid || dropNumbers(s)[3] ? ['geo', many && 'geoI', 'ground'] : [] : [o.denoise && 'clean0', o.denoise && 'clean', dots && 'mote', dots && 'shadow']), k && 'grade', glow, bend].filter(Boolean);
    return [mode !== 'wireframe' && this.flat?.air?.length && 'atmosphere', st.shade, st.join, 'copy', st.geo, 'shadow', 'spec', mode === 'wireframe' && 'line', ...(many ? [st.shade + 'I', st.geo + 'I', 'shadowI', mode === 'wireframe' && 'lineI'] : []), dots && 'mote', this.stage?.lens && 'soft', (glow || st.join === 'join' && (k || dots)) && 'join2', glow, bend].filter(Boolean);
  }
  // which parts of the path tracer a picture calls for
  needs(s) {
    const mt = this.flat.materials, w = s.world, c = s.camera, on = new Set, lamps = (s.lights || (this.ownLights.length ? this.ownLights : rig(w, this.flat.bounds))).filter(l => !l.stand), put = (v, ...n) => { if (v) n.forEach(k => on.add(k)); }, glow = mt.some(m => lum(m.emission) > 0), kinds = { sun: 'SUN', area: 'AREA', point: 'BALL', spot: 'BALL' };
    for (const l of lamps) put(kinds[l.type], kinds[l.type]); put((w.strength ?? 1) > 0 && !(w.type === 'colour' && w.colour && !w.colour.some(v => v > 0)), 'ENV'); put(glow, 'TRI', 'TREE'); this.nearLamps = lamps.filter(l => l.type !== 'sun').length; put(this.nearLamps > 1, 'TREE');
    for (const m of mt) { put(Object.values(m.tex).some(Boolean), 'PICS'); put(m.tex.normal, 'BUMP'); put(m.alphaMode !== 'OPAQUE', 'SEE'); put(m.transmission > 0, 'SEE', 'GLASS'); put(m.clearcoat > 0, 'COAT'); put(m.subsurface > 0, 'SKIN'); put(m.unlit, 'BARE'); }
    put(mt.some(m => m.volume), 'SEE', 'FOG'); put(thick(volumeOf(w.fog)), 'FOG'); put(mt.some(m => m.grid), 'SMOKE'); put(mt.some(m => lum(m.sheen) > 0), 'SHEEN'); put(w.seen, 'SEEN'); put(w.backgroundBlur > 0 && !w.seen, 'BLUR'); put(s.split, 'PASS'); put(this.flat.parts.includes(1), 'HOLD'); put(this.catches(s), 'CATCH'); put(s.options.floor, 'FLOOR', 'SEE'); put(c.aperture > 0 || c.fStop && c.lens, 'LENS'); put(['equirect', 'fisheye'].includes(c.projection), 'PANO'); return [...on];
  }
  // the same without what is slow to compile and can wait a moment
  lean(need) { const clear = this.flat.materials.some(m => m.alphaMode !== 'OPAQUE' || m.transmission > 0), many = this.nearLamps > 1; return need.filter(p => !HEAVY.includes(p) && (p !== 'SEE' || clear) && (p !== 'TREE' || many)); }
  // the programs to draw with now: the right ones, else quick ones that leave the costly parts out, else null. Starts whatever is missing.
  plan(s, quick = true) {
    const g = this.g, hurry = (...names) => { if (s.live || !quick) g.first(names); /* somebody is looking */ }, need = this.needs(s), t = g.best('trace', need), u = g.best('guide', need), all = made('trace', need); this.wanted.add(all); if (!t) { g.start(all); if (this.opt.warm && this.wanted.size > 2) g.start(made('trace', [...PARTS.filter(p => !RARE.includes(p)), ...need])); } if (!u) g.start(made('guide', need)); hurry(...(u ? [] : [made('guide', need)]), ...(t ? [] : [all])); // a page that keeps asking for something new gets the lot
    if (t && u) return { trace: t, guide: u, full: true }; if (!quick) return null; const less = this.lean(need); if (less.length === need.length) return null; const a = g.best('trace', less), b = g.best('guide', less); if (!a) g.start(made('trace', less)); if (!b) g.start(made('guide', less)); hurry(...(b ? [] : [made('guide', less)]), ...(a ? [] : [made('trace', less)])); return a && b ? { trace: a, guide: b, full: false } : null;
  }
  on(ev, fn) { (this.ears[ev] ||= new Set).add(fn); return () => this.ears[ev].delete(fn); }
  emit(ev, d) { for (const f of this.ears[ev] || []) try { f(d); } catch (e) { console.error(e); } }
  check() { if (this.dead) throw new FuseError('context-lost', 'This viewer has been closed.'); if (this.lost || this.gl.isContextLost()) throw new FuseError('context-lost', 'The graphics card stopped responding.'); }
  lock(fn) { const r = this.queue.then(fn); this.queue = r.catch(() => { }); return r; }

  // ---- models
  async load(source, opt = {}) {
    const job = ++this.job, say = opt.onProgress || (() => { }), stale = () => { if (job !== this.job) throw new FuseError('abort', 'Another model was opened instead.'); }; this.check(); say('Reading the file'); const model = await readModel(source, opt); stale(); if (opt.empty) model.empty = true; say('Preparing the model'); await soon(true); const flat = new Flat(model, !!this.together, opt.rigidNodes);
    return this.lock(async () => { stale(); this.check(); if (flat.pictures.some(Boolean)) await this.g.until(['resize'], () => { stale(); this.check(); }); this.drop(); this.flat = flat; flat.card = !this.noBend; this.poseAt = 'rest'; this.editedAt = 0; this.geometry = (this.geometry || 0) + 1; this.anim = { index: 0, time: 0, playing: false, last: 0 }; say('Sending it to the graphics card'); this.upload(); this.fileLights(); this.pace.reset(); this.info = this.makeFacts(); const v = model.view; if (v && opt.view !== false) { if (v.world) this.setWorld(v.world); if (v.options) this.setOptions(v.options); if (v.lights) this.setLights(v.lights); } if (opt.frame !== false) this.frame(); this.touch(); this.emit('load', this.info); if (this.opt.warm || this.mode === 'rendered') { this.plan(this.now()); this.tree(); } return this.info; });
  }
  drop() { const m = this.m; if (m) this.g.free((m.places || []).flatMap(q => [q.tex, q.square]), m.contactTex, m.grid, m.vols, m.vbo, m.ibo, m.vao, m.lines, m.lineVao, m.mat, m.colours, m.data, m.verts, m.idx, m.nodes, m.tris, m.emit, m.floorVbo, m.floorVao, m.boneT, [...(m.cards || new Map).values()].flatMap(c => c.held), [...(m.shapes || new Map).values()].flatMap(s => s.held), [...(m.rests || new Map).values()].flatMap(r => r.held)); this.m = null; if (this.flat) for (const p of this.flat.pictures) if (p && p.bitmap && p.bitmap.close) p.bitmap.close(); this.flat = null; this.info = null; this.treeAt = -1; this.shadowKey = null; this.lightKey = null; }
  upload() {
    const { g, gl, flat } = this, m = this.m = {}; m.vbo = g.hold('Buffer', gl.createBuffer(), flat.buf.byteLength); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, m.vbo); gl.bufferData(gl.ARRAY_BUFFER, flat.buf, flat.model.animations.length ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    m.vao = this.layout(m.vbo); m.ibo = g.hold('Buffer', gl.createBuffer(), flat.idx.byteLength); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, flat.idx, gl.STATIC_DRAW); gl.bindVertexArray(null); flat.indexChanged = false;
    m.floorVbo = g.hold('Buffer', gl.createBuffer(), 192); m.floorVao = this.layout(m.floorVbo); gl.bindVertexArray(null); this.bendAgain(); this.pictures(); this.materials(); this.treeAt = -1; this.treeJob = -1; this.shadowKey = null; this.lightKey = null;
  }
  layout(vbo) { const { g, gl } = this, a = g.hold('VertexArray', gl.createVertexArray(), 0), S = STRIDE * 4; gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); const f = (i, n, o) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, S, o); }, u = (i, o) => { gl.enableVertexAttribArray(i); gl.vertexAttribIPointer(i, 1, gl.UNSIGNED_INT, S, o); }; f(0, 3, 0); u(1, 12); f(2, 2, 16); u(3, 24); gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, S, 28); f(5, 2, 32); u(6, 40); u(7, 44); return a; }
  // all colour pictures go in one stack and all data pictures in another, so a whole model is one draw
  pictures() {
    const { g, gl, flat, m } = this, kinds = { colours: { ifmt: gl.SRGB8_ALPHA8, keys: ['colour', 'emission', 'light'], list: [] }, data: { ifmt: gl.RGBA8, keys: ['rough', 'normal', 'occlusion'], list: [] } }; this.layers = new WeakMap; this.dots = new Map; m.sizes = [1, 1]; m.places = [];
    for (const k in kinds) { const q = kinds[k]; for (const mt of flat.materials) for (const s of q.keys) { const t = mt.tex[s]; if (!t || !flat.pictures[t.picture]) continue; const id = t.picture + (t.nearest ? 'n' : '') + (mt.atlas && s !== 'light' ? 'a' : ''); let i = q.list.findIndex(x => x.id === id); if (i < 0 && q.list.length < (g.deep || 256)) i = q.list.push({ id, t, atlas: mt.atlas && s !== 'light' }) - 1; this.layers.set(t, i); } }
    const total = kinds.colours.list.length + kinds.data.list.length; Object.keys(kinds).forEach((k, ki) => {
      const q = kinds[k]; if (!q.list.length) return; let big = 1; for (const x of q.list) { const b = flat.pictures[x.t.picture].bitmap; big = Math.max(big, b.width, b.height); } let size = Math.min(this.opt.maxTextureSize, g.max, 1 << Math.ceil(Math.log2(big))); while (size > 64 && size * size * 4 * 4 / 3 * total > this.opt.textureBudgetMB * 1048576) size /= 2; if (size < big) flat.model.warnings.push(`${ki ? 'Data' : 'Colour'} pictures were shrunk from ${big} to ${size} dots to fit the limits set`);
      const levels = Math.log2(size) + 1, arr = m[k] = g.arr(size, size, q.list.length, q.ifmt, levels, gl.LINEAR), fb = g.hold('Framebuffer', gl.createFramebuffer(), 0); m.sizes[ki] = size; if (g.aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, g.aniso.TEXTURE_MAX_ANISOTROPY_EXT, g.finest);
      q.list.forEach((x, i) => { const b = flat.pictures[x.t.picture].bitmap, w = b.width, h = b.height, lv = Math.floor(Math.log2(Math.max(w, h))) + 1, t = g.tex2(w, h, q.ifmt, gl.RGBA, gl.UNSIGNED_BYTE, null, x.t.nearest ? gl.NEAREST : gl.LINEAR, lv); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); if (b.data && !b.close) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b.data); else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, b); if (lv > 1) gl.generateMipmap(gl.TEXTURE_2D);
        const as = !x.atlas ? null : w <= size && h <= size ? [w, h] : [Math.max(1, Math.round(w * size / Math.max(w, h))), Math.max(1, Math.round(h * size / Math.max(w, h)))]; if (as) this.dots.set(k + i, as); m.places.push({ kind: k, layer: i, picture: x.t.picture, nearest: x.t.nearest, as, ifmt: q.ifmt, tex: null }); g.flat(fb, ...(as || [size, size])); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, arr, 0, i); /* an atlas keeps its own dots, in the corner */ const p = g.use('resize'); g.set(p, { uC: t, uLod: as && as[0] === w ? 0 : Math.max(0, Math.log2(Math.max(w, h) / size)) }); g.tri(); g.free(t); });
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, arr); if (levels > 1) gl.generateMipmap(gl.TEXTURE_2D_ARRAY); g.free(fb);
    });
  }
  materials() {
    const { g, gl, flat, m } = this, fl = this.floorOf(this.options), list = flat.materials.concat({ ...MATERIAL(), name: 'Floor', colour: [...(fl.colour || [.40, .40, .41]), 1], roughness: fl.roughness ?? .55, floor: true }), H = Math.ceil(list.length / 64), O = this.turns(), P = this.moves(H * 1024 + O.length / 4), T = m.table = new Float32Array(H * 4096 + O.length + P.length); m.turnAt = H; m.wet = new Set; T.set(O, H * 4096); T.set(P, H * 4096 + O.length); g.free(m.mat);
    list.forEach((x, i) => T.set(this.rowOf(x, i), i * 64));
    m.mat = g.tex2(1024, T.length / 4096, gl.RGBA32F, gl.RGBA, gl.FLOAT, T); this.floorKey = JSON.stringify(this.options.floor);
  }
  // one material as the card reads it: sixteen fours of numbers
  rowOf(x, i) {
    const { m } = this; const f = x.frames, n = f ? f.count || f.columns * (f.rows || 1) : 0, at = f ? ((f.frame || 0) % n + n) % n : 0, tx = (k, own) => { const t = x.tex[k], s = f && own != null ? own : k === 'colour' && t && t.uv === 1 ? -1 : +(k === 'occlusion' && !!t && !!t.uv), l = t ? this.layers.get(t) ?? -1 : -1; const d = this.dots.get((k === 'colour' || k === 'emission' ? 'colours' : 'data') + l); return x.atlas && d ? [l, 16, s, d[0] - 1 + (d[1] - 1) * 4096] : [l, t ? t.wrapS + 4 * t.wrapT : 0, s, 0]; }, any = Object.values(x.tex).find(t => t) || { offset: [0, 0], scale: [1, 1], rotation: 0 }, cx = x.tex.colour || any, c = Math.cos(cx.rotation), s = Math.sin(cx.rotation), own = m.worn.has(i), L = x.unlit && x.tex.light, lit = L ? this.layers.get(L) ?? -1 : -1; return [...x.colour.slice(0, 4), ...x.emission, x.metallic, x.roughness, x.normalScale, x.occlusion, x.alphaCutoff, x.volume ? 4 : x.floor ? 3 : x.alphaMode === 'MASK' ? 1 : x.alphaMode === 'BLEND' ? 2 : 0, (x.doubleSided ? 1 : 0) + (x.celInk === false ? .25 : 0), x.transmission, x.ior || 1.5, x.clearcoat, x.clearcoatRoughness, x.specular, x.unlit ? 1 : 0, ...x.attenuation, x.attenuationDistance > 0 && isFinite(x.attenuationDistance) ? 1 / x.attenuationDistance : 0, ...x.specularColour, x.thin ? 1 : 0, ...tx('colour', f && f.columns), ...tx('rough', f && (f.rows || 1)), ...tx('normal', f && f.blend ? at : Math.floor(at)), ...tx('emission', n), ...tx('occlusion'), ...cx.scale, ...cx.offset, own ? 2 : c, s, x.subsurface || 0, x.objectNormals ? m.turnAt * 1024 + 1 : 0, x.slot || 0, own ? m.moveAt : 0, own ? c : 0, own ? s : 0, ...(x.unlit ? [lit + 1, x.lightStrength ?? 1, L ? L.wrapS + 4 * L.wrapT : 0] : x.sheen), x.unlit ? x.shadowed || 0 : Math.max(.1, x.sheenRoughness)];
  }
  // which way each object is turned, for materials whose normal pictures are in object space
  turns() { const { flat } = this; if (!flat.materials.some(x => x.objectNormals)) return new Float32Array(0); const O = new Float32Array(Math.ceil(flat.parts.length * 3 / 1024) * 4096); for (const it of flat.items) { if (it.batch) continue; const c = it.turn, o = flat.u[it.v * STRIDE + 11] * 12; for (let k = 0; k < 9; k++) O[o + (k / 3 | 0) * 4 + k % 3] = c[k]; } return O; }
  floorOf(o) { return o.floor && typeof o.floor === 'object' ? o.floor : {}; }
  floorAt(o) { const b = this.flat.bounds, f = this.floorOf(o), y = f.shadow ? Math.min(f.height ?? b.min[1], b.min[1]) : f.height ?? b.min[1]; return [y - (f.height == null || f.shadow ? b.radius * 5e-4 : 0), b.radius * 7, o.floor ? f.shadow ? 2 : 1 : 0, b.radius]; } // a floor that is only a shadow never cuts through the model
  makeFacts() { const f = this.flat, M0 = f.model; return { name: M0.name, format: M0.format, triangles: f.triangles + f.copied.triangles, vertices: f.vertices + f.copied.vertices, copies: f.copied.copies, batches: f.batches.length, meshes: f.items.length, nodes: M0.nodes.filter(n => !n.gone).length, materials: f.materials.filter(x => !x.gone).length, materialNames: f.materials.filter(x => !x.gone).map(x => x.name), textures: f.pictures.filter(Boolean).length, animations: M0.animations.map(a => ({ name: a.name, seconds: a.seconds })), lights: this.ownLights.length, cameras: this.cameras.length, bounds: f.bounds, view: M0.view || null, warnings: M0.warnings, roblox: M0.roblox || null, vox: M0.vox || null, blockbench: M0.blockbench || null }; }
  facts() { return this.info; }
  fileLights() { // lamps and cameras that came in the file
    const { flat } = this, k = flat.model.lightScale; this.ownLights = []; this.cameras = []; flat.model.nodes.forEach((n, i) => { const m = flat.world[i]; if (n.light) { const l = n.light, c = l.color || [1, 1, 1], v = (l.intensity ?? 1) * k, s = l.spot || {}, o = Math.cos(s.outerConeAngle ?? Math.PI / 4); this.ownLights.push(flat.hides(i) ? { type: 'point', matrix: m, colour: c, intensity: 0, shadow: false } : l.type === 'directional' ? { type: 'sun', matrix: m, colour: c, strength: v } : l.type === 'spot' ? { type: 'spot', matrix: m, colour: c, intensity: v, angle: 2 * (s.outerConeAngle ?? Math.PI / 4), blend: clamp((Math.cos(s.innerConeAngle || 0) - o) / Math.max(1e-6, 1 - o), 0, 1), radius: flat.bounds.radius * .01 } : { type: 'point', matrix: m, colour: c, intensity: v, radius: flat.bounds.radius * .01 }); } if (n.camera) { const c = n.camera, p = c.perspective, q = c.orthographic; this.cameras.push({ name: n.name, matrix: m, ...(p ? { fovY: p.yfov, near: p.znear } : { projection: 'orthographic', orthoHeight: 2 * q.ymag, near: q.znear }) }); } });
  }

  // ---- settings
  touch() { const t = performance.now(); this.n = 0; if (!(t - this.still < MOVING)) this.since = t; this.still = t; this.wake(); } // since: when this run of changes began
  setMode(mode) { if (!MODES.includes(mode)) throw new FuseError('unsupported', `There is no mode called ${mode}.`); if (this.mode === mode) return; this.mode = mode; this.touch(); this.emit('mode', { mode }); }
  setCamera(c) { const next = { ...c }; if (!next.matrix && !next.position) { Object.assign(next, { ...this.camera, ...c }); } else if (next.fovY == null && next.lens == null && !next.projectionMatrix) next.fovY = this.camera.fovY || .69; this.camera = next; this.moved = performance.now(); this.touch(); this.emit('camera', next); }
  getCamera() { return { ...this.camera }; }
  setLights(l) { this.lights = l && l.map(x => ({ ...checkLight(x) })); this.touch(); }
  // Prepare one upcoming sky. A miss still draws the exact requested
  // world synchronously, including exports, scrubbing and sudden changes.
  preparingClouds(w) {
    return !!this.paintingSky && this.paintingSky === worldId(w);
  }
  prepareClouds(w) {
    if (this.dead || this.cloudsBlocked || w?.type !== 'clouds' || typeof Worker !== 'function') return false;
    const key = worldId(w);
    if (key === this.worldKey || key === this.nextSky?.key || key === this.paintingSky) return true;
    if (this.paintingSky) return false;
    try {
      const worker = this.cloudWorker ||= skyWorker();
      this.paintingSky = key;
      const fail = () => {
        if (this.cloudWorker !== worker) return;
        this.cloudsBlocked = true;
        this.clearClouds();
      };
      worker.onerror = worker.onmessageerror = fail;
      this.skyTimer = setTimeout(fail, 12000);
      worker.onmessage = ({data}) => {
        if (this.cloudWorker !== worker) return;
        clearTimeout(this.skyTimer);
        this.paintingSky = null;
        if (!this.dead && key !== this.worldKey) this.nextSky = {key, ...data};
      };
      worker.postMessage(cloudsOf(w));
      return true;
    } catch {
      this.cloudsBlocked = true;
      this.clearClouds();
      return false;
    }
  }
  clearClouds() {
    clearTimeout(this.skyTimer);
    this.cloudWorker?.terminate();
    this.cloudWorker = this.paintingSky = this.nextSky = null;
  }
  setWorld(w) { this.world = checkWorld({ type: 'studio', strength: 1, rotation: 0, visible: false, background: null, ...w }); this.touch(); }
  // a Radiance .hdr picture, ready to go into setWorld. source: an address, a File or Blob, or the bytes
  async loadWorld(source, { maxWidth } = {}) {
    if (maxWidth != null && !(maxWidth >= 1)) throw new FuseError('unsupported', 'maxWidth is a number of dots, 1 or more.'); let d = source; if (typeof d === 'string' || typeof URL !== 'undefined' && d instanceof URL) { const r = await fetch(d); if (!r.ok) throw bad(`The picture could not be fetched (${r.status}).`); d = await r.arrayBuffer(); }
    if (typeof Blob !== 'undefined' && d instanceof Blob) d = await d.arrayBuffer(); if (!(d instanceof ArrayBuffer || ArrayBuffer.isView(d))) throw bad('There is no picture to open.'); return readHdr(bytes(d), Math.min(Math.floor(maxWidth ?? Infinity), this.g.max));
  }
  setOptions(o) { if (o && 'look' in o) checkLook(o.look); if (o && o.shadows && !(o.shadows.radius > 0 && Array.isArray(o.shadows.centre) && o.shadows.centre.length === 3 && o.shadows.centre.every(Number.isFinite))) throw unsure('shadows needs a centre of three numbers and a radius in metres.'); if (o) checkStylised(o.stylised); if (o && 'steady' in o) this.pace.reset(); this.options = mergeOptions(this.options, o); this.touch(); }
  frame() { if (!this.flat) return; this.arrange(); const own = this.flat.model.view && this.flat.model.view.camera; if (own) { const a = this.canvas.width / Math.max(1, this.canvas.height); this.camera = { ...own, fovY: 2 * Math.atan(Math.tan((own.fovY || .69) / 2) * Math.max(1, 1.25 / a)) }; this.touch(); this.emit('camera', this.camera); return; } const { centre: C, radius: R } = this.flat.bounds, a = this.canvas.width / Math.max(1, this.canvas.height), f = this.camera.fovY || .69, t = Math.tan(f / 2), dir = V.norm([.62, .42, 1]), X = V.norm(V.cross([0, 1, 0], dir)), Y = V.cross(dir, X), { min, max } = this.flat.bounds; let d = R * .5; for (let i = 0; i < 8; i++) { const p = V.sub([i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]], C), z = V.dot(p, dir); d = Math.max(d, z + Math.abs(V.dot(p, X)) / (t * a) * 1.08, z + Math.abs(V.dot(p, Y)) / t * 1.14); } this.camera = { position: V.add(C, V.mul(dir, d)), target: C, fovY: f }; this.touch(); this.emit('camera', this.camera); }
  play(i = this.anim.index) { if (!this.info || !this.info.animations[i]) return; this.anim = { index: i, time: this.anim.index === i ? this.anim.time : 0, playing: true, last: performance.now() }; this.touch(); } pause() { this.anim.playing = false; this.touch(); }
  seek(t, i = this.anim.index) { this.anim.index = i; this.anim.time = t; this.touch(); }
  // put the model in the pose for one moment of one animation
  pose(i, t) { const { flat, g, gl, m } = this, a = flat.model.animations[i]; if (!a) return; const key = i + ':' + t; if (this.poseAt === key) return; this.poseAt = key; if (this.aim(a, t) && !a.tracks.length) return; const r = flat.pose(a, t); if (r.to > r.from) { gl.bindBuffer(gl.ARRAY_BUFFER, m.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, r.from * STRIDE * 4, new Uint8Array(flat.buf, r.from * STRIDE * 4, (r.to - r.from) * STRIDE * 4)); } if (flat.indexChanged) { flat.indexChanged = false; gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ibo); gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, flat.idx); } const O = this.turns(); if (O.length) { gl.bindTexture(gl.TEXTURE_2D, m.mat); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, m.turnAt, 1024, O.length / 4096, gl.RGBA, gl.FLOAT, O); } this.geometry++; this.fileLights(); this.info.bounds = flat.bounds; void g; }

  // ---- the search tree, built away from the page and sent up once
  tree() {
    if (this.treeAt === this.geometry) return Promise.resolve(); if (this.treeJob === this.geometry) return this.treeWait; const want = this.treeJob = this.geometry, flat = this.flat; flat.freshen(); const X0 = flat.laid(); return this.treeWait = treeFor(X0).then(T => {
      if (this.flat !== flat || this.geometry !== want || this.lost || this.dead) return; const { g, m } = this, n = X0.triangles, P = new Float32Array(n * 12), F = X0.f, I = X0.idx, U = X0.u, X = new Uint32Array(n * 4), em = [], eC = [], eR = [], eW = [], glow = flat.materials.map(q => lum(q.emission)), shine = flat.materials.map(q => this.shine(q, F)), clear = flat.materials.map(q => q.alphaMode !== 'OPAQUE' || q.transmission > 0 ? 1 : 0); this.seeThrough = clear.some(Boolean); this.skin = flat.materials.some(q => q.subsurface > 0);
      for (let i = 0; i < n; i++) { const t = T.order[i], a = I[t * 3] * STRIDE, b = I[t * 3 + 1] * STRIDE, c = I[t * 3 + 2] * STRIDE, mt = U[a + 10], o = i * 12; for (let k = 0; k < 3; k++) { P[o + k] = F[a + k]; P[o + 4 + k] = F[b + k] - F[a + k]; P[o + 8 + k] = F[c + k] - F[a + k]; X[t * 4 + k] = I[t * 3 + k]; } P[o + 3] = t; const pt = flat.parts[U[a + 11]] || 0; X[t * 4 + 3] = pt; P[o + 7] = clear[mt] + (pt === 2 ? 2 : 0); if (glow[mt] > 0) { const A = V.len(V.cross([P[o + 4], P[o + 5], P[o + 6]], [P[o + 8], P[o + 9], P[o + 10]])) / 2 * glow[mt] * (shine[mt] ? shine[mt](a, b, c) : 1); if (A > 0 && em.length < 4e6) { em.push(i); eW.push(A); let r = 0; const mid = [0, 1, 2].map(k => (F[a + k] + F[b + k] + F[c + k]) / 3); eC.push(...mid); for (const v of [a, b, c]) r = Math.max(r, (F[v] - mid[0]) ** 2 + (F[v + 1] - mid[1]) ** 2 + (F[v + 2] - mid[2]) ** 2); eR.push(r); } } }
      const E = lightTree(eC, eR, eW); em.forEach((t, i) => { P[t * 12 + 11] = E.way[i] * 2 + 2; }); for (let i = 0, k = Math.max(0, em.length > 1 ? em.length - 1 : em.length); i < k; i++) for (const j of [10, 11]) { const v = E.nodes[i * 12 + j]; if (v < 0) E.nodes[i * 12 + j] = -1 - em[-1 - v]; } g.free(m.nodes, m.tris, m.idx, m.verts, m.emit); m.nodes = g.table(T.nodes); m.tris = g.table(P); m.idx = g.table(X, true); m.verts = g.table(U, true); m.emit = null; m.glow = E; m.depth = T.depth; this.treeAt = want; this.lightKey = null;
    }).catch(e => { this.treeJob = -1; throw e; });
  }

  // how much of a glowing picture falls on a triangle, where the dots are to hand; a rough look is enough
  shine(q, F) {
    const t = q.tex.emission, b = t && this.flat.pictures[t.picture] && this.flat.pictures[t.picture].bitmap, d = b && b.data; if (!d || q.frames) return null; const c = Math.cos((q.tex.colour || t).rotation), s = Math.sin((q.tex.colour || t).rotation), m = q.tex.colour || t, e = V.mul(q.emission, 1 / Math.max(1e-9, lum(q.emission))), W = [[1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4], [5, 5, 1], [1, 5, 5], [5, 1, 5]].map(w => { const k = w[0] + w[1] + w[2]; return w.map(v => v / k); });
    return (i, j, k) => { let sum = 0; for (const w of W) { const x = (F[i + 4] * w[0] + F[j + 4] * w[1] + F[k + 4] * w[2]) * m.scale[0], y = (F[i + 5] * w[0] + F[j + 5] * w[1] + F[k + 5] * w[2]) * m.scale[1], u = c * x + s * y + m.offset[0], v = c * y - s * x + m.offset[1], o = (Math.min(b.height - 1, Math.floor((v - Math.floor(v)) * b.height)) * b.width + Math.min(b.width - 1, Math.floor((u - Math.floor(u)) * b.width))) * 4; sum += lum([lin(d[o] / 255) * e[0], lin(d[o + 1] / 255) * e[1], lin(d[o + 2] / 255) * e[2]]); } return sum / W.length; };
  }

  // ---- lights and world
  light(s) { // s: { lights, world }
    const { g, gl, flat } = this, w = s.world, b = flat.bounds; if (this.worldKey !== worldId(w)) {
      this.worldKey = worldId(w);
      const prepared = this.nextSky?.key === this.worldKey ? this.nextSky : null;
      if (prepared) this.nextSky = null;
      const p = prepared ? prepared.p : worldPicture(w), t = prepared ? prepared.t : worldTables(p), old = this.sky; if (old) g.free(old.env, old.spec, old.cdf); const lv = Math.floor(Math.log2(Math.max(p.w, p.h))) + 1, env = g.tex2(p.w, p.h, gl.RGBA16F, gl.RGBA, gl.FLOAT, p.a, gl.LINEAR, lv); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); const N = 7, spec = g.arr(256, 128, N, gl.RGBA16F, 1, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); const fb = g.hold('Framebuffer', gl.createFramebuffer(), 0); for (let i = 0; i < N; i++) { g.flat(fb, 256, 128); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, spec, 0, i); const q = g.use('spec'); g.set(q, { uEnv: env, uRough: Math.pow(i / (N - 1), 2), uTop: lv - 1, uN: [p.w, p.h] }); g.tri(); } g.free(fb);
      const cdf = g.tex2(t.W, t.H + 1, gl.RGBA32F, gl.RGBA, gl.FLOAT, t.T); this.sky = { env, spec, cdf, SH: t.SH, mean: t.mean, n: [t.W, t.H], levels: N }; this.lightKey = null; }
    const traced = s.mode === 'rendered', from = s.lights || (this.ownLights.length ? this.ownLights : null), quick = from && this.lightKey && this.lightWas; if (!(quick && quick[0] === from && quick[1] === traced && quick[2] === w.strength && quick[3] === String(w.colour) && quick[4] === this.treeAt && quick[5] === this.geometry)) {
      const all0 = from || rig(w, b), raw = traced ? all0.filter(l => !l.stand) : all0; this.soft = raw.some(l => l.stand) ? .6 : 1; const key = JSON.stringify([traced, raw, w.strength, w.colour, b.centre, b.radius, this.treeAt]); if (key !== this.lightKey) {
        this.lightKey = key; let list = raw.slice(0, 4096).map(plainLight); if (traced) list = [...list.filter(l => l.type === 0), ...list.filter(l => l.type !== 0)]; else if (list.length > 16) list = list.map(l => [l, strengthAt(l, b.centre, b.radius)]).sort((x, y) => y[1] - x[1]).slice(0, 16).map(x => x[0]); this.lamps = list;
        const k = this.envK = V.mul(worldColour(w), w.strength ?? 1); this.suns = list.filter(l => l.type === 0).length; let mark = [];
        if (traced) { const near = list.slice(this.suns), glow = this.m.glow && this.treeAt === this.geometry ? this.m.glow : lightTree([], [], []), pw = lum(this.sky.mean.map((v, i) => v * k[i])) * Math.PI, ps = list.slice(0, this.suns).map(l => lum(l.rgb)), pt = near.reduce((a, l) => a + strengthAt(l, b.centre, b.radius), 0) + glow.w / (b.radius * b.radius) * 1.5, all = pw + pt + ps.reduce((a, x) => a + x, 0), part = x => x > 0 ? Math.max(.06, x / all) : 0, W = part(pw), N = part(pt), S = ps.map(part), sum = W + N + S.reduce((p, x) => p + x, 0) || 1;
          const tree = lightTree(near.flatMap(l => l.at), near.map(lampReach), near.map(lampPower)); for (let i = 0, n = Math.max(0, near.length > 1 ? near.length - 1 : near.length); i < n; i++) for (const j of [10, 11]) if (tree.nodes[i * 12 + j] < 0) tree.nodes[i * 12 + j] -= this.suns; mark = [...S.map(x => x / sum), ...Array.from(tree.way, v => v * 2)]; this.share = [W / sum, N / sum, 0, 0]; g.free(this.m.emit); this.m.emit = g.table(joinTrees(tree, glow)); }
        const T = lightTable(list, mark); g.free(this.lightTex); this.lightTex = g.tex2(6, Math.max(1, list.length), gl.RGBA32F, gl.RGBA, gl.FLOAT, T); this.shadowKey = null; }
      this.lightWas = [from, traced, w.strength, String(w.colour), this.treeAt, this.geometry]; }
    const r = w.rotation || 0; return { uEnv: this.sky.env, uEnvK: this.envK, uSky: skyOf(w), uEnvT: [Math.cos(r), Math.sin(r)], uLights: this.lightTex, uLightN: this.lamps.length, uSuns: this.suns };
  }
  // the parts of the model this view can see, as runs of corners: [from, count, from, count ...]
  inParts(VP) { const { m, flat } = this; if (flat.idx.length < CULL_FROM) return null; const q = m.parts ||= partsIn(flat), see = edgesOf(VP), out = [], lo = [0, 0, 0], hi = [0, 0, 0], B = q.box; for (let p = 0; p < q.n; p++) { for (let k = 0; k < 3; k++) { lo[k] = B[p * 6 + k]; hi[k] = B[p * 6 + 3 + k]; } if (!q.moves[p] && !see(lo, hi)) continue; const at = p * RUN, n = Math.min(RUN, flat.idx.length - at), e = out.length; if (e && out[e - 2] + out[e - 1] === at) out[e - 1] += n; else out.push(at, n); } return out; }
  shadowMaps(s, live) {
    const c = s.camera, radius = s.world.shadowRadius;
    const centre = c.matrix ? [c.matrix[12], c.matrix[13], c.matrix[14]] : c.position || [0, 0, 5];
    const { g, gl, m, flat } = this, area = s.options.shadows || (radius > 0 ? { centre, radius } : null), key = this.geometry + this.lightKey + (area ? [area.centre, area.radius, area.reach].join() : '') + (this.simple && flat.batches.some(b => b.far) ? 'far' : ''); if (key === this.shadowKey) return;
    // a model playing far off: its shadows are a few dots, so they may wait
    const every = s.options.farShadows, setting = [s.lights, this.worldKey, s.world.rotation, this.lamps.length], now = performance.now(); if (live && every > 0 && this.anim.playing && this.shadowM === m && now - this.shadowAt < every && setting.every((v, i) => v === this.shadowFor[i])) { const c = s.camera, at = c.matrix ? [c.matrix[12], c.matrix[13], c.matrix[14]] : c.position || [0, 0, 5]; if (!c.projectionMatrix && c.projection !== 'orthographic' && !c.lens && flat.bounds.radius < V.len(V.sub(at, flat.bounds.centre)) * Math.tan((c.fovY || .69) / 2) / 4) return; } this.shadowKey = key; this.shadowM = m; this.shadowAt = now; this.shadowFor = setting; this.shadowDraws = (this.shadowDraws || 0) + 1;
     const { centre: C, radius: R } = flat.bounds, list = [], S = Math.min(2048, g.max); this.lamps.map((l, i) => ({ l, i, k: strengthAt(l, C, R) })).filter(x => x.l.shadow && x.k > 0).sort((a, b) => b.k - a.k).slice(0, 4).forEach(({ l, i }) => {
      let Pm, Vm, soft, r = R; if (l.type === 0 && area) { // one part of a big place: moved by whole dots, so edges do not crawl as it follows somebody
        r = area.radius; const W = M.look(l.z, [0, 0, 0]), t = 2 * r / S; let at = area.centre; for (const k of [0, 4]) { const x = [W[k], W[k + 1], W[k + 2]], d = V.dot(at, x); at = V.add(at, V.mul(x, Math.round(d / t) * t - d)); }
        const up = Math.max(r * 2, 6); Vm = M.inv(M.look(V.add(at, V.mul(l.z, up)), at)); Pm = M.proj(r, r, 0, 0, .01, up + (area.reach ?? r), true); soft = Math.max(.0012, .012 / r); }
      else if (l.type === 0) { Vm = M.inv(M.look(V.add(C, V.mul(l.z, R * 1.5)), C)); Pm = M.proj(R * 1.02, R * 1.02, 0, 0, .01 * R, R * 14, true); soft = Math.max(.0012, Math.tan(Math.acos(l.b)) * .35); }
      else if (l.type === 2 && (l.range < R || (area && area.radius < R && V.len(V.sub(l.at, area.centre)) <= area.radius))) {
        // A nearby spot can resolve small blockers even in a huge scene.
        // Without a finite range, keep the far end of the cone intact.
        r = l.range < R ? l.range : area.radius;
        const far = Math.min(l.range, V.len(V.sub(l.at, C)) + R * 1.05);
        const t = Math.tan(Math.min(1.45, Math.acos(l.outer)));
        Vm = M.inv(M.look(l.at, V.sub(l.at, l.z)));
        Pm = M.proj(t, t, 0, 0, r * .002, far, false);
        soft = clamp((l.size || l.a) * .16 / (r * .25 * t), .0012, .04);
      }
      else { const d = V.len(V.sub(l.at, C)), out = d > R * 1.06, h = l.type === 2 && !(out && Math.asin(R / d) < Math.acos(l.outer)) ? Math.min(1.45, Math.acos(l.outer)) : out ? Math.asin(R / d) * 1.02 : 1.2, aim = out && !(l.type === 2 && h < Math.asin(R / d)) ? C : V.sub(l.at, l.z); if (l.type === 1 && !out) return; Vm = M.inv(M.look(l.at, aim)); const t = Math.tan(h); Pm = M.proj(t, t, 0, 0, Math.max(d - R * 1.05, d * .01, R * .002), d + R * 14, false); soft = clamp((l.size || l.a) / Math.max(d, 1e-6) * .16 / t, .0012, .04); }
      list.push({ i, m: M.mul(Pm, Vm), soft, bias: 2 * r / S * 1.6, r, near: l.type === 0 && area ? 1 : 0 }); });
    if (!m.shadowN || m.shadowN < list.length || !this.shadowTex) { g.free(this.shadowTex, this.shadowFb); this.shadowTex = g.shadows(S, Math.max(1, list.length)); this.shadowFb = g.hold('Framebuffer', gl.createFramebuffer(), 0); m.shadowN = Math.max(1, list.length); }
    const cullRigid = s.options.cull !== false, many = this.readyCopies(); this.slots = list; this.SM = new Float32Array(64); this.SL = new Float32Array(16).fill(-1); list.forEach((q, s) => { this.SM.set(q.m, s * 16); this.SL.set([q.i, q.soft, q.bias, q.near], s * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFb); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, this.shadowTex, 0, s); gl.drawBuffers([gl.NONE]); gl.viewport(0, 0, S, S); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2); const p = g.use('shadow'); g.set(p, { uVP: q.m, uMat: m.mat, uTexC: m.colours, uTexN: m.sizes, uSeed: 0 }); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, flat.idx.length, gl.UNSIGNED_INT, 0); if (many.length) { g.set(g.use('shadowI'), { uVP: q.m, uMat: m.mat, uTexC: m.colours, uTexN: m.sizes, uSeed: 0 }); for (const c of many) { if (cullRigid && this.drawRigid(c, q.m)) continue; const j = this.farShade(c, 2 * q.r / S); this.drawRuns(j ? c.far[j - 1] : c, c.b.runs()); } } gl.disable(gl.POLYGON_OFFSET_FILL); });
  }

  // ---- cameras
  view(c, w, h, low, traced) { // low: the height of the floor, so the near edge of the view does not cut it off
    const m = c.matrix ? [...c.matrix] : M.look(c.position || [0, 0, 5], c.target || [0, 0, 0], c.up), a = w / h; for (let k = 0; k < 3; k++) { const l = Math.hypot(m[k * 4], m[k * 4 + 1], m[k * 4 + 2]) || 1; for (let j = 0; j < 3; j++) m[k * 4 + j] /= l; m[k * 4 + 3] = 0; } m[15] = 1; let hw, hh, ox, oy, flat, near = c.near; const P = c.projectionMatrix, round = traced ? { equirect: 2, fisheye: 3 }[c.projection] || 0 : 0;
    if (P) { flat = Math.abs(P[11]) < 1e-9; hw = 1 / P[0]; hh = 1 / P[5]; ox = flat ? -P[12] / P[0] : P[8] / P[0]; oy = flat ? -P[13] / P[5] : P[9] / P[5]; if (near == null) near = flat ? (P[14] + 1) / P[10] : P[14] / (P[10] - 1); }
    else { flat = c.projection === 'orthographic'; if (round) { const f = c.fov || Math.PI, lo = c.longitude || [-Math.PI, Math.PI], la = c.latitude || [-Math.PI / 2, Math.PI / 2]; if (round === 2) { hw = (lo[1] - lo[0]) / 2; hh = (la[1] - la[0]) / 2; } else { hw = hh = f / 2; } } else if (flat) { hh = (c.orthoHeight || 2) / 2; hw = hh * a; } else if (c.lens) { const t = (c.sensor || 36) / 2 / c.lens, fit = c.sensorFit && c.sensorFit !== 'auto' ? c.sensorFit : a >= 1 ? 'horizontal' : 'vertical'; if (fit === 'horizontal') { hw = t; hh = t / a; } else { hh = t; hw = t * a; } } else { hh = Math.tan((c.fovY || .69) / 2); hw = hh * a; } const big = 2 * Math.max(hw, hh); ox = (c.shiftX || 0) * big; oy = (c.shiftY || 0) * big; if (round) { const lo = c.longitude || [-Math.PI, Math.PI], la = c.latitude || [-Math.PI / 2, Math.PI / 2]; ox = round === 2 ? (lo[0] + lo[1]) / 2 : 0; oy = round === 2 ? (la[0] + la[1]) / 2 : 0; } }
    const V0 = M.inv(m), b = this.flat ? this.flat.bounds : { centre: [0, 0, 0], radius: 1 }, d = -M.point(V0, b.centre)[2], r = b.radius * 7.2; let n = Math.max(d - b.radius * 1.05, (d + r) * 5e-4, 1e-6), f = Math.max(d + r, n * 2); if (flat) n = d - r; else if (low != null) n = Math.max(Math.min(n, Math.abs(m[13] - low) * .5), (d + r) * 2e-4); if (!flat && !P && !traced && Number.isFinite(c.maxAutoNear) && c.maxAutoNear > 0) n = Math.min(n, Math.max(1e-6, c.maxAutoNear)); if (near != null) n = Math.max(n, near); if (c.far) f = Math.max(n * 1.001 + 1e-6, Math.min(f, c.far)); if (f <= n) f = n + r; if (this.stage?.lists && c.near && c.far) { n = c.near; f = c.far; }
    // The supplied OpenGL projection owns both clip planes. Auto fitting a
    // large scene can otherwise move the near plane past the player.
    if (P) {
      const front = flat ? (P[14] + 1) / P[10] : P[14] / (P[10] - 1);
      const back = flat ? (P[14] - 1) / P[10] : P[14] / (P[10] + 1);
      if (Number.isFinite(front) && Number.isFinite(back) && (flat || front > 0) && back > front) {
        near = n = front; f = back;
      }
    }
    let ap = c.aperture || 0; if (c.fStop && c.lens) ap = c.lens / 1000 / c.fStop / 2;
    return { m, V: V0, hw, hh, ox, oy, flat, kind: round || (flat ? 1 : 0), near: n, far: f, clip: near ?? (flat ? n : 0), eye: [m[12], m[13], m[14]], fwd: [-m[8], -m[9], -m[10]], dof: [ap, c.focus || d], P: (jx = 0, jy = 0) => M.proj(hw, hh, ox + jx * hw, oy + jy * hh, n, f, flat) };
  }

  // ---- triangle modes
  frameSet(w, h, old, ms) {
    if (old && old.w === w && old.h === h && old.ms === ms) return old; this.dropFrame(old); const { g, gl } = this, F = { w, h, ms }; F.col = g.tex2(w, h, gl.RGBA16F, 0, 0, null, gl.LINEAR); F.geoT = g.tex2(w, h, gl.RGBA16F, 0, 0, null, gl.NEAREST); F.d = g.rb(w, h, gl.DEPTH_COMPONENT24, 0, 4); F.geo = g.fbo([F.geoT], F.d); if (ms) { F.mc = g.rb(w, h, gl.RGBA16F, ms, 8); F.md = g.rb(w, h, gl.DEPTH_COMPONENT24, ms, 4); F.draw = g.fbo([F.mc], F.md); F.res = g.fbo([F.col]); } else F.draw = F.res = g.fbo([F.col], F.d); F.accT = g.tex2(w, h, gl.RGBA16F, 0, 0, null, gl.LINEAR); F.acc = g.fbo([F.accT]); F.oneT = g.tex2(w, h, gl.RGBA16F, 0, 0, null, gl.NEAREST); F.one = g.fbo([F.oneT]); return F;
  }
  dropFrame(F) { if (F) { this.g.free(F.col, F.geoT, F.d, F.geo, F.mc, F.md, F.draw, F.res, F.accT, F.acc, F.oneT, F.one, F.behind, F.moteT, F.moteF, F.softT, F.soft, F.inkT, F.ink, F.glow ? F.glow.held : []); } }
  // one pass of any mode except the path tracer, averaged into F.acc
  drawTriangles(F, s, i) {
    this.simple = !!this.live && F === this.live.F && this.farSet !== false && this.flat.batches.length > 0; if (this.simple) this.farReady(); this.bend(); const { g, gl, m, flat } = this, { w, h } = F, o = s.options, mode = s.mode, wire = mode === 'wireframe', solid = mode === 'solid', style = styleFor(mode, o), st = STYLES[style] || STYLES.pixel, own = style && style !== 'pixel' ? styleNumbers(style, o, w, h) : null, styl = !!style && style !== 'cel', b = flat.bounds; if (this.floorKey !== JSON.stringify(o.floor)) this.setFloor(o); const L = this.light(s); if (!wire && !solid) this.shadowMaps(s, !!this.live && F === this.live.F);
    const cam = this.view(s.camera, w, h, o.floor && !wire ? this.floorAt(o)[0] : null), jit = i ? [(halton(i, 2) - .5) * 2 / w, (halton(i, 3) - .5) * 2 / h] : [0, 0], P = cam.P(...jit), VP = M.mul(P, cam.V), fl = this.floorAt(o), floor = o.floor && !wire && !(solid && o.floor.shadow) && cam.eye[1] > fl[0], seed = styl ? 0 : i;
    const base = { uContact: m.contactTex || g.none, uContactInfo: m.contactInfo || [0, 0, 0, 0], uGroundGrain: m.groundGrain || 0, uVP: VP, uV: cam.V, uEye: [...cam.eye, cam.flat ? 0 : 1], uFwd: cam.fwd, uMat: m.mat, uTexC: m.colours, uTexD: m.data, uTexN: m.sizes, uFloor: fl, uCentre: b.centre, uSeed: seed, uArea: w * h, ...(own && own.draw) };
    const target = (fb, bufs) => { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, w, h); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.colorMask(true, true, true, true); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); void bufs; }, seen = o.cull === false ? null : this.inParts(VP), many = this.copiesFor(cam, styl ? h : this.canvas.height), sees = many.length && o.cull !== false ? edgesOf(VP) : null, tally = { triangles: 0, of: 0, ...(many.length ? { copies: 0, draws: 0 } : {}) }, all = (from, n) => { gl.bindVertexArray(m.vao); tally.of += n / 3; if (!seen) { tally.triangles += n / 3; gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, from * 4); return; } for (let i = 0; i < seen.length; i += 2) { const a = Math.max(from, seen[i]), b = Math.min(from + n, seen[i] + seen[i + 1]); if (b > a) { tally.triangles += (b - a) / 3; gl.drawElements(gl.TRIANGLES, b - a, gl.UNSIGNED_INT, a * 4); } } }, ground = () => { gl.bindVertexArray(m.floorVao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
    const N = flat.idx.length, clear = solid || wire ? N : flat.solidCount; if (floor) this.putFloor(fl);
    if (!wire || o.grid) { target(F.geo); if (many.length) { g.set(g.use(st.geo + 'I'), base); this.drawCopies(many, sees, tally, undefined, undefined, sees && VP); } const q = g.use(st.geo); g.set(q, base); all(0, N); if (floor) ground(); if (this.stage && this.stage.lists) this.stage.geo(this.stageSet(s, own, w, h), w, h); }
    target(F.draw); if (wire) this.drawLines(base, o, all, N, many, sees); else {
      const sc = o.solid, dress = { ...base, ...L, uSpec: this.sky.spec, uSpecN: this.sky.levels, uStand: this.soft < 1, uSH: this.soft === 1 ? this.sky.SH : this.sky.SH.map(v => v * this.soft), uShadow: this.shadowTex, uSM: this.SM, uSlot: this.SL, uRes: [w, h], uSolid: solid ? { studio: 1, clay: 2, metal: 3 }[sc.light] || 1 : 0, uSolidC: [...(sc.single || [.75, .75, .77]), sc.colour === 'random' ? 2 : sc.colour === 'single' ? 0 : 1], uBehind: null }; if (many.length) { g.set(g.use(st.shade + 'I'), dress); this.drawCopies(many, sees, tally, b => solid || !b.clear, g.use(st.shade + 'I'), sees && VP); } let q = g.use(st.shade); g.set(q, dress); if (clear) all(0, clear);
      const blend = () => { gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }; if (floor) { blend(); ground(); gl.disable(gl.BLEND); }
      const far = solid ? [] : many.filter(c => c.b.clear), change = to => { if (to === q.name) return; q = g.use(to); g.set(q, dress); }; if (clear < N || far.length) { const list = flat.items.filter(t => t.clear && !t.batch).concat(this.clearCopies(far, sees)).map(t => ({ t, d: V.dot(V.sub(V.mul(V.add(t.lo, t.hi), .5), cam.eye), cam.fwd) })).sort((a, b) => b.d - a.d); if (list.some(x => flat.materials[x.t.material].transmission > 0)) { const lv = Math.floor(Math.log2(Math.max(w, h))) + 1; if (!F.behind) F.behind = g.tex2(w, h, gl.RGBA16F, 0, 0, null, gl.LINEAR, lv); this.resolve(F); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, F.res); gl.bindTexture(gl.TEXTURE_2D, F.behind); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h); gl.generateMipmap(gl.TEXTURE_2D); gl.bindFramebuffer(gl.FRAMEBUFFER, F.draw); dress.uBehind = F.behind; g.set(q, dress); } blend(); gl.enable(gl.CULL_FACE); for (const { t } of list) { change(t.c ? st.shade + 'I' : st.shade); const [front, back] = t.mirrored ? [gl.BACK, gl.FRONT] : [gl.FRONT, gl.BACK], all1 = () => { if (t.c) { this.drawRuns(t.c, t.run); tally.draws++; } else all(t.i, t.count); }; if (flat.materials[t.material].alphaMode === 'BLEND') { gl.depthMask(false); gl.cullFace(front); all1(); } else gl.depthMask(true); gl.cullFace(back); all1(); } gl.disable(gl.CULL_FACE); gl.depthMask(true); }
    }
    if (this.stage && this.stage.lists) { this.stage.shade(this.stageSet(s, own, w, h), w, h); tally.stage = this.stage.tally; }
    this.drawn = tally; this.resolve(F); const motes = this.motesFor(s), dots = motes.length ? this.drawMotes(F, s, cam, VP, motes, !wire || o.grid) : null, grade = this.lookFor(s), fx = wire ? [0, .2, 0, 0] : solid ? [o.solid.cavity ? .75 : 0, .16, o.solid.cavity ? .9 : 0, 0] : own ? own.fx : styl ? [.5, .3, 0, o.stylised.outline ? .85 : 0] : this.stage?.lists ? [this.stage.corners === false ? 0 : .62, .42, 0, 0] : [.5, .3, 0, 0];
    // The first shadow-casting sun owns the shafts. An explicit shadows
    // box takes priority over the camera-following area.
    const slot = !wire && !solid && s.world.shafts > 0 ? this.slots.findIndex(q => this.lamps[q.i].type === 0) : -1;
    const scatter = { uShaftMap: null, uShaftSun: [0, 0, 0, 0], uMistAir: [0,0,0,0], uMistBank: [0,0,0,0] };
    const flame = s.world.flame;
    scatter.uFlame = flame && !wire ? [...flame.position, flame.seconds ?? 0] : [0, 0, 0, -1];
    scatter.uFlameSize = flame?.size ?? 1;
    const bank = s.world.mist;
    if (bank && s.world.fog && !wire && !solid && !cam.flat && bank.height > 0 && bank.density > 0) {
      // Leave the full globe clear during a flight or a map view.
      const rise = bank.radius>0 ? Math.max(0,Math.min(1,(cam.eye[1]-68)/95)) : 0;
      const storm = Math.max(0,Math.min(1,+s.world.storm || 0));
      const light = 1 - .41*storm;
      scatter.uMistAir = [...bank.colour.map(c => c*light),bank.density*(1-rise*rise*(3-2*rise))];
      scatter.uMistBank = [bank.height,bank.radius>0 ? .5/bank.radius : 0,storm,(bank.seconds||0)*Math.PI/600];
    }
    if (slot >= 0) {
      const q = this.slots[slot], sun = this.lamps[q.i];
      scatter.uShaftMap = this.shadowTex;
      scatter.uShaftMatrix = q.m;
      scatter.uShaftSun = [...sun.z, Math.min(42, q.r * .94)];
      scatter.uShaftTint = [...sun.rgb.map((v, i) => Math.min(v, 10) * s.world.shafts * [.28, .24, .19][i]), slot];
    }
    const lens = !!(this.stage?.lists && this.stage.lens && !styl && !wire), end = { ...L, ...scatter, uC: lens && style !== 'cel' ? this.stage.soften(F, cam, w, h) : F.col, uG: F.geoT, uRes: [w, h], uLens: [cam.hw, cam.hh, cam.ox + jit[0] * cam.hw, cam.oy + jit[1] * cam.hh], uFlat: cam.flat ? 1 : 0, uCam: cam.m, uRad: this.stage?.lists ? 1 : flat.model.detail || b.radius, uSeed: seed, uBack: s.back, uGrid: gridNumbers(o, fl[0], b.radius, !!this.live && F === this.live.F), uDrop: dropNumbers(s), uFx: fx, uCrush: own ? own.crush : styl ? [o.stylised.levels, o.stylised.dither, 0, 0] : [0, 0, 0, 0], uExp: Math.pow(2, o.exposure), uView: s.linear ? 4 : solid || wire ? 2 : viewNo(o.view), ...(own && own.join) }; let glow = null; if (lens && style === 'cel') { if (!F.inkT) { F.inkT = g.tex2(w, h, gl.RGBA16F, 0, 0, null, gl.LINEAR); F.ink = g.fbo([F.inkT]); } const q = g.use(st.join); g.flat(F.ink, w, h); g.set(q, { ...end, uInkOnly: true, uP: null, uGrade: false, uGlowK: 0, uGlow: null }); g.tri(); end.uC = this.stage.soften(F, cam, w, h, F.inkT); end.uInk = [0, 0, 0, 0]; end.uPen = [0, 0, 0, 1]; }
    if (!wire && flat.air?.length) this.drawAtmospheres(F, end, cam);
    if (grade && grade.bloom > 0) { const G = F.glow = this.glowSet(w, h, F.glow), q = g.use('join2'); g.flat(G.from.f, G.from.w, G.from.h); g.set(q, { ...end, uP: dots, uFx: [0, 0, 0, 0], uCrush: [0, 0, 0, 0], uGrid: new Array(32).fill(0), uDrop: new Array(16).fill(0), uView: 4, uGrade: false, uGlowK: 0, uGlow: null }); g.tri(); glow = this.spread(G, G.from.t, [1, 1], grade, end.uExp); }
    const j = g.use(own ? st.join : grade || dots ? 'join2' : 'join'); g.flat(styl || !i ? F.acc : F.one, w, h); g.set(j, end); if (own || grade || dots) g.set(j, { uP: dots, ...(grade ? this.gradeOf(grade, glow) : { uGrade: false, uGlowK: 0, uGlow: null }) }); g.tri();
    if (i && !styl) { g.flat(F.acc, w, h); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendColor(0, 0, 0, 1 / (i + 1)); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); const c = g.use('copy'); g.set(c, { uC: F.oneT, uBox: [0, 0, 1, 1] }); g.tri(); gl.disable(gl.BLEND); }
  }
  resolve(F) { if (!F.ms) return; const gl = this.gl; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, F.draw); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, F.res); gl.blitFramebuffer(0, 0, F.w, F.h, 0, 0, F.w, F.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); }
  setFloor(o) { const keep = this.options; this.options = { ...keep, floor: o.floor }; this.materials(); this.options = keep; this.floorKey = JSON.stringify(o.floor); }
  putFloor(fl) { const { gl, m, flat } = this, k = fl[1], C = flat.bounds.centre, a = new ArrayBuffer(192), f = new Float32Array(a), u = new Uint32Array(a); [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(([x, z], i) => { const o = i * 12; f[o] = C[0] + x * k; f[o + 1] = fl[0]; f[o + 2] = C[2] + z * k; u[o + 3] = pack(0, 1, 0); u[o + 7] = 0xffffffff; u[o + 10] = flat.materials.length; u[o + 11] = 1e6; }); gl.bindBuffer(gl.ARRAY_BUFFER, m.floorVbo); gl.bufferData(gl.ARRAY_BUFFER, a, gl.DYNAMIC_DRAW); }
  drawLines(base, o, all, N, many = [], sees = null) {
    const { g, gl, m, flat } = this; if (!m.lines) {
      const pos = new Float32Array(flat.vertices * 3); for (let i = 0; i < flat.vertices; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = flat.f[i * STRIDE + k]; const e = edgesIn(pos, flat.idx);
      m.lineN = e.length; m.lineVao = this.layout(m.vbo); m.lines = g.hold('Buffer', gl.createBuffer(), e.byteLength); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.lines); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, e, gl.STATIC_DRAW); gl.bindVertexArray(null); }
    const count = m.lineN + (many.length ? this.copyLines(many) : 0), kinds = [...(many.length ? ['lineI'] : []), 'line'], c = o.wire.colour, area = base.uArea; gl.colorMask(false, false, false, false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1); for (const k of kinds) { g.set(g.use(k), { ...base, uCol: [0, 0, 0, 0] }); if (k === 'line') all(0, N); else this.drawCopies(many, sees); } gl.disable(gl.POLYGON_OFFSET_FILL); gl.colorMask(true, true, true, true); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); const vp = gl.getParameter(gl.VIEWPORT), W = clamp(Math.round(o.wire.width || 1), 1, 4), VP = base.uVP;
    const line = (f, a) => { gl.depthFunc(f); for (const k of kinds) { const q = g.use(k); g.set(q, { uCol: [...c.map(x => x * a), a] }); if (k === 'line') gl.bindVertexArray(m.lineVao); for (let dy = 0; dy < W; dy++) for (let dx = 0; dx < W; dx++) { if (W > 1) { const ox = (dx - (W - 1) / 2) * 2 / vp[2], oy = (dy - (W - 1) / 2) * 2 / vp[3], v = VP.slice(); for (let k = 0; k < 4; k++) { v[k * 4] += ox * VP[k * 4 + 3]; v[k * 4 + 1] += oy * VP[k * 4 + 3]; } g.set(q, { uVP: v }); } if (k === 'line') gl.drawElements(gl.LINES, m.lineN, gl.UNSIGNED_INT, 0); else many.forEach(c => this.drawCopyLines(c, sees)); } if (W > 1) g.set(q, { uVP: VP }); } }; const thick = clamp(Math.sqrt(area * .08 / Math.max(1, count)), .07, .95); if (!o.wire.hidden) line(gl.GREATER, .22 * thick); line(gl.LEQUAL, thick); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND);
  }
  // see-through copies are drawn one at a time, among the other see-through things, as what is behind has to be there first
  clearCopies(cards, see) { const out = []; for (const c of cards) { const { b } = c; for (let i = 0; i < b.n; i++) { if (b.off[i]) continue; b.tight(i); const lo = Array.from(b.box.subarray(i * 6, i * 6 + 3)), hi = Array.from(b.box.subarray(i * 6 + 3, i * 6 + 6)); if (see && !see(lo, hi)) continue; out.push({ c, run: [b.slot[i], 1], lo, hi, material: b.material, mirrored: b.mirrored(i) }); } } return out; }

  // ---- the path tracer
  traceSet(w, h, old) { if (old && old.w === w && old.h === h) return old; this.dropTrace(old); const { g, gl } = this, f = g.blend32 ? gl.RGBA32F : gl.RGBA16F, T = { w, h }; T.t = [0, 1, 2, 3].map(() => g.tex2(w, h, f, 0, 0, null, gl.NEAREST)); T.fb = T.t.map(t => g.fbo([t])); T.k = [0, 0]; T.gn = 0; T.c = [0, 1].map(() => g.tex2(w, h, gl.RGBA16F, 0, 0, null, gl.NEAREST)); T.cf = T.c.map(t => g.fbo([t])); T.outT = g.tex2(w, h, gl.RGBA16F, 0, 0, null, gl.LINEAR); T.out = g.fbo([T.outT]); T.n = 0; T.row = 0; return T; }
  dropTrace(T) { if (T) this.g.free(T.x, T.xf, T.t, T.fb, T.c, T.cf, T.outT, T.out, T.linT, T.linF, T.glow ? T.glow.held : []); }
  clearTrace(T) { const gl = this.gl; gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true); gl.clearColor(0, 0, 0, 0); for (const f of [...T.fb, ...(T.xf || [])]) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.clear(gl.COLOR_BUFFER_BIT); } T.k = [0, 0]; T.side = 0; T.gn = 0; T.n = 0; T.row = 0; }
  // the camera's own sky, and how much a cloth surface sends back (nought to one across, roughness up)
  extras(s) {
    const { g, gl } = this, v = s.world.seen, out = { uSeen: null, uSheen: null, uVols: null, uGrid: null }; if (v) { if (this.seenOf !== picId(v)) { if (!dotsIn(v)) throw new FuseError('unsupported', 'The sky picture for the camera has the wrong number of dots.'); const p = worldPicture({ type: 'equirect', ...v }); g.free(this.seenT); this.seenT = g.tex2(p.w, p.h, gl.RGBA16F, gl.RGBA, gl.FLOAT, p.a, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); this.seenOf = picId(v); } out.uSeen = this.seenT; }
    if (this.flat.materials.some(m => lum(m.sheen) > 0)) { if (!this.sheenT) { const N = 32, T = new Float32Array(N * N * 4); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) T[(y * N + x) * 4] = clothBack(((x + .5) / N) ** 2, (y + .5) / N); this.sheenT = g.tex2(N, N, gl.RGBA16F, gl.RGBA, gl.FLOAT, T, gl.LINEAR); } out.uSheen = this.sheenT; } return out;
  }
  // fog and smoke: their table, their dots, and which of them the camera is inside
  volumes(s, cam) {
    const { g, gl, flat, m } = this, fog = volumeOf(s.world.fog), key = JSON.stringify([fog, this.geometry]); if (!thick(fog) && !flat.volumes.length) return { uVolN: 0 }; const boxes = flat.volumes.filter(v => v.grid).map(v => v.grid); if (boxes.length && !m.grid) { const p = packGrids(boxes, gl.getParameter(gl.MAX_3D_TEXTURE_SIZE)); m.grid = g.block(p.size, p.data); m.gridN = p.size; }
    if (m.volKey !== key) { m.volKey = key; const t = volumeTable(flat, fog); g.free(m.vols); m.vols = g.tex2(8, t.n, gl.RGBA32F, gl.RGBA, gl.FLOAT, t.T); m.volN = t.n; m.inKey = null; }
    const eye = V.add(cam.eye, V.mul(cam.fwd, cam.kind ? 0 : cam.clip)), at = eye.join(); if (m.inKey !== at) { m.inKey = at; m.bits = flat.volumes.length ? insideOf(flat, eye) : 0; } return { uVols: m.vols, uVolN: m.volN, uBits: m.bits, uGrid: m.grid, uGridN: m.gridN || [1, 1, 1], uTrack: 1024, uFogB: s.options.volumeBounces };
  }
  catches(s) { const f = s.options.floor; return this.flat.parts.includes(2) || !!(f && f.shadow); }
  // some rows of one or more samples. vw, vh: the part of the target in use; full, off: where this part sits in the whole picture
  traceSetup(s, spp, full, off) {
    const { m } = this, o = s.options, L = this.light(s), cam = this.view(s.camera, full[0], full[1], null, true), b = this.flat.bounds; if (this.floorKey !== JSON.stringify(o.floor)) this.setFloor(o); const fl = this.floorAt(o);
    return { ...L, ...this.extras(s), ...this.volumes(s, cam), uPart: 0, uThree: 3, uNodes: m.nodes, uTris: m.tris, uVerts: m.verts, uIdx: m.idx, uEmit: m.emit, uCdf: this.sky.cdf, uCdfN: this.sky.n, uMat: m.mat, uTexC: m.colours, uTexD: m.data, uTexN: m.sizes, uCam: cam.m, uLens: [cam.hw, cam.hh, cam.ox, cam.oy], uOpt: [cam.kind, cam.kind === 1 && s.camera.near == null && (thick(volumeOf(s.world.fog)) || this.flat.volumes.length) ? 0 : cam.clip, o.clamp || 0, s.back[3] === .4 ? 1 : 0], uRes: full, uOff: off, uDof: cam.dof, uFloor: fl, uCentre: b.centre, uFloorM: this.flat.materials.length, uFirst: 0, uSpp: spp, uSeed: s.seed || 1, uBounces: o.bounces, uClearG: o.clearGlassShadows, uMax: spp * ((o.bounces * 2 + 3) * ((this.seeThrough ? 2 : 1) + (this.flat.volumes.length ? 2 : 0)) + (this.skin ? 90 : 0)) + 8, uPick: this.share, uStill: false };
  }
  traceRows(T, s, spp, rows, vw, vh, full, off) {
    const { g, gl } = this, vals = { ...this.traceSetup(s, spp, full, off), uFirst: T.n }; gl.bindFramebuffer(gl.FRAMEBUFFER, T.fb[T.side]); gl.viewport(0, 0, vw, vh); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.colorMask(true, true, true, true); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE); gl.enable(gl.SCISSOR_TEST); const n = Math.min(rows, vh - T.row); gl.scissor(0, T.row, vw, n);
    const q = g.use(s.prog.trace); g.set(q, { ...vals, uCatch: 0 }); if (this.catches(s) && !T.x) { const f = g.blend32 ? gl.RGBA32F : gl.RGBA16F; T.x = [0, 1].map(() => g.tex2(T.w, T.h, f, 0, 0, null, gl.NEAREST)); T.xf = T.x.map(t => g.fbo([t])); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); for (const b of T.xf) { gl.bindFramebuffer(gl.FRAMEBUFFER, b); gl.clear(gl.COLOR_BUFFER_BIT); } gl.enable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, T.fb[T.side]); g.set(q, vals); }
    g.tri(); if (this.catches(s)) for (const i of [0, 1]) { gl.bindFramebuffer(gl.FRAMEBUFFER, T.xf[i]); g.set(q, { uCatch: i + 1 }); g.tri(); } // the same light with everything there, then with only the catchers
    if (T.gn < 16) { const u = g.use(s.prog.guide); g.set(u, vals); for (const i of [0, 1]) { gl.bindFramebuffer(gl.FRAMEBUFFER, T.fb[2 + i]); g.set(u, { uWhat: i }); g.tri(); } } gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); T.row += n; if (T.row >= vh) { T.row = 0; T.n += spp; T.k[T.side] += spp; T.side ^= 1; if (T.gn < 16) T.gn += spp; return true; } return false;
  }
  // extra pictures for a compositor or denoiser, all from the first surface each ray meets
  async lightPass(part, s, w, h, flip, stop, want) {
    const { g, gl } = this, out = new Float32Array(w * h * 3), on = this.needs(s), S = 1024; if ((part === 5 || part === 6) && !on.includes('GLASS') || part > 8 && !on.includes('FOG') || part === 8 && s.back[3] !== .4) return out; const t = g.tex2(Math.min(w, S), Math.min(h, S), g.blend32 ? gl.RGBA32F : gl.RGBA16F, 0, 0, null, gl.NEAREST), fb = g.fbo([t]), end = part === 7 || part === 8 ? 0 : part & 1 ? on.includes('SKIN') ? 2 : 1 : s.options.bounces; try {
      for (let y0 = 0; y0 < h; y0 += S) for (let x0 = 0; x0 < w; x0 += S) {
        const vw = Math.min(S, w - x0), vh = Math.min(S, h - y0); g.flat(fb, vw, vh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        for (let n = 0; n < want;) { const cost = this.cost || 20 / 40000, spp = clamp(Math.floor(45 / (cost * vw * vh)), 1, Math.min(8, want - n)), rows = clamp(Math.floor(45 / (cost * vw * spp)), 1, vh); for (let r = 0; r < vh; r += rows) { stop(); const vals = this.traceSetup(s, spp, [w, h], [x0, y0]), q = g.use(s.prog.trace); g.flat(fb, vw, vh); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, r, vw, Math.min(rows, vh - r)); g.set(q, { ...vals, uFirst: n, uPart: part, uCatch: 0, uBounces: Math.min(end, s.options.bounces) }); g.tri(); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); await g.done(); } n += spp; }
        const px = await g.read(fb, 0, 0, vw, vh, true); for (let y = 0; y < vh; y++) { const row = flip ? y0 + y : h - 1 - y0 - y; for (let x = 0; x < vw; x++) for (let k = 0; k < 3; k++) out[(row * w + x0 + x) * 3 + k] = px[(y * vw + x) * 4 + k] / want; }
      } } finally { g.free(t, fb); } return out;
  }
  async passes(names, s, w, h, flip, stop, want) {
    const { g, gl, flat } = this, out = {}, WHAT = { depth: [2, 1], objectIndex: [2, 1], materialIndex: [2, 1], normal: [1, 3], albedo: [3, 3], diffuseColour: [4, 3], glossyColour: [5, 3], transmissionColour: [6, 3] }, light = names.filter(n => LIGHT[n]); names = names.filter(n => !LIGHT[n]); for (const n of light) if (LIGHT[n][1] && !names.includes(LIGHT[n][1])) names = [...names, LIGHT[n][1]]; for (const n of names) { if (!WHAT[n]) throw new FuseError('unsupported', `There is no pass called ${n}.`); out[n] = new Float32Array(w * h * WHAT[n][1]); } await this.ready(stop, s);
    const obj = [], S = 1024, mt = flat.materials.map(x => x.index || 0); for (const it of flat.items) obj[it.object] = flat.model.nodes[it.node].index || 0; const t = g.tex2(Math.min(w, S), Math.min(h, S), gl.RGBA32F, 0, 0, null, gl.NEAREST), fb = g.fbo([t]); try {
      for (const what of new Set(names.map(n => WHAT[n][0]))) { const spp = what === 2 ? 1 : 32; for (let y0 = 0; y0 < h; y0 += S) for (let x0 = 0; x0 < w; x0 += S) {
        const vw = Math.min(S, w - x0), vh = Math.min(S, h - y0), step = Math.max(1, Math.floor(2e6 / spp / vw)); for (let r = 0; r < vh; r += step) { stop(); const vals = this.traceSetup({ ...s, mode: 'rendered' }, spp, [w, h], [x0, y0]), q = g.use(s.prog.guide); g.flat(fb, vw, vh); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, r, vw, Math.min(step, vh - r)); g.set(q, { ...vals, uWhat: what, uStill: what === 2 }); g.tri(); gl.disable(gl.SCISSOR_TEST); await g.done(); }
        const px = await g.read(fb, 0, 0, vw, vh, true); for (let y = 0; y < vh; y++) { const row = flip ? y0 + y : h - 1 - y0 - y; for (let x = 0; x < vw; x++) { const a = (y * vw + x) * 4, b = row * w + x0 + x; if (what === 2) { const hit = px[a + 3] > .5; if (out.depth) out.depth[b] = hit ? px[a] : 1e10; if (out.objectIndex) out.objectIndex[b] = hit && obj[px[a + 1] - 1] || 0; if (out.materialIndex) out.materialIndex[b] = hit && mt[px[a + 2] - 1] || 0; } else { const o = out[{ 1: 'normal', 3: 'albedo', 4: 'diffuseColour', 5: 'glossyColour', 6: 'transmissionColour' }[what]]; for (let k = 0; k < 3; k++) o[b * 3 + k] = px[a + k] / spp; } } } } }
      for (const n of light) out[n] = await this.lightPass(LIGHT[n][0], s, w, h, flip, stop, want);
      // the surface's own colour comes out of the light. Where a surface has none to divide by, it counts as white, so that colour times light is always the picture
      for (const c of ['diffuseColour', 'glossyColour', 'transmissionColour']) { const C = out[c], of = light.filter(n => LIGHT[n][1] === c).map(n => out[n]); if (C && of.length) for (let i = 0; i < C.length; i++) { if (C[i] < 1e-4 && of.some(L => L[i] > 0)) C[i] = 1; if (C[i] > 0) for (const L of of) L[i] /= C[i]; } }
    } finally { g.free(t, fb); } return out;
  }
  async ready(stop, s) { await this.tree(); stop(); if (this.treeAt !== this.geometry) await this.tree(); while (!(s.prog = this.plan(s, false))) { await soon(true); stop(); } await this.g.clear(); stop(); this.g.use(s.prog.trace); this.g.use(s.prog.guide); await this.g.done(); stop(); }
  develop(T, s, vw, vh) { // clean, then turn light into a picture
    const { g, gl } = this, o = s.options, cnt = T.n, own = { uS: T.t[0], uS2: T.t[1], uA: T.t[2], uN: T.t[3], uCount: [T.k[0], T.k[1], T.gn, 0] }, fade = o.denoise && (!s.live || g.ready('clean0') && g.ready('clean')) ? clamp(1 - Math.log2(cnt / 200) / 3.5, 0, 1) : 0; let from = null; // the smoothing fades away as samples build up
    if (fade > 0) { g.flat(T.cf[0], T.w, T.h); gl.viewport(0, 0, vw, vh); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, vw, vh); let q = g.use('clean0'); g.set(q, own); g.tri(); let a = 0; q = g.use('clean'); const K = cnt < 4 ? 5 : cnt < 32 ? 3 : 2; for (const st of cnt < 32 ? [1, 2, 4, 8, 16] : cnt < 128 ? [1, 2, 4] : [1, 2]) { gl.bindFramebuffer(gl.FRAMEBUFFER, T.cf[1 - a]); g.set(q, { uC: T.c[a], uN: T.t[3], uCount: T.gn, uK: K, uStep: st }); g.tri(); a = 1 - a; } gl.disable(gl.SCISSOR_TEST); from = T.c[a]; }
    const grade = this.lookFor(s); if (grade && !T.linT) { T.linT = g.tex2(T.w, T.h, gl.RGBA16F, 0, 0, null, gl.LINEAR); T.linF = g.fbo([T.linT]); }
    g.flat(grade ? T.linF : T.out, T.w, T.h); gl.viewport(0, 0, vw, vh); const q = g.use('show'); g.set(q, { ...own, uCaught: this.catches(s) && !!T.x, uX1: T.x && T.x[0], uX2: T.x && T.x[1], uC: from, uClean: fade, uBack: s.back[3] === 1 ? s.back : [0, 0, 0, 0], uExp: Math.pow(2, o.exposure), uView: s.linear || grade ? 4 : viewNo(o.view) }); g.tri(); if (!grade) return;
    let glow = null; if (grade.bloom > 0) { T.glow = this.glowSet(vw, vh, T.glow); glow = this.spread(T.glow, T.linT, [vw / T.w, vh / T.h], grade, Math.pow(2, o.exposure)); } g.flat(T.out, T.w, T.h); gl.viewport(0, 0, vw, vh); g.set(g.use('grade'), { uC: T.linT, uExp: Math.pow(2, o.exposure), uView: viewNo(o.view), ...this.gradeOf(grade, glow) }); g.tri();
  }
  // backdrop: alpha 1 = flat colour, .4 = the world itself, 0 = see-through
  backOf(world, transparent, mode) { if (transparent) return [0, 0, 0, 0]; if (!world.background && world.visible !== false && world.type === 'kitchen' && (mode === 'wireframe' || mode === 'solid')) return [.035, .04, .045, 1]; if (world.background) return [...world.background.slice(0, 3), 1]; return world.visible === false ? [0, 0, 0, 0] : [0, 0, 0, .4]; }

  // ---- a finished picture
  // Build the programs some modes need, with the page free, and say how far it has got. What is on screen now goes first, the path tracer last.
  async warm(modes = [this.mode], opt = {}) {
    modes = [].concat(modes); for (const mode of modes) if (!MODES.includes(mode)) throw new FuseError('unsupported', `There is no mode called ${mode}.`); this.check(); const say = typeof opt === 'function' ? opt : opt.onProgress || (() => { });
    const { g } = this, set = new Set, s = this.now(), list = [...modes].sort((a, b) => (a === 'rendered') - (b === 'rendered') || (b === this.mode) - (a === this.mode)); for (const mode of list) {
      for (const n of this.drawsWith(mode === 'rendered' ? 'preview' : mode, { ...s, mode })) set.add(n); if (mode === list[0]) { set.add('resize'); this.inkFor().forEach(n => set.add(n)); } if (mode !== 'rendered') continue;
      const need = this.flat ? this.needs({ ...s, mode }) : GUESS; for (const n of [...this.drawsWith(mode, { ...s, mode, live: true }), g.best('guide', need) || made('guide', need), g.best('trace', need) || made('trace', need), ...(this.options.denoise ? ['clean0', 'clean'] : [])]) set.add(n); }
    const names = [...set], of = names.length; let was = -1; while (true) { const all = g.all(names), done = names.filter(n => g.ready(n)).length; if (done !== was) say({ done: was = done, of, fraction: done / of }); if (all) break; await soon(true); this.check(); }
    for (const n of names) if (!g.progs[n].u) { g.use(n); await soon(); this.check(); }
  }
  // The same, then one draw of a few dots in each mode, out of sight, so the first real one does not stop the page.
  async prepare(modes = [this.mode], opt) {
    await this.warm(modes, opt); for (const mode of [].concat(modes)) {
      if (!this.flat) continue; if (mode === 'rendered') { await this.render({ width: 16, height: 16, mode, samples: 1 }); continue; }
      await this.lock(async () => { await this.g.clear(); this.check(); if (!this.flat) return; this.arrange(); this.sendRows(); const s = { ...this.now(), mode }, drawn = this.drawn, F = this.frameSet(16, 16, null, styleFor(mode, s.options) && styleFor(mode, s.options) !== 'cel' ? 0 : this.g.ms); try { this.drawTriangles(F, s, 0); await this.g.done(); this.check(); if (F.ms || !styleFor(mode, s.options) || styleFor(mode, s.options) === 'cel') { this.drawTriangles(F, s, 1); await this.g.done(); } } finally { this.dropFrame(F); this.drawn = drawn; } }); } this.touch();
  }
  // is a box in the live view? For a list of your own; pad .25 widens the sides by a quarter
  inView(pad = 0) { if (!this.flat) return () => true; if (this.panels) { const sees = this.readyPanels().filter(p => p.see).map(p => { const c = p.own.canvas, cam = this.view(p.own.camera, c.width, c.height, null); return edgesOf(M.mul(cam.P(), cam.V), pad); }); return (lo, hi) => sees.some(f => f(lo, hi)); } const c = this.canvas, cam = this.view(this.camera, c.width || 1, c.height || 1, null); return edgesOf(M.mul(cam.P(), cam.V), pad); }
  render(set = {}) { return this.lock(async () => { this.arrange(); this.sendRows(); this.busy = true; try { this.settle(); return await this.renderNow(set); } finally { this.busy = false; this.catchUp(); } }); }
  async renderNow(set) {
    this.simple = false; this.check(); if (!this.flat) throw new FuseError('bad-file', 'Open a model first.'); const w = Math.round(set.width || this.canvas.width), h = Math.round(set.height || this.canvas.height), mode = set.mode || this.mode, t0 = performance.now(), float = set.output === 'float'; if (!MODES.includes(mode)) throw new FuseError('unsupported', `There is no mode called ${mode}.`); if (!(w > 0 && h > 0) || w > 16384 || h > 16384) throw new FuseError('too-big', 'Choose a size between 1 and 16384 dots.'); if (mode !== 'rendered' && Math.max(w, h) > this.g.maxRb) throw new FuseError('too-big', `This graphics card can only draw this mode up to ${this.g.maxRb} dots.`);
    const world = set.world ? { type: 'studio', strength: 1, rotation: 0, ...set.world } : { ...this.world, visible: this.world.visible }; checkWorld(world); const options = mergeOptions(this.options, { grid: false, backdrop: null, ...set }), raw = float && (mode === 'preview' || mode === 'rendered'); checkLook(options.look); checkStylised(set.stylised); if (float && !raw) options.view = 'standard';
    const s = { mode, options, camera: { ...(set.camera || this.camera) }, lights: set.lights !== undefined ? set.lights && set.lights.map(x => ({ ...x })) : this.lights, world, back: this.backOf(world, set.transparent, mode), seed: set.seed || 1, linear: raw, motes: set.particles === false ? [] : this.particles.shown(), laid: set.particles === false || set.sprites === false ? [] : this.particles.shown(true), split: (set.passes || []).some(n => LIGHT[n] || / *Colour$/.test(n)) }, want = Math.max(1, Math.round(set.samples ?? (mode === 'rendered' ? options.samples : 16))), stop = () => { if (set.signal && set.signal.aborted) throw new FuseError('abort', 'The picture was stopped.'); this.check(); };
    const before = this.poseAt, anim = this.anim; if (set.time != null) this.pose(set.animation || 0, set.time); let last = performance.now(); const every = set.pictureEvery || 1000, say = (n, frac) => { if (set.onProgress) set.onProgress({ samples: n, of: want, fraction: frac, ms: performance.now() - t0 }); };
    let laid; const finish = (px, n) => ({ width: w, height: h, data: this.tidy(this.layOver(px, laid, raw), w, h, float, raw, !!set.flip), samples: n, ms: performance.now() - t0, mode, stats: { card: this.g.card, triangles: this.flat.triangles + this.flat.copied.triangles, gpuBytes: this.g.bytes, shaderMs: (s.prog && this.g.progs[s.prog.trace] || {}).ms } }), done = async r => { if (set.passes && set.passes.length) { r.passes = await this.passes(set.passes, s, w, h, !!set.flip, stop, mode === 'rendered' ? want : 64); r.ms = performance.now() - t0; } return r; }; try {
      if (mode !== 'rendered' && ['equirect', 'fisheye'].includes(s.camera.projection)) throw new FuseError('unsupported', 'Only Rendered can draw with that kind of camera.');
      await this.g.until([...this.drawsWith(mode, s), ...(set.sprites === false ? [] : this.inkFor().filter(n => !['over', 'mask', 'around'].includes(n)))], stop); await this.g.clear(); stop(); laid = this.spritesFor(s, w, h, set.sprites === false ? [] : [...this.sprites.items.values()].filter(i => i.visible), mode === 'rendered' ? s.motes : [], set.sprites !== false);
      await this.bentFirst(stop); if (mode !== 'rendered') {
        const style = styleFor(mode, options), st = !!style && style !== 'cel', cell = st ? cellOf(style, options, w, h) : 1, fw = Math.ceil(w / cell), fh = Math.ceil(h / cell), n = st ? 1 : want, F = this.shot && this.shot.F ? this.shot.F : null; this.shot = this.shot || {}; const S = this.shot.F = this.frameSet(fw, fh, F, 0); for (let i = 0; i < n; i++) { stop(); this.drawTriangles(S, s, i); if (i % 4 === 3 || i === n - 1) { await this.g.done(); say(i + 1, (i + 1) / n); } if (set.onPicture && i < n - 1 && performance.now() - last > every) { set.onPicture(finish(await this.g.read(S.acc, 0, 0, w, h, true), i + 1)); last = performance.now(); } }
        let px = await this.g.read(S.acc, 0, 0, fw, fh, true); if (cell > 1) { const o = new Float32Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = (y * w + x) * 4, b = ((y / cell | 0) * fw + (x / cell | 0)) * 4; o[a] = px[b]; o[a + 1] = px[b + 1]; o[a + 2] = px[b + 2]; o[a + 3] = px[b + 3]; } px = o; } return done(finish(px, n));
      }
      await this.ready(stop, s);
      // big pictures are done a piece at a time so memory stays small
      const grade = this.lookFor(s), LIM = 2400000, edge = options.denoise ? 24 : 0, nx = w * h <= LIM ? 1 : Math.ceil(w / 1600), ny = w * h <= LIM ? 1 : Math.ceil(h / 1400), cw = Math.ceil(w / nx), ch = Math.ceil(h / ny), one = nx * ny === 1, plain = grade && !one ? { ...s, linear: true } : s, whole = p => plain === s ? p : this.gradeWhole(p, w, h, s, grade), px = new Float32Array(w * h * 4); this.shot = this.shot || {}; let slow = 0;
      for (let k = 0; k < nx * ny; k++) {
        const x0 = (k % nx) * cw, y0 = Math.floor(k / nx) * ch, x1 = Math.min(w, x0 + cw), y1 = Math.min(h, y0 + ch); if (x1 <= x0 || y1 <= y0) continue; const ax = one ? 0 : Math.max(0, x0 - edge), ay = one ? 0 : Math.max(0, y0 - edge), vw = (one ? w : Math.min(w, x1 + edge)) - ax, vh = (one ? h : Math.min(h, y1 + edge)) - ay, T = this.shot.T = this.traceSet(one ? w : Math.min(w, cw + 2 * edge), one ? h : Math.min(h, ch + 2 * edge), this.shot.T); this.clearTrace(T);
        const grab = async () => { this.develop(T, plain, vw, vh); const r = await this.g.read(T.out, x0 - ax, y0 - ay, x1 - x0, y1 - y0, true); for (let y = 0; y < y1 - y0; y++) px.set(r.subarray(y * (x1 - x0) * 4, (y + 1) * (x1 - x0) * 4), ((y0 + y) * w + x0) * 4); };
        while (T.n < want) { stop(); if (!this.cost) this.cost = 20 / 40000; const goal = set.slice || 45, area = vw * vh, spp = Math.max(1, Math.min(want - T.n, T.row ? T.spp : Math.floor(goal / (this.cost * area)), 8)), rows = Math.max(1, Math.min(vh, Math.floor(goal / (this.cost * vw * spp)))), r0 = T.row; T.spp = spp; const t = performance.now(); this.traceRows(T, s, spp, rows, vw, vh, [w, h], [ax, ay]); await this.g.done(); const ms = performance.now() - t, did = Math.min(rows, vh - r0) * vw * spp, c = ms / did; slow = Math.max(slow, ms); this.cost = clamp(c, this.cost * .5, this.cost * 4); if (T.row === 0 || performance.now() - last > 250) say(T.n, (k + (T.n + T.row / vh * spp) / want) / nx / ny); if (set.onPicture && T.row === 0 && T.n < want && performance.now() - last > every) { await grab(); set.onPicture(finish(await whole(px.slice()), T.n)); last = performance.now(); } }
        await grab();
      } const r = finish(await whole(px), want); r.stats.slowestDrawMs = slow; return done(r);
    } catch (e) { if (this.gl.isContextLost() && e.code !== 'abort') throw new FuseError('context-lost', 'The graphics card stopped responding.'); throw e; } finally { if (set.time != null && !this.lost && this.flat) { if (before === 'rest') { this.flat.posed = false; const a = { tracks: [] }; this.flat.model.animations.push(a); this.poseAt = ''; this.pose(this.flat.model.animations.length - 1, 0); this.flat.model.animations.pop(); this.poseAt = 'rest'; } else { const [i, t] = before.split(':'); this.pose(+i, +t); } } void anim; this.touch(); }
  }
  tidy(px, w, h, float, raw, flip) { // from bottom row first and premultiplied to what was asked for
    const o = float ? new Float32Array(w * h * 4) : new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) { const a = y * w * 4, b = (flip ? y : h - 1 - y) * w * 4; for (let x = 0; x < w * 4; x += 4) { const al = px[a + x + 3]; if (raw) { o[b + x] = px[a + x]; o[b + x + 1] = px[a + x + 1]; o[b + x + 2] = px[a + x + 2]; o[b + x + 3] = al; } else { const k = al > 1e-4 ? 1 / al : 0; for (let j = 0; j < 3; j++) { const v = px[a + x + j] * k; o[b + x + j] = float ? lin(v) * al : v * 255; } o[b + x + 3] = float ? al : al * 255; } } } return o;
  }
  async toBlob(p, type = 'image/png', q) { let d = p.data; if (d instanceof Float32Array) { d = new Uint8ClampedArray(p.data.length); for (let i = 0; i < d.length; i += 4) { const a = p.data[i + 3] || 1; for (let j = 0; j < 3; j++) { const c = clamp(p.data[i + j] / a, 0, 1); d[i + j] = 255 * (c <= .0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - .055); } d[i + 3] = 255 * p.data[i + 3]; } } const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(p.width, p.height) : Object.assign(document.createElement('canvas'), { width: p.width, height: p.height }); c.getContext('2d').putImageData(new ImageData(d, p.width, p.height), 0, 0); return c.convertToBlob ? c.convertToBlob({ type, quality: q }) : new Promise(k => c.toBlob(k, type, q)); }

  // ---- the live view: short draws, and nothing at all while hidden
  start() { if (this.running) return; this.running = true; if (typeof IntersectionObserver !== 'undefined' && this.canvas instanceof HTMLElement) { this.seen = true; this.io = new IntersectionObserver(e => { this.seen = e[e.length - 1].isIntersecting; if (this.seen) this.wake(); }); this.io.observe(this.canvas); this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(this.canvas); } this.onShow = () => { if (!hidden()) { this.anim.last = performance.now(); this.wake(); } }; if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onShow); this.resize(); this.wake(); }
  stop() { this.running = false; if (this.io) this.io.disconnect(); if (this.ro) this.ro.disconnect(); if (this.onShow) document.removeEventListener('visibilitychange', this.onShow); if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; }
  resize() { const c = this.canvas; if (c.clientWidth) { const r = Math.min(this.opt.maxPixelRatio, window.devicePixelRatio || 1), w = Math.max(1, Math.round(c.clientWidth * r)), h = Math.max(1, Math.round(c.clientHeight * r)); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } } this.touch(); } redraw() { this.touch(); }
  wake() { if (this.running && !this.raf && !hidden() && this.seen !== false) this.raf = requestAnimationFrame(t => this.tick(t)); }
  now() { return { mode: this.mode, options: this.options, camera: this.camera, lights: this.lights, world: this.world, back: this.backOf(this.world, !!this.options.transparent, this.mode), seed: 1 }; }
  tick(t) {
    this.raf = 0; if (!this.running || hidden() || this.seen === false) return; if (this.lost || !this.flat || this.dead) return; if (this.drawing) { this.raf = requestAnimationFrame(q => this.tick(q)); return; }
    this.drawing = true; this.lock(async () => { if (this.lost || !this.flat || !this.running) return; let more = false; try { this.bentWell(); more = await this.step(t); if (this.bentWell()) more = true; if (this.overDirty && this.panels) { if (this.g.mayDraw()) this.layPanels(); more = more || this.overDirty; } else if (this.overDirty) { const l = this.shown; if (l && this.g.held.has(l[0]) && this.g.mayDraw()) this.present(...l); more = more || this.overDirty; } } catch (e) { const g = this.g, gone = () => this.dead || this.lost || this.g !== g || this.gl.isContextLost(); if (!gone() && e.code === 'context-lost') await new Promise(k => setTimeout(k, 500)); /* the page is told a moment later than the work fails */ if (gone()) return; this.running = false; this.emit('error', e); } finally { this.drawing = false; } if (more) this.wake(); }).finally(() => { this.drawing = false; });
  }
  async step() {
    const a = this.anim, now = performance.now(), info = this.info; if (this.onTick) this.onTick(now); this.arrange(); this.sendRows(); if (a.playing && info.animations[a.index]) { a.time = (a.time + Math.min(.1, (now - a.last) / 1000)) % Math.max(.001, info.animations[a.index].seconds); a.last = now; this.n = 0; } if ((a.playing || a.time > 0) && info.animations[a.index]) { const k = this.poseAt; this.pose(a.index, a.time); if (k !== this.poseAt) { this.n = 0; if (this.m.lines && this.flat.model.animations[a.index].tracks.length) { this.g.free(this.m.lines, this.m.lineVao); this.m.lines = null; } } }
    if (this.panels) return this.stepPanels(this.now(), now); // several displays (89)
    const s = this.now(), glide = this.options.steady && this.mode !== 'rendered' && [null, 'cel'].includes(styleFor(this.mode, this.options)) && (a.playing || now - (this.moved || 0) < 180), cut = (glide ? STEADY[this.pace.step] : 1) * this.scaleNow(now, a.playing, this.mode === 'rendered' && !a.playing), W = Math.max(8, Math.round(this.canvas.width * this.options.resolution * cut)), H = Math.max(8, Math.round(this.canvas.height * this.options.resolution * cut)); if (this.mode === 'rendered' && !a.playing) { s.live = true; s.prog = this.plan(s); if (s.prog && this.treeAt === this.geometry && !(now - this.slid < 250) && this.g.all(this.drawsWith('rendered', s))) return !this.g.mayDraw() || this.stepTrace(s, ...(this.scene2d.cell > 1 ? [this.canvas.width, this.canvas.height].map(v => Math.ceil(v / this.scene2d.cell)) : [W, H]), now); if (this.treeAt !== this.geometry && now - (this.editedAt || 0) > 250) this.tree(); /* not between the strokes of an edit */ this.emit('progress', { state: 'preparing', samples: 0, of: this.options.samples }); if (s.prog && this.traced && this.treeAt === this.geometry && !(now - this.slid < 250)) return true; /* only a new look is missing: what is up stays up */ this.waitingTrace = true; }
    const pre = this.mode === 'rendered'; if (pre) s.mode = 'preview'; const styl = ![null, 'cel'].includes(styleFor(s.mode, s.options)), cell = this.cellNow(s.mode), big = styl || cell > 1, w = big ? Math.ceil(this.canvas.width / cell) : W, h = big ? Math.ceil(this.canvas.height / cell) : H, most = styl ? 1 : 24; this.live = this.live || {}; if (this.key !== s.mode + w + 'x' + h) { this.n = 0; this.key = s.mode + w + 'x' + h; }
    if (!this.g.all(this.drawsWith(s.mode, s)) || !this.g.mayDraw()) return true; // the page stays free while these compile
    if (this.n < most) { const F = this.live.F = this.liveSet(w, h, styl ? 0 : this.g.ms), t0 = performance.now(); if (!this.n) this.seedN = 0; this.drawTriangles(F, s, this.n); this.traced = false; await this.g.calm(); this.present(F.accT, big ? [this.canvas.width / cell / w, this.canvas.height / cell / h] : [1, 1], big, [w, h]); this.n++; await this.g.done(); this.frameMs = performance.now() - t0; if (glide) this.pace.frame(this.frameMs); if (!pre) this.emit('progress', { state: this.n >= most ? 'done' : 'drawing', samples: this.n, of: most, ms: this.frameMs }); return true; } return a.playing || pre || glide || cut < 1 && !!this.options.sharpStill && !big;
  }
  // what a dot costs, from how long did of them took. lag is the wait there is with nothing asked, measured once a second: it is not work, or a busy page would be given a row at a time
  costFrom(ms, did) { const work = this.cost * did, over = ms / (this.lag + work); this.cost = Math.max(1e-7, this.cost * (over >= 1 ? Math.min(over < 2 ? 1.25 : 4, over) : work < 2 ? 1 : Math.max(.67, over))); }
  async stepTrace(s, W, H, now) {
    this.simple = false; this.live = this.live || {}; const L = this.live; if (this.waitingTrace) this.n = 0; /* Preview was up meanwhile: what was traced before it is of another model or shape */ this.waitingTrace = false; if (this.tracing !== s.prog.trace) { if (this.n && this.tracing && s.prog.full) this.keep = Math.min(16, s.options.samples); this.tracing = s.prog.trace; this.n = 0; } const moving = now - (this.moved || 0) < 180, t0 = performance.now(); if (!this.cost) this.cost = 14 / 30000; let k = 1; if (moving) k = clamp(Math.ceil(Math.sqrt(16 / this.cost / (W * H)) * 8) / 8, .125, 1); const vw = Math.max(8, Math.round(W * k)), vh = Math.max(8, Math.round(H * k)), T = L.T = this.traceSet(W, H, L.T); if (this.n === 0 || T.vw !== vw) { if (this.n === 0 || !moving) { this.clearTrace(T); T.vw = vw; T.vh = vh; this.began = now; this.n = 1; } }
    if (T.n >= s.options.samples && !s.prog.full) return true; if (T.n >= s.options.samples) { if (!T.told) { T.told = true; this.emit('progress', { state: 'done', samples: T.n, of: s.options.samples, ms: performance.now() - this.began }); } return moving; } T.told = false;
    const goal = moving ? 14 : 22, area = T.vw * T.vh, spp = Math.max(1, Math.min(s.options.samples - T.n, T.row ? T.spp : Math.floor(goal / (this.cost * area)), 8)), rows = Math.max(1, Math.min(T.vh, Math.floor(goal / (this.cost * T.vw * spp)))), r0 = T.row; T.spp = spp; const whole = this.traceRows(T, s, spp, rows, T.vw, T.vh, [T.vw, T.vh], [0, 0]); await this.g.done(); const ms = performance.now() - t0; if (!(now - this.lagAt < 1000)) { const t = performance.now(); await this.g.done(); this.lag = Math.min(40, performance.now() - t, (this.lag ?? 40) * 1.5); this.lagAt = now; } this.costFrom(ms, Math.min(rows, T.vh - r0) * T.vw * spp); if (this.n === 0) return true;
    if (moving || T.n >= (this.keep || 0)) this.keep = 0; // the quick picture stays up until the full one has caught up
    if (whole && !this.keep && (T.n <= 16 || now - (T.shown || 0) > 220 || T.n >= s.options.samples)) { T.shown = now; this.develop(T, s, T.vw, T.vh); this.groundOver(T, s, T.vw, T.vh); this.traced = true; await this.g.calm(); const cell = this.scene2d.cell; this.present(T.outT, cell > 1 ? [T.vw / T.w * this.canvas.width / cell / W, T.vh / T.h * this.canvas.height / cell / H] : [T.vw / T.w, T.vh / T.h], cell > 1 && T.vw === T.w, [T.w, T.h]); this.emit('progress', { state: T.n >= s.options.samples && s.prog.full ? 'done' : 'rendering', quick: !s.prog.full, samples: T.n, of: s.options.samples, ms: performance.now() - this.began }); } return true;
  }
  present(tex, box, hard, size) { const { g, gl, canvas: c } = this; g.flat(null, c.width, c.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); if (hard || g.flip || !this.grown(tex, box, size)) { gl.bindTexture(gl.TEXTURE_2D, tex); const f = hard ? gl.NEAREST : gl.LINEAR; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); const q = g.use('copy'); g.set(q, { uC: tex, uBox: g.flip ? [box[0], 0, -box[0], box[1]] : [0, 0, ...box] }); g.tri(); } this.shown = [tex, box, hard, size]; if (g.flip) this.overDirty = false; else this.drawOverlay(); /* flip: a mirror (89) */ }
  dispose() { if (this.dead) return; this.clearClouds(); this.stop(); this.dead = true; clearTimeout(this.settling); this.job++; this.canvas.removeEventListener('webglcontextlost', this.onLost); this.canvas.removeEventListener('webglcontextrestored', this.onBack); this.queue.then(() => { this.drop(); this.g.freeAll(); if (this.own) { const x = this.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } }); }
}

const blankCanvas = () => typeof OffscreenCanvas !== 'undefined' && !(typeof document !== 'undefined') ? new OffscreenCanvas(16, 16) : Object.assign(document.createElement('canvas'), { width: 16, height: 16 });
let known = null; // only a yes is kept: a no may have been a busy moment
const tryOut = () => { const g = new GL(blankCanvas(), {}), got = { card: g.card, software: g.slow, notice: g.slow ? SLOW : '' }; g.freeAll(); const x = g.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); return got; };
const FuseEngine = {
  VERSION: '0.10.0', MODES, PRESETS, WORLDS, VIEWS,
  supported() { if (known) return known; try { known = { ok: true, reason: '', ...tryOut() }; } catch (e) { return { ok: false, reason: e.message, card: '', software: false, notice: '' }; } return known; },
  // the same question with an answer for code: a fixed word, the browser's own text, and whether it offers WebGPU too. Asked afresh each time.
  canDraw() { const webgpu = typeof navigator !== 'undefined' && 'gpu' in navigator; known = null; try { const { software, notice } = tryOut(); return { ok: true, reason: '', detail: '', webgpu, software, notice }; } catch (e) { return { ok: false, reason: e.reason || 'unknown', detail: e.detail || '', webgpu, software: false, notice: e.message }; } },
  // A busy card may say no and then yes a moment later, so it is asked three times. What the browser has decided for good is not asked again.
  async create(canvas, options) { if (canvas && !canvas.getContext) { options = canvas; canvas = options.canvas; } for (const wait of [250, 750, 0]) try { return new Engine(canvas || blankCanvas(), { ...options, own: !canvas }); } catch (e) { if (!wait || !['busy', 'lost', 'acceleration-off', 'unknown'].includes(e.reason)) throw e; await new Promise(go => setTimeout(go, wait)); } },
  fromBlender: m => { const o = [...m]; for (let c = 0; c < 4; c++) { o[c * 4 + 1] = m[c * 4 + 2]; o[c * 4 + 2] = -m[c * 4 + 1]; } return o; }
};
// the lamps that go with the current surroundings, for a model whose own lamps are turned off
FuseEngine.programs = PROGRAMS; FuseEngine.partsOf = partsOf; FuseEngine.trim = trim; FuseEngine.order = on => made('trace', on).slice(6); // for tests
FuseEngine.rig = e => e.flat ? rig(e.world, e.flat.bounds) : null;

// ---- the grid and the backdrop over a traced picture, in the live view. The tracer keeps no depth, so the shape of the model is drawn once for each new view of it.
PROGRAMS.ground = [FULL, FULLFRAG(GRID + `uniform sampler2D uG; uniform vec2 uRes; uniform vec4 uLens; uniform float uFlat; uniform mat4 uCam; uniform int uPass;
void main(){ if(uPass==0){ vec3 d=uFlat>.5?-uCam[2].xyz:normalize(mat3(uCam)*vec3(uLens.zw+(vUv*2.-1.)*uLens.xy,-1.)); o=vec4(dropAt(vUv,d,gl_FragCoord.xy),1.); return; }
 float z,w=abs(texelFetch(uG,ivec2(gl_FragCoord.xy),0).w); vec4 r=gridAt(vUv,uLens,uRes,uFlat,uCam,z); if(w>0.&&(z<0.||z>w))r.a=0.; o=vec4(r.rgb*r.a,r.a); }`)];
Object.assign(Engine.prototype, {
  groundOver(T, s, vw, vh) {
    const { g, gl, m, flat } = this, o = s.options, drop = dropNumbers(s); if (!s.live || !o.grid && !drop[3]) return; const cam = this.view(s.camera, vw, vh, null), b = flat.bounds; if (cam.kind > 1) return; let G = this.live.G;
    if (o.grid && (!G || G.w !== T.w || G.h !== T.h)) { if (G) g.free(G.t, G.d, G.f); G = this.live.G = { w: T.w, h: T.h }; G.t = g.tex2(T.w, T.h, gl.RGBA16F, 0, 0, null, gl.NEAREST); G.d = g.rb(T.w, T.h, gl.DEPTH_COMPONENT24, 0, 4); G.f = g.fbo([G.t], G.d); }
    const key = [vw, vh, cam.m, cam.hw, cam.hh, this.geometry, this.poseAt, this.editedAt, this.treeAt].join(); if (o.grid && (G.key !== key || T.n < 3)) {
      G.key = key; g.flat(G.f, vw, vh); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); const q = g.use('geo'), shape = { uVP: M.mul(cam.P(), cam.V), uV: cam.V, uEye: [...cam.eye, cam.flat ? 0 : 1], uFwd: cam.fwd, uMat: m.mat, uTexC: m.colours, uTexD: m.data, uTexN: m.sizes, uFloor: this.floorAt(o), uCentre: b.centre, uSeed: 0 }; g.set(q, shape); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, flat.idx.length, gl.UNSIGNED_INT, 0);
      const many = this.readyCopies(); if (many.length) { g.set(g.use('geoI'), shape); this.drawCopies(many, edgesOf(shape.uVP)); }
    }
    const q = g.use('ground'), draw = (pass, a, z) => { g.flat(T.out, vw, vh); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(a, z); g.set(q, { uG: G ? G.t : null, uGrid: gridNumbers(o, this.floorAt(o)[0], b.radius, true), uDrop: drop, uRes: [vw, vh], uLens: [cam.hw, cam.hh, cam.ox, cam.oy], uFlat: cam.flat ? 1 : 0, uCam: cam.m, uPass: pass }); g.tri(); gl.disable(gl.BLEND); };
    if (drop[3]) draw(0, gl.ONE_MINUS_DST_ALPHA, gl.ONE); if (o.grid) draw(1, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
});
FuseEngine.gridNumbers = gridNumbers; // for tests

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

// ---- the stylised mode's other looks. 'pixel' is the one it has always had, drawn by the programs in 50-shaders.js just as before. The three here have programs of their own,
// made from those by changing a few lines, so a page that never asks for them compiles nothing more and its pictures stay the same to the last bit.
//   cel       light in a few flat bands, ink round shapes and along their edges, drawn at the full size and smoothed
//   handheld  four shades and ordered dither, about 144 dots along the short side
//   console   an early 3D console: about 240 dots, corners that jump to whole dots, pictures laid on without perspective, 15-bit colour
const STYLES = { pixel: { shade: 'shade', geo: 'geo', join: 'join' }, cel: { shade: 'celShade', geo: 'celGeo', join: 'celJoin' }, handheld: { shade: 'shade', geo: 'geo', join: 'handJoin' }, console: { shade: 'conShade', geo: 'conGeo', join: 'conJoin' } };
const SHADES = { // dark to light, in display colours
  green: [[.059, .220, .059], [.188, .384, .188], [.545, .675, .059], [.608, .737, .059]],
  grey: [[.102, .110, .102], [.345, .353, .325], [.643, .651, .584], [.878, .878, .800]],
  warm: [[.176, .094, .129], [.486, .247, .227], [.827, .537, .333], [.984, .886, .690]]
};
// Ready-made sorts of cartoon. Each is a whole set of the cel settings, so changing from one to another leaves nothing behind, and any of them is a place to start from.
const CEL0 = { bands: 3, soft: 0, shadow: .55, line: 2, lineColour: [.05, .04, .08], creases: 1, rim: .25, fade: 0, hull: 0, flat: 0, pop: 0, hatch: 0, dots: 0, shadowColour: [.58, .69, 1] };
const CELS = Object.fromEntries(Object.entries({
  classic: {}, // flat bands and an even line
  street: { line: 1.7, lineColour: [.07, .04, .07], creases: .55, rim: .12, fade: 26, hull: 2.6, flat: .85, pop: .3 }, // bright, clean, thick round people
  comic: { bands: 4, shadow: .68, line: 2.4, lineColour: [.03, .02, .02], creases: 1, rim: .08, fade: 45, hull: 3.4, flat: .7, pop: .12, hatch: .85, shadowColour: [1, .86, .78] }, // heavy ink and pen strokes in the shade
  racer: { bands: 2, shadow: .42, line: 1.1, lineColour: [.10, .08, .14], creases: .25, rim: .35, fade: 18, hull: 1.6, flat: 1, pop: .5, shadowColour: [.55, .62, 1] }, // thin line, strong flat colour
  hero: { bands: 2, shadow: .8, line: 2.6, lineColour: [.02, .01, .04], creases: .35, rim: .5, fade: 24, hull: 4.6, flat: .95, pop: .45, dots: .8, shadowColour: [.72, .55, 1] }, // thick ink, dark shade, printed dots
  storybook: { bands: 4, soft: .7, shadow: .32, line: 1, lineColour: [.22, .15, .14], creases: 0, rim: .1, fade: 14, hull: 1.4, flat: .6, pop: .08, shadowColour: [.8, .74, 1] } // soft and light, hardly any line
}).map(([k, v]) => { const c = { ...CEL0, ...v }; for (const n of ['lineColour', 'shadowColour']) c[n] = Object.freeze([...c[n]]); return [k, Object.freeze(c)]; }));
// a few flat tones in place of a picture's own, and what a pen or a printer leaves in the shade. Both are fixed to the screen
const PAINT = `uniform vec4 uMark; uniform vec3 uPaintS;
vec3 painted(vec3 c0,float q,float w0){ float v=max(lum(c0),1e-3),z=log2(v)*q,f=fwidth(z),w=w0>0.?w0:clamp(f*1.2,.12,1.),t=exp2((floor(z)+smoothstep(.5-w*.5,.5+w*.5,fract(z)))/q); vec3 c=c0*mix(1.,t/v,uPaint.x*(1.-smoothstep(.6,1.6,f))); return max(mix(vec3(lum(c)),c,1.+uPaint.y),vec3(0.)); }
float marks(float dark){ if(uMark.x+uMark.y<=0.||dark<.02)return 1.; vec2 q=gl_FragCoord.xy/uMark.z; float l=abs(fract((q.x+q.y)*.75)-.5)*2.,h=1.-smoothstep(dark*.42,dark*.42+.22,l),l2=abs(fract((q.x-q.y)*.75)-.5)*2.; h=max(h,(1.-smoothstep(.2,.42,l2))*smoothstep(.75,1.,dark)); float r=dark*.6,d=1.-smoothstep(r-.12,r+.12,length(fract(vec2(q.x+q.y,q.x-q.y)*.6)-.5)); return 1.-.5*max(h*uMark.x,d*uMark.y); }
`;
const STYLE_SETS = { cel: { bands: [2, 4], soft: [0, 1], shadow: [0, 1], line: [0, 8], creases: [0, 1], rim: [0, 1], fade: [0, 1e6], hull: [0, 12], flat: [0, 1], pop: [0, 1], hatch: [0, 1], dots: [0, 1], lineColour: 3, shadowColour: 3 }, handheld: { rows: [16, 1080], dither: [0, 1], contrast: [.25, 4], outline: [0, 1], palette: 'shades' }, console: { rows: [16, 1080], snap: [0, 8], affine: [0, 1], texels: [8, 4096], levels: [2, 256], dither: [0, 1], outline: [0, 1], fog: [0, 1e6], fogColour: 3 } };
const threeOf = v => Array.isArray(v) && v.length === 3 && v.every(x => x >= 0 && x <= 1), fourOf = v => Array.isArray(v) && v.length === 4 && v.every(threeOf);
function checkStylised(d) {
  if (d == null || typeof d !== 'object') return; if (d.style !== undefined) oneOf(d.style, Object.keys(STYLES), 'style');
  for (const k in STYLE_SETS) { const set = d[k]; if (set == null) continue; if (typeof set !== 'object') throw unsure(`${k} is a list of settings: ${Object.keys(STYLE_SETS[k]).join(', ')}.`); for (const n in set) {
    const rule = STYLE_SETS[k][n], v = set[n]; if (v === undefined) continue; if (!rule) throw unsure(`${k} has no setting called ${n}: it has ${Object.keys(STYLE_SETS[k]).join(', ')}.`);
    if (rule === 3) { if (!(threeOf(v) || v === null && n === 'fogColour')) throw unsure(`${n} is three numbers from 0 to 1.`); }
    else if (rule === 'shades') { if (!(fourOf(v) || typeof v === 'string' && Object.hasOwn(SHADES, v))) throw unsure(`palette is ${Object.keys(SHADES).join(', ')}, or four colours from dark to light, each three numbers from 0 to 1.`); }
    else if (!(+v >= rule[0] && +v <= rule[1])) throw unsure(`${n} is a number from ${rule[0]} to ${rule[1]}.`); } }
}
const styleFor = (mode, options) => mode === 'stylised' && options.stylised && STYLES[options.stylised.style] ? options.stylised.style : mode === 'stylised' ? 'pixel' : null;
// how many of the picture's dots make one of the style's own
const cellOf = (style, o, w, h) => style === 'pixel' ? Math.max(1, Math.round(h / o.stylised.rows)) : style === 'handheld' || style === 'console' ? Math.max(1, Math.round(Math.min(w, h) / o.stylised[style].rows)) : 1;

// a soft-edged shadow is looked up in a different pattern at each dot, which would show as grain in flat colours and in big dots: here they all use the same one
const STEADY_SHADOW = [['float a=noise1(gl_FragCoord.xy)*6.2832,sum=0.;', 'float a=0.,sum=0.;'], ['*r*uSlot[s].y,', '*r*uSlot[s].y*.45,']], change = (src, list) => list.reduce((s, [a, b]) => put1(s, a, b), src);
// How much of the light that could fall here does, as a part of one: that is what is cut into bands, so they fall in the same places in a dim room as in the sun.
const CEL_FS = change(SHADE_FS, [...STEADY_SHADOW, ['uniform bool uStand;', 'uniform bool uStand; uniform vec4 uToon,uPaint;'], ['vec3 shIrr(', PAINT + 'vec3 shIrr('],
  [' for(int i=0;i<uLightN;i++){', ' vec3 tD=vec3(0.),tP=vec3(0.),tC=vec3(0.); float tK=0.,tH=0.;\n for(int i=0;i<uLightN;i++){'],
  ['E*=tail(d,v.a); }', 'E*=tail(d,v.a); }\n  { vec3 e=L*lum(E)/PI; if(ty==0)tD+=e; else tP+=e; tC+=E/PI; }'],
  [' if(only)sun+=lum(E)', ' tK+=lum(E)/PI*nd*sh; tH=max(tH,pow(clamp(dot(N,normalize(L+V)),0.,1.),exp2(1.+9.*(1.-rough)))*step(.4,sh)); if(only)sun+=lum(E)'],
  [' float al1=m.mode==2', ` { vec3 a0=max(uSH[0]*uEnvK,vec3(0.)),a1=vec3(lum(uSH[3]*uEnvK),lum(uSH[1]*uEnvK),lum(uSH[2]*uEnvK)); float A0=lum(a0),A1=length(a1),lo=max(0.,A0-A1),far=length(tP),top=length(tD)+far+A0+A1;
  float x=clamp((tK+lum(max(shIrr(envTurn(N))*uEnvK,vec3(0.)))-lo)/max(top-lo,1e-6),0.,1.),y=pow(x,.8)*uToon.x,w=clamp(max(fwidth(y),uToon.y),.02,1.),lv=clamp((floor(y)+smoothstep(1.-w,1.,fract(y)))/(uToon.x-1.),0.,1.);
  float z=log2(max(far,1e-6))*1.5,zw=clamp(max(fwidth(z),uToon.y),.02,1.),near=far>1e-5?exp2((floor(z)+smoothstep(1.-zw,1.,fract(z))+.5)/1.5):0.; // pools of light come in steps too
  vec3 all=tC+a0,hl=all/max(lum(all),1e-6),ha=mix(hl,a0/max(A0,1e-6),A0>1e-5?.5:0.); float M=(length(tD)+near+A0+A1)*.88,g=smoothstep(.5,.5+max(.06,uToon.y*.5),tH)*clamp(1.35-rough*1.8,0.,1.);
  if(uPaint.x>0.||uPaint.y>0.)m.base.rgb=painted(m.base.rgb,1.7,.5); vec3 tone=mix(vec3(1.),uPaintS,uPaint.x>0.?.6*(1.-lv):0.)*marks(1.-lv);
  df=m.base.rgb*tone*(1.-.35*m.metal)*(1.-m.trans)*mix(ha,hl,lv)*M*mix(1.-uToon.z,1.,lv); sp=mix(vec3(1.),m.base.rgb,m.metal)*g*M*.6; cf=0.; cs=vec3(0.); }
 float al1=m.mode==2`]]);

// Ink. A dot is on a line when something nearer stands in front of the surface it is on, or when the surface turns sharply there. "In front" is measured from the surface itself, so a floor or a hill
// seen along its length is not taken for a step, one dot by itself is not a line (a sliver in a model would be a speck of ink), and it has to be a fair part of the height of the view, so far off things do not fill up with ink. The pen is as wide wherever it is.
const CEL_JOIN = put1(JOIN2_FS.replace(/\n float ed=0\.;[^\n]*\n/, () => `
 float ed=0.; if(uInk.w>0.&&uPen.x>0.){ bool none=g.w<=0.; vec3 P=at(vUv,g.w),n=none?vec3(0.,0.,1.):normalize(g.xyz); bool folk=!none&&length(g.xyz)<.75&&length(g.xyz)>.375; float inner=0.,outer=0.,first=none?1e6:g.w; for(int i=0;i<16;i++){ float a=float(i)*.7854+(i<8?0.:.3927); vec2 j=vUv+vec2(cos(a),sin(a))*uPen.x*(i<8?1.:.5)*e; vec4 s=texture(uG,j); if(s.w==0.||s.w<0.&&(none||base))continue; s.w=abs(s.w); if(length(s.xyz)<.75)continue; /* skip fine surfaces and people with their own ink */ float k=0.;
  if(none)k=1.; else { float t=(uFlat>.5?1.:s.w)*uLens.y*.016,in1=dot(at(j,s.w)-P,n); if(s.w<g.w)k=smoothstep(t,2.*t,in1); if(i>7&&abs(in1)<2.*t&&!base)k=max(k,smoothstep(.72,.5,dot(normalize(s.xyz),n))*uPen.y); } if(k>0.)first=min(first,s.w); if(i<8)outer+=k; else inner+=k; } float far=uInkFar>0.?first/uInkFar:0.; ed=folk?0.:max(clamp(inner-1.,0.,1.),clamp(outer*.65-.45,0.,1.)*(1.-smoothstep(.08,.45,far)))*(1.-smoothstep(.22,.9,far)); if(uInkFar>0.&&!none)ed*=max(smoothstep(.03,.08,(g.w-first)/g.w),smoothstep(.1,.3,abs(dot(n,normalize(P))))); } // thinner, then fainter, then gone
 if(uPen.z>0.&&g.w>0.&&!base){ vec3 n=normalize(g.xyz); float s=length(n.xy),t=(uFlat>.5?1.:g.w)*uLens.y*.05; vec2 j=vUv+n.xy/max(s,1e-4)*uPen.w*e; vec4 b=texture(uG,j); if(s>.45&&(b.w==0.||dot(at(vUv,g.w)-at(j,abs(b.w)),n)>t))c.rgb+=(c.rgb*1.1+.12*c.a)*uPen.z*smoothstep(-.35,.05,n.y); } // light caught along the rim, on the upper side
 if(uInkOnly){ float k=ed*uInk.w; o=vec4(mix(c.rgb,uInk.rgb*uInk.rgb,k),max(c.a,k)); return; } // before a lens, so the ink goes soft with what it is drawn on
`), 'uniform vec4 uBack,uFx,uCrush;', 'uniform vec4 uBack,uFx,uCrush,uInk,uPen; uniform float uInkFar; uniform bool uInkOnly;').replace(' r=mix(r,r*vec3(.10,.09,.16),ed*uFx.w); c.a=max(c.a,ed*uFx.w);', ' r=mix(r,uInk.rgb,ed*uInk.w); c.a=max(c.a,ed*uInk.w);');
if (!CEL_JOIN.includes('uPen.z>0.') || !CEL_JOIN.includes('r,uInk.rgb')) throw Error('The join shader has changed: see the ink in 71-styles.js');

const CRUSH = 'r=pow(r,vec3(.94))*vec3(1.03,1.,.96); r=(r-.5)*1.06+.5; r=floor(clamp(r+bayer(px)*uCrush.y/uCrush.x,0.,1.)*uCrush.x+.5)/uCrush.x;';
// An outline is dark on what is light and light on what is dark: with four shades a dark shape on a dark ground would be lost.
const HAND_JOIN = change(JOIN2_FS, [[' r=mix(r,r*vec3(.10,.09,.16),ed*uFx.w);', ' r=mix(r,mix(vec3(.52),r*.1,smoothstep(.2,.32,dot(r,vec3(.299,.587,.114)))),ed*uFx.w);'], ['uniform vec4 uBack,uFx,uCrush;', 'uniform vec4 uBack,uFx,uCrush; uniform vec3 uShades[4];'], [CRUSH, 'r=uShades[int(floor(clamp((dot(r,vec3(.299,.587,.114))-.5)*uCrush.z+.5+bayer(px)*uCrush.y/3.,0.,1.)*3.+.5))];']]);
const CON_JOIN = change(JOIN2_FS, [['uniform vec4 uBack,uFx,uCrush;', 'uniform vec4 uBack,uFx,uCrush,uFog; uniform float uFogEnd;'], [CRUSH, 'r=floor(clamp(r+bayer(px)*uCrush.y/uCrush.x,0.,1.)*uCrush.x+.5)/uCrush.x;'],
  [' float had=c.a;', ' float mist=uFogEnd>0.&&g.w>0.?clamp((length(at(vUv,g.w))/uFogEnd-.4)/.6,0.,1.):0.; if(uFog.w<=0.)c*=1.-mist;\n float had=c.a;'], [' r=mix(r,r*vec3(.10,.09,.16),ed*uFx.w);', ' if(uFog.w>0.)r=mix(r,uFog.rgb,mist*had); r=mix(r,r*vec3(.10,.09,.16),ed*uFx.w*(1.-mist));'], ['c.a=max(c.a,ed*uFx.w);', 'c.a=max(c.a,ed*uFx.w*(1.-mist));']]);
// Corners go to the nearest whole dot, and a picture's place is spread evenly over the screen: each is sent multiplied by its corner's depth, with the depth beside it, which undoes what the card does for perspective.
// A corner behind the camera has no place on the screen, so it stays as it is and counts as very near. Games of the time cut a floor into many small pieces to keep it in hand. Ours may be two triangles
// a hundred metres long, so how far a picture may stray is held to about a tenth of it: it bends and jumps at the seams, and can still be made out.
const CON_VS = change(DRAW_VS, [['out vec4 vUv,vCol;', 'uniform vec4 uSnap; out vec4 vUv,vUvW,vCol; out float vW;'], ['gl_Position=uVP*vec4(aPos,1.); }', 'vec4 p=uVP*vec4(aPos,1.); vW=max(p.w,1e-3); vUvW=vec4(aUv,aUv1)*vW; if(uSnap.z>0.&&p.w>1e-3){ vec2 s=uSnap.xy/uSnap.z; p.xy=floor(p.xy/p.w*s+.5)/s*p.w; } gl_Position=p; }']]);
const conFrag = s => change(s, [['//parts', partsOf(PARTS.filter(p => p !== 'BUMP')) + 'uniform float uDots;'], ['in vec4 vUv,vCol;', 'in vec4 vUv,vUvW,vCol; in float vW; uniform vec4 uSnap;\nvec4 bent(){ vec4 d=vUvW/vW-vUv; return vUv+d*uSnap.w*.1/(.1+vec2(length(d.xy),length(d.zw)).xxyy); }\n#define vUv bent()\n'], ['Ng=normalize(cross(dFdx(vP),dFdy(vP))); if(dot(Ng,V)<0.)Ng=-Ng; vec3 N=normalize(vN); return dot(N,Ng)<0.?-N:N;', 'vec3 N=normalize(vN); if(dot(N,V)<-.25)N=-N; Ng=N; return N;'],
  ['textureGrad(S,vec3(uvFix(T,UV,N),T.x),T.y>15.?vec2(0.):gx,T.y>15.?vec2(0.):gy)', 'chunky(S,T,uvFix(T,UV,N),N)'], ['vec2 turned(', 'vec4 chunky(sampler2DArray S,vec4 T,vec2 uv,float N){ float n=T.y>15.?N:min(N,uDots); return textureLod(S,vec3((floor(uv*n)+.5)/n,T.x),log2(N/n)); } // one dot of a small picture, and never a mixture\nvec2 turned(']]);
const CON_FS = change(conFrag(SHADE_FS), [...STEADY_SHADOW, ['dif=m.base.rgb*(1.-m.metal)*', 'dif=m.base.rgb*(1.-.7*m.metal)*'], [' float al1=m.mode==2', ' sp*=.3; float al1=m.mode==2']]), CON_GEO = conFrag(GEO_FS);
// A quarter in the sides flag opts out of cel outlines. A quarter-length
// normal preserves direction and depth, distinct from half-length character
// normals. An object in front can still draw its outline over this surface.
const CEL_GEO = change(GEO_FS, [['mat3(uV)*N,', 'mat3(uV)*N*(fract(mt(vM,3).y)>.125?.25:1.),']]);
Object.assign(PROGRAMS, { celGeo: [DRAW_VS, CEL_GEO], celShade: [DRAW_VS, CEL_FS], celJoin: [FULL, CEL_JOIN], handJoin: [FULL, HAND_JOIN], conShade: [CON_VS, CON_FS], conGeo: [CON_VS, CON_GEO], conJoin: [FULL, CON_JOIN] });

// what those programs are told, on top of what every mode is
const styleNumbers = (style, o, w, h) => {
  const k = o.stylised[style]; if (style === 'cel') { const px = Math.max(1, k.line * h / 720); return { draw: { uToon: [Math.round(k.bands), k.soft, k.shadow, 0], uPaint: [k.flat || 0, k.pop || 0, (k.hull || 0) * 2 / 720, k.hull || 0], uPaintC: k.lineColour, uMark: [k.hatch || 0, k.dots || 0, 7 * h / 720, 0], uPaintS: (s => { const l = .2126 * s[0] + .7152 * s[1] + .0722 * s[2]; return s.map(v => v / Math.max(l, .05)); })(k.shadowColour || CEL0.shadowColour) }, join: { uInkOnly: false, uInkFar: k.fade || 0, uInk: [...k.lineColour, k.line > 0 ? 1 : 0], uPen: [px, k.creases, k.rim, Math.max(1.5, 3.5 * h / 720)] }, fx: [0, .2, 0, 0], crush: [0, 0, 0, 0] }; }
  if (style === 'handheld') return { draw: {}, join: { uShades: (typeof k.palette === 'string' ? SHADES[k.palette] : k.palette).flat() }, fx: [.5, .3, 0, .85 * k.outline], crush: [4, k.dither, k.contrast, 0] };
  return { draw: { uSnap: [w / 2, h / 2, +k.snap, +k.affine], uDots: k.texels }, join: { uFogEnd: k.fog, uFog: k.fogColour ? [...k.fogColour, 1] : [0, 0, 0, 0] }, fx: [.5, .3, 0, .85 * k.outline], crush: [k.levels - 1, k.dither, 0, 0] };
};
FuseEngine.STYLES = Object.keys(STYLES); FuseEngine.SHADES = SHADES; FuseEngine.CELS = Object.freeze(CELS);

// ---- for editors: change a loaded model where it lies and find what is under the pointer
const COS35 = Math.cos(35 * Math.PI / 180), unsure = m => new FuseError('unsupported', m);
const numbers = (a, what, each, many) => {
  if (!a || typeof a !== 'object' || typeof a.length !== 'number') throw unsure(`${what} must be a list of numbers.`); if (a.length % each || many != null && a.length !== many * each) throw unsure(`${what} must hold ${many === 1 ? each + ' numbers' : `${each} numbers for each ${many != null ? 'corner, ' + many * each + ' in all' : 'one'}`}, not ${a.length}.`);
  let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * 0; if (s !== 0) throw unsure(`${what} holds something that is not a number, at ${Array.from(a).findIndex(v => !Number.isFinite(v))}.`); return a;
};
// a node or a mesh by its place in the file, or by the first with that name
const findIn = (list, target, what) => { const i = typeof target === 'number' ? target : list.findIndex(x => x && x.name === target); if (!list[i] || list[i].gone) throw unsure(`There is no ${what} called ${target}.`); return i; };

// Expand RGB once, straight into the owned buffer for contiguous edits.
function expandRGB(colours, count, out = new Float32Array(count * 4), at = 0) {
  for (let i = 0; i < count * 3; i += 3, at += 4) {
    out[at] = colours[i]; out[at + 1] = colours[i + 1]; out[at + 2] = colours[i + 2]; out[at + 3] = 1;
  }
  return out;
}

// What an edit asks for, checked before anything is touched. Numbering is the caller's own: `from` leads back to it where corners were split on opening.
function checkMesh(p, d) {
  if (!d || typeof d !== 'object') throw unsure('Say what to change: positions, normals, colours, uvs or indices.'); const now = p.from ? p.given : p.pos.length / 3, r = d.range; let start = 0, count, n = now;
  if (r) { start = r.start; count = r.count; if (!Number.isInteger(start) || !Number.isInteger(count) || start < 0 || count < 1 || start + count > now) throw unsure(`That range is outside the mesh, which has ${now} corners.`); if (d.indices || r.indexStart != null) {
      if (!d.indices || !Number.isInteger(r.indexStart) || r.indexStart < 0 || r.indexStart % 3 || r.indexStart + d.indices.length > p.idx.length) throw unsure('Give an indexStart on a triangle boundary and indices that fit.');
      if (p.from || p.joints || p.targets.length || p.tan || !d.positions || !d.normals) throw unsure('A triangle range needs an indexed static mesh with positions and normals and no tangents.');
    } }
  else { if (d.positions) n = numbers(d.positions, 'positions', 3).length / 3; count = n; }
  if (!n) throw unsure('A mesh cannot be emptied: hide its node with setVisible() instead.'); if (r && d.positions) numbers(d.positions, 'positions', 3, count); if (d.normals) numbers(d.normals, 'normals', 3, count); if (d.uvs) numbers(d.uvs, 'uvs', 2, count); if (d.uvs1) numbers(d.uvs1, 'uvs1', 2, count);
  if (d.colours) numbers(d.colours, 'colours', d.colours.length === count * 3 ? 3 : 4, count); if (!d.positions && !d.normals && !d.uvs && !d.uvs1 && !d.colours && !d.indices && !d.joints && !d.weights) throw unsure('Say what to change: positions, normals, colours, uvs or indices.');
  let idx = d.indices || null; if (idx) { if (!idx.length || idx.length % 3) throw unsure('indices must hold three numbers for each triangle.'); for (let i = 0; i < idx.length; i++) if (!(idx[i] >= 0 && idx[i] < n) || idx[i] % 1) throw unsure(`indices points at a corner that is not there, at ${i}.`); const was = p.from || p.idx; if (n === now && idx.length === was.length) { let i = 0; while (i < idx.length && idx[i] === was[i]) i++; if (i === idx.length) idx = null; } }
  else if (n !== now) { if (n % 3) throw unsure('Send indices when the number of corners changes.'); idx = Uint32Array.from({ length: n }, (_, i) => i); }
  if (r && (d.joints || d.weights)) throw unsure('A range is for corners only: send joints and weights for the whole mesh.'); const bones = bonesOf(d, n); if (n !== now && (p.targets.length || p.joints && !bones)) throw unsure(p.targets.length ? 'The number of corners in a morphing mesh cannot change: open the model again.' : 'Send joints and weights too when the number of corners in a skinned mesh changes.'); return { start, count, n, idx, bones };
}
// Which corners share a place, and so their shading, and which triangles meet there. Taken from the shape before it is changed, so a hard edge in a file with its own normals stays hard.
function meeting(p) {
  const N = p.pos.length / 3, T = p.idx.length / 3; let g = weld(p.pos, null).idx; if (!p.from) { const k = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const q = pack(p.nrm[i * 3], p.nrm[i * 3 + 1], p.nrm[i * 3 + 2]); k[i * 3] = g[i]; k[i * 3 + 1] = q & 65535; k[i * 3 + 2] = q >>> 16; } g = weld(k, null).idx; }
  let G = 0; for (let i = 0; i < N; i++) if (g[i] >= G) G = g[i] + 1; const sort = (n, of) => { const at = new Uint32Array(G + 1), list = new Uint32Array(n); for (let i = 0; i < n; i++) at[of(i) + 1]++; for (let i = 0; i < G; i++) at[i + 1] += at[i]; const put = at.slice(); for (let i = 0; i < n; i++) list[put[of(i)]++] = i; return { at, list }; };
  return { g, G, tris: sort(T * 3, i => g[p.idx[i]]), all: sort(N, i => g[i]), fn: new Float32Array(T * 3), fresh: false };
}
// normals again, for the corners in `moved` and everything that touches them, or for all. Returns the list of corners whose shading changed, or null for all.
function shadeAgain(p, moved) {
  const { g, G, tris, all, fn, fresh } = p.near, { pos, nrm, idx } = p, T = idx.length / 3, turn = t => { const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]; fn[t * 3] = uy * vz - uz * vy; fn[t * 3 + 1] = uz * vx - ux * vz; fn[t * 3 + 2] = ux * vy - uy * vx; };
  if (!fresh || !moved) for (let t = 0; t < T; t++) turn(t); p.near.fresh = true; let mark = null; const out = moved ? [] : null;
  if (moved) { mark = new Uint8Array(G); const seen = new Uint8Array(T), met = new Uint8Array(G); for (const v of moved) { const j = g[v]; if (met[j]) continue; met[j] = mark[j] = 1; for (let i = tris.at[j]; i < tris.at[j + 1]; i++) { const t = tris.list[i] / 3 | 0; if (seen[t]) continue; seen[t] = 1; if (fresh) turn(t); for (let k = 0; k < 3; k++) mark[g[idx[t * 3 + k]]] = 1; } } }
  const put = (v, x, y, z) => { const l = Math.hypot(x, y, z); if (l > 0) { nrm[v * 3] = x / l; nrm[v * 3 + 1] = y / l; nrm[v * 3 + 2] = z / l; } }; // a corner with no surface left keeps the way it faced
  for (let j = 0; j < G; j++) {
    if (mark && !mark[j]) continue; const a = tris.at[j], b = tris.at[j + 1]; if (out) for (let i = all.at[j]; i < all.at[j + 1]; i++) out.push(all.list[i]);
    if (!p.from) { let x = 0, y = 0, z = 0; for (let i = a; i < b; i++) { const f = (tris.list[i] / 3 | 0) * 3; x += fn[f]; y += fn[f + 1]; z += fn[f + 2]; } for (let i = all.at[j]; i < all.at[j + 1]; i++) put(all.list[i], x, y, z); continue; }
    for (let i = a; i < b; i++) { const c = tris.list[i], f = (c / 3 | 0) * 3, X = fn[f], Y = fn[f + 1], Z = fn[f + 2], L = Math.hypot(X, Y, Z) || 1; let x = 0, y = 0, z = 0; for (let k = a; k < b && k < a + 64; k++) { const h = (tris.list[k] / 3 | 0) * 3, A = fn[h], B = fn[h + 1], C = fn[h + 2]; if ((X * A + Y * B + Z * C) / (L * (Math.hypot(A, B, C) || 1)) > COS35) { x += A; y += B; z += C; } } put(idx[c], x, y, z); }
  } return out;
}

// ---- the search tree for the pointer: the path tracer's own, on the page's thread, kept in step rather than built again when corners move
const treeCost = T => { let s = 0; for (let o = 0; o < T.nodes.length; o += 8) { const N = T.nodes, a = N[o + 4] - N[o], b = N[o + 5] - N[o + 1], c = N[o + 6] - N[o + 2]; if (a >= 0) s += a * b + b * c + c * a; } return s; };
function refit(T, pos, stride, idx) { // a branch always comes after the one that leads to it, so going backwards does the inside first
  const N = T.nodes, F = T.order; for (let o = N.length - 8; o >= 0; o -= 8) { const r = N[o + 3], n = N[o + 7]; let a = 1e30, b = 1e30, c = 1e30, d = -1e30, e = -1e30, f = -1e30;
    if (r >= 0) for (let q = r * 16, k = 0; k < 2; k++, q += 8) { if (N[q] < a) a = N[q]; if (N[q + 1] < b) b = N[q + 1]; if (N[q + 2] < c) c = N[q + 2]; if (N[q + 4] > d) d = N[q + 4]; if (N[q + 5] > e) e = N[q + 5]; if (N[q + 6] > f) f = N[q + 6]; }
    else for (let i = -r - 1, to = i + n; i < to; i++) for (let k = 0; k < 3; k++) { const v = idx[F[i] * 3 + k] * stride, x = pos[v], y = pos[v + 1], z = pos[v + 2]; if (x < a) a = x; if (x > d) d = x; if (y < b) b = y; if (y > e) e = y; if (z < c) c = z; if (z > f) f = z; }
    N[o] = a; N[o + 1] = b; N[o + 2] = c; N[o + 4] = d; N[o + 5] = e; N[o + 6] = f; } return T;
}
const TODO = new Int32Array(128), WHEN = new Float64Array(128);
// the nearest triangle a ray meets between t0 and t1, from either side: { t, triangle } or null
function nearest(T, pos, stride, idx, o, d, t0, t1) {
  const N = T.nodes, F = T.order, [ox, oy, oz] = o, [dx, dy, dz] = d, ix = 1 / (dx || 1e-300), iy = 1 / (dy || 1e-300), iz = 1 / (dz || 1e-300), S = 1 + 1e-7; let best = t1, tri = -1, sp = 0; TODO[sp] = 0; WHEN[sp++] = t0;
  const enter = q => { const a = (N[q] - ox) * ix, b = (N[q + 4] - ox) * ix, c = (N[q + 1] - oy) * iy, e = (N[q + 5] - oy) * iy, f = (N[q + 2] - oz) * iz, g = (N[q + 6] - oz) * iz, lo = Math.max(Math.min(a, b), Math.min(c, e), Math.min(f, g), t0), hi = Math.min(Math.max(a, b), Math.max(c, e), Math.max(f, g), best); return lo <= hi + Math.abs(hi) * 1e-6 ? lo : Infinity; };
  while (sp) {
    if (WHEN[--sp] > best) continue; const n = TODO[sp] * 16; let far = -1, farAt = 0; const A = enter(n), B = enter(n + 8);
    for (const [q, at] of A <= B ? [[n, A], [n + 8, B]] : [[n + 8, B], [n, A]]) {
      if (at === Infinity || at > best) continue; const r = N[q + 3]; if (r >= 0) { if (far < 0) { far = r; farAt = at; } else { TODO[sp] = r; WHEN[sp++] = at; } continue; }
      for (let i = -r - 1, to = i + N[q + 7]; i < to; i++) { const t = F[i], a = idx[t * 3] * stride, b = idx[t * 3 + 1] * stride, c = idx[t * 3 + 2] * stride, ax = pos[a], ay = pos[a + 1], az = pos[a + 2], ex = pos[b] - ax, ey = pos[b + 1] - ay, ez = pos[b + 2] - az, fx = pos[c] - ax, fy = pos[c + 1] - ay, fz = pos[c + 2] - az, hx = dy * fz - dz * fy, hy = dz * fx - dx * fz, hz = dx * fy - dy * fx, g = ex * hx + ey * hy + ez * hz; if (!g) continue; const k = 1 / g, qx = ox - ax, qy = oy - ay, qz = oz - az, u = (qx * hx + qy * hy + qz * hz) * k; if (!(u >= -1e-7 && u <= S)) continue; const rx = qy * ez - qz * ey, ry = qz * ex - qx * ez, rz = qx * ey - qy * ex, v = (dx * rx + dy * ry + dz * rz) * k; if (!(v >= -1e-7 && u + v <= S)) continue; const x = (fx * rx + fy * ry + fz * rz) * k; if (x >= t0 && x < best) { best = x; tri = t; } }
    }
    if (far >= 0) { TODO[sp] = far; WHEN[sp++] = farAt; } // the nearer one was put away last, so it is looked at first
  } return tri < 0 ? null : { t: best, triangle: tri };
}

// ---- places: a matrix as a move, a turn and a size
function untrs(m) {
  const s = [0, 4, 8].map(i => Math.hypot(m[i], m[i + 1], m[i + 2])); if (M.det3(m) < 0) s[0] = -s[0]; const R = [0, 1, 2].map(c => [0, 1, 2].map(r => s[c] ? m[c * 4 + r] / s[c] : +(c === r))), [[a, b, c], [d, e, f], [g, h, i]] = R, tr = a + e + i;
  let q; if (tr > 0) { const k = 2 * Math.sqrt(1 + tr); q = [(f - h) / k, (g - c) / k, (b - d) / k, k / 4]; } else if (a > e && a > i) { const k = 2 * Math.sqrt(1 + a - e - i); q = [k / 4, (d + b) / k, (g + c) / k, (f - h) / k]; } else if (e > i) { const k = 2 * Math.sqrt(1 + e - a - i); q = [(d + b) / k, k / 4, (h + f) / k, (g - c) / k]; } else { const k = 2 * Math.sqrt(1 + i - a - e); q = [(g + c) / k, (h + f) / k, k / 4, (b - d) / k]; }
  const l = Math.hypot(...q) || 1; return { t: [m[12], m[13], m[14]], r: q.map(v => v / l), s };
}
const matrixOf = m => [...numbers(m, 'matrix', 16, 1)];
function placeOf(n, x) { // what a node becomes
  if (!x || typeof x !== 'object') throw unsure('Give 16 numbers, or translation, rotation and scale.'); const m = x.length != null ? x : x.matrix; if (m) { const k = matrixOf(m); return { m: k, ...untrs(k) }; }
  if (!x.translation && !x.rotation && x.scale == null) throw unsure('Give 16 numbers, or translation, rotation and scale.'); const is = n.m ? untrs(n.m) : n, r = x.rotation ? [...numbers(x.rotation, 'rotation', 4, 1)] : [...is.r], l = Math.hypot(...r); if (!l) throw unsure('rotation must be a quaternion: x, y, z, w.');
  return { m: null, t: x.translation ? [...numbers(x.translation, 'translation', 3, 1)] : [...is.t], r: r.map(v => v / l), s: x.scale == null ? [...is.s] : [...numbers(typeof x.scale === 'number' ? [x.scale, x.scale, x.scale] : x.scale, 'scale', 3, 1)] };
}

const EDIT = {
  // Edits are taken at once. While a finished picture is being drawn they wait for it, so it is all of one shape.
  edit(fn, copy) { if (this.dead) this.check(); if (!this.flat) throw new FuseError('bad-file', 'Open a model first.'); if (this.busy) { const flat = this.flat; if (copy) copy(); this.later.push(() => { if (this.flat === flat) fn(); }); } else fn(); },
  catchUp() { this.batch(() => { for (const f of this.later.splice(0)) try { if (!this.dead) f(); } catch (e) { this.emit('error', e); } }); },
  // the card has the new shape: everything worked out from the old one is out of date, but nothing is worked out again until it is wanted
  altered(lines) {
    const { m, flat } = this; this.geometry++; this.editedAt = performance.now(); this.info.bounds = flat.bounds; this.info.triangles = flat.triangles + flat.copied.triangles; this.info.vertices = flat.vertices + flat.copied.vertices; if (m) { m.parts = null; m.inKey = null; if (lines && m.lines) { m.linesOld = true; if (this.mode !== 'wireframe' || lines === 'now') this.settle(); else { clearTimeout(this.settling); this.settling = setTimeout(() => { if (!this.busy && this.settle()) this.touch(); }, 250); } } } this.touch();
  },
  // the list of edges is slow to make, so while a mesh is being shaped the old one is kept until the hand stops
  settle() { const m = this.m; if (!m || !m.linesOld) return false; m.linesOld = false; this.g.free(m.lines, m.lineVao); m.lines = null; return true; },
  get onCard() { return !this.lost && !this.gl.isContextLost() && this.m; },
  sendCorners(from, to) { if (!(to > from)) return; const { gl, m, flat } = this; gl.bindBuffer(gl.ARRAY_BUFFER, m.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, from * STRIDE * 4, flat.u, from * STRIDE, (to - from) * STRIDE); },
  sendOrder(from, count) { const { gl, m, flat } = this; flat.indexChanged = false; if (!count) return; gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ibo); gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, from * 4, flat.idx, from, count); },
  sendAll() { const { g, gl, m, flat } = this; flat.indexChanged = false; this.bendAgain(); gl.bindVertexArray(null); for (const [kind, b, d] of [[gl.ARRAY_BUFFER, m.vbo, flat.buf], [gl.ELEMENT_ARRAY_BUFFER, m.ibo, flat.idx]]) { gl.bindBuffer(kind, b); gl.bufferData(kind, d, gl.DYNAMIC_DRAW); const h = g.held.get(b); if (h) { g.bytes += d.byteLength - h.bytes; h.bytes = d.byteLength; } } },

  // Transient material relief in the raster passes. Keep one texture per
  // opened scene and use the same map for each camera drawing that scene.
  updateSurfaceRelief(info, pixels, grain = 0) {
    if (this.dead || !this.flat) return this.edit(() => {});
    if (info != null) {
      if (info.length !== 4 || !Array.from(info).every(Number.isFinite) || !(info[3] > 0) || !Number.isInteger(info[2]) || info[2] < 0 || info[2] >= this.flat.materials.length) throw unsure('Give the centre X and Z, material index and positive inverse width.');
      if (!(pixels instanceof Uint8Array) || pixels.length !== 256 * 256 * 4) throw unsure('Surface relief takes a 256 by 256 RGBA byte map.');
      if (!Number.isFinite(grain) || grain < 0 || grain > 2) throw unsure('Ground grain must be between 0 and 2.');
    }
    this.edit(() => {
      const { m, g, gl } = this;
      if (!m || !this.onCard) return;
      if (info == null) { m.contactInfo = null; m.groundGrain = 0; return; }
      this.plainDots();
      if (!m.contactTex) m.contactTex = g.tex2(256, 256, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, pixels, gl.LINEAR);
      else {
        gl.bindTexture(gl.TEXTURE_2D, m.contactTex);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 256, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      }
      m.contactInfo = Array.from(info); m.groundGrain = grain;
    }, () => { if (info != null) { info = Array.from(info); pixels = new Uint8Array(pixels); } });
  },

  // Several separate patches of the same rigid mesh. Validate the full set
  // before touching any corners, then pose and measure the scene just once.
  updateMeshRuns(target, runs) {
    if (this.dead || !this.flat) return this.edit(() => {});
    if (!Array.isArray(runs)) throw unsure('Give a list of corner ranges.');
    if (!runs.length) return;
    if (!this.busy) this.arrange();
    const check = () => {
      const all = this.flat.model.meshes, { prims } = all[findIn(all, target, 'mesh')], p = prims[0];
      if (prims.length !== 1 || p.from || p.tan || p.joints || p.targets.length) throw unsure('Corner runs need a rigid mesh with one part and no tangents.');
      const mine = this.flat.items.filter(it => it.prim === p);
      if (!mine.length || mine.some(it => it.batch)) throw unsure('Corner runs need a mesh in the scene without instancing.');
      let end = 0, size = 0;
      const shapes = [];
      for (const d of runs) {
        if (!d?.range || !d.positions || !d.normals || d.indices || d.uvs || d.uvs1 || d.part != null && d.part !== 0 || d.range.start < end) throw unsure('Supply separate ranges in order with positions, normals and optional colours.');
        const shape = checkMesh(p, d);
        size += shape.count; end = shape.start + shape.count;
        shapes.push(shape);
      }
      return { p, mine, size, shapes };
    };
    let checked = check();
    this.edit(() => {
      const { p, mine, size, shapes } = checked || check(), moved = new Uint32Array(size);
      let j = 0;
      for (const [i, shape] of shapes.entries()) {
        this.reshape(p, runs[i], shape, mine);
        for (let v = shape.start; v < shape.start + shape.count; v++) moved[j++] = v;
      }
      this.flat.again(mine, moved);
      if (this.onCard) for (const it of mine) for (const { start, count } of shapes) this.sendCorners(it.v + start, it.v + start + count);
      this.altered('soon');
    }, () => {
      checked = null;
      runs = runs.map(d => ({ range: { ...d.range }, positions: Array.from(d.positions), normals: Array.from(d.normals), colours: d.colours && Array.from(d.colours) }));
    });
  },

  updateMesh(target, data) {
    let mesh, p; const find = () => { const flat = this.flat, all = flat.model.meshes; mesh = findIn(all, target, 'mesh'); const prims = all[mesh].prims, k = data && data.part != null ? data.part : prims.length > 1 ? -1 : 0; p = prims[k]; if (!p) throw unsure(prims.length > 1 ? `${all[mesh].name} has ${prims.length} parts, one for each material: say which with part, from 0.` : `${all[mesh].name} has no part ${k}.`); if (!this.later.length && !flat.items.some(it => it.prim === p)) throw unsure(`${all[mesh].name} is not used in this scene.`); if (data?.range && data.indices && flat.items.some(it => it.prim === p && it.batch)) throw unsure('A triangle range cannot edit copies.'); return checkMesh(p, data); };
    if (this.dead || !this.flat) return this.edit(() => { }); if (!this.busy) this.arrange();
    // An immediate edit can use the first check. Earlier queued edits may have changed the mesh by the time this one runs.
    let checked = find();
    this.edit(() => { const shape = checked || find(); this.reshape(p, data, shape); }, () => { checked = null; data = { ...data, range: data.range && { ...data.range } }; for (const k of ['positions', 'normals', 'colours', 'uvs', 'uvs1', 'indices', 'joints', 'weights']) if (data[k]) data[k] = data[k].slice(); });
  },
  reshape(p, d, { start, count, n, idx, bones }, batch) {
    p.rev = (p.rev || 0) + 1; if (bones) Object.assign(p, bones);
    const flat = this.flat, mine = batch || flat.items.filter(it => it.prim === p), whole = count === n, mt = flat.materials[p.material] || MATERIAL(), wants = q => q.uv && mt.tex.normal && !mt.objectNormals;
    if (!p.own) { for (const k of ['pos', 'nrm', 'uv', 'uv1', 'col', 'tan']) if (p[k]) p[k] = Float32Array.from(p[k]); p.own = true; } // the first edit takes a copy: the lists may be shared with another mesh
    if (idx && d.range) {
      const first = d.range.indexStart;
      if (!p.ownOrder) { p.idx = Uint32Array.from(p.idx); p.ownOrder = true; }
      p.idx.set(idx, first); p.tree = p.near = null;
      // Read back the owned range: the caller may have supplied an overlapping view.
      const order = p.idx.subarray(first, first + idx.length);
      for (const it of mine) {
        it.tree = null;
        const at = it.i + first, base = it.v;
        if (it.hidden) flat.idx.fill(base, at, at + order.length);
        else if (it.flipped) {
          for (let k = 0; k < order.length; k += 3) {
            flat.idx[at+k] = base + order[k];
            flat.idx[at+k+1] = base + order[k+2];
            flat.idx[at+k+2] = base + order[k+1];
          }
        } else if (!base) flat.idx.set(order, at);
        else for (let k = 0; k < order.length; k++) flat.idx[at+k] = base + order[k];
        if (this.onCard) this.sendOrder(at, order.length);
      }
      idx = null;
    }
    if (idx) { // another set of triangles: made afresh, as when it was opened
      const same = n === (p.from ? p.given : p.pos.length / 3), was = (a, w) => { if (!a || !same) return null; if (!p.from) return a; const o = new Float32Array(n * w); for (let i = 0; i < p.from.length; i++) for (let k = 0; k < w; k++) o[p.from[i] * w + k] = a[i * w + k]; return o; };
      let q = { ...p, pos: d.positions ? Float32Array.from(d.positions) : was(p.pos, 3), nrm: d.normals ? Float32Array.from(d.normals) : null, uv: d.uvs ? Float32Array.from(d.uvs) : was(p.uv, 2), uv1: d.uvs1 ? Float32Array.from(d.uvs1) : was(p.uv1, 2), col: d.colours ? (d.colours.length === count * 3 ? expandRGB(d.colours, count) : Float32Array.from(d.colours)) : was(p.col, 4), tan: null, idx: Uint32Array.from(idx), ownOrder: true, from: null, near: null, tree: null };
      if (!q.nrm) q = p.joints || p.targets.length ? { ...q, nrm: normalsFor(q.pos, q.idx) } : { ...facet(q), from: q.idx, given: n }; if (wants(q)) q.tan = tangentsFor(q); let nv = 0, ni = 0; for (const it of flat.items) { if (it.batch) continue; const x = it.prim === p ? q : it.prim; nv += x.pos.length / 3; ni += x.idx.length; } if (nv > 2e7 || ni > 3e7) throw new FuseError('too-big', 'That would make the model too big: the limit is ten million triangles.');
      const fits = q.pos.length === p.pos.length && q.idx.length === p.idx.length; Object.assign(p, q); if (p.faced) outward(p); if (fits) for (const it of mine) { flat.u.fill(0, it.v * STRIDE, (it.v + it.n) * STRIDE); flat.join(it); flat.dress(it); } else flat.relay(p); flat.again(mine); for (const it of mine) it.tree = null;
      if (this.onCard) if (fits) for (const it of mine) { this.sendCorners(it.v, it.v + it.n); this.sendOrder(it.i, it.count); } else this.sendAll(); this.altered('now'); return;
    }
    // the same triangles: only the numbers change
    const N = p.pos.length / 3, F = p.from; let moved = null; if (!whole && !F && (!d.positions || d.normals)) {
      // A contiguous edit with its own normals needs no per-corner lookup.
      moved = { start, length: count };
    } else if (!whole) { moved = []; if (F) { for (let i = 0; i < N; i++) if (F[i] >= start && F[i] < start + count) moved.push(i); } else for (let i = start; i < start + count; i++) moved.push(i); }
    if (d.positions && !d.normals && !p.near) p.near = meeting(p); const put = (a, s, w) => { if (!F) { a.set(s, start * w); return; } const go = i => { const j = (F[i] - start) * w; for (let k = 0; k < w; k++) a[i * w + k] = s[j + k]; }; if (moved) moved.forEach(go); else for (let i = 0; i < N; i++) go(i); };
    if (d.positions) { put(p.pos, d.positions, 3); if (p.tree) p.tree.old = true; } if (d.uvs) put(p.uv ||= new Float32Array(N * 2), d.uvs, 2); if (d.uvs1) put(p.uv1 ||= new Float32Array(N * 2), d.uvs1, 2); if (d.colours) {
      const rgb = d.colours.length === count * 3;
      p.col ||= new Float32Array(N * 4).fill(1);
      if (rgb && !F && d.colours.buffer !== p.col.buffer) expandRGB(d.colours, count, p.col, start * 4);
      else put(p.col, rgb ? expandRGB(d.colours, count) : d.colours, 4);
    }
    if (d.normals) { put(p.nrm, d.normals, 3); if (p.near) if (p.from) p.near.fresh = false; else p.near = null; } else if (d.positions) moved = shadeAgain(p, moved && moved.length * 2 < N ? moved : null);
    if (whole && (p.tan || wants(p)) && p.uv && (d.positions || d.normals || d.uvs)) p.tan = tangentsFor(p); if (moved && !moved.length) return; // a corner no triangle uses
    let lo = 0, hi = N; if (moved && moved.start !== undefined) { lo = start; hi = start + count; } else if (moved) { lo = N; hi = 0; for (const v of moved) { if (v < lo) lo = v; if (v >= hi) hi = v + 1; } } for (const it of mine) if (d.uvs || d.uvs1 || d.colours) flat.dress(it, moved);
    if (batch) return;
    flat.again(mine, moved); if (this.onCard) for (const it of mine) this.sendCorners(it.v + lo, it.v + hi); this.altered(d.range && d.indices ? 'now' : d.positions ? 'soon' : null);
  },

  setTransform(target, to) {
    if (this.flat && !this.busy) this.arrange();
    if (this.dead || !this.flat) return this.edit(() => { }); const N = this.flat.model.nodes, i = findIn(N, target, 'node'); placeOf(N[i], to); this.edit(() => { this.arrange(); if (N[i].gone) return; Object.assign(N[i], placeOf(N[i], to)); this.movedNode(i); }, () => { to = to.length != null ? [...to] : JSON.parse(JSON.stringify(to, (k, v) => ArrayBuffer.isView(v) ? [...v] : v)); });
  },
  // a node and all that hangs from it, worked out and sent again
  movedNode(i) { this.movedNodes([i]); },
  movedNodes(ids, quick) {
    this.stirred = (this.stirred || 0) + 1; const flat = this.flat, N = flat.model.nodes, under = ids.length > 1 ? new Set(ids.flatMap(i => [...flat.under(i)])) : flat.under(ids[0]), mine = flat.items.filter(it => { const s = N[it.node].skin; return under.has(it.node) || s >= 0 && flat.model.skins[s] && flat.model.skins[s].joints.some(j => under.has(j)); }); if (!mine.length) flat.pose(...flat.last, new Set); else this.reposed(mine, quick); this.fileLights(); this.touch();
  },
  setVisible(target, on = true) {
    if (this.flat && !this.busy) this.arrange();
    if (this.dead || !this.flat) return this.edit(() => { }); const i = findIn(this.flat.model.nodes, target, 'node'); this.edit(() => {
      this.arrange(); const flat = this.flat, n = flat.model.nodes[i]; if (n.gone || !!n.hidden === !on) return; n.hidden = !on; this.stirred = (this.stirred || 0) + 1; const mine = this.reveal(); this.fileLights(); if (mine.length) this.altered('now'); else this.touch();
    });
  },

  // take hidden things out of the list of triangles, and put shown ones back. Returns those that changed
  reveal() { const flat = this.flat, mine = flat.items.filter(it => !!it.hidden !== flat.hides(it.node)); for (const it of mine) { it.hidden = !it.hidden; flat.join(it); if (this.onCard) this.sendOrder(it.i, it.count); } return mine; },

  // ---- between the page and the scene. x and y are CSS pixels from the canvas's top left corner.
  // screen dots to each dot of the picture: more than one in Stylised, and where a flat camera draws at the art's own size
  cellNow(mode = this.mode) { const c = this.scene2d ? this.scene2d.cell : 1; return c > 1 ? c : cellOf(styleFor(mode, this.options), this.options, this.canvas.width || 1, this.canvas.height || 1); },
  sight() { // the camera as the live view last had it, and how much of its picture the canvas shows: Stylised is drawn in big dots, and the last row may be cut
    const c = this.canvas, W = c.width || 1, H = c.height || 1, cell = this.cellNow(), w = Math.ceil(W / cell), h = Math.ceil(H / cell), o = this.options; return { cam: this.view(this.camera, w, h, this.flat && o.floor && this.mode !== 'wireframe' ? this.floorAt(o)[0] : null), kx: W / cell / w, ky: H / cell / h, w: c.clientWidth || W, h: c.clientHeight || H };
  },
  unproject(x, y) {
    if (this.panels) { const u = this.panelUnder(x, y); return u && this.asPanel(u.p, () => this.unprojectIn(u.x, u.y)); } return this.unprojectIn(x, y);
  },
  unprojectIn(x, y) {
    const { cam, kx, ky, w, h } = this.sight(), a = 2 * x / w * kx - 1, b = 2 * (1 - y / h) * ky - 1, m = cam.m, X = cam.ox + a * cam.hw, Y = cam.oy + b * cam.hh, off = k => m[k] * X + m[4 + k] * Y; if (cam.flat) { const n = cam.near; return { origin: [0, 1, 2].map(k => cam.eye[k] + off(k) + cam.fwd[k] * n), direction: V.norm(cam.fwd) }; } return { origin: [...cam.eye], direction: V.norm([0, 1, 2].map(k => off(k) + cam.fwd[k])) };
  },
  project(point) {
    if (this.panels) { let far = null; for (const p of this.readyPanels()) { if (!p.see || p.flip || p.view.to) continue; const q = this.asPanel(p, () => this.projectIn(point)), b = p.view.box, c = this.canvas, r = { ...q, x: q.x + b[0] * (c.clientWidth || c.width), y: q.y + b[1] * (c.clientHeight || c.height), display: p.id }; if (q.seen) return r; far ||= r; } return far; } return this.projectIn(point);
  },
  projectIn(point) {
    const { cam, kx, ky, w, h } = this.sight(), v = M.point(cam.V, numbers(point, 'point', 3, 1)), z = -v[2], s = cam.flat ? 1 : z || 1e-12, a = (v[0] / s - cam.ox) / cam.hw, b = (v[1] / s - cam.oy) / cam.hh, x = (a + 1) / 2 / kx * w, y = (1 - (b + 1) / 2 / ky) * h; return { x, y, distance: z, seen: (cam.flat || z > 0) && x >= 0 && y >= 0 && x <= w && y <= h };
  },
  pick(x, y) {
    if (this.dead || !this.flat) return null; if (!this.busy) this.arrange(); if (this.panels) { const u = this.panelUnder(x, y); return u && this.asPanel(u.p, () => this.pickAt(u.x, u.y)); } return this.pickAt(x, y);
  },
  pickAt(x, y) {
    const { cam } = this.sight(), { origin: O, direction: D } = this.unprojectIn(x, y), k = V.dot(D, cam.fwd); return this.ray(O, D, { near: cam.flat ? 0 : cam.near / k, far: this.camera.far ? (this.camera.far - (cam.flat ? cam.near : 0)) / k : 1e30 });
  },
  // The first thing on a line from a point, as pick() gives it. direction need not be of length 1: distances are in lengths of it. skip(node): what it goes through
  ray(O, D, { near: t0 = 0, far: inf = 1e30, skip } = {}) {
    if (this.dead || !this.flat) return null; if (!this.busy) this.arrange(); const flat = this.flat, list = []; let best = null;
    for (const it of flat.items) { if (it.hidden || skip && skip(it.node)) continue; let a = t0, b = inf; for (let j = 0; j < 3; j++) { const i = 1 / (D[j] || 1e-300), p = (it.lo[j] - O[j]) * i, q = (it.hi[j] - O[j]) * i; a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q)); } if (!(a <= b + Math.abs(b) * 1e-6)) continue; if (!it.batch) { list.push([a, it, 0]); continue; } const B = it.batch.box; for (let k = 0; k < it.times; k++) { const o = (it.at + k) * 6; let c = t0, d = inf; for (let j = 0; j < 3; j++) { const i = 1 / (D[j] || 1e-300), p = (B[o + j] - O[j]) * i, q = (B[o + 3 + j] - O[j]) * i; c = Math.max(c, Math.min(p, q)); d = Math.min(d, Math.max(p, q)); } if (c <= d + Math.abs(d) * 1e-6) list.push([c, it, k]); } } list.sort((p, q) => p[0] - q[0]);
    for (const [at, it, k] of list) { if (best && at > best.t) break; const h = this.pickIn(it, O, D, t0, best ? best.t : inf, k); if (h) best = { ...h, it, k }; } if (!best) return null;
    const { it, t, triangle, k: copy } = best, m = it.batch && flat.copyAt(it, copy), c = [0, 1, 2].map(i => { if (m) { const a = it.prim.idx[triangle * 3 + i] * 3; return M.point(m, Array.from(it.prim.pos.subarray(a, a + 3))); } const o = (it.v + it.prim.idx[triangle * 3 + i]) * STRIDE; return [flat.f[o], flat.f[o + 1], flat.f[o + 2]]; }), N = V.norm(V.cross(V.sub(c[1], c[0]), V.sub(c[2], c[0]))), n = flat.model.nodes[it.node]; return { node: it.node, mesh: n.mesh, part: flat.model.meshes[n.mesh].prims.indexOf(it.prim), triangle, position: V.add(O, V.mul(D, t)), normal: (m ? M.det3(m) < 0 : it.flipped) ? V.mul(N, -1) : N, distance: t, ...(n.copies ? { copy } : {}) };
  },
  // Each mesh has one tree in its own space, shared by every node that shows it. A mesh that bends has one for each node, where its corners are now.
  pickIn(it, O, D, t0, t1, copy = 0) {
    const flat = this.flat, p = it.prim, n = (it.late && flat.freshen(it), flat.model.nodes[it.node]), bends = p.targets.length || n.skin >= 0 && p.joints, own = bends ? it : p, pos = bends ? flat.f.subarray(it.v * STRIDE, (it.v + it.n) * STRIDE) : p.pos, S = bends ? STRIDE : 3; let q = own.tree; if (bends && q && q.at !== this.geometry) q.old = true;
    if (q && q.old) { refit(q.T, pos, S, p.idx); q.old = false; if (treeCost(q.T) > q.cost * 2.5) q = null; } if (!q) { const T = buildTree(pos, S, p.idx, STACK); q = own.tree = { T, cost: treeCost(T), old: false }; } q.at = this.geometry;
    if (bends) return nearest(q.T, pos, S, p.idx, O, D, t0, t1); const W = it.batch ? flat.copyAt(it, copy) : flat.world[it.node], size = Math.max(Math.abs(W[0]) + Math.abs(W[1]) + Math.abs(W[2]), 1e-30); if (Math.abs(M.det3(W)) < size ** 3 * 1e-18) return null; const I = M.inv(W); return nearest(q.T, pos, S, p.idx, M.point(I, O), [0, 1, 2].map(k => I[k] * D[0] + I[4 + k] * D[1] + I[8 + k] * D[2]), t0, t1);
  }
};
Object.defineProperties(Engine.prototype, Object.getOwnPropertyDescriptors(EDIT));
Object.assign(Flat.prototype, {
  hides(i) { const N = this.model.nodes; for (let k = i; k >= 0; k = N[k].parent) if (N[k].hidden) return true; return false; },
  under(i) { const N = this.model.nodes, s = new Set, go = k => { if (!N[k] || s.has(k)) return; s.add(k); N[k].children.forEach(go); }; go(i); return s; },
  // some objects again, where they are now; only: the corners that changed
  again(items, only) {
    // A moving strand or patch of ground edits a single loose mesh. When
    // it has neither bones nor a parent, its own matrix is its world matrix.
    // Read it afresh even if a transform arrived in this same frame.
    const nodes = this.model.nodes;
    if (this.rigidWorld && this.posed && !this.last[0] && Array.isArray(items) &&
        items.every(it => !it.batch && !it.byCard && nodes[it.node].parent < 0 && nodes[it.node].skin < 0)) {
      for (const it of items) {
        const n = nodes[it.node];
        this.world[it.node] = n.m || M.trs(n.t, n.r, n.s);
        this.place(it, this.world, n.w, it.late ? null : only);
      }
    } else {
      const L = this.stand(...this.last);
      for (const it of items) this.place(it, this.world, L[it.node].w, it.late ? null : only);
    }
    this.measure();
  },
  // one mesh has grown or shrunk: a new list, with everything else copied across as it is
  relay(p) {
    const { f, idx, items } = this, was = items.map(it => [it.v, it.i]); let nv = 0, ni = 0; for (const it of items) { it.v = nv; it.i = ni; it.n = it.batch ? 0 : it.prim.pos.length / 3; it.count = it.batch ? 0 : it.prim.idx.length; nv += it.n; ni += it.count; } this.vertices = nv; this.triangles = ni / 3; this.buf = new ArrayBuffer(nv * STRIDE * 4); this.f = new Float32Array(this.buf); const U = this.u = new Uint32Array(this.buf), u = new Uint32Array(f.buffer), I = this.idx = new Uint32Array(ni);
    items.forEach((it, k) => { if (it.prim === p) { this.join(it); this.dress(it); return; } const [v, i] = was[k], by = it.v - v; U.set(u.subarray(v * STRIDE, (v + it.n) * STRIDE), it.v * STRIDE); for (let j = 0; j < it.count; j++) I[it.i + j] = idx[i + j] + by; }); this.solidCount = items.filter(i => !i.clear).reduce((s, i) => s + i.count, 0); this.countCopies();
  }
});

// ---- materials that move: where a picture lies, its frames, glow and the rest cost a few numbers each frame, and no picture is packed again
const QUICK = new Set(['colour', 'metallic', 'roughness', 'normalScale', 'occlusion', 'alphaCutoff', 'transmission', 'ior', 'clearcoat', 'clearcoatRoughness', 'specular', 'subsurface', 'sheenRoughness', 'attenuationDistance', 'emission', 'sheen', 'specularColour', 'attenuation', 'unlit', 'lightStrength', 'shadowed', 'thin', 'tex', 'frames']);
// The same pictures as before, perhaps lying differently? Then the stacks on the card still do.
const sameTex = (a, b) => SLOTS.every(k => !a[k] === !b[k] && (!a[k] || a[k].picture === b[k].picture && !a[k].nearest === !b[k].nearest));
const STILL = { offset: [0, 0], scale: [1, 1], rotation: 0 };
function moveOf(d, was) {
  if (!d || typeof d !== 'object') throw unsure('Say how the picture lies: offset, scale or rotation.'); const o = {}; for (const k in d) { const v = d[k]; if (v === undefined) continue; if (!(k in STILL)) throw unsure(`A picture has no ${k} to move: give offset, scale or rotation.`); o[k] = k === 'rotation' ? numbers([v], k, 1, 1)[0] : [...numbers(k === 'scale' && typeof v === 'number' ? [v, v] : v, k, 2, 1)]; } return { offset: was.offset, scale: was.scale, rotation: was.rotation, ...o };
}
function framesOf(d, was) {
  const o = { rows: 1, frame: 0, blend: false, ...was, ...d }, n = v => Number.isInteger(v) && v > 0 && v < 4096; for (const k in o) if (!['columns', 'rows', 'count', 'frame', 'blend'].includes(k)) throw unsure(`Frames have no setting called ${k}.`);
  if (!n(o.columns) || !n(o.rows) || o.count != null && !(n(o.count) && o.count <= o.columns * o.rows)) throw unsure('Say how the frames lie in the picture: columns, rows, and count if the last places are empty.'); if (!Number.isFinite(o.frame)) throw unsure('frame must be a number.'); o.blend = !!o.blend; return o;
}
// ---- KHR_animation_pointer: what a channel of a glTF animation moves, if it is something here. what: material, light or camera, of: which ones, set: how
const POINTS = {
  'pbrMetallicRoughness/baseColorFactor': 'colour', 'pbrMetallicRoughness/metallicFactor': 'metallic', 'pbrMetallicRoughness/roughnessFactor': 'roughness', alphaCutoff: 'alphaCutoff', 'normalTexture/scale': 'normalScale', 'occlusionTexture/strength': 'occlusion', emissiveFactor: 'glow', 'emissive_strength/emissiveStrength': 'strength',
  'transmission/transmissionFactor': 'transmission', 'ior/ior': 'ior', 'clearcoat/clearcoatFactor': 'clearcoat', 'clearcoat/clearcoatRoughnessFactor': 'clearcoatRoughness', 'specular/specularFactor': 'specular', 'specular/specularColorFactor': 'specularColour', 'sheen/sheenColorFactor': 'sheen', 'sheen/sheenRoughnessFactor': 'sheenRoughness', 'volume/attenuationColor': 'attenuation', 'volume/attenuationDistance': 'attenuationDistance'
};
const WIDTHS = { colour: 4, glow: 3, specularColour: 3, sheen: 3, attenuation: 3, offset: 2, scale: 2, color: 3 }, LIT = ['color', 'intensity', 'range', 'spot/innerConeAngle', 'spot/outerConeAngle'], LENS = ['perspective/yfov', 'perspective/znear', 'orthographic/xmag', 'orthographic/ymag', 'orthographic/znear'];
function aimOf(t, out, J, lamps) {
  const MOVES = ['translation', 'rotation', 'scale', 'weights']; if (t.path !== 'pointer') return t.node != null && MOVES.includes(t.path) ? { node: t.node, path: t.path } : null;
  const p = String(((t.extensions || {}).KHR_animation_pointer || {}).pointer || ''), q = /^\/(nodes|materials|cameras|extensions\/KHR_lights_punctual\/lights)\/(\d+)\/(.+)$/.exec(p); let r = null;
  if (q) { const i = +q[2], k = q[3], users = f => out.nodes.map((n, j) => f(n) ? j : -1).filter(j => j >= 0); if (q[1] === 'nodes') { if (out.nodes[i] && MOVES.includes(k)) return { node: i, path: k }; } else if (q[1] === 'materials') {
      const m = out.materials[i], lies = /^(?:pbrMetallicRoughness\/)?(\w+)Texture\/extensions\/KHR_texture_transform\/(offset|scale|rotation)$/.exec(k); let set = POINTS[k.replace(/^extensions\/KHR_materials_/, '')];
      if (lies) { const s = { baseColor: 'colour', metallicRoughness: 'rough', normal: 'normal', emissive: 'emission', occlusion: 'occlusion' }[lies[1]]; if (m && m.tex[s] && s === SLOTS.concat('colour').find(x => m.tex[x])) set = lies[2]; else if (m && m.tex[s]) return null; } // one move for a material, taken from its first picture
      if (m && !m.volume && set) { const e = rawMaterial(J, i); if (set === 'glow' || set === 'strength') m.lit = [e.emissiveFactor || [0, 0, 0], ((e.extensions || {}).KHR_materials_emissive_strength || {}).emissiveStrength ?? 1]; r = { what: 'material', of: [i], set }; } }
    else if (q[1] === 'cameras') { if (LENS.includes(k)) r = { what: 'camera', of: users(n => n.camera && n.camera === (J.cameras || [])[i]), set: k }; } else if (LIT.includes(k)) r = { what: 'light', of: users(n => n.light && n.light === lamps[i]), set: k }; }
  if (!r) out.warnings.push(`An animation moves ${p || 'something'}, which is left still here`); return r;
}
const rawMaterial = (J, i) => (J.materials || [])[i] || {};

Object.assign(Engine.prototype, {
  // Where the pictures of a material lie, or those on one node: { node }. A node's own move comes on top of its material's, so many things can share one and still differ.
  moveTexture(target, d) {
    const flat = this.opened(); if (target && typeof target === 'object') {
      const i = findIn(flat.model.nodes, target.node, 'node'), n = flat.model.nodes[i]; if (n.mesh < 0) throw unsure(`${n.name} has no mesh of its own to move a picture on.`); const o = d == null ? null : moveOf(d, n.move || STILL); return this.edit(() => { if (!n.gone) this.slideNode(n, i, o || moveOf(d || {}, STILL), !o); });
    }
    const i = findIn(flat.model.materials, target, 'material'), q = flat.model.materials[i], first = q.tex.colour || Object.values(q.tex).find(Boolean); if (!first) throw unsure(`${q.name} has no picture to move.`); const o = moveOf(d || STILL, first); this.edit(() => { if (!q.gone) this.renumber(i, { tex: lying(q.tex, o) }); });
  },
  slideNode(n, i, move, off) {
    const { flat, m } = this, had = n.move; n.move = off && !(had && this.onCard && m.moveAt) ? null : move; if (off && !had) return; if (this.due || !this.onCard || !m.table) return this.change({ materials: true });
    const mine = flat.items.filter(it => it.node === i); if (!m.moveAt || mine.some(it => !m.worn.has(it.material))) this.materials(); else for (const it of mine) { const at = m.moveAt + it.object * 2; m.table.set(moveRow(move), at * 4); m.wet.add(at >> 10); }
    if (off) n.move = null; this.slides(mine.map(it => flat.materials[it.material]));
  },
  // the table of nodes' own moves, two fours for each object, when there are any; which materials they wear is kept too
  moves(at) {
    const { flat, m } = this, N = flat.model.nodes, mine = flat.items.filter(it => N[it.node].move); m.worn = new Set(mine.map(it => it.material)); m.moveAt = mine.length ? at : 0; if (!mine.length) return new Float32Array(0);
    const P = new Float32Array(Math.ceil(flat.parts.length / 512) * 4096); for (let k = 0; k < P.length; k += 8) P[k] = P[k + 1] = P[k + 4] = 1; for (const it of mine) P.set(moveRow(N[it.node].move), it.object * 8); return P;
  },
  // some numbers of a material, and nothing else
  renumber(i, o) {
    const { flat, m } = this, q = flat.model.materials[i]; if (o.tex) for (const k of SLOTS) if (o.tex[k] && q.tex[k] && this.layers.has(q.tex[k])) this.layers.set(o.tex[k], this.layers.get(q.tex[k]));
    const lies = o.tex || 'frames' in o, deep = 'emission' in o || 'subsurface' in o || lies && q.tex.emission && lum(q.emission) > 0; Object.assign(q, o); if (this.due || !this.onCard || !m.table) return this.change({ materials: true, deep });
    m.table.set(this.rowOf(q, i), i * 64); m.wet.add(i >> 6); if (deep) { this.treeAt = this.treeJob = -1; this.editedAt = performance.now(); } if (lies) this.slides([q]); else { if (q.alphaMode !== 'OPAQUE' || q.transmission > 0) this.shadowKey = null; this.touch(); }
  },
  slides(all) { if (all.some(q => q.alphaMode !== 'OPAQUE' || q.transmission > 0)) this.shadowKey = null; this.slid = performance.now(); this.touch(); }, // Rendered shows Preview until things lie still
  sendRows() { const m = this.m; if (!m || !m.wet || !m.wet.size || !this.onCard) return; const { gl } = this; gl.bindTexture(gl.TEXTURE_2D, m.mat); for (const y of m.wet) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, 1024, 1, gl.RGBA, gl.FLOAT, m.table, y * 4096); m.wet.clear(); },
  // what an animation does to materials, lamps and cameras at one moment. Another animation starts from how things were
  aim(a, t) {
    const { flat } = this, N = flat.model.nodes, Q = flat.model.materials, was = this.aimed; if (was && was.a !== a) { this.aimed = null; if (was.flat === flat) for (const f of was.undo) f(); } if (!a.aims) { this.sendRows(); return false; }
    const on = this.aimed ||= { a, flat, undo: [] }, first = !on.set; on.set = true; const change = new Map; let lamps = false;
    for (const x of a.aims) { const v = sample(x, t), one = WIDTHS[x.set] ? v.slice(0, WIDTHS[x.set]) : v[0]; for (const i of x.of) {
      if (x.what === 'material') { const q = Q[i]; if (!q || q.gone) continue; let o = change.get(i); if (!o) { change.set(i, o = {}); if (first) { const old = { ...q }; on.undo.push(() => { if (Q[i] === q && !q.gone) this.renumber(i, { ...Object.fromEntries([...QUICK].map(k => [k, old[k]])), lit: old.lit }); }); } }
        if (x.set in STILL) { const tex = o.tex || q.tex; o.tex = lying(tex, moveOf({ [x.set]: one }, tex.colour || Object.values(tex).find(Boolean))); } else if (x.set === 'glow' || x.set === 'strength') { const [f, s] = o.lit || q.lit; o.lit = x.set === 'glow' ? [one, s] : [f, one]; o.emission = V.mul(o.lit[0], o.lit[1]); } else o[x.set] = one; continue; }
      const n = N[i], key = x.what; if (!n || n.gone || !n[key]) continue; lamps = true; if (first) { const old = n[key]; on.undo.push(() => { if (N[i] === n) n[key] = old; }); } const [k, sub] = x.set.split('/'); n[key] = { ...n[key], [k]: sub ? { ...n[key][k], [sub]: one } : one }; } }
    for (const [i, o] of change) this.renumber(i, o); if (lamps && !a.tracks.length) this.fileLights(); this.sendRows(); return true;
  }
});
const lying = (tex, o) => { const T = {}; for (const k in tex) T[k] = tex[k] && { ...tex[k], ...o }; return T; };
const moveRow = o => [...o.scale, ...o.offset, Math.cos(o.rotation), Math.sin(o.rotation), 0, 0];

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

// ---- whole poses: many nodes placed at once, and characters bent by their bones on the graphics card.
// The card writes the bent corners into the same list everything is drawn from, so every mode shows them with no program of its own. The page's own copy is then `late`; it is brought up to date only when something needs it: Rendered, pick(), or an edit of the mesh.
const bonesOf = (d, n) => { // four bones and four shares for each corner, checked
  if (d.joints == null && d.weights == null) return null; if (!d.joints || !d.weights) throw unsure('joints and weights go together: four of each for every corner.'); numbers(d.joints, 'joints', 4, n); numbers(d.weights, 'weights', 4, n);
  for (let i = 0; i < d.joints.length; i++) { if (!(d.joints[i] >= 0 && d.joints[i] < 65536) || d.joints[i] % 1) throw unsure(`joints must be whole numbers from 0, at ${i}.`); if (d.weights[i] < 0) throw unsure(`weights must be 0 or more, at ${i}.`); } return { joints: Uint16Array.from(d.joints), weights: Float32Array.from(d.weights) };
};
const fitsBones = (mesh, skin, name) => { let most = -1; for (const p of mesh.prims) { if (!p.joints || !p.weights) throw unsure(`${mesh.name} has no joints and weights, so ${name} cannot bend it.`); for (let i = 0; i < p.joints.length; i++) if (p.weights[i] > 0 && p.joints[i] > most) most = p.joints[i]; } if (most >= skin.joints.length) throw unsure(`${mesh.name} counts on joint ${most}, and ${name} has ${skin.joints.length}.`); };
const matricesIn = (list, n) => { if (list && list.length === n && n && typeof list[0] === 'object') { const o = new Float32Array(n * 16); list.forEach((m, i) => o.set(numbers(m, `matrix ${i}`, 16, 1), i * 16)); return o; } if (list && list.length !== n * 16) throw unsure(`There must be 16 numbers for each of ${n} joints, ${n * 16} in all, not ${list.length}.`); return Float32Array.from(numbers(list, 'matrices', 16)); };

Object.assign(Engine.prototype, {
  // A set of bones. joints: how many, or the nodes that are the bones. inverse: 16 numbers for each, from the mesh's space to the bone's at rest; without it they count as nothing
  addSkin(d) {
    const flat = this.opened(), N = flat.model.nodes; if (!d || typeof d !== 'object') throw unsure('A skin needs joints: how many, or a list of nodes.'); const j = d.joints, list = Number.isInteger(j) && j > 0 && j <= 65536 ? new Array(j).fill(-1) : Array.isArray(j) && j.length ? j.map(t => findIn(N, t, 'node')) : null; if (!list) throw unsure('joints is how many bones there are, or a list of nodes.');
    const inv = d.inverse == null ? null : matricesIn(d.inverse, list.length), i = putIn(flat.model.skins, null); flat.model.skins[i] = { joints: list, inverse: inv, name: d.name != null ? String(d.name) : `Skin ${i + 1}` }; return i;
  },
  removeSkin(target) { const flat = this.opened(), S = flat.model.skins, i = findIn(S, target, 'skin'); if (flat.model.nodes.some(n => !n.gone && n.skin === i)) throw unsure(`${S[i].name || 'That skin'} is in use: take it off its nodes first, with setNode(node, { skin: null }).`); flat.dropSkin(i); },
  // Many nodes placed as one change. list: [[node, matrix or { translation, rotation, scale }], ...]
  setTransforms(list) {
    if (this.dead || !this.flat) return this.edit(() => { }); if (!this.busy) this.arrange(); if (!list || typeof list[Symbol.iterator] !== 'function') throw unsure('Give a list of pairs: [[node, matrix], ...].');
    const N = this.flat.model.nodes, all = [...list].map(p => { if (!p || p.length !== 2) throw unsure('Give a list of pairs: [[node, matrix], ...].'); const i = findIn(N, p[0], 'node'); placeOf(N[i], p[1]); return [i, !this.busy ? p[1] : p[1].length != null ? [...p[1]] : JSON.parse(JSON.stringify(p[1], (k, v) => ArrayBuffer.isView(v) ? [...v] : v))]; }); if (!all.length) return;
    this.edit(() => { this.arrange(); const ids = []; for (const [i, to] of all) if (!N[i].gone) { Object.assign(N[i], placeOf(N[i], to)); ids.push(i); } if (ids.length) this.movedNodes(ids, true); });
  },
  // Every bone of a character at once. target: the node that shows it, or { skin } for all that wear that skin. matrices: 16 numbers for each joint, where it is now as seen from the node; null gives the bones back to their nodes, or to rest
  setPose(target, matrices) {
    if (this.dead || !this.flat) return this.edit(() => { }); if (!this.busy) this.arrange(); const { nodes: N, skins: S } = this.flat.model; let ids; if (target && typeof target === 'object') { const k = findIn(S, target.skin, 'skin'); ids = N.map((n, i) => i).filter(i => !N[i].gone && N[i].skin === k && N[i].mesh >= 0); if (!ids.length) throw unsure('No node wears that skin yet.'); } else { ids = [findIn(N, target, 'node')]; if (!(N[ids[0]].skin >= 0 && S[N[ids[0]].skin])) throw unsure(`${N[ids[0]].name || 'That node'} has no skin, so it has no bones to pose.`); }
    const M0 = matrices == null ? null : matricesIn(matrices, S[N[ids[0]].skin].joints.length);
    this.edit(() => { this.arrange(); ids = ids.filter(i => !N[i].gone && N[i].skin >= 0 && (!M0 || S[N[i].skin].joints.length * 16 === M0.length)); for (const i of ids) N[i].posed = M0; const mine = this.flat.items.filter(it => ids.includes(it.node)); if (mine.length) this.reposed(mine, true); });
  },
  // Objects whose places or bones have changed. quick: skinned ones may go to the card from now on
  reposed(mine, quick) {
    const flat = this.flat, { m } = this; let first = false; if (quick && this.onCard && flat.card) for (const it of mine) if (!it.byCard && flat.canFold(it)) it.byCard = first = true; flat.pose(...flat.last, new Set(mine));
    if (this.onCard) {
      const turned = flat.indexChanged;
      // Adjacent moving parts share one upload. Never cross a gap or a card-owned pose.
      let from = 0, to = 0;
      for (const it of mine) {
        if (turned) this.sendOrder(it.i, it.count);
        if (it.late || !it.n) continue;
        if (it.v !== to) {
          if (to > from) this.sendCorners(from, to);
          from = it.v;
        }
        to = it.v + it.n;
      }
      if (to > from) this.sendCorners(from, to);
      const O = this.turns(); if (O.length) { const { gl } = this; gl.bindTexture(gl.TEXTURE_2D, m.mat); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, m.turnAt, 1024, O.length / 4096, gl.RGBA, gl.FLOAT, O); } }
    const keep = m && !first && mine.every(it => it.byCard || it.batch) ? m.parts : null; this.altered(null); if (keep) m.parts = keep; // things that move are never left out of the list of parts, so it still holds
  },
  // a mesh at rest with its bones, as the card reads it. Shared by every node that shows it
  restOf(p) {
    const { g, gl, m } = this, was = (m.rests ||= new Map).get(p); if (was && was.rev === p.rev && was.tan === p.tan) return was; if (was) g.free(...was.held); const n = p.pos.length / 3, W = 16, f = new Float32Array(n * W), u = new Uint32Array(f.buffer), h = new Uint16Array(f.buffer);
    for (let i = 0; i < n; i++) { const o = i * W; for (let k = 0; k < 3; k++) f[o + k] = p.pos[i * 3 + k]; u[o + 3] = pack(p.nrm[i * 3], p.nrm[i * 3 + 1], p.nrm[i * 3 + 2]); if (p.uv) { f[o + 4] = p.uv[i * 2]; f[o + 5] = p.uv[i * 2 + 1]; } if (p.tan) u[o + 6] = pack(p.tan[i * 4], p.tan[i * 4 + 1], p.tan[i * 4 + 2], p.tan[i * 4 + 3]); let c = 0xffffffff; if (p.col) { c = 0; for (let j = 0; j < 4; j++) c |= Math.round(clamp(p.col[i * 4 + j], 0, 1) * 255) << j * 8; } u[o + 7] = c; if (p.uv1) { f[o + 8] = p.uv1[i * 2]; f[o + 9] = p.uv1[i * 2 + 1]; } for (let k = 0; k < 4; k++) { h[(o + 10) * 2 + k] = p.joints[i * 4 + k]; f[o + 12 + k] = p.weights[i * 4 + k]; } }
    const vao = g.hold('VertexArray', gl.createVertexArray(), 0), b = g.hold('Buffer', gl.createBuffer(), f.byteLength), S = W * 4; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, f, gl.STATIC_DRAW); const F = (i, k, at) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, k, gl.FLOAT, false, S, at * 4); }, I = (i, k, at, t) => { gl.enableVertexAttribArray(i); gl.vertexAttribIPointer(i, k, t, S, at * 4); }; F(0, 3, 0); I(1, 1, 3, gl.UNSIGNED_INT); F(2, 2, 4); I(3, 1, 6, gl.UNSIGNED_INT); I(4, 1, 7, gl.UNSIGNED_INT); F(5, 2, 8); I(6, 4, 10, gl.UNSIGNED_SHORT); F(7, 4, 12); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
    const r = { held: [vao, b], vao, rev: p.rev, tan: p.tan }; m.rests.set(p, r); return r;
  },
  // Bend what is waiting, just before it is drawn. A hidden character waits until it is shown.
  bend() {
    const { g, gl, m, flat } = this; if (m) m.asked ||= []; if (!m || !flat || !flat.waiting || !flat.waiting.size) return; const list = flat.items.filter(it => flat.waiting.has(it) && !it.hidden); if (!list.length) return; for (const it of list) flat.waiting.delete(it); if (flat.indexChanged) this.sendOrder(0, flat.idx.length);
    const EACH = 341, count = list.reduce((s, it) => s + it.bones.length + 1, 0), rows = Math.ceil(count / EACH), T = new Float32Array(rows * EACH * 12); let at = 0; for (const it of list) { it.boneAt = at; for (const b of [it.base, ...it.bones]) { const o = at++ * 12; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) T[o + r * 4 + c] = b[c * 4 + r]; } }
    if (!m.boneT || m.boneRows < rows) { g.free(m.boneT); m.boneRows = Math.max(rows, 4); m.boneT = g.tex2(EACH * 3, m.boneRows, gl.RGBA32F, 0, 0, null); } this.plainDots(); gl.bindTexture(gl.TEXTURE_2D, m.boneT); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, EACH * 3, rows, gl.RGBA, gl.FLOAT, T);
    const rests = list.map(it => this.restOf(it.prim)), q = g.use('bend'); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.enable(gl.RASTERIZER_DISCARD); g.set(q, { uBones: m.boneT }); list.forEach((it, i) => { gl.bindVertexArray(rests[i].vao); g.set(q, { uFrom: it.boneAt, uCount: it.bones.length, uTurned: it.flipped ? -1 : 1, uMatNo: it.material, uObjNo: it.object }); gl.bindBufferRange(gl.TRANSFORM_FEEDBACK_BUFFER, 0, m.vbo, it.v * STRIDE * 4, it.n * STRIDE * 4); const ask = gl.createQuery(); gl.beginQuery(gl.TRANSFORM_FEEDBACK_PRIMITIVES_WRITTEN, ask); gl.beginTransformFeedback(gl.POINTS); gl.drawArrays(gl.POINTS, 0, it.n); gl.endTransformFeedback(); gl.endQuery(gl.TRANSFORM_FEEDBACK_PRIMITIVES_WRITTEN); m.asked.push([ask, it.n]); });
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null); gl.disable(gl.RASTERIZER_DISCARD); gl.bindVertexArray(null);
  },
  // Did the card write every corner it was asked to? Some drivers stop after a while and raise no error (Mesa over Direct3D 12 does, after 128 goes). One question for each mesh: that driver falls over when one spans many. The page then does the bending from there on. Gives whether an answer is still awaited.
  bentWell() {
    const { gl, m, flat } = this; if (!m || !m.asked) return false;
    while (m.asked.length && gl.getQueryParameter(m.asked[0][0], gl.QUERY_RESULT_AVAILABLE)) { const [q, want] = m.asked.shift(), short = gl.getQueryParameter(q, gl.QUERY_RESULT) < want; gl.deleteQuery(q); if (short) { this.bendHere(); return false; } } return m.asked.length > 0;
  },
  bendHere() { const { gl, m, flat } = this; this.noBend = true; flat.card = false; for (const [q] of m.asked) gl.deleteQuery(q); m.asked = []; flat.freshen(); if (flat.waiting) flat.waiting.clear(); for (const it of flat.items) if (it.byCard) { it.byCard = false; this.sendCorners(it.v, it.v + it.n); } this.altered(null); },
  // before a finished picture: bent, and known to be
  async bentFirst(stop) { this.bend(); if (this.bentWell()) { await this.g.done(); for (let i = 0; i < 500 && this.bentWell(); i++) { await new Promise(k => setTimeout(k, 0)); stop(); } } },
  // everything is about to be sent from the page's copy, so what the card had bent must be bent again
  bendAgain() { const { flat, m } = this; if (!flat.waiting) return; for (const it of flat.items) if (it.late) flat.waiting.add(it); if (m && m.rests) { const worn = new Set(flat.items.map(it => it.prim)); for (const [p, r] of m.rests) if (!worn.has(p)) { this.g.free(...r.held); m.rests.delete(p); } } }
});
Object.assign(Flat.prototype, {
  canFold(it) { const n = this.model.nodes[it.node], p = it.prim; return n.skin >= 0 && !!this.model.skins[n.skin] && !!p.joints && !!p.weights && !p.targets.length && !(this.materials[it.material] || {}).volume; },
  // where each joint has taken its corners: 16 numbers for each
  jointsOf(it) {
    const n = this.model.nodes[it.node], sk = this.model.skins[n.skin], W = this.world, own = n.posed; return sk.joints.map((j, k) => { const inv = sk.inverse && sk.inverse.subarray(k * 16, k * 16 + 16); if (own) { const p = M.mul(W[it.node], own.subarray(k * 16, k * 16 + 16)); return inv ? M.mul(p, inv) : p; } return j < 0 ? W[it.node] : inv ? M.mul(W[j], inv) : W[j]; });
  },
  // is a character placed by its own node (posed here, or with bones that are not nodes), or by its joints alone, as in a glTF?
  byNode(n) { return !!n.posed || this.model.skins[n.skin].joints[0] < 0; },
  turnOver(it, flip) { if (flip === !!it.flipped) return; it.flipped = flip; if (it.hidden) return; for (let k = it.i; k < it.i + it.count; k += 3) { const t = this.idx[k + 1]; this.idx[k + 1] = this.idx[k + 2]; this.idx[k + 2] = t; } this.indexChanged = true; },
  // a pose for the card: the matrices, and a box that is sure to hold the character
  fold(it) {
    const n = this.model.nodes[it.node], own = this.byNode(n), J = it.bones = this.jointsOf(it).map(m => m || M.id()); it.base = own ? this.world[it.node] : M.id(); it.skin = n.skin; this.turnOver(it, own && M.det3(this.world[it.node]) < 0); it.turn = [1, 0, 0, 0, 1, 0, 0, 0, 1]; const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30];
    for (const [k, b] of this.holds(it.prim)) { const m = J[k] || it.base; for (let r = 0; r < 3; r++) { let c = m[12 + r], e = 0; for (let j = 0; j < 3; j++) { c += m[j * 4 + r] * (b[j] + b[3 + j]) / 2; e += Math.abs(m[j * 4 + r]) * (b[3 + j] - b[j]) / 2; } if (c - e < lo[r]) lo[r] = c - e; if (c + e > hi[r]) hi[r] = c + e; } } it.lo = lo; it.hi = hi; it.late = true; (this.waiting ||= new Set).add(it);
  },
  // the box round the corners each joint has a hold on. A corner is never outside all the boxes of its joints
  holds(p) {
    if (p.held && p.held.rev === p.rev) return p.held.boxes; const boxes = new Map, add = (k, i) => { let b = boxes.get(k); if (!b) boxes.set(k, b = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30]); for (let r = 0; r < 3; r++) { const v = p.pos[i * 3 + r]; if (v < b[r]) b[r] = v; if (v > b[3 + r]) b[3 + r] = v; } }; for (let i = 0; i < p.pos.length / 3; i++) { let any = false; for (let q = 0; q < 4; q++) if (p.weights[i * 4 + q] > 0) { any = true; add(p.joints[i * 4 + q], i); } if (!any) add(-1, i); } p.held = { rev: p.rev, boxes }; return boxes;
  },
  // the page's own copy of bent corners, for whatever needs it here. The box is left as it was, so the lamps do not jump
  freshen(only) { for (const it of only ? [only] : this.items) if (it.late) { const { lo, hi } = it, waits = this.waiting.has(it); this.place(it, this.world, null); it.lo = lo; it.hi = hi; if (waits) this.waiting.add(it); } },
  dropSkin(i) { const S = this.model.skins, N = this.model.nodes, was = S[i].joints; S[i] = { gone: true, joints: [], inverse: null }; for (const j of was) if (j >= 0 && N[j] && N[j].gone === 'joint' && !S.some(s => s.joints.includes(j))) N[j].gone = true; }
});

// ---- a small, repeatable physics world for games: solid shapes, triggers, rays, and characters who walk. It needs no page and no engine.
//   const { createWorld, addBody, step, shapes } = FuseEngine.physics, world = createWorld();
//   addBody(world, { id: 'floor', shape: shapes.box(20, 1, 20), p: [0, -.5, 0] }); addBody(world, { id: 'ball', kind: 'dynamic', shape: shapes.sphere(.5), p: [0, 4, 0] });
//   for (const e of step(world)) if (e.type === 'collision') console.log(e.a, 'met', e.b);
// Lifted from Fuse Forge's play mode. The first half works out where shapes touch; the second moves the world.
// A body is a { shape, p, R }: a place, a turn as 3 by 3 rows, and one of
//   { type: 'sphere', r }  { type: 'capsule', r, h }  { type: 'box', h: [x, y, z] }  { type: 'mesh', data }
// A capsule stands along its own Y and h is half the straight part. A mesh is a shell: only the front of a face is solid.
// Contacts are { p, n, s }: a world point, the direction from the first body to the second, and the gap (negative when overlapping).
FuseEngine.physics = (() => {
const EPS = 1e-9;
const hypot = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z); // several times quicker than Math.hypot
const { dot, sub, cross } = V;
const along = (p, d, t) => [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t];
const neg = (a) => [-a[0], -a[1], -a[2]];
const axis = (R, i) => [R[i], R[3 + i], R[6 + i]];
const turn = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
const unturn = (R, v) => [R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]];

// ---- meshes: triangles, which edges stick out, and a tree of boxes to search them

/** Prepares a mesh for collision. `points` are already scaled; `tris` are index triples. Nothing here changes afterwards. */
function buildMesh(points, tris, precise = false) {
  const seen = new Map(), v = [], ids = points.map((p) => {
    const key = p.map((n) => Math.round(n * 1e5)).join();
    if (!seen.has(key)) { seen.set(key, v.length / 3); if (precise) v.push(...p); else v.push(Math.fround(p[0]), Math.fround(p[1]), Math.fround(p[2])); }
    return seen.get(key);
  });
  const at = (i) => [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]];
  const tri = [], n = [], edges = new Map();
  for (const t of tris) {
    const [a, b, c] = t.map((i) => ids[i]), N = cross(sub(at(b), at(a)), sub(at(c), at(a))), l = hypot(...N);
    if (l < 1e-12) continue;
    const index = tri.length / 3;
    tri.push(a, b, c); n.push(N[0] / l, N[1] / l, N[2] / l);
    [[a, b], [b, c], [c, a]].forEach(([x, y], k) => { const key = x < y ? `${x}_${y}` : `${y}_${x}`; if (!edges.has(key)) edges.set(key, []); edges.get(key).push([index, k]); });
  }
  const count = tri.length / 3, sharp = new Array(count * 3).fill(true); // sharp: an edge that sticks out, or an open border
  for (const uses of edges.values()) {
    if (uses.length !== 2) continue;
    const [[t, k], [u, m]] = uses, far = at(tri[u * 3 + (m + 2) % 3]), near = at(tri[t * 3 + k]);
    sharp[t * 3 + k] = sharp[u * 3 + m] = dot(n.slice(t * 3, t * 3 + 3), sub(far, near)) < -1e-4;
  }
  const corner = new Array(v.length / 3).fill(false); // corners that at least one sharp edge runs into
  for (let i = 0; i < sharp.length; i++) if (sharp[i]) corner[tri[i]] = corner[i % 3 === 2 ? tri[i - 2] : tri[i + 1]] = true;
  // The boxes are worked out from the same places as the corners, so none is ever a hair too small.
  const { nodes, order } = buildTree(v, 3, tri, STACK, precise ? Float64Array : Float32Array), lo = [0, 0, 0], hi = [0, 0, 0];
  if (count) for (let k = 0; k < 3; k++) { lo[k] = Infinity; hi[k] = -Infinity; for (const i of tri) { lo[k] = Math.min(lo[k], v[i * 3 + k]); hi[k] = Math.max(hi[k], v[i * 3 + k]); } }
  return { v, tri, n, sharp, corner, order, nodes, lo, hi };
}

/** Calls back with each triangle in a leaf whose box passes `test`. A box is three numbers from i, and three from i + 4. */
function search(mesh, test, found) {
  const { nodes, order } = mesh;
  if (!mesh.tri.length) return;
  const stack = [0];
  while (stack.length) {
    const node = stack.pop() * 16;
    for (let i = node; i < node + 16; i += 8) {
      if (!test(nodes, i)) continue;
      const ref = nodes[i + 3];
      if (ref >= 0) stack.push(ref); else for (let k = 0; k < nodes[i + 7]; k++) found(order[k - ref - 1]);
    }
  }
}
const near = (lo, hi) => (b, i) => b[i] <= hi[0] && b[i + 4] >= lo[0] && b[i + 1] <= hi[1] && b[i + 5] >= lo[1] && b[i + 2] <= hi[2] && b[i + 6] >= lo[2];
/** For search(): does a line from o along d, no longer than most(), pass within e of a box? */
const crosses = (o, d, most, e = [0, 0, 0]) => (q, i) => {
  let lo = 0, hi = most();
  for (let k = 0; k < 3; k++) {
    const a = q[i + k] - e[k], b = q[i + 4 + k] + e[k];
    if (Math.abs(d[k]) < 1e-12) { if (o[k] < a || o[k] > b) return false; continue; }
    const x = (a - o[k]) / d[k], y = (b - o[k]) / d[k];
    lo = Math.max(lo, Math.min(x, y)); hi = Math.min(hi, Math.max(x, y));
  }
  return lo <= hi + 1e-9;
};
const corners = (mesh, t) => [0, 1, 2].map((k) => { const i = mesh.tri[t * 3 + k] * 3; return [mesh.v[i], mesh.v[i + 1], mesh.v[i + 2]]; });

// ---- closest points

/** Closest point of a triangle: [point, feature], where feature is 0 to 2 a corner, 3 to 5 the edge after that corner, 6 the face. */
function closestOnTriangle(p, a, b, c) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return [a, 0];
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return [b, 1];
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return [along(a, ab, d1 / (d1 - d3)), 3];
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return [c, 2];
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return [along(a, ac, d2 / (d2 - d6)), 5];
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return [along(b, sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6))), 4];
  const k = 1 / (va + vb + vc);
  return [along(along(a, ab, vb * k), ac, vc * k), 6];
}

/** Gap from a point to a box at the origin, and the way out. */
function pointBox(p, h) {
  const q = [clamp(p[0], -h[0], h[0]), clamp(p[1], -h[1], h[1]), clamp(p[2], -h[2], h[2])], d = sub(p, q), l = hypot(d[0], d[1], d[2]);
  if (l > EPS) return { d: l, n: [d[0] / l, d[1] / l, d[2] / l] };
  let best = 0, depth = Infinity;
  for (let k = 0; k < 3; k++) { const e = h[k] - Math.abs(p[k]); if (e < depth) { depth = e; best = k; } }
  const n = [0, 0, 0]; n[best] = p[best] < 0 ? -1 : 1;
  return { d: -depth, n };
}

/** Where a function with a single dip is lowest between 0 and 1. */
function lowest(f) {
  let a = 0, b = 1;
  for (let i = 0; i < 24; i++) { const x = a + (b - a) / 3, y = b - (b - a) / 3; if (f(x) <= f(y)) b = y; else a = x; }
  return (a + b) / 2;
}

function closestOnSegments(p1, d1, p2, d2) {
  const r = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r);
  if (a < EPS && e < EPS) return [0, 0];
  if (a < EPS) return [0, clamp(f / e, 0, 1)];
  const c = dot(d1, r);
  if (e < EPS) return [clamp(-c / a, 0, 1), 0];
  const b = dot(d1, d2), k = a * e - b * b;
  let s = k > 1e-9 * a * e ? clamp((b * f - c * e) / k, 0, 1) : 0, t = (b * s + f) / e;
  if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
  return [s, t];
}

// ---- pairs of shapes

const spine = (b) => { // the line down the middle of a round shape: its start and its whole length
  if (b.shape.type === 'sphere') return [b.p, [0, 0, 0]];
  const u = axis(b.R, 1), h = b.shape.h;
  return [along(b.p, u, -h), [u[0] * 2 * h, u[1] * 2 * h, u[2] * 2 * h]];
};

function roundRound(A, B, margin, out) {
  const [a, da] = spine(A), [b, db] = spine(B), ra = A.shape.r, rb = B.shape.r, tried = [];
  const add = (s, t) => {
    const p = along(a, da, s), q = along(b, db, t), d = sub(q, p), l = hypot(d[0], d[1], d[2]), gap = l - ra - rb;
    if (gap > margin || tried.some(([x, y]) => Math.abs(x - s) < 0.02 && Math.abs(y - t) < 0.02)) return;
    tried.push([s, t]);
    const n = l > EPS ? [d[0] / l, d[1] / l, d[2] / l] : [0, 1, 0];
    out.push({ p: along(p, n, ra + gap / 2), n, s: gap });
  };
  const [s, t] = closestOnSegments(a, da, b, db);
  add(s, t);
  const la = dot(da, da), lb = dot(db, db);
  if (la < EPS || lb < EPS || dot(da, db) ** 2 < 0.9 * la * lb) return;
  for (const k of [0, 1]) { add(k, clamp(dot(sub(along(a, da, k), b), db) / lb, 0, 1)); add(clamp(dot(sub(along(b, db, k), a), da) / la, 0, 1), k); }
}

function roundBox(A, B, margin, out) {
  const [a, d] = spine(A), r = A.shape.r, h = B.shape.h, p0 = unturn(B.R, sub(a, B.p)), dir = unturn(B.R, d), long = A.shape.type === 'capsule';
  const add = (t, best = Infinity) => {
    const { d: gap, n } = pointBox(along(p0, dir, t), h), s = gap - r;
    if (s > margin || s > best) return s;
    const N = neg(turn(B.R, n));
    out.push({ p: along(along(a, d, t), N, r + s / 2), n: N, s });
    return s;
  };
  if (!long) { add(0); return; }
  const e0 = add(0), e1 = add(1), t = lowest((x) => pointBox(along(p0, dir, x), h).d);
  if (t > 0.02 && t < 0.98) add(t, Math.min(e0, e1) - 1e-3);
}

function roundMesh(A, mesh, margin, out) {
  const [a, d] = spine(A), r = A.shape.r, reach = r + margin, end = along(a, d, 1), lo = [], hi = [];
  for (let k = 0; k < 3; k++) { lo[k] = Math.min(a[k], end[k]) - reach; hi[k] = Math.max(a[k], end[k]) + reach; }
  const lists = [[], [], []], long = A.shape.type === 'capsule';
  search(mesh, near(lo, hi), (t) => {
    const c = corners(mesh, t), n = mesh.n.slice(t * 3, t * 3 + 3);
    const look = (x, list, best = Infinity) => {
      const p = along(a, d, x);
      if (dot(sub(p, c[0]), n) < 0) return Infinity; // behind the face
      const [q, part] = closestOnTriangle(p, ...c), e = sub(p, q), l = hypot(e[0], e[1], e[2]);
      const feature = l < 1e-7 || dot(e, n) > l * 0.99999 ? 6 : part; // straight above an edge counts as the face
      if (l <= reach && l < best) lists[list].push({ t, l, feature, q, n: feature === 6 ? n : [e[0] / l, e[1] / l, e[2] / l] });
      return l;
    };
    const e0 = look(0, 0);
    if (!long) return;
    const e1 = look(1, 1), x = lowest((k) => { const p = along(a, d, k), q = closestOnTriangle(p, ...c)[0]; return hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); });
    if (x > 0.02 && x < 0.98) look(x, 2, Math.min(e0, e1) - 1e-3);
  });
  // Nearest first. Once a face is touched its own edges and corners say nothing new, which is what stops
  // a ball catching on the joins between the triangles of a flat floor.
  for (const list of lists) {
    const spent = new Set();
    for (const c of list.sort((x, y) => x.l - y.l || x.t - y.t)) {
      const id = [0, 1, 2].map((k) => mesh.tri[c.t * 3 + k]), edge = (k) => { const x = id[k], y = id[(k + 1) % 3]; return x < y ? `${x}_${y}` : `${y}_${x}`; };
      if (c.feature < 3 ? !mesh.corner[id[c.feature]] : c.feature < 6 && !mesh.sharp[c.t * 3 + c.feature - 3]) continue; // a neighbouring face says it better
      if (c.feature < 6 && spent.has(c.feature < 3 ? id[c.feature] : edge(c.feature - 3))) continue;
      if (c.feature === 6) for (let k = 0; k < 3; k++) spent.add(id[k]).add(edge(k));
      else if (c.feature > 2) spent.add(id[c.feature - 3]).add(id[(c.feature - 2) % 3]).add(edge(c.feature - 3));
      else spent.add(id[c.feature]);
      out.push({ p: along(c.q, c.n, (c.l - r) / 2), n: neg(c.n), s: c.l - r });
    }
  }
}

/** Cuts a flat polygon to the side of a plane where n.p <= d. */
function cut(poly, n, d) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], x = dot(n, a) - d, y = dot(n, b) - d;
    if (x <= 0) out.push(a);
    if ((x < 0 && y > 0) || (x > 0 && y < 0)) out.push(along(a, sub(b, a), x / (x - y)));
  }
  return out;
}
const boxAxes = (b) => [axis(b.R, 0), axis(b.R, 1), axis(b.R, 2)];
const spread = (U, h, n) => Math.abs(dot(U[0], n)) * h[0] + Math.abs(dot(U[1], n)) * h[1] + Math.abs(dot(U[2], n)) * h[2];
/** The four corners of the face of a box that looks most along n. */
function boxFace(c, U, h, n) {
  let k = 0, best = -1;
  for (let i = 0; i < 3; i++) { const d = Math.abs(dot(U[i], n)); if (d > best + 1e-6) { best = d; k = i; } }
  const m = along(c, U[k], dot(U[k], n) < 0 ? -h[k] : h[k]), i = (k + 1) % 3, j = (k + 2) % 3;
  return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => along(along(m, U[i], h[i] * x), U[j], h[j] * y));
}
/** Cuts a polygon to the column that rises from face k of a box. */
function cutToBox(poly, c, U, h, k) {
  for (let i = 0; i < 3 && poly.length; i++) if (i !== k) { const o = dot(U[i], c); poly = cut(cut(poly, U[i], o + h[i]), neg(U[i]), h[i] - o); }
  return poly;
}
/** Middle of the shortest line between two endless lines. */
function between(p, d, q, e) {
  const r = sub(p, q), a = dot(d, d), b = dot(d, e), c = dot(e, e), k = a * c - b * b || EPS;
  const x = along(p, d, (b * dot(e, r) - c * dot(d, r)) / k), y = along(q, e, (a * dot(e, r) - b * dot(d, r)) / k);
  return [(x[0] + y[0]) / 2, (x[1] + y[1]) / 2, (x[2] + y[2]) / 2];
}

function boxBox(A, B, margin, out) {
  const U = boxAxes(A), V = boxAxes(B), g = A.shape.h, h = B.shape.h, d = sub(B.p, A.p);
  let faceA = -Infinity, ka = 0, faceB = -Infinity, kb = 0;
  for (let k = 0; k < 3; k++) {
    const s = Math.abs(dot(d, U[k])) - g[k] - spread(V, h, U[k]);
    if (s > margin) return;
    if (s > faceA + 1e-6) { faceA = s; ka = k; }
  }
  for (let k = 0; k < 3; k++) {
    const s = Math.abs(dot(d, V[k])) - h[k] - spread(U, g, V[k]);
    if (s > margin) return;
    if (s > faceB + 1e-6) { faceB = s; kb = k; }
  }
  let edge = -Infinity, en = null, ei = 0, ej = 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    let n = cross(U[i], V[j]); const l = hypot(n[0], n[1], n[2]);
    if (l < 0.05) continue;
    n = [n[0] / l, n[1] / l, n[2] / l];
    const o = dot(d, n), s = Math.abs(o) - spread(U, g, n) - spread(V, h, n);
    if (s > margin) return;
    if (s > edge + 1e-6) { edge = s; en = o < 0 ? neg(n) : n; ei = i; ej = j; }
  }
  const face = Math.max(faceA, faceB), slack = 0.005 + 0.02 * Math.min(...g, ...h);
  if (en && edge > face + slack) {
    let p = A.p, q = B.p;
    for (let k = 0; k < 3; k++) { if (k !== ei) p = along(p, U[k], dot(U[k], en) < 0 ? -g[k] : g[k]); if (k !== ej) q = along(q, V[k], dot(V[k], en) < 0 ? h[k] : -h[k]); }
    out.push({ p: between(p, U[ei], q, V[ej]), n: en, s: edge });
    return;
  }
  const onA = faceA >= faceB - 1e-3; // steady choice, so contacts do not swap sides every step
  const [c, W, w, k, c2, W2, w2] = onA ? [A.p, U, g, ka, B.p, V, h] : [B.p, V, h, kb, A.p, U, g];
  const o = onA ? dot(d, W[k]) : -dot(d, W[k]), n = o < 0 ? neg(W[k]) : W[k], top = dot(n, c) + w[k];
  for (const p of cutToBox(boxFace(c2, W2, w2, neg(n)), c, W, w, k)) {
    const s = dot(n, p) - top;
    if (s <= margin) out.push({ p: along(p, n, -s / 2), n: onA ? n : neg(n), s });
  }
}

function boxMesh(A, mesh, margin, out) {
  const U = boxAxes(A), h = A.shape.h, c = A.p, lo = [], hi = [];
  for (let k = 0; k < 3; k++) { const e = Math.abs(U[0][k]) * h[0] + Math.abs(U[1][k]) * h[1] + Math.abs(U[2][k]) * h[2] + margin; lo[k] = c[k] - e; hi[k] = c[k] + e; }
  const slack = 0.005 + 0.02 * Math.min(...h);
  search(mesh, near(lo, hi), (t) => {
    const T = corners(mesh, t), N = mesh.n.slice(t * 3, t * 3 + 3), height = dot(sub(c, T[0]), N);
    if (height < 0) return;
    const flat = height - spread(U, h, N);
    if (flat > margin) return;
    // n points out of the triangle and into the box
    const gap = (n) => dot(c, n) - spread(U, h, n) - Math.max(dot(T[0], n), dot(T[1], n), dot(T[2], n));
    let side = -Infinity, sn = null, sk = 0;
    for (let k = 0; k < 3; k++) for (const n of [U[k], neg(U[k])]) { const s = gap(n); if (s > margin) return; if (s > side + 1e-6) { side = s; sn = n; sk = k; } }
    let edge = -Infinity, en = null, ei = 0, ej = 0;
    const E = [sub(T[1], T[0]), sub(T[2], T[1]), sub(T[0], T[2])];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const x = cross(U[i], E[j]), l = hypot(x[0], x[1], x[2]);
      if (l < 0.05 * hypot(...E[j])) continue;
      for (const f of [1 / l, -1 / l]) { const n = [x[0] * f, x[1] * f, x[2] * f], s = gap(n); if (s > margin) return; if (s > edge + 1e-6) { edge = s; en = n; ei = i; ej = j; } }
    }
    const add = (p, n, s) => { if (s <= margin) out.push({ p, n: neg(n), s }); };
    if (flat >= side - slack && flat >= edge - slack) {
      let poly = boxFace(c, U, h, neg(N));
      for (let k = 0; k < 3 && poly.length; k++) { const n = cross(E[k], N); poly = cut(poly, n, dot(n, T[k]) + 1e-6); }
      for (const p of poly) { const s = dot(sub(p, T[0]), N); add(along(p, N, -s / 2), N, s); }
      return;
    }
    const n = side >= edge - slack ? sn : en;
    if (dot(n, N) < -0.01) return;
    // Only edges that stick out can push sideways; the joins inside a flat floor cannot.
    const reach = T.map((p) => dot(p, n)), most = Math.max(...reach), at = [0, 1, 2].filter((k) => reach[k] > most - 1e-4);
    const sharp = (k) => mesh.sharp[t * 3 + k];
    if (at.length === 1 && !sharp(at[0]) && !sharp((at[0] + 2) % 3)) return;
    if (at.length === 2 && !sharp((at[0] + 1) % 3 === at[1] ? at[0] : at[1])) return;
    if (n === sn) {
      const top = dot(c, n) - h[sk];
      for (const p of cutToBox(T, c, U, h, sk)) { const s = top - dot(p, n); add(along(p, n, s / 2), n, s); }
    } else {
      let p = c;
      for (let k = 0; k < 3; k++) if (k !== ei) p = along(p, U[k], dot(U[k], n) < 0 ? h[k] : -h[k]);
      add(between(p, U[ei], T[ej], E[ej]), n, edge);
    }
  });
}

/** Keeps four contacts for each direction: the deepest, then the ones that spread the load widest. Up to four more that have gone in stay too, or it rocks from one to the next and never rests. */
function thin(list) {
  if (list.length <= 4) return list;
  const groups = [];
  for (const c of list) { const g = groups.find((x) => dot(x[0].n, c.n) > 0.98); if (g) g.push(c); else groups.push([c]); }
  const out = [];
  for (const g of groups) {
    if (g.length <= 4) { out.push(...g); continue; }
    const take = (score) => { let best = 0, top = -Infinity; g.forEach((c, i) => { const v = score(c); if (v > top + 1e-9) { top = v; best = i; } }); return g.splice(best, 1)[0]; };
    const far = (a, b) => (a.p[0] - b.p[0]) ** 2 + (a.p[1] - b.p[1]) ** 2 + (a.p[2] - b.p[2]) ** 2;
    const a = take((c) => -c.s), b = take((c) => far(c, a)), area = (c) => dot(cross(sub(b.p, a.p), sub(c.p, a.p)), a.n);
    const c = take((x) => Math.abs(area(x))), sign = Math.sign(area(c)) || 1, e = take((x) => -sign * area(x));
    out.push(a, b, c, e, ...g.filter((x) => x.s < 0).slice(0, 4));
  }
  return out;
}

const KINDS = ['static', 'dynamic', 'kinematic', 'character'], RANK = { sphere: 0, capsule: 0, box: 1, mesh: 2, parts: 3 };
/** The single shapes a body is made of, each as a body of its own. */
const piecesOf = (b) => b.shape.type !== 'parts' ? [b] : b.shape.list.map(({ shape, p }) => ({ shape, p: V.add(b.p, turn(b.R, p)), R: b.R }));
/** Does a shape start inside any one part of a body? Then a ray or a slide ignores all of it, as it does a single shape. */
const within = (b, A) => piecesOf(b).some((x) => collide(A, x, 0).some((k) => k.s < -2 * SKIN));
/** Contacts between two bodies that are within `margin` of each other. */
function collide(A, B, margin) {
  if (A.shape.type === 'parts' || B.shape.type === 'parts') {
    const near = [], a = piecesOf(A), b = piecesOf(B), boxes = b.map((y) => boundsOfBody(y, margin));
    for (const x of a) { const p = boundsOfBody(x); b.forEach((y, i) => { const q = boxes[i]; if (p[0] <= q[3] && p[3] >= q[0] && p[1] <= q[4] && p[4] >= q[1] && p[2] <= q[5] && p[5] >= q[2]) near.push(...collide(x, y, margin)); }); }
    return thin(near);
  }
  const a = RANK[A.shape.type], b = RANK[B.shape.type];
  if (a > b) return collide(B, A, margin).map((c) => ({ p: c.p, n: neg(c.n), s: c.s }));
  const out = [];
  if (a === 0 && b === 0) roundRound(A, B, margin, out);
  else if (a === 0 && b === 1) roundBox(A, B, margin, out);
  else if (a === 1 && b === 1) boxBox(A, B, margin, out);
  else if (b === 2 && a < 2) { // work in the mesh's own space, which is only moved and turned, so lengths hold
    const R = A.R, S = B.R, local = { shape: A.shape, p: unturn(S, sub(A.p, B.p)), R: [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => S[i] * R[j] + S[3 + i] * R[3 + j] + S[6 + i] * R[6 + j])) };
    (a === 0 ? roundMesh : boxMesh)(local, B.shape.data, margin, out);
    for (const c of out) { const p = turn(S, c.p); c.p = [p[0] + B.p[0], p[1] + B.p[1], p[2] + B.p[2]]; c.n = turn(S, c.n); }
  }
  return thin(out);
}

/** World box around a body, grown by `margin`. */
function boundsOfBody(b, margin = 0) {
  const { shape: s, R, p } = b;
  if (s.type === 'parts') { const all = piecesOf(b).map((x) => boundsOfBody(x, margin)); return all[0].map((_, k) => (k < 3 ? Math.min : Math.max)(...all.map((x) => x[k]))); }
  if (s.type === 'mesh') {
    const { lo, hi } = s.data, c = turn(R, [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2]), h = [(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2];
    const e = [0, 3, 6].map((i) => Math.abs(R[i]) * h[0] + Math.abs(R[i + 1]) * h[1] + Math.abs(R[i + 2]) * h[2] + margin);
    return [p[0] + c[0] - e[0], p[1] + c[1] - e[1], p[2] + c[2] - e[2], p[0] + c[0] + e[0], p[1] + c[1] + e[1], p[2] + c[2] + e[2]];
  }
  let x, y, z;
  if (s.type === 'box') {
    const h = s.h;
    x = Math.abs(R[0]) * h[0] + Math.abs(R[1]) * h[1] + Math.abs(R[2]) * h[2];
    y = Math.abs(R[3]) * h[0] + Math.abs(R[4]) * h[1] + Math.abs(R[5]) * h[2];
    z = Math.abs(R[6]) * h[0] + Math.abs(R[7]) * h[1] + Math.abs(R[8]) * h[2];
  } else { const h = s.type === 'capsule' ? s.h : 0; x = Math.abs(R[1]) * h + s.r; y = Math.abs(R[4]) * h + s.r; z = Math.abs(R[7]) * h + s.r; }
  x += margin; y += margin; z += margin;
  return [p[0] - x, p[1] - y, p[2] - z, p[0] + x, p[1] + y, p[2] + z];
}

/** Where a ray (unit direction) first meets a body from outside: { t, n } or null. */
function rayBody(b, from, dir, max) {
  if (b.shape.type === 'parts') return within(b, { shape: { type: 'sphere', r: 0 }, p: from, R: b.R }) ? null : piecesOf(b).map((x) => rayBody(x, from, dir, max)).reduce((x, y) => (!x || (y && y.t < x.t) ? y : x), null);
  const o = unturn(b.R, sub(from, b.p)), d = unturn(b.R, dir), s = b.shape;
  let t = Infinity, n = null;
  if (s.type === 'box') {
    let lo = -Infinity, hi = Infinity, k = 0;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-12) { if (Math.abs(o[i]) > s.h[i]) return null; continue; }
      const x = (-s.h[i] - o[i]) / d[i], y = (s.h[i] - o[i]) / d[i];
      if (Math.min(x, y) > lo) { lo = Math.min(x, y); k = i; }
      hi = Math.min(hi, Math.max(x, y));
    }
    if (lo < 0 || lo > hi) return null;
    t = lo; n = [0, 0, 0]; n[k] = d[k] > 0 ? -1 : 1;
  } else if (s.type === 'mesh') {
    const m = s.data;
    search(m, crosses(o, d, () => Math.min(t, max)), (i) => {
      const N = m.n.slice(i * 3, i * 3 + 3), k = dot(N, d);
      if (k >= -1e-12) return;
      const T = corners(m, i), x = dot(sub(T[0], o), N) / k;
      if (x < 0 || x >= t) return;
      const p = along(o, d, x);
      for (let e = 0; e < 3; e++) if (dot(cross(sub(T[(e + 1) % 3], T[e]), sub(p, T[e])), N) < -1e-9) return;
      t = x; n = N;
    });
  } else {
    const h = s.type === 'capsule' ? s.h : 0;
    const inside = hypot(o[0], o[1] - clamp(o[1], -h, h), o[2]) < s.r;
    if (inside) return null;
    const ball = (y) => {
      const q = [o[0], o[1] - y, o[2]], k = dot(q, d), e = k * k - dot(q, q) + s.r * s.r;
      if (e < 0) return;
      const x = -k - Math.sqrt(e);
      if (x >= 0 && x < t) { t = x; const p = along(q, d, x); n = [p[0] / s.r, p[1] / s.r, p[2] / s.r]; }
    };
    const a = d[0] * d[0] + d[2] * d[2], k = o[0] * d[0] + o[2] * d[2], e = k * k - a * (o[0] * o[0] + o[2] * o[2] - s.r * s.r);
    if (h && a > 1e-12 && e >= 0) {
      const x = (-k - Math.sqrt(e)) / a, p = along(o, d, x);
      if (x >= 0 && Math.abs(p[1]) <= h) { t = x; n = [p[0] / s.r, 0, p[2] / s.r]; }
    }
    if (!n) { ball(h); if (h) ball(-h); }
  }
  return n && t <= max ? { t, n: turn(b.R, n) } : null;
}

// ---- sliding a shape until it meets another. Each is a hard middle (a point, a line, a box or a triangle) with a round skin.

const SKIN = 0.001; // a box has a millimetre of it, so that one resting on a floor still has a gap to measure
function middleOf(b) {
  const s = b.shape;
  if (s.type === 'sphere') return { r: s.r, far: () => b.p };
  if (s.type === 'capsule') { const u = axis(b.R, 1); return { r: s.r, far: (d) => along(b.p, u, dot(d, u) < 0 ? -s.h : s.h) }; }
  const U = boxAxes(b), r = Math.min(SKIN, ...s.h.map((x) => x / 2));
  return { r, far: (d) => { let p = b.p; for (let k = 0; k < 3; k++) p = along(p, U[k], dot(d, U[k]) < 0 ? r - s.h[k] : s.h[k] - r); return p; } };
}
const triangleMiddle = (T) => ({ r: 0, far: (d) => { const x = T.map((p) => dot(d, p)); return T[x[0] >= x[1] ? (x[0] >= x[2] ? 0 : 2) : x[1] >= x[2] ? 1 : 2]; } });

const ORIGIN = [0, 0, 0];
/** The part of up to four points that is nearest the origin: { v, keep: [point], share: [how much of each] }, or null when they go all round it. */
function nearestOf(S) {
  if (S.length === 1) return { v: S[0].w, keep: S, share: [1] };
  if (S.length === 2) { const d = sub(S[1].w, S[0].w), t = clamp(-dot(S[0].w, d) / (dot(d, d) || 1), 0, 1); return t === 0 ? nearestOf([S[0]]) : t === 1 ? nearestOf([S[1]]) : { v: along(S[0].w, d, t), keep: S, share: [1 - t, t] }; }
  if (S.length === 3) {
    const [a, b, c] = S, n = cross(sub(b.w, a.w), sub(c.w, a.w));
    if (dot(n, n) < 1e-24) return [[a, b], [b, c], [c, a]].map(nearestOf).reduce((x, y) => (dot(y.v, y.v) < dot(x.v, x.v) ? y : x));
    const [v, part] = closestOnTriangle(ORIGIN, a.w, b.w, c.w);
    if (part < 3) return nearestOf([S[part]]);
    if (part < 6) return nearestOf([S[part - 3], S[(part - 2) % 3]]);
    const k = 1 / dot(n, n), y = dot(cross(sub(v, a.w), sub(c.w, a.w)), n) * k, z = dot(cross(sub(b.w, a.w), sub(v, a.w)), n) * k;
    return { v, keep: S, share: [1 - y - z, y, z] };
  }
  let inside = true, best = null;
  for (let i = 0; i < 4; i++) {
    const f = S.filter((_, k) => k !== i), n = cross(sub(f[1].w, f[0].w), sub(f[2].w, f[0].w)), here = -dot(n, f[0].w), there = dot(n, sub(S[i].w, f[0].w));
    if (!(here * there > 1e-18)) inside = false;
    const x = nearestOf(f);
    if (!best || dot(x.v, x.v) < dot(best.v, best.v)) best = x;
  }
  return inside ? null : best;
}
/** The gap between two middles, A moved by `by`: { d, n: from A to B, q: the place on B }, or null when they cross. */
function gapBetween(A, B, by) {
  const add = (d) => { const a = A.far(d), q = B.far(neg(d)); return { w: [q[0] - a[0] - by[0], q[1] - a[1] - by[1], q[2] - a[2] - by[2]], q }; };
  let now = nearestOf([add([1, 0, 0])]);
  for (let i = 0; i < 48; i++) {
    const size = dot(now.v, now.v);
    if (size < 1e-18) return null;
    const next = add(now.v);
    if (size - dot(now.v, next.w) <= 1e-11 * size + 1e-16 || now.keep.some((k) => k.w[0] === next.w[0] && k.w[1] === next.w[1] && k.w[2] === next.w[2])) break;
    const better = nearestOf([...now.keep, next]);
    if (!better) return null;
    if (dot(better.v, better.v) >= size) break;
    now = better;
  }
  const d = hypot(...now.v), q = [0, 0, 0];
  now.keep.forEach((k, i) => { for (let a = 0; a < 3; a++) q[a] += k.q[a] * now.share[i]; });
  return { d, n: now.v.map((x) => x / d), q };
}
/** How far A can go along d before it meets B: { t, n: out of B, p } or null. Between round and straight-sided shapes no step can overshoot. */
function castMiddle(A, B, d, max) {
  let t = 0, last = null;
  for (let i = 0; i < 64; i++) {
    const g = gapBetween(A, B, [d[0] * t, d[1] * t, d[2] * t]);
    if (!g) break;
    const s = g.d - A.r - B.r, closing = dot(d, g.n);
    if (i === 0 && s < -2 * SKIN) return null; // it starts inside
    if (closing <= 1e-6) return null; // going past, or away
    last = { t, n: neg(g.n), p: along(g.q, g.n, -B.r) };
    if (s <= 1e-6) return last;
    t += s / closing;
    if (t > max) return null;
  }
  return last;
}
function castBody(A, B, d, max) {
  if (B.shape.type === 'parts') return within(B, A) ? null : piecesOf(B).map((x) => castBody(A, x, d, max)).reduce((x, y) => (!x || (y && y.t < x.t) ? y : x), null);
  if (B.shape.type !== 'mesh') return castMiddle(middleOf(A), middleOf(B), d, max);
  const S = B.R, m = B.shape.data, D = unturn(S, d), local = { shape: A.shape, p: unturn(S, sub(A.p, B.p)), R: [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => S[i] * A.R[j] + S[3 + i] * A.R[3 + j] + S[6 + i] * A.R[6 + j])) };
  const a = middleOf(local), x = boundsOfBody(local), size = [x[3] - local.p[0], x[4] - local.p[1], x[5] - local.p[2]]; let best = null;
  search(m, crosses(local.p, D, () => (best ? best.t : max), size.map((e) => e + 1e-3)), (i) => {
    const N = m.n.slice(i * 3, i * 3 + 3), T = corners(m, i);
    if (dot(N, D) >= 0 || dot(sub(local.p, T[0]), N) < 0) return; // only the front of a face is solid
    const hit = castMiddle(a, triangleMiddle(T), D, best ? best.t : max);
    if (hit && (!best || hit.t < best.t)) best = hit;
  });
  return best && { t: best.t, n: turn(S, best.n), p: V.add(turn(S, best.p), B.p) };
}

// ---- the world. It is plain data (bodies, contacts, clock), so snapshot() and restore() bring it back exactly.
// Each step finds contacts once, then solves them in four short soft-contact substeps. Contacts are found ahead of
// time by however far a body can travel in the step, which is what stops fast things passing through thin ones.
// Boxes turn freely (they are not axis aligned). Things that fall cannot use a mesh collider.

const STEP = 1 / 60;
const SUBSTEPS = 4, TOUCH = 0.01, SLEEP_AFTER = 0.5, SLEEP_SPEED = 0.05;
const MOST_TURN = 0.8; // radians a step (about 7.5 turns a second): the contact sums assume small turns
const DEG = 180 / Math.PI;

// ---- turning

const quatMul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const quatNorm = (q) => { const l = Math.hypot(...q) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
const matrixOf = ([x, y, z, w]) => [
  1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
  2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
  2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
/** Rotation rows back to degrees: X, then Y, then Z. */
function eulerOf(R) {
  const s = Math.max(-1, Math.min(1, -R[6]));
  if (Math.abs(s) > 0.999999) return { rx: Math.atan2(-R[5], R[4]) * DEG, ry: Math.asin(s) * DEG, rz: 0 };
  return { rx: Math.atan2(R[7], R[8]) * DEG, ry: Math.asin(s) * DEG, rz: Math.atan2(R[3], R[0]) * DEG };
}
/** Degrees, X then Y then Z, to a turn as [x, y, z, w]. */
function quatOf({ rx = 0, ry = 0, rz = 0 }) {
  const one = (k, a) => { const q = [0, 0, 0, Math.cos(a / DEG / 2)]; q[k] = Math.sin(a / DEG / 2); return q; };
  return quatMul(one(2, rz), quatMul(one(1, ry), one(0, rx)));
}
// A place is given either way: { t: [x, y, z], r: [x, y, z, w] } as a node has it, or { px, py, pz, rx, ry, rz } with the turn in degrees.
const byNode = (at) => !!(at.t || at.r);

// ---- the world and what is in it

const caches = new WeakMap(); // look-ups worked out from the bodies; never part of the state
function lookup(world) {
  let c = caches.get(world);
  if (!c || c.version !== world.version || c.bodies !== world.bodies) {
    c = { version: world.version, bodies: world.bodies, byId: new Map(world.bodies.map((b) => [b.id, b])) };
    c.sources = world.bodies.filter(b => b.pull);
    c.fixed = world.bodies.filter((b) => b.kind === 'static').map((b) => ({ b, box: boundsOfBody(b) })).sort((x, y) => x.box[0] - y.box[0]);
    caches.set(world, c);
  }
  return c;
}

/**
 * apart: pairs of layers that pass through one another, as { 'one|other': true } with the names in order.
 * stay: also tell, every step, of whatever is still touching.
 */
function createWorld({ gravity = [0, -9.81, 0], apart = null, stay = false } = {}) {
  return { gravity: [...gravity], apart: apart && { ...apart }, stay, time: 0, left: 0, version: 0, next: 1, bodies: [], contacts: [], touching: [], meshes: {}, warnings: [] };
}

const meets = (world, a, b) => !world.apart || !world.apart[a.layer < b.layer ? `${a.layer}|${b.layer}` : `${b.layer}|${a.layer}`];

/** How far a body reaches from its middle along a direction. */
const reachAlong = (b, n) => { const s = b.shape; return s.type === 'box' ? spread(boxAxes(b), s.h, n) : s.r + (s.type === 'capsule' ? Math.abs(dot(axis(b.R, 1), n)) * s.h : 0); };
/** Is one of these a one-way platform that the other is on the open side of, coming up through, or dropping through? Judged from where they are when a step begins. */
function passes(world, a, b) {
  if (!a.oneWay === !b.oneWay) return false;
  const [p, o] = a.oneWay ? [a, b] : [b, a], n = turn(p.R, p.oneWay);
  if (RANK[o.shape.type] > 1) return false;
  if (o.through > world.time) return true;
  const gap = dot(n, sub(o.p, p.p)) - reachAlong(p, n) - reachAlong(o, n);
  return gap < -0.05 || (gap < -1e-3 && dot(n, sub(o.v, p.v)) > 0.5);
}

const bodyOf = (world, id) => lookup(world).byId.get(id) || null;

function massOf(shape, mass) {
  const m = Math.max(mass, 1e-6);
  let i;
  if (shape.type === 'parts') i = shape.spread.map((x) => x * m);
  else if (shape.type === 'box') { const [x, y, z] = shape.h; i = [(y * y + z * z) * m / 3, (x * x + z * z) * m / 3, (x * x + y * y) * m / 3]; }
  else {
    const r = shape.r, L = 2 * (shape.h || 0), tube = L * r * r, balls = 4 / 3 * r ** 3, mt = m * tube / (tube + balls), mb = m - mt;
    const side = mt * (r * r / 4 + L * L / 12) + mb * (0.4 * r * r + L * L / 4 + 0.375 * L * r);
    i = [side, mt * r * r / 2 + mb * 0.4 * r * r, side];
  }
  return { invMass: 1 / m, invInertia: i.map((x) => 1 / Math.max(x, 1e-9)) };
}

/**
 * Adds a body and returns it. kind: static | dynamic | kinematic | character. `offset` is from the thing's own middle to
 * the shape's, before turning. `hold` is the turn a character is drawn with, as its capsule always stands up straight.
 * `near` is how far off (in metres) it starts to meet things. Left out, that grows with its speed, so nothing fast is missed. Give a small
 * number for a kinematic body the game steps about by itself (up a step in one go), which must not ram what it only stepped past.
 */
function addBody(world, { id, kind = 'static', shape, p = [0, 0, 0], q = [0, 0, 0, 1], scale = [1, 1, 1], offset = [0, 0, 0], mass = 1, friction = 0.6, bounce = 0, gravityScale = 1, lockMove = [false, false, false], lockTurn = [false, false, false], trigger = false, layer = 'default', character = null, hold = null, node = null, oneWay = null, pull = null, damping = null, near = null }) {
  if (bodyOf(world, id)) throw unsure(`There is already a body for ${id}`);
  if (!KINDS.includes(kind)) throw unsure(`A body is ${KINDS.join(', ')}, not ${kind}.`);
  if (!shape || !(shape.type in RANK)) throw unsure('A body needs a shape: box, sphere, capsule, mesh or parts.');
  if (kind === 'dynamic' && shape.type === 'mesh') throw unsure('A mesh collider cannot fall. Use a box, sphere or capsule.');
  if (kind === 'character' && shape.type !== 'capsule') throw unsure('A character needs a capsule.');
  if (oneWay && RANK[shape.type] > 1) throw unsure('A one-way platform cannot be a mesh or parts. Use a box, sphere or capsule.');
  if (trigger && shape.type === 'mesh') throw unsure('A trigger cannot be a mesh. Use a box, sphere or capsule.');
  if (near != null && !(Number.isFinite(near) && near >= 0)) throw unsure('near is a number of metres, 0 or more: how far off a body starts to meet things.');
  if (damping != null && !(damping.length === 2 && [...damping].every((x) => Number.isFinite(x) && x >= 0))) throw unsure('damping is two numbers, 0 or more: how fast moving and turning slow down.');
  if (kind === 'character') { hold = hold || { q: quatNorm(q) }; q = [0, 0, 0, 1]; character = character || {}; }
  if (pull) {
    const { r, g = 1, reach = r, c = [0, 0, 0] } = pull;
    if (kind !== 'static' || trigger || ![r, g, reach].every(Number.isFinite) || r <= 0 || g < 0 || reach < 0 || !Array.isArray(c) || c.length !== 3 || !c.every(Number.isFinite)) throw unsure('Gravity needs a solid static body, a positive radius, non-negative strength and reach and a centre of three numbers.');
    pull = g ? { r, g, reach, c: [...c] } : null;
  }
  const R = matrixOf(q), o = turn(R, offset);
  const body = {
    ...(pull && { pull }), id, n: world.next++, kind, shape, p: [p[0] + o[0], p[1] + o[1], p[2] + o[2]], q: [...q], R, offset: [...offset], scale: [...scale],
    v: [0, 0, 0], w: [0, 0, 0], force: [0, 0, 0], ...(kind === 'dynamic' ? massOf(shape, mass) : { invMass: 0, invInertia: [0, 0, 0] }), mass,
    friction, bounce, gravityScale, lockMove: [...lockMove], lockTurn: [...lockTurn], trigger, layer, asleep: false, still: 0, target: null, driven: false,
    character: character && { speed: 5, jump: 1.2, stepHeight: 0.3, maxSlope: 50, move: [0, 0, 0], wantsJump: false, grounded: false, ground: null, normal: [0, 1, 0], ...character }, hold, node, oneWay: oneWay && [...oneWay], through: 0, damping: damping && [...damping], ...(near != null && { near })
  };
  if (shape.type === 'mesh') world.meshes[id] = shape.data;
  world.bodies.push(body); world.version++;
  if (pull) wakeAround(world, body);
  if (body.kind === 'character') alignCharacter(world, body);
  return body;
}

/** Changes how a body is moved: a thing that stood still may fall, and one that fell may be carried. A mesh can only stand still or be carried. */
function setKind(world, id, kind) {
  const b = bodyOf(world, id);
  if (!b) return false;
  if (!KINDS.includes(kind) || kind === 'character' || b.kind === 'character') throw unsure('A body can change between static, dynamic and kinematic.');
  if (kind === 'dynamic' && b.shape.type === 'mesh') throw unsure('A mesh collider cannot fall. Use a box, sphere or capsule.');
  if (b.pull && kind !== 'static') throw unsure('A body with a pull of its own has to stay still.');
  if (kind === b.kind) return true;
  wakeAround(world, b); b.kind = kind; Object.assign(b, kind === 'dynamic' ? massOf(b.shape, b.mass) : { invMass: 0, invInertia: [0, 0, 0] });
  b.v = [0, 0, 0]; b.w = [0, 0, 0]; b.force = [0, 0, 0]; b.target = null; b.driven = false; wake(b); world.version++;
  return true;
}

function wake(body) { if (body) { body.asleep = false; body.still = 0; } }
function wakeAround(world, body) {
  if (body.pull) { for (const o of world.bodies) if (o.invMass) wake(o); return; }
  for (const c of world.contacts) { if (c.a === body.n || c.b === body.n) for (const o of world.bodies) if (o.n === c.a || o.n === c.b) wake(o); }
  const x = boundsOfBody(body, 0.05);
  for (const o of world.bodies) if (o.asleep) { const y = boundsOfBody(o); if (x[0] <= y[3] && x[3] >= y[0] && x[1] <= y[4] && x[4] >= y[1] && x[2] <= y[5] && x[5] >= y[2]) wake(o); }
}

function removeBody(world, id) {
  const body = bodyOf(world, id);
  if (!body) return false;
  wakeAround(world, body);
  world.bodies.splice(world.bodies.indexOf(body), 1); delete world.meshes[id];
  world.contacts = world.contacts.filter((c) => c.a !== body.n && c.b !== body.n);
  world.touching = world.touching.filter((c) => c.a !== id && c.b !== id);
  for (const o of world.bodies) if (o.character?.ground === id) { o.character.ground = null; o.character.grounded = false; }
  world.version++;
  return true;
}

function poseFrom(body, at) {
  const node = byNode(at), t = node ? at.t || placeOfBody(body).t : [at.px || 0, at.py || 0, at.pz || 0], turned = node ? (at.r ? quatNorm(at.r) : localTurn(body)) : quatOf(at);
  const q = body.kind === 'character' ? [0, 0, 0, 1] : turned, R = matrixOf(q), o = turn(R, body.offset);
  return { p: [t[0] + o[0], t[1] + o[1], t[2] + o[2]], q, R, ...(body.hold ? { hold: node ? { q: turned } : { rx: at.rx || 0, ry: at.ry || 0, rz: at.rz || 0 } } : {}) };
}
/** Puts a body somewhere at once. Its speed is kept. Scale is fixed when the body is made. */
function setTransform(world, id, t) {
  const body = bodyOf(world, id);
  if (!body) return false;
  wakeAround(world, body);
  Object.assign(body, poseFrom(body, t)); body.target = null;
  if (body.kind === 'character') { delete body.horizon; alignCharacter(world, body); }
  wake(body); wakeAround(world, body); if (body.kind === 'static') world.version++;
  return true;
}
/** Carries a kinematic body to a place over the next step, pushing and carrying what it meets. A move of more than `jump` metres puts it there with no speed, so it flings nothing. */
function moveTo(world, id, t, { jump = Infinity } = {}) {
  const body = bodyOf(world, id);
  if (!body) return false;
  if (body.kind !== 'kinematic') return setTransform(world, id, t);
  const { p, q } = poseFrom(body, t);
  if (hypot(p[0] - body.p[0], p[1] - body.p[1], p[2] - body.p[2]) > jump) { setTransform(world, id, t); body.v = [0, 0, 0]; body.w = [0, 0, 0]; body.driven = false; return true; }
  body.target = { p, q };
  return true;
}

const localTurn = b => b.hold ? b.hold.q || quatOf(b.hold) : b.q;
const turnOf = b => b.radial ? quatMul(b.horizon || b.q, localTurn(b)) : localTurn(b);
const placeOfBody = (b) => { const o = turn(b.R, b.offset); return { t: [b.p[0] - o[0], b.p[1] - o[1], b.p[2] - o[2]], r: [...turnOf(b)], s: [...b.scale] }; };
/** Where the thing now is, as a node has it: { t, r, s }. */
const placeOf = (world, id) => { const b = bodyOf(world, id); return b && placeOfBody(b); };
/** Where the thing now is, in nine numbers with the turn in degrees. */
function transformOf(world, id) {
  const b = bodyOf(world, id);
  if (!b) return null;
  const { t, s } = placeOfBody(b), { rx, ry, rz } = b.hold && !b.hold.q && !b.radial ? b.hold : eulerOf(matrixOf(turnOf(b)));
  return { px: t[0], py: t[1], pz: t[2], rx, ry, rz, sx: s[0], sy: s[1], sz: s[2] };
}
/** Turns a character to face a way, in radians about Y, where 0 is +Z. It disturbs nothing, so it can be done every step. */
function face(world, id, angle) { const b = bodyOf(world, id); if (!b?.hold) return false; b.hold = { q: [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)] }; return true; }

function setVelocity(world, id, v, w) { const b = bodyOf(world, id); if (!b || b.kind === 'static') return false; b.v = [...v]; if (w) b.w = [...w]; b.driven = false; if (b.character && dot(axis(b.R, 1), v) > 0) b.character.grounded = false; wake(b); return true; }
/** A push for the whole of the next step, in newtons. */
function applyForce(world, id, f) { const b = bodyOf(world, id); if (!b?.invMass) return false; for (let k = 0; k < 3; k++) b.force[k] += f[k]; wake(b); return true; }
/** A sudden knock, in newton seconds, through the middle or at a world point. */
function applyImpulse(world, id, j, at = null) {
  const b = bodyOf(world, id);
  if (!b) return false;
  if (b.character) { for (let k = 0; k < 3; k++) b.v[k] += j[k] / b.mass; if (dot(axis(b.R, 1), j) > 0) b.character.grounded = false; return true; }
  if (!b.invMass) return false;
  for (let k = 0; k < 3; k++) if (!b.lockMove[k]) b.v[k] += j[k] * b.invMass;
  if (at) {
    const r = [at[0] - b.p[0], at[1] - b.p[1], at[2] - b.p[2]], t = unturn(b.R, [r[1] * j[2] - r[2] * j[1], r[2] * j[0] - r[0] * j[2], r[0] * j[1] - r[1] * j[0]]);
    turn(b.R, t.map((x, k) => x * b.invInertia[k])).forEach((x, k) => { if (!b.lockTurn[k]) b.w[k] += x; });
  }
  wake(b);
  return true;
}
/** What a character is trying to do: a speed across the ground in metres a second, and whether to jump. Kept until changed; a jump is used once. */
function setCharacterInput(world, id, { move, jump } = {}) {
  const c = bodyOf(world, id)?.character;
  if (!c) return false;
  if (move) c.move = [move[0], 0, move.length > 2 ? move[2] : move[1]];
  if (jump !== undefined) c.wantsJump = !!jump;
  return true;
}

const unit = (d) => { const l = hypot(...d); return l > 0 && Number.isFinite(l) ? d.map((x) => x / l) : null; };
/** Which bodies a question is about: not the ones to ignore, nor triggers unless asked, nor a layer that `layer` passes through. */
const asked = (world, { ignore = [], triggers = false, layer = null }) => world.bodies.filter((b) => (!b.trigger || triggers) && !ignore.includes(b.id) && (layer === null || meets(world, b, { layer })));
/** The first thing along a ray: { id, distance, point, normal } or null. Rays that start inside something ignore it. */
function raycast(world, from, direction, max = 1000, options = {}) {
  const d = unit(direction);
  if (!d) return null;
  let best = null; const far = () => (best ? best.distance : max), passes = crosses(from, d, far);
  for (const b of asked(world, options)) {
    const x = boundsOfBody(b);
    if (!passes([x[0], x[1], x[2], 0, x[3], x[4], x[5]], 0)) continue;
    if (b.oneWay && dot(d, turn(b.R, b.oneWay)) >= 0) continue; // it is open from this side
    const hit = rayBody(b, from, d, far());
    if (hit && (!best || hit.t < best.distance)) best = { id: b.id, distance: hit.t, point: along(from, d, hit.t), normal: hit.n };
  }
  return best;
}
/** A shape standing somewhere, for sweep() and overlaps(). at: [x, y, z] or { t, r }. */
function stood(shape, at) {
  if (!shape || !(shape.type in RANK) || RANK[shape.type] > 1) throw unsure('Only a box, a sphere or a capsule can be tried out.');
  return { shape, p: Array.isArray(at) ? [...at] : at.t || [0, 0, 0], R: matrixOf(quatNorm((!Array.isArray(at) && at.r) || [0, 0, 0, 1])) };
}
/** The first thing a shape would meet if it were slid along, without turning: { id, distance, point, normal } or null. One that it starts inside is ignored. */
function sweep(world, shape, at, direction, max = 1000, options = {}) {
  const d = unit(direction), A = stood(shape, at);
  if (!d) return null;
  const x = boundsOfBody(A), size = [(x[3] - x[0]) / 2, (x[4] - x[1]) / 2, (x[5] - x[2]) / 2];
  let best = null; const far = () => (best ? best.distance : max), passes = crosses(A.p, d, far, size.map((e) => e + 1e-3));
  for (const b of asked(world, options)) {
    const y = boundsOfBody(b);
    if (!passes([y[0], y[1], y[2], 0, y[3], y[4], y[5]], 0)) continue;
    if (b.oneWay && dot(d, turn(b.R, b.oneWay)) >= 0) continue;
    const hit = castBody(A, b, d, far());
    if (hit && (!best || hit.t < best.distance)) best = { id: b.id, distance: hit.t, point: hit.p, normal: hit.n };
  }
  return best;
}
/** The names of everything a shape would be touching or inside if it stood somewhere. */
function overlaps(world, shape, at, options = {}) {
  const A = stood(shape, at), x = boundsOfBody(A);
  return asked(world, options).filter((b) => { const y = boundsOfBody(b); return x[0] <= y[3] && x[3] >= y[0] && x[1] <= y[4] && x[4] >= y[1] && x[2] <= y[5] && x[5] >= y[2] && collide(A, b, 0).some((c) => c.s <= 0); }).map((b) => b.id);
}

/** A copy of everything that changes. Mesh colliders never change, so they are shared rather than copied. */
function snapshot(world) {
  const bodies = world.bodies.map(({ shape, ...b }) => ({ ...structuredClone(b), shape }));
  const { meshes, bodies: _, ...rest } = world;
  return { ...structuredClone(rest), bodies, meshes: { ...meshes } };
}
/** Puts a world back exactly as it was. The snapshot can be used again. */
function restore(world, snap) {
  for (const k of Object.keys(world)) delete world[k];
  Object.assign(world, snapshot(snap));
  caches.delete(world);
  return world;
}

// ---- characters: a capsule that is slid along what it meets, in moves too short to pass through anything

// Of the worlds in range, the nearest surface wins. The centre is measured in the source body's own axes.
function fieldAt(world, p) {
  let best = Infinity, found = null;
  for (const body of lookup(world).sources) {
    const { r, g, reach, c } = body.pull, delta = sub(sub(p, body.p), turn(body.R, c)), d = hypot(...delta);
    const gap = Math.abs(d - r);
    if (d < EPS || d > r + reach || gap >= best) continue;
    best = gap; found = { up: delta.map(x => x / d), g: g * (hypot(...world.gravity) || 9.81), id: body.id };
  }
  return found;
}
function gravityAt(world, p) {
  const f = fieldAt(world, p);
  return f ? f.up.map(x => -x * f.g) : [...world.gravity];
}
// Transport the previous heading by the shortest turn. At the antipode use the character's right axis.
function alignCharacter(world, b) {
  const f = fieldAt(world, b.p);
  if (!f) {
    if (b.radial) { delete b.radial; delete b.horizon; b.q = [0, 0, 0, 1]; b.R = matrixOf(b.q); }
    return null;
  }
  const before = axis(b.R, 1), k = 1 + dot(before, f.up);
  const arc = k < EPS ? [...axis(b.R, 0), 0] : quatNorm([...cross(before, f.up), k]);
  b.q = quatNorm(quatMul(arc, b.q)); b.R = matrixOf(b.q); b.radial = true;
  return f;
}
// The collision capsule follows gravity at once. The visible character and camera turn together on a transfer.
function horizon(b, dt) {
  if (!b.radial) return;
  const from = b.horizon || b.q, d = from.reduce((sum, x, i) => sum + x * b.q[i], 0);
  const angle = Math.acos(Math.min(1, Math.abs(d))), step = 2.4 * dt;
  if (angle <= step) { b.horizon = [...b.q]; return; }
  const a = Math.sin(angle - step), z = Math.sin(step) * (d < 0 ? -1 : 1);
  b.horizon = quatNorm(from.map((x, i) => x * a + b.q[i] * z));
}
function moveCharacter(world, b, dt) {
  const field = alignCharacter(world, b);
  const hoped = hypot(b.v[0], b.v[1], b.v[2]) + hypot(...b.character.move) + 20, area = boundsOfBody(b, hoped * dt + b.character.stepHeight + 0.1);
  const others = world.bodies.filter((o) => { if (o === b || o.trigger || !meets(world, o, b) || passes(world, o, b)) return false; const x = boundsOfBody(o); return x[0] <= area[3] && x[3] >= area[0] && x[1] <= area[4] && x[4] >= area[1] && x[2] <= area[5] && x[5] >= area[2]; });
  if (!field) return walkCapsule(world, b, dt, others, world.gravity[1]);
  // Work in metres relative to the capsule. Mesh triangles stay in their own space, even on very large planets.
  const R = b.R, origin = b.p, local = o => {
    const rows = [0, 1, 2].flatMap(i => unturn(o.R, axis(R, i)));
    return { ...o, R: rows, p: unturn(R, sub(o.p, origin)), v: unturn(R, o.v), w: unturn(R, o.w), source: o };
  };
  const walker = local(b), nearby = others.map(local);
  const touched = walkCapsule(world, walker, dt, nearby, -field.g, R);
  b.p = along(origin, turn(R, walker.p), 1); b.v = turn(R, walker.v);
  b.character.normal = turn(R, b.character.normal);
  alignCharacter(world, b); horizon(b, dt);
  return touched;
}
function walkCapsule(world, b, dt, others, gravity, frame = null) {
  const c = b.character, { r, h } = b.shape, steep = Math.cos(c.maxSlope / DEG), g = gravity * b.gravityScale, begin = [...b.p];
  const touches = (margin) => others.flatMap((o) => collide(b, o, margin).map((k) => ({ o, p: k.p, n: [-k.n[0], -k.n[1], -k.n[2]], s: k.s })));
  const foot = () => b.p[1] - h - r, met = new Set();
  /** The top of whatever is just beyond a contact, if it is low enough to step on and flat enough to stand on. */
  const topOf = (k) => {
    const l = hypot(k.n[0], k.n[2]);
    if (l < 1e-6) return null;
    const from = [k.p[0] - k.n[0] / l * 0.02, foot() + c.stepHeight + 0.02, k.p[2] - k.n[2] / l * 0.02], hit = rayBody(k.o, from, [0, -1, 0], c.stepHeight + 0.05);
    return hit && hit.n[1] >= steep ? from[1] - hit.t : null;
  };
  const standable = (k) => k.n[1] >= steep || (k.n[1] > 0.05 && topOf(k) !== null);

  const under = c.ground === null ? null : frame ? others.find(o => o.id === c.ground) : lookup(world).byId.get(c.ground), carry = [0, 0, 0];
  if (c.grounded && under?.kind === 'kinematic') {
    const e = [b.p[0] - under.p[0], b.p[1] - under.p[1], b.p[2] - under.p[2]], w = under.w;
    carry[0] = under.v[0] + w[1] * e[2] - w[2] * e[1]; carry[1] = under.v[1]; carry[2] = under.v[2] + w[0] * e[1] - w[1] * e[0];
  }
  const was = c.grounded, rate = (was ? 80 : 25) * dt, dx = c.move[0] - b.v[0], dz = c.move[2] - b.v[2], change = hypot(dx, dz), part = change > rate ? rate / change : 1;
  b.v[0] += dx * part; b.v[2] += dz * part;
  const jumping = c.wantsJump && was && g < 0;
  c.wantsJump = false;
  let walking = was && !jumping, rise = 0;
  if (jumping) b.v[1] = Math.sqrt(2 * (frame ? (hypot(...world.gravity) || 9.81) * b.gravityScale : -g) * c.jump) + Math.max(0, carry[1]);
  else if (walking) b.v[1] = 0;
  if (!walking) { rise = b.v[1] * dt + g * dt * dt / 2; b.v[1] += g * dt; }
  const go = [(b.v[0] + carry[0]) * dt, walking ? carry[1] * dt : rise, (b.v[2] + carry[2]) * dt];
  const pieces = Math.min(512, Math.max(1, Math.ceil(hypot(...go) / (r * 0.5))));
  let ground = null;
  const land = (k) => { ground = k; if (b.v[1] < 0) b.v[1] = 0; };
  for (let i = 0; i < pieces; i++) {
    for (let k = 0; k < 3; k++) b.p[k] += go[k] / pieces;
    for (let turnNo = 0; turnNo < 8; turnNo++) {
      let k = null;
      for (const x of touches(0)) if (x.s < -1e-5 && (!k || x.s < k.s)) k = x;
      if (!k) break;
      met.add(k.o.id);
      if (standable(k) && (walking || b.v[1] <= 0)) { b.p[1] -= k.s / k.n[1]; land(k); if (go[1] < 0) go[1] = 0; continue; }
      if (walking) {
        const top = topOf(k);
        if (top !== null && top - foot() <= c.stepHeight + 1e-3) {
          const y = b.p[1];
          b.p[1] += Math.max(top - foot(), 0) + 1e-3;
          if (!touches(0).some((x) => x.s < -0.01)) continue;
          b.p[1] = y;
        }
      }
      let n = k.n, push = -k.s;
      const flat = hypot(n[0], n[2]);
      if (walking && n[1] > 0 && flat > 0.05) { n = [n[0] / flat, 0, n[2] / flat]; push /= flat; } // a steep slope is a wall to someone on foot
      for (let a = 0; a < 3; a++) b.p[a] += n[a] * push;
      const into = b.v[0] * n[0] + b.v[1] * n[1] + b.v[2] * n[2];
      if (into < 0) {
        if (k.o.invMass) { // lean on it: heavy things move slowly
          const share = Math.min(1, b.mass / (b.mass + 1 / k.o.invMass)), have = -(k.o.v[0] * n[0] + k.o.v[2] * n[2]), more = -into * share - have;
          if (more > 0 && frame) {
            const real = k.o.source, shove = turn(frame, [n[0], 0, n[2]]);
            for (let a = 0; a < 3; a++) if (!real.lockMove[a]) real.v[a] -= shove[a] * more;
            k.o.v = unturn(frame, real.v); wake(real);
          } else if (more > 0) { for (const a of [0, 2]) if (!k.o.lockMove[a]) k.o.v[a] -= n[a] * more; wake(k.o); }
        }
        for (let a = 0; a < 3; a++) b.v[a] -= n[a] * into;
      }
      const left = go[0] * n[0] + go[1] * n[1] + go[2] * n[2];
      if (left < 0) for (let a = 0; a < 3; a++) go[a] -= n[a] * left;
    }
  }
  if (touches(0).some((k) => k.s < -r * 0.5)) { b.p = [...begin]; b.v = [0, 0, 0]; } // squeezed: better to stay put than to pop out
  // Walking down a slope or a step: follow the ground, but only as far as a step.
  if (walking && !ground) {
    const y = b.p[1], most = c.stepHeight + 0.02;
    let gone = 0;
    for (let i = 0; i < 16 && gone < most; i++) {
      let free = most - gone;
      const stops = [];
      for (const k of touches(free + 0.01)) if (k.n[1] > 0.02) { const s = Math.max(k.s, 0) / k.n[1]; free = Math.min(free, s); if (k.s < 2e-3) stops.push(k); }
      const on = stops.find(standable);
      if (on) { ground = on; break; }
      if (free < 1e-4) break;
      b.p[1] -= free; gone += free;
    }
    if (!ground) { b.p[1] = y; walking = false; }
  } else if (!ground && b.v[1] <= 0) ground = touches(2e-3).find(standable) || null;
  c.grounded = !!ground; c.ground = ground ? ground.o.id : null; c.normal = ground ? [...ground.n] : [0, 1, 0];
  if (ground) met.add(ground.o.id);
  return met;
}

// ---- solving. Numbers for each moving thing and each contact sit in flat arrays while a step runs.

const SLOTS = 21; // v3 w3 moved3 turned3 invMass3 invInertia6
const P = 57; // three directions of [u3 ra×u3 rb×u3 Ia3 Ib3 mass], then gap, three pushes, first speed, most push, friction, bounce, fixed
let bodyData = new Float64Array(SLOTS * 64), pointData = new Float64Array(P * 256), ends = new Int32Array(512);

function relative(p, v, o, a, b) {
  return p[o] * (v[b] - v[a]) + p[o + 1] * (v[b + 1] - v[a + 1]) + p[o + 2] * (v[b + 2] - v[a + 2])
    + p[o + 6] * v[b + 3] + p[o + 7] * v[b + 4] + p[o + 8] * v[b + 5] - p[o + 3] * v[a + 3] - p[o + 4] * v[a + 4] - p[o + 5] * v[a + 5];
}
function push(p, v, o, a, b, j) {
  v[a] -= p[o] * j * v[a + 12]; v[a + 1] -= p[o + 1] * j * v[a + 13]; v[a + 2] -= p[o + 2] * j * v[a + 14];
  v[a + 3] -= p[o + 9] * j; v[a + 4] -= p[o + 10] * j; v[a + 5] -= p[o + 11] * j;
  v[b] += p[o] * j * v[b + 12]; v[b + 1] += p[o + 1] * j * v[b + 13]; v[b + 2] += p[o + 2] * j * v[b + 14];
  v[b + 3] += p[o + 12] * j; v[b + 4] += p[o + 13] * j; v[b + 5] += p[o + 14] * j;
}
function direction(o, a, b, x, y, z, ra, rb) {
  const p = pointData, v = bodyData;
  p[o] = x; p[o + 1] = y; p[o + 2] = z;
  const A = p[o + 3] = ra[1] * z - ra[2] * y, B = p[o + 4] = ra[2] * x - ra[0] * z, C = p[o + 5] = ra[0] * y - ra[1] * x;
  const D = p[o + 6] = rb[1] * z - rb[2] * y, E = p[o + 7] = rb[2] * x - rb[0] * z, F = p[o + 8] = rb[0] * y - rb[1] * x;
  let i = a + 15;
  p[o + 9] = v[i] * A + v[i + 1] * B + v[i + 2] * C; p[o + 10] = v[i + 1] * A + v[i + 3] * B + v[i + 4] * C; p[o + 11] = v[i + 2] * A + v[i + 4] * B + v[i + 5] * C;
  i = b + 15;
  p[o + 12] = v[i] * D + v[i + 1] * E + v[i + 2] * F; p[o + 13] = v[i + 1] * D + v[i + 3] * E + v[i + 4] * F; p[o + 14] = v[i + 2] * D + v[i + 4] * E + v[i + 5] * F;
  const k = x * x * (v[a + 12] + v[b + 12]) + y * y * (v[a + 13] + v[b + 13]) + z * z * (v[a + 14] + v[b + 14])
    + A * p[o + 9] + B * p[o + 10] + C * p[o + 11] + D * p[o + 12] + E * p[o + 13] + F * p[o + 14];
  p[o + 15] = k > 1e-12 ? 1 / k : 0;
}

function softness(hertz, h) {
  const omega = 2 * Math.PI * hertz, a1 = 20 + h * omega, a2 = h * omega * a1, a3 = 1 / (1 + a2);
  return { rate: omega / a1, mass: a2 * a3, give: a3 };
}

function solveContacts(count, h, firm, soft, fixed) {
  const p = pointData, v = bodyData;
  for (let i = 0; i < count; i++) {
    const o = i * P, a = ends[i * 2], b = ends[i * 2 + 1], s = p[o + 56] ? fixed : soft;
    const n1 = o + 16, n2 = o + 32, mu = p[o + 54] * p[o + 49];
    // Friction first, held to what the contact was carrying.
    let j1 = p[o + 50] - p[n1 + 15] * relative(p, v, n1, a, b), j2 = p[o + 51] - p[n2 + 15] * relative(p, v, n2, a, b);
    const l = hypot(j1, j2);
    if (l > mu) { const k = l > 0 ? mu / l : 0; j1 *= k; j2 *= k; }
    push(p, v, n1, a, b, j1 - p[o + 50]); push(p, v, n2, a, b, j2 - p[o + 51]); p[o + 50] = j1; p[o + 51] = j2;
    // The gap now, from how far both ends have come this step.
    const gap = p[o + 48] + p[o] * (v[b + 6] - v[a + 6]) + p[o + 1] * (v[b + 7] - v[a + 7]) + p[o + 2] * (v[b + 8] - v[a + 8])
      + p[o + 6] * v[b + 9] + p[o + 7] * v[b + 10] + p[o + 8] * v[b + 11] - p[o + 3] * v[a + 9] - p[o + 4] * v[a + 10] - p[o + 5] * v[a + 11];
    let bias = 0, mass = 1, give = 0;
    if (gap > 0) bias = gap / h;
    else if (firm) { bias = Math.max(s.rate * gap, -3); mass = s.mass; give = s.give; }
    const old = p[o + 49], j = Math.max(0, old - p[o + 15] * mass * (relative(p, v, o, a, b) + bias) - give * old);
    push(p, v, o, a, b, j - old); p[o + 49] = j;
    if (j > p[o + 53]) p[o + 53] = j;
  }
}

function tick(world, dt) {
  const events = [], { fixed, sources } = lookup(world), g = world.gravity;
  // Kinematic bodies: the speed that brings them to where they were asked to be.
  for (const b of world.bodies) if (b.kind === 'kinematic') {
    if (b.target) {
      const { p, q } = b.target, d = quatMul(q, [-b.q[0], -b.q[1], -b.q[2], b.q[3]]), side = d[3] < 0 ? -1 : 1, l = hypot(d[0], d[1], d[2]), angle = 2 * Math.atan2(l, Math.abs(d[3]));
      b.v = p.map((x, k) => (x - b.p[k]) / dt); b.w = l > 1e-9 ? [0, 1, 2].map((k) => d[k] / l * side * angle / dt) : [0, 0, 0];
      b.driven = true;
    } else if (b.driven) { b.v = [0, 0, 0]; b.w = [0, 0, 0]; b.driven = false; }
  }
  const met = [], places = new Map();
  for (const b of world.bodies) if (b.kind === 'character') {
    const from = [...b.p];
    for (const id of moveCharacter(world, b, dt)) met.push([b, id]);
    places.set(b, b.p);
    b.shown = b.v; b.v = b.p.map((x, k) => (x - from[k]) / dt); b.p = from; // the solver sees it as something moving at the speed it really went
  }

  // Pairs that are close enough to matter this step.
  const movers = [];
  for (const b of world.bodies) {
    if (b.kind === 'static') continue;
    const s = b.shape, size = s.type === 'parts' ? s.reach : s.type === 'box' ? hypot(...s.h) : s.type === 'mesh' ? hypot(...s.data.hi) + hypot(...s.data.lo) : s.r + (s.h || 0);
    const speed = hypot(b.v[0], b.v[1], b.v[2]), spin = hypot(b.w[0], b.w[1], b.w[2]);
    const reach = b.near ?? (b.asleep ? 0.01 : 0.01 + (speed + (b.invMass ? (sources.length ? hypot(...gravityAt(world, b.p)) : hypot(...g)) * Math.abs(b.gravityScale) * dt + hypot(...b.force) * b.invMass * dt : 0) + spin * size) * dt);
    movers.push({ b, reach, box: boundsOfBody(b, reach), active: b.kind === 'dynamic' ? !b.asleep : speed + spin > 1e-9 });
  }
  movers.sort((x, y) => x.box[0] - y.box[0] || x.b.n - y.b.n);
  const old = new Map(world.contacts.map((c) => [c.a * 67108864 + c.b, c])), contacts = [], inside = [];
  const consider = (x, y) => {
    const p = x.box, q = y.box;
    if (p[1] > q[4] || p[4] < q[1] || p[2] > q[5] || p[5] < q[2]) return;
    let A = x.b, B = y.b;
    if (A.n > B.n) [A, B] = [B, A];
    if (!meets(world, A, B) || passes(world, A, B)) return;
    if (A.trigger || B.trigger) {
      if (A.trigger && B.trigger) return;
      const [t, o] = A.trigger ? [A, B] : [B, A];
      if (collide(A, B, 0).some((c) => c.s <= 0)) inside.push([t, o]);
      return;
    }
    if (A.kind !== 'dynamic' && B.kind !== 'dynamic') return;
    const before = old.get(A.n * 67108864 + B.n);
    if (!x.active && !y.active) { if (before) contacts.push({ ...before, A, B }); return; }
    const found = collide(A, B, x.reach + (y.reach || 0));
    if (!found.length) return;
    const points = found.map(({ p: at, n, s }) => {
      const ra = [at[0] - A.p[0], at[1] - A.p[1], at[2] - A.p[2]], rb = [at[0] - B.p[0], at[1] - B.p[1], at[2] - B.p[2]];
      let j = 0, j1 = 0, j2 = 0;
      if (before) { // the same contact as last step carries its load over
        let best = 0.0025, same = null;
        for (const o of before.points) {
          const d = Math.min((o.ra[0] - ra[0]) ** 2 + (o.ra[1] - ra[1]) ** 2 + (o.ra[2] - ra[2]) ** 2, (o.rb[0] - rb[0]) ** 2 + (o.rb[1] - rb[1]) ** 2 + (o.rb[2] - rb[2]) ** 2);
          if (d < best && o.n[0] * n[0] + o.n[1] * n[1] + o.n[2] * n[2] > 0.95) { best = d; same = o; }
        }
        if (same) ({ j, j1, j2 } = same);
      }
      return { ra, rb, n, s, j, j1, j2 };
    });
    contacts.push({ a: A.n, b: B.n, A, B, points });
  };
  for (let i = 0; i < movers.length; i++) {
    const x = movers[i];
    for (let k = i + 1; k < movers.length && movers[k].box[0] <= x.box[3]; k++) consider(x, movers[k]);
    for (const y of fixed) { if (y.box[0] > x.box[3]) break; if (y.box[3] >= x.box[0]) consider(x, y); }
  }

  // Groups that touch fall asleep and wake together.
  const parent = new Map(world.bodies.map((b) => [b, b]));
  const root = (b) => { while (parent.get(b) !== b) { parent.set(b, parent.get(parent.get(b))); b = parent.get(b); } return b; };
  for (const c of contacts) {
    if (!c.points.some((p) => p.s <= TOUCH)) continue;
    if (c.A.invMass && c.B.invMass) parent.set(root(c.A), root(c.B));
    else { const other = c.A.invMass ? c.B : c.A, mine = c.A.invMass ? c.A : c.B; if (other.kind !== 'static' && hypot(...other.v) + hypot(...other.w) > 0.01) wake(mine); }
  }
  const lively = new Set(world.bodies.filter((b) => b.invMass && !b.asleep).map(root));
  for (const b of world.bodies) if (b.asleep && lively.has(root(b))) b.asleep = false;

  // Load the arrays. Slot 0 is the world itself, which never moves.
  const h = dt / SUBSTEPS, awake = [], slot = new Map();
  for (const b of world.bodies) if (b.kind !== 'static' && !(b.kind === 'dynamic' && b.asleep)) { slot.set(b, SLOTS * (awake.length + 1)); awake.push(b); }
  if (bodyData.length < SLOTS * (awake.length + 1)) bodyData = new Float64Array(SLOTS * (awake.length + 1) * 2);
  const v = bodyData; v.fill(0, 0, SLOTS);
  for (const b of awake) {
    const o = slot.get(b);
    v.fill(0, o, o + SLOTS);
    for (let k = 0; k < 3; k++) { v[o + k] = b.v[k]; v[o + 3 + k] = b.w[k]; v[o + 12 + k] = b.lockMove[k] ? 0 : b.invMass; }
    if (!b.invMass) continue;
    const R = b.R, I = b.invInertia, at = (i, j) => (b.lockTurn[i] || b.lockTurn[j] ? 0 : R[i * 3] * R[j * 3] * I[0] + R[i * 3 + 1] * R[j * 3 + 1] * I[1] + R[i * 3 + 2] * R[j * 3 + 2] * I[2]);
    v[o + 15] = at(0, 0); v[o + 16] = at(0, 1); v[o + 17] = at(0, 2); v[o + 18] = at(1, 1); v[o + 19] = at(1, 2); v[o + 20] = at(2, 2);
  }
  let count = 0; const live = [];
  for (const c of contacts) if ((c.A.invMass && slot.has(c.A)) || (c.B.invMass && slot.has(c.B))) { live.push(c); count += c.points.length; }
  if (pointData.length < P * count) { pointData = new Float64Array(P * count * 2); ends = new Int32Array(count * 4); }
  const p = pointData; let i = 0;
  for (const c of live) {
    const a = slot.get(c.A) || 0, b = slot.get(c.B) || 0, mu = Math.sqrt(c.A.friction * c.B.friction), bounce = Math.max(c.A.bounce, c.B.bounce);
    for (const k of c.points) {
      const o = i * P, [x, y, z] = k.n, m = hypot(x, z), tx = m > 0.5 ? z / m : 0, tz = m > 0.5 ? -x / m : 0;
      // Two directions along the surface, chosen the same way every step.
      let u = [tx, 0, tz];
      if (m <= 0.5) { const q = hypot(y, z); u = [0, z / q, -y / q]; }
      ends[i * 2] = a; ends[i * 2 + 1] = b;
      direction(o, a, b, x, y, z, k.ra, k.rb); direction(o + 16, a, b, u[0], u[1], u[2], k.ra, k.rb);
      direction(o + 32, a, b, y * u[2] - z * u[1], z * u[0] - x * u[2], x * u[1] - y * u[0], k.ra, k.rb);
      p[o + 48] = k.s; p[o + 49] = k.j; p[o + 50] = k.j1; p[o + 51] = k.j2; p[o + 52] = relative(p, v, o, a, b); p[o + 53] = 0; p[o + 54] = mu; p[o + 55] = bounce;
      p[o + 56] = c.A.invMass && c.B.invMass ? 0 : 1;
      i++;
    }
  }

  const hertz = Math.min(30, 0.25 / h), soft = softness(hertz, h), hard = softness(hertz * 2, h);
  for (let sub = 0; sub < SUBSTEPS; sub++) {
    for (let n = 0; n < awake.length; n++) {
      const b = awake[n], o = SLOTS * (n + 1);
      if (!b.invMass) continue;
      const gravity = sources.length ? gravityAt(world, b.p) : g;
      const slow = 1 / (1 + (b.damping ? b.damping[0] : 0.01) * h), slower = 1 / (1 + (b.damping ? b.damping[1] : 0.3) * h);
      for (let k = 0; k < 3; k++) { if (!b.lockMove[k]) v[o + k] = (v[o + k] + (gravity[k] * b.gravityScale + b.force[k] * b.invMass) * h) * slow; else v[o + k] = 0; v[o + 3 + k] *= b.lockTurn[k] ? 0 : slower; }
    }
    for (let n = 0; n < count; n++) { const o = n * P, a = ends[n * 2], b = ends[n * 2 + 1]; push(p, v, o, a, b, p[o + 49]); push(p, v, o + 16, a, b, p[o + 50]); push(p, v, o + 32, a, b, p[o + 51]); }
    solveContacts(count, h, true, soft, hard);
    for (let n = 0; n < awake.length; n++) {
      const b = awake[n], o = SLOTS * (n + 1);
      if (b.invMass) { const spin = hypot(v[o + 3], v[o + 4], v[o + 5]), most = MOST_TURN / dt; if (spin > most) for (let k = 3; k < 6; k++) v[o + k] *= most / spin; }
      for (let k = 0; k < 6; k++) v[o + 6 + k] += v[o + k] * h;
    }
    solveContacts(count, h, false, soft, hard);
  }
  for (let n = 0; n < count; n++) {
    const o = n * P, a = ends[n * 2], b = ends[n * 2 + 1];
    if (!p[o + 55] || p[o + 52] > -0.5 || !p[o + 53]) continue;
    const was = p[o + 49], j = Math.max(0, was - p[o + 15] * (relative(p, v, o, a, b) + p[o + 55] * p[o + 52]));
    push(p, v, o, a, b, j - was); p[o + 49] = j;
  }

  // Back to the bodies.
  for (const b of awake) {
    const o = slot.get(b);
    if (b.kind === 'character') { b.p = places.get(b); b.v = b.shown; delete b.shown; continue; }
    if (b.target) { b.p = b.target.p; b.q = b.target.q; b.R = matrixOf(b.q); b.target = null; continue; }
    const w = [v[o + 9], v[o + 10], v[o + 11]], angle = hypot(...w);
    const by = [v[o + 6], v[o + 7], v[o + 8]], far = hypot(...by), core = b.shape.type === 'parts' ? b.shape.core : b.shape.type === 'box' ? Math.min(...b.shape.h) : b.shape.r || 0;
    if (b.invMass && far > core * 0.5) { // a last guard for fast tumbling things: the middle may not cross a still surface
      const d = by.map((x) => x / far); let stop = far;
      for (const y of fixed) { if (y.b.trigger || !meets(world, y.b, b) || passes(world, y.b, b)) continue; const hit = rayBody(y.b, b.p, d, far); if (hit) stop = Math.min(stop, Math.max(0, hit.t - core * 0.5)); }
      for (let k = 0; k < 3; k++) by[k] = d[k] * stop;
    }
    b.p = [b.p[0] + by[0], b.p[1] + by[1], b.p[2] + by[2]];
    if (angle > 1e-12) { const s = Math.sin(angle / 2) / angle; b.q = quatNorm(quatMul([w[0] * s, w[1] * s, w[2] * s, Math.cos(angle / 2)], b.q)); b.R = matrixOf(b.q); }
    b.force = [0, 0, 0];
    if (b.kind !== 'dynamic') continue;
    b.v = [v[o], v[o + 1], v[o + 2]]; b.w = [v[o + 3], v[o + 4], v[o + 5]];
    b.still = hypot(...b.v) < SLEEP_SPEED && hypot(...b.w) < SLEEP_SPEED * 2 ? b.still + dt : 0;
  }
  const knocks = new Map(); i = 0;
  for (const c of live) {
    let speed = 0, hit = false, best = null;
    for (const k of c.points) {
      const o = i++ * P;
      k.j = p[o + 49]; k.j1 = p[o + 50]; k.j2 = p[o + 51];
      if (p[o + 53] > 0) hit = true;
      if (!best || k.s < best.s) best = k;
      speed = Math.max(speed, -p[o + 52]);
    }
    knocks.set(c, { speed, hit, best });
  }
  const rest = new Map();
  for (const b of world.bodies) if (b.invMass && !b.asleep) { const r = root(b); rest.set(r, Math.min(rest.get(r) ?? Infinity, b.still)); }
  for (const b of world.bodies) if (b.invMass && !b.asleep && rest.get(root(b)) >= SLEEP_AFTER) { b.asleep = true; b.v = [0, 0, 0]; b.w = [0, 0, 0]; }

  // Who started and stopped touching.
  const now = [], names = new Set(), before = new Set(world.touching.map((t) => `${t.kind}|${t.a}|${t.b}`));
  const note = (kind, a, b, more) => {
    const key = `${kind}|${a}|${b}`;
    if (names.has(key)) return;
    names.add(key); now.push({ kind, a, b });
    if (before.has(key)) { if (world.stay) events.push({ type: kind === 'trigger' ? 'trigger-stay' : 'collision-stay', a, b }); } else events.push({ type: kind === 'trigger' ? 'trigger-enter' : 'collision', a, b, ...more() });
  };
  for (const [t, o] of inside) note('trigger', t.id, o.id, () => ({}));
  for (const c of contacts) {
    const k = knocks.get(c), key = `solid|${c.A.id}|${c.B.id}`, near = Math.min(...c.points.map((x) => x.s));
    if (!(k?.hit || near <= (before.has(key) ? 2 * TOUCH : 0.001))) continue;
    if (c.A.kind === 'character' || c.B.kind === 'character') continue; // told below, by the character itself
    note('solid', c.A.id, c.B.id, () => { const at = k?.best || c.points[0]; return { point: at.ra.map((x, n) => x + c.A.p[n]), normal: [...at.n], speed: k?.speed || 0 }; });
  }
  for (const [b, id] of met) if (!names.has(`solid|${id}|${b.id}`)) note('solid', b.id, id, () => ({ point: [...b.p], normal: [0, -1, 0], speed: 0 }));
  for (const t of world.touching) if (!names.has(`${t.kind}|${t.a}|${t.b}`)) events.push({ type: t.kind === 'trigger' ? 'trigger-exit' : 'collision-end', a: t.a, b: t.b });
  world.touching = now;
  world.contacts = contacts.map(({ a, b, points }) => ({ a, b, points }));
  world.time += dt;
  return events;
}

/**
 * Moves the world on and returns what happened, in order. Steps longer than a sixtieth are split, so a long wait cannot upset it.
 * In a trigger event `a` is the trigger. In a collision, `normal` points from a to b and `speed` is how hard they met.
 */
function step(world, dt = STEP) {
  if (!(dt > 0)) return [];
  const parts = Math.max(1, Math.ceil(dt / STEP - 1e-6)), events = [];
  for (let i = 0; i < parts; i++) events.push(...tick(world, dt / parts));
  return events;
}
/**
 * For a game loop: moves the world on by the real time gone by, in steps of exactly a sixtieth, and keeps what is over in
 * world.left. each(dt) is called before every step, which is where a character is told what to do. After a long wait at
 * most `most` steps are taken and the rest is dropped.
 */
function advance(world, seconds, { each = null, most = 5 } = {}) {
  const events = [];
  world.left += Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  let n = 0;
  for (; world.left >= STEP - 1e-9 && n < most; n++) { if (each) each(STEP); events.push(...step(world, STEP)); world.left = Math.max(0, world.left - STEP); }
  if (world.left >= STEP) world.left = 0;
  return events;
}

// ---- shapes, and fitting one round a model

const shapes = {
  box: (x, y = x, z = x) => ({ type: 'box', h: [x / 2, y / 2, z / 2] }),
  sphere: (r) => ({ type: 'sphere', r }),
  /** height is the whole of it, round ends and all. */
  capsule: (r, height) => ({ type: 'capsule', r, h: Math.max(height / 2 - r, 0) }),
  /** positions: three numbers a corner. indices: three a triangle, or left out when the corners are already in threes. */
  mesh(positions, indices = null, scale = [1, 1, 1], { precise = false } = {}) {
    const points = [], tris = [], flip = scale[0] * scale[1] * scale[2] < 0, n = indices ? indices.length : positions.length / 3;
    for (let i = 0; i < positions.length; i += 3) points.push([positions[i] * scale[0], positions[i + 1] * scale[1], positions[i + 2] * scale[2]]);
    for (let i = 0; i + 2 < n; i += 3) { const [a, b, c] = indices ? [indices[i], indices[i + 1], indices[i + 2]] : [i, i + 1, i + 2]; tris.push(flip ? [a, c, b] : [a, b, c]); }
    return { type: 'mesh', data: buildMesh(points, tris, precise) };
  },
  /** One body of several boxes, balls and capsules, for things that fall: a car, a table. list: { shape, p }, p from the thing's own middle.
   *  Give the shape's `middle` to addBody as its offset: it is where the weight is. */
  parts(list) {
    if (!list.length || list.some((x) => !(RANK[x.shape?.type] < 2))) throw unsure('Parts are boxes, spheres and capsules.');
    const size = list.map(({ shape: s }) => s.type === 'box' ? 8 * s.h[0] * s.h[1] * s.h[2] : Math.PI * s.r * s.r * (2 * (s.h || 0) + 4 / 3 * s.r)), all = size.reduce((a, b) => a + b, 0), middle = [0, 1, 2].map((k) => list.reduce((a, x, i) => a + x.p[k] * size[i], 0) / all), spread = [0, 0, 0]; let reach = 0;
    const own = list.map(({ shape, p }, i) => { const q = sub(p, middle), I = massOf(shape, 1).invInertia, d = dot(q, q); for (let k = 0; k < 3; k++) spread[k] += (1 / I[k] + d - q[k] * q[k]) * size[i] / all; reach = Math.max(reach, hypot(...q) + (shape.type === 'box' ? hypot(...shape.h) : shape.r + (shape.h || 0))); return { shape, p: q }; });
    return { type: 'parts', list: own, middle, spread, reach, core: Math.max(...list.map(({ shape: s }) => s.type === 'box' ? Math.min(...s.h) : s.r)) };
  }
};
/** A shape round some geometry: { shape, offset } for addBody. type: box | sphere | capsule | mesh. */
function fit({ positions, indices = null }, type = 'box', scale = [1, 1, 1]) {
  if (type === 'mesh') return { shape: shapes.mesh(positions, indices, scale), offset: [0, 0, 0] };
  if (!(RANK[type] < 2)) throw unsure(`There is no shape called ${type}. Use box, sphere, capsule or mesh.`);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) { const k = i % 3; if (positions[i] < lo[k]) lo[k] = positions[i]; if (positions[i] > hi[k]) hi[k] = positions[i]; }
  if (!positions.length) { lo.fill(0); hi.fill(0); }
  const S = scale.map((x) => Math.max(Math.abs(x), 1e-6)), size = hi.map((x, k) => Math.max(x - lo[k], 0.001)), offset = hi.map((x, k) => (x + lo[k]) / 2 * scale[k]);
  if (type === 'sphere') return { shape: shapes.sphere(Math.max(...size) / 2 * Math.max(...S)), offset };
  if (type === 'capsule') { const tall = size[1] * S[1]; return { shape: shapes.capsule(Math.min(Math.max(size[0], size[2]) / 2 * Math.max(S[0], S[2]), tall / 2), tall), offset }; }
  return { shape: { type: 'box', h: size.map((x, k) => Math.max(x * S[k] / 2, 0.0005)) }, offset };
}

/** A matrix as a place, a turn and a size. A lean, from uneven sizes above a turned node, is left out. */
function partsOfMatrix(m) {
  const s = [0, 4, 8].map((c) => hypot(m[c], m[c + 1], m[c + 2]) || 1e-9); if (M.det3(m) < 0) s[0] = -s[0];
  const a = (r, c) => m[c * 4 + r] / s[c], k = a(0, 0) + a(1, 1) + a(2, 2); let q;
  if (k > 0) { const w = Math.sqrt(k + 1) * 2; q = [(a(2, 1) - a(1, 2)) / w, (a(0, 2) - a(2, 0)) / w, (a(1, 0) - a(0, 1)) / w, w / 4]; }
  else { const i = a(0, 0) > a(1, 1) ? (a(0, 0) > a(2, 2) ? 0 : 2) : a(1, 1) > a(2, 2) ? 1 : 2, j = (i + 1) % 3, l = (i + 2) % 3, w = Math.sqrt(Math.max(1e-12, 1 + a(i, i) - a(j, j) - a(l, l))) * 2; q = [0, 0, 0, (a(l, j) - a(j, l)) / w]; q[i] = w / 4; q[j] = (a(j, i) + a(i, j)) / w; q[l] = (a(l, i) + a(i, l)) / w; }
  return { t: [m[12], m[13], m[14]], r: quatNorm(q), s };
}
/** Nodes added or taken away a moment ago may still be waiting to be put in their places. */
const settled = (engine) => { if (engine.arrange && !engine.busy) engine.arrange(); };
/**
 * Gives a node of the model open in an engine a body, where it stands now. The shape is fitted to its mesh unless
 * `shape` is one already made. Its name in the world is `id`, or else what it was asked for by.
 */
function addNode(world, engine, target, { id = target, shape, kind = 'static', offset, ...rest } = {}) {
  settled(engine); const { model, world: places } = engine.flat, node = findIn(model.nodes, target, 'node'), { t, r, s } = partsOfMatrix(places[node]), type = shape || (kind === 'character' ? 'capsule' : 'box');
  let made = typeof type === 'object' ? { shape: type, offset: [0, 0, 0] } : null;
  if (!made) {
    const positions = [], indices = [], prims = model.meshes[model.nodes[node].mesh]?.prims;
    if (!prims) throw unsure(`${target} has no mesh to fit a shape to. Send a shape of its own.`);
    for (const p of prims) { const at = positions.length / 3; for (const x of p.pos) positions.push(x); for (const i of p.idx) indices.push(i + at); }
    made = fit({ positions, indices }, type, s);
  }
  return addBody(world, { ...rest, id, kind, node, ...made, ...(offset ? { offset } : {}), p: t, q: r, scale: s });
}
const drawn = new WeakMap();
/** Puts the nodes that have bodies where the bodies are now. Only what has moved since the last time is sent. Still ones are left alone. */
function show(world, engine) {
  const had = drawn.get(engine) || new Map(); drawn.set(engine, had); let n = 0;
  settled(engine); const { model } = engine.flat; if (had.model !== model) { had.clear(); had.model = model; }
  for (const b of world.bodies) {
    if (b.node === null || b.kind === 'static' || !model.nodes[b.node] || model.nodes[b.node].gone) continue;
    const { t, r, s } = placeOfBody(b), up = model.nodes[b.node].parent, above = up >= 0 ? engine.flat.world[up] : null, at = M.trs(t, r, s), sign = [...at, ...(above || [])].join();
    if (had.get(b.node) === sign) continue;
    engine.setTransform(b.node, above ? M.mul(M.inv(above), at) : at); had.set(b.node, sign); n++;
  }
  return n;
}
/** Lines round a body, six numbers each in the world, for engine.overlay. most: how many edges of a mesh to give. */
function outline(b, most = 6000) {
  if (b.shape.type === 'parts') return piecesOf(b).flatMap((x) => outline(x, most));
  const out = [], s = b.shape, at = (p) => V.add(turn(b.R, p), b.p), line = (p, q) => out.push(...at(p), ...at(q));
  const arc = (f, from = 0, to = 1) => { for (let i = 0; i < 32; i++) { const [x, y] = [i, i + 1].map((k) => (from + (to - from) * k / 32) * Math.PI * 2); line(f(Math.cos(x), Math.sin(x)), f(Math.cos(y), Math.sin(y))); } };
  if (s.type === 'box') { const [x, y, z] = s.h; for (const i of [-1, 1]) for (const j of [-1, 1]) { line([-x, y * i, z * j], [x, y * i, z * j]); line([x * i, -y, z * j], [x * i, y, z * j]); line([x * i, y * j, -z], [x * i, y * j, z]); } }
  else if (s.type === 'mesh') { const { v, tri } = s.data, seen = new Set(), p = (i) => v.slice(i * 3, i * 3 + 3); for (let t = 0; t < tri.length && seen.size < most; t++) { const i = tri[t], j = tri[t % 3 === 2 ? t - 2 : t + 1], key = i < j ? `${i}_${j}` : `${j}_${i}`; if (!seen.has(key)) { seen.add(key); line(p(i), p(j)); } } }
  else {
    const { r, h = 0 } = s;
    for (const y of h ? [h, -h] : [0]) arc((c, d) => [c * r, y, d * r]);
    for (const f of [(x, y) => [x, y, 0], (x, y) => [0, y, x]]) { arc((c, d) => f(c * r, d * r + h), 0, 0.5); arc((c, d) => f(c * r, d * r - h), 0.5, 1); if (h) for (const x of [r, -r]) line(f(x, h), f(x, -h)); }
  }
  return out;
}

// ---- somebody to steer: walking, turning to face, and where the camera stands for each of the three ways of seeing them

const FULL = Math.PI * 2, around = (a) => { const x = (a + Math.PI) % FULL; return (x < 0 ? x + FULL : x) - Math.PI; };
/**
 * One step of steering. x is right and y is forwards, -1 to 1, as the camera sees it. heading: the camera's turn. facing:
 * which way the character looks now. walk: a speed to add, in the world. Angles are radians. Returns { move, facing }.
 */
function steer({ x = 0, y = 0, sprint = false, heading = 0, facing = 0, speed = 5, sprintSpeed = 8, view = 'third', turnToFace = true, turnSpeed = 4 * Math.PI, walk = null, dt = STEP }) {
  const c = Math.cos(heading), s = Math.sin(heading), pace = (sprint ? Math.max(speed, sprintSpeed) : speed) / Math.max(1, hypot(x, y)), [wx, , wz] = walk || [0, 0, 0];
  const move = [(x * c - y * s) * pace + wx, 0, (-y * c - x * s) * pace + wz], first = view === 'first';
  const wanted = first ? heading + Math.PI : turnToFace && hypot(move[0], move[2]) > 0.05 ? Math.atan2(move[0], move[2]) : null; // the front of a model is +Z
  if (wanted !== null) { const off = around(wanted - facing), most = turnSpeed * dt; facing = around(facing + (first ? off : clamp(off, -most, most))); }
  return { move, facing };
}
/** How far behind `at` a camera may stand before something solid is in the way. Things that move about are not in the way, or a ball rolling past would jolt the picture. */
function roomBehind(world, id, at, back, far) {
  const hit = raycast(world, at, back, far + 0.3, { ignore: [id, ...world.bodies.filter((b) => b.kind === 'dynamic' || b.kind === 'character').map((b) => b.id)] });
  return hit ? Math.max(0.3, Math.min(far, hit.distance - 0.3)) : far;
}
const VIEWS = { third: { pitch: 0.35, distance: 6 }, first: { pitch: 0, distance: 1 }, top: { pitch: Math.PI / 3, distance: 12 } };
/**
 * Steers a character body and says where its camera stands. view: third | first | top. Call step(input) before each
 * physics step, and camera(seconds) once a frame. input: { x, y, sprint, jump, walk }.
 */
function controller(world, id, { view = 'third', yaw, pitch, distance, speed, sprintSpeed = 8, turnToFace = true, turnSpeed, aim = 0.7, eyes = 0.9, nearest = 1.5, furthest } = {}) {
  if (!VIEWS[view]) throw unsure(`There is no view called ${view}. Use third, first or top.`);
  const first = bodyOf(world, id); if (!first?.character) throw unsure(`There is no character called ${id}.`);
  alignCharacter(world, first);
  const f = turn(matrixOf(localTurn(first)), [0, 0, 1]);
  const me = {
    id, view: null, yaw: 0, pitch: 0, distance: 0, facing: Math.atan2(f[0], f[2]),
    setView(name, how = {}) {
      if (!VIEWS[name]) throw unsure(`There is no view called ${name}. Use third, first or top.`);
      me.view = name; me.yaw = how.yaw ?? (name === 'top' ? 0 : around(me.facing + Math.PI)); me.pitch = how.pitch ?? VIEWS[name].pitch; me.distance = how.distance ?? VIEWS[name].distance; at = room = null;
    },
    /** Turns the view, in radians. From above it only turns round. */
    look(across, up = 0) { me.yaw = around(me.yaw + across); if (me.view !== 'top') me.pitch = clamp(me.pitch + up, -1.55, 1.55); },
    zoom(by) { if (me.view !== 'first') me.distance = clamp(me.distance * by, nearest, furthest ?? (me.view === 'top' ? 200 : 40)); },
    step({ x = 0, y = 0, sprint = false, jump = false, walk = null } = {}) {
      const b = bodyOf(world, id); if (!b) return false;
      const to = steer({ x, y, sprint, walk, heading: me.yaw, facing: me.facing, speed: speed ?? b.character.speed, sprintSpeed, view: me.view, turnToFace, ...(turnSpeed ? { turnSpeed } : {}) });
      me.facing = to.facing; face(world, id, to.facing); return setCharacterInput(world, id, { move: to.move, ...(jump ? { jump } : {}) });
    },
    /** { position, target } for engine.setCamera(), or null when the character has gone. */
    camera(seconds = 0) {
      const b = bodyOf(world, id); if (!b) return null;
      const basis = b.horizon ? matrixOf(b.horizon) : b.R, vertical = axis(basis, 1), { r, h } = b.shape, up = k => along(b.p, vertical, (h + r) * (2 * k - 1)), c = Math.cos(me.pitch);
      const back = turn(basis, [c * Math.sin(me.yaw), Math.sin(me.pitch), c * Math.cos(me.yaw)]), roll = b.radial ? { up: vertical } : {};
      if (me.view === 'first') { const eye = up(eyes); return { position: eye, target: sub(eye, back), ...roll }; }
      const to = up(aim), k = seconds ? 1 - Math.exp(-seconds / 0.08) : 1; at = at ? at.map((x, i) => x + (to[i] - x) * k) : to;
      // In at once, so nothing is ever seen from inside a wall, and out again gently.
      const free = me.view === 'top' ? me.distance : roomBehind(world, id, at, back, me.distance); room = room === null || free <= room || me.view === 'top' ? free : room + (free - room) * (1 - Math.exp(-seconds / 0.25));
      return { position: along(at, back, room), target: [...at], ...roll };
    }
  };
  let at = null, room = null;
  me.setView(view, { yaw, pitch, distance });
  return me;
}

return { STEP, createWorld, gravityAt, addBody, setKind, addNode, removeBody, bodyOf, step, advance, show, setTransform, moveTo, placeOf, transformOf, face, setVelocity, applyForce, applyImpulse, setCharacterInput, wake, raycast, sweep, overlaps, snapshot, restore, shapes, fit, outline, steer, roomBehind, controller, collide, rayBody, buildMesh, boundsOfBody, eulerOf };
})();

// ---- many copies of a mesh in one draw. The mesh is on the card once, in its own space, with a list of places beside it: twelve numbers of a matrix, a tint, and whose copy it is.
// A batch is one part of a mesh and all its copies: the ones a node was given with setCopies(), and with setBatching(true) also separate nodes that show the same mesh.
// Things in a batch have no corners in the big list (n and count are 0), so all that is drawn from there goes on as before. Only Rendered needs every copy laid out: see laid().
const CELL = 64, EACH_COPY = 14, MOST_BATCHES = 200, WORTH = 1200; // copies in one cell, words for one copy, and when separate nodes are worth a draw of their own: corners saved
const COPY_VS = put1(put1(DRAW_VS, 'uniform mat4 uVP;', 'layout(location=8) in vec4 aX; layout(location=9) in vec4 aY; layout(location=10) in vec4 aZ; layout(location=11) in vec4 aTint; layout(location=12) in uint aWho;\nuniform mat4 uVP;'), DRAW_VS.slice(DRAW_VS.indexOf('void main(){')),
  `void main(){ vec4 p=vec4(aPos,1.); vP=vec3(dot(aX,p),dot(aY,p),dot(aZ,p)); vec3 a=vec3(aX.x,aY.x,aZ.x),b=vec3(aX.y,aY.y,aZ.y),c=vec3(aX.z,aY.z,aZ.z),q=cross(b,c),n=unDir(aNrm); float s=dot(a,q)<0.?-1.:1.; n=(q*n.x+cross(c,a)*n.y+cross(a,b)*n.z)*s; float l=length(n); vN=l>0.?n/l:vec3(0.,0.,1.);
 vT=vec3(0.); if(aTan!=0u){ vec3 t=unDir(aTan); t=a*t.x+b*t.y+c*t.z; l=length(t); vT=l>0.?t/l:t; } vS=unSign(aTan)*s; vUv=vec4(aUv,aUv1); vCol=aCol*aTint; vM=int(aMat); vO=int(aWho); gl_Position=uVP*vec4(vP,1.); }`);
const COPIED = ['shade', 'geo', 'shadow', 'line', 'mask']; for (const k of COPIED) PROGRAMS[k + 'I'] = [COPY_VS, PROGRAMS[k][1]];
// the stylised looks that draw with programs of their own (71)
const COPY_CON = change(COPY_VS, [['out vec4 vUv,vCol;', CON_VS.match(/uniform vec4 uSnap;[^\n]*?float vW;/)[0]], ['gl_Position=uVP*vec4(vP,1.); }', CON_VS.slice(CON_VS.indexOf('vec4 p=uVP*vec4(aPos,1.);')).replace('vec4 p=uVP*vec4(aPos,1.);', 'p=uVP*vec4(vP,1.);')]]);
Object.assign(PROGRAMS, { celGeoI: [COPY_VS, CEL_GEO], celShadeI: [COPY_VS, CEL_FS], conShadeI: [COPY_CON, CON_FS], conGeoI: [COPY_CON, CON_GEO] });

// Keep the boxes in mesh space. The camera and each shadow map have different
// clip planes, but turning the scenery never changes which corners share a box.
const rigidBoxes = new WeakMap(), rigidBlock = 128 * 3;
function rigidRanges(p, matrix) {
  const { pos, idx, rev } = p;
  let cached = rigidBoxes.get(p);
  if (!cached || cached.pos !== pos || cached.idx !== idx || cached.rev !== rev) {
    const boxes = [];
    for (let start = 0; start < idx.length; start += rigidBlock) {
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let i = start, end = Math.min(start + rigidBlock, idx.length); i < end; i++) {
        const j = 3 * idx[i];
        for (let axis = 0; axis < 3; axis++) {
          const value = pos[j + axis];
          if (value < lo[axis]) lo[axis] = value;
          if (value > hi[axis]) hi[axis] = value;
        }
      }
      boxes.push({ lo, hi });
    }
    cached = { pos, idx, rev, boxes };
    rigidBoxes.set(p, cached);
  }
  const visible = edgesOf(matrix, .002), ranges = [];
  for (let i = 0; i < cached.boxes.length; i++) {
    const { lo, hi } = cached.boxes[i];
    if (!visible(lo, hi)) continue;
    const at = i * rigidBlock, n = Math.min(rigidBlock, idx.length - at), end = ranges.length;
    if (end && ranges[end - 2] + ranges[end - 1] === at) ranges[end - 1] += n;
    else ranges.push(at, n);
  }
  return ranges;
}

// the box round a part of a mesh in its own space
function boxOf(p) { if (p.box && p.box.rev === p.rev && p.box.of === p.pos) return p.box; const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; for (let i = 0; i < p.pos.length; i++) { const v = p.pos[i], k = i % 3; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } return p.box = { lo, hi, rev: p.rev, of: p.pos }; }
// Fine order of places near each other, so that a run of the list is one patch of ground: ten bits each way, woven together
const spread3 = v => { v = (v | v << 16) & 0x030000ff; v = (v | v << 8) & 0x0300f00f; v = (v | v << 4) & 0x030c30c3; return (v | v << 2) & 0x09249249; };
class Batch {
  constructor(prim, items) {
    Object.assign(this, { prim, items, material: items[0].material, clear: items[0].clear, slot: null }); let n = 0; for (const it of items) { it.batch = this; it.at = n; n += it.times; } this.n = n;
    this.W = new Float64Array(n * 12); this.box = new Float32Array(n * 6); this.exact = new Uint8Array(n); this.off = new Uint8Array(n);
  }
  // one copy, where it is now. m: 16 numbers
  put(i, m, box) {
    const { W, box: B } = this, o = i * 12, b = i * 6; let straight = 1; for (let r = 0; r < 3; r++) { let lo = m[12 + r], hi = lo, some = 0; for (let c = 0; c < 4; c++) { const v = W[o + r * 4 + c] = m[c * 4 + r]; if (c > 2 || !v) continue; some++; const p = v * box.lo[c], q = v * box.hi[c]; if (p < q) { lo += p; hi += q; } else { lo += q; hi += p; } } if (some > 1) straight = 0; B[b + r] = lo; B[b + 3 + r] = hi; }
    this.exact[i] = straight; if (this.slot) this.write(i);
  }
  // A turned box is bigger than what is in it. Where that could show, in the size of the whole scene, the corners themselves are asked
  tight(i) { if (this.rigid || this.exact[i]) return; this.exact[i] = 1; const { W, box: B, prim: { pos } } = this, o = i * 12; for (let r = 0; r < 3; r++) { const a = W[o + r * 4], b = W[o + r * 4 + 1], c = W[o + r * 4 + 2], d = W[o + r * 4 + 3]; let lo = Infinity, hi = -Infinity; for (let k = 0; k < pos.length; k += 3) { const v = a * pos[k] + b * pos[k + 1] + c * pos[k + 2] + d; if (v < lo) lo = v; if (v > hi) hi = v; } B[i * 6 + r] = lo; B[i * 6 + 3 + r] = hi; } }
  // stretch a box round all the copies. Only those that could reach further than what is known are looked at closely
  reach(lo, hi) {
    const { box: B, n } = this; for (let k = 0; k < 6; k++) { const s = k < 3 ? -1 : 1, E = k < 3 ? lo : hi, r = k % 3; let far = 0; for (let i = 1; i < n; i++) if (s * B[i * 6 + k] > s * B[far * 6 + k]) far = i; if (!n) continue; this.tight(far); let best = s * E[r]; if (!(s * B[far * 6 + k] <= best)) best = s * B[far * 6 + k]; for (let i = 0; i < n; i++) if (s * B[i * 6 + k] > best) { this.tight(i); best = Math.max(best, s * B[i * 6 + k]); } E[r] = s * best; }
  }
  // put the copies in the order they are drawn in, so that each cell of the list is one patch and can be left out when it is out of sight
  order() {
    const { n, box: B } = this, slot = this.slot = new Uint32Array(n); for (let i = 0; i < n; i++) slot[i] = i; if (n > CELL * 2) { const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const v = B[i * 6 + k] + B[i * 6 + 3 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } const wide = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1, key = new Uint32Array(n); for (let i = 0; i < n; i++) key[i] = [0, 1, 2].reduce((s, k) => s | spread3(Math.min(1023, (B[i * 6 + k] + B[i * 6 + 3 + k] - lo[k]) / wide * 1023 | 0)) << k, 0) >>> 0; const by = Uint32Array.from(slot).sort((a, b) => key[a] - key[b] || a - b); by.forEach((i, s) => { slot[i] = s; }); }
    this.at = new Uint32Array(n); for (let i = 0; i < n; i++) this.at[slot[i]] = i; this.data = new ArrayBuffer(n * EACH_COPY * 4); this.f = new Float32Array(this.data); this.u = new Uint32Array(this.data); this.cells = Math.ceil(n / CELL); this.cellBox = new Float32Array(this.cells * 6); this.stale = new Uint8Array(this.cells); for (const it of this.items) for (let j = 0; j < it.times; j++) this.write(it.at + j, it);
  }
  who(i) { const L = this.items; let a = 0, b = L.length - 1; while (a < b) { const m = a + b + 1 >> 1; if (L[m].at <= i) a = m; else b = m - 1; } return L[a]; }
  write(i, it = this.who(i)) { const s = this.slot[i], o = s * EACH_COPY, W = this.W; for (let k = 0; k < 12; k++) this.f[o + k] = this.off[i] ? 0 : W[i * 12 + k]; const t = it.tints, j = (i - it.at) * 4; this.u[o + 12] = t ? (t[j] | t[j + 1] << 8 | t[j + 2] << 16 | t[j + 3] << 24) >>> 0 : 0xffffffff; this.u[o + 13] = it.object; this.stale[s / CELL | 0] = 1; }
  // the boxes of the cells that have changed; returns the stretches of the list to send, in copies: [from, to, from, to ...]
  settle() {
    if (!this.slot) this.order(); const out = [], { box: B, cellBox: C, n } = this; for (let c = 0; c < this.cells; c++) if (this.stale[c]) { this.stale[c] = 0; if (this.lv) this.unread[c] = this.news = 1; const o = c * 6, from = c * CELL, to = Math.min(n, from + CELL); C[o] = C[o + 1] = C[o + 2] = Infinity; C[o + 3] = C[o + 4] = C[o + 5] = -Infinity; for (let s = from; s < to; s++) { const b = this.at[s] * 6; if (this.off[this.at[s]]) continue; for (let k = 0; k < 3; k++) { if (B[b + k] < C[o + k]) C[o + k] = B[b + k]; if (B[b + 3 + k] > C[o + 3 + k]) C[o + 3 + k] = B[b + 3 + k]; } } if (out.length && out[out.length - 1] === from) out[out.length - 1] = to; else out.push(from, to); } return out;
  }
  // the runs that can be seen: [from, count, from, count ...]
  runs(see) { if (!see) return [0, this.n]; const out = [], lo = [0, 0, 0], hi = [0, 0, 0], C = this.cellBox; for (let c = 0; c < this.cells; c++) { for (let k = 0; k < 3; k++) { lo[k] = C[c * 6 + k]; hi[k] = C[c * 6 + 3 + k]; } if (!(lo[0] <= hi[0]) || !see(lo, hi)) continue; const at = c * CELL, n = Math.min(CELL, this.n - at), e = out.length; if (e && out[e - 2] + out[e - 1] === at) out[e - 1] += n; else out.push(at, n); } return out; }
  // those of one node, as runs
  runsOf(it) { if (it.times === this.n) return [0, this.n]; const s = Array.from(this.slot.subarray(it.at, it.at + it.times)).sort((a, b) => a - b), out = []; for (const v of s) { const e = out.length; if (e && out[e - 2] + out[e - 1] === v) out[e - 1]++; else out.push(v, 1); } return out; }
  mirrored(i) { const w = this.W, o = i * 12; return w[o] * (w[o + 5] * w[o + 10] - w[o + 6] * w[o + 9]) - w[o + 1] * (w[o + 4] * w[o + 10] - w[o + 6] * w[o + 8]) + w[o + 2] * (w[o + 4] * w[o + 9] - w[o + 5] * w[o + 8]) < 0; }
}

Object.assign(Flat.prototype, {
  // which things go in batches, decided whenever the list of things is made
  group() {
    const uses = new Map;
    if (this.rigidWorld) for (const it of this.items) uses.set(it.prim, (uses.get(it.prim) || 0) + 1);
    const N = this.model.nodes, by = new Map; this.batches = []; for (const it of this.items) {
      it.batch = null; const c = N[it.node].copies, bends = N[it.node].skin >= 0 || it.prim.targets.length, q = this.materials[it.material]; it.times = 1; it.tints = null;
      // A turning globe has one copy of each large mesh. Its local vertices
      // can stay on the card while just the object matrix changes.
      const rigid = this.rigidWorld?.has(it.node) && uses.get(it.prim) === 1 && !c && it.prim.pos.length >= 12000 && !it.clear && !q.objectNormals && !it.prim.joints && !it.prim.tan;
      if (bends || q.volume || !(rigid || c || this.together && !it.clear && !q.objectNormals)) continue;
      if (c) { it.times = c.n; it.tints = c.tints; } let l = by.get(it.prim); if (!l) by.set(it.prim, l = { p: it.prim, items: [], n: 0, asked: false }); l.items.push(it); l.n += it.times; if (rigid) l.rigid = true; if (c) l.asked = true; }
    const worth = l => (l.n - 1) * l.p.pos.length / 3, all = [...by.values()], some = all.filter(l => !l.asked && l.n > 1 && (l.n >= 32 || worth(l) >= WORTH)).sort((a, b) => worth(b) - worth(a)).slice(0, MOST_BATCHES);
    for (const l of all.filter(l => l.asked || l.rigid && l.n === 1).concat(some)) {
      const b = new Batch(l.p, l.items);
      b.rigid = !!l.rigid && l.n === 1;
      this.batches.push(b);
    }
    this.batches.sort((a, b) => a.items[0].object - b.items[0].object); this.countCopies();
  },
  countCopies() { this.copied = { triangles: 0, vertices: 0, copies: 0 }; for (const b of this.batches) { this.copied.triangles += b.n * b.prim.idx.length / 3; this.copied.vertices += b.n * b.prim.pos.length / 3; this.copied.copies += b.n; } },
  // the matrix of one copy in the world
  copyAt(it, j) { const W = this.world[it.node], c = this.model.nodes[it.node].copies; return c ? M.mul(W, c.m.subarray(j * 16, j * 16 + 16)) : W; },
  layCopies(it, from = 0, to = it.times) {
    if (!this.world) return; const b = it.batch, box = boxOf(it.prim); b.off.fill(it.hidden ? 1 : 0, it.at + from, it.at + to); for (let j = from; j < to; j++) b.put(it.at + j, this.copyAt(it, j), box); const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30], B = b.box; for (let o = it.at * 6, end = o + it.times * 6; o < end; o += 6) for (let k = 0; k < 3; k++) { if (B[o + k] < lo[k]) lo[k] = B[o + k]; if (B[o + 3 + k] > hi[k]) hi[k] = B[o + 3 + k]; } it.lo = lo; it.hi = hi; it.late = false;
  },
  // the whole scene as plain corners, copies and all, for the path tracer: made when it is wanted, and not kept
  laid() {
    if (!this.batches.length) return this; const { vertices, triangles } = this.copied, X = Object.create(this); let nv = this.vertices, ni = this.triangles * 3, left = 0; const list = []; for (const b of this.batches) for (const it of b.items) if (!it.hidden) for (let j = 0; j < it.times; j++) { const n = b.prim.pos.length / 3, count = b.prim.idx.length; if (nv + n > 2e7 || ni + count > 3e7) { left++; continue; } list.push([{ node: it.node, prim: b.prim, material: it.material, object: it.object, v: nv, i: ni, n, count }, it, j]); nv += n; ni += count; } void vertices; void triangles;
    if (left) { const say = 'Rendered lays every copy out, and this scene has more than ten million triangles that way, so some copies are left out there'; if (!this.model.warnings.includes(say)) this.model.warnings.push(say); }
    X.batches = []; X.vertices = nv; X.triangles = ni / 3; X.room(); X.u.set(this.u); X.idx.set(this.idx); for (const [o, it, j] of list) { X.join(o); X.dress(o); X.place(o, { [o.node]: this.copyAt(it, j) }, null); if (it.tints) { const t = it.tints, u = X.u; for (let k = 0; k < o.n; k++) { const at = (o.v + k) * STRIDE + 7, c = u[at]; let v = 0; for (let s = 0; s < 4; s++) v |= Math.round((c >>> s * 8 & 255) * t[j * 4 + s] / 255) << s * 8; u[at] = v; } } } return X;
  }
});

// a list of places: 16 numbers each, or a list of matrices or { translation, rotation, scale }
function placesIn(list) {
  if (!list || typeof list !== 'object' || typeof list.length !== 'number') throw unsure('Give the places of the copies: 16 numbers for each, or a list of them.'); if (!list.length || typeof list[0] === 'number') { if (!list.length) return new Float32Array(0); return Float32Array.from(numbers(list, 'matrices', 16)); }
  const o = new Float32Array(list.length * 16); for (let i = 0; i < list.length; i++) { const q = placeOf(GONE_NODE(), list[i]); o.set(q.m || M.trs(q.t, q.r, q.s), i * 16); } return o;
}
function tintsIn(list, n) { if (list == null) return null; if (list.length && typeof list[0] === 'object') list = list.flatMap(c => c.length === 3 ? [...c, 1] : [...c]); const w = list.length === n * 3 ? 3 : 4; numbers(list, 'tints', w, n); const o = new Uint8Array(n * 4).fill(255); for (let i = 0; i < n; i++) for (let k = 0; k < w; k++) o[i * 4 + k] = Math.round(clamp(list[i * w + k], 0, 1) * 255); return o; }
const copiesFrom = d => { const m = placesIn(d.matrices || d); return { n: m.length / 16, m, tints: tintsIn(d.tints, m.length / 16) }; };

Object.assign(Engine.prototype, {
  // Show the mesh of a node many times. matrices: a place for each, as seen from the node; tints: a colour to multiply each by. null: once again, where the node is
  setCopies(target, d) {
    const flat = this.opened(), i = findIn(flat.model.nodes, target, 'node'), n = flat.model.nodes[i]; let c = null; if (d) { this.canCopy(n); c = copiesFrom(d); const size = flat.model.meshes[n.mesh].prims.length; if (c.n * size > 2e6) throw new FuseError('too-big', 'That is too many copies: the limit is two million.'); }
    this.change({ items: true }, () => { if (n.gone) return false; n.copies = c; });
  },
  canCopy(n) { const all = n.mesh >= 0 && this.flat.model.meshes[n.mesh]; if (!all) throw unsure(`${n.name} has no mesh of its own to copy.`); if (n.skin >= 0 || all.prims.some(p => p.targets.length)) throw unsure(`${n.name} bends, so it cannot be copied this way: give each its own node.`); },
  // Move or tint some of them, and leave the rest: from is the first, and the lists say how many
  updateCopies(target, from, d) {
    const flat = this.opened(), i = findIn(flat.model.nodes, target, 'node'), n = flat.model.nodes[i], c = n.copies, list = d && (d.matrices || (d.tints ? null : d)), m = list && placesIn(list); if (!c) throw unsure(`${n.name} has no copies: give it some with setCopies() first.`); const w = d && d.tints && !m ? typeof d.tints[0] === 'object' ? 1 : (d.tints.length % 4 ? 3 : 4) : 0, k = m ? m.length / 16 : d && d.tints ? d.tints.length / w : 0;
    if (!Number.isInteger(from) || from < 0 || from + k > c.n) throw unsure(`${n.name} has ${c.n} copies, so that is outside them.`); const t = d.tints ? tintsIn(d.tints, k) : null; if (!k) return;
    this.edit(() => { if (n.copies !== c) return; if (m) c.m.set(m, from * 16); const fresh = t && !c.tints; if (t) (c.tints ||= new Uint8Array(c.n * 4).fill(255)).set(t, from * 4); if (this.due && this.due.items) return; const mine = flat.items.filter(it => it.node === i && it.batch); for (const it of mine) { it.tints = c.tints; if (fresh && it.batch.slot) for (let j = 0; j < it.times; j++) it.batch.write(it.at + j, it); flat.layCopies(it, from, from + k); } flat.measure(); this.stirred = (this.stirred || 0) + 1; const keep = this.m && this.m.parts; this.altered(null); if (keep) this.m.parts = keep; });
  },
  // Draw separate nodes that show the same mesh together, by itself. Off until asked for
  setBatching(on = true) { on = !!on; if (this.together === on) return; this.together = on; if (this.flat) this.change({ items: true }, () => { this.flat.together = on; }); },

  // ---- on the card
  // a part of a mesh in its own space, in the same layout as the big list
  shapeOf(p) {
    const { g, gl, m } = this, was = (m.shapes ||= new Map).get(p); if (was && was.rev === p.rev && was.tan === p.tan && was.pos === p.pos && was.material === p.material) return was; if (was) g.free(was.held); const n = p.pos.length / 3, X = Object.create(Flat.prototype); Object.assign(X, { vertices: n, triangles: p.idx.length / 3 }); X.room(); const it = { v: 0, i: 0, n, count: p.idx.length, prim: p, material: p.material, object: 0 }; X.dress(it);
    for (let i = 0; i < n; i++) { const o = i * STRIDE; for (let k = 0; k < 3; k++) X.f[o + k] = p.pos[i * 3 + k]; X.u[o + 3] = pack(p.nrm[i * 3], p.nrm[i * 3 + 1], p.nrm[i * 3 + 2]); if (p.tan) X.u[o + 6] = pack(p.tan[i * 4], p.tan[i * 4 + 1], p.tan[i * 4 + 2], p.tan[i * 4 + 3]); }
    gl.bindVertexArray(null); const vbo = g.hold('Buffer', gl.createBuffer(), X.buf.byteLength), ibo = g.hold('Buffer', gl.createBuffer(), p.idx.byteLength); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, X.buf, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, p.idx, gl.STATIC_DRAW); const s = { rev: p.rev, tan: p.tan, pos: p.pos, material: p.material, vbo, ibo, held: [vbo, ibo], lines: null, lineN: 0, count: p.idx.length }; m.shapes.set(p, s); return s;
  },
  // the batches, with everything that has changed sent. Whatever draws them asks for them here
  readyCopies() {
    const { g, gl, m, flat } = this; if (!m || !flat.batches.length && !m.cards) return []; m.cards ||= new Map; if (m.cardsOf !== flat.batches) { m.cardsOf = flat.batches; const worn = new Set(flat.batches), shapes = new Set(flat.batches.flatMap(b => b.far ? [b.prim, ...b.far.prims] : [b.prim])); for (const [b, c] of m.cards) if (!worn.has(b)) { g.free(c.held); m.cards.delete(b); } for (const [p, s] of m.shapes || []) if (!shapes.has(p)) { g.free(s.held); m.shapes.delete(p); } }
    return flat.batches.map(b => {
      const shape = this.shapeOf(b.prim); let c = m.cards.get(b); const due = b.settle(); if (c && c.shape !== shape) { g.free(c.held); m.cards.delete(b); c = null; }
      if (!c) { const list = g.hold('Buffer', gl.createBuffer(), b.data.byteLength); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, list); gl.bufferData(gl.ARRAY_BUFFER, b.data, gl.DYNAMIC_DRAW); c = { b, shape, list, vao: this.copyLayout(shape.vbo, shape.ibo, list), lineVao: null, first: 0, lineFirst: 0, held: [list], prim: b.prim }; c.held.push(c.vao); m.cards.set(b, c); }
      else if (due.length) { gl.bindBuffer(gl.ARRAY_BUFFER, c.list); for (let i = 0; i < due.length; i += 2) gl.bufferSubData(gl.ARRAY_BUFFER, due[i] * EACH_COPY * 4, b.u, due[i] * EACH_COPY, (due[i + 1] - due[i]) * EACH_COPY); } if (b.far || c.far) this.farCards(c); return c;
    });
  },
  copyLayout(vbo, ibo, list) { const { gl } = this, a = this.layout(vbo); gl.bindBuffer(gl.ARRAY_BUFFER, list); for (let i = 8; i < 13; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); } this.copiesFrom(0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bindVertexArray(null); return a; },
  copiesFrom(n) { const { gl } = this, S = EACH_COPY * 4, o = n * S; for (let k = 0; k < 3; k++) gl.vertexAttribPointer(8 + k, 4, gl.FLOAT, false, S, o + k * 16); gl.vertexAttribPointer(11, 4, gl.UNSIGNED_BYTE, true, S, o + 48); gl.vertexAttribIPointer(12, 1, gl.UNSIGNED_INT, S, o + 52); },
  // runs of copies: [from, count ...]. WebGL has no first copy in a draw, so where a run begins later the list is pointed at from there
  drawRuns(c, runs, lines) {
    if (!runs.length) return; // A mesh with one simpler shape has no card for the empty third span.
    const { gl } = this, s = c.shape, n = lines ? s.lineN : s.count, at = lines ? 'lineFirst' : 'first'; if (!n) return; gl.bindVertexArray(lines ? c.lineVao : c.vao); for (let i = 0; i < runs.length; i += 2) { if (c[at] !== runs[i]) { gl.bindBuffer(gl.ARRAY_BUFFER, c.list); this.copiesFrom(c[at] = runs[i]); } gl.drawElementsInstanced(lines ? gl.LINES : gl.TRIANGLES, n, gl.UNSIGNED_INT, 0, runs[i + 1]); }
  },
  // One opaque, unshared mesh. Preserve the original order and first instance.
  drawRigid(c, vp, tally) {
    const { b, shape } = c;
    if (!vp || !b.rigid || b.off[0] || shape.count < RUN) return false;
    const spans = rigidRanges(b.prim, M.mul(vp, this.flat.world[b.items[0].node]));
    const { gl } = this;
    if (tally) tally.of += shape.count / 3;
    if (!spans.length) return true;
    gl.bindVertexArray(c.vao);
    if (tally) tally.copies++;
    // Keep disjoint ranges in a single submission where supported. The GL
    // wrapper (including this extension) is replaced on context restoration.
    if (spans.length > 2) {
      const g = this.g, n = spans.length / 2;
      if (!('rigidMulti' in g)) g.rigidMulti = gl.getExtension('WEBGL_multi_draw');
      if (g.rigidMulti) {
        if (!g.rigidCounts || g.rigidCounts.length < n) {
          g.rigidCounts = new Int32Array(n); g.rigidOffsets = new Int32Array(n);
          g.rigidInstances = new Int32Array(n).fill(1);
        }
        for (let i = 0; i < n; i++) {
          g.rigidOffsets[i] = spans[i * 2] * 4;
          g.rigidCounts[i] = spans[i * 2 + 1];
          if (tally) tally.triangles += g.rigidCounts[i] / 3;
        }
        g.rigidMulti.multiDrawElementsInstancedWEBGL(gl.TRIANGLES, g.rigidCounts, 0, gl.UNSIGNED_INT, g.rigidOffsets, 0, g.rigidInstances, 0, n);
        if (tally) tally.draws++;
        return true;
      }
    }
    // Without multi-draw keep a single call. Draw through gaps, dropping
    // only the invisible prefix and suffix of the index buffer.
    const start = spans[0], count = spans[spans.length - 2] + spans[spans.length - 1] - start;
    gl.drawElementsInstanced(gl.TRIANGLES, count, gl.UNSIGNED_INT, start * 4, 1);
    if (tally) { tally.triangles += count / 3; tally.draws++; }
    return true;
  },
  // every batch, or those in sight. what: which of them; q: the program, where it looks at shadows
  drawCopies(cards, see, tally, what = () => true, q, vp) {
    for (const c of cards) {
      if (!what(c.b) || this.drawRigid(c, vp, tally)) continue; const far = this.wears(c), all = far ? c.b.spans(see) : [c.b.runs(see)]; if (tally) tally.of += c.b.n * c.shape.count / 3; all.forEach((runs, j) => {
        if (!runs.length) return; const w = j ? c.far[j - 1] : c, T = w.shape.count / 3; if (tally) { for (let i = 0; i < runs.length; i += 2) { tally.triangles += runs[i + 1] * T; tally.copies += runs[i + 1]; tally.draws++; if (far) (tally.far ||= [0, 0, 0])[j] += runs[i + 1]; } } if (far && j) this.farBias(q, c, j); if (far || w.tinted) { this.gl.bindVertexArray(w.vao); this.farTint(w, j); } this.drawRuns(w, runs); if (far && j) this.farBias(q, c, 0); }); }
  },
  // are simpler shapes in use for this one, in what is being drawn now? (75-far)
  wears(c) { return !!(this.simple && c.far && c.b.lv); },
  // one node's copies, as they stand
  drawOwn(c, it) { if (!this.wears(c)) { this.drawRuns(c, c.b.runsOf(it)); return; } c.b.spansOf(it).forEach((r, j) => this.drawRuns(j ? c.far[j - 1] : c, r)); },
  copyLines(cards) { const { g, gl } = this; let n = 0; for (const c of cards) for (const w of this.wears(c) ? [c, ...c.far] : [c]) { const s = w.shape, p = w.prim; if (!s.lines) { const e = edgesIn(p.pos, p.idx); s.lineN = e.length; s.lines = g.hold('Buffer', gl.createBuffer(), e.byteLength); s.held.push(s.lines); gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, s.lines); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, e, gl.STATIC_DRAW); } if (!w.lineVao) { w.lineVao = this.copyLayout(s.vbo, s.lines, c.list); c.held.push(w.lineVao); } if (w === c) n += s.lineN * c.b.n; } return n; },
  drawCopyLines(c, see) { if (!this.wears(c)) this.drawRuns(c, c.b.runs(see), true); else c.b.spans(see).forEach((r, j) => this.drawRuns(j ? c.far[j - 1] : c, r, true)); }
});

// ---- copies that are far away, drawn with fewer triangles. A mesh of a batch (75-copies) may have one or two simpler versions: worked out here with simplify() (42), or given.
// Each copy wears the simplest one that is less than a dot and a half from the truth, or the one its distance asks for. The list of places stays as it is: inside each cell of 64 the near ones are put first,
// then the next, so a level is a run of the list. A cell that lies wholly in one level costs one comparison, and only cells whose order changes are sent to the card again.
// Only the live view does this. Finished pictures, Rendered, picking and everything measured go by the mesh itself.
const FAR = { pixels: 1.5, least: 200, total: 0, tint: false }, FAR_WORTH = 20000, FAR_GOALS = [.3, .08], SLACK = .08; // triangles a batch must have to be worth it, how much of a mesh each version keeps, and how far past the line a copy goes before it changes
const FAR_TINTS = [[1.6, 4, .3], [4.5, .5, 4]];
const farSeen = new Map; let farHeld = 0; // simpler meshes by what they were made from, as a scene that is opened again has the same ones
function farKey(p) { let h = p.idx.length; for (const a of [p.pos, p.nrm, p.uv, p.uv1, p.col, p.idx]) { if (!a) { h = Math.imul(h ^ 7, 0x5bd1e995); continue; } const w = new Uint32Array(a.buffer, a.byteOffset, a.length); for (let i = 0; i < w.length; i++) { h = Math.imul(h ^ w[i], 0x01000193); h ^= h >>> 15; } } return `${h >>> 0} ${p.pos.length} ${p.idx.length} ${boxOf(p).lo.concat(boxOf(p).hi)}`; }
let farWorker = null; const farJobs = new Map; let farId = 0;
function simplifyAway(p) { // in a worker where the page allows it, otherwise here
  const d = { pos: p.pos, nrm: p.nrm, uv: p.uv, uv1: p.uv1, col: p.col, idx: p.idx }, T = p.idx.length / 3, goals = FAR_GOALS.map(k => Math.max(8, Math.round(T * k))), here = () => simplify(d, goals);
  if (typeof Worker === 'undefined' || T < 400) return Promise.resolve().then(here);
  try { if (!farWorker && farWorker !== 0) { const u = URL.createObjectURL(new Blob([`${simplify.toString()};onmessage=e=>{const q=e.data;try{const r=simplify(q.d,q.goals);postMessage({id:q.id,r},[...new Set(r.flatMap(m=>[m.pos,m.nrm,m.uv,m.uv1,m.col,m.idx]).filter(Boolean).map(a=>a.buffer))])}catch(x){postMessage({id:q.id,bad:String(x)})}}`], { type: 'text/javascript' })); farWorker = new Worker(u); URL.revokeObjectURL(u); farWorker.onmessage = e => { const j = farJobs.get(e.data.id); farJobs.delete(e.data.id); if (j) e.data.r ? j.ok(e.data.r) : j.no(e.data.bad); }; farWorker.onerror = () => { farWorker = 0; for (const j of farJobs.values()) j.no('worker'); farJobs.clear(); }; } } catch { farWorker = 0; }
  if (!farWorker) return Promise.resolve().then(here); return new Promise((ok, no) => { const id = ++farId; farJobs.set(id, { ok, no }); farWorker.postMessage({ id, d, goals }); }).catch(here);
}
// null: by itself, false: never, or { distances, meshes }
function farFrom(d, flat) {
  if (d == null || d === true) return null; if (d === false) return false; if (typeof d !== 'object') throw unsure('Say how a mesh looks from far away with false, or { distances, meshes }.'); const o = {};
  if (d.distances != null) { const l = o.distances = Array.from(d.distances, Number); if (!l.length || l.length > 2 || l.some((v, i) => !(v > 0 && isFinite(v)) || i && v <= l[i - 1])) throw unsure('distances are one or two numbers above 0, the nearer first.'); }
  if (d.meshes != null) { const l = o.meshes = Array.from(d.meshes, m => flat ? findIn(flat.model.meshes, m, 'mesh') : m); if (!l.length || l.length > 2) throw unsure('meshes are one or two simpler meshes, the finer first.'); if (!o.distances || o.distances.length !== l.length) throw unsure('Simpler meshes of your own need a distance for each.'); }
  return o.distances ? o : null;
}

Object.assign(Batch.prototype, {
  // Which version every copy wears. eye: where from, null for a view with no perspective; limits: how far off each begins; own: whether they are for a copy of its own size
  // Returns the stretches of the list to send again
  sort(eye, limits, own) {
    const { n, box: B, cellBox: C, at, off } = this, L = limits.length, key = `${eye} ${limits} ${own}`, fresh = !this.lv, out = []; if (fresh) { this.lv = new Uint8Array(n); this.cut = new Uint8Array(this.cells * 2); for (let c = 0; c < this.cells; c++) this.cut.fill(Math.min(CELL, n - c * CELL), c * 2, c * 2 + 2); this.sizes = new Float32Array(n); this.span = new Float32Array(this.cells * 2); this.level = new Uint8Array(this.cells); this.unread = new Uint8Array(this.cells).fill(1); this.spare = new Uint32Array(CELL * EACH_COPY); this.spareAt = new Uint32Array(CELL); }
    if (key === this.sorted && !this.news) return out; this.sorted = key; this.news = false; const near = limits.map(v => v * (1 - SLACK)), far = limits.map(v => v * (1 + SLACK)), lv = this.lv, W = this.W, [ex, ey, ez] = eye || [0, 0, 0];
    for (let c = 0; c < this.cells; c++) {
      const from = c * CELL, to = Math.min(n, from + CELL), o = c * 6; if (this.unread[c]) { this.unread[c] = 0; let a = Infinity, b = 0; for (let s = from; s < to; s++) { const i = at[s], w = i * 12; let k = 0; for (let j = 0; j < 3; j++) k = Math.max(k, W[w + j] * W[w + j] + W[w + 4 + j] * W[w + 4 + j] + W[w + 8 + j] * W[w + 8 + j]); k = this.sizes[i] = Math.sqrt(k) || 1e-9; if (off[i]) continue; if (k < a) a = k; if (k > b) b = k; } this.span[c * 2] = a; this.span[c * 2 + 1] = b; }
      if (!(C[o] <= C[o + 3])) continue; let lo = 1, hi = 1; if (eye) { let p = 0, q = 0; for (let k = 0; k < 3; k++) { const e = k ? k > 1 ? ez : ey : ex, a = C[o + k] - e, b = e - C[o + 3 + k], d = a > b ? a : b; if (d > 0) p += d * d; const g = Math.abs(a) > Math.abs(b) ? a : b; q += g * g; } lo = Math.sqrt(p); hi = Math.sqrt(q); } if (own) { lo /= this.span[c * 2 + 1]; hi /= this.span[c * 2]; }
      let a = 0, b = 0; while (a < L && lo > far[a]) a++; while (b < L && hi > near[b]) b++; const x = c * 2, N = to - from; if (a === b) { if (this.level[c] !== a) { this.level[c] = a; for (let s = from; s < to; s++) lv[at[s]] = a; this.cut[x] = a > 0 ? 0 : N; this.cut[x + 1] = a > 1 ? 0 : N; } continue; }
      let turned = this.level[c] !== 9, last = 0; const count = [0, 0, 0]; for (let s = from; s < to; s++) { const i = at[s], w = i * 6; let d = 1, l = lv[i]; if (eye) { d = 0; for (let k = 0; k < 3; k++) { const e = k ? k > 1 ? ez : ey : ex, p = B[w + k] - e, q = e - B[w + 3 + k], g = p > q ? p : q; if (g > 0) d += g * g; } d = Math.sqrt(d); } if (own) d /= this.sizes[i]; if (l > L) l = L; while (l < L && d > far[l]) l++; while (l > 0 && d < near[l - 1]) l--; lv[i] = l; count[l]++; if (l < last) turned = true; last = l; }
      this.level[c] = 9; this.cut[x] = count[0]; this.cut[x + 1] = count[0] + count[1]; if (!turned || count.includes(N)) continue; // in order already
      const put = [0, count[0], count[0] + count[1]], { spare, spareAt, u } = this; spare.set(u.subarray(from * EACH_COPY, to * EACH_COPY)); let moved = false; for (let s = 0; s < N; s++) spareAt[s] = at[from + s]; for (let s = 0; s < N; s++) { const i = spareAt[s], t = put[lv[i]]++; if (t === s) continue; moved = true; const p = (from + t) * EACH_COPY, q = s * EACH_COPY; for (let k = 0; k < EACH_COPY; k++) u[p + k] = spare[q + k]; at[from + t] = i; this.slot[i] = from + t; } if (moved) if (out.length && out[out.length - 1] === from) out[out.length - 1] = to; else out.push(from, to);
    }
    return out;
  },
  // how much bigger than the mesh the biggest copy is
  biggest() { const { W } = this; let k = 0; for (let w = 0; w < W.length; w += 12) for (let j = 0; j < 3; j++) k = Math.max(k, W[w + j] * W[w + j] + W[w + 4 + j] * W[w + 4 + j] + W[w + 8 + j] * W[w + 8 + j]); return this.big = Math.sqrt(k); },
  // what can be seen of each version, as runs of the list
  spans(see) {
    const out = [[], [], []], lo = [0, 0, 0], hi = [0, 0, 0], C = this.cellBox; for (let c = 0; c < this.cells; c++) { const o = c * 6; if (see) { for (let k = 0; k < 3; k++) { lo[k] = C[o + k]; hi[k] = C[o + 3 + k]; } if (!(lo[0] <= hi[0]) || !see(lo, hi)) continue; } const at = c * CELL, n = Math.min(CELL, this.n - at), a = this.cut[c * 2], b = this.cut[c * 2 + 1]; if (a) addRun(out[0], at, a); if (b > a) addRun(out[1], at + a, b - a); if (n > b) addRun(out[2], at + b, n - b); } return out;
  },
  spansOf(it) { const out = [[], [], []]; for (const s of Array.from(this.slot.subarray(it.at, it.at + it.times)).sort((a, b) => a - b)) addRun(out[this.lv[this.at[s]]], s, 1); return out; }
});
const addRun = (r, at, n) => { const e = r.length; if (e && r[e - 2] + r[e - 1] === at) r[e - 1] += n; else r.push(at, n); };

Object.assign(Engine.prototype, {
  // true: simpler shapes for far copies of every mesh that is worth it. false: for none. null, as it is to begin with: only for meshes that were given some. { pixels, least, total, tint }: true, and how
  setFarShapes(on) {
    let o = on == null ? null : !!on; if (on && typeof on === 'object') { o = { ...FAR, ...on }; if (!(o.pixels > 0 && isFinite(o.pixels))) throw unsure('pixels is how many dots of the screen a far shape may be out by, above 0.'); if (!(o.least >= 0)) throw unsure('least is a number of triangles.'); if (!(o.total >= 0)) throw unsure('total is a number of triangles, over all the copies.'); } else if (o) o = { ...FAR }; this.farSet = o; this.shadowKey = null; if (this.flat) for (const b of this.flat.batches) b.sorted = ''; this.touch();
  },
  // the same for one mesh. null: as setFarShapes() says, false: never, { distances }: how far off, in the units of the scene, each simpler version begins, { distances, meshes }: with meshes of your own
  setMeshFar(target, how) { const flat = this.opened(), i = findIn(flat.model.meshes, target, 'mesh'), o = farFrom(how, flat); this.edit(() => { flat.model.meshes[i].far = o; this.shadowKey = null; this.touch(); }); },
  // what there is just now: { on, meshes: [{ name, triangles: [as made, simpler, simplest], out: how far each is from the mesh }], waiting, ms: the time it took, bytes }
  farShapes() { const out = { on: !!this.farSet, meshes: [], waiting: (this.farLine || []).length + (this.farBusy ? 1 : 0), ms: this.farMs || 0, bytes: 0 }; if (this.flat) for (const b of this.flat.batches) { const F = b.far; if (!F) continue; out.meshes.push({ name: this.flat.model.meshes[this.flat.model.nodes[b.items[0].node].mesh].name, copies: b.n, triangles: [b.prim, ...F.prims].map(p => p.idx.length / 3), out: F.errors.slice() }); for (const p of F.prims) out.bytes += p.pos.length / 3 * STRIDE * 4 + p.idx.byteLength; } return out; },
  // the triangles in all the copies of the meshes that have enough of them
  farHeavy() { let n = 0; for (const b of this.flat.batches) { const T = b.prim.idx.length / 3; if (!b.clear && T >= this.farSet.least) n += T * b.n; } return n; },
  // what this batch asks for, or null
  farWanted(b) { const set = this.farSet, m = this.flat.model.meshes[this.flat.model.nodes[b.items[0].node].mesh], how = m && m.far; if (set === false || how === false || !how && !set || b.clear) return null; const T = b.prim.idx.length / 3; return how || (T >= set.least && T * b.n >= FAR_WORTH && (!set.total || this.farHeavy() >= set.total) ? 'auto' : null); },
  // give every batch the simpler shapes that are ready, and begin on those that are not
  farReady() {
    const { flat } = this, meshes = flat.model.meshes; for (const b of flat.batches) {
      const how = b.rigid ? false : this.farWanted(b), p = b.prim; if (!how) { b.far = null; continue; } let r = p.far; if (!r || r.pos !== p.pos || r.rev !== p.rev || r.how !== (how.meshes ? how : 'auto')) {
        r = p.far = { pos: p.pos, rev: p.rev, how: how.meshes ? how : 'auto', F: null, at: performance.now() }; if (how.meshes) { const k = meshes[flat.model.nodes[b.items[0].node].mesh].prims.indexOf(p), own = how.meshes.map(i => { const q = meshes[i] && meshes[i].prims[k]; if (q && !q.nrm) Object.assign(q, { ...facet(q), from: q.idx, given: q.pos.length / 3 }); return q; }).filter(Boolean); if (own.length === how.meshes.length) r.F = { prims: own.map(q => ({ ...q, targets: [], tan: p.tan && q.uv ? tangentsFor(q) : null })), errors: own.map(() => null) }; }
        else { r.key = farKey(p); const was = farSeen.get(r.key); if (was) { farSeen.delete(r.key); farSeen.set(r.key, was); this.farDone(p, r, was); } else (this.farLine ||= []).push({ flat, p, r }); } } b.far = r.F; }
    this.farNext();
  },
  farDone(p, r, list) { const size = V.len(V.sub(boxOf(p).hi, boxOf(p).lo)), F = { prims: [], errors: [] }; let last = p.idx.length; for (const q of list) if (q.idx.length && q.idx.length < last * .75 && q.error < size * .4) { last = q.idx.length; F.prims.push({ ...q, targets: [], tan: p.tan && q.uv ? tangentsFor(q) : null }); F.errors.push(Math.max(q.error, size * 1e-4)); } r.F = F.prims.length ? F : null; },
  // one at a time, and not in the middle of an edit
  farNext() {
    const line = this.farLine; if (this.farBusy || !line || !line.length || this.dead) return; const { flat, p, r } = line.shift(), old = () => this.dead || flat !== this.flat || p.far !== r || p.rev !== r.rev || p.pos !== r.pos; if (old()) return this.farNext(); this.farBusy = true; let t = 0; const end = () => { this.farBusy = false; if (this.dead) return; if (line.length) this.farNext(); if (!this.farBusy) { this.shadowKey = null; this.touch(); } };
    (p.rev ? new Promise(k => setTimeout(k, 400)) : Promise.resolve()).then(() => old() ? null : (t = performance.now(), simplifyAway(p))).then(list => { if (!list) return; this.farMs = (this.farMs || 0) + performance.now() - t; const size = q => (q.pos.length * 4 + q.idx.length) * 4; farSeen.set(r.key, list); for (const q of list) farHeld += size(q); for (const [k, l] of farSeen) { if (farHeld < 6.4e7) break; for (const q of l) farHeld -= size(q); farSeen.delete(k); } if (!old()) this.farDone(p, r, list); }).catch(e => console.warn('A far shape could not be made, so the mesh is drawn whole.', e)).then(end);
  },
  copiesFor(cam, rows) { const many = this.readyCopies(); if (this.simple) this.sortFar(many, cam, rows); return many; },
  // for one view: cam as view() gives it, rows: how many dots it is high
  sortFar(cards, cam, rows) {
    const set = this.farSet || FAR, { gl } = this, sharp = this.panels && this.farFine ? this.farFine : rows / (2 * cam.hh); for (const c of cards) { const b = c.b, F = b.far; if (!F || !c.far) continue; const how = this.flat.model.meshes[this.flat.model.nodes[b.items[0].node].mesh].far, own = !(how && how.distances), k = sharp / set.pixels, limits = own ? F.errors.map(e => e * k) : how.distances.slice(0, F.prims.length); if (limits[1] < limits[0]) limits[1] = limits[0];
      const due = b.sort(own && cam.flat ? null : cam.eye, limits, own); if (due.length) gl.bindBuffer(gl.ARRAY_BUFFER, c.list); for (let i = 0; i < due.length; i += 2) gl.bufferSubData(gl.ARRAY_BUFFER, due[i] * EACH_COPY * 4, b.u, due[i] * EACH_COPY, (due[i + 1] - due[i]) * EACH_COPY); }
  },
  // Several displays (89) show one world, so a copy that lies over two of them has to be the same in both: all go by the one with the finest dots, at full size
  farPanels(list) { this.farFine = this.farSet === false ? 0 : Math.max(0, ...list.filter(p => p.see).map(p => { const c = p.own.canvas; return c.height / (2 * this.view(p.own.camera, c.width, c.height, null).hh); })); },
  // the simpler shapes of a batch on the card: the same list of places, with other corners
  farCards(c) {
    const { g, m } = this, F = c.b.far; if (c.farOf === F) return; if (c.far) { const gone = c.far.flatMap(q => [q.vao, q.lineVao]).filter(Boolean); g.free(gone); c.held = c.held.filter(h => !gone.includes(h)); m.cardsOf = null; } c.farOf = F; c.far = F && F.prims.map(p => { p.material = c.b.prim.material; const shape = this.shapeOf(p), q = { b: c.b, shape, list: c.list, vao: this.copyLayout(shape.vbo, shape.ibo, c.list), lineVao: null, first: 0, lineFirst: 0, prim: p }; c.held.push(q.vao); return q; }); c.b.sorted = '';
  },
  // The furthest copies may be drawn from inside the surface that made the shadow, so theirs is looked up a little further out
  farBias(q, c, j) { const e = j && (c.b.far.errors[j - 1] ?? V.len(V.sub(boxOf(c.b.prim).hi, boxOf(c.b.prim).lo)) * .02); if (!q || !q.u.uSlot) return; const s = this.SL.slice(); if (e) for (let i = 2; i < 16; i += 4) s[i] += e * (c.b.big || c.b.biggest()) / 1.5; this.g.set(q, { uSlot: s }); },
  // the version that a shadow map with dots this wide cannot tell from the mesh
  farShade(c, dot) { const F = this.simple && c.far && c.b.far; let j = 0; const big = F ? c.b.biggest() : 1; if (F) for (let k = 0; k < F.errors.length; k++) if (F.errors[k] && F.errors[k] * big < dot * .75) j = k + 1; return j; },
  farTint(w, j) { const { gl } = this, on = this.simple && this.farSet && this.farSet.tint; if (on) { w.tinted = true; gl.disableVertexAttribArray(11); gl.vertexAttrib4f(11, ...(j ? FAR_TINTS[j - 1] : [1, 1, 1]), 1); } else if (w.tinted) { w.tinted = false; gl.enableVertexAttribArray(11); } }
});

// ---- what is laid over the picture: lines, handles, rings, faces and outlines for editors. Labels and pictures (78) go on the same layer, beneath these.
// A list of things kept under names. It only keeps them; the engine draws them.
class Shelf {
  constructor(changed = () => { }) { this.items = new Map; this.changed = changed; this.version = 0; this.old = []; }
  get ids() { return [...this.items.keys()]; }
  has(id) { return this.items.has(id); }
  // change some settings of one that is there, and leave the rest
  update(id, d) { const was = this.items.get(id); if (!was) throw unsure(`There is nothing called ${id} to change: set() it first.`); if (!d || typeof d !== 'object') throw unsure('Say what to change.'); this.items.set(id, this.read(d, was)); this.touch(); return this; }
  remove(id) { if (!this.items.has(id)) return false; this.shelve(id); this.items.delete(id); this.touch(); return true; }
  clear() { if (!this.items.size) return; for (const id of this.ids) this.shelve(id); this.items.clear(); this.touch(); }
  shelve(id) { const it = this.items.get(id); if (it && it.card) this.old.push(it.card); }
  touch() { this.version++; this.changed(); }
}
const DEPTHS = ['test', 'always', 'dim'];
const inkOf = (c, what = 'colour') => { numbers(c, what, c && c.length === 3 ? 3 : 4); if (c.length < 3 || c.length > 4) throw unsure(`${what} is [r, g, b, a].`); return [c[0], c[1], c[2], c[3] ?? 1]; };
const pixels = (v, or, what) => { if (v == null) return or; if (!(v > 0 && v < 1e4)) throw unsure(`${what} must be above 0.`); return v; };
const oneOf = (v, all, what) => { if (!all.includes(v)) throw unsure(`${what} is ${all.map(x => `'${x}'`).join(', ').replace(/, ([^,]*)$/, ' or $1')}.`); return v; };
const share01 = (v, what) => { if (!(v >= 0 && v <= 1)) throw unsure(`${what} is a number from 0 to 1.`); return v; };
const DRAWN = { triangles: 3, lines: 2, points: 1 }; // corners in one of each

class Overlay extends Shelf {
  set(id, d) { if (!d || typeof d !== 'object') throw unsure('Say what to draw: lines, points, triangles, paths, rings, discs or an outline.'); const was = this.items.get(id), it = this.read(d, null); if (was) { it.card = was.card; it.fresh = null; } this.items.set(id, it); this.touch(); return this; }
  // was: the settings to start from, or null. fresh: which lists the card has yet to be given; null for all of them
  read(d, was) {
    const it = { triangles: null, lines: null, points: null, paths: null, rings: null, discs: null, outline: null, colours: null, sizes: null, closed: false, round: false, colour: [1, 1, 1, 1], width: 1, size: 6, units: 'pixels', shape: 'round', edge: null, edgeWidth: 1, depth: 'test', dim: .25, matrix: null, keepSize: false, faceCamera: false, visible: true, card: null, fresh: null, ...was }, given = k => d[k] !== undefined, list = (v, k, each) => v && v.length ? new Float32Array(numbers(v, k, each)) : null;
    for (const k in DRAWN) if (given(k)) it[k] = list(d[k], k, DRAWN[k] * 3);
    if (given('paths')) { if (d.paths && !(Array.isArray(d.paths) && d.paths.every(p => p && typeof p === 'object'))) throw unsure('paths is a list of lists, each with three numbers for each place.'); it.paths = d.paths && d.paths.length ? d.paths.map(p => new Float32Array(numbers(p, 'a path', 3))) : null; }
    for (const k of ['rings', 'discs']) if (given(k)) it[k] = d[k] && d[k].length ? Array.from(d[k], r => { if (!r || !(r.radius > 0 && r.radius < 1e30)) throw unsure(`Each of ${k} needs a centre and a radius above 0.`); const n = r.normal ? V.norm([...numbers(r.normal, 'normal', 3, 1)]) : null; if (n && !V.len(n)) throw unsure('normal must point somewhere.'); return { centre: [...numbers(r.centre || [0, 0, 0], 'centre', 3, 1)], normal: n, radius: r.radius }; }) : null;
    if (given('outline')) { const t = d.outline == null ? [] : Array.isArray(d.outline) ? d.outline : [d.outline]; if (!t.every(v => typeof v === 'string' || Number.isInteger(v))) throw unsure('outline is a node, or a list of them, by number or name.'); it.outline = t.length ? [...t] : null; }
    if (given('colours')) it.colours = list(d.colours, 'colours', 4); if (given('sizes')) { it.sizes = list(d.sizes, 'sizes', 1); if (it.sizes && !it.sizes.every(v => v >= 0 && v < 1e6)) throw unsure('sizes must be 0 or more.'); }
    if (given('colour')) it.colour = inkOf(d.colour || [1, 1, 1, 1]); if (given('edge')) it.edge = d.edge ? inkOf(d.edge, 'edge') : null; for (const [k, or] of [['width', 1], ['edgeWidth', 1], ['size', 6]]) if (given(k)) it[k] = pixels(d[k], or, k);
    if (given('units')) it.units = oneOf(d.units, ['pixels', 'world'], 'units'); if (given('shape')) it.shape = oneOf(d.shape, ['round', 'ring', 'square'], 'shape'); if (given('depth')) it.depth = oneOf(d.depth || 'test', DEPTHS, 'depth'); if (given('dim')) it.dim = share01(d.dim, 'dim'); if (given('matrix')) it.matrix = d.matrix ? matrixOf(d.matrix) : null; for (const k of ['closed', 'round', 'keepSize', 'faceCamera', 'visible']) if (given(k)) it[k] = !!d[k];
    if (it.units === 'world' && it.points && !it.sizes && (was ? was.size : d.size) == null) throw unsure('Give the size in metres when units is world.');
    if (it.sizes && it.points && it.sizes.length !== it.points.length / 3) throw unsure(`sizes must hold one number for each point, ${it.points.length / 3} in all, not ${it.sizes.length}.`);
    if (it.colours) { const has = [...Object.keys(DRAWN), 'paths'].filter(k => it[k]); if (has.length !== 1 || it.rings || it.discs) throw unsure('colours go with one list only: put other things under another name.'); const n = has[0] === 'paths' ? it.paths.reduce((s, p) => s + p.length / 3, 0) : it[has[0]].length / 3; if (it.colours.length !== n * 4) throw unsure(`colours must hold four numbers for each place, ${n * 4} in all, not ${it.colours.length}.`); }
    if (was) { it.fresh = was.fresh && new Set(was.fresh); if (it.fresh) { for (const k of ['triangles', 'lines', 'points', 'paths', 'rings', 'discs']) if (given(k) || (given('colours') || given('sizes') && k === 'points') && it[k]) it.fresh.add(k); if (given('closed')) it.fresh.add('paths'); } }
    return it;
  }
  // some nodes have gone, and their numbers may be used again
  forget(gone) { for (const [id, it] of this.items) if (it.outline && it.outline.some(t => gone.has(t))) { it.outline = it.outline.filter(t => !gone.has(t)); this.touch(); } }
}

// two directions across a normal, for a ring that lies flat
const across = n => { const a = V.norm(V.cross(Math.abs(n[1]) < .9 ? [0, 1, 0] : [1, 0, 0], n)); return [a, V.cross(n, a)]; };
const ROUND = 64;
// What one list of a mark becomes on the card. Each: { key, kind, data, n, colour, size }, where data has everything about one corner or one line together.
function setsOf(it, key) {
  const c = it.colours, weave = (n, ...from) => { let w = 0; for (const [, k] of from) w += k; const o = new Float32Array(n * w); let at = 0; for (const [a, k, step = k, off = 0] of from) { for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) o[i * w + at + j] = a[i * step + off + j]; at += k; } return o; };
  if (key === 'triangles') { const n = it.triangles.length / 3; return [{ key, kind: 0, n, colour: !!c, data: c ? weave(n, [it.triangles, 3], [c, 4]) : it.triangles }]; }
  if (key === 'lines') { const n = it.lines.length / 6; return [{ key, kind: 1, n, colour: !!c, data: c ? weave(n, [it.lines, 6], [c, 8]) : it.lines }]; }
  if (key === 'points') { const n = it.points.length / 3, s = it.sizes, from = [[it.points, 3]]; if (s) from.push([s, 1]); if (c) from.push([c, 4]); return [{ key, kind: 2, n, colour: !!c, size: !!s, data: from.length > 1 ? weave(n, ...from) : it.points }]; }
  if (key === 'paths') { // every place to the next one
    const shut = it.closed, w = c ? 14 : 6; let n = 0; for (const p of it.paths) { const k = p.length / 3; n += k < 2 ? k : shut && k > 2 ? k : k - 1; } const o = new Float32Array(n * w); let at = 0, base = 0;
    for (const p of it.paths) { const k = p.length / 3, m = k < 2 ? k : shut && k > 2 ? k : k - 1; for (let i = 0; i < m; i++, at += w) { const j = k < 2 ? 0 : (i + 1) % k; for (let q = 0; q < 3; q++) { o[at + q] = p[i * 3 + q]; o[at + 3 + q] = p[j * 3 + q]; } if (c) for (let q = 0; q < 4; q++) { o[at + 6 + q] = c[(base + i) * 4 + q]; o[at + 10 + q] = c[(base + j) * 4 + q]; } } base += k; }
    return n ? [{ key, kind: 3, n, colour: !!c, data: o }] : [];
  }
  const out = [], lying = it[key].filter(r => r.normal), facing = it[key].filter(r => !r.normal), ring = key === 'rings'; // rings and discs
  if (facing.length) out.push({ key: key + ' facing', kind: 2, n: facing.length, size: true, metres: true, shape: ring ? 1 : 0, middle: ring, data: Float32Array.from(facing.flatMap(r => [...r.centre, r.radius * 2])) });
  if (lying.length) { const each = ring ? 6 : 9, o = new Float32Array(lying.length * ROUND * each); lying.forEach((r, i) => { const [X, Y] = across(r.normal), at = k => { const t = (k % ROUND) / ROUND * 2 * Math.PI, a = Math.cos(t) * r.radius, b = Math.sin(t) * r.radius; return [0, 1, 2].map(j => r.centre[j] + X[j] * a + Y[j] * b); }; for (let k = 0, a = at(0); k < ROUND; k++) { const b = at(k + 1); o.set(ring ? [...a, ...b] : [...r.centre, ...a, ...b], (i * ROUND + k) * each); a = b; } }); out.push({ key: key + ' flat', kind: ring ? 3 : 0, n: lying.length * ROUND * (ring ? 1 : 3), data: o }); }
  return out;
}

const onlyOutlines = marks => marks.every(it => it.outline && !it.lines && !it.triangles && !it.points && !it.paths && !it.rings && !it.discs);
Object.assign(Engine.prototype, {
  // a camera and a picture's size, as the layer needs them. dot: dots in one CSS pixel, kx and ky: how much of the camera's picture shows
  eyeFor(cam, w, h, dot, kx = 1, ky = 1, own = this.camera) {
    const span = cam.far - cam.near, [n, f] = cam.flat ? [cam.near - span * 4, cam.far + span * 4] : [own.near ? cam.near : Math.min(cam.near, cam.far * 2e-4), own.far ? cam.far : cam.far * 20], P = M.proj(cam.hw, cam.hh, cam.ox, cam.oy, n, f, cam.flat);
    for (let i = 0; i < 4; i++) { const v = i * 4; P[v] = P[v] / kx + P[v + 3] * (1 / kx - 1); P[v + 1] = P[v + 1] / ky + P[v + 3] * (1 / ky - 1); } return { cam, w, h, dot, VP: M.mul(P, cam.V), px: h / 2 * P[5] };
  },
  // metres in one CSS pixel at a place, and how far in front of the camera that is
  metresAt(E, p) { const z = -M.point(E.cam.V, p)[2]; return { z, size: (E.cam.flat ? 1 : Math.max(z, 1e-9)) * E.dot / E.px }; },
  // One layer: colour and depth at one size. The layer is laid over the picture whole, so nothing in it touches the picture beneath.
  layerFor(w, h, L, hard = false) {
    const { g, gl } = this; if (L && L.g === g && L.w === w && L.h === h) return L; this.dropLayer(L); const ms = hard ? 0 : g.ms8, t = g.tex2(w, h, gl.RGBA8, 0, 0, null, hard ? gl.NEAREST : gl.LINEAR), d = g.rb(w, h, gl.DEPTH_COMPONENT24, ms, 4), r = g.rb(w, h, gl.RGBA8, ms, 4), draw = g.fbo([r], d), out = g.fbo([t]); return { g, w, h, t, draw, out, held: [t, d, r, draw, out], key: '', shape: '' };
  },
  dropLayer(L) { if (L && L.g === this.g) this.g.free(...L.held); },
  // the programs for all that is laid over the picture now
  inkFor() {
    const marks = [...this.overlay.items.values()].filter(i => i.visible), tags = [...this.sprites.items.values()].filter(i => i.visible), motes = this.traced && this.particles.items.size ? this.particles.shown().length : 0, laid = this.particles.shown(true).length, two = this.scene2d.any || laid > 0;
    const many = !!this.flat && this.flat.batches.length > 0, more = k => many ? [k, k + 'I'] : [k];
    return [two && 'flat2', ...(two ? this.scene2d.more : []), marks.length && 'over', tags.length && 'sprite', (motes || laid) && 'mote', (motes || laid || two && this.scene2d.tests || [...marks, ...tags].some(i => i.depth !== 'always')) && more('shadow'), marks.some(i => i.outline) && more('mask'), marks.some(i => i.outline) && 'around'].flat().filter(Boolean);
  },
  drawOverlay() {
    const { g, gl, m, canvas: c, overlay, sprites } = this, W = c.width, H = c.height; for (const s of [overlay, sprites, this.particles, this.scene2d]) for (const k of s.old.splice(0)) if (k.g === g) g.free(...k.held);
    const marks = [...overlay.items.values()].filter(i => i.visible), tags = this.sprites.items.size ? [...sprites.items.values()].filter(i => i.visible) : [], motes = this.traced && this.particles.items.size ? this.particles.shown() : [], laid = this.particles.shown(true), two = this.scene2d.any || laid.length > 0; if (!marks.length && !tags.length && !motes.length && !two || !m) { this.overDirty = false; return; }
    if (!g.all(this.inkFor())) { this.overDirty = true; return; }
    const { cam, kx, ky, w } = this.sight(), cell = this.scene2d.cell, small = cell > 1 && (two || motes.length > 0), all = !small || marks.length || tags.length, lay = (L, E, shape, tags, marks, motes, two) => { const key = shape + ' ' + (this.stirred || 0) + ' ' + overlay.version + ' ' + sprites.version + ' ' + this.scene2d.version + ' ' + (motes.length || laid.length ? this.particles.version : '') + (this.scene2d.wantsLight && this.scene2d.lighting.scene ? [this.lightKey, this.world.rotation, this.options.exposure].join() : ''); if (key !== L.key) { this.fillLayer(L, E, tags, marks, shape, motes, this, two); L.key = key; } }, put = (L, box, crop) => { g.flat(null, W, H); if (crop) gl.viewport(...crop); this.over(); g.set(g.use('copy'), { uC: L.direct || L.t, uBox: [0, 0, ...box] }); g.tri(); if (crop) gl.viewport(0,0,W,H); gl.disable(gl.BLEND); };
    if (small) { const sw = Math.ceil(W / cell), sh = Math.ceil(H / cell), L = this.small = this.layerFor(sw, sh, this.small, true), E = this.eyeFor(cam, sw, sh, sw / w); lay(L, E, this.geometry + ' ' + E.VP.join(), [], [], motes, two); put(L, [kx, ky]); } else if (this.small) { this.dropLayer(this.small); this.small = null; } // the art's own size, and then each dot of it is a square
    if (all) { const E = this.eyeFor(cam, W, H, W / w, kx, ky), crop = !tags.length && !two && !motes.length && marks.length && onlyOutlines(marks) && this.cropOutlines(E, marks), L = this.layer = this.layerFor(E.w, E.h, this.layer); lay(L, E, this.geometry + ' ' + E.VP.join(), tags, marks, small ? [] : motes, two && !small); put(L, [1, 1], crop); }
    this.overDirty = false;
  },
  over() { const { gl } = this; gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); },
  // Everything on the layer: the depth of the model first where it is wanted, then outlines, flat things (82), labels from the back, and marks in their own order.
  fillLayer(L, E, tags, marks, shape, motes = [], from = this, two = false) {
    this.bend(); const { g, gl, m, flat } = this, { w, h, VP } = E; gl.bindFramebuffer(gl.FRAMEBUFFER, L.draw); gl.viewport(0, 0, w, h); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.colorMask(true, true, true, true); gl.clearColor(0, 0, 0, 0);
    if (L.shape !== shape && (motes.length || two && (this.scene2d.tests || this.particles.shown(true).length) || [...tags, ...marks].some(i => i.depth !== 'always'))) { L.shape = shape; gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.colorMask(false, false, false, false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1); const seen = { uVP: VP, uMat: m.mat, uTexC: m.colours, uTexN: m.sizes, uSeed: 0 }; g.set(g.use('shadow'), seen); gl.bindVertexArray(m.vao); if (flat.solidCount) gl.drawElements(gl.TRIANGLES, flat.solidCount, gl.UNSIGNED_INT, 0); const many = this.readyCopies(); if (many.length) { g.set(g.use('shadowI'), seen); this.drawCopies(many, edgesOf(VP), null, b => !b.clear); } gl.disable(gl.POLYGON_OFFSET_FILL); gl.colorMask(true, true, true, true); } // glass hides nothing
    gl.depthMask(false); const round = marks.filter(i => i.outline), lined = round.length && this.outlines(L, E, round);
    L.direct = null;
    if (lined && !tags.length && !two && !motes.length && onlyOutlines(marks)) {
      L.direct = L.edges.t[2]; gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); return;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, L.draw); gl.clear(gl.COLOR_BUFFER_BIT); this.over(); if (lined) { gl.disable(gl.DEPTH_TEST); g.set(g.use('copy'), { uC: L.edges.t[2], uBox: [0, 0, 1, 1] }); g.tri(); }
    if (two) this.draw2d(E, from); if (motes.length) this.layMotes(E, motes, from); if (tags.length) this.drawSprites(E, tags); for (const it of marks) this.drawMark(E, it); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); this.settleLayer(L, L.out);
  },
  settleLayer(L, to) { const { gl } = this; gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, L.draw); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to); gl.blitFramebuffer(0, 0, L.w, L.h, 0, 0, L.w, L.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); },
  // how a thing is drawn against the model: [compare, strength] for each go
  goes(it) { const { gl } = this; return it.depth === 'always' ? [[0, 1]] : it.depth === 'dim' ? [[gl.GREATER, it.dim], [gl.LEQUAL, 1]] : [[gl.LEQUAL, 1]]; },
  compare(f) { const { gl } = this; if (f) { gl.enable(gl.DEPTH_TEST); gl.depthFunc(f); } else gl.disable(gl.DEPTH_TEST); },
  drawMark(E, it) {
    const { g, gl } = this, card = this.markOnCard(it); if (!card.sets.size) return; const { cam, dot } = E; let W = it.matrix, grow = 1; if (it.keepSize || it.faceCamera) { const B = W || M.id(), at = [B[12], B[13], B[14]], k = it.keepSize ? this.metresAt(E, at) : { z: 1, size: 1 }; if (it.keepSize && !cam.flat && k.z <= 0) return; W = [...B]; for (let i = 0; i < 3; i++) { const l = Math.hypot(B[i * 4], B[i * 4 + 1], B[i * 4 + 2]); for (let j = 0; j < 3; j++) W[i * 4 + j] = (it.faceCamera ? cam.m[i * 4 + j] * l : B[i * 4 + j]) * k.size; } }
    if (W) grow = Math.max(...[0, 4, 8].map(i => Math.hypot(W[i], W[i + 1], W[i + 2]))); const q = g.use('over'), SHAPES = ['round', 'ring', 'square'], near = it.depth === 'always' ? 0 : cam.flat ? 2e-4 : 2e-3; g.set(q, { uVP: W ? M.mul(E.VP, W) : E.VP, uHalf: [E.w / 2, E.h / 2], uNear: near, uDot: dot });
    for (const [f, k] of this.goes(it)) { this.compare(f); for (const edge of it.edge ? [it.edgeWidth * dot, 0] : [0]) { const c = edge ? it.edge : it.colour; for (const s of card.sets.values()) {
      if (edge && !s.kind) continue; const half = it.width * dot / 2 + edge, metres = s.metres || it.units === 'world'; g.set(q, { uCol: [c[0], c[1], c[2], c[3] * k * (edge ? it.colour[3] : 1)], uPlain: !!edge, uKind: s.kind === 1 && it.round ? 3 : s.kind, uShape: s.shape ?? SHAPES.indexOf(it.shape), uWide: half, uMore: s.middle ? half : edge, uPx: s.kind === 2 && metres ? E.px * grow : 0 });
      gl.bindVertexArray(s.vao); gl.vertexAttrib1f(4, it.size); gl.vertexAttrib4f(2, 1, 1, 1, 1); gl.vertexAttrib4f(3, 1, 1, 1, 1); if (s.kind) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, s.n); else gl.drawArrays(gl.TRIANGLES, 0, s.n);
    } } } gl.bindVertexArray(null);
  },
  // Give the card what has changed. Lists that keep their kind keep their buffer, so a mark can be sent again every frame.
  markOnCard(it) {
    const { g, gl } = this, KEYS = ['triangles', 'discs', 'lines', 'paths', 'rings', 'points']; let card = it.card; if (!card || card.g !== g) { card = it.card = { g, held: [], sets: new Map }; it.fresh = null; } if (it.fresh && !it.fresh.size) return card;
    const next = new Map; for (const key of KEYS) { if (it.fresh && !it.fresh.has(key)) { for (const [k, s] of card.sets) if (s.key.split(' ')[0] === key) next.set(k, s); continue; } if (!it[key]) continue; for (const s of setsOf(it, key)) { const was = card.sets.get(s.key), same = was && was.kind === s.kind && !!was.colour === !!s.colour && !!was.size === !!s.size; if (same) { s.vao = was.vao; s.buffer = was.buffer; } else { s.vao = g.hold('VertexArray', gl.createVertexArray(), 0); s.buffer = g.hold('Buffer', gl.createBuffer(), 0); }
      gl.bindVertexArray(same ? null : s.vao); gl.bindBuffer(gl.ARRAY_BUFFER, s.buffer); gl.bufferData(gl.ARRAY_BUFFER, s.data, gl.DYNAMIC_DRAW); const h = g.held.get(s.buffer); if (h) { g.bytes += s.data.byteLength - h.bytes; h.bytes = s.data.byteLength; }
      if (!same) { const size = s.kind === 0 || s.kind === 2 ? 3 : 6, all = (size + (s.size ? 1 : 0) + (s.colour ? size === 6 ? 8 : 4 : 0)) * 4, put = (i, n, at) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, all, at * 4); gl.vertexAttribDivisor(i, s.kind ? 1 : 0); }; put(0, 3, 0); if (size === 6) put(1, 3, 3); if (s.size) put(4, 1, 3); const at = size + (s.size ? 1 : 0); if (s.colour) { put(2, 4, at); if (size === 6) put(3, 4, at + 4); } gl.bindVertexArray(null); }
      s.data = null; next.set(s.key, s); } }
    for (const [k, s] of card.sets) if (!next.has(k) || next.get(k).vao !== s.vao) g.free(s.vao, s.buffer); card.sets = next; card.held = [...next.values()].flatMap(s => [s.vao, s.buffer]); it.fresh = new Set; return card;
  },
  // Outlines round nodes. Each asks for the shape of its nodes, then how far every dot near it is from that shape.
  outlineArea(E, list) {
    const { flat } = this, { w, h, dot } = E, N = flat.model.nodes, result = [];
    for (const it of list) {
      const under = new Set; for (const t of it.outline) { const i = typeof t === 'number' ? t : N.findIndex(n => n.name === t); if (N[i] && !N[i].gone) for (const k of flat.under(i)) under.add(k); } const mine = flat.items.filter(o => !o.hidden && under.has(o.node)); if (!mine.length) continue;
      const wide = Math.min(it.width * dot, 24), pad = Math.ceil(wide) + 2, box = [w, h, 0, 0]; let whole = false; for (const o of mine) for (let i = 0; i < 8; i++) { const [x, y, z] = [i & 1 ? o.hi[0] : o.lo[0], i & 2 ? o.hi[1] : o.lo[1], i & 4 ? o.hi[2] : o.lo[2]], P = E.VP, W = P[3] * x + P[7] * y + P[11] * z + P[15]; if (W <= 1e-6) { whole = true; break; } const X = ((P[0] * x + P[4] * y + P[8] * z + P[12]) / W + 1) / 2 * w, Y = ((P[1] * x + P[5] * y + P[9] * z + P[13]) / W + 1) / 2 * h; box[0] = Math.min(box[0], X); box[1] = Math.min(box[1], Y); box[2] = Math.max(box[2], X); box[3] = Math.max(box[3], Y); }
      const x0 = whole ? 0 : clamp(Math.floor(box[0]) - pad, 0, w), y0 = whole ? 0 : clamp(Math.floor(box[1]) - pad, 0, h), x1 = whole ? w : clamp(Math.ceil(box[2]) + pad, 0, w), y1 = whole ? h : clamp(Math.ceil(box[3]) + pad, 0, h); if (x1 <= x0 || y1 <= y0) continue; result.push({ it, mine, wide, pad, x0, y0, x1, y1 });
    } return result;
  },
  // A small selection needs only a small layer. Keep one texel per screen pixel and room for both passes at the edges.
  // The fixed size lets the layer follow a turning view without reallocating it at every frame.
  cropOutlines(E, marks) {
    const boxes = this.outlineArea(E, marks); if (!boxes.length) return;
    const W = E.w, H = E.h, w = Math.ceil(W / 3), h = Math.ceil(H / 2);
    let l = W, b = H, r = 0, t = 0;
    for (const a of boxes) { l = Math.min(l, a.x0 - a.pad); b = Math.min(b, a.y0 - a.pad); r = Math.max(r, a.x1 + a.pad); t = Math.max(t, a.y1 + a.pad); }
    if (r - l > w || t - b > h) return;
    const x = clamp(Math.floor((l + r - w) / 2), 0, W - w), y = clamp(Math.floor((b + t - h) / 2), 0, H - h), P = E.VP.slice();
    for (let i = 0; i < 16; i += 4) { P[i] = (P[i] * W + (W - 2 * x - w) * P[i + 3]) / w; P[i + 1] = (P[i + 1] * H + (H - 2 * y - h) * P[i + 3]) / h; }
    E.VP = P; E.w = w; E.h = h; return [x, y, w, h];
  },
  outlines(L, E, list) {
    const { g, gl, m } = this, { w, h } = E; let any = false; if (!L.edges) { const t = [0, 1, 2].map(() => g.tex2(w, h, gl.RGBA8, 0, 0, null, gl.LINEAR)), fb = t.map(x => g.fbo([x])); L.edges = { t, fb }; L.held.push(...t, ...fb); }
    const [shapeT, rowT] = L.edges.t, [shapeF, rowF, outF] = L.edges.fb; gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, outF); gl.clear(gl.COLOR_BUFFER_BIT);
    for (const { it, mine, wide, pad, x0, y0, x1, y1 } of this.outlineArea(E, list)) {
      any = true;
      gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, L.draw); gl.clear(gl.COLOR_BUFFER_BIT); const wear = { uVP: E.VP, uMat: m.mat, uTexC: m.colours, uTexN: m.sizes }, plain = mine.filter(o => !o.batch), cards = mine.length > plain.length ? this.readyCopies() : [], shapes = () => { if (plain.length) { g.set(g.use('mask'), wear); gl.bindVertexArray(m.vao); for (const o of plain) gl.drawElements(gl.TRIANGLES, o.count, gl.UNSIGNED_INT, o.i * 4); } if (cards.length) { g.set(g.use('maskI'), wear); for (const o of mine) if (o.batch) this.drawOwn(cards.find(x => x.b === o.batch), o); } };
      gl.colorMask(true, false, false, false); this.compare(0); shapes(); if (it.depth !== 'always') { gl.colorMask(false, true, false, false); this.compare(gl.LEQUAL); shapes(); } gl.colorMask(true, true, true, true); gl.disable(gl.DEPTH_TEST); this.settleLayer(L, shapeF);
      const q = g.use('around'); g.set(q, { uWide: wide, uDim: it.depth === 'always' ? 1 : it.depth === 'dim' ? it.dim : 0, uCol: it.colour }); gl.enable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, rowF); g.set(q, { uC: shapeT, uDown: false }); gl.scissor(x0, Math.max(0, y0 - pad), x1 - x0, Math.min(h, y1 + pad) - Math.max(0, y0 - pad)); g.tri(); gl.bindFramebuffer(gl.FRAMEBUFFER, outF); gl.scissor(x0, y0, x1 - x0, y1 - y0); this.over(); g.set(q, { uC: rowT, uDown: true }); g.tri(); gl.disable(gl.SCISSOR_TEST);
    } gl.disable(gl.BLEND); return any;
  }
});

// ---- the mixer. Every sound goes to a bus, a bus goes to another or to the way out, and nothing is made for what a bus does not use.
// The settings are plain data and are kept here whether or not there is any sound to be had, so a mix can be set before the first tap.

const fit = (v, lo, hi, or) => v == null || !Number.isFinite(+v) ? or : Math.min(hi, Math.max(lo, +v)), loudness = db => 10 ** (db / 20), copyOf = v => JSON.parse(JSON.stringify(v));
/** The order a bus's parts come in, and how each is made and set. Set with null, a part leaves the sound as it was. */
const MIX_PARTS = {
  echo: {
    make(a) { const d = a.createDelay(4), back = a.createGain(), tone = a.createBiquadFilter(); d.connect(tone); tone.connect(back); back.connect(d); return { first: d, last: tone, back }; },
    set(p, s, to) { to(p.first.delayTime, fit(s?.time, .001, 4, .3)); to(p.back.gain, s ? fit(s.again, 0, .95, .4) : 0); to(p.last.frequency, fit(s?.tone, 20, 20000, 4000)); }
  },
  reverb: { // a room is noise that dies away: 60 dB down by the end
    make(a) { const n = a.createConvolver(); return { first: n, last: n, of: '' }; },
    set(p, s, to, a) {
      const long = fit(s?.seconds, .05, 10, 1.8), tone = fit(s?.tone, 100, 20000, 5000), of = long + ' ' + tone; if (p.of === of) return; p.of = of; const n = Math.ceil(long * a.sampleRate), b = a.createBuffer(2, n, a.sampleRate), k = 1 - Math.exp(-2 * Math.PI * tone / a.sampleRate), any = seeded(7);
      for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let last = 0; for (let i = 0; i < n; i++) d[i] = last += ((any() * 2 - 1) * Math.exp(-6.9 * i / n) - last) * k; } p.first.buffer = b;
    }
  },
  filter: {
    make(a) { const n = a.createBiquadFilter(); return { first: n, last: n }; },
    set({ first: n }, s, to) { const high = (s ? s.type : n.type) === 'highpass'; n.type = high ? 'highpass' : 'lowpass'; to(n.frequency, fit(s?.frequency, 10, 22000, high ? 10 : 22000)); to(n.Q, fit(s?.q, 0, 30, 0)); }
  },
  eq: {
    make(a) { const all = ['lowshelf', 'peaking', 'highshelf'].map((type, i) => { const n = a.createBiquadFilter(); n.type = type; n.frequency.value = [200, 1200, 5000][i]; n.gain.value = 0; return n; }); all[0].connect(all[1]); all[1].connect(all[2]); return { first: all[0], last: all[2], all }; },
    set(p, s, to) { ['low', 'middle', 'high'].forEach((k, i) => to(p.all[i].gain, fit(s?.[k], -40, 24, 0))); }
  },
  compressor: {
    make(a) { const n = a.createDynamicsCompressor(); return { first: n, last: n }; },
    set({ first: n }, s, to) { to(n.threshold, s ? fit(s.threshold, -100, 0, -24) : 0); to(n.ratio, s ? fit(s.ratio, 1, 20, 4) : 1); to(n.knee, s ? fit(s.knee, 0, 40, 12) : 0); to(n.attack, fit(s?.attack, 0, 1, .005)); to(n.release, fit(s?.release, .01, 1, .2)); }
  }
}, BUS_KEYS = ['to', 'most', 'sends', 'duck', ...Object.keys(MIX_PARTS)];
/** Numbers that look random and come out the same each time from the same seed. */
function seeded(seed) { let s = seed >>> 0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

class Mixer {
  constructor(levels, volume, limiter) { Object.assign(this, { levels, volume, limiter, muted: false, sets: {}, shots: {}, shot: null, buses: {}, audio: null, main: null, meters: {} }); }
  names(...more) { return new Set([this.levels, this.sets, ...more].flatMap(o => Object.keys(o || {}))); }
  open(audio) { this.audio = audio; this.main = audio.createGain(); this.main.gain.value = this.loud(); this.limit(this.limiter); for (const n of this.names()) this.bus(n); }
  loud() { return this.muted ? 0 : this.volume; }
  /** The limiter only touches what is within a decibel or two of too loud. A browser's compressor makes everything louder to make up for itself, so that is taken off again. */
  limit(on) {
    this.limiter = !!on; if (!this.main) return; const { audio: a, main: m } = this; m.disconnect(); if (this.edge) this.edge.forEach(n => n.disconnect()); this.edge = null; let end = m;
    if (on && a.createDynamicsCompressor) { const c = a.createDynamicsCompressor(), g = a.createGain(), at = -1.5, ratio = 20; Object.entries({ threshold: at, knee: 0, ratio, attack: .001, release: .1 }).forEach(([k, v]) => { c[k].value = v; }); g.gain.value = loudness(.6 * (at - at / ratio)); m.connect(c); c.connect(g); this.edge = [c, g]; end = g; }
    end.connect(a.destination); this.end = end; if (this.meters.all) end.connect(this.meters.all);
  }
  /** What a bus is set to now: its own settings with the snapshot's laid over them. A snapshot's volume goes on top of the player's own, so it never undoes a volume slider. */
  now(name) {
    const own = this.sets[name] || {}, s = this.shot !== null && this.shots[this.shot][name], all = { ...own, volume: this.levels[name] ?? 1 };
    for (const [k, v] of Object.entries(s || {})) all[k] = k === 'volume' ? all.volume * fit(v, 0, 16, 1) : v && typeof v === 'object' ? { ...own[k], ...v } : v; return all;
  }
  /** The bus of that name, made if it has to be. */
  bus(name) { if (this.buses[name]) return this.buses[name]; this.levels[name] ??= 1; const n = this.audio.createGain(), b = this.buses[name] = { name, in: n, vol: n, parts: {}, sends: {}, to: null, duck: null, ducked: false }; n.gain.value = this.now(name).volume; this.tune(name, 0, true); return b; }
  /** Brings what is heard into line with the settings, over that many seconds. */
  tune(name, seconds = .02, fresh = false) {
    if (!this.audio) return; const b = this.bus(name), s = this.now(name), a = this.audio, blend = seconds > .1, slide = (p, v) => { if (seconds) this.glide(p, v, seconds); else p.value = v; }; let changed = fresh;
    for (const k in MIX_PARTS) {
      const P = MIX_PARTS[k], p = b.parts[k]; if (s[k] && !p) { const q = b.parts[k] = P.make(a); P.set(q, blend ? null : s[k], (n, v) => { n.value = v; }, a); if (blend) P.set(q, s[k], slide, a); changed = true; } // it comes in from doing nothing
      else if (!s[k] && p && !blend) { for (const n of [p.first, p.last, p.back, ...(p.all || [])]) if (n) n.disconnect(); delete b.parts[k]; changed = true; } else if (p) P.set(p, s[k] || null, slide, a);
    }
    const list = Object.keys(MIX_PARTS).map(k => b.parts[k]).filter(Boolean), sends = s.sends || {}, to = s.to || null; if (list.length && b.vol === b.in) { b.vol = a.createGain(); b.vol.gain.value = b.in.gain.value; b.in.gain.cancelScheduledValues(0); b.in.gain.value = 1; }
    if (s.duck && !b.duck) { b.duck = a.createGain(); changed = true; } if (to !== b.to) { b.to = to; changed = true; }
    for (const k of new Set([...Object.keys(sends), ...Object.keys(b.sends)])) { const v = fit(sends[k], 0, 4, 0); if (!b.sends[k]) { if (!v) continue; b.sends[k] = a.createGain(); b.sends[k].gain.value = 0; b.sends[k].connect(this.bus(k).in); changed = true; } slide(b.sends[k].gain, v); }
    if (!fresh) slide(b.vol.gain, s.volume); if (!changed) return;
    for (const n of [b.in, b.vol, b.duck, ...list.map(p => p.last)]) if (n) n.disconnect(); let end = b.in; for (const p of list) { if (p.back) p.last.connect(p.back); end.connect(p.first); end = p.last; } if (end !== b.vol) end.connect(b.vol); end = b.vol; if (b.duck) { end.connect(b.duck); end = b.duck; }
    b.end = end; end.connect(to ? this.bus(to).in : this.main); for (const k in b.sends) end.connect(b.sends[k]); if (this.meters[name]) end.connect(this.meters[name]);
  }
  /** From where it is to a new value, whatever it was on its way to: quick changes settle, slow ones go in a straight line. */
  glide(p, v, seconds) { const t = this.audio.currentTime, now = p.value; p.cancelScheduledValues(t); p.setValueAtTime(now, t); if (seconds <= .1) p.setTargetAtTime(v, t, seconds); else p.linearRampToValueAtTime(v, t + seconds); }
  /** Changes a bus. What is not named stays as it was, and null takes a thing away. */
  change(name, { volume, ...rest } = {}) {
    const was = this.sets[name], next = { ...was }; for (const [k, v] of Object.entries(rest)) { if (!BUS_KEYS.includes(k)) throw unsure(`A bus has no "${k}". It has volume, ${BUS_KEYS.join(', ')}.`); if (v == null || v === false) delete next[k]; else next[k] = copyOf(v); }
    this.sets[name] = next; if (this.loops(name)) { if (was) this.sets[name] = was; else delete this.sets[name]; throw unsure(`${name} would end up feeding itself.`); }
    this.levels[name] = volume === undefined ? this.levels[name] ?? 1 : fit(volume, 0, Infinity, 0); this.tune(name);
  }
  feeds(name) { return [this.sets, ...Object.values(this.shots)].flatMap(q => { const s = q[name]; return s ? [s.to, ...Object.keys(s.sends || {})] : []; }).filter(Boolean); }
  loops(name) { const seen = new Set, go = n => this.feeds(n).some(m => m === name || !seen.has(m) && (seen.add(m), go(m))); return go(name); }
  /** Keeps a snapshot, { bus: settings }: only what is different. */
  keep(name, buses) {
    for (const s of Object.values(buses)) for (const k of Object.keys(s)) if (k !== 'volume' && !BUS_KEYS.includes(k)) throw unsure(`A bus has no "${k}".`);
    const was = this.shots[name]; this.shots[name] = copyOf(buses); const bad = Object.keys(buses).find(n => this.loops(n)); if (bad) { if (was) this.shots[name] = was; else delete this.shots[name]; throw unsure(`${bad} would end up feeding itself.`); } if (this.shot === name) this.blend(name, .02);
  }
  /** Goes over to a snapshot, or with null back to the plain settings. */
  blend(shot, seconds) { if (shot !== null && !this.shots[shot]) throw unsure(`There is no snapshot called ${shot}.`); this.shot = shot; for (const n of this.names(shot === null ? null : this.shots[shot])) this.tune(n, Math.max(.02, seconds)); }
  /** Which buses have something to be heard in them. They, and those they lead to, are what others turn down for. */
  heard(names) {
    const on = new Set; for (let n of names) while (n && !on.has(n)) { on.add(n); n = this.buses[n]?.to; }
    for (const b of Object.values(this.buses)) if (b.duck) { const d = this.now(b.name).duck, want = !!d && [d.under].flat().some(n => on.has(n)); if (want === b.ducked) continue; b.ducked = want; b.duck.gain.setTargetAtTime(want ? fit(d.level, 0, 1, .3) : 1, this.audio.currentTime, Math.max(.001, (want ? fit(d.attack, 0, 10, .1) : fit(d?.release, 0, 10, .6)) / 3)); }
  }
  /** How loud a bus is at this moment, from 0 up: { peak, rms }. It is only listened to from the first time it is asked about. */
  level(name) {
    const a = this.audio, b = name === 'all' ? this : this.buses[name]; if (!a || !b) return { peak: 0, rms: 0 }; let m = this.meters[name]; if (!m) { m = this.meters[name] = a.createAnalyser(); m.fftSize = 1024; m.dots = new Float32Array(1024); b.end.connect(m); }
    m.getFloatTimeDomainData(m.dots); let peak = 0, sum = 0; for (const v of m.dots) { peak = Math.max(peak, Math.abs(v)); sum += v * v; } return { peak, rms: Math.sqrt(sum / 1024) };
  }
  save() { const buses = {}; for (const n of this.names()) buses[n] = { volume: this.levels[n] ?? 1, ...this.sets[n] }; return copyOf({ fuseMix: 1, volume: this.volume, limiter: this.limiter, buses, snapshots: this.shots }); }
  /** Puts a saved mix in place of this one. Buses it does not name go back to plain, and if any of it is wrong nothing changes. */
  load(d) {
    if (!d || d.fuseMix !== 1 || !d.buses || typeof d.buses !== 'object') throw unsure('That is not a saved mix this version can read.'); const test = new Mixer({}, 1, true); for (const [n, s] of Object.entries(d.buses)) test.change(n, s); for (const [n, s] of Object.entries(d.snapshots || {})) test.keep(n, s);
    for (const n of Object.keys(this.levels)) this.levels[n] = test.levels[n] ?? 1; Object.assign(this.levels, test.levels); this.sets = test.sets; this.shots = test.shots; this.shot = null; this.volume = fit(d.volume, 0, Infinity, 1); for (const n of this.names()) this.tune(n); if (this.main) this.glide(this.main.gain, this.loud(), .02); this.limit(d.limiter !== false);
  }
}

// ---- long sounds, played as they arrive. Opened whole, a stereo minute takes about 23 MB however small its file is; this way it is a few seconds' worth.
// The browser's own player does the work and leads into the mixer. It starts and loops to within a few hundredths of a second, not to the dot.

class SoundStream {
  /** source: an address, a File or Blob, or bytes. It begins to fetch at once, and start() plays it. */
  constructor(audio, source) {
    Object.assign(this, { audio, loop: false, rate: 1, out: null, why: '', over: false, held: false, going: false, now: 0, timer: 0 }); this.made = typeof source !== 'string'; this.url = this.made ? URL.createObjectURL(source instanceof Blob ? source : new Blob([source])) : source; this.decks = [this.deck()];
  }
  deck() {
    const el = new globalThis.Audio, { audio } = this; if (!/^(blob|data):/.test(this.url)) el.crossOrigin = 'anonymous'; el.preload = 'auto'; el.preservesPitch = false; el.loop = this.loop === true; el.src = this.url; const node = audio.createMediaElementSource(el), gain = audio.createGain(), d = { el, node, gain }; gain.gain.value = this.decks ? 0 : 1; node.connect(gain); if (this.out) gain.connect(this.out);
    d.ready = new Promise(k => { for (const type of ['canplay', 'suspend']) el.addEventListener(type, () => k(!el.error), { once: true }); el.addEventListener('error', () => { this.why = `${(el.error && el.error.message) || 'it did not open'}${/^https?:/.test(this.url) && globalThis.location && new URL(this.url).origin !== globalThis.location.origin ? '. It is on another site, which has to allow its sounds to be used here (CORS)' : ''}`; k(false); }, { once: true }); });
    el.addEventListener('ended', () => { if (this.over || d !== this.decks[this.now]) return; if (Array.isArray(this.loop)) this.turn(); else { this.end(); this.done(); } }); return d;
  }
  get el() { return this.decks[this.now].el; }
  get time() { return this.el.currentTime; }
  start(out, { loop, rate, done, failed, at = 0 }) { Object.assign(this, { out, loop, rate, done, failed }); const d = this.decks[0]; d.el.loop = loop === true; d.gain.connect(out); if (at) d.el.currentTime = at; this.going = true; this.go(); d.ready.then(ok => { if (this.over) return; if (!ok) { failed(this.why); return; } if (!Array.isArray(loop)) return; const e = this.deck(); this.decks.push(e); e.el.currentTime = loop[0]; }); }
  /** Plays, or tries again after the first tap. */
  go() { if (this.over || this.held || !this.going) return; const { el } = this; el.playbackRate = this.rate; const p = el.play(); if (p) p.catch(() => {}); /* no tap yet, or stopped at once: it is asked again */ this.watch(); }
  hold(on) { this.held = on; if (on) { clearTimeout(this.timer); for (const d of this.decks) d.el.pause(); } else this.go(); }
  /** Loops with an intro: near the end of the part that goes round, the other player starts from its beginning and takes over. */
  watch() { clearTimeout(this.timer); if (!Array.isArray(this.loop) || this.over || this.held) return; const left = (this.loop[1] - this.el.currentTime) / this.rate; if (left <= .02 && this.decks[1]) { this.turn(); return; } this.timer = setTimeout(() => this.watch(), left > .3 ? Math.min(1000, left * 1000 - 200) : 8); }
  turn() {
    if (!this.decks[1]) { this.el.currentTime = this.loop[0]; this.go(); return; } const was = this.decks[this.now], d = this.decks[this.now = 1 - this.now], swap = () => { if (this.over) return; const t = this.audio.currentTime; was.gain.gain.setTargetAtTime(0, t, .008); d.gain.gain.setTargetAtTime(1, t, .008); setTimeout(() => { if (this.over || was === this.decks[this.now]) return; was.el.pause(); was.el.currentTime = this.loop[0]; }, 80); };
    d.el.addEventListener('playing', swap, { once: true }); this.go();
  }
  /** Lets go of the file and everything that was made for it. */
  end() { if (this.over) return; this.over = true; clearTimeout(this.timer); for (const { el, node, gain } of this.decks) { el.pause(); node.disconnect(); gain.disconnect(); el.removeAttribute('src'); el.load(); } if (this.made) URL.revokeObjectURL(this.url); }
}

// ---- sound that comes from somewhere: from a place or a node, heard by a listener that follows the camera, in groups that each have a volume.
//   const sound = FuseEngine.sound({ engine }); sound.add('hum', 'hum.ogg');
//   sound.play('hum', { node: 'Fridge', loop: true });          // then sound.update() once a frame
// Grown from Fuse Forge's play mode. Where there is no Web Audio every call still works, and nothing is heard.

/** How a sound at a place is heard: { gain, pan }. ear is { eye, right }. Full up to a quarter of the range or a metre, whichever is less, and nothing at `range`. */
function heardFrom(at, ear, range = 20) {
  const d = V.sub(at, ear.eye), far = V.len(d), near = Math.min(1, range / 4), k = far <= near ? 1 : Math.max(0, 1 - (far - near) / Math.max(1e-6, range - near));
  return { gain: k * k, pan: far < .01 ? 0 : clamp(V.dot(d, ear.right) / Math.max(far, near), -.8, .8) };
}
/** A camera, as engine.getCamera() gives it, as an ear. { eye, right } is let through. */
function earOf(c) {
  if (c.eye) return { eye: c.eye, right: c.right || [1, 0, 0], up: c.up || [0, 1, 0] };
  const m = c.matrix || (c.position ? M.look(c.position, c.target || [0, 0, 0], c.up) : M.id()); return { eye: [m[12], m[13], m[14]], right: V.norm([m[0], m[1], m[2]]), up: V.norm([m[4], m[5], m[6]]) };
}
/** Notes made on the spot, so there is no file to fetch. Each is [wave, from (Hz), to (Hz), starts at, lasts (seconds), loudness]. Gives a function that ends them at a time on the audio clock. */
function playNotes(audio, notes, { loop, out, done, from: begins = audio.currentTime }) {
  const all = notes.map(([wave, from, to, at, long, loud]) => {
    const o = audio.createOscillator(), g = audio.createGain(), t = begins + at; o.type = wave; o.frequency.setValueAtTime(from, t); if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + long);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + .006); o.connect(g); g.connect(out); o.start(t); if (loop) return o; // until it is stopped
    g.gain.setValueAtTime(loud, t + long * .6); g.gain.linearRampToValueAtTime(0, t + long); o.stop(t + long + .02); return o;
  });
  let left = all.length; for (const o of all) o.onended = () => { if (!--left) done(); }; return t => { for (const o of all) try { o.stop(t); } catch { /* over already */ } };
}
const TYPES = { webm: 'audio/webm; codecs=opus', opus: 'audio/ogg; codecs=opus', ogg: 'audio/ogg; codecs=vorbis', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', wav: 'audio/wav' }, LONG = 1 << 20, STREAMED = Symbol(), isPlain = kind => /wav|flac|riff/i.test(kind); // a file of over a megabyte is about a minute or more, and is streamed; one that is not squeezed is given eight times that
const span = (v, or, any) => Array.isArray(v) ? v[0] + (v[1] - v[0]) * any() : v ?? or; // a number, or [least, most]

FuseEngine.heardFrom = heardFrom;
/**
 * One game's sound. groups: the volume groups and how loud each begins. engine: lets a sound go with a node, and the ear with the camera.
 * page: where the first tap is listened for. context: an AudioContext of your own, or a function that makes one. most: how many may sound at once.
 * memory: megabytes of opened sound to keep, so what was not used lately is let go. loads: how many files are fetched and opened at once.
 * limiter: keeps many sounds at once from tearing. background: go on while the page is hidden. seed: makes the chances cues take the same each time.
 */
FuseEngine.sound = ({ engine = null, groups = {}, volume = 1, most = 48, page = typeof document === 'undefined' ? null : document, context, limiter = true, background = false, seed = Math.random() * 2 ** 32, memory = 128, loads = 4 } = {}) => {
  const G = typeof globalThis === 'undefined' ? {} : globalThis, Make = G.AudioContext || G.webkitAudioContext, make = typeof context === 'function' ? context : context ? () => context : Make ? () => new Make : null;
  const level = v => Math.max(0, Number.isFinite(+v) ? +v : 0), levels = { music: 1, effects: 1, ...groups }, mix = new Mixer(levels, level(volume), limiter), clips = new Map, live = new Set, problems = [], off = [], count = { taken: 0, refused: 0, late: 0, skipped: 0, released: 0 };
  let audio = null, music = null, space = null, over = false, held = false, hidden = false, tapped = false, ear = { eye: [0, 0, 0], right: [1, 0, 0] }, dead = !make, any = seeded(seed);
  const slide = (param, v, s = .03) => param.setTargetAtTime(v, audio.currentTime, s), quiet = p => { if (p && p.catch) p.catch(() => {}); }, problem = text => { if (!problems.includes(text)) problems.push(text); };
  function open() { // the way out is made the first time it is needed
    if (over || dead) return false; if (audio) return true;
    try { audio = make(); mix.open(audio); return true; } catch (e) { audio = null; dead = true; problem('This browser would not start its sound: ' + e.message); return false; }
  }
  const drawn = () => { const a = audio || context; return !!a && typeof a.startRendering === 'function'; }; // drawn to a buffer, not played: nobody has to tap for that
  const wake = () => { if (audio && !held && !hidden && !over && audio.state !== 'running' && !drawn()) quiet(audio.resume()); };
  const holds = () => { if (!audio) return; const on = held || hidden; for (const v of live) if (v.stream) v.stream.hold(on); if (on) quiet(audio.suspend()); else wake(); };
  // Browsers keep a page quiet until somebody has tapped it or pressed a key.
  const allowed = () => tapped || drawn() || !!(audio && audio.state === 'running') || !!(G.navigator && G.navigator.userActivation && G.navigator.userActivation.hasBeenActive);
  const tap = () => { tapped = true; if (open()) { wake(); for (const v of live) if (v.stream) v.stream.go(); } };
  if (page && page.addEventListener && !dead) {
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) { page.addEventListener(type, tap, { capture: true, passive: true }); off.push(() => page.removeEventListener(type, tap, { capture: true })); }
    if (!background) { const seen = () => { hidden = !!page.hidden; holds(); }; page.addEventListener('visibilitychange', seen); off.push(() => page.removeEventListener('visibilitychange', seen)); }
  }

  const canStream = () => !!(G.Audio && audio.createMediaElementSource), isLong = (size, kind) => size > (isPlain(kind) ? 8 : 1) * LONG;
  // Files are fetched and opened a few at a time: those a sound is waiting for first, then those asked for ahead, then those that can wait.
  const queue = []; let busy = 0;
  const next = () => { while (busy < loads && queue.length) { const i = queue.reduce((m, q, k) => q.c.soon > queue[m].c.soon ? k : m, 0), [q] = queue.splice(i, 1); busy++; q.go(); } }, place = c => new Promise(go => { queue.push({ c, go }); next(); });
  /** Of several files for the same sound, those this browser says it plays, best first. */
  const playable = list => { if (!G.Audio) return list; const el = new G.Audio, can = list.filter(s => { const t = typeof s === 'string' ? TYPES[s.split(/[?#]/)[0].split('.').pop().toLowerCase()] : s.type; return !t || el.canPlayType(t); }); return can.length ? can : list; };
  async function bytesOf(c, source) {
    let s = source, kind = c.name; if (s && typeof s.getChannelData === 'function') return s; const maybe = c.stream === undefined && canStream(), long = () => { c.source = source; c.stream = true; return STREAMED; };
    if (typeof s === 'string') { c.quit = G.AbortController ? new AbortController : null; const r = await fetch(s, c.quit ? { signal: c.quit.signal } : {}); if (!r.ok) throw Error('the file could not be fetched (' + r.status + ')'); kind = s.split('?')[0].slice(-5) + (r.headers?.get('content-type') || ''); if (maybe && isLong(+r.headers?.get('content-length'), kind)) { c.quit?.abort(); return long(); } s = await r.arrayBuffer(); } else if (s && typeof s.arrayBuffer === 'function') { kind = (s.name || '').slice(-5) + s.type; if (maybe && isLong(s.size, kind)) return long(); s = await s.arrayBuffer(); }
    if (maybe && isLong(s.byteLength, kind + String.fromCharCode(...new Uint8Array(s.buffer || s, s.byteOffset || 0, 4)))) { source = new Blob([s]); return long(); } const size = s.byteLength, b = await audio.decodeAudioData(ArrayBuffer.isView(s) ? s.buffer.slice(s.byteOffset, s.byteOffset + s.byteLength) : s.slice(0)); // it keeps the bytes it is given, so it gets a copy
    c.bytes = b.length * b.numberOfChannels * 4 || 0; c.size = size; c.used = ++clock; opened.add(c); return b;
  }
  const opened = new Set; let clock = 0; // those open now, and which was used last
  /** Lets go of what was used longest ago, never of what is sounding, until the rest fits. It is opened again if it is wanted. */
  function thin(keep) { let all = 0; for (const c of opened) all += c.bytes; if (all <= memory * 1048576) return; const now = new Set([...live].map(v => v.file)); for (const c of [...opened].sort((a, b) => a.used - b.used)) { if (all <= memory * 1048576) return; if (c === keep || c.kept || now.has(c)) continue; all -= c.bytes; c.bytes = 0; c.ready = null; opened.delete(c); count.released++; } }
  function decode(c, soon = 2) { // once for each sound, when it is first wanted. STREAMED: it is long, so it is not opened whole
    if (c.sheet) return decode(c.sheet, soon); if (!c.sorted) { c.sorted = true; if (Array.isArray(c.source)) { c.others = playable(c.source); c.source = c.others.shift(); } } if (c.stream && canStream()) return Promise.resolve(STREAMED); c.soon = Math.max(c.soon || 0, soon); if (c.ready) return c.ready;
    const mine = c.ready = (async () => {
      let why = ''; await place(c); try { for (const s of [c.source, ...c.others || []]) { if (over || c.gone) return null; try { const b = await bytesOf(c, s); c.source = c.stream ? c.source : s; c.others = null; return b; } catch (e) { why ||= e.message; } } if (!c.gone && !over) problem(`${c.name} could not be opened: ${why}`); return null; } finally { busy--; c.soon = 0; next(); }
    })(); mine.then(() => { if (!over) thin(c); }); return mine;
  }
  const streamFor = c => { const ahead = c.ahead; c.ahead = null; return ahead && !ahead.why ? ahead : new SoundStream(audio, c.source); };
  /** Where a sound is now: [x, y, z], null when what it came from has gone, undefined when it is not anywhere. */
  function whereIs(v) {
    if (v.node != null) { const f = engine && engine.flat; if (!f || !f.world) return null; if (v.index === undefined || v.model !== f.model) { v.model = f.model; v.index = typeof v.node === 'number' ? v.node : f.model.nodes.findIndex(n => n && n.name === v.node); } const m = f.world[v.index]; return m && !(f.model.nodes[v.index] || {}).gone ? [m[12], m[13], m[14]] : null; }
    const p = typeof v.at === 'function' ? v.at() : v.at; return p == null ? (typeof v.at === 'function' ? null : undefined) : p;
  }
  const dud = () => ({ get playing() { return false; }, get time() { return 0; }, stop() {}, volume() {}, move() {} });
  const hear = (p, v) => space ? space.hear(p, v, ear) : heardFrom(p, ear, v.range);
  const heardNow = () => { if (audio && !over) mix.heard([...live].filter(v => v.heard > .003 && !v.asleep).map(v => v.group)); };
  /** Changes how fast a voice goes, keeping count of where it is. */
  const pace = (v, times) => { if (v.stream || !v.source || v.ended || audio.currentTime < v.began) return; const at = placeIn(v), rate = v.pace * times; if (Math.abs(rate / v.rate - 1) < 1e-4) return; v.from0 = at; v.began = audio.currentTime; v.rate = rate; slide(v.source.playbackRate, rate, .02); };
  /** How far into its sound a voice is, going round with it. */
  function placeIn(v) { if (v.stream) return v.stream.time; let at = v.from0 + Math.max(0, audio.currentTime - v.began) * v.rate; const L = v.round; if (L && at >= L[1]) at = L[0] + (at - L[0]) % (L[1] - L[0]); return at; }
  /** Sets a voice's sound going, from a place in it. It can be let go again without ending the voice: see rest(). */
  function sounds(v, c, at = 0) {
    const mine = v.turn = {}, still = () => !v.ended && !over && v.turn === mine, done = () => { if (still()) v.done(); }; v.asleep = false; v.from0 = at; v.began = Math.max(audio.currentTime, v.when); v.round = null;
    if (c.notes) { v.halt = playNotes(audio, c.notes, { loop: v.loop, out: v.gain, done, from: v.began }); return; }
    decode(c).then(b => {
      if (!still()) return; if (!b) return v.done(); const now = audio.currentTime, p = c.part, begin = p ? p.start : 0, L = v.points; v.began = Math.max(now, v.when);
      if (b === STREAMED) { const s = v.stream = streamFor(c), go = () => { if (still()) s.start(v.gain, { loop: v.loop && (L || true), rate: v.rate, done, failed: m => { problem(`${c.name} could not be opened: ${m}`); done(); }, at }); }; v.halt = t => { v.stream = null; setTimeout(() => s.end(), Math.max(0, (t - audio.currentTime) * 1000 + 20)); }; if (held || hidden) s.held = true; if (v.when > now) setTimeout(go, (v.when - now) * 1000); else go(); return; }
      if (now - v.when > .05 && !at) { count.late++; if (now - v.when > c.late) { count.skipped++; return v.done(); } } const n = audio.createBufferSource(), long = p ? p.length : b.duration; n.buffer = b; n.playbackRate.value = v.rate; n.loop = v.loop; if (v.loop) { v.round = L || [0, long]; if (at >= v.round[1]) at = v.round[0] + (at - v.round[0]) % (v.round[1] - v.round[0]); if (L || p) { n.loopStart = begin + v.round[0]; n.loopEnd = begin + v.round[1]; } }
      v.from0 = at; n.connect(v.gain); v.source = n; n.onended = done; if (v.loop || !p) n.start(v.began, begin + at); else n.start(v.began, begin + at, long - at); v.halt = t => { try { n.stop(t); } catch { /* over already */ } };
    });
  }
  /** A loop nobody can hear lets go of its sound, and remembers where it would be by now. */
  function rest(v) { const at = placeIn(v), t = audio.currentTime; if (v.stream) v.round = v.points || (v.stream.el.duration > 0 ? [0, v.stream.el.duration] : null); v.turn = null; if (v.halt) v.halt(t + .1); v.halt = null; v.stream = null; v.source = null; v.asleep = true; v.from0 = at; v.began = t; }
  function begin(c, how, name, path = [c.name]) {
    const gain = audio.createGain(), placed = space && (how.at ?? how.node) != null, pan = !placed && audio.createStereoPanner ? audio.createStereoPanner() : null, loop = how.loop ?? c.loop, v = { clip: c.name, file: c.sheet || c, path, from: how.from ?? how.node ?? null, node: how.node ?? null, at: how.at, range: how.range ?? c.range ?? 20, loud: level(how.volume ?? 1), own: level(span(c.volume, 1, any)) * (how.own ?? 1), set: how.set ?? null, loop: !!loop, points: Array.isArray(loop) ? loop : Array.isArray(c.loop) ? c.loop : null, group: name, priority: +(how.priority ?? c.priority) || 0, rate: (how.rate > 0 ? how.rate : 1) * span(c.rate, 1, any), when: audio.currentTime + level(how.after), gain, pan, ended: false, halt: null, space: { ...c.space, ...how.space } }; v.pace = v.rate;
    const p = whereIs(v), h = p ? hear(p, v) : null, full = v.heard = p === null ? 0 : v.loud * v.own * (h ? h.gain : 1), to = mix.bus(name).in; if (how.fade > 0) { gain.gain.setValueAtTime(0, v.when); gain.gain.linearRampToValueAtTime(full, v.when + how.fade); v.fading = v.when + how.fade; } else gain.gain.value = full; if (placed) v.way = space.join(v, audio, to, h); else if (pan) { if (h) pan.pan.value = h.pan; gain.connect(pan); pan.connect(to); } else gain.connect(to);
    const leave = () => { gain.disconnect(); if (pan) pan.disconnect(); if (v.way) v.way(); };
    v.done = () => { v.ended = true; live.delete(v); leave(); if (v.stream) v.stream.end(); heardNow(); };
    v.stop = (fade = .03) => { if (v.ended) return; v.ended = true; live.delete(v); const t = audio.currentTime, end = t + Math.max(.005, fade), g = gain.gain, now = g.value; g.cancelScheduledValues(t); g.setValueAtTime(now, t); g.linearRampToValueAtTime(0, end); if (v.halt) v.halt(end); if (!drawn()) setTimeout(leave, (fade + 2) * 1000); heardNow(); };
    v.handle = { get playing() { return !v.ended; }, get time() { return v.ended ? 0 : placeIn(v); }, stop: v.stop, volume(x) { v.loud = level(x); if (!v.ended && whereIs(v) === undefined) { v.heard = v.loud * v.own; mix.glide(gain.gain, v.heard, .03); } }, move(at) { v.at = at; v.node = null; } };
    live.add(v); v.file.used = ++clock; if (h && !h.gain && v.loop) { v.from0 = 0; v.began = v.when; v.asleep = true; } else sounds(v, c); heardNow(); return v;
  }
  /** Finds room for one more, from the least important, then the quietest, then the oldest. False when everything there matters more. */
  function room(name, priority, path, set) {
    const all = [...live].filter(v => v !== music && !v.asleep), fits = (list, limit) => {
      if (!(limit >= 0) || new Set(list.map(v => v.set || v)).size < limit) return true; if (!limit) return false; const v = list.reduce((a, b) => b.priority < a.priority || b.priority === a.priority && b.heard < a.heard ? b : a); if (v.priority > priority) return false;
      for (const w of list) if (w === v || w.set && w.set === v.set) { count.taken++; w.stop(.02); all.splice(all.indexOf(w), 1); } return true; // sounds that were started together go together
    };
    const ok = path.every(n => fits(all.filter(v => v.path.includes(n) && !(set && v.set === set)), find(n)?.most)) && fits(all.filter(v => v.group === name), mix.now(name).most) && fits(all, most); if (!ok) count.refused++; return ok;
  }
  const find = name => clips.get(String(name)) || null;
  /** Which of its sounds a cue plays this time. shuffle never gives the same one twice running. */
  function choose(c) { const n = c.any.length; let i = c.last ?? -1; if (c.pick === 'turn') i = (i + 1) % n; else if (c.pick === 'random' || n < 2 || i < 0) i = Math.floor(any() * n); else i = (i + 1 + Math.floor(any() * (n - 1))) % n; c.last = i; return c.any[i]; }
  const inner = q => typeof q === 'string' ? { cue: q } : q;
  function start(name, how, path = []) {
    const c = find(name); if (!c) return null; if (path.includes(c.name) || path.length > 7) { problem(`${c.name} is made of itself.`); return dud(); } path = [...path, c.name]; const now = audio.currentTime + level(how.after);
    if (c.every && now - c.played < c.every) { count.refused++; return dud(); } const group = how.group ?? c.group ?? (path.length > 1 ? how.under : null) ?? 'effects';
    if (c.any || c.all) { // the one it is made of is told what this one has to say
      c.played = now; const set = how.set || {}, play = q => { q = inner(q); return start(q.cue, { ...how, under: group, loop: how.loop ?? c.loop, range: how.range ?? c.range, priority: how.priority ?? c.priority, after: level(how.after) + level(q.after), set, own: (how.own ?? 1) * level(span(c.volume, 1, any)) * level(span(q.volume, 1, any)), rate: (how.rate > 0 ? how.rate : 1) * span(c.rate, 1, any) * span(q.rate, 1, any) }, path) || dud(); };
      if (c.any) return play(choose(c)); const all = c.all.map(play); return { get playing() { return all.some(h => h.playing); }, get time() { return Math.max(...all.map(h => h.time)); }, stop: f => all.forEach(h => h.stop(f)), volume: x => all.forEach(h => h.volume(x)), move: at => all.forEach(h => h.move(at)) };
    }
    if (!room(group, +(how.priority ?? c.priority) || 0, path, how.set)) return dud(); c.played = now; return begin(c, how, group, path).handle;
  }
  const letGo = c => { if (c.ahead) { c.ahead.end(); c.ahead = null; } const w = c.sheet; if (w) { if (![...clips.values()].some(q => q !== c && q.sheet === w)) letGo(w); } else { c.gone = true; opened.delete(c); c.quit?.abort(); } };
  const api = {
    /** False where nothing can ever be heard. */
    get supported() { return !dead; },
    /** True while the browser is waiting for a tap or a key before it will make a sound: the time to show "Tap for sound". */
    get waiting() { return !dead && !over && !allowed(); },
    /** What went wrong, in plain sentences. */
    problems, volumes: levels,
    /**
     * Names a sound. source: an address, a list of them for the first this browser plays, a File or Blob, bytes, an AudioBuffer, { notes: [...] }, { any: [names] } for one of several, or { all: [names] } for several together. Nothing is fetched until it is wanted.
     * volume and rate: a number, or [least, most] for a different one each time. late: a sound that would start more than that many seconds late is left out. loop: true, or [from, to] in seconds, with what comes before heard once. stream: true plays it as it arrives, false opens it whole; long ones are streamed unless you say.
     */
    add(name, source, { volume: v = 1, rate, loop, stream, group: g, range, priority, most: m, every, pick, late, space: air } = {}) {
      if (!source) throw unsure(`${name} needs a sound: an address, a file, its bytes, or notes.`); const list = k => Array.isArray(source[k]) && source[k].length ? source[k] : null, was = find(name); if (was) letGo(was); if (Array.isArray(loop) && !(loop[1] > loop[0] && loop[0] >= 0)) throw unsure(`${name} has to loop from one time to a later one.`);
      clips.set(String(name), { name: String(name), source, notes: list('notes'), any: list('any'), all: list('all'), volume: Array.isArray(v) ? v : level(v), rate, loop, stream, group: g, range, priority, most: m, every, pick, late, space: air, played: -Infinity }); return api;
    },
    /** Many sounds in one file. sheet: { fuseSounds: 1, cues: { name: { start, length, loop, volume, ... } } }, with times in seconds. A cue can also be { any } or { all } of the others. */
    addSheet(source, sheet) {
      if (!sheet || sheet.fuseSounds !== 1 || !sheet.cues || typeof sheet.cues !== 'object') throw unsure('That is not a sheet of sounds this version can read.'); const whole = { name: typeof source === 'string' ? source : 'The sheet of sounds', source, stream: false }, cues = Object.entries(sheet.cues), parts = cues.filter(([, q]) => !q.any && !q.all).sort((a, b) => a[1].start - b[1].start);
      for (const [n, q] of parts) if (!(q.start >= 0 && q.length > 0)) throw unsure(`${n} needs a start and a length in the sheet.`); parts.forEach(([n, q], i) => { const next = parts[i + 1]; if (next && next[1].start >= q.start + q.length && next[1].start - q.start - q.length < .03) problem(`${n} and ${next[0]} are too close together in the sheet: leave a tenth of a second of quiet between them, or one may be heard in the other.`); });
      for (const [n, q] of cues) { api.add(n, q.any || q.all ? q : source, q); if (!q.any && !q.all) Object.assign(find(n), { sheet: whole, part: { start: q.start, length: q.length } }); } return api;
    },
    has: name => clips.has(String(name)),
    remove(name) { api.stop({ name }); if (music && music.path.includes(String(name))) api.music(null); const c = find(name); if (c) letGo(c); return clips.delete(String(name)); },
    /** Fetches and opens sounds ahead of time: the ones named, or all. A long one is only made ready to start. End with { idle: true } for those that can wait for all the others. */
    async load(...names) {
      const idle = typeof names.at(-1) === 'object' && names.pop().idle; if (!open()) return false; const get = async (c, deep = 0) => { if (!c || deep > 7) return false; if (c.notes) return true; const more = c.any || c.all; if (more) return (await Promise.all(more.map(q => get(find(inner(q).cue), deep + 1)))).every(Boolean); const b = await decode(c, idle ? 0 : 1); if (b !== STREAMED) return !!b; if (over) return false; const s = c.ahead ||= streamFor(c), ok = await s.decks[0].ready; if (!ok) problem(`${c.name} could not be opened: ${s.why}`); return ok; };
      return (await Promise.all((names.length ? names.map(find) : [...clips.values()]).map(c => get(c)))).every(Boolean);
    },
    /** The whole of a sound, opened, as an AudioBuffer, for players of your own such as Fuse Music. It is kept until you say false. Null if it cannot be opened. */
    async buffer(name, keep = true) { const f = find(name), c = f && (f.sheet || f); if (!c || c.notes || c.any || c.all) return null; c.kept = keep; if (!keep) return null; if (!open()) return null; if (c.stream !== false) { c.stream = false; c.ready = null; } return decode(c, 1); },
    /**
     * Starts a sound, and gives { playing, time, stop(fade), volume(v), move(at) }, or null when there is none of that name. at: [x, y, z] or a function that gives one.
     * node: a node of the engine's model. from: whose sound it is, for stop(). after: seconds to wait, to the dot. fade: seconds to come in over. A loop that is going round already, from the same one, carries on.
     */
    play(name, how = {}) {
      const c = find(name); if (!c) return null; const loop = how.loop ?? c.loop; if (!loop && (held || hidden || !allowed()) || !open()) return dud(); wake(); // a short sound asked for before the first tap is let go, or they would all come at once
      const from = how.from ?? how.node ?? null; if (loop) for (const v of live) if (v !== music && v.loop && v.path[0] === c.name && v.from === from && (from !== null || v.at === how.at)) return v.handle;
      return start(name, how);
    },
    /** Stops one sound, everything from one thing, a whole group, or with nothing said all but the music. */
    stop({ name = null, from = null, group: g = null, fade } = {}) { for (const v of [...live]) if (v !== music && (name === null || v.path.includes(String(name))) && (from === null || v.from === from) && (g === null || v.group === g)) v.stop(fade); },
    /** One piece of music at a time. The same one again carries on, and null stops it. seconds: how long the last one takes to go. fade: how long this one takes to come. */
    music(name, { volume: v = .6, loop, seconds = 1, fade = 0, rate } = {}) {
      let c = name == null ? null : find(name); if (name != null && !c) return null; const path = c ? [c.name] : []; if (c && !open() || !audio) return dud(); if (c && music && !music.ended && music.path[0] === c.name) return music.handle;
      while (c && c.any && path.length < 8) { c = find(inner(choose(c)).cue); if (c) path.push(c.name); } if (c && (c.any || c.all)) { problem(`${path[0]} is several sounds together, and music is one.`); return dud(); }
      if (music) { music.stop(Math.max(.03, seconds)); music = null; } if (!c) return dud(); wake(); music = begin(c, { volume: v, loop: loop ?? c.loop ?? true, fade, rate }, c.group ?? 'music', path); return music.handle;
    },
    /** How loud a group is, from 0 up; 'all' is everything. A name not seen before makes a group. */
    setVolume(name, v) { if (name === 'all') { mix.volume = level(v); if (audio && !mix.muted) slide(mix.main.gain, mix.volume, .02); return; } levels[name] = level(v); if (audio) mix.tune(name); },
    mute(on = true) { mix.muted = !!on; if (audio) slide(mix.main.gain, mix.loud(), .02); },
    /** Sets up a bus, which is what a group is: { volume, to, most, sends, duck, filter, eq, compressor, echo, reverb }. null takes one away. A name not seen before makes one. */
    bus(name, settings) { mix.change(name, settings); return api; },
    /** Names a set of changes to the buses, { bus: settings }, for blend(). A volume in it goes on top of the group's own. */
    snapshot(name, buses) { mix.keep(name, buses); return api; },
    /** Goes over to a snapshot, taking that many seconds, or back to the plain mix with null. */
    blend(name, seconds = 1) { mix.blend(name ?? null, seconds); },
    /** The whole mix as plain data, to save. Given one, it is put in place. */
    mix(data) { if (data === undefined) return mix.save(); mix.load(data); return api; },
    limiter(on = true) { mix.limit(on); },
    /** How loud a group is at this moment, or 'all': { peak, rms }, where 1 is as loud as it goes. */
    level: (name = 'all') => mix.level(name),
    /** Starts the chances that cues take from a seed, so that they come out the same again. */
    seed(n) { any = seeded(n); for (const c of clips.values()) c.last = undefined; return api; },
    /** Once a frame: moves the ear and the sounds. camera: as engine.getCamera() gives it, or { eye, right }. A loop ends with the thing it came from; a short sound is left to finish where it was. */
    update(camera = engine && engine.getCamera()) {
      if (camera) ear = earOf(camera); if (space) ear = space.ear(ear, camera) || ear; if (!audio || over) return;
      for (const v of [...live]) {
        const p = whereIs(v); if (p === undefined) continue; if (p === null) { if (v.loop) v.stop(.1); else { v.node = null; v.at = v.last; } continue; } v.last = p; const h = hear(p, v); v.heard = h.gain * v.loud * v.own; if (!(v.fading > audio.currentTime)) slide(v.gain.gain, v.heard); if (v.pan) slide(v.pan.pan, h.pan);
        if (v.loop && !v.asleep && !h.gain) rest(v); else if (v.asleep && h.gain) { const c = find(v.clip); if (c && room(v.group, v.priority, v.path, v.set)) sounds(v, c, placeIn(v)); }
      } if (space) space.step([...live].filter(v => v.way && !v.ended), ear, pace); heardNow();
    },
    /** Hands places over to something that knows more about them, such as Fuse Space. null goes back to left and right. */
    use(what) { space = what || null; const c = engine && engine.getCamera && engine.getCamera(); if (space && c) ear = space.ear(earOf(c), c) || ear; return api; },
    /** For sound that something else makes, such as Fuse Synth: { audio, to }, the AudioContext and what to connect to for that group. Null where there is no sound. */
    out(name = 'music') { if (!open()) return null; wake(); return { audio, to: mix.bus(name).in }; },
    /** Holds everything where it is while the game is paused, and lets it go on again. */
    pause(on = true) { held = !!on; holds(); }, resume() { api.pause(false); },
    /** Call it from a click of your own if the page's taps do not reach `page`, such as in another frame. */
    unlock: tap,
    /** For tests and tools: what is sounding. */
    playing: () => [...live].map(v => ({ name: v.clip, music: v === music, group: v.group, from: v.from, loop: v.loop, asleep: !!v.asleep, streamed: !!v.stream, gain: +v.gain.gain.value.toFixed(3) })),
    /** voices sounding, loops asleep out of earshot, those streamed, how many were taken to make room or refused, began late, were left out for being too late, or were let go to save memory; files waiting, and the bytes opened sounds take beside the size of their files. */
    stats() { const all = [...live], sum = k => [...opened].reduce((a, c) => a + c[k], 0); return { voices: all.filter(v => !v.asleep).length, asleep: all.filter(v => v.asleep).length, streams: all.filter(v => v.stream).length, ...count, waiting: busy + queue.length, bytes: sum('bytes'), files: sum('size') }; },
    dispose() { over = true; for (const q of queue.splice(0)) q.go(); off.splice(0).forEach(f => f()); for (const v of live) { if (v.stream) v.stream.end(); else if (v.halt) v.halt(0); } live.clear(); for (const c of clips.values()) letGo(c); music = null; if (audio && !(context && typeof context !== 'function')) quiet(audio.close()); else if (mix.end) mix.end.disconnect(); audio = null; mix.audio = null; }
  };
  return api;
};

// ---- a scene that is built while it is open: nodes, meshes, materials and pictures put in, taken out, changed and hung elsewhere, without load().
// Things keep their numbers when others go. A number that has been freed is given to the next thing added.
const GONE_NODE = () => ({ gone: true, name: null, children: [], parent: -1, t: [0, 0, 0], r: [0, 0, 0, 1], s: [1, 1, 1], m: null, mesh: -1, skin: -1, w: null, light: null, camera: null });
const putIn = (list, x) => { let i = list.findIndex(q => !q || q.gone === true); if (i < 0) i = list.length; list[i] = x; return i; };
const NUMBERS = ['metallic', 'roughness', 'normalScale', 'occlusion', 'alphaCutoff', 'transmission', 'ior', 'clearcoat', 'clearcoatRoughness', 'specular', 'subsurface', 'sheenRoughness', 'attenuationDistance', 'lightStrength', 'shadowed', 'index'], TINTS = ['emission', 'sheen', 'specularColour', 'attenuation'], SLOTS = ['colour', 'normal', 'rough', 'emission', 'occlusion', 'light'];
// What a material is to be, checked. pictures: those it can name
function checkMaterial(d, pictures, was) {
  if (!d || typeof d !== 'object') throw unsure('Say what the material is like: colour, roughness and so on.'); const o = {}, plain = MATERIAL();
  for (const k in d) { const v = d[k]; if (v === undefined) continue;
    if (k === 'colour') o.colour = inkOf(v); else if (TINTS.includes(k)) o[k] = [...numbers(v, k, 3, 1)]; else if (NUMBERS.includes(k)) { if (typeof v !== 'number' || Number.isNaN(v) || v !== Infinity && !Number.isFinite(v) || v === Infinity && k !== 'attenuationDistance') throw unsure(`${k} must be a number.`); o[k] = v; }
    else if (k === 'alphaMode') o[k] = oneOf(v, ['OPAQUE', 'MASK', 'BLEND'], k); else if (k === 'name') o.name = String(v); else if (k === 'volume') o.volume = v; else if (k === 'frames') o.frames = v && framesOf(v, was && was.frames);
    else if (k === 'tex') { o.tex = { ...(was && was.tex) }; for (const s in v) { if (!SLOTS.includes(s)) throw unsure(`A material has no picture called ${s}: it has ${SLOTS.join(', ')}.`); const t = v[s]; if (t == null) { delete o.tex[s]; continue; } const own = typeof t === 'object' ? t : { picture: t }; for (const w of ['wrapS', 'wrapT']) if (own[w] != null && !WRAPS.has(own[w])) throw unsure(`${w} is repeat, clamp or mirror, not ${own[w]}.`); o.tex[s] = { ...layOf(own), picture: findIn(pictures, own.picture, 'picture') }; } }
    else if (typeof plain[k] === 'boolean') o[k] = !!v; else throw unsure(`A material has no setting called ${k}.`); } return o;
}
function checkCorners(d) { // one part of a mesh
  if (!d || typeof d !== 'object' || !d.positions) throw unsure('A mesh needs positions.'); const n = numbers(d.positions, 'positions', 3).length / 3, I = d.indices; if (!n) throw unsure('A mesh needs at least one triangle.'); if (d.normals) numbers(d.normals, 'normals', 3, n); if (d.uvs) numbers(d.uvs, 'uvs', 2, n); if (d.uvs1) numbers(d.uvs1, 'uvs1', 2, n); if (d.colours) numbers(d.colours, 'colours', d.colours.length === n * 3 ? 3 : 4, n);
  if (I) { if (!I.length || I.length % 3) throw unsure('indices must hold three numbers for each triangle.'); for (let i = 0; i < I.length; i++) if (!(I[i] >= 0 && I[i] < n) || I[i] % 1) throw unsure(`indices points at a corner that is not there, at ${i}.`); } else if (n % 3) throw unsure('Without indices, corners are taken in threes.');
  const c = cornersFrom(d); return { pos: c.pos, nrm: c.nrm || null, tan: null, uv: c.uv || null, uv1: c.uv1 || null, col: c.col, joints: null, weights: null, ...bonesOf(d, n), idx: c.idx, targets: [] };
}
function lampFrom(l, scale) { // as in a glTF, KHR_lights_punctual; colour will do for color
  if (l == null) return null; const kind = l.type === 'sun' ? 'directional' : l.type; oneOf(kind, ['point', 'spot', 'directional'], 'The type of a light'); const v = l.intensity ?? 1; if (!(v >= 0 && v < 1e30)) throw unsure('intensity must be 0 or more.'); return { type: kind, color: [...numbers(l.color || l.colour || [1, 1, 1], 'colour', 3, 1)], intensity: v / scale, spot: kind === 'spot' ? { innerConeAngle: 0, outerConeAngle: Math.PI / 4, ...l.spot } : undefined };
}
const lensFrom = c => { if (c == null) return null; if (!(c.perspective && c.perspective.yfov > 0 || c.orthographic && c.orthographic.ymag > 0)) throw unsure('camera is { perspective: { yfov, znear } } or { orthographic: { ymag, znear } }, as in a glTF.'); return JSON.parse(JSON.stringify(c)); };
// eight-bit dots of any picture that has loaded
function dotsFrom(p) { if (!isPicture(p)) throw unsure('That is not a picture that has loaded: give an image, a canvas, an ImageBitmap, or { width, height, data }.'); const w = p.naturalWidth || p.videoWidth || p.width, h = p.naturalHeight || p.videoHeight || p.height; if (p.data) { if (p.data.length !== w * h * 4) throw unsure('The picture has the wrong number of dots.'); return { width: w, height: h, data: new Uint8ClampedArray(p.data) }; } try { return { width: w, height: h, data: stillOf(p, w, h).getContext('2d').getImageData(0, 0, w, h).data }; } catch { throw unsure('The picture cannot be read. One from another website must be served with permission to use it.'); } }

Object.assign(Engine.prototype, {
  // an empty scene, ready to be built in
  clear(opt = {}) { return this.load({ name: opt.name || 'Scene', meshes: [] }, { frame: false, ...opt }); },
  // Several changes as one: the lists are laid out again once, at the end.
  batch(fn) { this.holding = (this.holding || 0) + 1; try { return fn(this); } finally { if (!--this.holding) this.arrange(); } },
  opened() { if (this.dead) this.check(); if (!this.flat) throw new FuseError('bad-file', 'Open a model first, or clear() for an empty scene.'); if (!this.busy && !this.holding) this.arrange(); return this.flat; },
  // One change. what: items (what is drawn has changed), pictures, materials, deep (the light has other surfaces to meet)
  change(what, fn) { const flat = this.flat; this.edit(() => { if (fn && fn() === false) return; const d = this.due && this.due.flat === flat ? this.due : this.due = { flat }; for (const k in what) if (what[k]) d[k] = what[k]; /* what one change owes, a later one in the same batch does not pay */ if (!this.holding) this.arrange(); }); },
  // Do what is owed. Everything that needs the lists in order calls this first; it costs nothing when nothing is owed.
  arrange() {
    const d = this.due; if (!d || this.busy) return; this.due = null; if (d.flat !== this.flat || this.dead) return; const { flat, g, m } = this; flat.materials = flat.model.materials.slice(); const fog = flat.volumes.length;
    if (d.items) { flat.restack(); flat.model.materials = flat.materials.slice(); } else flat.stand(...flat.last);
    if (this.onCard) { if (d.items) this.sendAll(); if (d.pictures) { g.free((m.places || []).flatMap(q => [q.tex, q.square]), m.colours, m.data); m.colours = m.data = null; this.pictures(); } if (d.items || d.pictures || d.materials) this.materials(); if (fog || flat.volumes.length) { g.free(m.grid); m.grid = null; m.volKey = null; } }
    this.shadowKey = null; this.fileLights(); Object.assign(this.info, this.makeFacts()); if (d.items || d.deep) this.altered(d.items ? 'now' : null); else this.touch();
  },

  addTexture(image, { name = '' } = {}) { const flat = this.opened(), dots = dotsFrom(image), i = putIn(flat.pictures, { name: String(name), bitmap: dots, own: true }); this.change({}); return i; },
  addMaterial(d = {}) { const flat = this.opened(), all = flat.model.materials, o = checkMaterial(d, flat.pictures), i = putIn(all, null); all[i] = materialFrom({ ...o, colour: o.colour || [1, 1, 1, 1] }, `Material ${i + 1}`); this.change({ materials: true, pictures: !!d.tex }); return i; },
  setMaterial(target, d) {
    const flat = this.opened(), all = flat.model.materials, i = findIn(all, target, 'material'), q = all[i], o = checkMaterial(d, flat.pictures, q), clear = clearOf({ ...q, ...o }) !== clearOf(q); if ('volume' in o) { const v = volumeOf(o.volume); if (v) Object.assign(o, { ...volumeMaterial(v, o.name ?? q.name), index: o.index ?? q.index }); else delete o.volume; }
    const same = !o.tex || sameTex(o.tex, q.tex); if (same && !clear && !q.volume && !o.volume && !('atlas' in o) && Object.keys(o).every(k => QUICK.has(k))) return this.edit(() => { if (!q.gone) this.renumber(i, o); });
    const what = { materials: true }; if (!same) what.pictures = true; if (clear || o.volume || o.tex && o.tex.normal && !q.tex.normal) what.items = true; if (['alphaMode', 'alphaCutoff', 'transmission', 'emission', 'subsurface', 'tex'].some(k => k in o)) what.deep = true; this.change(what, () => { if (q.gone) return false; Object.assign(q, o); });
  },
  // take a material out. One that is in use has to be let go of first
  removeMaterial(target) { const flat = this.opened(), all = flat.model.materials, i = findIn(all, target, 'material'); if (flat.model.meshes.some(m => m.prims.some(p => p.material === i))) throw unsure(`${all[i].name} is in use: give the meshes that wear it another with useMaterial() first.`); this.change({ materials: true, deep: true }, () => { all[i] = { ...MATERIAL(), name: null, gone: true }; if (flat.plain === i) flat.plain = -1; }); },

  addMesh(d) {
    const flat = this.opened(), all = flat.model.meshes, prims = (d && d.parts || [d]).map(p => ({ ...checkCorners(p), material: p.material ?? d.material ?? -1 })); if (!prims.length) throw unsure('A mesh needs at least one part.'); for (const p of prims) if (p.material !== -1) p.material = findIn(flat.model.materials, p.material, 'material'); const i = putIn(all, null); all[i] = { name: d.name != null ? String(d.name) : `Mesh ${i + 1}`, weights: null, prims, ...('far' in (d || {}) ? { far: farFrom(d.far, flat) } : {}) }; return i;
  },
  useMaterial(mesh, material, part) {
    const flat = this.opened(), i = findIn(flat.model.meshes, mesh, 'mesh'), k = material == null ? -1 : findIn(flat.model.materials, material, 'material'), all = flat.model.meshes[i], prims = part == null ? all.prims : [all.prims[part]]; if (!prims[0]) throw unsure(`${all.name} has no part ${part}.`); this.change({ items: true }, () => { for (const p of prims) p.material = k; });
  },
  // take a mesh out, and off any node that shows it
  removeMesh(target) { const flat = this.opened(), all = flat.model.meshes, i = findIn(all, target, 'mesh'); this.change({ items: true }, () => { all[i] = { gone: true, name: null, weights: null, prims: [] }; for (const n of flat.model.nodes) if (n.mesh === i) { n.mesh = -1; n.skin = -1; } }); },

  addNode(d = {}) {
    const flat = this.opened(), { nodes, meshes, roots } = flat.model, scale = flat.model.lightScale, mesh = d.mesh == null ? -1 : findIn(meshes, d.mesh, 'mesh'), skin = d.skin == null ? -1 : findIn(flat.model.skins, d.skin, 'skin'), parent = d.parent == null ? -1 : findIn(nodes, d.parent, 'node'), base = { ...GONE_NODE(), gone: false }, light = lampFrom(d.light, scale), camera = lensFrom(d.camera), place = d.matrix || d.translation || d.rotation || d.scale != null ? placeOf(base, d) : {};
    if (mesh >= 0 && meshes[mesh].prims.reduce((s, p) => s + p.pos.length / 3, flat.vertices) > 2e7) throw new FuseError('too-big', 'That would make the scene too big: the limit is ten million triangles.');
    if (skin >= 0) { if (mesh < 0) throw unsure('A skin goes with a mesh: say which.'); fitsBones(meshes[mesh], flat.model.skins[skin], 'that skin'); } if (d.sprite) this.scene2d.read(d.sprite, null); const i = putIn(nodes, null); nodes[i] = { ...base, ...place, name: d.name != null ? String(d.name) : `Node ${i + 1}`, parent, mesh, skin, light, camera, index: d.index || 0, part: partOf(d), hidden: d.visible === false }; if (d.copies) try { this.setCopies(i, d.copies); } catch (e) { nodes[i] = GONE_NODE(); throw e; } if (parent < 0) roots.push(i); else nodes[parent].children.push(i); if (d.sprite) this.scene2d.set(`node ${i}`, { ...d.sprite, node: i }); this.change(mesh >= 0 ? { items: true } : {}); return i;
  },
  // name, mesh, light, camera, sprite, place, parent and whether it shows, any of them
  setNode(target, d) {
    if (!d || typeof d !== 'object') throw unsure('Say what to change.'); const flat = this.opened(), { nodes, meshes, lightScale } = flat.model, i = findIn(nodes, target, 'node'), n = nodes[i], o = {}; if (d.name != null) o.name = String(d.name); if (d.mesh !== undefined) { o.mesh = d.mesh == null ? -1 : findIn(meshes, d.mesh, 'mesh'); if (o.mesh !== n.mesh) o.skin = -1; } if (d.skin !== undefined) { o.skin = d.skin == null ? -1 : findIn(flat.model.skins, d.skin, 'skin'); if (o.skin >= 0) { const k = o.mesh ?? n.mesh; if (k < 0) throw unsure('A skin goes with a mesh: say which.'); fitsBones(meshes[k], flat.model.skins[o.skin], 'that skin'); } } if (o.skin != null && o.skin !== n.skin) o.posed = null; if (d.light !== undefined) o.light = lampFrom(d.light, lightScale); if (d.camera !== undefined) o.camera = lensFrom(d.camera); if (d.index != null) o.index = d.index; if (d.holdout !== undefined || d.shadowCatcher !== undefined) o.part = partOf(d);
    const moves = d.matrix || d.translation || d.rotation || d.scale != null; if (moves) placeOf(n, d); if (d.parent !== undefined && d.parent !== null) findIn(nodes, d.parent, 'node');
    this.batch(() => { if (Object.keys(o).length) this.change('mesh' in o || 'part' in o || 'skin' in o ? { items: true } : {}, () => { if (n.gone) return false; Object.assign(n, o); }); if (d.parent !== undefined) this.setParent(i, d.parent, { keepPlace: !moves }); if (moves) this.setTransform(i, d.matrix || { translation: d.translation, rotation: d.rotation, scale: d.scale }); if (d.visible !== undefined) this.setVisible(i, d.visible); if (d.copies !== undefined) this.setCopies(i, d.copies); }); if (d.sprite !== undefined) { const S = this.scene2d, id = `node ${i}`; if (!d.sprite) S.remove(id); else if (S.has(id)) S.update(id, d.sprite); else S.set(id, { ...d.sprite, node: i }); }
  },
  // take a node out, with everything under it. Its meshes and materials stay, to be used again: see dropUnused()
  removeNode(target) {
    const flat = this.opened(), M0 = flat.model, N = M0.nodes, i = findIn(N, target, 'node'), what = {}; this.change(what, () => {
      if (N[i].gone) return false; const under = flat.under(i), names = new Set([...under].map(k => N[k].name)), p = N[i].parent; if (p >= 0) N[p].children = N[p].children.filter(k => k !== i); M0.roots = M0.roots.filter(k => k !== i); if ([...under].some(k => N[k].mesh >= 0)) what.items = true;
      for (const k of under) N[k] = GONE_NODE(); for (const s of M0.skins) if (s.joints.some(j => under.has(j))) for (const j of s.joints) if (under.has(j)) N[j].gone = 'joint'; /* a skin still counts on this number */ for (const a of M0.animations) a.tracks = a.tracks.filter(t => !under.has(t.node)); for (const n of N) if (n && n.name != null) names.delete(n.name); for (const s of [this.overlay, this.sprites, this.particles, this.scene2d]) if (s) s.forget(under, names);
    });
  },
  // Hang a node from another, or from nothing with null. keepPlace: it stays where it is in the world; otherwise its own place is kept, and it goes along with its new parent.
  setParent(target, parent, { keepPlace = true } = {}) {
    const flat = this.opened(), N = flat.model.nodes, i = findIn(N, target, 'node'), to = parent == null ? -1 : findIn(N, parent, 'node'); for (let k = to; k >= 0; k = N[k].parent) if (k === i) throw unsure(`${N[i].name} cannot hang from ${to === i ? 'itself' : 'something under it'}.`);
    this.edit(() => {
      const top = k => { while (N[k].parent >= 0) k = N[k].parent; return flat.model.roots.includes(k); }; this.arrange(); if (N[i].gone || to >= 0 && N[to].gone) return; const was = N[i].parent, W = flat.world[i], seen = top(i); if (was >= 0) N[was].children = N[was].children.filter(k => k !== i); else flat.model.roots = flat.model.roots.filter(k => k !== i);
      N[i].parent = to; if (to >= 0) N[to].children.push(i); else flat.model.roots.push(i); if (keepPlace) { const P = to >= 0 ? flat.world[to] : M.id(); if (M.det3(P)) { const m = M.mul(M.inv(P), W); Object.assign(N[i], { m, ...untrs(m) }); } }
      if (top(i) !== seen) this.change({ items: true }); else { flat.know(); if (this.reveal().length) this.altered('now'); this.movedNode(i); }
    });
  },
  // meshes no node shows, materials no mesh wears, and pictures no material uses. Returns how many of each went
  dropUnused() {
    const flat = this.opened(), M0 = flat.model, out = { meshes: 0, materials: 0, textures: 0 }; if (this.busy) throw unsure('Wait for the picture that is being drawn first.'); this.arrange(); const worn = new Set(M0.nodes.filter(n => !n.gone).map(n => n.mesh)); M0.meshes.forEach((m, i) => { if (!m.gone && !worn.has(i)) { M0.meshes[i] = { gone: true, name: null, weights: null, prims: [] }; out.meshes++; } });
    const used = new Set(M0.meshes.flatMap(m => m.prims.map(p => p.material))), shown = new Set; M0.materials.forEach((m, i) => { if (m.gone) return; if (!used.has(i)) { M0.materials[i] = { ...MATERIAL(), name: null, gone: true }; if (flat.plain === i) flat.plain = -1; out.materials++; } else for (const t of Object.values(m.tex)) if (t) shown.add(t.picture); });
    M0.skins.forEach((s, i) => { if (!s.gone && !M0.nodes.some(n => !n.gone && n.skin === i)) flat.dropSkin(i); }); flat.pictures.forEach((p, i) => { if (p && !shown.has(i)) { if (p.bitmap && p.bitmap.close) p.bitmap.close(); flat.pictures[i] = null; out.textures++; } }); if (out.materials || out.textures) this.change({ materials: true, pictures: !!out.textures, deep: true }); return out;
  },
  // Open another file into this scene, under a node of its own. Returns the numbers of what came.
  async append(source, opt = {}) {
    const flat = this.opened(); if (opt.parent != null) findIn(flat.model.nodes, opt.parent, 'node'); const from = await readModel(source, opt); if (this.flat !== flat || this.dead) throw new FuseError('abort', 'Another model was opened instead.');
    return this.batch(() => {
      const M0 = flat.model, group = this.addNode({ ...opt, name: opt.name || from.name, mesh: null, light: null, camera: null }), size = from.meshes.reduce((s, m) => s + m.prims.reduce((a, p) => a + p.pos.length / 3, 0), flat.vertices); if (size > 2e7) { this.removeNode(group); throw new FuseError('too-big', 'That would make the scene too big: the limit is ten million triangles.'); }
      const pics = from.pictures.map(p => p && putIn(flat.pictures, p)), mats = from.materials.map(q => { for (const k in q.tex) if (q.tex[k]) q.tex[k] = { ...q.tex[k], picture: pics[q.tex[k].picture] }; return putIn(M0.materials, q); }), meshes = from.meshes.map(q => { for (const p of q.prims) p.material = mats[p.material] ?? -1; return putIn(M0.meshes, q); }), nodes = from.nodes.map(n => putIn(M0.nodes, n)), skins = from.skins.map(s => M0.skins.push({ ...s, joints: s.joints.map(j => nodes[j]) }) - 1), k = from.lightScale / M0.lightScale;
      from.nodes.forEach(n => { n.children = n.children.map(c => nodes[c]); n.parent = n.parent < 0 ? -1 : nodes[n.parent]; if (n.mesh >= 0) n.mesh = meshes[n.mesh] ?? -1; if (n.skin >= 0) n.skin = skins[n.skin] ?? -1; if (n.light) n.light = { ...n.light, intensity: (n.light.intensity ?? 1) * k }; }); for (const r of from.roots) { from.nodes[r].parent = group; M0.nodes[group].children.push(nodes[r]); }
      const animations = from.animations.map(a => M0.animations.push({ ...a, tracks: a.tracks.map(t => ({ ...t, node: nodes[t.node] })), aims: a.aims && a.aims.map(t => ({ ...t, of: t.of.map(i => (t.what === 'material' ? mats : nodes)[i]) })) }) - 1); M0.warnings.push(...from.warnings); this.change({ items: true, materials: true, pictures: pics.some(p => p != null) }); return { node: group, nodes, meshes, materials: mats, animations };
    });
  }
});

Object.assign(Flat.prototype, {
  // The list of objects again, after something came, went or changed its material. What was there already is copied across as it is.
  restack() {
    const was = new Map; for (const it of this.items) { let q = was.get(it.prim); if (!q) was.set(it.prim, q = new Map); q.set(it.node, it); } const { idx, u } = this, ids = new Set, fresh = [], kept = new Map, redone = new Set;
    const items = this.gather().map(n => { const o = was.has(n.prim) && was.get(n.prim).get(n.node); if (o && o.batch) { n.object = o.object; ids.add(n.object); redone.add(n); return n; } if (!o || o.n !== n.prim.pos.length / 3 || o.count !== n.count) { fresh.push(n); return n; } kept.set(o, [o.v, o.i, o.material !== n.material]); ids.add(o.object); o.material = n.material; o.clear = n.clear; o.name = n.name; return o; });
    let id = 0; for (const it of fresh) { while (ids.has(id)) id++; it.object = id++; it.hidden = this.hides(it.node); } for (const it of redone) it.hidden = this.hides(it.node); this.items = items; this.number(); this.room(); const redo = new Set([...fresh, ...redone]);
    for (const it of items) { const k = kept.get(it); if (it.batch) { redo.add(it); continue; } if (!k) { this.join(it); this.dress(it); continue; } const [v, i, dress] = k, by = it.v - v; this.u.set(u.subarray(v * STRIDE, (v + it.n) * STRIDE), it.v * STRIDE); if (by) for (let j = 0; j < it.count; j++) this.idx[it.i + j] = idx[i + j] + by; else this.idx.set(idx.subarray(i, i + it.count), it.i); if (dress) this.dress(it); if (this.bent.has(it.prim) || it.skin !== this.model.nodes[it.node].skin) redo.add(it); }
    this.know(); const L = this.stand(...this.last); for (const it of redo) this.place(it, this.world, L[it.node].w); for (const it of items) if (!!it.hidden !== this.hides(it.node)) { it.hidden = !it.hidden; this.join(it); } this.measure();
  }
});

// A transparent layer over the resolved colour, before the sky, grading and overlays.
// Distances are in radii or half the longer edge. Depth comes from the same camera sample.
PROGRAMS.atmosphere = [FULL,FULLFRAG(`
uniform sampler2D uGround;
uniform mat4 uLocal;
uniform vec4 uLens,uAir;
uniform vec3 uSun;
uniform vec2 uExtent;
uniform float uFlat,uDrift;
float hashAir(vec3 p){
 p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);
 return fract((p.x+p.y)*p.z);
}
float noiseAir(vec3 p){
 vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 vec3 x=vec3(1,0,0),y=x.zxy,z=x.yzx;
 return mix(mix(mix(hashAir(i),hashAir(i+x),f.x),mix(hashAir(i+y),hashAir(i+y+x),f.x),f.y),
            mix(mix(hashAir(i+z),hashAir(i+z+x),f.x),mix(hashAir(i+z+y),hashAir(i+z+y+x),f.x),f.y),f.z);
}
float vapour(vec3 p){
 float n=0.,a=.52;
 for(int i=0;i<5;i++){
  n+=a*noiseAir(p);p=p.yzx*2.09+vec3(2.3,7.1,5.8);a*=.5;
 }
 return n;
}
vec2 shell(vec3 p,vec3 d,float r){
 float b=dot(p,d);vec3 closest=p-b*d;
 float k=r*r-dot(closest,closest);
 if(k<0.)return vec2(1.,-1.);
 float h=sqrt(k);return vec2(-b-h,-b+h);
}
void main(){
 vec2 xy=uLens.zw+(vUv*2.-1.)*uLens.xy;
 vec3 p=(uLocal*vec4(xy*uFlat,0,1)).xyz;
 vec3 v=mat3(uLocal)*vec3(xy*(1.-uFlat),-1.);
 float scale=length(v);vec3 d=v/scale;
 float z=abs(texture(uGround,vUv).w),limit=z>0.?z*scale:1e8;
 float top=uAir.z,cloud=top*.63;
 bool roundWorld=uExtent.x==0.;
 float enter,leave,hit=-1.;
 if(roundWorld){
  vec2 path=shell(p,d,1.+top);enter=max(0.,path.x);leave=min(limit,path.y);
  vec2 band=shell(p,d,1.+cloud);if(band.y>=band.x)hit=band.x>=0.?band.x:band.y;
 }else{
  vec3 ext=vec3(uExtent.x,top,uExtent.y);
  vec3 inv=1./mix(d,vec3(1e-8),lessThan(abs(d),vec3(1e-8)));
  vec3 a=(-ext-p)*inv,b=(ext-p)*inv,l=min(a,b),h=max(a,b);
  enter=max(0.,max(l.x,max(l.y,l.z)));leave=min(limit,min(h.x,min(h.y,h.z)));
  if(abs(d.y)>1e-7)hit=(cloud-p.y)/d.y;
 }
 if(leave<=enter)discard;
 vec3 mid=p+d*((enter+leave)*.5),up=roundWorld?normalize(mid):vec3(0,1,0);
 float day=.18+.82*smoothstep(-.34,.64,dot(up,uSun));
 float height=roundWorld?length(mid)-1.:mid.y;
 float mu=dot(d,uSun),phase=.75*(1.+mu*mu);
 float edge=roundWorld?1.:1.-smoothstep(.75,1.,max(abs(mid.x)/uExtent.x,abs(mid.z)/uExtent.y));
 float optical=.42*uAir.x*edge*(leave-enter)/top*exp(-3.*max(0.,height)/top);
 float haze=1.-exp(-optical);
 vec3 blue=vec3(.17,.49,1.)*phase+vec3(1.,.75,.45)*pow(max(mu,0.),18.);
 vec3 rgb=blue*day*haze;float alpha=haze;
 if(uAir.y>0.&&hit>=enter&&hit<=leave){
  vec3 q=p+hit*d,normal=roundWorld?normalize(q):up;
  float angle=uDrift,cs=cos(angle),sn=sin(angle);
  if(roundWorld)q.xz=mat2(cs,sn,-sn,cs)*q.xz;else q.x+=angle;
  vec3 t=q*6.5+vec3(uAir.w,0.,0.);
  float n=vapour(t);
  float threshold=.72-.47*uAir.y;
  float coverage=smoothstep(threshold,threshold+.13,n)*smoothstep(0.,.1,uAir.y);
  float soft=roundWorld?smoothstep(0.,.16,abs(dot(normal,d))):edge;
  float a=.92*coverage*soft;
  float light=.32+.68*max(0.,dot(normal,uSun));
  vec3 white=mix(vec3(.52,.64,.81),vec3(1.12,1.12,1.1),smoothstep(threshold,threshold+.25,n))*light;
  rgb=mix(rgb,white,a);alpha+=a*(1.-alpha);
 }
 o=vec4(rgb,alpha);
}`)];

// Transform the camera on the CPU before converting to floats. The local Y
// direction on flat ground follows its winding, even on a wall or ceiling.
function airFrame(layer,world,cam) {
 const m=M.mul(M.inv(world),cam.m),local=m.slice(),{centre,up,reach,round}=layer;
 const [axis,sign]=up;
 for(let i=0;i<4;i++)for(let j=0;j<3;j++){
  const k=round?j:(axis+[1,0,2][j])%3;
  local[4*i+j]=(m[4*i+k]-(i===3?centre[k]:0))*(j===1&&!round?sign:1)/reach;
 }
 return local;
}

Object.assign(Engine.prototype,{
 setAtmospheres(layers=[]) {
  const flat=this.opened();
  if(!Array.isArray(layers)||layers.some(l=>!l||typeof l!=="object"||Array.isArray(l)))throw unsure('Give a list of atmospheres.');
  flat.air=layers.map(({node,round=true,centre=[0,0,0],up=[1,1],radius,half,haze=1,clouds=0,top=.16,seed=0})=>{
   const reach=round?radius:Array.isArray(half)&&half.length===2?Math.max(...half):0;
   if(typeof round!=="boolean"||!Array.isArray(centre)||centre.length!==3||!centre.every(Number.isFinite)||!(reach>0&&Number.isFinite(reach))||
      !Array.isArray(up)||up.length!==2||![0,1,2].includes(up[0])||![1,-1].includes(up[1])||
      (!round&&(!Array.isArray(half)||half.length!==2||!half.every(n=>n>0&&Number.isFinite(n))))||
      ![haze,clouds,top,seed].every(Number.isFinite)||top<=0||top>1||haze<0||haze>1||clouds<0||clouds>1)throw unsure('Check the size and density of the atmosphere.');
   return {node:findIn(flat.model.nodes,node,'node'),round,centre:centre.slice(),up:up.slice(),reach,extent:round?[0,0]:half.map(v=>v/reach),air:[haze,clouds,top,(seed%8191)*.071]};
  }).filter(l=>l.air[0]||l.air[1]);
  flat.airTime=0;this.touch();
 },
 setAtmosphereTime(seconds) {
  if(!Number.isFinite(seconds))throw unsure('Atmosphere time is measured in seconds.');
  const flat=this.flat;
  if(!flat?.air?.length||flat.airTime===seconds)return;
  flat.airTime=seconds;this.touch();
 },
 drawAtmospheres(F,end,cam) {
  const {gl,g,flat}=this;
  const visible=flat.air.filter(l=>!flat.model.nodes[l.node]?.gone&&!flat.hides(l.node)).map(l=>{
   const world=flat.world[l.node],centre=M.point(world,l.centre);
   return {l,world,distance:V.len(V.sub(cam.eye,centre))};
  }).sort((a,b)=>b.distance-a.distance);
  if(!visible.length)return;
  g.flat(F.res,F.w,F.h);
  gl.enable(gl.BLEND);gl.blendEquation(gl.FUNC_ADD);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  const q=g.use('atmosphere');
  const sun=this.lamps.find(light=>light.type===0&&lum(light.rgb)>0)?.z||[.48,.74,.46];
  for(const {l,world} of visible){
   const [axis,sign]=l.up;
   const localSun=[0,1,2].map(j=>{
    const k=4*(l.round?j:(axis+[1,0,2][j])%3);
    return V.dot(world.slice(k,k+3),sun)*(j===1&&!l.round?sign:1);
   });
   g.set(q,{uGround:F.geoT,uLocal:airFrame(l,world,cam),uFlat:end.uFlat,uLens:end.uLens,
    uSun:V.norm(localSun),uAir:l.air,uExtent:l.extent,uDrift:flat.airTime*.012});
   g.tri();
  }
  gl.disable(gl.BLEND);
 }
});

// ---- labels, pictures and bars that stand in the scene: name tags, signs, health bars. They face the camera or lie still, in pixels or in metres.
const FACINGS = ['camera', 'upright', 'fixed'], isPicture = p => !!p && typeof p === 'object' && (p.width > 0 || p.naturalWidth > 0 || p.videoWidth > 0) && (p.height > 0 || p.naturalHeight > 0 || p.videoHeight > 0);
const cssOf = c => { const f = v => { v = clamp(v, 0, 1); return Math.round((v <= .0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - .055) * 255); }; return `rgba(${f(c[0])},${f(c[1])},${f(c[2])},${clamp(c[3], 0, 1)})`; };
const TEXT = ['text', 'font', 'fontSize', 'weight', 'align', 'colour', 'background', 'edge', 'edgeWidth', 'padding', 'corner'];
let prints = 0; // each picture handed over counts as a new one, even the same canvas drawn on again
const stillOf = (p, w = p.width, h = p.height) => { const c = blankCanvas(); c.width = w; c.height = h; c.getContext('2d').drawImage(p, 0, 0, w, h); return c; };
class Sprites extends Shelf {
  set(id, d) { if (!d || typeof d !== 'object') throw unsure('Say what to show: text, an image or a bar.'); const was = this.items.get(id), it = this.read(d, null); if (was) it.card = was.card; this.items.set(id, it); this.touch(); return this; }
  read(d, was) {
    const it = { text: null, image: null, bar: null, font: 'system-ui, sans-serif', fontSize: 16, weight: 600, align: 'centre', colour: [1, 1, 1, 1], background: null, edge: null, edgeWidth: 2, padding: 0, corner: 0, nearest: false, node: null, position: [0, 0, 0], rotation: [0, 0, 0, 1], size: null, units: 'pixels', facing: 'camera', anchor: [.5, .5], offset: [0, 0], opacity: 1, depth: 'test', dim: .25, visible: true, card: null, print: 0, ...was }, given = k => d[k] !== undefined;
    const kinds = ['text', 'image', 'bar'].filter(k => given(k) && d[k] != null); if (kinds.length > 1) throw unsure('A sprite shows one thing: text, an image or a bar.'); if (kinds.length) it.text = it.image = it.bar = null;
    if (kinds[0] === 'text') it.text = String(d.text); if (kinds[0] === 'image') { if (!isPicture(d.image)) throw unsure('image must be a picture that has already loaded: an image, a canvas, an ImageBitmap, or { width, height, data }.'); if (d.image.data && d.image.data.length !== d.image.width * d.image.height * 4) throw unsure('The image has the wrong number of dots.'); it.image = d.image.close ? stillOf(d.image) : d.image; it.print = ++prints; }
    if (kinds[0] === 'bar') { const b = { ...(was && was.bar), ...d.bar }; it.bar = { value: share01(b.value ?? 1, 'value'), colour: inkOf(b.colour || [.1, .8, .2, 1]), back: inkOf(b.back || [0, 0, 0, .6], 'back') }; } if (it.text == null && !it.image && !it.bar) throw unsure('Say what to show: text, an image or a bar.');
    for (const k of ['font', 'weight']) if (given(k)) it[k] = String(d[k]); for (const k of ['fontSize', 'edgeWidth']) if (given(k)) it[k] = pixels(d[k], k === 'fontSize' ? 16 : 2, k); for (const k of ['padding', 'corner']) if (given(k)) { if (!(d[k] >= 0 && d[k] < 1e4)) throw unsure(`${k} is in pixels, 0 or more.`); it[k] = d[k]; }
    if (given('align')) it.align = oneOf(d.align, ['left', 'centre', 'right'], 'align'); if (given('colour')) it.colour = inkOf(d.colour || [1, 1, 1, 1]); for (const k of ['background', 'edge']) if (given(k)) it[k] = d[k] ? inkOf(d[k], k) : null;
    if (given('node')) { if (d.node != null && typeof d.node !== 'string' && !Number.isInteger(d.node)) throw unsure('node is a number or a name.'); it.node = d.node; } for (const [k, n] of [['position', 3], ['rotation', 4], ['anchor', 2], ['offset', 2]]) if (given(k)) it[k] = [...numbers(d[k], k, n, 1)];
    if (given('size')) { const s = d.size; if (s != null && !(typeof s === 'number' ? s > 0 && s < 1e6 : s.length === 2 && s[0] > 0 && s[1] > 0)) throw unsure('size is a height, or [width, height], above 0.'); it.size = s == null || typeof s === 'number' ? s ?? null : [...s]; }
    if (given('units')) it.units = oneOf(d.units, ['pixels', 'world'], 'units'); if (given('facing')) it.facing = oneOf(d.facing, FACINGS, 'facing'); if (given('depth')) it.depth = oneOf(d.depth, DEPTHS, 'depth'); if (given('dim')) it.dim = share01(d.dim, 'dim'); if (given('opacity')) it.opacity = share01(d.opacity, 'opacity'); for (const k of ['nearest', 'visible']) if (given(k)) it[k] = !!d[k]; return it;
  }
  // the nodes they hung from have gone, so they go too
  forget(gone, names) { for (const [id, it] of [...this.items]) if (it.node != null && (gone.has(it.node) || names.has(it.node))) this.remove(id); }
}

// Words on a canvas of their own, k dots to a pixel.
function writeText(it, k, most) {
  const c = blankCanvas(), x = c.getContext('2d'), lines = it.text.split('\n'), rim = it.edge ? it.edgeWidth : 0, face = s => `${it.weight} ${it.fontSize * s}px ${it.font}`; x.font = face(1); const wide = Math.max(1, ...lines.map(l => x.measureText(l).width)), step = it.fontSize * 1.25, W = wide + 2 * (it.padding + rim), H = lines.length * step + 2 * (it.padding + rim), s = Math.min(k, most / W, most / H);
  c.width = Math.max(1, Math.ceil(W * s)); c.height = Math.max(1, Math.ceil(H * s)); if (it.background) { x.fillStyle = cssOf(it.background); const r = Math.min(it.corner * s, c.width / 2, c.height / 2); if (r && x.roundRect) { x.beginPath(); x.roundRect(0, 0, c.width, c.height, r); x.fill(); } else x.fillRect(0, 0, c.width, c.height); }
  x.font = face(s); x.textBaseline = 'middle'; x.lineJoin = 'round'; x.textAlign = it.align === 'centre' ? 'center' : it.align; const at = it.align === 'left' ? (it.padding + rim) * s : it.align === 'right' ? c.width - (it.padding + rim) * s : c.width / 2; lines.forEach((l, i) => { const y = (it.padding + rim + (i + .5) * step) * s; if (rim) { x.strokeStyle = cssOf(it.edge); x.lineWidth = rim * 2 * s; x.strokeText(l, at, y); } x.fillStyle = cssOf(it.colour); x.fillText(l, at, y); }); return { canvas: c, w: c.width / s, h: c.height / s };
}

Object.assign(Engine.prototype, {
  // the sprite's picture on the card, made again only when what it shows has changed
  spriteOnCard(it, dot) {
    const { g, gl } = this, soft = it.units === 'world' || Array.isArray(it.size) || it.size || it.facing !== 'camera', k = soft ? Math.max(dot, 64 / it.fontSize) : dot, key = it.text != null ? JSON.stringify([k, ...TEXT.map(n => it[n])]) : `picture ${it.print} ${it.nearest}`; let q = it.card; if (q && q.g === g && q.key === key && q.of === (it.image || null)) return q;
    let src, w, h, W, H; if (it.text != null) { const t = writeText(it, k, Math.min(4096, g.max)); src = t.canvas; w = src.width; h = src.height; W = t.w; H = t.h; } else { const p = it.image; W = w = p.videoWidth || p.naturalWidth || p.width; H = h = p.videoHeight || p.naturalHeight || p.height; if (w > g.max || h > g.max) throw new FuseError('too-big', `A sprite's picture can be ${g.max} dots across at most here.`); src = p; if (!p.data || p.close) { src = stillOf(p, w, h); } } // through a canvas, as bitmaps differ in whether alpha is already multiplied in
    const lv = Math.floor(Math.log2(Math.max(w, h))) + 1; if (!q || q.g !== g || q.w !== w || q.h !== h || q.nearest !== it.nearest) { if (q && q.g === g) g.free(...q.held); const t = g.tex2(w, h, gl.RGBA8, 0, 0, null, it.nearest ? gl.NEAREST : gl.LINEAR, lv); q = it.card = { g, t, w, h, nearest: it.nearest, held: [t] }; }
    gl.bindTexture(gl.TEXTURE_2D, q.t); this.plainDots(); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); try { if (src.data) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, ArrayBuffer.isView(src.data) ? src.data : Uint8Array.from(src.data)); else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, src); } finally { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); } if (lv > 1) gl.generateMipmap(gl.TEXTURE_2D); return Object.assign(q, { key, of: it.image || null, W, H });
  },
  // Where a sprite is: one corner and its two sides in the world, or null when it is not to be seen.
  spriteAt(E, it, W0, H0) {
    const { flat } = this, { cam } = E; let B = null; if (it.node != null) { const N = flat.model.nodes, i = typeof it.node === 'number' ? it.node : N.findIndex(n => n.name === it.node); if (!N[i] || N[i].gone || flat.hides(i)) return null; B = flat.world[i]; } const at = B ? M.point(B, it.position) : it.position, k = this.metresAt(E, at); if (it.facing === 'camera' && !cam.flat && k.z <= 0) return null;
    const s = it.size, h = s == null ? it.units === 'world' ? .25 : H0 : Array.isArray(s) ? s[1] : s, w = Array.isArray(s) ? s[0] : h * W0 / H0, u = it.units === 'pixels' ? k.size : 1; let X = cam.m.slice(0, 3), Y = cam.m.slice(4, 7), full = 1; if (it.facing === 'upright') { const to = cam.flat ? V.mul(cam.fwd, -1) : V.sub(cam.eye, at), x = V.cross([0, 1, 0], to); X = V.len(x) > 1e-9 ? V.norm(x) : X; Y = [0, 1, 0]; } else if (it.facing === 'fixed') { const R = M.trs([0, 0, 0], it.rotation.map(v => v / (Math.hypot(...it.rotation) || 1)), [1, 1, 1]), m = B ? M.mul(B, R) : R; X = m.slice(0, 3); Y = m.slice(4, 7); if (it.units === 'pixels') { X = V.norm(X); Y = V.norm(Y); } full = 0; }
    X = V.mul(X, w * u); Y = V.mul(Y, h * u); const o = it.offset, by = V.add(V.mul(cam.m.slice(0, 3), o[0] * k.size), V.mul(cam.m.slice(4, 7), o[1] * k.size)); return { corner: V.add(V.sub(V.sub(at, V.mul(X, it.anchor[0])), V.mul(Y, it.anchor[1])), by), X, Y, z: k.z, crisp: !!full && it.facing === 'camera' && it.units === 'pixels' && s == null && it.text != null, w, h };
  },
  drawSprites(E, list) {
    const { g, gl } = this, P = E.VP, spot = (p, w) => [0, 1, 2, 3].map(i => P[i] * p[0] + P[4 + i] * p[1] + P[8 + i] * p[2] + P[12 + i] * w), q0 = []; for (const it of list) { let pic = null; if (!it.bar) try { pic = this.spriteOnCard(it, E.dot); } catch (e) { if (gl.isContextLost()) throw e; it.visible = false; this.emit('error', e instanceof FuseError ? e : unsure('A sprite was left out, as its picture could not be read. One from another website must be served with permission to use it.')); continue; } const at = this.spriteAt(E, it, pic ? pic.W : 60, pic ? pic.H : 6); if (at) q0.push({ it, pic, at }); } q0.sort((a, b) => b.at.z - a.at.z); const q = g.use('sprite');
    for (const { it, pic, at } of q0) {
      const C = spot(at.corner, 1), X = spot(at.X, 0), Y = spot(at.Y, 0); if (at.crisp) { const [w, h] = [C[3] * 2 / E.w, C[3] * 2 / E.h]; C[0] = Math.round((C[0] / C[3] + 1) / 2 * E.w) * w - C[3]; C[1] = Math.round((C[1] / C[3] + 1) / 2 * E.h) * h - C[3]; X[0] = pic.w * w; Y[1] = pic.h * h; } // letters fall on whole dots
      for (const [f, k] of this.goes(it)) { this.compare(f); g.set(q, { uAt: C, uX: X, uY: Y, uNear: it.depth === 'always' ? 0 : E.cam.flat ? 2e-4 : 2e-3, uC: pic && pic.t, uBar: !!it.bar, uFill: it.bar ? it.bar.value : 0, uBack: it.bar ? it.bar.back : [0, 0, 0, 0], uCol: it.bar ? it.bar.colour : it.image ? it.colour : [1, 1, 1, 1], uFade: it.opacity * k }); gl.bindVertexArray(g.vao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    }
  },
  // The sprites alone (with the particles, for Rendered) at the size of a finished picture, for render(): bottom row first, alpha multiplied in. Done in squares, so a big picture needs no big layer.
  spritesFor(s, w, h, all, motes, flats = false) {
    const { camera } = s; const two = flats && (this.scene2d.any || !!(s.laid && s.laid.length)); if (!all.length && !motes.length && !two || ['equirect', 'fisheye'].includes(camera.projection)) return null; if (two && this.scene2d.wantsLight && this.scene2d.lighting.scene) this.light(s); const { gl } = this, c = this.canvas, S = 1024, cam = this.view(camera, w, h, null), E = this.eyeFor(cam, w, h, c.clientHeight ? h / c.clientHeight : 1, 1, 1, camera), out = new Uint8Array(w * h * 4); let L = null; try {
      for (let y = 0; y < h; y += S) for (let x = 0; x < w; x += S) { const tw = Math.min(S, w - x), th = Math.min(S, h - y), P = [...E.VP]; for (let i = 0; i < 4; i++) { const v = i * 4; P[v] = P[v] * w / tw + P[v + 3] * ((w - 2 * x) / tw - 1); P[v + 1] = P[v + 1] * h / th + P[v + 3] * ((h - 2 * y) / th - 1); }
        L = this.layerFor(tw, th, L); L.shape = ''; this.fillLayer(L, { ...E, VP: P, w: tw, h: th }, all, [], 'once', motes, s, two); const d = new Uint8Array(tw * th * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, L.out); gl.readPixels(0, 0, tw, th, gl.RGBA, gl.UNSIGNED_BYTE, d); for (let r = 0; r < th; r++) out.set(d.subarray(r * tw * 4, (r + 1) * tw * 4), ((y + r) * w + x) * 4); }
    } finally { this.dropLayer(L); } return out;
  },
  layOver(px, top, raw) { if (top) for (let i = 0; i < px.length; i += 4) { const a = top[i + 3] / 255; if (a || top[i] || top[i + 1] || top[i + 2]) for (let k = 0; k < 4; k++) { const v = top[i + k] / 255; px[i + k] = (k < 3 && raw ? a ? lin(Math.min(1, v / a)) * a : lin(v) : v) + px[i + k] * (1 - a); } } return px; }
});

// ---- particles: fire, smoke, sparks, dust, rain and snow. Only a particle's start is worked out here. Where it is now follows from its start and the time, on the card, so thousands cost next to nothing,
// any moment can be gone to at once, and the same seed and the same times always give the same picture.
const EACH = 512, SPARE = 1e5; // particles in a row of the table, and the most one emitter holds unless told otherwise
const MOTES = {
  fire: { rate: 70, life: [.5, 1.1], speed: [.5, 1.3], angle: .28, radius: .16, gravity: [0, 1.4, 0], drag: .9, size: [.18, .34, .2, .06], vary: .5, colour: [[6, 2.6, .6, 0], [5, 1.5, .25, .4], [2.4, .4, .05, .3], [.3, .03, .01, 0]], blend: 'add', wander: .05, soft: .15 },
  smoke: { rate: 16, life: [2.4, 4.4], speed: [.35, .7], angle: .3, radius: .12, gravity: [0, .12, 0], drag: .3, size: [.2, .7, 1.2], vary: .4, colour: [[.22, .22, .23, 0], [.25, .25, .26, .3], [.32, .32, .33, .16], [.4, .4, .4, 0]], spin: .5, wander: .12, soft: .35 },
  sparks: { rate: 45, life: [.4, 1], speed: [2, 4.5], angle: .6, gravity: -9.8, drag: .5, size: [.03, .015], vary: .5, colour: [[12, 7, 2.5, 1], [8, 2.6, .4, 1], [3, .5, .05, 0]], blend: 'add', stretch: .03, soft: 0 },
  dust: { shape: 'box', box: [6, 2.5, 6], rate: 40, life: [5, 9], speed: [.01, .06], angle: Math.PI, size: .018, vary: .6, colour: [[1, .95, .85, 0], [1, .95, .85, .55], [1, .95, .85, .55], [1, .95, .85, 0]], wander: .18, soft: .05, warm: true },
  rain: { shape: 'box', box: [10, 0, 10], position: [0, 6, 0], rotation: [1, 0, 0, 0], rate: 1200, life: .75, speed: [8, 9.5], angle: .02, size: .014, vary: .4, colour: [.65, .75, .9, .4], stretch: .035, soft: 0, warm: true },
  snow: { shape: 'box', box: [10, 0, 10], position: [0, 6, 0], rotation: [1, 0, 0, 0], rate: 160, life: [6, 8], speed: [.8, 1.1], angle: .15, size: .05, vary: .5, colour: [[1, 1, 1, 0], [1, 1, 1, .9], [1, 1, 1, .9], [1, 1, 1, .9], [1, 1, 1, 0]], wander: .3, soft: .05, warm: true }
};
// a number from 0 to 1 that depends on nothing but these four: whole numbers only, so it is the same on every machine
const chance = (seed, stream, n, k) => { let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b); for (const v of [stream, n, k]) { h ^= Math.imul(v | 0, 0xcc9e2d51); h = Math.imul(h << 13 | h >>> 19, 5) + 0xe6546b64 | 0; h ^= h >>> 16; h = Math.imul(h, 0xc2b2ae35); } h ^= h >>> 13; h = Math.imul(h, 0x27d4eb2f); return ((h ^ h >>> 15) >>> 0) / 4294967296; };
const nameSeed = id => { let h = 7; for (const c of String(id)) h = Math.imul(h, 31) + c.charCodeAt(0) | 0; return h; };
const spanOf = (v, what, least) => { const p = typeof v === 'number' ? [v, v] : [...numbers(v, what, 2, 1)]; if (!(p[0] >= least && p[1] >= p[0])) throw unsure(`${what} is a number, or [least, most], from ${least} up.`); return p; };

class Particles extends Shelf {
  // hold: runs a change now, or after the picture that is being drawn. where: the matrix an emitter stands at, or null when its node is hidden or gone
  constructor(changed, hold = f => f(), where = it => M.trs(it.position, it.rotation, [1, 1, 1])) { super(changed); this.hold = hold; this.where = where; this.clock = 0; }
  get time() { return this.clock; }
  get presets() { return Object.keys(MOTES); }
  set(id, d) { if (!d || typeof d !== 'object') throw unsure('Say what kind of particles: a preset, or a rate, a life and so on.'); if (this.items.has(id)) this.shelve(id); const it = this.read(d, null, id); this.items.set(id, it); this.begin(it, this.clock); this.advance(it, this.clock); this.touch(); return this; }
  // the card's things belong to the run, which every version of an emitter shares
  shelve(id) { const r = this.items.get(id).run; if (r.card) this.old.push(r.card); r.card = null; }
  read(d, was, id) {
    let from = d; if (d.preset != null) { oneOf(d.preset, Object.keys(MOTES), 'preset'); from = { ...MOTES[d.preset], ...d }; }
    const it = { node: null, position: [0, 0, 0], rotation: [0, 0, 0, 1], space: 'world', shape: 'cone', angle: .3, radius: 0, box: [1, 1, 1], rate: 0, bursts: [], duration: Infinity, max: SPARE, life: [1, 1], speed: [1, 1], gravity: [0, 0, 0], wind: [0, 0, 0], drag: 0, wander: 0, size: [.1], vary: 0, spin: 0, stretch: 0, colour: [[1, 1, 1, 1]], image: null, print: 0, blend: 'blend', soft: .1, sort: null, seed: nameSeed(id), warm: false, flat: false, layer: null, order: 0, visible: true, run: null, ...was }, given = k => from[k] !== undefined, old = was ? was.rate : 0;
    if (given('node')) { if (d.node != null && typeof d.node !== 'string' && !Number.isInteger(d.node)) throw unsure('node is a number or a name.'); it.node = from.node; } for (const [k, n] of [['position', 3], ['rotation', 4], ['wind', 3]]) if (given(k)) it[k] = [...numbers(from[k], k, n, 1)]; if (given('box')) it.box = [...numbers(from.box, 'box', 3, 1)].map(Math.abs); { const l = Math.hypot(...it.rotation); if (!l) throw unsure('rotation must be a quaternion: x, y, z, w.'); it.rotation = it.rotation.map(v => v / l); }
    if (given('gravity')) it.gravity = typeof from.gravity === 'number' ? [0, ...numbers([from.gravity], 'gravity', 1), 0] : [...numbers(from.gravity, 'gravity', 3, 1)]; if (given('space')) it.space = oneOf(from.space, ['world', 'local'], 'space'); if (given('shape')) it.shape = oneOf(from.shape, ['cone', 'sphere', 'box'], 'shape'); if (given('blend')) it.blend = oneOf(from.blend, ['blend', 'add'], 'blend');
    for (const [k, most] of [['angle', Math.PI], ['radius', 1e6], ['rate', 1e6], ['drag', 1e4], ['wander', 1e6], ['spin', 1e4], ['stretch', 1e3], ['soft', 1e6], ['vary', 1], ['duration', Infinity]]) if (given(k)) { if (!(from[k] >= 0 && from[k] <= most)) throw unsure(`${k} is a number from 0${most < 1e3 ? ' to ' + +most.toFixed(3) : ' up'}.`); it[k] = +from[k]; }
    if (given('max')) { if (!(from.max >= 1 && from.max <= 1e6)) throw unsure('max is how many there may be at once, from 1 to a million.'); it.max = Math.floor(from.max); } if (given('life')) { it.life = spanOf(from.life, 'life', 0); if (!(it.life[0] > 0 && it.life[1] < 1e5)) throw unsure('life is in seconds, above 0.'); } if (given('speed')) it.speed = spanOf(from.speed, 'speed', 0);
    if (given('size')) { it.size = typeof from.size === 'number' ? [from.size] : [...from.size]; numbers(it.size, 'size', 1); if (!it.size.length || it.size.length > 8 || it.size.some(v => v < 0)) throw unsure('size is a number of metres, or up to eight of them, spread over a life.'); }
    if (given('colour')) { const c = from.colour; it.colour = c && c.length && typeof c[0] === 'object' ? Array.from(c, q => inkOf(q)) : [inkOf(c)]; if (it.colour.length > 8) throw unsure('colour is one colour, or up to eight, spread over a life.'); }
    if (given('bursts')) it.bursts = Array.from(from.bursts || [], b => { if (!b || !(b.count >= 1 && b.count <= 1e6) || !((b.time ?? 0) >= 0) || b.every != null && !(b.every > 0)) throw unsure('Each of bursts is { time, count, every }: seconds from the start, how many, and how often after that.'); return { time: b.time ?? 0, count: Math.floor(b.count), every: b.every || 0 }; });
    if (given('image')) { const p = from.image; if (p != null && !isPicture(p)) throw unsure('image must be a picture that has already loaded: an image, a canvas, an ImageBitmap, or { width, height, data }.'); if (p && p.data && p.data.length !== p.width * p.height * 4) throw unsure('The image has the wrong number of dots.'); it.image = p ? p.close ? stillOf(p) : p : null; it.print = ++prints; }
    if (given('seed')) { if (!Number.isInteger(from.seed)) throw unsure('seed is a whole number.'); it.seed = from.seed; } if (given('sort')) it.sort = from.sort == null ? null : !!from.sort; for (const k of ['warm', 'visible', 'flat']) if (given(k)) it[k] = !!from[k]; if (given('layer')) { if (from.layer != null && typeof from.layer !== 'string' && !Number.isFinite(from.layer)) throw unsure('layer is a name or a number, as for sprites, or null.'); it.layer = from.layer; } if (given('order')) { if (!Number.isFinite(from.order)) throw unsure('order is a number.'); it.order = from.order; }
    if (was) { const r = it.run; if (it.rate !== old) { r.from = this.clock + (old > 0 && it.rate > 0 ? Math.max(0, r.from + r.k / old - this.clock) * old / it.rate : 0); r.k = 0; r.stream++; } /* the wait for the next one is stretched, not begun again */ if (given('bursts')) r.b = it.bursts.map(b => b.every ? Math.max(0, Math.ceil((this.clock - r.at - b.time) / b.every)) : r.at + b.time < this.clock ? 1 : 0); } return it;
  }
  // Start an emitter at a moment, with nothing in the air yet.
  begin(it, at) { const card = it.run && it.run.card, early = it.warm ? it.life[1] : 0; it.run = { at, from: at - early, base: at - early, t: null, k: 0, stream: 0, hand: 0, b: it.bursts.map(() => 0), cap: 0, head: 0, tail: 0, sent: 0, data: null, place: null, order: null, card }; }
  // Go on by some seconds, or to a moment. Going to before an emitter was added takes it to have begun at 0, so a film can be drawn from the start.
  step(seconds) { if (!(seconds >= 0 && seconds < 1e9)) throw unsure('step() takes the seconds since the last one, 0 or more. To go back, use seek().'); this.hold(() => { this.clock += seconds; for (const it of this.items.values()) this.advance(it, this.clock); if (this.items.size) this.touch(); }); return this; }
  seek(time) { if (!Number.isFinite(time)) throw unsure('seek() takes a time in seconds.'); this.hold(() => { this.clock = time; for (const it of this.items.values()) { this.begin(it, it.run.at <= time ? it.run.at : Math.min(0, time)); this.advance(it, time); } if (this.items.size) this.touch(); }); return this; }
  // some more at once, now
  burst(id, count = 20) { if (!this.items.has(id)) throw unsure(`There are no particles called ${id}: set() them first.`); if (!(count >= 1 && count <= 1e6)) throw unsure('burst() takes how many, 1 or more.'); this.hold(() => { const it = this.items.get(id); if (!it) return; const m = this.where(it), r = it.run; if (!m) return; for (let i = 0; i < Math.floor(count); i++) this.start(it, this.clock, 7919, r.hand++, m); this.touch(); }); return this; }
  update(id, d) { const it = this.items.get(id); if (it) this.hold(() => this.advance(it, this.clock)); return super.update(id, d); }
  // how many are in the air
  count(id) { const n = it => { const r = it.run; let c = 0; for (let i = r.tail; i < r.head; i++) { const o = i % r.cap * 12, t = this.clock - r.base - r.data[o + 3]; if (t >= 0 && t < r.data[o + 7]) c++; } return c; }; if (id === undefined) return [...this.items.values()].reduce((s, it) => s + n(it), 0); return this.items.has(id) ? n(this.items.get(id)) : 0; }
  // where each of them is now, three numbers for each, in the world (or the emitter's own space when that is local). For games that want to know, and for tests
  positions(id) { const it = this.items.get(id); if (!it) return new Float32Array(0); const r = it.run, out = [], p = [0, 0, 0]; for (let i = r.tail; i < r.head; i++) if (this.spot(it, i % r.cap, this.clock, p)) out.push(...p); return Float32Array.from(out); }
  forget(gone, names) { for (const [id, it] of [...this.items]) if (it.node != null && (gone.has(it.node) || names.has(it.node))) this.remove(id); }
  // laid: those on a layer of the flat things (82), which are drawn among them, or the rest
  shown(laid = false) { const out = []; for (const it of this.items.values()) if (it.visible && it.run.head > it.run.tail && laid === (it.layer != null)) out.push(it); return out; }

  // Every particle that set off up to now. Its moment and its numbers come from how many went before it, not from how long the steps are.
  advance(it, to) {
    const r = it.run, m = this.where(it), long = it.life[1], first = to - long, due = [], from = r.t; if (to - r.base > 1000) this.rebase(r, to); if (from !== null && to < from) return;
    if (it.rate > 0) { const end = Math.min(to, r.at + it.duration); if (r.from + r.k / it.rate < first) r.k = Math.ceil((first - r.from) * it.rate); for (let t; (t = r.from + r.k / it.rate) <= end; r.k++) if (t >= first) due.push([t, r.stream, r.k]); }
    it.bursts.forEach((b, j) => { if (b.every && r.at + b.time + r.b[j] * b.every < first) r.b[j] = Math.ceil((first - r.at - b.time) / b.every); for (let t; (t = r.at + b.time + r.b[j] * b.every) <= to && (b.every || !r.b[j]) && t <= r.at + it.duration; r.b[j]++) if (t >= first) for (let c = 0; c < b.count; c++) due.push([t, 1000 + j, r.b[j] * b.count + c]); }); if (it.bursts.length) due.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    const was = r.place; r.t = to; r.place = m; if (m && due.length) { const goes = was && from !== null && to > from && it.space === 'world' && [12, 13, 14].some(k => was[k] !== m[k]); for (const [t, stream, k] of due) { let at = m; if (goes && t > from) { const f = (t - from) / (to - from); at = [...m]; for (const q of [12, 13, 14]) at[q] = was[q] + (m[q] - was[q]) * f; } this.start(it, t, stream, k, at); } } // one that follows a node leaves an even trail
    while (r.tail < r.head) { const o = r.tail % r.cap * 12; if (r.base + r.data[o + 3] + r.data[o + 7] > to) break; r.tail++; }
  }
  // times are kept from a moment not long ago, as the card's numbers are only good to seven figures
  rebase(r, to) { const by = to - r.base; for (let i = r.tail; i < r.head; i++) r.data[i % r.cap * 12 + 3] -= by; r.base = to; r.sent = r.tail; }
  start(it, time, stream, n, m) {
    const r = it.run, R = k => chance(it.seed, stream, n, k); let p = [0, 0, 0], d; if (r.head - r.tail >= r.cap) this.grow(it, r);
    const up = 1 - R(0) * (1 - Math.cos(it.angle)), side = Math.sqrt(Math.max(0, 1 - up * up)), turn = R(1) * 2 * Math.PI; d = [side * Math.cos(turn), up, side * Math.sin(turn)];
    if (it.shape === 'box') p = [0, 1, 2].map(k => (R(2 + k) - .5) * it.box[k]); else if (it.shape === 'sphere') { const y = 1 - 2 * R(2), s = Math.sqrt(Math.max(0, 1 - y * y)), a = R(3) * 2 * Math.PI, q = it.radius * Math.cbrt(R(4)); d = [s * Math.cos(a), y, s * Math.sin(a)]; p = d.map(v => v * q); } else if (it.radius && !it.flat) { const q = it.radius * Math.sqrt(R(2)), a = R(3) * 2 * Math.PI; p = [q * Math.cos(a), 0, q * Math.sin(a)]; }
    if (it.flat) { const a = it.shape === 'sphere' ? R(3) * 2 * Math.PI : (R(1) * 2 - 1) * it.angle; if (it.shape !== 'sphere') d = [Math.sin(a), Math.cos(a), 0]; else d = [Math.cos(a), Math.sin(a), 0]; if (it.shape === 'sphere') p = d.map(v => v * it.radius * Math.sqrt(R(4))); else if (it.shape === 'box') p[2] = 0; else p = [(R(2) * 2 - 1) * it.radius, 0, 0]; } // held to the x and y plane it stands in
    if (it.space === 'world') { p = M.point(m, p); d = V.norm([0, 1, 2].map(k => m[k] * d[0] + m[4 + k] * d[1] + m[8 + k] * d[2])); } const v = it.speed[0] + (it.speed[1] - it.speed[0]) * R(5), D = r.data, o = r.head++ % r.cap * 12; for (let k = 0; k < 3; k++) { D[o + k] = p[k]; D[o + 4 + k] = d[k] * v; D[o + 8 + k] = R(7 + k); } D[o + 3] = time - r.base; D[o + 7] = it.life[0] + (it.life[1] - it.life[0]) * R(6); D[o + 11] = R(10);
  }
  // twice the room, or, at the most there may be, the oldest makes way
  grow(it, r) { if (r.cap >= it.max) { r.tail++; return; } const cap = Math.min(it.max, Math.max(64, r.cap * 2, Math.ceil(it.rate * it.life[1] * 1.1) + 16)), D = new Float32Array(cap * 12), n = r.head - r.tail; for (let i = 0; i < n; i++) { const o = (r.tail + i) % r.cap * 12; D.set(r.data.subarray(o, o + 12), i * 12); } r.data = D; r.cap = cap; r.tail = 0; r.head = n; r.sent = 0; }
  // the same sum as on the card: where one is, or false when it has not set off or is done
  spot(it, i, time, out) {
    const r = it.run, D = r.data, o = i * 12, t = time - r.base - D[o + 3]; if (t < 0 || t >= D[o + 7]) return false; const k = it.drag, f = k < 1e-3 ? t : (1 - Math.exp(-k * t)) / k, h = k < 1e-3 ? t * t / 2 : (t - f) / k; for (let j = 0; j < 3; j++) out[j] = D[o + j] + D[o + 4 + j] * f + (it.gravity[j] + k * it.wind[j]) * h;
    if (it.wander) { const a = D[o + 10] * 2 * Math.PI, b = D[o + 11] * 2 * Math.PI, s = 2.1 * t; out[0] += it.wander * (Math.sin(a + s * (.7 + .6 * D[o + 11])) - Math.sin(a)); out[2] += it.wander * (Math.sin(b + s * (.7 + .6 * D[o + 10])) - Math.sin(b)); } return true;
  }
}

Object.assign(Engine.prototype, {
  moteAt(it) { let B = null; if (it.node != null) { const { flat } = this; if (!flat) return null; const N = flat.model.nodes, i = typeof it.node === 'number' ? it.node : N.findIndex(n => n.name === it.node); if (!N[i] || N[i].gone || flat.hides(i)) return null; B = flat.world[i]; } const m = M.trs(it.position, it.rotation, [1, 1, 1]); return B ? M.mul(B, m) : m; },
  motesFor(s) { return s.motes || this.particles.shown(); },
  // Particles over a picture in linear light: into a target of their own, with the depth the model left behind.
  drawMotes(F, s, cam, VP, list, soft) {
    const { g, gl } = this, { w, h } = F; if (!F.moteT) { F.moteT = g.tex2(w, h, gl.RGBA16F, 0, 0, null, gl.LINEAR); F.moteF = g.fbo([F.moteT], F.ms ? null : F.d); } gl.bindFramebuffer(gl.FRAMEBUFFER, F.ms ? F.draw : F.moteF); gl.viewport(0, 0, w, h); gl.colorMask(true, true, true, true); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false);
    this.over(); this.putMotes(cam, VP, list, { uInk: false, uClear: !s.back[3], uGeo: soft ? F.geoT : null }, soft); gl.depthMask(true); gl.disable(gl.BLEND); if (F.ms) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, F.draw); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, F.moteF); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); } return F.moteT;
  },
  // Particles on the layer over a traced picture, which has no depth of its own: the tone curve goes on here, and edges are not soft.
  layMotes(E, list, s) { const { gl } = this, o = s.options; gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); this.over(); this.putMotes(E.cam, E.VP, list, { uInk: true, uClear: s.back ? !s.back[3] : false, uExp: 2 ** o.exposure, uView: viewNo(o.view) }, false); },
  putMotes(cam, VP, list, vals, soft) {
    const { g, gl } = this, clock = this.particles.clock, all = []; for (const it of list) { const m = it.space === 'local' ? this.moteAt(it) : M.id(); if (!m) continue; const c = it.space === 'local' ? m : it.run.place || M.id(); all.push({ it, m, z: V.dot(V.sub([c[12], c[13], c[14]], cam.eye), cam.fwd) }); } all.sort((a, b) => b.z - a.z); if (!all.length) return; const cards = all.map(({ it }) => this.moteOnCard(it)), q = g.use('mote');
    g.set(q, { ...vals, uVP: VP, uEye: [...cam.eye, cam.flat ? 0 : 1], uFwd: cam.fwd, uX: cam.m.slice(0, 3), uY: cam.m.slice(4, 7) });
    all.forEach(({ it, m }, i) => {
      const r = it.run, card = cards[i], n = r.head - r.tail, sort = it.sort ?? it.blend === 'blend'; let pull = [0, 1, 2].map(k => it.gravity[k] + it.drag * it.wind[k]); if (it.space === 'local') { const l = [0, 4, 8].map(c => m[c] ** 2 + m[c + 1] ** 2 + m[c + 2] ** 2 || 1); pull = [0, 4, 8].map((c, k) => (m[c] * pull[0] + m[c + 1] * pull[1] + m[c + 2] * pull[2]) / l[k]); } // it falls down in the world, however the emitter is turned
      if (sort) this.sortMotes(it, m, cam, card, clock, pull); const cols = new Float32Array(32), sizes = new Float32Array(8); it.colour.forEach((c, k) => cols.set(c, k * 4)); sizes.set(it.size);
      g.set(q, { uD: card.t, uAt: m, uPull: pull, uNow: clock - r.base, uDrag: it.drag, uStretch: it.stretch, uSpin: it.spin, uWander: it.wander, uVary: it.vary, uFirst: r.tail % r.cap, uCap: r.cap, uSorted: sort, uCols: cols, uColN: it.colour.length, uSizes: sizes, uSizeN: it.size.length, uC: card.pic, uPic: !!card.pic, uAdd: it.blend === 'add', uSoft: soft ? it.soft : 0 }); gl.bindVertexArray(sort ? card.vao : g.vao); if (!sort) gl.vertexAttribI4ui(7, 0, 0, 0, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    }); gl.bindVertexArray(null);
  },
  // the far ones first: put in order by distance, in a thousand steps, which is plenty for things this soft
  sortMotes(it, m, cam, card, clock, pull) {
    const { gl } = this, r = it.run, n = r.head - r.tail, key = `${clock} ${r.head} ${r.tail} ${cam.eye} ${cam.fwd} ${it.space === 'local' ? m : ''}`; if (card.sorted === key) return; card.sorted = key; const K = 1024; if (!r.order || r.order.length < n) { r.order = new Uint32Array(r.cap); r.far = new Float32Array(r.cap); r.box = new Uint32Array(K + 1); } const { far, box, order } = r, p = [0, 0, 0], as = it.space === 'local' ? { ...it, gravity: pull, wind: [0, 0, 0] } : it, f = cam.fwd; let lo = Infinity, hi = -Infinity;
    const X = [0, 4, 8, 12].map(c => m[c] * f[0] + m[c + 1] * f[1] + m[c + 2] * f[2]); for (let i = 0; i < n; i++) { const z = far[i] = this.particles.spot(as, (r.tail + i) % r.cap, clock, p) ? X[0] * p[0] + X[1] * p[1] + X[2] * p[2] + X[3] : NaN; if (z < lo) lo = z; if (z > hi) hi = z; }
    const k = hi > lo ? (K - 1) / (hi - lo) : 0, at = i => far[i] === far[i] ? (hi - far[i]) * k | 0 : K - 1; box.fill(0); for (let i = 0; i < n; i++) box[at(i) + 1]++; for (let i = 0; i < K; i++) box[i + 1] += box[i]; for (let i = 0; i < n; i++) order[box[at(i)]++] = (r.tail + i) % r.cap; gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, card.b); gl.bufferData(gl.ARRAY_BUFFER, order.subarray(0, n), gl.DYNAMIC_DRAW);
  },
  // the table of particles, where only the rows with new ones in are sent, and the picture
  moteOnCard(it) {
    const { g, gl } = this, r = it.run; let c = r.card; if (!c || c.g !== g || c.cap !== r.cap) { const pic = c && c.g === g ? c.pic : null; if (c && c.g === g) g.free(c.t, c.b, c.vao); const t = g.tex2(EACH * 3, Math.ceil(r.cap / EACH), gl.RGBA32F, 0, 0, null), b = g.hold('Buffer', gl.createBuffer(), 0), vao = g.hold('VertexArray', gl.createVertexArray(), 0); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(7); gl.vertexAttribIPointer(7, 1, gl.UNSIGNED_INT, 0, 0); gl.vertexAttribDivisor(7, 1); gl.bindVertexArray(null); c = r.card = { g, cap: r.cap, t, b, vao, pic, print: pic ? c.print : 0, held: [] }; r.sent = r.tail; }
    const from = Math.max(r.sent, r.tail); if (from < r.head) { this.plainDots(); gl.bindTexture(gl.TEXTURE_2D, c.t); const row = (y, n) => { for (let k = y; k < y + n; k++) { const wide = Math.min(EACH, r.cap - k * EACH); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, k, wide * 3, 1, gl.RGBA, gl.FLOAT, r.data, k * EACH * 12); } }, a = from % r.cap, b = (r.head - 1) % r.cap, last = Math.floor((r.cap - 1) / EACH), A = Math.floor(a / EACH), B = Math.floor(b / EACH); if (r.head - from >= r.cap || a > b && A <= B) row(0, last + 1); else if (a <= b) row(A, B - A + 1); else { row(A, last - A + 1); row(0, B + 1); } r.sent = r.head; }
    if (it.print !== c.print) { g.free(c.pic); c.pic = null; c.print = it.print; if (it.image) { const p = it.image, w = p.videoWidth || p.naturalWidth || p.width, h = p.videoHeight || p.naturalHeight || p.height, lv = Math.floor(Math.log2(Math.max(w, h))) + 1; if (w > g.max || h > g.max) throw new FuseError('too-big', `A particle's picture can be ${g.max} dots across at most here.`); c.pic = g.tex2(w, h, gl.SRGB8_ALPHA8, 0, 0, null, gl.LINEAR, lv); this.plainDots(); gl.bindTexture(gl.TEXTURE_2D, c.pic); if (p.data && !p.close) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, ArrayBuffer.isView(p.data) ? p.data : Uint8Array.from(p.data)); else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, stillOf(p, w, h)); if (lv > 1) gl.generateMipmap(gl.TEXTURE_2D); } }
    c.held = [c.t, c.b, c.vao, c.pic]; return c;
  }
});

// ---- models we made ourselves, worked out by code each time they are asked for
function dice(seed) { let s = seed | 0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const bumps = (x, y, z) => Math.sin(x * 1.7 + 1.3 * Math.sin(y * 1.1 + z)) * Math.sin(y * 1.9 + 1.1 * Math.sin(z * 1.3 + x * .7)) + .5 * Math.sin(z * 3.1 + 1.7 * Math.sin(x * 2.3)) * Math.sin(x * 2.9 + y * 1.3);
// a sheet of points bent into a shape; joined where it wraps round
function sheet(nu, nv, f, o = {}) {
  const P = new Float32Array((nu + 1) * (nv + 1) * 3), T = new Float32Array((nu + 1) * (nv + 1) * 2), I = []; for (let j = 0, k = 0; j <= nv; j++) for (let i = 0; i <= nu; i++, k++) { P.set(f(o.wrapU && i === nu ? 0 : i / nu, o.wrapV && j === nv ? 0 : j / nv), k * 3); T[k * 2] = i / nu; T[k * 2 + 1] = j / nv; }
  const w = nu + 1; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * w + i; o.flip ? I.push(a, a + w, a + 1, a + 1, a + w, a + w + 1) : I.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); } const idx = Uint32Array.from(I).filter(() => true), keep = []; for (let t = 0; t < idx.length; t += 3) { const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3], same = (x, y) => P[x] === P[y] && P[x + 1] === P[y + 1] && P[x + 2] === P[y + 2]; if (!same(a, b) && !same(b, c) && !same(a, c)) keep.push(idx[t], idx[t + 1], idx[t + 2]); } const ix = Uint32Array.from(keep); return { positions: P, uvs: T, indices: ix, normals: normalsFor(P, ix) };
}
const TAU = Math.PI * 2, ball = (r, n = 48, at = [0, 0, 0]) => sheet(n * 2, n, (u, v) => { const t = v * Math.PI, s = v === 0 || v === 1 ? 0 : Math.sin(t); return [at[0] + r * s * Math.sin(u * TAU), at[1] + r * Math.cos(t), at[2] + r * s * Math.cos(u * TAU)]; }, { wrapU: true, flip: true });
const spin = (pts, n = 64, at = [0, 0, 0]) => { const m = []; for (let i = 0; i < pts.length; i++) { const p = pts[i]; if (i && p[2]) m.push([p[0], p[1]]); m.push([p[0], p[1]]); } return sheet(n, m.length - 1, (u, v) => { const p = m[Math.min(m.length - 1, Math.round(v * (m.length - 1)))]; return [at[0] + p[0] * Math.sin(u * TAU), at[1] + p[1], at[2] + p[0] * Math.cos(u * TAU)]; }, { wrapU: true, flip: true }); };
const cube = (x, y, z, w, h, d) => { const p = [], n = [], i = []; for (const [a, s] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) { const b = (a + 1) % 3, c = (a + 2) % 3, k = p.length / 3, H = [w / 2, h / 2, d / 2], C = [x, y, z]; for (const [q, r] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const v = [0, 0, 0], m = [0, 0, 0]; v[a] = C[a] + s * H[a]; v[b] = C[b] + q * H[b]; v[c] = C[c] + r * H[c]; m[a] = s; p.push(...v); n.push(...m); } s > 0 ? i.push(k, k + 1, k + 2, k, k + 2, k + 3) : i.push(k, k + 2, k + 1, k, k + 3, k + 2); } return { positions: Float32Array.from(p), normals: Float32Array.from(n), indices: Uint32Array.from(i) }; };
function join(list) { const n = list.reduce((s, m) => s + m.positions.length / 3, 0), P = new Float32Array(n * 3), N = new Float32Array(n * 3), I = []; let v = 0; for (const m of list) { P.set(m.positions, v * 3); N.set(m.normals, v * 3); for (const k of m.indices) I.push(k + v); v += m.positions.length / 3; } return { positions: P, normals: N, indices: Uint32Array.from(I), ...(list.every(m => m.uvs) ? { uvs: Float32Array.from(list.flatMap(m => [...m.uvs])) } : {}) }; }
const paint = (w, h, f) => { const d = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = f((x + .5) / w, (y + .5) / h, x, y); d.set([c[0] * 255, c[1] * 255, c[2] * 255, (c[3] ?? 1) * 255].map(v => clamp(Math.round(v), 0, 255)), (y * w + x) * 4); } return { bitmap: { data: d, width: w, height: h } }; };
const relief = (w, h, f, k) => paint(w, h, (u, v) => { const e = 1 / w, a = (f(u - e, v) - f(u + e, v)) * k, b = (f(u, v + e) - f(u, v - e)) * k, l = Math.hypot(a, b, 1); return [a / l * .5 + .5, b / l * .5 + .5, 1 / l * .5 + .5]; });

function doughnut() {
  const R = dice(1222), ring = .028, dough = (u, v) => { const a = u * TAU, t = v * TAU, w = 1 + .035 * bumps(Math.cos(a) * 3, Math.sin(a) * 3, Math.cos(t) * 1.5), r = .0155 * w, up = Math.sin(t), y = up > 0 ? up * .92 : up * .82, q = ring + Math.cos(t) * r; return [q * Math.sin(a), y * r + .0125, q * Math.cos(a)]; };
  const edge = a => .0016 * Math.sin(a * 5 + 1) + .0024 * Math.sin(a * 9 + 2.2 * Math.sin(a * 2)) + .0018 * Math.sin(a * 14 + .7), icing = (u, v) => { const a = u * TAU, spread = 1.62 + edge(a) * 95, t = Math.PI / 2 + (v * 2 - 1) * spread, k = Math.abs(v * 2 - 1), thick = .0011 + .0010 * smooth(.72, .93, k), end = Math.sqrt(Math.max(0, 1 - Math.pow(smooth(.93, 1, k), 2))), w = 1 + .035 * bumps(Math.cos(a) * 3, Math.sin(a) * 3, Math.cos(t) * 1.5), r = .0155 * w + thick * end - .0003 + .00018 * bumps(Math.cos(a) * 9, Math.sin(a) * 9, t * 2) * end, up = Math.sin(t), y = up > 0 ? up * .92 : up * .82, q = ring + Math.cos(t) * r; return [q * Math.sin(a), y * r + .0125, q * Math.cos(a)]; };
  const crust = paint(1024, 512, (u, v) => { const t = v * TAU, band = Math.exp(-Math.pow((Math.sin(t) - .02) / .17, 2)), n = .5 + .5 * bumps(Math.cos(u * TAU) * 14, Math.sin(u * TAU) * 14, Math.cos(t) * 9), f = .5 + .5 * bumps(Math.cos(u * TAU) * 60, Math.sin(u * TAU) * 60, Math.cos(t) * 34), c = mix3([.62, .34, .12], [.80, .52, .24], n * .7 + f * .3); return mix3(c, [.95, .78, .50], band * .75); }), pores = relief(1024, 512, (u, v) => bumps(Math.cos(u * TAU) * 75, Math.sin(u * TAU) * 75, Math.cos(v * TAU) * 42 + Math.sin(v * TAU) * 9) * .5 + bumps(Math.cos(u * TAU) * 28, Math.sin(u * TAU) * 28, Math.sin(v * TAU) * 16), 1.4);
  const names = ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'White', 'Pink'], cols = [[.72, .03, .05], [.88, .26, .02], [.90, .62, .04], [.12, .52, .10], [.04, .28, .72], [.88, .86, .82], [.86, .22, .42]], sets = names.map(() => []), put = []; let tries = 0;
  while (put.length < 190 && tries++ < 6000) { const u = R(), v = .16 + R() * .68, p = icing(u, v), a = icing(u + .001, v), b = icing(u, v + .001), n = V.norm(V.cross(V.sub(b, p), V.sub(a, p))), t0 = V.norm(V.sub(a, p)), t1 = V.cross(n, t0), an = R() * TAU, d = V.add(V.mul(t0, Math.cos(an)), V.mul(t1, Math.sin(an))), r = .00072, L = .0021 + R() * .0007, c = V.add(p, V.mul(n[1] < 0 ? V.mul(n, -1) : n, r * .72)); if (put.some(q => V.len(V.sub(q.c, c)) < .0028)) continue; put.push({ c }); const up = V.norm(V.cross(d, n)), nn = V.cross(d, up); sets[Math.floor(R() * names.length)].push(sheet(12, 12, (x, y) => { const q = y * 2 - 1, k = Math.min(1, Math.abs(q) * 1.0), cap = k > .6 ? (k - .6) / .4 : 0, rad = y === 0 || y === 1 ? 0 : r * Math.sqrt(1 - cap * cap), al = Math.sign(q) * (Math.min(k, .6) / .6 * L + (Math.sin(cap * Math.PI / 2)) * r * .9), s = x * TAU; return V.add(c, V.add(V.mul(d, al), V.add(V.mul(up, Math.cos(s) * rad), V.mul(nn, Math.sin(s) * rad)))); }, { wrapU: true })); }
  const plate = spin([[0, .0035], [.034, .0035], [.040, .0042], [.052, .0088], [.0625, .0122], [.0640, .0122], [.0645, .0112], [.056, .0066], [.044, .0012], [.040, 0], [.036, 0], [.034, .0008], [0, .0008]].reverse(), 128), crumbs = []; for (let i = 0; i < 16; i++) { const a = R() * TAU, r = .043 + R() * .012, s = .0003 + R() * .0006; crumbs.push(ball(s, 7, [Math.sin(a) * r, (r < .052 ? .0042 + (r - .04) * .385 : .0088) + s * .8, Math.cos(a) * r])); }
  const lift = m => { for (let i = 1; i < m.positions.length; i += 3) m.positions[i] += .0022; return m; };
  const D = lift(sheet(224, 112, dough, { wrapU: true, wrapV: true, flip: true })), Ic = lift(sheet(288, 96, icing, { wrapU: true, flip: true }));
  return { name: 'Doughnut', pictures: [crust, pores], materials: [{ name: 'Dough', colour: [1, 1, 1, 1], roughness: .62, normalScale: .55, tex: { colour: PLAIN(0), normal: PLAIN(1) } }, { name: 'Pink icing', colour: [.88, .20, .34, 1], roughness: .24, clearcoat: .5, clearcoatRoughness: .08 }, { name: 'Glazed plate', colour: [.78, .77, .73, 1], roughness: .16, clearcoat: .4 }, ...names.map((n, i) => ({ name: `${n} sprinkles`, colour: [...cols[i], 1], roughness: .28 }))], meshes: [{ name: 'Dough', ...D, material: 0 }, { name: 'Icing', ...Ic, material: 1 }, { name: 'Plate', ...plate, material: 2 }, { name: 'Crumbs', ...join(crumbs), material: 0 }, ...sets.map((s, i) => ({ name: `${names[i]} sprinkles`, ...lift(join(s)), material: 3 + i }))] };
}
function materials() {
  const rows = [['Gold', { colour: [1, .71, .29], metallic: 1, roughness: .12 }], ['Brushed steel', { colour: [.60, .62, .65], metallic: 1, roughness: .42 }], ['Copper', { colour: [.95, .50, .32], metallic: 1, roughness: .25 }], ['Glass', { colour: [1, 1, 1], roughness: .03, transmission: 1, ior: 1.5 }], ['Green bottle glass', { colour: [1, 1, 1], roughness: .05, transmission: 1, ior: 1.52, attenuation: [.18, .72, .34], attenuationDistance: .7 }], ['Frosted glass', { colour: [.95, .98, 1], roughness: .42, transmission: 1, ior: 1.45 }], ['Car paint', { colour: [.55, .02, .03], metallic: .35, roughness: .42, clearcoat: 1, clearcoatRoughness: .03 }], ['Teal plastic', { colour: [.02, .36, .36], roughness: .3 }], ['Chalk', { colour: [.82, .80, .76], roughness: 1 }], ['Rubber', { colour: [.035, .035, .04], roughness: .7 }], ['Chequered tile', { colour: [1, 1, 1], roughness: .18, tex: { colour: PLAIN(0) } }], ['Lamp', { colour: [.1, .1, .1], emission: [7, 4.2, 1.8], roughness: 1 }]], M0 = [], me = [];
  rows.forEach(([name, m], i) => { M0.push({ name, ...m }); me.push({ name, ...ball(.42, 48, [(i % 4 - 1.5) * 1, .42, (Math.floor(i / 4) - 1) * 1]), material: i }); }); return { name: 'Twelve materials', pictures: [paint(256, 128, (u, v) => (Math.floor(u * 16) + Math.floor(v * 8)) % 2 ? [.9, .88, .84] : [.10, .19, .30])], materials: M0, meshes: me };
}
function knot() { // 260,000 triangles
  const c = t => { const a = t * TAU * 2, b = t * TAU * 3, r = 1 + .42 * Math.cos(b); return [r * Math.cos(a), .55 * Math.sin(b), r * Math.sin(a)]; }, f = (u, v) => { const p = c(u), t = V.norm(V.sub(c(u + .0005), c(u - .0005))), n = V.norm(V.cross(t, [0, 1, 0])), b = V.cross(n, t), a = v * TAU, tw = a + u * TAU * 6, rib = .5 + .5 * Math.cos(tw * 6), r = .20 + .022 * Math.pow(rib, 3) + .006 * Math.sin(u * TAU * 90) * (1 - rib); return V.add(p, V.add(V.mul(n, Math.cos(a) * r), V.mul(b, Math.sin(a) * r))); }; const m = sheet(1300, 100, f, { wrapU: true, wrapV: true, flip: false }); for (let i = 1; i < m.positions.length; i += 3) m.positions[i] += .8;
  return { name: 'Bronze knot, 260,000 triangles', materials: [{ name: 'Old bronze', colour: [.72, .46, .22], metallic: 1, roughness: .32 }], meshes: [{ name: 'Knot', ...m, material: 0 }] };
}
function windmill() {
  const stone = paint(256, 256, (u, v) => { const row = Math.floor(v * 16), x = u * 12 + (row % 2) * .5, e = Math.min(Math.abs(x - Math.round(x)) * 2.2, Math.abs(v * 16 - Math.round(v * 16)) * 2), k = Math.sin(Math.floor(x) * 12.9 + row * 78.2) * 43758.5, r = k - Math.floor(k); return e < .10 ? [.52, .49, .44] : mix3([.74, .69, .60], [.88, .84, .76], r); }), M0 = [{ name: 'Pale stone', colour: [1, 1, 1], roughness: .9, tex: { colour: PLAIN(0) } }, { name: 'Red cap', colour: [.52, .08, .05], roughness: .5 }, { name: 'Timber', colour: [.30, .16, .07], roughness: .7 }, { name: 'Sailcloth', colour: [.90, .87, .78], roughness: .95, doubleSided: true }, { name: 'Window', colour: [.02, .02, .03], emission: [1.6, .9, .35], roughness: .3 }, { name: 'Grass', colour: [.16, .34, .08], roughness: 1 }];
  const tower = spin([[0, 0, 1], [1.05, 0, 1], [.66, 2.6, 1], [0, 2.6]], 40), cap = spin([[0, 2.6, 1], [.80, 2.6, 1], [.80, 2.72], [.70, 3.0], [.46, 3.28], [.18, 3.42], [0, 3.45]], 40), hill = spin([[0, -.45], [2.6, -.45, 1], [2.55, -.22], [2.1, -.06], [1.4, 0], [0, .01]], 56), sails = [], cloth = []; for (let k = 0; k < 4; k++) { const a = k * TAU / 4, turn = m => { for (const q of [m.positions, m.normals]) for (let i = 0; i < q.length; i += 3) { const x = q[i], y = q[i + 1]; q[i] = x * Math.cos(a) - y * Math.sin(a); q[i + 1] = x * Math.sin(a) + y * Math.cos(a); } return m; }; sails.push(turn(cube(0, .95, 0, .07, 1.9, .06))); for (let i = 0; i < 6; i++) sails.push(turn(cube(.19, .45 + i * .27, .01, .40, .025, .025))); cloth.push(turn(cube(.20, 1.13, -.012, .36, 1.42, .012))); }
  sails.push(cube(0, 0, 0, .2, .2, .16)); const door = cube(0, .42, .93, .42, .84, .14), win = join([cube(0, 1.5, .80, .24, .30, .10), cube(0, 2.15, .69, .2, .24, .10)]);
  return { name: 'Windmill', pictures: [stone], materials: M0, meshes: [{ name: 'Hill', ...hill, material: 5 }, { name: 'Tower', ...tower, material: 0 }, { name: 'Cap', ...cap, material: 1 }, { name: 'Door', ...door, material: 2 }, { name: 'Windows', ...win, material: 4 }, { name: 'Sails', ...join(sails), material: 2 }, { name: 'Cloth', ...join(cloth), material: 3 }],
    nodes: [{ name: 'Hill', mesh: 0 }, { name: 'Tower', mesh: 1 }, { name: 'Cap', mesh: 2 }, { name: 'Door', mesh: 3 }, { name: 'Windows', mesh: 4 }, { name: 'Axle', t: [0, 2.95, .92], children: [6, 7] }, { name: 'Sails', mesh: 5 }, { name: 'Cloth', mesh: 6 }], animations: [{ name: 'Turning', seconds: 8, tracks: [{ node: 5, path: 'rotation', how: 'LINEAR', time: Float32Array.from([0, 2, 4, 6, 8]), value: Float32Array.from([0, 1, 2, 3, 4].flatMap(k => [0, 0, -Math.sin(k * TAU / 8), Math.cos(k * TAU / 8)])) }] }] };
}
const SAMPLES = { doughnut: ['Pink doughnut', doughnut], materials: ['Twelve materials', materials], knot: ['Bronze knot, 260,000 triangles', knot], windmill: ['Windmill, moving', windmill] };
FuseEngine.samples = Object.keys(SAMPLES); FuseEngine.sampleNames = Object.fromEntries(Object.entries(SAMPLES).map(([k, v]) => [k, v[0]])); FuseEngine.sample = name => { if (!SAMPLES[name]) throw new FuseError('bad-file', `There is no sample called ${name}.`); return SAMPLES[name][1](); };
FuseEngine.shapes = { sheet, ball, spin, cube, join }; FuseEngine.addSample = (key, name, make) => { SAMPLES[key] = [name, make]; if (!FuseEngine.samples.includes(key)) FuseEngine.samples.push(key); FuseEngine.sampleNames[key] = name; };

// ---- sheets saved by other tools: the JSON from Aseprite, TexturePacker and the many that write the same, as the frames, names and animations setSheet() wants.
// Give it beside the picture: setSheet('hero', { image, atlas }). What you say yourself wins.
function atlasFrom(json) {
  let J = json; if (typeof J === 'string') { try { J = JSON.parse(J); } catch { throw unsure('atlas is not JSON that can be read.'); } } if (J && Array.isArray(J.textures)) { if (J.textures.length !== 1) throw unsure('This atlas has more than one picture: make a sheet of each, from its own part of textures.'); J = { ...J.textures[0], meta: J.meta }; }
  const list = J && J.frames && typeof J.frames === 'object' ? Array.isArray(J.frames) ? J.frames.map((f, i) => [f.filename ?? String(i), f]) : Object.entries(J.frames) : null; if (!list || !list.length || !list.every(([, f]) => f && f.frame && Number.isFinite(f.frame.x))) throw unsure('atlas has no frames that can be read. It is the JSON that Aseprite or TexturePacker saves with the picture.');
  const meta = J.meta || {}, times = list.map(([, f]) => f.duration > 0 ? f.duration / 1000 : .1), animations = {}, frames = list.map(([name, f]) => {
    const { x, y, w, h } = f.frame, full = f.sourceSize || { w, h }, at = f.spriteSourceSize || { x: 0, y: 0 }, b = f.scale9Borders || f.borders, turned = !!f.rotated, o = { name, x, y, w, h, turned, trim: [at.x, at.y, full.w, full.h] }; if (f.pivot || f.anchor) { const p = f.pivot || f.anchor; o.pivot = [p.x, 1 - p.y]; } // theirs goes from the top
    if (b && b.w > 0 && b.h > 0 && !turned) o.slice = [b.x, b.y, Math.max(0, w - b.x - b.w), Math.max(0, h - b.y - b.h)]; return o;
  }), index = new Map(list.map(([name], i) => [name, i]));
  for (const [k, names] of Object.entries(J.animations || {})) if (Array.isArray(names) && names.every(n => index.has(n))) animations[k] = { frames: names.map(n => index.get(n)) };
  for (const t of meta.frameTags || []) { // 'repeat' is how many goes there are, and for one that swings each way is a go
    const there = []; for (let i = Math.max(0, t.from); i <= Math.min(t.to, frames.length - 1); i++) there.push(i); if (!there.length) continue; const back = [...there].reverse(), swing = /^pingpong/.test(t.direction), first = /reverse$/.test(t.direction) ? back : there, other = first === there ? back : there, goes = +t.repeat || 0, run = [];
    if (goes) for (let i = 0; i < goes; i++) run.push(...(swing && i % 2 ? other : first).slice(swing && i && there.length > 1 ? 1 : 0)); else run.push(...first, ...(swing ? other.slice(1, -1) : [])); animations[t.name] = { frames: run, seconds: run.map(i => times[i]), loop: !goes };
  }
  // Aseprite's slices: a turning point moves the frames, and each is also a frame by its own name, with edges that keep their size if it has a middle
  const own = new Set(index.keys()); for (const s of meta.slices || []) {
    const keys = [...s.keys || []].sort((a, b) => a.frame - b.frame); if (!keys.length) continue; const held = i => keys.reduce((a, k) => k.frame <= i ? k : a, keys[0]);
    if (keys.some(k => k.pivot)) frames.slice(0, list.length).forEach((f, i) => { const k = held(i); if (!k.pivot || f.pivot) return; f.pivot = [(k.bounds.x + k.pivot.x) / f.trim[2], 1 - (k.bounds.y + k.pivot.y) / f.trim[3]]; });
    const k = keys[0], f = frames[k.frame], b = k.bounds; if (!f || f.turned || own.has(s.name)) continue; const x0 = Math.max(b.x, f.trim[0]), y0 = Math.max(b.y, f.trim[1]), x1 = Math.min(b.x + b.w, f.trim[0] + f.w), y1 = Math.min(b.y + b.h, f.trim[1] + f.h); if (!(x1 > x0 && y1 > y0)) continue; own.add(s.name); const o = { name: s.name, x: f.x + x0 - f.trim[0], y: f.y + y0 - f.trim[1], w: x1 - x0, h: y1 - y0, trim: [x0 - b.x, y0 - b.y, b.w, b.h] };
    if (k.pivot) o.pivot = [k.pivot.x / b.w, 1 - k.pivot.y / b.h]; if (k.center && o.w === b.w && o.h === b.h) o.slice = [k.center.x, k.center.y, b.w - k.center.x - k.center.w, b.h - k.center.y - k.center.h].map(v => Math.max(0, v)); frames.push(o);
  }
  return { frames, animations };
}
FuseEngine.readAtlas = atlasFrom;

// ---- flat things that live in the scene: sprites from a sheet, moving pictures, and maps made of tiles (83). There is no "2D mode": they can stand among
// 3D models, hang from nodes and be seen by any camera, or be all there is. They are drawn on the layer over the model (76), so they keep their own colours
// in every style. What is in front goes by layer, then order; one that asks for depth: 'test' is also hidden by the model in front of it.
const FLAT_VS = HEAD + `layout(location=0) in vec3 aAt; layout(location=1) in vec3 aX; layout(location=2) in vec3 aY; layout(location=3) in vec4 aR; layout(location=4) in vec4 aC;
uniform mat4 uVP; uniform float uNear; out vec2 vUv; flat out vec4 vR,vC;
void main(){ vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1); vUv=vec2(mix(aR.x,aR.z,c.x),mix(aR.w,aR.y,c.y)); vR=vec4(min(aR.xy,aR.zw),max(aR.xy,aR.zw)); vC=aC; vec4 p=uVP*vec4(aAt+aX*c.x+aY*c.y,1.); p.z-=uNear*(p.w-p.z); p.z=clamp(p.z,-p.w,p.w); gl_Position=p; }`;
// Sharp: each dot of the picture is flat, with an edge one screen dot wide. At a whole number of screen dots to a picture dot it is exactly nearest. It never reads past its own frame.
const flatFS = (more, light) => HEAD + `in vec2 vUv; flat in vec4 vR,vC; out vec4 o; uniform sampler2D uC; uniform vec2 uSize; uniform bool uSharp; uniform vec4 uTint,uFlash,uMelt;${more}
void main(){ vec2 t=vUv,w=max(fwidth(vUv),vec2(1e-6)); if(uSharp){ vec2 f=floor(t+.5); t=f+clamp((t-f)/w,-.5,.5); } t=clamp(t,vR.xy+.5,vR.zw-.5); o=texture(uC,t/uSize)*vC*uTint; ${light}if(uFlash.a>0.)o.rgb=mix(o.rgb,uFlash.rgb*o.a,uFlash.a);
 if(uMelt.a>0.){ vec2 d=uSize.x<1.5?floor(vUv*16.):floor(t-vR.xy); uvec2 q=uvec2(d)*uvec2(1597334677u,3812015801u); uint n=(q.x^q.y)*1597334677u; float k=float(n^n>>16u)/4294967296.-uMelt.a; if(k<0.||uMelt.a>=1.)discard; if(uMelt.r>=0.&&k<.12*min(1.,uMelt.a*8.))o.rgb=uMelt.rgb*o.a; } }`; // dots go one by one, and those about to go are the edge
PROGRAMS.flat2 = [FLAT_VS, flatFS('', '')];

const SORTS = ['order', 'y'], REPEATS = ['x', 'y', 'both'], EACH2 = 14; // numbers for one square: a corner, two sides, a part of the picture, a colour
// a colour as the card wants it, in one number: alpha multiplied in
const inkBytes = (c, k = 1) => { const a = clamp(c[3] * k, 0, 1), f = v => { v = clamp(v, 0, 1); return Math.round((v <= .0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - .055) * a * 255); }; return (f(c[0]) | f(c[1]) << 8 | f(c[2]) << 16 | Math.round(a * 255) << 24) >>> 0; };
const inkParts = (c, k) => { const v = inkBytes(c, k); return [0, 8, 16, 24].map(s => (v >>> s & 255) / 255); };
const pair = (v, what, least = 0) => { const p = typeof v === 'number' ? [v, v] : [...numbers(v, what, 2, 1)]; if (!(p[0] > least && p[1] > least)) throw unsure(`${what} must be above ${least}.`); return p; };

// One part of a sheet. pivot: from its left and its bottom, 0 to 1. slice: left, top, right and bottom edges that keep their size. trim: [x, y, width, height], where this part lies in the whole picture it was cut from
function frameFrom(f, W, H, name, pivot) {
  const o = Array.isArray(f) ? { x: f[0], y: f[1], w: f[2], h: f[3] } : f || {}; if (!['x', 'y', 'w', 'h'].every(k => Number.isFinite(o[k])) || !(o.w > 0 && o.h > 0) || o.x < 0 || o.y < 0 || o.x + (o.turned ? o.h : o.w) > W || o.y + (o.turned ? o.w : o.h) > H) throw unsure(`Frame ${name} is not inside the picture, which is ${W} by ${H} dots.`);
  if (o.turned && o.slice) throw unsure(`Frame ${name} lies on its side in the picture, so its edges cannot keep their size. Pack it without turning.`); const trim = o.trim ? [...numbers(o.trim, 'trim', 4, 1)] : [0, 0, o.w, o.h]; if (!(trim[2] > 0 && trim[3] > 0)) throw unsure('trim is [x, y, width, height], with a size above 0.'); return { name, x: o.x, y: o.y, w: o.w, h: o.h, turned: !!o.turned, trim, pivot: o.pivot ? [...numbers(o.pivot, 'pivot', 2, 1)] : pivot, slice: o.slice ? sliceOf(o.slice) : null };
}
const sliceOf = v => { const s = typeof v === 'number' ? [v, v, v, v] : [...numbers(v, 'slice', 4, 1)]; if (s.some(x => x < 0)) throw unsure('slice is four edges in dots, 0 or more: left, top, right, bottom.'); return s; };
function sheetFrom(d) {
  if (d && d.font && d.font.css) { const { image, data } = drawnFont(d.font); d = { ...d, image, nearest: false, font: { ...d.font, data, range: undefined } }; }
  if (!d || !isPicture(d.image)) throw unsure('A sheet needs an image that has already loaded: an image, a canvas, an ImageBitmap, or { width, height, data }.'); const p = d.image, W = p.videoWidth || p.naturalWidth || p.width, H = p.videoHeight || p.naturalHeight || p.height; if (p.data && p.data.length !== W * H * 4) throw unsure('The image has the wrong number of dots.');
  if (d.atlas) { const a = atlasFrom(d.atlas); d = { ...d, frames: d.frames || a.frames, animations: { ...a.animations, ...d.animations } }; } const ppu = d.pixelsPerUnit ?? 16, pivot = d.pivot ? [...numbers(d.pivot, 'pivot', 2, 1)] : [.5, .5], frames = [], names = new Map; if (!(ppu > 0 && ppu < 1e6)) throw unsure('pixelsPerUnit must be above 0.');
  if (d.tile != null) { const [w, h] = pair(d.tile, 'tile'), m = d.margin || 0, s = d.spacing || 0; if (!(m >= 0 && s >= 0)) throw unsure('margin and spacing are in dots, 0 or more.'); for (let y = m; y + h <= H; y += h + s) for (let x = m; x + w <= W; x += w + s) frames.push(frameFrom([x, y, w, h], W, H, frames.length, pivot)); if (!frames.length) throw unsure('No tile of that size fits in the picture.'); }
  if (d.frames) for (const [k, f] of Object.entries(d.frames)) { const own = Array.isArray(d.frames) ? f && f.name : k; if (own != null) names.set(own, frames.length); frames.push(frameFrom(f, W, H, own ?? frames.length, pivot)); } if (!frames.length) frames.push(frameFrom([0, 0, W, H], W, H, 0, pivot));
  const sheet = { image: p.close ? stillOf(p) : p, print: ++prints, w: W, h: H, ppu, nearest: d.nearest !== false, mipmaps: !!d.mipmaps, frames, names, anims: new Map, font: null, normals: null, bumps: null, card: null }; if (d.normals) { sheet.normals = dotsFrom(d.normals); if (sheet.normals.width !== W || sheet.normals.height !== H) throw unsure('normals must be a picture of the same size as the image.'); } if (d.font) { sheet.font = fontFrom(d.font, sheet); if (sheet.font.range) sheet.nearest = false; }
  for (const [k, a0] of Object.entries(d.animations || {})) { const a = Array.isArray(a0) ? { frames: a0 } : a0 || {}, fps = a.fps ?? 10; let list = a.frames ? Array.from(a.frames, f => frameIn(sheet, f)) : null; if (!list && Number.isInteger(a.from) && Number.isInteger(a.to)) { list = []; for (let i = a.from; a.from <= a.to ? i <= a.to : i >= a.to; i += a.from <= a.to ? 1 : -1) list.push(frameIn(sheet, i)); } if (!list || !list.length) throw unsure(`Animation ${k} needs frames, or from and to.`); if (!(fps > 0)) throw unsure('fps must be above 0.');
    let secs = a.seconds ? [...numbers(a.seconds, 'seconds', 1, list.length)] : list.map(() => 1 / fps); if (secs.some(v => !(v > 0))) throw unsure('seconds must be above 0 for every frame.'); if (a.pingpong && list.length > 2) { list = [...list, ...list.slice(1, -1).reverse()]; secs = [...secs, ...secs.slice(1, -1).reverse()]; } let t = 0; sheet.anims.set(k, { name: k, list, ends: secs.map(s => t += s), total: t, loop: a.loop !== false }); }
  return sheet;
}
const frameIn = (sheet, f) => { const i = typeof f === 'number' ? f : sheet.names.get(f); if (!sheet.frames[i]) throw unsure(`The sheet has no frame called ${f}.`); return i; };
const frameNow = (a, t) => { if (a.loop) t = (t % a.total + a.total) % a.total; for (let i = 0; i < a.ends.length; i++) if (t < a.ends[i] - 1e-9) return a.list[i]; return a.list[a.list.length - 1]; };

class Scene2D extends Shelf {
  constructor(changed) { super(changed); this.sheets = new Map; this.layers = new Map; this.list = null; this.grid = null; this.cell = 1; this.count = 0; this.lights = new Map; this.walls = new Map; this.wallsAt = 0; this.lighting = { ambient: [1, 1, 1], scene: false }; this.wantsLight = false; }
  // ---- sheets: a picture and the parts of it
  setSheet(id, d) { const was = this.sheets.get(id), s = sheetFrom(d); for (const it of this.items.values()) if (it.sheet === id && !it.map) { if (it.play != null && !s.anims.has(it.play)) throw unsure(`${it.play} is being played, and the new sheet has no such animation.`); if (!s.frames[it.frame]) throw unsure('The new sheet is short of a frame that is in use.'); if (it.text != null && !s.font) throw unsure('Something is written with this sheet, and the new one has no font.'); } if (was) { s.card = was.card; if (was.bumps) this.old.push(was.bumps); for (const it of this.items.values()) if (uses(it, id) && it.card) { this.old.push(it.card); it.card = null; } } this.sheets.set(id, s); for (const it of this.items.values()) if (it.sheet === id && !it.map && it.play != null) it.anim = s.anims.get(it.play); this.touch(); return this; }
  removeSheet(id) { const s = this.sheets.get(id); if (!s) return false; for (const it of this.items.values()) if (uses(it, id)) throw unsure(`The sheet ${id} is in use: remove what shows it first.`); for (const c of [s.card, s.bumps]) if (c) this.old.push(c); this.sheets.delete(id); return true; }
  sheetOf(id) { const s = this.sheets.get(id); if (!s) throw unsure(`There is no sheet called ${id}: setSheet() it first.`); return s; }
  // ---- layers. A number is a layer with nothing set, at that height
  setLayer(name, d = {}) {
    const L = { ...this.layerOf(name) }, given = k => d[k] !== undefined; if (given('order')) { if (!Number.isFinite(d.order)) throw unsure('order is a number.'); L.order = d.order; } if (given('parallax')) L.parallax = typeof d.parallax === 'number' ? [d.parallax, d.parallax] : [...numbers(d.parallax, 'parallax', 2, 1)]; if (given('sort')) { L.sort = oneOf(d.sort, SORTS, 'sort'); this.list = null; } if (given('depth')) L.depth = oneOf(d.depth, DEPTHS, 'depth');
    if (given('opacity')) L.opacity = share01(d.opacity, 'opacity'); if (given('colour')) L.colour = inkOf(d.colour); if (given('visible')) L.visible = !!d.visible; if (given('lit')) { L.lit = !!d.lit; this.wantsLight ||= L.lit; } if (given('snap')) { if (d.snap != null && !(d.snap > 0)) throw unsure('snap is how many steps there are to a unit, above 0.'); L.snap = d.snap; } L.tint = L.opacity === 1 && L.colour.every(v => v === 1) ? null : inkParts(L.colour, L.opacity); this.layers.set(name, L); this.touch(); return this;
  }
  layerOf(name) { return this.layers.get(name) || (this.plain ||= new Map).get(name) || (this.plain.set(name, { name, order: typeof name === 'number' ? name : 0, parallax: [1, 1], sort: 'order', depth: 'always', opacity: 1, colour: [1, 1, 1, 1], visible: true, lit: false, snap: null, tint: null }), this.plain.get(name)); }

  // ---- sprites and maps
  set(id, d) { if (!d || typeof d !== 'object') throw unsure('Say what to show: a sheet, a map, or a size and a colour.'); const it = this.read(d, null); if (this.items.has(id)) this.shelve(id); it.id = id; it.n = ++this.count; this.items.set(id, it); this.list = null; if (it.map) it.map.watch(this); this.touch(); return this; }
  update(id, d) { const was = this.items.get(id); if (!was) throw unsure(`There is nothing called ${id} to change: set() it first.`); if (!d || typeof d !== 'object') throw unsure('Say what to change.'); const it = this.read(d, was); if (was.map && (it.map !== was.map || it.sets !== was.sets)) { this.shelve(id); it.card = null; if (it.map !== was.map) this.unwatch(was.map, id); it.map.watch(this); } Object.assign(was, it); if (was.map) this.list = null; this.touch(); return this; }
  // The quick way for things that move every frame: nothing is checked but that it is there.
  move(id, x, y, z, angle) { const it = this.items.get(id); if (!it) return false; const p = it.position; p[0] = x; p[1] = y; if (z !== undefined) p[2] = z; if (angle !== undefined) { it.angle = angle; it.turn = null; } this.touch(); return true; }
  unwatch(map, but) { for (const [id, it] of this.items) if (id !== but && it.map === map) return; map.watchers.delete(this); }
  remove(id) { const it = this.items.get(id); if (!super.remove(id)) return false; this.list = null; if (it.map) this.unwatch(it.map); return true; }
  clear() { for (const it of this.items.values()) if (it.map) it.map.watchers.delete(this); super.clear(); this.list = null; }
  forget(gone, names) { for (const [id, it] of [...this.items]) if (it.node != null && (gone.has(it.node) || names.has(it.node))) this.remove(id); }
  read(d, was) {
    const it = { sheet: null, frame: 0, play: null, anim: null, at: 0, speed: 1, ended: false, map: null, sets: null, over: 0, position: [0, 0, 0], angle: 0, turn: null, scale: [1, 1], size: null, text: null, tall: null, align: 'left', wrap: null, lineHeight: 1, spacing: 0, reveal: null, laid: null, flipX: false, flipY: false, pivot: null, slice: null, sliceRepeat: false, repeat: null, colour: [1, 1, 1, 1], opacity: 1, flash: 0, flashColour: [1, 1, 1, 1], dissolve: 0, dissolveColour: null, fx: null, rgba: 0xffffffff, node: null, layer: 0, order: 0, depth: null, dim: .25, facing: 'fixed', visible: true, lit: null, shade: false, edges: null, card: null, ...was }, given = k => d[k] !== undefined, before = it.sheet;
    if (given('map')) { if (!(d.map instanceof Tilemap)) throw unsure('map is made with FuseEngine.tilemap().'); it.map = d.map; } if (given('sheet')) { it.sheet = Array.isArray(d.sheet) ? setPart(d.sheet[0]).sheet : d.sheet; } const s = it.sheet != null ? this.sheetOf(it.sheet) : null; if (it.map && !s) throw unsure('A map needs a sheet to take its tiles from.'); if (it.map && (given('map') || given('sheet'))) setsFor(it, this, given('sheet') ? d.sheet : null); else if (Array.isArray(d.sheet)) throw unsure('Only a map can take its tiles from several sheets.'); if (it.sheet !== before && !given('frame')) it.frame = 0; if (it.sheet !== before && !given('play')) { it.play = it.anim = null; }
    if (given('text')) { it.text = d.text == null ? null : String(d.text); it.laid = null; } if (it.text != null && !(s && s.font)) throw unsure('text needs a sheet that has a font.'); if (it.sheet !== before) it.laid = null; if (given('align')) { it.align = oneOf(d.align, ALIGNS, 'align'); it.laid = null; } if (given('wrap')) { if (d.wrap != null && !(d.wrap > 0)) throw unsure('wrap is how wide the lines may be, above 0.'); it.wrap = d.wrap; it.laid = null; } if (given('lineHeight')) { if (!(d.lineHeight > 0)) throw unsure('lineHeight must be above 0: 1 is as made.'); it.lineHeight = d.lineHeight; it.laid = null; } if (given('spacing')) { if (!Number.isFinite(d.spacing)) throw unsure('spacing is a number of dots between letters.'); it.spacing = d.spacing; it.laid = null; } if (given('reveal')) { if (d.reveal != null && !(d.reveal >= 0)) throw unsure('reveal is how many letters to show, 0 or more.'); it.reveal = d.reveal; }
    if (given('frame')) { if (!s) throw unsure('frame goes with a sheet.'); it.frame = frameIn(s, d.frame); if (!given('play')) it.play = it.anim = null; } if (given('play') && (d.play !== it.play || it.sheet !== before) || d.restart) { it.play = given('play') ? d.play ?? null : it.play; it.anim = it.play == null ? null : s && s.anims.get(it.play); if (it.play != null && !it.anim) throw unsure(`The sheet has no animation called ${it.play}.`); it.at = 0; it.ended = false; } if (given('at')) { if (!Number.isFinite(d.at)) throw unsure('at is a time in seconds.'); it.at = d.at; it.ended = false; } if (given('speed')) { if (!Number.isFinite(d.speed)) throw unsure('speed is a number: 1 is as made.'); it.speed = d.speed; } if (it.anim) it.frame = frameNow(it.anim, it.at);
    if (given('position')) { const p = d.position; numbers(p, 'position', 1); if (p.length < 2 || p.length > 3) throw unsure('position is [x, y] or [x, y, z].'); it.position = [p[0], p[1], p[2] ?? (was ? was.position[2] : 0)]; } if (given('rotation')) { if (typeof d.rotation === 'number' && Number.isFinite(d.rotation)) { it.angle = d.rotation; it.turn = null; } else { const q = [...numbers(d.rotation, 'rotation', 4, 1)], l = Math.hypot(...q); if (!l) throw unsure('rotation must be an angle, or a quaternion: x, y, z, w.'); it.turn = q.map(v => v / l); it.angle = 0; } }
    if (given('scale')) it.scale = typeof d.scale === 'number' ? [...numbers([d.scale, d.scale], 'scale', 2, 1)] : [...numbers(d.scale, 'scale', 2, 1)]; if (given('size')) { if (it.text != null) { if (d.size != null && !(d.size > 0)) throw unsure('For text, size is how high a line is, above 0.'); it.tall = d.size; it.size = null; it.laid = null; } else it.size = d.size == null ? null : pair(d.size, 'size'); } if (!it.map && !s && !it.size) throw unsure('Say what to show: a sheet, or a size for a plain square.'); if (given('pivot')) it.pivot = d.pivot ? [...numbers(d.pivot, 'pivot', 2, 1)] : null; if (given('slice')) it.slice = d.slice ? sliceOf(d.slice) : null; if (given('repeat')) it.repeat = d.repeat ? oneOf(d.repeat === true ? 'both' : d.repeat, REPEATS, 'repeat') : null;
    if (given('colour')) it.colour = inkOf(d.colour || [1, 1, 1, 1]); if (given('opacity')) it.opacity = share01(d.opacity, 'opacity'); if (given('colour') || given('opacity')) it.rgba = inkBytes(it.colour, it.opacity); if (given('node')) { if (d.node != null && typeof d.node !== 'string' && !Number.isInteger(d.node)) throw unsure('node is a number or a name.'); it.node = d.node; } if (given('layer')) { if (typeof d.layer !== 'string' && !Number.isFinite(d.layer)) throw unsure('layer is a name or a number.'); it.layer = d.layer; } if (given('order')) { if (!Number.isFinite(d.order)) throw unsure('order is a number.'); it.order = d.order; }
    if (given('depth')) it.depth = d.depth == null ? null : oneOf(d.depth, DEPTHS, 'depth'); if (given('dim')) it.dim = share01(d.dim, 'dim'); if (given('facing')) it.facing = oneOf(d.facing, FACINGS, 'facing'); for (const k of ['flipX', 'flipY', 'visible', 'sliceRepeat']) if (given(k)) it[k] = !!d[k];
    if (given('lit')) { it.lit = d.lit == null ? null : !!d.lit; this.wantsLight ||= !!d.lit; } if (given('shade')) { it.shade = !!d.shade; if (it.shade && !it.map) throw unsure('shade is for maps: for other things that stop light, use setWall().'); } let fx = false; for (const k of ['flash', 'dissolve']) if (given(k)) { it[k] = share01(d[k], k); fx = true; } if (given('flashColour')) { it.flashColour = inkOf(d.flashColour); fx = true; } if (given('dissolveColour')) { it.dissolveColour = d.dissolveColour ? inkOf(d.dissolveColour) : null; fx = true; }
    if (fx) it.fx = it.flash || it.dissolve ? { uFlash: [...inkParts([...it.flashColour.slice(0, 3), 1], 1).slice(0, 3), it.flash], uMelt: [...(it.dissolveColour ? inkParts([...it.dissolveColour.slice(0, 3), 1], 1).slice(0, 3) : [-1, 0, 0]), it.dissolve] } : null; return it;
  }
  // Moves the moving pictures on. Returns those that came to their end just now: [{ id, play }]. The picture is only drawn again when a frame has changed.
  step(seconds) {
    if (!(seconds >= 0 && seconds < 1e9)) throw unsure('step() takes the seconds since the last one, 0 or more.'); const over = []; let fresh = false; for (const it of this.items.values()) { if (it.map) { it.at += seconds; if (it.map.moving && it.map.framesAt(n => this.sheetFor(it, n), it.at) !== it.frames) fresh = true; continue; } if (!it.anim || it.ended) continue; it.at += seconds * it.speed; const f = frameNow(it.anim, it.at); if (f !== it.frame) { it.frame = f; fresh = true; } if (!it.anim.loop && it.at >= it.anim.total - 1e-9) { it.ended = true; over.push({ id: it.id, play: it.play }); } } if (fresh) this.touch(); return over;
  }
  // the shaders this needs besides the plain one
  get more() { const out = []; for (const s of this.sheets.values()) if (s.font && s.font.range) { out.push('type2'); break; } if (this.wantsLight) out.push('lit2'); return out; }
  // does anything here go by the model's depth?
  get tests() { for (const it of this.items.values()) if (it.visible) { const L = this.layerOf(it.layer); if (L.visible && (it.depth || L.depth) !== 'always') return true; } return false; }
  get any() { for (const it of this.items.values()) if (it.visible) return true; return false; }
  // Everything there is to draw, the furthest back first. far(position): how far in front of the camera a place is
  sorted(spot, far) {
    if (!this.list) { this.list = []; for (const it of this.items.values()) if (it.map) it.map.layers.forEach((t, i) => { const rows = this.layerOf(t.layer ?? it.layer).sort === 'y' ? it.map.height : 0; for (let r = 0; r < (rows || 1); r++) this.list.push({ it, tiles: t, i, row: rows ? r : null, lo: 0, order: 0, k: 0, n: it.n }); }); else this.list.push({ it, tiles: null, i: 0, row: null, lo: 0, order: 0, k: 0, n: it.n }); }
    const all = this.list; let last = null, ok = true; for (const e of all) { const { it, tiles } = e, L = e.L = this.layerOf(tiles && tiles.layer != null ? tiles.layer : it.layer); e.on = it.visible && L.visible && !(tiles && !tiles.visible); e.lo = L.order; e.order = it.order + (tiles && e.row === null ? tiles.order : 0); e.depth = it.depth || L.depth; const sorts = L.sort === 'y' && (!tiles || e.row !== null), deep = e.depth !== 'always'; if (e.on && (sorts || deep)) { const p = spot(it, L); if (!p) e.on = false; else e.k = sorts ? -p[1] - (tiles ? (it.map.height - 1 - e.row) * it.map.tile[1] * it.scale[1] : 0) : -far(p); } else e.k = 0; if (last && ok && inOrder(last, e) > 0) ok = false; last = e; } if (!ok) all.sort(inOrder); return all;
  }
}
const inOrder = (a, b) => a.lo - b.lo || a.order - b.order || a.k - b.k || a.n - b.n || a.i - b.i;
const NO_FX = { uFlash: [0, 0, 0, 0], uMelt: [0, 0, 0, 0] };
const T2 = { o: [0, 0, 0], x: [0, 0, 0], y: [0, 0, 0] }; // where the sprite being worked on is: a corner and two sides

Object.assign(Engine.prototype, {
  // where a node is, null when it is hidden or gone, or undefined when there is none to follow
  under2d(it) { if (it.node == null) return undefined; const { flat } = this; if (!flat) return null; const N = flat.model.nodes, i = typeof it.node === 'number' ? it.node : N.findIndex(n => n.name === it.node); return !N[i] || N[i].gone || flat.hides(i) ? null : flat.world[i]; },
  // The place a sprite hangs from, slid along for its layer. Parallax goes by where the camera is in x and y: 1 stays in the world, 0 stays with the camera.
  spot2d(cam, it, L) { const B = this.under2d(it); if (B === null) return null; const p = B ? M.point(B, it.position) : it.position, [a, b] = L.parallax; return a === 1 && b === 1 ? p : [p[0] + cam.eye[0] * (1 - a), p[1] + cam.eye[1] * (1 - b), p[2]]; },
  grid2d(cam, L) { return L.snap || cam.flat && this.scene2d.grid || 0; },
  // Works out T2 for a sprite, whole. Flipping turns it over about its pivot. Returns false when it is not to be seen.
  stand2d(cam, it, L, f, s) {
    const p = this.spot2d(cam, it, L); if (!p) return false; const { o, x, y } = T2, w = it.size ? it.size[0] : f.trim[2] / s.ppu, h = it.size ? it.size[1] : f.trim[3] / s.ppu, W = w * it.scale[0], H = h * it.scale[1], c = it.angle ? Math.cos(it.angle) : 1, z = it.angle ? Math.sin(it.angle) : 0; let piv = it.pivot || f.pivot, a = it.flipX ? 1 - piv[0] : piv[0], b = it.flipY ? 1 - piv[1] : piv[1];
    if (it.facing === 'fixed') { x[0] = c * W; x[1] = z * W; x[2] = 0; y[0] = -z * H; y[1] = c * H; y[2] = 0; const B = it.node != null ? this.under2d(it) : null; if (it.turn || B) { const R = it.turn ? M.trs([0, 0, 0], it.turn, [1, 1, 1]) : null, m = B && R ? M.mul(B, R) : B || R; for (const v of [x, y]) { const [i, j] = v; for (let k = 0; k < 3; k++) v[k] = m[k] * i + m[4 + k] * j; } } }
    else { let X = cam.m.slice(0, 3), Y = cam.m.slice(4, 7); if (it.facing === 'upright') { const to = cam.flat ? V.mul(cam.fwd, -1) : V.sub(cam.eye, p), q = V.cross([0, 1, 0], to); if (V.len(q) > 1e-9) X = V.norm(q); Y = [0, 1, 0]; } for (let k = 0; k < 3; k++) { x[k] = (X[k] * c + Y[k] * z) * W; y[k] = (Y[k] * c - X[k] * z) * H; } }
    for (let k = 0; k < 3; k++) o[k] = p[k] - x[k] * a - y[k] * b; const g = this.grid2d(cam, L); if (g && !x[1] && !y[0] && !x[2] && !y[2]) { o[0] = Math.round(o[0] * g) / g; o[1] = Math.round(o[1] * g) / g; } return true;
  },
  // For a sprite that repeats: the first and last copy each way that the camera can see, [x from, x to, y from, y to]. It is taken to face the camera, near enough.
  copies2d(cam, it) {
    if (!it.repeat) return null; const { o, x, y } = T2, z = V.dot(V.sub(o, cam.eye), cam.fwd), k = cam.flat ? 1 : z; if (k <= 0) return null; const at = [0, 1, 2].map(i => cam.eye[i] + cam.fwd[i] * z + cam.m[i] * cam.ox * k + cam.m[4 + i] * cam.oy * k), r = Math.hypot(cam.hw, cam.hh) * k, turned = x[1] || y[0] || cam.m[1] || cam.m[4], run = (v, q, on) => { if (!on) return [0, 0]; const l = V.dot(v, v), m = V.dot(V.sub(at, o), v) / l, e = (turned ? r : q * k) / Math.sqrt(l), a = Math.floor(m - e), b = Math.floor(m + e); return b - a > 512 ? [Math.floor(m) - 256, Math.floor(m) + 256] : [a, b]; }; return [...run(x, cam.hw, it.repeat !== 'y'), ...run(y, cam.hh, it.repeat !== 'x')];
  },
  sheetOnCard(s) {
    const { g, gl } = this; let c = s && s.card; if (!s) { if (!this.white2 || this.white2.g !== g) this.white2 = { g, t: g.tex2(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255])) }; return this.white2.t; } if (c && c.g === g && c.print === s.print) return c.t; if (s.w > g.max || s.h > g.max) throw new FuseError('too-big', `A sheet can be ${g.max} dots across at most here.`);
    const lv = s.mipmaps ? Math.floor(Math.log2(Math.max(s.w, s.h))) + 1 : 1; if (!c || c.g !== g || c.w !== s.w || c.h !== s.h || c.lv !== lv) { if (c && c.g === g) g.free(...c.held); const t = g.tex2(s.w, s.h, gl.RGBA8, 0, 0, null, gl.LINEAR, lv); c = s.card = { g, t, w: s.w, h: s.h, lv, held: [t] }; }
    gl.bindTexture(gl.TEXTURE_2D, c.t); this.plainDots(); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); try { const p = s.image; if (p.data) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, s.w, s.h, gl.RGBA, gl.UNSIGNED_BYTE, ArrayBuffer.isView(p.data) ? p.data : Uint8Array.from(p.data)); else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, stillOf(p, s.w, s.h)); } finally { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); } if (lv > 1) gl.generateMipmap(gl.TEXTURE_2D); c.print = s.print; return c.t;
  },
  // the list of squares: put() adds one, and it grows as it needs to
  squares2d() { return this.sq ||= { n: 0, f: new Float32Array(EACH2 * 256), u: null, put(o0, o1, o2, x0, x1, x2, y0, y1, y2, a, b, c, d, rgba) { if ((this.n + 1) * EACH2 > this.f.length) { const f = new Float32Array(this.f.length * 2); f.set(this.f); this.f = f; this.u = null; } if (!this.u) this.u = new Uint32Array(this.f.buffer); const f = this.f, i = this.n++ * EACH2; f[i] = o0; f[i + 1] = o1; f[i + 2] = o2; f[i + 3] = x0; f[i + 4] = x1; f[i + 5] = x2; f[i + 6] = y0; f[i + 7] = y1; f[i + 8] = y2; f[i + 9] = a; f[i + 10] = b; f[i + 11] = c; f[i + 12] = d; this.u[i + 13] = rgba; } }; },
  // one copy of the sprite in T2, i across and j up from the first, as one square, or up to nine when its edges keep their size
  write2d(q, it, f, s, i, j) {
    if (it.text != null) { this.writeText2d(q, it, f, i, j); return; }
    const { o, x, y } = T2, [tx, ty, tw, th] = f.trim, a0 = o[0] + x[0] * i + y[0] * j, a1 = o[1] + x[1] * i + y[1] * j, a2 = o[2] + x[2] * i + y[2] * j, cut = s && !f.turned && (it.slice || f.slice);
    if (!cut) { let l = tx / tw, r = (tx + f.w) / tw, b = 1 - (ty + f.h) / th, t = 1 - ty / th, u0 = f.x, u1 = f.x + f.w, v0 = f.y, v1 = f.y + f.h; if (it.flipX) { [l, r] = [1 - r, 1 - l]; [u0, u1] = [u1, u0]; } if (it.flipY) { [b, t] = [1 - t, 1 - b]; [v0, v1] = [v1, v0]; } const w = r - l, h = t - b;
      if (f.turned) { u0 = f.x; u1 = f.x + f.h; v0 = f.y; v1 = f.y + f.w; if (it.flipY) [u0, u1] = [u1, u0]; if (it.flipX) [v0, v1] = [v1, v0]; q.put(a0 + x[0] * r + y[0] * b, a1 + x[1] * r + y[1] * b, a2 + x[2] * r + y[2] * b, y[0] * h, y[1] * h, y[2] * h, -x[0] * w, -x[1] * w, -x[2] * w, u0, v0, u1, v1, it.rgba); return; } // it lies on its right side in the sheet
      q.put(a0 + x[0] * l + y[0] * b, a1 + x[1] * l + y[1] * b, a2 + x[2] * l + y[2] * b, x[0] * w, x[1] * w, x[2] * w, y[0] * h, y[1] * h, y[2] * h, u0, v0, u1, v1, it.rgba); return; }
    const W = V.len(x) * s.ppu, H = V.len(y) * s.ppu, line = (a, b, most, all) => { const k = Math.min(1, all / Math.max(1e-9, a + b)); return [[0, 0], [a * k / all, a], [1 - b * k / all, most - b], [1, most]]; }, A = line(cut[0], cut[2], f.w, W), B = line(cut[3], cut[1], f.h, H), parts = (L, all) => { const out = []; for (let k = 0; k < 3; k++) { const [a, p] = L[k], [b, q] = L[k + 1], one = (q - p) / all, n = it.sliceRepeat && k === 1 && one > 0 ? Math.min(256, Math.ceil((b - a) / one - 1e-6)) : 1; if (n < 2 && !(it.sliceRepeat && k === 1 && b - a < one)) out.push([a, b, p, q]); else for (let i = 0; i < n; i++) { const from = a + i * one, to = Math.min(b, from + one); out.push([from, to, p, p + (to - from) * all]); } } return out; }; // [from, to along it, from, to in the picture]. Edges that repeat are whole copies, and the last is cut short
    const up = parts(B, H); for (const [L0, R0, p0, p1] of parts(A, W)) for (const [b0, t0, q0, q1] of up) { let l = L0, r = R0, b = b0, t = t0, u0 = f.x + p0, u1 = f.x + p1, v1 = f.y + f.h - q0, v0 = f.y + f.h - q1; if (r - l < 1e-7 || t - b < 1e-7 || u1 <= u0 || v1 <= v0) continue; if (it.flipX) { [l, r] = [1 - r, 1 - l]; [u0, u1] = [u1, u0]; } if (it.flipY) { [b, t] = [1 - t, 1 - b]; [v0, v1] = [v1, v0]; } const w = r - l, h = t - b; q.put(a0 + x[0] * l + y[0] * b, a1 + x[1] * l + y[1] * b, a2 + x[2] * l + y[2] * b, x[0] * w, x[1] * w, x[2] * w, y[0] * h, y[1] * h, y[2] * h, u0, v0, u1, v1, it.rgba); }
  },
  // the points in an array where its squares begin, for one draw
  aim2d(from) { const { gl } = this, S = EACH2 * 4, o = from * S; [[0, 3, 0], [1, 3, 12], [2, 3, 24], [3, 4, 36]].forEach(([i, n, at]) => gl.vertexAttribPointer(i, n, gl.FLOAT, false, S, o + at)); gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, S, o + 52); },
  array2d() { const { g, gl } = this, vao = g.hold('VertexArray', gl.createVertexArray(), 0), b = g.hold('Buffer', gl.createBuffer(), 0); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); } this.aim2d(0); gl.bindVertexArray(null); return { g, vao, b, held: [vao, b] }; },
  fill2d(A, q) { const { g, gl } = this, d = q.f.subarray(0, q.n * EACH2); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, A.b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); const h = g.held.get(A.b); if (h) { g.bytes += d.byteLength - h.bytes; h.bytes = d.byteLength; } },
  // Everything flat, for one eye. Neighbours in the order that share a sheet go to the card as one draw.
  draw2d(E, from = this) {
    const S = this.scene2d, { g, gl } = this, { cam, VP } = E, runs = [], q = this.squares2d(); q.n = 0; const laid = from.laid || this.particles.shown(true), all = this.withMotes2d(laid, S.sorted((it, L) => this.spot2d(cam, it, L), p => V.dot(V.sub(p, cam.eye), cam.fwd))), across = Math.hypot(VP[0], VP[4], VP[8]), up = Math.hypot(VP[1], VP[5], VP[9]); let run = null, sprites = 0;
    const joins = (r, it, L, depth, s, fx) => r !== null && r.s === s && r.tint === L.tint && r.fx === fx && r.depth === depth && (r.dim === it.dim || depth !== 'dim') && r.lit === (it.lit === null ? L.lit : it.lit), begin = (it, L, depth, s, fx, n) => { runs.push(run = { s, lit: it.lit === null ? L.lit : it.lit, fx, tint: L.tint, depth, dim: it.dim, from: n, n: 0, A: null, m: null }); }, join = (it, L, depth, s, fx, n) => { if (!joins(run, it, L, depth, s, fx)) begin(it, L, depth, s, fx, n); run.n = q.n - run.from; }; // the squares from n on belong to this
    for (const e of all) {
      if (!e.on) continue; if (e.motes) { run = null; runs.push(e); continue; } const { it, L } = e, s = it.sheet == null ? null : S.sheets.get(it.sheet); if (e.tiles) { if (e.row !== null) { this.row2d(cam, VP, e, q, join); continue; } run = null; this.runs2d(cam, VP, e, runs); continue; } const f = it.text == null && s ? s.frames[it.frame] : frameOf(it, s); if (!this.stand2d(cam, it, L, f, s)) continue;
      const n = q.n, R = it.repeat ? this.copies2d(cam, it) : null; if (R) { for (let j = R[2]; j <= R[3]; j++) for (let i = R[0]; i <= R[1]; i++) this.write2d(q, it, f, s, i, j); } else { if (cam.flat) { const { o, x, y } = T2, a = o[0] + (x[0] + y[0]) / 2, b = o[1] + (x[1] + y[1]) / 2, c = o[2] + (x[2] + y[2]) / 2, r = Math.abs(x[0]) + Math.abs(x[1]) + Math.abs(x[2]) + Math.abs(y[0]) + Math.abs(y[1]) + Math.abs(y[2]); if (Math.abs(VP[0] * a + VP[4] * b + VP[8] * c + VP[12]) > 1 + r * across || Math.abs(VP[1] * a + VP[5] * b + VP[9] * c + VP[13]) > 1 + r * up) continue; } /* out of view */ this.write2d(q, it, f, s, 0, 0); }
      if (q.n === n) continue; sprites++; if (!joins(run, it, L, e.depth, s, it.fx)) begin(it, L, e.depth, s, it.fx, n); run.n = q.n - run.from;
    }
    this.drawn2d = { sprites, squares: q.n + runs.reduce((a, r) => a + (r.A ? r.n : 0), 0), draws: runs.length }; if (!runs.length) return; if (q.n) { if (!this.own2 || this.own2.g !== g) this.own2 = this.array2d(); this.fill2d(this.own2, q); } let now = null, p = null, lamps = null;
    for (const r of runs) { if (r.motes) { this.laidMotes(E, r, from); now = null; continue; } const t = this.sheetOnCard(r.s), F = r.s && r.s.font && r.s.font.range ? r.s.font : null, how = F ? 'type2' : r.lit ? 'lit2' : 'flat2', bumps = r.lit ? this.bumpsOnCard(r.s) : null; if (r.lit && !F && !lamps) lamps = this.lamps2d(E, from); if (now !== how) { p = g.use(now = how); if (how === 'lit2') g.set(p, lamps); } g.set(p, { ...(how === 'lit2' ? { uVP: VP, uW: r.m || EYE4, uN: bumps, uBumps: !!bumps } : { uVP: r.m ? M.mul(VP, r.m) : VP }), uC: t, uSize: r.s ? [r.s.w, r.s.h] : [1, 1], uSharp: !r.s || r.s.nearest, uNear: r.depth === 'always' ? 0 : cam.flat ? 2e-4 : 2e-3 }); if (F) g.set(p, { uRange: F.range, uWide: F.outline ? F.outline.wide : 0, uEdge: F.outline ? F.outline.ink : NO_FX.uFlash }); const A = r.A || this.own2; gl.bindVertexArray(A.vao); gl.bindBuffer(gl.ARRAY_BUFFER, A.b); this.aim2d(r.from); for (const [c, k] of this.goes(r)) { this.compare(c); const T = r.tint || [1, 1, 1, 1]; g.set(p, { uTint: k === 1 ? T : T.map(v => v * k), ...(r.fx || NO_FX) }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, r.n); } } gl.bindVertexArray(null);
  },

  // The topmost sprite or tile under a point on the canvas, or null. solid: only where the picture itself can be seen there. What a model hides is not found when it goes by depth.
  pick2d(x, y, opt) { return this.under2dAt(x, y, opt, 1)[0] || null; },
  // everything there, the topmost first, until there are enough
  under2dAt(x, y, { solid = false, sprites = true, tiles = true, ignore = [] } = {}, most = Infinity) {
    const found = []; if (this.dead || !this.flat) return found; const S = this.scene2d, { cam } = this.sight(), { origin: O, direction: D } = this.unproject(x, y), all = S.sorted((it, L) => this.spot2d(cam, it, L), p => V.dot(V.sub(p, cam.eye), cam.fwd)), hits = new Map; let wall;
    const hides = (e, t) => { if (e.depth === 'always') return false; if (wall === undefined) { const h = this.pick(x, y); wall = h ? V.dot(V.sub(h.position, O), D) : Infinity; } return e.depth === 'test' && wall < t - 1e-3 * Math.max(1, t); }, meet = (o, X, Y) => { const n = V.cross(X, Y), d = V.dot(n, D); if (Math.abs(d) < 1e-12) return null; const t = V.dot(V.sub(o, O), n) / d; if (t < 0 && !cam.flat) return null; const p = V.add(O, V.mul(D, t)), r = V.sub(p, o), k = 1 / V.dot(n, n); return { t, p, a: V.dot(V.cross(r, Y), n) * k, b: V.dot(V.cross(X, r), n) * k }; };
    for (let i = all.length - 1; i >= 0 && found.length < most; i--) {
      const e = all[i], { it, L, tiles: T } = e; if (!e.on || ignore.includes(it.id)) continue; const s = it.sheet == null ? null : S.sheets.get(it.sheet);
      if (T) { if (!tiles) continue; if (!hits.has(T)) { const m = this.stand2dMap(cam, it, L); hits.set(T, m && meet([m[12], m[13], m[14]], [m[0], m[1], m[2]], [m[4], m[5], m[6]])); } const h = hits.get(T); if (!h || hides(e, h.t)) continue; const [cx, cy] = it.map.cellAt(h.a, h.b), v = it.map.get(cx, cy, e.i); if (!v || e.row !== null && cy + footOf(it.map, v) !== e.row) continue; found.push({ type: 'tile', id: it.id, layer: T.name, cell: [cx, cy], tile: v & TILE_ID, position: h.p, distance: h.t }); continue; }
      if (!sprites) continue; const f = frameOf(it, s); if (!this.stand2d(cam, it, L, f, s)) continue; const h = meet(T2.o, T2.x, T2.y); if (!h) continue; let { a, b } = h; if (it.repeat) { if (it.repeat !== 'y') a -= Math.floor(a); if (it.repeat !== 'x') b -= Math.floor(b); } if (a < 0 || a > 1 || b < 0 || b > 1 || hides(e, h.t)) continue; if (it.flipX) a = 1 - a; if (it.flipY) b = 1 - b;
      const px = Math.floor(a * f.trim[2] - f.trim[0]), py = Math.floor((1 - b) * f.trim[3] - f.trim[1]); if (solid && s && it.text == null && !(it.slice || f.slice)) { if (px < 0 || py < 0 || px >= f.w || py >= f.h) continue; if (!s.dots) s.dots = dotsFrom(s.image).data; if (s.dots[(f.turned ? (f.y + px) * s.w + f.x + f.h - 1 - py : (f.y + py) * s.w + f.x + px) * 4 + 3] < 26) continue; } found.push({ type: 'sprite', id: it.id, node: it.node, frame: s ? f.name : null, at: [a, b], position: h.p, distance: h.t });
    } return found;
  }
});

// ---- maps made of square tiles, for any kind of game seen from the side or from above. A map is only numbers, so it needs no page: the engine draws it (scene2d.set(id, { map, sheet })) and the physics can stand on it (85).
// A cell holds 0 for nothing, or a tile's number, which is its frame in the sheet and one more. The top bits turn it over, as in Tiled. Row 0 is the top one, and the map stands on its place with its bottom left corner.
const TILE_X = 0x80000000, TILE_Y = 0x40000000, TILE_D = 0x20000000, TILE_ID = 0x1fffffff, WAYS = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]]; // up, right, down, left, then the corners from top right
class Tilemap {
  constructor({ width, height, tile = 1, layers = [{ name: 'main' }], tiles = {}, rules = {}, chunk = 32 } = {}) {
    if (!(Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0 && width * height <= 16e6)) throw unsure('A map needs a width and a height in tiles, up to sixteen million tiles.'); if (!(Number.isInteger(chunk) && chunk >= 4 && chunk <= 256)) throw unsure('chunk is a whole number from 4 to 256.');
    this.width = width; this.height = height; this.tile = pair(tile, 'tile'); this.chunk = chunk; this.across = Math.ceil(width / chunk); this.down = Math.ceil(height / chunk); this.watchers = new Set; this.layers = []; this.tiles = {}; this.rules = {}; this.moving = false; this.foot = 0; this.version = 0; for (const k in tiles) this.setTile(+k, tiles[k]); for (const k in rules) this.setRule(k, rules[k]); for (const l of layers) this.addLayer(l);
  }
  watch(w) { this.watchers.add(w); }
  changed(list) { this.version++; for (const w of this.watchers) { if (list) w.list = null; w.touch(); } }
  // data: the cells, a row at a time from the top. collide: false when it is only for show
  addLayer({ name, data, order = this.layers.length, layer = null, visible = true, collide = true, opacity = 1 } = {}) { const n = this.width * this.height, D = new Uint32Array(n); if (data) { if (data.length !== n) throw unsure(`The layer ${name} must hold ${n} tiles, not ${data.length}.`); D.set(data); } this.layers.push({ name: name != null ? String(name) : `Layer ${this.layers.length + 1}`, data: D, land: null, order, layer, visible: !!visible, collide: !!collide, opacity: share01(opacity, 'opacity'), marks: new Uint32Array(this.across * this.down).fill(1) }); this.changed(true); return this.layers.length - 1; }
  setLayer(ref, d) { const l = this.at(ref); for (const k of ['name', 'order', 'layer', 'visible', 'collide']) if (d[k] !== undefined) l[k] = d[k]; if (d.opacity !== undefined) l.opacity = share01(d.opacity, 'opacity'); this.changed(d.layer !== undefined); return this; }
  at(ref = 0) { const l = typeof ref === 'number' ? this.layers[ref] : this.layers.find(x => x.name === ref); if (!l) throw unsure(`The map has no layer called ${ref}.`); return l; }
  // What a kind of tile is: { solid, oneWay, shape: [[x, y], ...], trigger, friction, bounce, play, foot }, or null for only a picture. shape is a bulging outline from 0 to 1, y up. play: an animation of the sheet. foot: how many tiles below its own the thing it is part of stands, where rows go in front by height
  setTile(n, d) {
    if (!(Number.isInteger(n) && n > 0 && n <= TILE_ID)) throw unsure('Tiles are numbered from 1.'); if (d == null) delete this.tiles[n]; else { const t = { ...d }; if (t.shape) { numbers(t.shape.flat(), 'shape', 2); if (t.shape.length < 3) throw unsure('shape needs at least three corners.'); t.solid = true; } if (t.oneWay && t.shape) throw unsure('A tile that is solid from above only cannot have a shape.'); if (t.foot != null && !(Number.isInteger(t.foot) && t.foot >= 0 && t.foot <= 64)) throw unsure('foot is how many tiles down the thing stands, a whole number from 0.'); this.tiles[n] = t; }
    this.moving = Object.values(this.tiles).some(t => t.play != null); this.foot = Math.max(0, ...Object.values(this.tiles).map(t => t.foot || 0)); for (const l of this.layers) l.marks.forEach((_, i) => l.marks[i]++); this.changed(); return this;
  }
  get(x, y, layer = 0) { return x >= 0 && y >= 0 && x < this.width && y < this.height ? this.at(layer).data[y * this.width + x] : 0; }
  put(l, x, y, n) { if (!(x >= 0 && y >= 0 && x < this.width && y < this.height)) return false; const i = y * this.width + x; if (l.data[i] === n >>> 0) return false; l.data[i] = n; l.marks[(y / this.chunk | 0) * this.across + (x / this.chunk | 0)]++; return true; }
  set(x, y, n, layer = 0) { const l = this.at(layer); if (l.land && x >= 0 && y >= 0 && x < this.width && y < this.height) l.land[y * this.width + x] = 0; if (this.put(l, x, y, n)) this.changed(); return this; }
  fill(x, y, w, h, n, layer = 0) { const l = this.at(layer); let any = false; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (this.put(l, i, j, n)) any = true; if (any) this.changed(); return this; }

  // ---- edges that choose themselves. A rule is a list of 16 tiles by which neighbours match (up 1, right 2, down 4, left 8), or a function (sides, x, y, map) where corners count too: top right 16, bottom right 32, bottom left 64, top left 128, each only when both sides by it match.
  // joins: other rules that count as the same. outside: does past the edge of the map count? It does unless you say.
  setRule(name, r) { const d = Array.isArray(r) || typeof r === 'function' ? { tiles: r } : r || {}; if (typeof d.tiles !== 'function' && !(Array.isArray(d.tiles) && d.tiles.length === 16)) throw unsure(`The rule ${name} needs 16 tiles, or a function that picks one.`); const was = this.rules[name]; this.rules[name] = { name, no: was ? was.no : Object.keys(this.rules).length + 1, tiles: d.tiles, joins: d.joins || [], outside: d.outside !== false }; return this; }
  // paint(x, y, 'grass') or paint(x, y, null) to rub out: the tile and its neighbours choose their pictures again
  paint(x, y, name, layer = 0) { return this.paintAll([[x, y]], name, layer); }
  paintAll(cells, name, layer = 0) {
    const l = this.at(layer), rule = name == null ? null : this.rules[name]; if (name != null && !rule) throw unsure(`The map has no rule called ${name}.`); l.land ||= new Uint16Array(this.width * this.height); const due = new Set; let any = false; for (const [x, y] of cells) { if (!(x >= 0 && y >= 0 && x < this.width && y < this.height)) continue; l.land[y * this.width + x] = rule ? rule.no : 0; if (!rule && this.put(l, x, y, 0)) any = true; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (x + i >= 0 && y + j >= 0 && x + i < this.width && y + j < this.height) due.add((y + j) * this.width + x + i); }
    const by = Object.values(this.rules); for (const i of due) { const r = by.find(q => q.no === l.land[i]); if (!r) continue; const cx = i % this.width, cy = i / this.width | 0, m = this.sides(l, cx, cy, r), n = typeof r.tiles === 'function' ? r.tiles(m, cx, cy, this) : r.tiles[m & 15]; if (this.put(l, cx, cy, n || 0)) any = true; } if (any) this.changed(); return this;
  }
  sides(l, x, y, r) { const like = new Set([r.no, ...r.joins.map(k => this.rules[k] && this.rules[k].no)]), is = WAYS.map(([i, j]) => { const a = x + i, b = y + j; return a < 0 || b < 0 || a >= this.width || b >= this.height ? r.outside : like.has(l.land[b * this.width + a]); }); let m = 0; for (let k = 0; k < 4; k++) { if (is[k]) m |= 1 << k; if (is[4 + k] && is[k] && is[(k + 1) % 4]) m |= 16 << k; } return m; }

  // ---- places, in the map's own space: metres from its bottom left corner, y up
  cellAt(x, y) { return [Math.floor(x / this.tile[0]), this.height - 1 - Math.floor(y / this.tile[1])]; }
  middleOf(cx, cy) { return [(cx + .5) * this.tile[0], (this.height - cy - .5) * this.tile[1]]; }
  get size() { return [this.width * this.tile[0], this.height * this.tile[1]]; }

  // ---- what is solid: [{ x, y, w, h, tile, oneWay, trigger, friction, bounce }], as few boxes as will do, by their middles; and slopes as { points, walls } in the same list
  solids(layer) {
    const out = [], [tw, th] = this.tile, W = this.width, H = this.height, all = layer !== undefined ? [this.at(layer)] : this.layers.filter(l => l.collide), kindOf = n => { const t = this.tiles[n & TILE_ID]; return t && (t.solid || t.oneWay || t.trigger != null && t.trigger !== false) ? t : null; };
    for (const l of all) {
      const key = new Array(W * H).fill(null), done = new Uint8Array(W * H), slopes = new Map; l.data.forEach((n, i) => { const t = n && kindOf(n); if (!t) return; if (t.shape) { const k = JSON.stringify([t.trigger, t.friction, t.bounce]); if (!slopes.has(k)) slopes.set(k, { t, list: [] }); slopes.get(k).list.push([i, n]); return; } key[i] = JSON.stringify([!!t.oneWay, t.trigger ?? null, t.friction ?? null, t.bounce ?? null]); });
      for (let i = 0; i < key.length; i++) { if (key[i] === null || done[i]) continue; const x = i % W, y = i / W | 0, t = kindOf(l.data[i]); let w = 1, h = 1; while (x + w < W && key[i + w] === key[i] && !done[i + w]) w++; if (!t.oneWay) for (; y + h < H; h++) { let same = true; for (let k = 0; k < w && same; k++) same = key[i + h * W + k] === key[i] && !done[i + h * W + k]; if (!same) break; } for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) done[i + b * W + a] = 1; out.push({ x: (x + w / 2) * tw, y: (H - y - h / 2) * th, w: w * tw, h: h * th, tile: l.data[i] & TILE_ID, layer: l.name, oneWay: !!t.oneWay, trigger: t.trigger ?? null, friction: t.friction, bounce: t.bounce }); }
      const full = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return false; const t = kindOf(l.data[y * W + x]); return !!t && t.solid && !t.shape && !t.trigger; };
      for (const { t, list } of slopes.values()) { // Outlines of neighbours that meet edge to edge are left out, so nothing catches on the joins
        const edges = new Map, on = (a, b) => Math.abs(a - b) < 1e-6; for (const [i, n] of list) { const x = i % W, y = i / W | 0, pts = turned(this.tiles[n & TILE_ID].shape, n), P = pts.map(([a, b]) => [(x + a) * tw, (H - 1 - y + b) * th]); pts.forEach((a, k) => { const b = pts[(k + 1) % pts.length], p = P[k], q = P[(k + 1) % P.length]; if (on(a[0], b[0]) && (on(a[0], 0) && full(x - 1, y) || on(a[0], 1) && full(x + 1, y)) || on(a[1], b[1]) && (on(a[1], 0) && full(x, y + 1) || on(a[1], 1) && full(x, y - 1))) return; const name = (u, v) => `${u.map(z => Math.round(z * 1e4))} ${v.map(z => Math.round(z * 1e4))}`; if (edges.has(name(q, p))) edges.delete(name(q, p)); else edges.set(name(p, q), [p, q]); }); }
        out.push({ walls: [...edges.values()], tile: list[0][1] & TILE_ID, layer: l.name, oneWay: false, trigger: null, friction: t.friction, bounce: t.bounce }); }
    } return out;
  }
  // which frame each moving tile shows at a time, as one word, to know when a chunk must be made again
  framesAt(sheetFor, t) { let s = ''; for (const k in this.tiles) { const a = this.tiles[k].play, sheet = a != null && sheetFor(+k); if (sheet && sheet.anims.has(a)) s += k + ':' + frameNow(sheet.anims.get(a), t) + ' '; } return s; }
  toJSON() { const rules = {}; for (const r of Object.values(this.rules)) if (typeof r.tiles !== 'function') rules[r.name] = { tiles: r.tiles, joins: r.joins, outside: r.outside }; return { width: this.width, height: this.height, tile: this.tile, chunk: this.chunk, tiles: this.tiles, rules, layers: this.layers.map(l => ({ name: l.name, data: [...l.data], order: l.order, layer: l.layer, visible: l.visible, collide: l.collide, opacity: l.opacity })) }; }
}
// a tile's outline the way the tile is turned, going round the same way as before
function turned(shape, n) { let p = shape.map(([x, y]) => { if (n & TILE_D) [x, y] = [1 - y, 1 - x]; if (n & TILE_X) x = 1 - x; if (n & TILE_Y) y = 1 - y; return [x, y]; }), area = 0; p.forEach((a, i) => { const b = p[(i + 1) % p.length]; area += a[0] * b[1] - b[0] * a[1]; }); return area < 0 ? p.reverse() : p; }
FuseEngine.tilemap = opt => new Tilemap(opt);
FuseEngine.tileFlips = { x: TILE_X, y: TILE_Y, turn: TILE_D };

Object.assign(Engine.prototype, {
  // where a map stands: its corner, and one metre each way
  stand2dMap(cam, it, L) { const B = this.under2d(it), p = this.spot2d(cam, it, L); if (!p) return null; const R = M.trs([0, 0, 0], it.turn || [0, 0, Math.sin(it.angle / 2), Math.cos(it.angle / 2)], [it.scale[0], it.scale[1], 1]), m = B ? M.mul(B, R) : R, g = this.grid2d(cam, L); m[12] = p[0]; m[13] = p[1]; m[14] = p[2]; if (g && !m[1] && !m[4]) { m[12] = Math.round(p[0] * g) / g; m[13] = Math.round(p[1] * g) / g; } return m; },
  // the chunks of one layer of a map that can be seen, each a draw of its own that the card already has, or one for each sheet it uses
  runs2d(cam, VP, e, runs) {
    const { it, L, tiles: T, i: no } = e, { map } = it, m = this.stand2dMap(cam, it, L); if (!m) return; const P = M.mul(VP, m), C = map.chunk, [tw, th] = map.tile, { g } = this; if (!it.card || it.card.g !== g) it.card = { g, held: [], chunks: new Map }; if (map.moving) it.frames = map.framesAt(n => this.scene2d.sheetFor(it, n), it.at); const k = it.opacity * T.opacity * L.opacity, tint = k === 1 && it.rgba === 0xffffffff && !L.tint ? null : inkParts([0, 1, 2, 3].map(j => it.colour[j] * L.colour[j]), k);
    for (let y = 0; y < map.down; y++) for (let x = 0; x < map.across; x++) {
      const x0 = x * C * tw - it.over, x1 = Math.min(map.width, (x + 1) * C) * tw + it.over, y1 = (map.height - y * C) * th + it.over, y0 = (map.height - Math.min(map.height, (y + 1) * C)) * th, out = [0, 0, 0, 0]; for (const [a, b] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) { const X = P[0] * a + P[4] * b + P[12], Y = P[1] * a + P[5] * b + P[13], W = P[3] * a + P[7] * b + P[15]; if (X > W) out[0]++; if (X < -W) out[1]++; if (Y > W) out[2]++; if (Y < -W) out[3]++; } if (out.includes(4)) continue;
      const at = y * map.across + x, key = no + ' ' + at; let c = it.card.chunks.get(key); if (!c || c.mark !== T.marks[at] || c.of !== T || c.moving && c.frames !== it.frames) c = this.chunk2d(it, T, x, y, c, key, T.marks[at]); for (const p of c.parts) runs.push({ s: this.scene2d.sheets.get(p.id), lit: it.lit ?? L.lit, tint, depth: e.depth, dim: it.dim, from: p.from, n: p.n, A: c, m });
    }
  },
  chunk2d(it, T, x, y, was, key, mark) {
    const { map, card } = it, C = map.chunk, W = map.width, c = was || this.array2d(), q = { ...this.squares2d(), n: 0, f: new Float32Array(EACH2 * C * C), u: null }, S = this.scene2d, many = it.sets.length > 1; c.moving = false; c.parts = [];
    for (const set of it.sets) { const from = q.n, sheet = S.sheets.get(set.id), [tw, th] = map.tile, plain = !many && !set.own, { data } = T, { tiles, height } = map, { frames } = sheet, { first } = set, down = Math.min(height, (y + 1) * C), across = Math.min(W, (x + 1) * C); for (let j = y * C; j < down; j++) for (let i = x * C; i < across; i++) { const v = data[j * W + i]; if (!v || many && S.setFor(it, v & TILE_ID) !== set) continue; const t = tiles[v & TILE_ID]; if (t && t.play != null) c.moving = true; else if (plain && v <= TILE_ID) { const f = frames[v - first]; if (f) q.put(i * tw, (height - 1 - j) * th, 0, tw, 0, 0, 0, th, 0, f.x, f.y, f.x + f.w, f.y + f.h, 0xffffffff); continue; } /* most tiles are as simple as this */ const Q = tileQuad(it, sheet, set, v, i, j); if (Q) q.put(Q[0], Q[1], 0, Q[2], Q[3], 0, Q[4], Q[5], 0, Q[6], Q[7], Q[8], Q[9], 0xffffffff); } if (q.n > from) c.parts.push({ id: set.id, from, n: q.n - from }); }
    c.mark = mark; c.of = T; c.frames = it.frames; this.fill2d(c, q); card.chunks.set(key, c); card.held = [...card.chunks.values()].flatMap(k => [k.vao, k.b]); return c;
  },
  // One row of a layer where lower things go in front: the tiles that stand on it, and those further up that say they belong to what does. They go in with the sprites, so rows with nobody between them are one draw.
  row2d(cam, VP, e, q, join) {
    const { it, L, tiles: T, row } = e, { map } = it, S = this.scene2d; let A = this.rowsAt; if (!A || A.VP !== VP || A.T !== T || A.it !== it) { const m = this.stand2dMap(cam, it, L), P = m && M.mul(VP, m), still = v => Math.abs(v) < 1e-9; A = this.rowsAt = { VP, T, it, m, P, square: m && [1, 3, 4, 7].every(i => still(P[i])), ink: T.opacity === 1 ? it.rgba : inkBytes(it.colour, it.opacity * T.opacity) }; if (map.moving) it.frames = map.framesAt(n => S.sheetFor(it, n), it.at); }
    const { m, P } = A, [tw, th] = map.tile, W = map.width; if (!m) return; for (let f = Math.min(row, map.foot); f >= 0; f--) {
      const j = row - f; let a = 0, b = W - 1; if (A.square) { const y0 = (map.height - 1 - j) * th, u = (P[5] * y0 + P[13]) / P[15], v = (P[5] * (y0 + th + it.over) + P[13]) / P[15]; if (Math.max(u, v) < -1 || Math.min(u, v) > 1) continue; const l = (-P[15] - P[12]) / P[0], r = (P[15] - P[12]) / P[0]; a = Math.max(a, Math.floor((Math.min(l, r) - it.over) / tw)); b = Math.min(b, Math.floor(Math.max(l, r) / tw)); }
      for (let i = a; i <= b; i++) { const v = T.data[j * W + i]; if (!v || footOf(map, v) !== f) continue; const set = S.setFor(it, v & TILE_ID), s = set && S.sheets.get(set.id), Q = set && tileQuad(it, s, set, v, i, j); if (!Q) continue; const n = q.n; q.put(m[0] * Q[0] + m[4] * Q[1] + m[12], m[1] * Q[0] + m[5] * Q[1] + m[13], m[2] * Q[0] + m[6] * Q[1] + m[14], m[0] * Q[2] + m[4] * Q[3], m[1] * Q[2] + m[5] * Q[3], m[2] * Q[2] + m[6] * Q[3], m[0] * Q[4] + m[4] * Q[5], m[1] * Q[4] + m[5] * Q[5], m[2] * Q[4] + m[6] * Q[5], Q[6], Q[7], Q[8], Q[9], A.ink); join(it, L, e.depth, s, null, n); }
    }
  }
});
const footOf = (map, v) => { const t = map.tiles[v & TILE_ID]; return t && t.foot || 0; };
// ---- which sheets a map takes its tiles from: [{ sheet, first, own }]. first: the tile's number that is its frame 0. own: tiles keep their own size and stand on their square, where they would be made to fit it
const uses = (it, id) => it.sets ? it.sets.some(q => q.id === id) : it.sheet === id, setPart = q => q && typeof q === 'object' && 'sheet' in q ? q : { sheet: q };
function setsFor(it, S, list) {
  let at = 1; if (list != null || !it.sets) it.sets = (Array.isArray(list) ? list : [list ?? it.sheet]).map(q => { const { sheet, first = at, own = false } = setPart(q), s = S.sheetOf(sheet); if (!(Number.isInteger(first) && first >= at)) throw unsure(`The tiles of ${sheet} would begin at ${first}, and those before it go up to ${at - 1}.`); if (s.frames.some(f => f.turned)) throw unsure('A map cannot use a sheet with frames that lie on their side: pack it without turning.'); at = first + s.frames.length; return { id: sheet, first, own: !!own }; });
  it.over = 0; for (const q of it.sets) if (q.own) { const s = S.sheetOf(q.id); for (const f of s.frames) it.over = Math.max(it.over, Math.max(f.w, f.h) / s.ppu - Math.min(...it.map.tile)); }
}
Object.assign(Scene2D.prototype, {
  setFor(it, no) { for (let i = it.sets.length - 1; i >= 0; i--) if (it.sets[i].first <= no) return it.sets[i]; return null; },
  sheetFor(it, no) { const q = this.setFor(it, no); return q && this.sheets.get(q.id); }
});
// One tile as [corner x, y, one side x, y, the other side x, y, its part of the picture], in the map's own space, or null when there is no such frame. The same list is used again.
const TQ = new Float64Array(10);
function tileQuad(it, s, set, v, i, j) {
  const { map } = it, [tw, th] = map.tile, id = v & TILE_ID, t = map.tiles[id], f = s.frames[t && t.play != null && s.anims.has(t.play) ? frameNow(s.anims.get(t.play), it.at) : id - set.first]; if (!f) return null; const X = i * tw, Y = (map.height - 1 - j) * th, H = v & TILE_X, U = v & TILE_Y, D = v & TILE_D, w = set.own ? (D ? f.h : f.w) / s.ppu : tw, h = set.own ? (D ? f.w : f.h) / s.ppu : th, x1 = f.x + f.w, y1 = f.y + f.h;
  if (D) { TQ[0] = H ? X : X + w; TQ[1] = U ? Y : Y + h; TQ[2] = 0; TQ[3] = U ? h : -h; TQ[4] = H ? w : -w; TQ[5] = 0; TQ[6] = f.x; TQ[7] = f.y; TQ[8] = x1; TQ[9] = y1; } else { TQ[0] = X; TQ[1] = Y; TQ[2] = w; TQ[3] = 0; TQ[4] = 0; TQ[5] = h; TQ[6] = H ? x1 : f.x; TQ[7] = U ? y1 : f.y; TQ[8] = H ? f.x : x1; TQ[9] = U ? f.y : y1; } return TQ;
}

// ---- a camera for flat games. It faces the x and y plane, follows something, stays inside a level, shakes, and can keep every dot of the art on whole dots of the screen.
// It only makes an ordinary camera for engine.setCamera(), so it goes with 3D scenes too: give it a fovY and near things slide past far ones by themselves. engine may be left out: then step() just gives the camera back.
FuseEngine.camera2d = (engine, opt = {}) => {
  const size = opt.size || (() => engine ? [engine.canvas.width || 1, engine.canvas.height || 1] : [1280, 720]), good = (v, what) => { if (!(v > 0 && v < 1e9)) throw unsure(`${what} must be above 0.`); return v; };
  const me = {
    position: [0, 0], height: 10, pixelsPerUnit: 16, pixelPerfect: false, lowRes: false, zoom: 1, deadZone: [0, 0], smooth: .12, lead: [0, 0], bounds: null, fovY: null, pitch: 0, yaw: 0, distance: 10, target: null, fit: null, rooms: null, slide: .5, room: -1, sliding: false,
    set(d) {
      for (const k of ['height', 'pixelsPerUnit', 'zoom', 'distance']) if (d[k] !== undefined) me[k] = good(d[k], k); if (d.position) me.position = [...numbers(d.position, 'position', 2, 1)]; if (d.pixelPerfect !== undefined) me.pixelPerfect = !!d.pixelPerfect; if (d.lowRes !== undefined) me.lowRes = !!d.lowRes; if (d.deadZone !== undefined) me.deadZone = typeof d.deadZone === 'number' ? [d.deadZone, d.deadZone] : [...numbers(d.deadZone, 'deadZone', 2, 1)]; if (d.lead !== undefined) me.lead = [...numbers(d.lead, 'lead', 2, 1)]; if (d.smooth !== undefined) { if (!(d.smooth >= 0)) throw unsure('smooth is in seconds, 0 or more.'); me.smooth = d.smooth; }
      if (d.bounds !== undefined) { const b = d.bounds && [...numbers(d.bounds, 'bounds', 4, 1)]; if (b && !(b[2] >= b[0] && b[3] >= b[1])) throw unsure('bounds is [left, bottom, right, top].'); me.bounds = b || null; } for (const k of ['pitch', 'yaw']) if (d[k] !== undefined) me[k] = d[k]; if (d.fovY !== undefined) { if (d.fovY != null && !(d.fovY > 0 && d.fovY < 3)) throw unsure('fovY is an angle in radians.'); me.fovY = d.fovY; }
      if (d.fit !== undefined) { const f = d.fit === true ? {} : d.fit, q = f && { margin: f.margin ?? 2, most: f.most ?? Infinity }; if (q && !(q.margin >= 0 && q.most > 0)) throw unsure('fit is { margin, most }: how much to keep round them, and the most height to show.'); me.fit = q || null; if (!q) tall = null; }
      if (d.slide !== undefined) { if (!(d.slide >= 0)) throw unsure('slide is in seconds, 0 or more.'); me.slide = d.slide; } if (d.rooms !== undefined) { me.rooms = d.rooms ? Array.from(d.rooms, r => { const b = [...numbers(r, 'Each of rooms', 4, 1)]; if (!(b[2] > b[0] && b[3] > b[1])) throw unsure('Each of rooms is [left, bottom, right, top].'); return b; }) : null; me.room = -1; me.sliding = false; going = null; }
      if (d.follow !== undefined) me.target = d.follow; return me;
    },
    // what: a function that gives [x, y], the id of a sprite, a list of either to follow them all, or null to stand still. now: go there at once
    follow(what, now = false) { me.target = what; if (now) { tall = null; me.room = -1; going = null; me.sliding = false; const p = aim(); if (p) { me.position = [p[0] + me.lead[0], p[1] + me.lead[1]]; pace = [0, 0]; } } return me; },
    // a knock that dies away. strength is how far it may move, in units
    shake(strength = .3, seconds = .35) { if (!(strength >= 0 && seconds > 0)) throw unsure('shake() takes how far, and for how many seconds.'); if (strength >= power()) quake = { strength, seconds, t: 0 }; return me; },
    // dots of the screen to one unit
    get scale() { const [, h] = size(); return me.exact ? me.pixelsPerUnit * me.dots : h / (high() / me.zoom); },
    get exact() { return (me.pixelPerfect || me.lowRes) && !me.fovY && !me.pitch && !me.yaw; },
    // screen dots to each dot of the art: as many whole ones as will still show the height asked for
    get dots() { const [, h] = size(), n = h * me.zoom / (high() * me.pixelsPerUnit) + 1e-6, d = Math.max(1, Math.floor(n)); return tall !== null && was && d > was && n - .15 < was + 1 ? was : d; }, // while it fits people in, it is slow to come closer, so that it never flickers between two sizes
    // what can be seen, [left, bottom, right, top], where z is 0
    get view() { const [w, h] = size(), s = me.scale, [x, y] = shown, [a, b] = across(); return [x - a / 2, y - b / 2, x - a / 2 + w / s, y - b / 2 + h / s]; },
    // Follows, for some seconds, and hands the camera to the engine if it has changed.
    step(seconds = 0) {
      const p = aim(), P = me.position; if (me.fit && p && spread) { const [w, h] = size(), want = clamp(Math.max(spread[1] + 2 * me.fit.margin, (spread[0] + 2 * me.fit.margin) * h / w) * me.zoom, me.height, Math.max(me.height, me.fit.most)); if (me.exact) was = me.dots; tall = tall === null || !me.smooth ? want : tall + (want - tall) * (1 - Math.exp(-2 / me.smooth * seconds)); } else if (!me.fit) tall = null;
      if (me.rooms && p) { const holds = r => r && p[0] >= r[0] && p[0] <= r[2] && p[1] >= r[1] && p[1] <= r[3]; if (!holds(me.rooms[me.room])) { const n = me.rooms.findIndex(holds); if (n >= 0) { if (me.room >= 0 && me.slide > 0) going = { from: [...P], t: 0 }; me.room = n; } } }
      if (p && !going) for (const k of [0, 1]) { const off = p[k] + me.lead[k] - P[k], half = me.deadZone[k] / 2, to = P[k] + (Math.abs(off) > half ? off - Math.sign(off) * half : 0); if (!me.smooth) { P[k] = to; continue; } if (!(seconds > 0)) continue; const w = 2 / me.smooth, x = w * seconds, e = 1 / (1 + x + .48 * x * x + .235 * x * x * x), d = P[k] - to, t = (pace[k] + w * d) * seconds; pace[k] = (pace[k] - w * t) * e; P[k] = to + (d + t) * e; } // a spring that never overshoots
      const s = me.scale, seen = across(), edge = me.rooms && me.rooms[me.room] || me.bounds, within = (v, k) => { if (!edge) return v; const a = edge[k] + seen[k] / 2, b = edge[2 + k] - seen[k] / 2; return a > b ? (a + b) / 2 : clamp(v, a, b); };
      if (going) { going.t += seconds; const t = Math.min(1, going.t / me.slide), e = t * t * (3 - 2 * t); for (const k of [0, 1]) P[k] = going.from[k] + (within(p ? p[k] + me.lead[k] : P[k], k) - going.from[k]) * e; pace = [0, 0]; if (t >= 1) going = null; } else for (const k of [0, 1]) { const to = within(P[k], k); if (to !== P[k]) { P[k] = to; pace[k] = 0; } } me.sliding = !!going;
      const q = power(), t = quake ? quake.t * 38 : 0; shown = [P[0] + q * Math.sin(t * 1.13 + 1) * Math.cos(t * .37), P[1] + q * Math.sin(t * .97 + 4) * Math.cos(t * .53 + 2)]; if (quake && (quake.t += seconds) >= quake.seconds) quake = null;
      const step = me.exact ? me.lowRes ? me.pixelsPerUnit : s : null; if (step) shown = shown.map((v, k) => { const half = seen[k] * step / 2; return (Math.round(v * step - half) + half) / step; });
      const far = me.fovY ? seen[1] / 2 / Math.tan(me.fovY / 2) : me.distance, c = Math.cos(me.pitch), back = [Math.sin(me.yaw) * c, Math.sin(me.pitch), Math.cos(me.yaw) * c], at = [shown[0], shown[1], 0], cam = { position: at.map((v, k) => v + back[k] * far), target: at, up: [0, 1, 0], ...(me.fovY ? { projection: 'perspective', fovY: me.fovY } : { projection: 'orthographic', orthoHeight: seen[1] }) };
      if (engine) { const cell = me.exact && me.lowRes ? me.dots : 1, S = engine.scene2d; if (S.grid !== step || S.cell !== cell) { if (S.cell !== cell) engine.touch(); S.grid = step; S.cell = cell; S.touch(); } const sign = JSON.stringify(cam); if (sign !== sent) { sent = sign; engine.setCamera(cam); } } return cam;
    },
    // a point on the canvas, in CSS pixels, as [x, y] on the plane at z
    toWorld(x, y, z = 0) { if (!engine) throw unsure('toWorld() needs an engine.'); const { origin: o, direction: d } = engine.unproject(x, y); if (Math.abs(d[2]) < 1e-9) return null; const t = (z - o[2]) / d[2]; return [o[0] + d[0] * t, o[1] + d[1] * t]; }
  };
  // what the picture takes in, in units. At the art's own size it is whole dots of the art, and the last may be cut by the edge of the canvas
  const across = () => { const [w, h] = size(), s = me.scale, d = me.exact && me.lowRes ? me.dots : 0; return d ? [Math.ceil(w / d) / me.pixelsPerUnit, Math.ceil(h / d) / me.pixelsPerUnit] : [w / s, h / s]; };
  let tall = null, was = 0, spread = null, going = null; const high = () => tall ?? me.height; let pace = [0, 0], quake = null, shown = [0, 0], sent = null; const power = () => quake ? quake.strength * (1 - quake.t / quake.seconds) ** 2 : 0;
  // where one of them is, or the middle of them all, and how far apart they are
  const aim = () => { const t = me.target; if (!Array.isArray(t)) { spread = null; return spotOf(t); } const all = t.map(spotOf).filter(Boolean); if (!all.length) return null; const lo = [0, 1].map(k => Math.min(...all.map(p => p[k]))), hi = [0, 1].map(k => Math.max(...all.map(p => p[k]))); spread = [hi[0] - lo[0], hi[1] - lo[1]]; return [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2]; };
  const spotOf = t => { if (t == null) return null; if (typeof t === 'function') return t(); const it = engine && engine.scene2d.items.get(t); if (!it) return null; const B = engine.under2d(it); return B === null ? null : B ? M.point(B, it.position) : it.position; };
  me.set(opt); shown = [...me.position]; if (me.target != null) me.follow(me.target, true); return me;
};

// ---- physics for flat games. It is the same world as FuseEngine.physics (74), with everything held to the x and y plane, so step, advance, events, layers, snapshots and moving platforms are all the same, and flat and solid things can share it.
FuseEngine.physics2d = (() => {
  const P = FuseEngine.physics, DEEP = 50, turnOf = a => [0, 0, Math.sin(a / 2), Math.cos(a / 2)], two = (p, what) => [...numbers(p, what, 2, 1)], three = p => [p[0], p[1], 0];
  const shapes = {
    box: (w, h = w) => ({ type: 'box', h: [w / 2, h / 2, Math.max(w, h)] }), circle: r => P.shapes.sphere(r), capsule: (r, height) => P.shapes.capsule(r, height),
    // any outline, in order round the edge, for things that do not fall
    polygon(points) { let area = 0; points.forEach((a, i) => { const b = points[(i + 1) % points.length]; area += a[0] * b[1] - b[0] * a[1]; }); if (points.length < 3 || !area) throw unsure('A polygon needs at least three corners that are not in a line.'); const p = area < 0 ? [...points].reverse() : points; return walls(p.map((a, i) => [a, p[(i + 1) % p.length]])); }
  };
  // edges, solid on their left, as tall walls
  function walls(edges) { const v = []; for (const [a, b] of edges) v.push(a[0], a[1], -DEEP, b[0], b[1], -DEEP, b[0], b[1], DEEP, a[0], a[1], -DEEP, b[0], b[1], DEEP, a[0], a[1], DEEP); return P.shapes.mesh(new Float32Array(v)); }
  const deepen = s => s.type === 'box' ? { type: 'box', h: [s.h[0], s.h[1], DEEP] } : s; // still things reach far each way, so the nearest way out is never towards you

  const createWorld = ({ gravity = -9.81, ...rest } = {}) => P.createWorld({ gravity: typeof gravity === 'number' ? [0, gravity, 0] : three(gravity), ...rest });
  // p: [x, y], angle: radians, spin: false to stay upright. oneWay: solid from above only, or [x, y], the side it is solid from
  function addBody(world, { p = [0, 0], angle = 0, spin = true, oneWay = null, shape, kind = 'static', offset = [0, 0], tag = null, ...rest }) {
    if (oneWay && shape && shape.type === 'mesh') throw unsure('A one-way platform is a box.'); const way = oneWay === true ? [0, 1] : oneWay, l = way && Math.hypot(...way), b = P.addBody(world, { ...rest, kind, shape: shape && kind !== 'dynamic' && kind !== 'character' ? deepen(shape) : shape, p: three(two(p, 'p')), q: turnOf(angle), offset: three(offset), lockMove: [false, false, true], lockTurn: [true, true, !spin], oneWay: way ? [way[0] / l, way[1] / l, 0] : null }); if (tag != null) b.tag = tag; return b;
  }
  const at = (world, id) => { const q = P.placeOf(world, id); return q && { x: q.t[0], y: q.t[1], angle: 2 * Math.atan2(q.r[2], q.r[3]) }; };
  const place = (p, angle) => ({ t: three(p), ...(angle === undefined ? {} : { r: turnOf(angle) }) }), flat = h => h && { id: h.id, distance: h.distance, point: h.point.slice(0, 2), normal: h.normal.slice(0, 2) };

  // The solid tiles of a map (83), as few still bodies as will do. Call it again when the map has changed. Bodies are called `id 0`, `id 1` and so on; triggers carry the tile's own word as their tag.
  function addMap(world, id, map, { p = [0, 0], layer = 'default', friction = .6, bounce = 0, of } = {}) {
    removeMap(world, id); return map.solids(of).map((s, i) => addBody(world, { id: `${id} ${i}`, shape: s.walls ? walls(s.walls) : shapes.box(s.w, s.h), p: s.walls ? p : [p[0] + s.x, p[1] + s.y], oneWay: s.oneWay || null, trigger: s.trigger != null && s.trigger !== false, tag: typeof s.trigger === 'string' ? s.trigger : null, friction: s.friction ?? friction, bounce: s.bounce ?? bounce, layer }).id);
  }
  function removeMap(world, id) { const old = world.bodies.filter(b => typeof b.id === 'string' && b.id.startsWith(id + ' ') && /^\d+$/.test(b.id.slice(String(id).length + 1))); for (const b of old) P.removeBody(world, b.id); return old.length; }

  // Puts sprites where bodies are. pairs: { sprite: body } by name, or nothing when they share names
  function show(world, engine, pairs = null) { const S = engine.scene2d; let n = 0; const go = (id, b) => { const it = b && S.items.get(id); if (!it || b.kind === 'static' && pairs === null) return; const o = at(world, b.id); if (it.position[0] !== o.x || it.position[1] !== o.y || b.kind !== 'character' && it.angle !== o.angle) { S.move(id, o.x, o.y, undefined, b.kind === 'character' ? undefined : o.angle); n++; } }; if (pairs) for (const id in pairs) go(id, P.bodyOf(world, pairs[id])); else for (const b of world.bodies) go(b.id, b); return n; }

  // Somebody who runs and jumps, seen from the side. Call step({ x, jump, down }) before each physics step; jump is whether it is held. coyote: how long after an edge a jump still counts, and buffer: how long before landing. cut: how much of a rise is kept when jump is let go
  function platformer(world, id, { speed, jump, coyote = .08, buffer = .1, cut = .45, airJumps = 0 } = {}) {
    const first = P.bodyOf(world, id); if (!first || !first.character) throw unsure(`There is no character called ${id}.`); let since = Infinity, wait = 0, held = false, rising = false, left = airJumps; const me = {
      id, facing: 1, state: 'idle',
      step({ x = 0, jump: press = false, down = false } = {}, dt = P.STEP) {
        const b = P.bodyOf(world, id); if (!b) return false; const c = b.character, tall = jump ?? c.jump, g = -world.gravity[1] * b.gravityScale; if (c.grounded) { since = 0; left = airJumps; rising = false; } else since += dt; wait = press && !held ? buffer + dt : wait - dt; held = press; const under = c.grounded ? P.bodyOf(world, c.ground) : null;
        if (wait > 0 && down && under && under.oneWay) { b.through = world.time + .3; c.grounded = false; wait = 0; since = Infinity; } else if (wait > 0 && (since <= coyote || left > 0) && g > 0) { if (since > coyote) left--; P.setVelocity(world, id, [b.v[0], Math.sqrt(2 * g * tall) + Math.max(0, under ? under.v[1] : 0), 0]); wait = 0; since = Infinity; rising = true; } else if (rising && !press) { if (b.v[1] > 0) b.v[1] *= cut; rising = false; }
        const go = clamp(x, -1, 1); if (go) me.facing = Math.sign(go); P.setCharacterInput(world, id, { move: [go * (speed ?? c.speed), 0, 0] }); me.state = c.grounded ? Math.abs(b.v[0]) > .1 ? 'run' : 'idle' : b.v[1] > 0 ? 'jump' : 'fall'; return true;
      }
    }; return me;
  }
  // Somebody seen from above, in a world with no gravity: a body that falls, held upright. step({ x, y }) before each physics step
  function topDown(world, id, { speed = 5, rate = 60 } = {}) { const first = P.bodyOf(world, id); if (!first || first.kind !== 'dynamic') throw unsure(`${id} must be a dynamic body.`); const me = { id, facing: [0, -1], moving: false, step({ x = 0, y = 0 } = {}, dt = P.STEP) { const b = P.bodyOf(world, id); if (!b) return false; const l = Math.max(1, Math.hypot(x, y)), dx = x / l * speed - b.v[0], dy = y / l * speed - b.v[1], d = Math.hypot(dx, dy), k = d > rate * dt ? rate * dt / d : 1; me.moving = !!(x || y); if (me.moving) me.facing = Math.abs(x) > Math.abs(y) ? [Math.sign(x), 0] : [0, Math.sign(y)]; if (d > 1e-9) P.setVelocity(world, id, [b.v[0] + dx * k, b.v[1] + dy * k, 0]); return true; } }; return me; }

  return {
    shapes, createWorld, addBody, addMap, removeMap, show, at, platformer, topDown, step: P.step, advance: P.advance, removeBody: P.removeBody, bodyOf: P.bodyOf, snapshot: P.snapshot, restore: P.restore,
    setPlace: (world, id, p, angle) => P.setTransform(world, id, place(p, angle)), moveTo: (world, id, p, angle) => P.moveTo(world, id, place(p, angle)), setVelocity: (world, id, v, spin) => P.setVelocity(world, id, three(v), spin === undefined ? undefined : [0, 0, spin]), applyForce: (world, id, f) => P.applyForce(world, id, three(f)), applyImpulse: (world, id, j, where) => P.applyImpulse(world, id, three(j), where ? three(where) : null),
    raycast: (world, from, to, max, o) => flat(P.raycast(world, three(from), three(to), max, o)), sweep: (world, shape, from, to, max, o) => flat(P.sweep(world, shape, three(from), three(to), max, o)), overlaps: (world, shape, p, o) => P.overlaps(world, shape, three(p), o),
    // lets something drop through the platforms it stands on that are solid from above only
    drop(world, id, seconds = .3) { const b = P.bodyOf(world, id); if (!b) return false; b.through = world.time + seconds; P.wake(b); return true; }
  };
})();

// ---- particles among the flat things: smoke behind one layer and in front of another. One emitter takes one place in the order, with its layer's order, parallax, visible and depth.
Object.assign(Engine.prototype, {
  // The list of what is drawn, with the emitters put in where they go. With none it is the list as it was
  withMotes2d(laid, all) {
    if (!laid.length) return all; const S = this.scene2d; return [...all, ...laid.map((it, i) => { const L = S.layerOf(it.layer), at = this.moteAt(it); return { it, L, motes: it, on: L.visible, lo: L.order, order: it.order, k: L.sort === 'y' && at ? -at[13] : 0, n: Infinity, i }; })].sort(inOrder);
  },
  laidMotes(E, { it, L }, from) {
    const { gl } = this, { eye } = E.cam, [a, b] = L.parallax, o = (from.options || this.options), deep = L.depth !== 'always'; gl.disable(gl.CULL_FACE); if (deep) { gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); } else gl.disable(gl.DEPTH_TEST); this.over();
    this.putMotes(E.cam, a === 1 && b === 1 ? E.VP : M.mul(E.VP, M.trs([eye[0] * (1 - a), eye[1] * (1 - b), 0], [0, 0, 0, 1], [1, 1, 1])), [it], { uInk: true, uClear: from.back ? !from.back[3] : false, uExp: 2 ** o.exposure, uView: viewNo(o.view) }, false);
  }
});

// ---- picking more than the top one: everything under a point, and every sprite in a box dragged on the canvas. For editors.
Object.assign(Engine.prototype, {
  // Every sprite and tile under a point, the topmost first. The settings are those of pick2d
  pickAll2d(x, y, opt) { return this.under2dAt(x, y, opt); },
  // The sprites in a box on the canvas, in CSS pixels, by any two of its corners, the topmost first. whole: only those that are all inside it. Ones that repeat are left out, as they are everywhere.
  pickBox2d(x0, y0, x1, y1, { whole = false, ignore = [] } = {}) {
    numbers([x0, y0, x1, y1], 'The box', 4, 1); if (this.dead || !this.flat) return []; const S = this.scene2d, { cam } = this.sight(), box = [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)], out = [], all = S.sorted((it, L) => this.spot2d(cam, it, L), p => V.dot(V.sub(p, cam.eye), cam.fwd));
    for (let i = all.length - 1; i >= 0; i--) {
      const { it, L, on, tiles } = all[i]; if (!on || tiles || it.repeat || ignore.includes(it.id)) continue; const s = it.sheet == null ? null : S.sheets.get(it.sheet), f = frameOf(it, s); if (!this.stand2d(cam, it, L, f, s)) continue;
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

// ---- maps made in Tiled: its JSON (.tmj, or .json) as a map of ours, with what the sheet needs and the objects laid on it. One unit is one tile across. Nothing is fetched: open the picture named in `image` yourself.
FuseEngine.readTiled = (json, { tilesets = {} } = {}) => {
  let J = json; if (typeof J === 'string') { try { J = JSON.parse(J); } catch { throw unsure('That is not JSON that can be read. Save the map from Tiled as JSON (.tmj).'); } } if (!J || !Array.isArray(J.layers) || !Array.isArray(J.tilesets)) throw unsure('That is not a map from Tiled.'); if (J.orientation && J.orientation !== 'orthogonal') throw unsure(`Only maps of square tiles can be read, and this one is ${J.orientation}.`);
  const tw = J.tilewidth, th = J.tileheight, sets = J.tilesets.map(q => { if (!q.source) return q; const at = Object.keys(tilesets).find(k => k === q.source || k.split(/[\\/]/).pop() === q.source.split(/[\\/]/).pop()); let T = tilesets[at]; if (T === undefined) throw unsure(`The tileset is in a file of its own, ${q.source}: give it in tilesets, or choose Embed Tileset in Tiled and save the map again.`); if (typeof T === 'string') { try { T = JSON.parse(T); } catch { throw unsure(`${q.source} is not JSON: export the tileset from Tiled as a .tsj file.`); } } return { ...T, firstgid: q.firstgid }; }).sort((a, b) => a.firstgid - b.firstgid); if (!sets.length) throw unsure('This map has no tileset.');
  for (const T of sets) { if (!T.image) throw unsure(`The tileset ${T.name || ''} must be one picture, not a collection of them.`); }
  const props = o => Object.fromEntries((o.properties || []).map(p => [p.name, p.value])), first = sets[0].firstgid, tidy = v => { v >>>= 0; const id = v & 0x0fffffff; return id ? (id - first + 1 | v & (TILE_X | TILE_Y | TILE_D)) >>> 0 : 0; };
  const cells = (d, l) => { if (Array.isArray(d)) return d; if (l.encoding !== 'base64' || l.compression) throw unsure(`The layer ${l.name} is packed: set Tile Layer Format to CSV in Tiled's map properties and save it again.`); const s = atob(d), b = Uint8Array.from(s, c => c.charCodeAt(0)); return new Uint32Array(b.buffer); };
  // what is in groups, as if it were not
  const flat = (list, up, out = []) => { for (const l of list) { const q = { l, on: up.on && l.visible !== false, k: up.k * (l.opacity ?? 1), p: { ...up.p, ...props(l) }, far: [up.far[0] * (l.parallaxx ?? 1), up.far[1] * (l.parallaxy ?? 1)], at: [up.at[0] + (l.offsetx || 0), up.at[1] + (l.offsety || 0)] }; if (l.type === 'group') flat(l.layers || [], q, out); else out.push(q); } return out; }, all = flat(J.layers, { on: true, k: 1, p: {}, far: [1, 1], at: [0, 0] }), skipped = [];
  let x0 = 0, y0 = 0, W = J.width, H = J.height; const laid = all.filter(q => q.l.type === 'tilelayer'), parts = laid.flatMap(q => q.l.chunks || []); if (parts.length) { x0 = Math.min(...parts.map(c => c.x)); y0 = Math.min(...parts.map(c => c.y)); W = Math.max(...parts.map(c => c.x + c.width)) - x0; H = Math.max(...parts.map(c => c.y + c.height)) - y0; } // a map without edges: as big as what has been drawn on it
  const tiles = {}, sheets = sets.map((T, i) => ({ name: T.name || `tiles ${i + 1}`, first: T.firstgid - first + 1, own: T.tilewidth !== tw || T.tileheight !== th, image: T.image, tile: [T.tilewidth, T.tileheight], margin: T.margin || 0, spacing: T.spacing || 0, pixelsPerUnit: tw, animations: {} })); sets.forEach((T, i) => { for (const t of T.tiles || []) {
    const { first, animations } = sheets[i], n = first + t.id, p = props(t), d = {}, box = ((t.objectgroup || {}).objects || []).find(o => !o.ellipse && !o.point && !o.polyline), q = box ? { ...p, ...props(box) } : p; for (const k of ['solid', 'oneWay', 'trigger', 'friction', 'bounce', 'foot', 'shadow']) if (q[k] !== undefined && q[k] !== '') d[k] = q[k];
    if (box) { const pts = (box.polygon || [{ x: 0, y: 0 }, { x: box.width, y: 0 }, { x: box.width, y: box.height }, { x: 0, y: box.height }]).map(c => [clamp((box.x + c.x) / tw, 0, 1), clamp((T.tileheight - box.y - c.y) / th, 0, 1)]), wide = k => Math.max(...pts.map(p => p[k])) > Math.min(...pts.map(p => p[k])), whole = !box.polygon && pts[0][0] < .01 && pts[2][0] > .99 && pts[0][1] > .99 && pts[2][1] < .01; if (wide(0) && wide(1) && !d.oneWay && !(d.trigger != null && d.trigger !== false)) { d.solid = true; if (!whole) d.shape = pts; } }
    if (t.animation && t.animation.length) { d.play = 'tile ' + n; animations[d.play] = { frames: t.animation.map(a => a.tileid), seconds: t.animation.map(a => a.duration / 1000) }; } if (Object.keys(d).length) tiles[n] = d;
  } });
  let deep = false; const far = {}, map = new Tilemap({ width: W, height: H, tile: [1, th / tw], tiles, layers: [] }), objects = []; all.forEach((q, i) => {
    const { l } = q; if (l.type === 'tilelayer') { const D = new Uint32Array(W * H), put = (c, w, x, y) => { const v = cells(c, l); for (let k = 0; k < v.length; k++) { const n = tidy(v[k]); if (n) D[(y + (k / w | 0)) * W + x + k % w] = n; } }; if (l.chunks) for (const c of l.chunks) put(c.data, c.width, c.x - x0, c.y - y0); else put(l.data, l.width, 0, 0); const slides = q.far.some(v => v !== 1), sort = q.p.sort === 'y'; deep ||= sort; if (slides || deep) far[l.name] = { ...(slides ? { parallax: q.far } : {}), ...(sort ? { sort: 'y' } : {}), ...(deep ? { order: i } : {}) }; map.addLayer({ name: l.name, data: D, order: i, layer: slides || deep ? l.name : null, visible: q.on, collide: q.p.collide !== false, opacity: clamp(q.k, 0, 1) }); if (q.at[0] || q.at[1]) skipped.push(`${l.name} is moved by some dots, which is left out`); }
    else if (l.type === 'objectgroup') for (const o of l.objects || []) { const at = (x, y) => [(o.x + x + q.at[0]) / tw - x0, (H + y0) * th / tw - (o.y + y + q.at[1]) / tw], up = o.gid ? 0 : o.height || 0, line = o.polygon || o.polyline; objects.push({ id: o.id, name: o.name || '', type: o.type || o.class || '', layer: l.name, position: at((o.width || 0) / 2, o.gid ? -(o.height || 0) / 2 : up / 2), size: [(o.width || 0) / tw, (o.height || 0) / tw], rotation: -(o.rotation || 0) * Math.PI / 180, points: line ? line.map(p => at(p.x, p.y)) : null, tile: o.gid ? tidy(o.gid) & TILE_ID : 0, visible: q.on && o.visible !== false, properties: props(o) }); }
    else skipped.push(`${l.name} is a ${l.type}`);
  });
  const { tile, margin, spacing, pixelsPerUnit, animations, image } = sheets[0]; return { map, sheet: { tile, margin, spacing, pixelsPerUnit, animations }, image, sheets, layers: far, objects, properties: props(J), skipped };
};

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

// ---- light on flat things, for those that ask (lit: true, on a sprite or a layer). It is a shader of its own, so what does not ask is drawn by the plain one just as before, and this one is only compiled once something has.
// Lamps are flat: a place, a reach and a falloff, all in the plane. A height over the plane tells normal maps where the light comes from. Shadows are found here on the page: for each lamp, how far the light gets in each of 1,024 directions before it leaves something solid. So the solid thing itself is lit, and what is behind it is dark.
const LAMPS2 = 16, WAYS2 = 1024;
const LIT_VS = HEAD + `layout(location=0) in vec3 aAt; layout(location=1) in vec3 aX; layout(location=2) in vec3 aY; layout(location=3) in vec4 aR; layout(location=4) in vec4 aC;
uniform mat4 uVP,uW; uniform vec3 uFace; uniform float uNear; out vec2 vUv; out vec3 vP; flat out vec4 vR,vC; flat out vec3 vX,vY,vN;
void main(){ vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1); vUv=vec2(mix(aR.x,aR.z,c.x),mix(aR.w,aR.y,c.y)); vR=vec4(min(aR.xy,aR.zw),max(aR.xy,aR.zw)); vC=aC; mat3 W=mat3(uW); vX=normalize(W*aX); vY=normalize(W*aY); vN=cross(vX,vY); if(dot(vN,uFace)<0.)vN=-vN; if(aR.z<aR.x)vX=-vX; if(aR.w<aR.y)vY=-vY;
 vec4 w=uW*vec4(aAt+aX*c.x+aY*c.y,1.),p=uVP*w; vP=w.xyz; p.z-=uNear*(p.w-p.z); p.z=clamp(p.z,-p.w,p.w); gl_Position=p; }`;
// four rows a lamp: place (or way) and kind | colour and reach | where it points and the cosine of its edge | the cosine where it is full, falloff, shadow row, softness. Kinds: 0 a sun of the scene, 1 a lamp of the scene, 2 a flat one
const LIT_FS = flatFS(`in vec3 vP; flat in vec3 vX,vY,vN; uniform sampler2D uN,uDeep; uniform vec4 uLamp[${LAMPS2 * 4}]; uniform vec3 uDark; uniform int uCount; uniform bool uBumps;
float reach(int row,vec2 d,float r,float soft){ float s=max(.5,soft/max(r,1e-4)*${(WAYS2 / 2 / Math.PI).toFixed(3)}*.3),a=(atan(-d.y,-d.x)/6.2831853+.5)*${WAYS2}.-.5,sum=0.; for(int i=0;i<8;i++){ float q=a+(float(i)-3.5)*s,f=floor(q); ivec2 k=ivec2(int(f)&${WAYS2 - 1},row/4),j=ivec2((k.x+1)&${WAYS2 - 1},k.y); sum+=mix(step(r,texelFetch(uDeep,k,0)[row%4]+.004*r),step(r,texelFetch(uDeep,j,0)[row%4]+.004*r),q-f); } return sum/8.; }
vec3 lamps(vec3 n){ vec3 sum=uDark; for(int i=0;i<uCount;i++){ vec4 A=uLamp[i*4],B=uLamp[i*4+1],C=uLamp[i*4+2],D=uLamp[i*4+3]; if(A.w>1.5){ vec2 d=A.xy-vP.xy; float r=length(d); if(r>=B.w)continue; float k=pow(1.-r*r/(B.w*B.w),D.y); if(C.w>-1.)k*=smoothstep(C.w,D.x,dot(-d/max(r,1e-5),C.xy)); if(uBumps){ vec3 l=normalize(vec3(d,A.z)); k*=max(dot(n,l),0.)/max(l.z,.35); } if(k>0.&&D.z>=0.)k*=reach(int(D.z),d,r,D.w); sum+=B.rgb*k; }
 else if(A.w<.5)sum+=B.rgb*max(dot(n,A.xyz),0.); else { vec3 q=A.xyz-vP; float d2=max(dot(q,q),1e-8),d=sqrt(d2),k=max(dot(n,q/d),0.)/max(d2,D.w); if(C.w>-1.)k*=smoothstep(C.w,max(D.x,C.w+1e-4),dot(q/d,C.xyz)); if(B.w<1e29){ float e=d/B.w; e*=e; k*=max(1.-e*e,0.); } sum+=B.rgb*k; } } return sum; }`,
  `if(o.a>0.){ vec3 n=vN; if(uBumps){ vec3 b=texture(uN,t/uSize).xyz*2.-1.; n=normalize(vX*b.x+vY*b.y+vN*max(b.z,.05)); } vec3 c=o.rgb/o.a; c=mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c))*lamps(n); c=clamp(c,0.,1.); o.rgb=mix(12.92*c,1.055*pow(max(c,vec3(1e-6)),vec3(1./2.4))-.055,step(.0031308,c))*o.a; }`);
PROGRAMS.lit2 = [LIT_VS, LIT_FS];

Object.assign(Scene2D.prototype, {
  // ambient: how bright lit things are where no lamp reaches, a number or a colour. scene: take the lights and the world of the scene as well
  setLighting(d) { const L = this.lighting = { ...this.lighting }; if (d.ambient !== undefined) L.ambient = typeof d.ambient === 'number' ? [d.ambient, d.ambient, d.ambient] : inkOf(d.ambient).slice(0, 3); if (L.ambient.some(v => !(v >= 0))) throw unsure('ambient is a colour, or a number from 0.'); if (d.scene !== undefined) L.scene = !!d.scene; this.touch(); return this; },
  setLight(id, d) {
    if (d == null) return this.removeLight(id); const was = this.lights.get(id), L = { position: [0, 0], on: null, radius: 6, height: 1, colour: [1, 1, 1], strength: 1, falloff: 1.5, cone: null, direction: 0, blend: .2, soft: .15, shadows: true, visible: true, ...was }, given = k => d[k] !== undefined; if (given('position')) L.position = [...numbers(d.position, 'position', 2, 1)]; if (given('on')) L.on = d.on; if (given('colour')) L.colour = inkOf(d.colour).slice(0, 3);
    for (const [k, least] of [['radius', 1e-6], ['height', 0], ['strength', 0], ['falloff', 1e-6], ['soft', 0]]) if (given(k)) { if (!(d[k] >= least && d[k] < 1e9)) throw unsure(`${k} must be ${least ? 'above 0' : '0 or more'}.`); L[k] = d[k]; } if (given('blend')) L.blend = share01(d.blend, 'blend'); if (given('cone')) { if (d.cone != null && !(d.cone > 0 && d.cone <= 2 * Math.PI)) throw unsure('cone is an angle in radians.'); L.cone = d.cone; } if (given('direction')) { if (!Number.isFinite(d.direction)) throw unsure('direction is an angle in radians: 0 is to the right.'); L.direction = d.direction; } for (const k of ['shadows', 'visible']) if (given(k)) L[k] = !!d[k]; this.lights.set(id, L); this.touch(); return this;
  },
  moveLight(id, x, y, direction) { const L = this.lights.get(id); if (!L) return false; L.position = [x, y]; if (direction !== undefined) L.direction = direction; this.touch(); return true; },
  removeLight(id) { if (!this.lights.delete(id)) return false; this.touch(); return true; },
  // an edge that stops light from both sides, [[x, y], ...]. closed: join the last to the first. null takes it away
  setWall(id, points, { closed = false } = {}) { if (points == null) this.walls.delete(id); else { numbers(points.flat(), 'points', 2); if (points.length < 2) throw unsure('A wall needs two points or more.'); const P = closed ? [...points, points[0]] : points; this.walls.set(id, P.slice(1).flatMap((b, i) => [...P[i], ...b])); } this.wallsAt++; this.touch(); return this; }
});
// The outline of all that is solid in a map: [x0, y0, x1, y1, ...] in its own space, with the solid side on the left. Kept until the map changes. A tile with shadow: false lets light by
Tilemap.prototype.outline = function () {
  if (this.outlined && this.outlined.at === this.version) return this.outlined.list; const { width: W, height: H } = this, [tw, th] = this.tile, S = new Uint8Array(W * H), out = [], solid = (x, y) => x >= 0 && y >= 0 && x < W && y < H && S[y * W + x];
  for (const l of this.layers) if (l.collide) l.data.forEach((v, i) => { const t = v && this.tiles[v & TILE_ID]; if (t && t.solid && !t.shape && !t.oneWay && t.shadow !== false && !(t.trigger != null && t.trigger !== false)) S[i] = 1; });
  for (let y = 0; y < H; y++) for (const [s, up] of [[-1, true], [1, false]]) for (let x = 0; x < W; x++) if (solid(x, y) && !solid(x, y + s)) { const a = x; while (solid(x + 1, y) && !solid(x + 1, y + s)) x++; const Y = (H - y - (up ? 0 : 1)) * th; if (up) out.push((x + 1) * tw, Y, a * tw, Y); else out.push(a * tw, Y, (x + 1) * tw, Y); }
  for (let x = 0; x < W; x++) for (const [s, right] of [[1, true], [-1, false]]) for (let y = 0; y < H; y++) if (solid(x, y) && !solid(x + s, y)) { const a = y; while (solid(x, y + 1) && !solid(x + s, y + 1)) y++; const X = (x + (right ? 1 : 0)) * tw, hi = (H - a) * th, lo = (H - y - 1) * th; if (right) out.push(X, lo, X, hi); else out.push(X, hi, X, lo); }
  if (Object.values(this.tiles).some(t => t.shape)) for (const b of this.solids()) if (b.walls && !b.trigger && (this.tiles[b.tile] || {}).shadow !== false) for (const [p, q] of b.walls) out.push(...p, ...q); this.outlined = { at: this.version, list: Float32Array.from(out) }; return this.outlined.list;
};
// How far light gets from [x, y] each way round, up to a reach. E: edges as above, and both: whether they stop it from either side
function shadeRow(out, x, y, reach, all) {
  out.fill(1e30); const N = out.length, step = 2 * Math.PI / N; for (const { E, both } of all) for (let i = 0; i < E.length; i += 4) {
    let ax = E[i] - x, ay = E[i + 1] - y, bx = E[i + 2] - x, by = E[i + 3] - y; if (ax > reach && bx > reach || ax < -reach && bx < -reach || ay > reach && by > reach || ay < -reach && by < -reach) continue; let c = ax * by - ay * bx; if (c < 0) { if (!both) continue; [ax, ay, bx, by] = [bx, by, ax, ay]; c = -c; } if (c < 1e-9) continue;
    const ex = bx - ax, ey = by - ay, a = Math.atan2(ay, ax); let b = Math.atan2(by, bx); if (b < a) b += 2 * Math.PI; for (let k = Math.ceil((a + Math.PI) / step - .5), last = (b + Math.PI) / step - .5; k <= last; k++) { const w = (k + .5) * step - Math.PI, d = c / (Math.cos(w) * ey - Math.sin(w) * ex), j = k % N; if (d > 0 && d < out[j]) out[j] = d; }
  } return out;
}
const EYE4 = M.id();
Object.assign(Engine.prototype, {
  // the edges that throw shadows, in the world: from maps that say shade: true, and from walls
  edges2d(cam) {
    const S = this.scene2d, all = []; if (S.walls.size) { if (!S.wallList || S.wallList.at !== S.wallsAt) S.wallList = { at: S.wallsAt, E: Float32Array.from([...S.walls.values()].flat()), both: true, key: 'w' + S.wallsAt }; all.push(S.wallList); }
    for (const it of S.items.values()) if (it.map && it.shade && it.visible) { const L = S.layerOf(it.layer), m = L.visible && this.stand2dMap(cam, it, L); if (!m) continue; const key = [it.id, it.map.version, m[0], m[1], m[4], m[5], m[12], m[13]].join(); if (!it.edges || it.edges.key !== key) { const O = it.map.outline(), E = new Float32Array(O.length), turn = m[0] * m[5] - m[1] * m[4] < 0; for (let i = 0; i < O.length; i += 4) for (const k of [0, 2]) { const x = O[i + k], y = O[i + k + 1], j = i + (turn ? 2 - k : k); E[j] = m[0] * x + m[4] * y + m[12]; E[j + 1] = m[1] * x + m[5] * y + m[13]; } it.edges = { key, E, both: false }; } all.push(it.edges); }
    return all;
  },
  // What the lit shader needs, for one eye: the lamps that can be seen, up to sixteen, and their shadows
  lamps2d({ cam, VP }, from = this) {
    const S = this.scene2d, { g, gl } = this, lit = S.lighting, T = new Float32Array(LAMPS2 * 16), dark = [...lit.ambient], own = []; let n = 0;
    if (lit.scene && this.lamps && this.sky) { const k = 2 ** (from.options || this.options).exposure, r = (from.world || this.world).rotation || 0, N = [-Math.sin(r), 0, Math.cos(r)], H = this.sky.SH, soft = this.soft; for (let i = 0; i < 3; i++) dark[i] = lit.ambient[i] * Math.max(0, H[i] + H[6 + i] * N[2] + H[9 + i] * N[0] + H[18 + i] * (3 * N[2] * N[2] - 1) + H[21 + i] * N[0] * N[2] + H[24 + i] * N[0] * N[0]) * soft * this.envK[i] * k; for (const l of this.lamps.slice(0, 8)) { const q = l.type === 3 ? l.a * l.b * (l.disc ? Math.PI : 4) : 1, c = l.rgb.map(v => v * q * k / Math.PI); T.set([...(l.type === 0 ? l.z : l.at), l.type === 0 ? 0 : 1, ...c, l.range, ...l.z, l.type === 2 ? l.outer : -1, l.inner, 0, -1, l.type === 3 ? l.a * l.b : Math.max(1e-4, l.a * l.a)], n++ * 16); } }
    for (const L of S.lights.values()) { if (!L.visible || !L.strength) continue; let [x, y] = L.position; if (L.on != null) { const it = S.items.get(L.on), p = it && it.visible && this.spot2d(cam, it, S.layerOf(it.layer)); if (!p) continue; x += p[0]; y += p[1]; } const X = VP[0] * x + VP[4] * y + VP[12], Y = VP[1] * x + VP[5] * y + VP[13]; if (cam.flat && (Math.abs(X) > 1 + L.radius * Math.hypot(VP[0], VP[4]) || Math.abs(Y) > 1 + L.radius * Math.hypot(VP[1], VP[5]))) continue; own.push({ L, x, y, far: X * X + Y * Y }); }
    if (own.length > LAMPS2 - n) { own.sort((a, b) => a.far - b.far); own.length = LAMPS2 - n; } const edges = own.some(o => o.L.shadows) ? this.edges2d(cam) : []; let D = this.deep2; if (edges.length && (!D || D.g !== g)) D = this.deep2 = { g, t: g.tex2(WAYS2, LAMPS2 / 4, gl.RGBA32F, 0, 0, null), px: new Float32Array(WAYS2 * LAMPS2), keys: [], row: new Float32Array(WAYS2) }; let row = 0, fresh = false; const mark = edges.map(e => e.key).join(' ');
    for (const { L, x, y } of own) { let no = -1; if (L.shadows && edges.length) { no = row++; const key = [x, y, L.radius, mark].join(' '); if (D.keys[no] !== key) { D.keys[no] = key; fresh = true; shadeRow(D.row, x, y, L.radius, edges); const o = (no >> 2) * WAYS2 * 4 + no % 4; for (let i = 0; i < WAYS2; i++) D.px[o + i * 4] = D.row[i]; } } const e = L.cone ? Math.cos(L.cone / 2) : -1, f = L.cone ? Math.cos(L.cone / 2 * (1 - L.blend)) : 0; T.set([x, y, L.height, 2, ...L.colour.map(v => v * L.strength), L.radius, Math.cos(L.direction), Math.sin(L.direction), 0, L.cone ? Math.min(e, .99999) : -1, Math.max(f, e + 1e-5), L.falloff, no, L.soft], n++ * 16); }
    if (fresh) { gl.bindTexture(gl.TEXTURE_2D, D.t); this.plainDots(); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WAYS2, LAMPS2 / 4, gl.RGBA, gl.FLOAT, D.px); } this.lamps2 = { count: n, shadows: row }; return { uLamp: T, uCount: n, uDark: dark, uDeep: D ? D.t : null, uFace: cam.fwd.map(v => -v) };
  },
  // the picture of which way each dot of a sheet faces, beside the sheet itself
  bumpsOnCard(s) { if (!s || !s.normals) return null; const { g, gl } = this; if (s.bumps && s.bumps.g === g) return s.bumps.t; const t = g.tex2(s.w, s.h, gl.RGBA8, 0, 0, null, gl.LINEAR); gl.bindTexture(gl.TEXTURE_2D, t); this.plainDots(); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, s.w, s.h, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(s.normals.data.buffer, s.normals.data.byteOffset, s.normals.data.length)); s.bumps = { g, t, held: [t] }; return t; }
});

// ---- several displays: where each one stands in the room, and one world seen through all of them.
// The room is in metres: x to the right, y up, z towards the person. A display is a flat pane: its middle, yaw (turned to the right), pitch (leant back)
// and roll (clockwise as looked at) in degrees, and the real width and height of what lights up. The eye is a point in the same room.
const DISPLAYS = 'fuse-displays', MOST_DISPLAYS = 16, FAR_OFF = 50, PANE = [.05, 20], TURN = Math.PI / 180;
const plainObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const inTurn = v => { const t = ((v + 180) % 360 + 360) % 360 - 180; return t === -180 && v > 0 ? 180 : t; };
function amount(v, what, lo, hi, or) { if (v == null && or !== undefined) return or; if (typeof v !== 'number' || !(v >= lo && v <= hi)) throw unsure(`${what} must be a number from ${lo} to ${hi}.`); return v; }
const place3 = (v, what, or) => { if (v == null && or) return [...or]; if (!Array.isArray(v) || v.length !== 3) throw unsure(`${what} must be three numbers, in metres.`); return v.map(x => amount(x, what, -FAR_OFF, FAR_OFF)); };
const wordOr = (v, what, or) => { if (v == null) return or; if (typeof v !== 'string' || v.length > 200) throw unsure(`${what} must be a short piece of text.`); return v; };
// One display, checked. Whatever is wrong is said in words, as a layout may come out of a saved file.
function readDisplay(d) {
  if (!plainObject(d) || typeof d.id !== 'string' || !d.id || d.id.length > 200) throw unsure('Every display needs an id.'); const at = `Display ${d.id}: `, px = d.pixels ?? null;
  if (px && !(Array.isArray(px) && px.length === 2 && px.every(n => Number.isInteger(n) && n > 0 && n <= 65536))) throw unsure(at + 'pixels must be two whole numbers, across and down.');
  return { id: d.id, name: wordOr(d.name, at + 'name', d.id), role: wordOr(d.role, at + 'role', ''), centre: place3(d.centre, at + 'centre', [0, 0, 0]), yaw: inTurn(amount(d.yaw, at + 'yaw', -3600, 3600, 0)), pitch: inTurn(amount(d.pitch, at + 'pitch', -3600, 3600, 0)), roll: inTurn(amount(d.roll, at + 'roll', -3600, 3600, 0)), width: amount(d.width, at + 'width', ...PANE), height: amount(d.height, at + 'height', ...PANE), pixels: px && [...px], refresh: d.refresh == null ? null : amount(d.refresh, at + 'refresh', 1, 1000), measured: d.measured === true };
}
// { game: { display: role } }: what the player chose for each game. A display that is gone, or a role the game no longer has, does no harm
function readChoices(g) { if (g == null) return {}; if (!plainObject(g) || Object.keys(g).length > 500) throw unsure('games must be a list of choices by game.'); const out = {}; for (const [k, c] of Object.entries(g)) { if (!plainObject(c) || k.length > 200 || k === '__proto__') throw unsure('games must be a list of choices by game.'); out[k] = {}; for (const [d, r] of Object.entries(c).slice(0, 64)) if (d.length <= 200 && d !== '__proto__' && typeof r === 'string' && r.length <= 60) out[k][d] = r; } return out; }
function readLayout(source) {
  let l = source; if (typeof l === 'string') try { l = JSON.parse(l); } catch { throw unsure('That is not a display layout: it is not JSON.'); }
  if (!plainObject(l) || !Array.isArray(l.displays)) throw unsure('A display layout has a list called displays.'); if (l.format != null && l.format !== DISPLAYS) throw unsure('That is not a display layout.'); if (l.version != null && l.version !== 1) throw unsure('That display layout was saved by a newer version.');
  if (!l.displays.length || l.displays.length > MOST_DISPLAYS) throw unsure(`A layout has from 1 to ${MOST_DISPLAYS} displays.`); const displays = l.displays.map(readDisplay), ids = new Set(displays.map(d => d.id)); if (ids.size !== displays.length) throw unsure('Two displays have the same id.');
  if (l.main != null && !ids.has(l.main)) throw unsure('main must be the id of one of the displays.'); return { format: DISPLAYS, version: 1, eye: place3(l.eye, 'eye', [0, 0, .6]), main: l.main ?? displays[0].id, displays, games: readChoices(l.games) };
}
// Which way a display's picture runs, and which way it faces: rolled first, then leant back, then turned
function paneOf(d) {
  const cy = Math.cos(d.yaw * TURN), sy = Math.sin(d.yaw * TURN), cp = Math.cos(d.pitch * TURN), sp = Math.sin(d.pitch * TURN), cr = Math.cos(d.roll * TURN), sr = Math.sin(d.roll * TURN);
  const turned = (x, y) => { const X = x * cr + y * sr, Y = y * cr - x * sr; return [X * cy - Y * sp * sy, Y * cp, -X * sy - Y * sp * cy]; };
  return { centre: [...d.centre], right: turned(1, 0), up: turned(0, 1), normal: [cp * sy, sp, cp * cy], width: d.width, height: d.height };
}
const onPane = (p, u, v) => V.add(p.centre, V.add(V.mul(p.right, (u - .5) * p.width), V.mul(p.up, (.5 - v) * p.height)));
// The camera that sees the world through one display (R. Kooima, Generalized Perspective Projection, 2009): it looks square on to the pane, and the pane's edges are the edges of the view.
// null when the eye is not in front of the pane, as nothing can be seen through it then.
//   eye: where the eye is now. seat: the point in the room that `camera` stands for. camera: the pose of that point in the world. scale: world units to a metre.
function throughPane(d, { eye = [0, 0, .6], seat = eye, camera = null, scale = 1, part = null, near = null, far = null } = {}) {
  const p = paneOf(d), k = part || [0, 0, 1, 1], C = onPane(p, k[0] + k[2] / 2, k[1] + k[3] / 2), to = V.sub(C, eye), away = -V.dot(to, p.normal); if (!(away > 1e-3)) return null;
  const hw = p.width * k[2] / 2 / away, hh = p.height * k[3] / 2 / away, ox = V.dot(to, p.right) / away, oy = V.dot(to, p.up) / away, at = V.mul(V.sub(eye, seat), scale); let m = [...p.right, 0, ...p.up, 0, ...p.normal, 0, ...at, 1];
  if (camera) { const c = camera.matrix ? [...camera.matrix] : M.look(camera.position || [0, 0, 5], camera.target || [0, 0, 0], camera.up); for (let i = 0; i < 3; i++) { const l = Math.hypot(c[i * 4], c[i * 4 + 1], c[i * 4 + 2]) || 1; for (let j = 0; j < 3; j++) c[i * 4 + j] /= l; } m = M.mul(c, m); }
  const n = near || .01 * scale, f = Math.max(far || 1000 * scale, n * 1.001); return { matrix: m, projectionMatrix: M.proj(hw, hh, ox, oy, n, f), near: near ?? 0, ...(far ? { far } : {}) }; // near 0: the engine fits near and far to the model by itself
}
// Where a point of the room shows on a display: across and down it, from 0 to 1. null when it is behind the eye.
function onDisplay(d, eye, point) {
  const p = paneOf(d), ray = V.sub(point, eye), go = V.dot(ray, p.normal), reach = V.dot(V.sub(p.centre, eye), p.normal); if (Math.abs(go) < 1e-12 || !(reach / go > 0)) return null;
  const at = V.sub(V.add(eye, V.mul(ray, reach / go)), p.centre); return [V.dot(at, p.right) / p.width + .5, .5 - V.dot(at, p.up) / p.height];
}
// All the displays laid side by side in one canvas at one scale, about where they stand as seen from the front. Those that would overlap (a side one that is turned in) are moved apart.
// The answer is [x, y, width, height] for each id, from 0 to 1 of the canvas and from its top left.
function arrangeFlat(layout, { width = 16, height = 9, gap = .012 } = {}) {
  const main = layout.displays.find(d => d.id === layout.main) || layout.displays[0], rest = layout.displays.filter(d => d !== main).sort((a, b) => V.len(V.sub(a.centre, main.centre)) - V.len(V.sub(b.centre, main.centre))), put = [];
  for (const d of [main, ...rest]) {
    const r = { id: d.id, x: d.centre[0], y: -d.centre[1], w: d.width + gap, h: d.height + gap };
    for (let go = 0; go < 64; go++) { const o = put.find(q => Math.abs(q.x - r.x) < (q.w + r.w) / 2 - 1e-9 && Math.abs(q.y - r.y) < (q.h + r.h) / 2 - 1e-9); if (!o) break; const dx = r.x - o.x, dy = r.y - o.y, X = (o.w + r.w) / 2 - Math.abs(dx), Y = (o.h + r.h) / 2 - Math.abs(dy); if (X <= Y) r.x += (dx < 0 ? -X : X) * 1.000001; else r.y += (dy < 0 ? -Y : Y) * 1.000001; } put.push(r);
  }
  const x0 = Math.min(...put.map(r => r.x - r.w / 2)), x1 = Math.max(...put.map(r => r.x + r.w / 2)), y0 = Math.min(...put.map(r => r.y - r.h / 2)), y1 = Math.max(...put.map(r => r.y + r.h / 2)), k = Math.min(width / (x1 - x0), height / (y1 - y0)), left = (width - (x1 - x0) * k) / 2, top = (height - (y1 - y0) * k) / 2, out = {};
  for (const r of put) { const d = layout.displays.find(q => q.id === r.id); out[r.id] = [(left + (r.x - d.width / 2 - x0) * k) / width, (top + (r.y - d.height / 2 - y0) * k) / height, d.width * k / width, d.height * k / height]; } return out;
}

// A layout that is in use: it can be changed, displays can go and come back, and whoever listens is told.
// A display that has gone keeps its place for when it comes back, and is still in what is saved.
function layoutInUse(source) {
  let layout = readLayout(source); const gone = new Set, ears = new Set, here = () => layout.displays.filter(d => !gone.has(d.id)), known = id => { const d = layout.displays.find(q => q.id === id); if (!d) throw unsure(`There is no display called ${id}.`); return d; };
  let was = null; const tell = (why, ids) => { const list = here(), e = { why, ids, here: list.map(d => d.id), main: L.main, mainGone: why === 'away' && ids.includes(was) }; was = L.main; for (const f of [...ears]) try { f(e); } catch (x) { console.error(x); } };
  const L = {
    get all() { return layout.displays.map(d => ({ ...d, centre: [...d.centre], here: !gone.has(d.id) })); }, get here() { return here().map(d => ({ ...d, centre: [...d.centre] })); }, get eye() { return [...layout.eye]; },
    get main() { const list = here(); return list.some(d => d.id === layout.main) ? layout.main : list.length ? list[0].id : null; }, // the one that takes over when the main display has gone
    get: id => { const d = layout.displays.find(q => q.id === id); return d ? { ...d, centre: [...d.centre], here: !gone.has(id) } : null; },
    set(id, change) { known(id); const next = readLayout({ ...layout, displays: layout.displays.map(d => d.id === id ? { ...d, ...change, id } : d) }); layout = next; tell('moved', [id]); },
    setEye(eye) { layout = { ...layout, eye: place3(eye, 'eye') }; tell('eye', []); }, setMain(id) { known(id); layout = { ...layout, main: id }; tell('main', [id]); },
    add(d) { layout = readLayout({ ...layout, displays: [...layout.displays, d] }); tell('added', [d.id]); }, remove(id) { known(id); const displays = layout.displays.filter(d => d.id !== id); layout = readLayout({ ...layout, displays, main: layout.main === id ? null : layout.main }); gone.delete(id); tell('removed', [id]); },
    away(id) { known(id); if (gone.has(id)) return; gone.add(id); tell('away', [id]); }, back(id) { known(id); if (gone.delete(id)) tell('back', [id]); },
    choice: game => ({ ...(Object.hasOwn(layout.games, String(game)) ? layout.games[game] : {}) }), choose(game, id, role) { known(id); const was = L.choice(game); if (role == null) delete was[id]; else was[id] = String(role); layout = readLayout({ ...layout, games: { ...layout.games, [String(game)]: was } }); tell('role', [id]); }, // role: '' for nothing, null to leave it to the game
    replace(next) { layout = readLayout(next); for (const id of [...gone]) if (!layout.displays.some(d => d.id === id)) gone.delete(id); tell('moved', layout.displays.map(d => d.id)); },
    // the ids that are plugged in now; ids that the layout does not know are given back, for the page to ask about
    present(ids) { const have = new Set(ids), out = [], back = []; for (const d of layout.displays) if (have.has(d.id)) { if (gone.delete(d.id)) back.push(d.id); have.delete(d.id); } else if (!gone.has(d.id)) { gone.add(d.id); out.push(d.id); } if (out.length) tell('away', out); if (back.length) tell('back', back); return [...have]; },
    on(f) { ears.add(f); return () => ears.delete(f); }, toJSON: () => readLayout(layout)
  }; was = L.main; return L;
}

// ---- the live view through several displays
const PANEL_KEEPS = ['canvas', 'camera', 'live', 'layer', 'small', 'big', 'shown', 'overDirty', 'traced'], LESS = [1, .75, .5, .5];
Object.assign(Engine.prototype, {
  // { layout, views, show, scale, steady }, or null for the ordinary single view
  setDisplays(set) {
    const old = this.panels; let P = null; if (set) {
      if (!plainObject(set) || !set.layout) throw unsure('setDisplays() takes a layout.'); const layout = typeof set.layout.toJSON === 'function' && set.layout.on ? set.layout : layoutInUse(set.layout), views = {}, scale = amount(set.scale, 'scale', 1e-6, 1e6, 1); if (set.views && set.show) throw unsure('Give views or show, not both.');
      for (const [id, v0] of Object.entries(set.show ? { [set.show]: {} } : set.views || {})) {
        if (!layout.get(id)) throw unsure(`There is no display called ${id}.`); const v = Array.isArray(v0) ? { box: v0 } : v0 || {}, four = (b, what) => { if (!Array.isArray(b) || b.length !== 4 || !b.every(Number.isFinite) || !(b[2] > 0 && b[3] > 0)) throw unsure(`${what} must be [x, y, width, height].`); return [...b]; };
        if (v.to && !v.to.getContext) throw unsure('to must be a canvas.'); views[id] = { box: four(v.box || [0, 0, 1, 1], 'box'), part: v.part ? four(v.part, 'part') : null, to: v.to || null, scale: amount(v.scale, 'scale', .1, 2, 1), rate: v.rate == null ? null : amount(v.rate, 'rate', 1, 1000) };
      }
      P = { layout, views: set.views || set.show ? views : null, scale, eye: null, list: new Map, frames: 0, steady: set.steady !== false, pace: ladder(), blind: [], roles: set.roles ? readRoles(set.roles) : null, game: set.game ?? '', cameras: plainObject(set.cameras) ? set.cameras : {}, always: set.always === true, single: false, cast: null }; P.off = layout.on(e => { P.cast = null; this.touch(); this.emit('displays', e); });
    }
    if (old) { old.off(); for (const p of old.list.values()) this.dropPanel(p); } this.panels = P; this.shown = null; this.key = null; this.touch(); return P && P.layout;
  },
  // Where the eye is now, for head tracking: the displays stay where they are in the world and the view through them shifts. null puts it back to the layout's own.
  setEye(eye) { if (!this.panels) throw unsure('Call setDisplays() first.'); this.panels.eye = eye ? place3(eye, 'eye') : null; this.moved = performance.now(); this.touch(); },
  // the camera that sees through one display now, ready for render()
  displayCamera(id) { const P = this.panels; if (P && P.roles) { const v = this.panelViews().find(q => q.id === id); if (v && v.eyes) return v.eyes(this.camera); if (v && P.single) return { ...this.camera }; } const d = P && P.layout.get(id); if (!d) throw unsure(`There is no display called ${id}.`); const v = P.views && P.views[id], seat = P.layout.eye; return throughPane(d, { eye: P.eye || seat, seat, camera: this.camera, scale: P.scale, part: v && v.part, near: this.camera.near, far: this.camera.far }); },
  // which display is under a point of the canvas (CSS pixels from its top left), and where on that display, from 0 to 1
  displayAt(x, y) { const P = this.panels, c = this.canvas; if (!P) return null; const X = x / (c.clientWidth || c.width || 1), Y = y / (c.clientHeight || c.height || 1); for (const { id, view, flip } of this.panelViews().reverse()) { const b = view.box; if (view.to || flip || X < b[0] || Y < b[1] || X > b[0] + b[2] || Y > b[1] + b[3]) continue; const k = view.part || [0, 0, 1, 1]; return { id, x: k[0] + (X - b[0]) / b[2] * k[2], y: k[1] + (Y - b[1]) / b[3] * k[3] }; } return null; },
  panelViews(all) { const P = this.panels, here = P.layout.here; const boxes = P.views ? null : arrangeFlat({ displays: P.layout.all, main: P.layout.toJSON().main }, { width: this.canvas.width || 1, height: this.canvas.height || 1 }); const list = here.filter(d => !P.views || P.views[d.id]).map(d => ({ id: d.id, d, view: P.views ? P.views[d.id] : { box: boxes[d.id], scale: 1 } })); return P.roles ? this.castViews(list, all) : list; },
  dropPanel(p) { if (p.g !== this.g) return; const o = p.own, L = o.live || {}; this.dropFrame(L.F); this.dropFrame(L.spare); this.dropLayer(o.layer); this.dropLayer(o.small); if (o.big && o.big.g === this.g) this.g.free(o.big.t, o.big.f); },
  // Do something as though this display were the whole canvas. Nothing in it may wait, as the page must never find the engine like this.
  asPanel(p, fn) { const keep = {}, { g } = this; for (const k of PANEL_KEEPS) { keep[k] = this[k]; this[k] = p.own[k]; } g.at = p.at; g.flip = p.flip; try { return fn(); } finally { g.at = null; g.flip = false; for (const k of PANEL_KEEPS) { p.own[k] = this[k]; this[k] = keep[k]; } } },
  // The panels as they stand this frame: made, resized and given their cameras
  readyPanels() {
    const P = this.panels, { g, canvas: c } = this, W = c.width, H = c.height, dot = c.clientWidth ? W / c.clientWidth : 1, now = new Set, list = []; P.blind = [];
    for (const { id, d, view, eyes, flip } of this.panelViews()) {
      now.add(id); const cam = eyes ? eyes(this.camera) : this.panels.single ? { ...this.camera } : this.displayCamera(id); let p = P.list.get(id); if (!p || p.g !== g) P.list.set(id, p = { id, g, n: 0, last: -1e9, drawn: false, own: {} }); p.d = d; p.view = view; p.flip = !!flip; p.main = id === P.layout.main; p.see = !!cam; if (!cam) { P.blind.push(id); p.n = 0; p.drawn = false; }
      const b = view.box, to = view.to, x = to ? 0 : Math.round(b[0] * W), y = to ? 0 : Math.round(b[1] * H), w = Math.max(1, to ? Math.min(W, to.width) : Math.round((b[0] + b[2]) * W) - x), h = Math.max(1, to ? Math.min(H, to.height) : Math.round((b[1] + b[3]) * H) - y); p.at = [x, H - y - h, w, h]; const k = to && to.clientWidth ? w / to.clientWidth : dot;
      p.own.canvas = { width: w, height: h, clientWidth: w / k, clientHeight: h / k }; if (cam) p.own.camera = cam; list.push(p);
    }
    for (const [id, p] of P.list) if (!now.has(id)) { this.dropPanel(p); P.list.delete(id); } return list;
  },
  // One frame: every display that is due is drawn, and then all of them are put up together, so no display shows a newer world than another without being asked to
  async stepPanels(s, now) {
    const P = this.panels, { g } = this, a = this.anim, o = this.options; if (s.mode === 'rendered') s.mode = 'preview'; if (!g.all(this.drawsWith(s.mode, s)) || !g.mayDraw()) return true;
    const list = this.readyPanels(); this.farPanels(list); const styl = ![null, 'cel'].includes(styleFor(s.mode, o)), most = styl ? 1 : 24, share = this.scaleNow(now, a.playing, false) * o.resolution, step = P.steady ? P.pace.step : 0, main = list.find(p => p.main), t0 = performance.now(), look = s.mode + JSON.stringify([styleFor(s.mode, o)]); if (P.look !== look) { P.look = look; this.n = 0; }
    if (this.n === 0) for (const p of list) p.n = 0; let drew = 0, waits = false, sum = null; P.frames++; const fresh = this.n === 0;
    list.forEach((p, i) => {
      if (!p.see || p.n >= most) return; const slow = p.view.rate || (!p.main && p.d.refresh && main && main.d.refresh > p.d.refresh ? p.d.refresh : 0), rest = p.drawn && p.n === 0 && (slow && now - p.last < 1000 / slow - 2 || !p.main && step === 3 && (P.frames + i) % 2 === 1); if (rest) { waits = true; return; }
      this.asPanel(p, () => {
        const c = this.canvas, cell = this.cellNow(s.mode), big = styl || cell > 1, k = share * p.view.scale * (p.main ? 1 : LESS[step]), w = big ? Math.ceil(c.width / cell) : Math.max(8, Math.round(c.width * k)), h = big ? Math.ceil(c.height / cell) : Math.max(8, Math.round(c.height * k)); this.live = this.live || {}; if (p.size !== w + 'x' + h) { p.size = w + 'x' + h; p.n = 0; }
        const F = this.live.F = this.liveSet(w, h, styl ? 0 : g.ms); this.traced = false; this.drawTriangles(F, { ...s, camera: this.camera }, p.n); this.shown = [F.accT, big ? [c.width / cell / w, c.height / cell / h] : [1, 1], big, [w, h]]; const t = this.drawn; sum = sum ? { ...sum, triangles: sum.triangles + t.triangles, of: sum.of + t.of } : { ...t };
      }); p.n++; p.drawn = true; if (p.n === 1) p.last = now; drew++;
    });
    if (sum) this.drawn = sum; if (drew || fresh) { await g.calm(); if (this.panels !== P) return true; this.layPanels(list); }
    if (drew) { this.n++; await g.done(); this.frameMs = performance.now() - t0; if (P.steady && fresh) P.pace.frame(this.frameMs); } const least = Math.min(most, ...list.filter(p => p.see).map(p => p.n)); if (drew) this.emit('progress', { state: least >= most ? 'done' : 'drawing', samples: least, of: most, ms: this.frameMs, displays: list.map(p => ({ id: p.id, samples: p.n, size: p.size, seen: p.see })) });
    return waits || least < most || a.playing || share < o.resolution && !!o.sharpStill;
  },
  // Put up what each display last had, with its marks and labels. Those with a canvas of their own go first, as they borrow this one on the way.
  layPanels(list = this.readyPanels()) {
    const { gl, g } = this, ready = list.filter(p => p.drawn && p.own.shown && g.held.has(p.own.shown[0])); let more = false; const lay = p => this.asPanel(p, () => { this.present(...this.shown); more = more || !!this.overDirty; });
    for (const p of list) if (p.view.to) { const t = p.view.to, x = t.getContext('2d'); if (!ready.includes(p)) { x.clearRect(0, 0, t.width, t.height); continue; } lay(p); const [, , w, h] = p.at; x.globalCompositeOperation = 'copy'; x.drawImage(this.canvas, 0, 0, w, h, 0, 0, t.width, t.height); }
    g.flat(null, this.canvas.width, this.canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); for (const p of ready) if (!p.view.to) lay(p); this.overDirty = more; return more;
  },
  // the panel under a point, and that point in its own pixels
  panelUnder(x, y) { const at = this.displayAt(x, y); if (!at) return null; const p = this.readyPanels().find(q => q.id === at.id), b = p.view.box, c = this.canvas; return p.see ? { p, x: x - b[0] * (c.clientWidth || c.width), y: y - b[1] * (c.clientHeight || c.height), left: b[0] * (c.clientWidth || c.width), top: b[1] * (c.clientHeight || c.height) } : null; }
});

// ---- the same moment in several windows. One window leads: it runs the world and sends its state. Each window, the leader too, draws the state for one moment a little in the past,
// so a state that is on its way is not missed, and works out what lies between two states. The windows' clocks are compared by asking the leader the time and halving the round trip.
const between = (a, b, f) => { if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * f; if (Array.isArray(a) && Array.isArray(b) && a.length === b.length || ArrayBuffer.isView(a) && ArrayBuffer.isView(b) && a.length === b.length) return Array.from(a, (v, i) => between(v, b[i], f)); if (plainObject(a) && plainObject(b)) { const o = {}; for (const k in b) o[k] = k in a ? between(a[k], b[k], f) : b[k]; return o; } return f < 1 ? a : b; };
function linkWindows({ channel = 'fuse-displays', lead = false, delay = 40, lostAfter = 1000, mix = between, now = () => performance.now(), every = 1000 } = {}) {
  const own = typeof channel === 'string', ch = own ? new BroadcastChannel(channel) : channel, id = Math.random().toString(36).slice(2), kept = [], trips = [], ears = {}; let offset = lead ? 0 : null, trip = 0, heard = null, lost = false, n = 0, dead = false, timer = 0, from = null;
  const say = m => { if (!dead) ch.postMessage({ fuse: 1, ...m }); }, fire = (e, d) => { for (const f of ears[e] || []) try { f(d); } catch (x) { console.error(x); } }, ask = () => say({ t: 'time', id, a: now() }), keep = e => { let i = kept.length; while (i && kept[i - 1].n > e.n) i--; kept.splice(i, 0, e); while (kept.length > 60) kept.shift(); };
  const hear = e => {
    const m = e.data; if (dead || !m || m.fuse !== 1) return; if (lead) { if (m.t === 'time') say({ t: 'is', id: m.id, a: m.a, b: now(), by: id }); else if (m.t === 'say') fire('message', m.d); return; }
    if (m.t === 'is' && m.id === id) { const c = now(); trips.push([c - m.a, m.b - (m.a + c) / 2]); if (trips.length > 8) trips.shift(); [trip, offset] = trips.reduce((p, q) => q[0] < p[0] ? q : p); }
    else if (m.t === 'state') { if (from !== m.by) { from = m.by; kept.length = trips.length = 0; offset = null; ask(); } heard = now(); if (lost) { lost = false; fire('found'); } keep({ n: m.n, at: m.at, s: m.s }); }
    else if (m.t === 'say') fire('message', m.d); else if (m.t === 'bye' && m.by === from && !lost) { lost = true; fire('lost'); }
  };
  ch.addEventListener('message', hear); if (!lead) { ask(); let quick = 5; const again = () => { ask(); timer = setTimeout(again, quick-- > 0 ? 60 : every); if (timer.unref) timer.unref(); }; timer = setTimeout(again, 60); if (timer.unref) timer.unref(); }
  return {
    id, lead, on(e, f) { (ears[e] ||= new Set).add(f); return () => ears[e].delete(f); },
    time() { return offset == null ? null : now() + offset; }, // the leader's clock, in milliseconds; null until it has answered
    send(state) { if (!lead) throw unsure('Only the window that leads sends the state.'); const e = { n: ++n, at: now(), s: state }; say({ t: 'state', by: id, ...e }); keep({ ...e, s: typeof structuredClone === 'function' ? structuredClone(state) : state }); },
    say(d) { say({ t: 'say', d }); }, // a word to the leader from another window, or from the leader to all of them
    // the state for now: { state, at, behind }. behind: how many milliseconds the newest state is too old by, 0 when all is well. The last one is held rather than guessed at.
    read() {
      if (!lead && !lost && heard != null && now() - heard > lostAfter) { lost = true; fire('lost'); } if (!kept.length || offset == null) return null; const T = now() + offset - delay, last = kept[kept.length - 1]; if (T >= last.at) return { state: last.s, at: last.at, behind: T - last.at }; if (T <= kept[0].at) return { state: kept[0].s, at: kept[0].at, behind: 0 };
      let i = kept.length - 1; while (kept[i - 1].at > T) i--; const a = kept[i - 1], b = kept[i]; return { state: mix(a.s, b.s, b.at > a.at ? (T - a.at) / (b.at - a.at) : 1), at: T, behind: 0 };
    },
    get clockError() { return lead ? 0 : offset == null ? null : trip / 2; }, get lost() { return lost; }, // milliseconds the clock may be out by, at most
    close() { if (dead) return; if (lead) say({ t: 'bye', by: id }); dead = true; clearTimeout(timer); ch.removeEventListener('message', hear); if (own) ch.close(); }
  };
}

FuseEngine.displays = {
  read: readLayout, use: layoutInUse, pane: d => { const p = paneOf(readDisplay({ id: 'pane', ...d })); return { ...p, corners: [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => onPane(p, u, v)) }; },
  camera: (d, o) => throughPane(readDisplay({ id: 'pane', ...d }), o), where: (d, eye, point) => onDisplay(readDisplay({ id: 'pane', ...d }), eye, point), arrange: (layout, o) => arrangeFlat(readLayout(layout), o), link: linkWindows,
  // [width, height] in metres of a display that is so many inches from corner to corner; across and down are its pixels, or any two numbers in the same proportion
  size(inches, across = 16, down = 9) { const k = amount(inches, 'The diagonal', 2, 900) * .0254 / Math.hypot(amount(across, 'across', 1e-6, 1e6), amount(down, 'down', 1e-6, 1e6)); return [across * k, down * k]; }
};

// ---- what each display is for. A game lists its roles; the player says which display plays which; what has no display of its own is shown some other way.
// kind window: the world in true perspective from the eye. kind surface: something of its own, seen by a camera of its own (look) or drawn by the page (no look).
// side: where such a display would stand. without: what to do when no display plays it: hide it, put it in a corner of the main picture, lay it over the main picture, or leave it to the world, as with a dashboard that is in the car.
const SIDES = ['left', 'right', 'above', 'below'], SURFACES = ['dashboard', 'map', 'hud', 'mirror', 'screen'], WITHOUT = ['hide', 'inset', 'over', 'world'], MOST_ROLES = 24;
const wordFrom = (v, list, what, or) => { if (v == null) return or; if (!list.includes(v)) throw unsure(`${what} must be one of ${list.join(', ')}.`); return v; };
function readLook(l, at) { if (l == null) return null; if (!plainObject(l)) throw unsure(at + 'look must say which way it looks.'); return { yaw: inTurn(amount(l.yaw, at + 'look.yaw', -3600, 3600, 0)), pitch: amount(l.pitch, at + 'look.pitch', -89, 89, 0), fov: amount(l.fov, at + 'look.fov', 5, 150, 50), offset: (l.offset == null ? [0, 0, 0] : numbers(l.offset, at + 'look.offset', 3, 1).map(Number)) }; }
function readRoles(list) {
  if (!Array.isArray(list) || !list.length || list.length > MOST_ROLES) throw unsure(`A game has from 1 to ${MOST_ROLES} roles.`); const ids = new Set, out = list.map(r => {
    if (!plainObject(r) || typeof r.id !== 'string' || !r.id || r.id.length > 60) throw unsure('Every role needs an id.'); if (ids.has(r.id)) throw unsure(`Two roles are called ${r.id}.`); ids.add(r.id); const at = `Role ${r.id}: `, kind = wordFrom(r.kind, ['window', 'surface'], at + 'kind', 'window'), box = r.box == null ? null : numbers(r.box, at + 'box', 4, 1).map(Number); if (box && !(box[2] > 0 && box[3] > 0)) throw unsure(at + 'box must be [x, y, width, height].');
    const look = readLook(r.look, at), surface = kind === 'surface' ? wordFrom(r.surface, SURFACES, at + 'surface', 'screen') : null, without = wordFrom(r.without, WITHOUT, at + 'without', 'hide'); if (kind === 'window' && without === 'inset' && !look) throw unsure(at + 'to be an inset it needs look, to say which way it sees.');
    return { id: r.id, name: wordOr(r.name, at + 'name', r.id), kind, surface, required: r.required === true, side: wordFrom(r.side, SIDES, at + 'side', null), look, without, box };
  }); if (!out.some(r => r.kind === 'window')) throw unsure('One role at least must be a window into the world.'); return out;
}
// where a display stands, as seen from the main one
function sideOf(d, main) { const v = V.sub(d.centre, main.centre), x = Math.abs(v[0]) / (d.width + main.width), y = Math.abs(v[1]) / (d.height + main.height); return x >= y ? v[0] < 0 ? 'left' : 'right' : v[1] < 0 ? 'below' : 'above'; }
// Who plays what. choice: { display id: role id, or '' for nothing }, as the player left it; displays it does not name are given what suits where they stand.
// What a game cannot do without always gets the main display if nothing else has it.
function castRoles(roles, displays, mainId, choice = {}) {
  const by = new Map(roles.map(r => [r.id, r])), on = {}, main = displays.find(d => d.id === mainId) || displays[0], used = new Set, give = (d, r) => { on[d.id] = r.id; used.add(r.id); }; for (const d of displays) if (Object.hasOwn(choice, d.id)) { const r = by.get(choice[d.id]); if (r) give(d, r); else if (choice[d.id] === '') on[d.id] = ''; }
  const first = roles.find(r => r.required && r.kind === 'window') || roles.find(r => r.kind === 'window'); if (main && on[main.id] === undefined) give(main, used.has(first.id) ? roles.find(r => r.required && !used.has(r.id)) || first : first);
  for (const d of displays) if (on[d.id] === undefined) { const side = sideOf(d, main), r = roles.find(q => !used.has(q.id) && q.side === side) || roles.find(q => !used.has(q.id) && !q.side); if (r) give(d, r); else on[d.id] = ''; }
  const need = roles.filter(r => r.required && !Object.values(on).includes(r.id)); for (const r of need) { const spare = displays.find(d => on[d.id] === '' && !Object.hasOwn(choice, d.id)), d = spare || (r === need[0] ? main : null); if (d) on[d.id] = r.id; }
  const out = {}; for (const r of roles) { const ids = displays.filter(d => on[d.id] === r.id).map(d => d.id); out[r.id] = { on: ids, how: ids.length ? 'display' : r.without }; } return { main: main ? main.id : null, displays: on, roles: out };
}
// the camera of a surface: turned and set off from the game's own
function lookFrom(c, look) { let m = c.matrix ? [...c.matrix] : M.look(c.position || [0, 0, 5], c.target || [0, 0, 0], c.up); const o = M.point(m, look.offset), a = -look.yaw * TURN / 2, b = look.pitch * TURN / 2, turn = M.mul(M.trs([0, 0, 0], [0, Math.sin(a), 0, Math.cos(a)], [1, 1, 1]), M.trs([0, 0, 0], [Math.sin(b), 0, 0, Math.cos(b)], [1, 1, 1])); m = M.mul(m, turn); m[12] = o[0]; m[13] = o[1]; m[14] = o[2]; return { matrix: m, fovY: look.fov * TURN, ...(c.near != null ? { near: c.near } : {}), ...(c.far ? { far: c.far } : {}) }; }
const CORNERS = [[.02, .03], [.7, .03], [.02, .69], [.7, .69]]; // where insets go when nobody says: the top left first

Object.assign(Engine.prototype, {
  // Who plays what now, or null when setDisplays() was given no roles: { main, displays: { id: role }, roles: { id: { on, how } } }
  displayCast() { const P = this.panels; if (!P || !P.roles) return null; return P.cast ||= castRoles(P.roles, P.layout.here, P.layout.main, P.layout.choice(P.game)); },
  // Where a display, or a role's inset, is on the canvas: [x, y, width, height] in CSS pixels, or null. For what the page draws by itself.
  displayBox(id) { const P = this.panels; if (!P) return null; const c = this.canvas, v = this.panelViews(true).find(q => q.id === id || q.role === id && !q.view.to); return v && !v.view.to ? v.view.box.map((b, i) => b * (i % 2 ? c.clientHeight || c.height : c.clientWidth || c.width)) : null; },
  // What is drawn where, once the roles are known: windows, surfaces with a camera, and insets over the main picture. all: with those the page draws by itself
  castViews(views, all) {
    const P = this.panels, cast = this.displayCast(), by = new Map(P.roles.map(r => [r.id, r])), out = [], seen = views.filter(v => { const r = by.get(cast.displays[v.id]); return r && r.kind === 'window'; }).length; P.single = seen < 2 && !P.always; let n = 0; const eyesOf = r => { const own = P.cameras[r.id]; return r.kind !== 'surface' && !own && !r.look ? null : typeof own === 'function' ? own : own ? () => own : r.look ? c => lookFrom(c, r.look) : null; };
    for (const v of views) { const r = by.get(cast.displays[v.id]); const eyes = r && r.kind === 'surface' ? eyesOf(r) : null; if (!r || r.kind === 'surface' && !eyes && !all) continue; out.push({ ...v, role: r.id, eyes, flip: r.surface === 'mirror', own: r.kind === 'surface' && !eyes }); }
    const main = views.find(v => v.id === cast.main); if (main && !main.view.to) for (const r of P.roles) { const eyes = eyesOf(r); if (cast.roles[r.id].how !== 'inset' || !eyes && !all) continue; const [x, y] = CORNERS[n++ % 4], b = main.view.box, k = r.box || [x, y, .28, .28]; out.push({ id: 'inset:' + r.id, d: {}, role: r.id, eyes, flip: r.surface === 'mirror', own: !eyes, view: { box: [b[0] + k[0] * b[2], b[1] + k[1] * b[3], k[2] * b[2], k[3] * b[3]], scale: 1 } }); }
    return out;
  }
});
FuseEngine.displays.roles = readRoles;
FuseEngine.displays.cast = (roles, layout, choice) => { const l = typeof layout.toJSON === 'function' && layout.here ? layout : layoutInUse(layout); return castRoles(readRoles(roles), l.here, l.main, choice || {}); };
FuseEngine.displays.look = (camera, look) => lookFrom(camera, readLook(look, ''));

// ---- turning, sliding and zooming, by mouse, touch or keyboard
FuseEngine.controls = (engine, el = engine.canvas, opt = {}) => {
  const st = { yaw: 0, pitch: 0, dist: 5, target: [0, 0, 0], vy: 0, vp: 0 }, ids = new Map, off = []; let own = false, spinRate = opt.turntable || 0, last = 0, used = 0;
  const read = () => { const c = engine.getCamera(); if (c.matrix) { const m = c.matrix, d = engine.info ? V.len(V.sub([m[12], m[13], m[14]], engine.info.bounds.centre)) : 5; st.target = [m[12] - m[8] * d, m[13] - m[9] * d, m[14] - m[10] * d]; st.dist = d; st.pitch = Math.asin(clamp(m[9], -1, 1)); st.yaw = Math.atan2(m[8], m[10]); return; } const v = V.sub(c.position, c.target || [0, 0, 0]); st.target = [...(c.target || [0, 0, 0])]; st.dist = V.len(v) || 1; st.pitch = Math.asin(clamp(v[1] / st.dist, -1, 1)); st.yaw = Math.atan2(v[0], v[2]); };
  const write = () => { st.pitch = clamp(st.pitch, -1.553, 1.553); const c = engine.getCamera(), was = c.position && c.target ? V.len(V.sub(c.position, c.target)) : 0, cp = Math.cos(st.pitch), R = engine.info ? engine.info.bounds.radius : 1; st.dist = clamp(st.dist, R * .02, R * 60); own = true; engine.setCamera({ position: V.add(st.target, V.mul([Math.sin(st.yaw) * cp, Math.sin(st.pitch), Math.cos(st.yaw) * cp], st.dist)), target: [...st.target], fovY: c.fovY || .69, ...(c.projection ? { projection: c.projection, orthoHeight: 2 * st.dist * Math.tan((c.fovY || .69) / 2) } : {}), ...(c.aperture ? { aperture: c.aperture, focus: (c.focus || st.dist) * (was ? st.dist / was : 1) } : {}) }); own = false; };
  const pan = (dx, dy) => { const k = 2 * st.dist * Math.tan((engine.getCamera().fovY || .69) / 2) / el.clientHeight, y = st.yaw, p = st.pitch, r = [Math.cos(y), 0, -Math.sin(y)], u = [-Math.sin(y) * Math.sin(p), Math.cos(p), -Math.cos(y) * Math.sin(p)]; st.target = V.add(st.target, V.add(V.mul(r, -dx * k), V.mul(u, dy * k))); };
  const add = (t, ev, f, o) => { t.addEventListener(ev, f, o); off.push(() => t.removeEventListener(ev, f, o)); }, busy = () => { used = performance.now(); };
  off.push(engine.on('camera', () => { if (!own) read(); }), engine.on('load', read)); read();
  add(el, 'pointerdown', e => { ids.set(e.pointerId, [e.clientX, e.clientY]); el.setPointerCapture(e.pointerId); if (el.tabIndex >= 0) el.focus({ preventScroll: true }); st.vy = st.vp = 0; busy(); });
  add(el, 'pointermove', e => { const p = ids.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; busy(); if (ids.size === 1) { ids.set(e.pointerId, [e.clientX, e.clientY]); if (e.buttons & 6 || e.shiftKey || e.ctrlKey) pan(dx, dy); else { st.yaw -= dx * .0065; st.pitch += dy * .0065; } } else { const o = [...ids].find(([i]) => i !== e.pointerId)[1], a = Math.hypot(p[0] - o[0], p[1] - o[1]), b = Math.hypot(e.clientX - o[0], e.clientY - o[1]); if (a > 5 && b > 5) st.dist *= a / b; pan(dx / 2, dy / 2); ids.set(e.pointerId, [e.clientX, e.clientY]); } write(); });
  for (const ev of ['pointerup', 'pointercancel']) add(el, ev, e => ids.delete(e.pointerId)); add(el, 'contextmenu', e => e.preventDefault()); add(el, 'dblclick', () => engine.frame());
  add(el, 'wheel', e => { if (opt.wheel === false || opt.wheel === 'ctrl' && !e.ctrlKey) return; e.preventDefault(); busy(); st.dist *= Math.exp(clamp(e.deltaY * (e.deltaMode ? 24 : 1), -240, 240) * (e.ctrlKey ? .006 : .0014)); write(); }, { passive: false });
  add(el, 'keydown', e => { const k = e.key, s = e.shiftKey ? 24 : 0, step = .09; if (e.metaKey || e.altKey || e.ctrlKey) return; if (k === 'ArrowLeft') s ? pan(s, 0) : st.yaw -= step; else if (k === 'ArrowRight') s ? pan(-s, 0) : st.yaw += step; else if (k === 'ArrowUp') s ? pan(0, s) : st.pitch += step; else if (k === 'ArrowDown') s ? pan(0, -s) : st.pitch -= step; else if (k === '+' || k === '=') st.dist *= .9; else if (k === '-' || k === '_') st.dist /= .9; else if (k === 'f' || k === 'F' || k === 'Home') { engine.frame(); e.preventDefault(); return; } else return; e.preventDefault(); busy(); write(); });
  const turn = () => { if (!spinRate || !engine.running) { last = 0; return; } const t = performance.now(); if (last && !ids.size && t - used > 1200) { st.yaw += spinRate * Math.min(.1, (t - last) / 1000); write(); } last = t; };
  const timer = setInterval(() => { if (spinRate && !hidden() && engine.seen !== false) turn(); else last = 0; }, 16); off.push(() => clearInterval(timer));
  return { get turntable() { return spinRate; }, set turntable(v) { spinRate = v; used = 0; engine.redraw(); }, view(name) { const v = { front: [0, 0], back: [Math.PI, 0], left: [-Math.PI / 2, 0], right: [Math.PI / 2, 0], top: [0, 1.553], bottom: [0, -1.553] }[name]; if (v) { [st.yaw, st.pitch] = v; write(); } }, state: st, dispose() { off.forEach(f => f()); } };
};

// Host-side controls for a small game. Each packet replaces the entire previous input.
// The room supplies the peer ID. The host supplies the object, clock and game rules.
FuseEngine.playerInputs = ({ room, seats, now = () => performance.now() }) => {
  const name = s => typeof s === 'string' && s.length > 0 && s.length <= 128;
  if (!name(room) || !Array.isArray(seats) || seats.length < 2 || seats.length > 4) throw Error('Choose two to four players');
  const peers = new Map(), objects = new Map(), buttons = ['jump', 'sprint', 'roll', 'climb'];
  for (const { peer, object } of seats) {
    if (!name(peer) || !name(object) || peers.has(peer) || objects.has(object)) throw Error('Each player needs a different character');
    const state = { n: 0, x: 0, y: 0, bits: 0, until: 0, taps: 0 };
    peers.set(peer, state);
    const bit = id => buttons.includes(id) ? 1 << buttons.indexOf(id) : 0;
    objects.set(object, {
      axis: id => id === 'horizontal' ? state.x : id === 'vertical' ? state.y : 0,
      action: id => ({ down: !!(state.bits & bit(id)) }),
      tapped: id => !!(state.taps & bit(id))
    });
  }
  function neutral(s) { s.x = s.y = s.bits = s.taps = s.until = 0; }
  return {
    take(peer, m) {
      const s = peers.get(peer);
      if (!s || !m || typeof m !== 'object' || Array.isArray(m) || Object.keys(m).length !== 5 ||
          m.room !== room || !Number.isSafeInteger(m.n) || m.n <= s.n ||
          !Number.isFinite(m.x) || Math.abs(m.x) > 1 || !Number.isFinite(m.y) || Math.abs(m.y) > 1 ||
          !Number.isInteger(m.bits) || m.bits < 0 || m.bits > 15) return false;
      const t = now(), scale = Math.max(1, Math.hypot(m.x, m.y));
      if (t >= s.until) neutral(s);
      s.n = m.n; s.x = m.x / scale; s.y = m.y / scale;
      s.taps |= m.bits & ~s.bits; s.bits = m.bits; s.until = t + 350;
      return true;
    },
    leave(peer) {
      const s = peers.get(peer);
      if (s) { neutral(s); peers.delete(peer); }
    },
    forObject(id) { return objects.get(id); },
    beginStep() { const t = now(); for (const s of peers.values()) if (t >= s.until) neutral(s); },
    endStep() { for (const s of peers.values()) s.taps = 0; }
  };
};

// One host runs the rules. The transport supplies the peer identity and a fresh room ID for each game.
// A guest can ask for a named action once per invitation. Never accept a player number from the wire.
FuseEngine.playerTurns = ({ room, players, actions }) => {
  const name = x => typeof x === 'string' && x.length > 0 && x.length <= 128;
  if (!name(room) || !Number.isInteger(players) || players < 2 || players > 4 ||
      !Array.isArray(actions) || !actions.length || actions.length > 40 || !actions.every(name)) throw Error('Invalid game or controls');
  const allowed = new Set(actions), seats = Array(players).fill(null);
  let revision = 0, turn = null, open = false;
  function show() { return { room, revision, turn, open: open && seats[turn] !== null, present: seats.map(peer => peer !== null) }; }
  return {
    show,
    join(peer, seat) {
      if (!name(peer) || seats.includes(peer) || !Number.isInteger(seat) || seats[seat] !== null) return false;
      seats[seat] = peer; revision++; return true;
    },
    leave(peer) {
      const seat = seats.indexOf(peer);
      if (!name(peer) || seat < 0) return false;
      seats[seat] = null; revision++; return true;
    },
    // Only the host may invite the next player, including another go for the same player.
    invite(seat) {
      if (!Number.isInteger(seat) || seat < 0 || seat >= players) throw Error('Unknown player');
      turn = seat; open = true; revision++; return show();
    },
    take(peer, packet) {
      if (!open || !name(peer) || seats[turn] !== peer || !packet || typeof packet !== 'object' ||
          Array.isArray(packet) || Object.keys(packet).length !== 3 || packet.room !== room ||
          packet.revision !== revision || !allowed.has(packet.action)) return null;
      open = false; revision++;
      return { player: turn, action: packet.action };
    }
  };
};

// ---- flying the camera through a scene, by keys, mouse or gamepad
const wrapTurn = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)), easeBy = (rate, dt) => 1 - Math.exp(-rate * dt);
const softStick = v => { const a = Math.min(1, Math.abs(v)); return a < .07 ? 0 : Math.sign(v) * Math.pow((a - .07) / .93, 1.35); }; // gentle near the middle
const noseOf = (yaw, pitch) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
// One step of the flight. It knows nothing of the page. s: at, yaw, pitch, bank, speed, x, y (the eased stick); k: x, y (-1 to 1, right and up), analog, boost, brake, go; o: speed, turn, centre, reach, floor(x, z), gap
function flyStep(s, k, dt, o) {
  dt = clamp(dt, 0, .05); const q = easeBy(k.analog ? 20 : 7, dt); // a key is all or nothing, so I ease it in and out; a stick is already a slope
  s.x += (clamp(k.x, -1, 1) - s.x) * q; s.y += (clamp(k.y, -1, 1) - s.y) * q;
  const out = V.sub(s.at, o.centre), away = V.len(out), pull = clamp((away - o.reach) / (o.reach * .3), 0, 1), home = wrapTurn(Math.atan2(out[0], out[2]) - s.yaw); // the further out I go the harder it turns for home, so there is no wall to hit
  const want = k.go ? o.speed * (k.boost ? 1.8 : k.brake ? .55 : 1) : 0; s.speed += (want - s.speed) * easeBy(k.go ? 2.4 : 5, dt); const move = clamp(s.speed / o.speed, 0, 1);
  s.yaw = wrapTurn(s.yaw + (-s.x * o.turn * (k.brake ? 1.4 : 1) * (1 - pull) + clamp(home, -1, 1) * 1.5 * pull * move) * dt);
  let aim = s.y; if (pull) aim += (clamp(-out[1] / o.reach, -.8, .8) - aim) * pull; const nose = noseOf(s.yaw, s.pitch), ahead = o.floor ? o.floor(s.at[0] + nose[0] * o.gap * 3, s.at[2] + nose[2] * o.gap * 3) : null, under = ahead != null && isFinite(ahead) ? ahead + o.gap : null; if (under != null && s.at[1] < under + o.gap * 2) aim = Math.max(aim, clamp((under + o.gap * 2 - s.at[1]) / (o.gap * 2) * .7 - .15, -.2, .7));
  s.pitch = clamp(s.pitch + (aim - s.pitch) * easeBy(3.6, dt) * (k.go ? 1 : 0), -1.2, 1.2); s.bank += ((s.x * .5 * (1 - pull) - clamp(home, -1, 1) * .3 * pull) * move - s.bank) * easeBy(6, dt);
  s.at = V.add(s.at, V.mul(noseOf(s.yaw, s.pitch), s.speed * dt)); if (o.floor) { const f = o.floor(s.at[0], s.at[2]); if (f != null && isFinite(f) && s.at[1] < f + o.gap) { s.at[1] = f + o.gap; s.pitch = Math.max(s.pitch, .1); } } return s;
}
FuseEngine.flight = (engine, el = engine.canvas, opt = {}) => {
  const s = { at: [0, 0, 0], yaw: 0, pitch: 0, bank: 0, speed: 0, x: 0, y: 0 }, held = new Set, off = [], mouse = { x: 0, y: 0, on: false, l: false, r: false, at: [0, 0] }, STEER = /^(Key[WASD]|Arrow(Up|Down|Left|Right))$/, KEYS = /^(Key[WASDC]|Arrow(Up|Down|Left|Right)|Shift(Left|Right)|Escape)$/;
  const calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion:reduce)').matches; let going = false, raf = 0, last = 0, fov = .69, wide = 1, own = false, dead = false;
  const add = (t, ev, f, o) => { t.addEventListener(ev, f, o); off.push(() => t.removeEventListener(ev, f, o)); }, has = (...k) => k.some(c => held.has(c));
  const read = () => { const c = engine.getCamera(), m = c.matrix, at = m ? [m[12], m[13], m[14]] : [...c.position], d = V.norm(m ? [-m[8], -m[9], -m[10]] : V.sub(c.target || [0, 0, 0], at)); s.at = at; s.pitch = Math.asin(clamp(d[1], -1, 1)); s.yaw = Math.atan2(-d[0], -d[2]); s.bank = s.x = s.y = s.speed = 0; fov = c.fovY || .69; wide = 1; };
  const rules = () => { const b = engine.info ? engine.info.bounds : { centre: [0, 0, 0], radius: 1 }; return { speed: opt.speed > 0 ? opt.speed : b.radius * .45, turn: opt.turn > 0 ? opt.turn : 1.3, centre: b.centre, reach: opt.reach > 0 ? opt.reach : b.radius * 4, gap: opt.gap > 0 ? opt.gap : b.radius * .04, floor: typeof opt.floor === 'function' ? opt.floor : opt.floor === false ? null : () => b.min ? b.min[1] : null }; };
  const input = () => {
    const k = { x: (has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0), y: (has('KeyW', 'ArrowUp') ? 1 : 0) - (has('KeyS', 'ArrowDown') ? 1 : 0), boost: has('ShiftLeft', 'ShiftRight') || mouse.r, brake: has('KeyC'), analog: false, go: going }; if (!going) return { ...k, x: 0, y: 0 };
    if (mouse.on && !k.x && !k.y) { k.x = softStick(mouse.x); k.y = softStick(mouse.y); k.analog = true; } const g = opt.gamepad !== false && typeof navigator !== 'undefined' && navigator.getGamepads ? [...navigator.getGamepads()].find(p => p && p.connected) : null;
    if (g) { const b = i => !!(g.buttons[i] && (g.buttons[i].pressed || g.buttons[i].value > .4)), x = softStick(g.axes[0] || 0), y = softStick(g.axes[1] || 0); if (x || y) { k.x = x; k.y = -y; k.analog = true; } k.boost ||= b(2) || b(6) || b(7); k.brake ||= b(1); } if (opt.invert) k.y = -k.y; return k;
  };
  const write = () => { const f = noseOf(s.yaw, s.pitch), r = [Math.cos(s.yaw), 0, -Math.sin(s.yaw)], u = V.cross(r, f), b = calm || opt.lean === false ? 0 : s.bank, was = engine.getCamera(); own = true; engine.setCamera({ position: [...s.at], target: V.add(s.at, f), up: V.add(V.mul(u, Math.cos(b)), V.mul(r, Math.sin(b))), fovY: Math.min(2.4, fov * wide), ...(was.near != null ? { near: was.near } : {}), ...(was.far != null ? { far: was.far } : {}) }); own = false; };
  const tick = t => { raf = 0; if (dead) return; const dt = last ? Math.min(.05, (t - last) / 1000) : .016; last = t; const k = input(), o = rules(); flyStep(s, k, dt, o); wide += ((k.boost && !calm ? 1.16 : 1) - wide) * easeBy(3, dt); write(); if (going || s.speed > o.speed * .01 || Math.abs(s.bank) > .002 || wide > 1.002) raf = requestAnimationFrame(tick); else { s.speed = s.bank = 0; wide = 1; write(); last = 0; } };
  const start = () => { if (dead || going) return; going = true; mouse.on = false; if (!raf) { read(); last = 0; raf = requestAnimationFrame(tick); } if (opt.onChange) opt.onChange(true); }, stop = () => { held.clear(); mouse.l = mouse.r = mouse.on = false; if (!going) return; going = false; if (opt.onChange) opt.onChange(false); };
  off.push(engine.on('camera', () => { if (!own) read(); }), engine.on('load', read)); if (el.tabIndex < 0) el.tabIndex = 0;
  add(el, 'keydown', e => { if (e.metaKey || e.altKey || e.ctrlKey || !KEYS.test(e.code)) return; if (e.code === 'Escape') { if (going) { e.preventDefault(); stop(); } return; } if (!going && !STEER.test(e.code)) return; e.preventDefault(); start(); held.add(e.code); if (STEER.test(e.code)) { mouse.on = false; mouse.at = [mouse.px || 0, mouse.py || 0]; } });
  add(el, 'keyup', e => held.delete(e.code)); add(el, 'blur', stop); add(window, 'blur', stop); add(document, 'visibilitychange', () => { if (document.hidden) stop(); }); add(el, 'contextmenu', e => { if (going) e.preventDefault(); });
  // The mouse is a stick: how far it is from the middle of the view is how hard I turn. Steering keys take over until it is moved on purpose. Touch is left alone, so the page still scrolls.
  const point = e => { if (e.pointerType === 'touch' || opt.mouse === false) return; const q = el.getBoundingClientRect(), k = Math.min(q.width, q.height) * .42 || 1; if (e.type === 'pointerdown') { el.focus({ preventScroll: true }); start(); } mouse.px = e.clientX; mouse.py = e.clientY; mouse.x = clamp((e.clientX - q.left - q.width / 2) / k, -1, 1); mouse.y = clamp((q.top + q.height / 2 - e.clientY) / k, -1, 1); mouse.r = !!(e.buttons & 2); if (!mouse.on && going && (e.type === 'pointerdown' || Math.hypot(e.clientX - mouse.at[0], e.clientY - mouse.at[1]) > 24)) mouse.on = true; };
  for (const ev of ['pointerdown', 'pointermove', 'pointerup']) add(el, ev, point); add(el, 'pointerleave', () => { mouse.on = mouse.r = false; mouse.at = [1e9, 1e9]; }); read();
  return { state: s, get flying() { return going; }, start, stop, dispose() { if (dead) return; stop(); dead = true; if (raf) cancelAnimationFrame(raf); raf = 0; off.forEach(f => f()); } };
};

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

// ---- for scenes that are built while somebody is already in them: sharing out the work, waiting when far away, shaders ahead of time, and heights worked out before.
// One time limit a frame for every job that builds a piece at a time. Each job taking "only" a few milliseconds soon adds up to a long frame.
// ask(id, want) is how long that job may take now, 0 for not this frame. Then say what it took with spent(ms). A job that has been turned away `turns` frames running goes ahead of those
// that have waited less, whatever order they ask in, so nothing starves and nobody has to break the limit to be heard.
FuseEngine.share = ({ ms = 7, turns = 2, now = () => performance.now() } = {}) => {
  let used = 0, n = 0; const jobs = new Map; const it = {
    frame() { used = 0; n++; }, get used() { return used; },
    ask(id, want = ms) {
      const me = jobs.get(id) || { waits: 0, at: n }; if (me.at < n - 1) me.waits = 0; me.at = n; jobs.set(id, me); let go = used < ms;
      if (go) for (const q of jobs.values()) if (q !== me && q.waits >= turns && q.waits > me.waits && q.at === n - 1) { go = false; break; } // it asked last frame and has yet to ask in this one, so I leave it the room
      if (go) { me.waits = 0; return want; } me.waits++; return 0;
    },
    spent(t) { if (t > 0) used += t; },
    // both at once: work(ms) is called if there is time, and timed. True if it was called.
    run(id, work, want = ms) { const left = it.ask(id, want); if (!left) return false; const t = now(); try { work(left); } finally { it.spent(now() - t); } return true; },
    forget(id) { jobs.delete(id); }
  }; return it;
};
// Gather up changes and redo the work once in a while, not every time. mark() says something changed; due(far) is true when it is time: at once when near, every `ms` when far.
FuseEngine.pace = ({ ms = 700, now = () => performance.now() } = {}) => {
  let old = true, at = -Infinity; return { mark() { old = true; }, get waiting() { return old; }, due(far = true) { const t = now(); if (!old || far && t - at < ms) return false; old = false; at = t; return true; }, clear() { old = true; at = -Infinity; } };
};
// Keep a sorted list of what is in view for a few frames and draw it again. Make the list with wider edges (engine.inView(pad)), and keep(camera) says whether it will still do.
// turn: radians it may turn; move: how far it may travel; lens: how much the zoom may change, as a share.
FuseEngine.hold = ({ frames = 3, ms = 100, turn = .055, move = 1.5, lens = .05, now = () => performance.now() } = {}) => {
  const look = c => { const m = c.matrix || M.look(c.position || [0, 0, 5], c.target || [0, 0, 0], c.up), k = [0, 4, 8].map(o => V.norm([m[o], m[o + 1], m[o + 2]])), t = c.projectionMatrix ? 1 / c.projectionMatrix[5] : c.projection === 'orthographic' ? c.orthoHeight || 2 : c.lens ? 1 / c.lens : Math.tan((c.fovY || .69) / 2); return { at: [m[12], m[13], m[14]], fwd: k[2], up: k[1], t, kind: c.projectionMatrix ? c.projectionMatrix[11] : c.projection }; };
  let was = null, n = 0, at = 0, held = 0, made = 0; const angle = (a, b) => 2 * Math.asin(clamp(V.len(V.sub(a, b)) / 2, 0, 1)); return {
    // true: draw the last list again. False: make a new one now, which this takes as made for the camera it was given.
    keep(camera) { const c = look(camera), t = now(); if (was && n < frames && t - at <= ms && c.kind === was.kind && angle(c.fwd, was.fwd) <= turn && angle(c.up, was.up) <= turn && V.len(V.sub(c.at, was.at)) <= move && Math.abs(c.t / was.t - 1) <= lens) { n++; held++; return true; } was = c; n = 0; at = t; made++; return false; },
    clear() { was = null; }, get held() { return held; }, get made() { return made; }
  };
};
// Shaders of your own, built in the background before they are first needed. A finished program can still be built again by its first draw, into two targets or from whole-number
// corners for one, so a rehearsal draws it once out of sight: three corners on one spot, into targets of a single dot.
FuseEngine.shaders = (gl, { every = 30 } = {}) => {
  const list = new Map, par = gl.getExtension('KHR_parallel_shader_compile'); let timer = 0, dead = false; const waiting = [];
  const settled = q => q.state === 'ready' || q.state === 'failed', kick = () => { if (par && !timer && !dead) timer = setTimeout(settle, every); };
  const finish = q => {
    if (settled(q) || gl.isContextLost()) return; if (!gl.getProgramParameter(q.p, gl.LINK_STATUS)) { q.why = q.parts.map(s => gl.getShaderInfoLog(s) || '').join('\n') + (gl.getProgramInfoLog(q.p) || ''); q.state = 'failed'; gl.deleteProgram(q.p); q.p = null; }
    else { gl.getUniformLocation(q.p, 'fuse'); if (q.rehearse && par) try { rehearse(gl, q.p, q.rehearse); } catch (e) { q.unrehearsed = String(e.message || e); } q.state = 'ready'; } q.parts.forEach(s => gl.deleteShader(s)); q.parts = [];
  };
  const launch = q => { if (settled(q)) return; q.p = gl.createProgram(); q.parts = q.from.map(([k, src]) => { const s = gl.createShader(k); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(q.p, s); return s; }); gl.linkProgram(q.p); };
  // no extension: one at a time, for the reason given at Line
  const line = par ? null : new Line(gl, launch, finish, () => waiting.splice(0).forEach(f => f()));
  const settle = () => { timer = 0; if (dead) return; let left = false; if (!gl.isContextLost()) for (const q of list.values()) { if (settled(q)) continue; if (gl.getProgramParameter(q.p, par.COMPLETION_STATUS_KHR)) { finish(q); if ([...list.values()].some(x => !settled(x))) left = true; break; } left = true; } // one a turn, so the page breathes in between
    if (left) kick(); else waiting.splice(0).forEach(f => f()); };
  const need = name => { const q = list.get(name); if (!q) throw new FuseError('unsupported', `There is no shader called ${name} here.`); return q; };
  return {
    add(name, vertex, fragment, { rehearse = null } = {}) { if (list.has(name)) throw new FuseError('unsupported', `There is already a shader called ${name}.`); const q = { p: null, from: [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]], parts: [], rehearse: rehearse === true ? {} : rehearse, state: 'building', why: '' }; list.set(name, q); if (line) line.add(q); else { launch(q); kick(); } },
    // Finished, rehearsed and safe to use without a wait? Leave the effect out until it is.
    ready(name) { const q = need(name); if (line) line.first(q); return q.state === 'ready'; },
    // The program, and it is yours from here. If it is not ready yet this waits for it, as if you had built it there and then.
    take(name) { const q = need(name); if (gl.isContextLost()) return null; if (!q.p && q.state === 'building') launch(q); finish(q); list.delete(name); if (q.state === 'failed') throw new FuseError('unsupported', `The ${name} shader did not compile here: ${q.why.slice(0, 1500)}`); return q.p; },
    all() { return new Promise(k => { if ([...list.values()].every(settled)) k(); else { waiting.push(k); kick(); } }); }, get failed() { return [...list].filter(([, q]) => q.state === 'failed').map(([name, q]) => ({ name, why: q.why })); },
    dispose() { dead = true; line?.stop(); clearTimeout(timer); for (const q of list.values()) { q.parts.forEach(s => gl.deleteShader(s)); if (q.p) gl.deleteProgram(q.p); } list.clear(); waiting.splice(0).forEach(f => f()); }
  };
};
// how: colours, the formats drawn into ([RGBA8] unless told; [] for depth alone); depth: a depth format; attributes: { aJoints: { size: 4, type: gl.UNSIGNED_BYTE, integer: false, normalized: false } }.
// Everything it touches is put back.
function rehearse(gl, p, how) {
  const get = k => gl.getParameter(k), old = { p: get(gl.CURRENT_PROGRAM), v: get(gl.VERTEX_ARRAY_BINDING), d: get(gl.DRAW_FRAMEBUFFER_BINDING), r: get(gl.READ_FRAMEBUFFER_BINDING), a: get(gl.ARRAY_BUFFER_BINDING), k: get(gl.RENDERBUFFER_BINDING), u: get(gl.ACTIVE_TEXTURE), b: get(gl.UNIFORM_BUFFER_BINDING), w: get(gl.VIEWPORT) };
  const S = [gl.SAMPLER_2D_SHADOW, gl.SAMPLER_2D_ARRAY_SHADOW, gl.SAMPLER_CUBE_SHADOW], ANY = [gl.SAMPLER_2D, gl.SAMPLER_3D, gl.SAMPLER_CUBE, gl.SAMPLER_2D_ARRAY, gl.INT_SAMPLER_2D, gl.INT_SAMPLER_3D, gl.INT_SAMPLER_CUBE, gl.INT_SAMPLER_2D_ARRAY, gl.UNSIGNED_INT_SAMPLER_2D, gl.UNSIGNED_INT_SAMPLER_3D, gl.UNSIGNED_INT_SAMPLER_CUBE, gl.UNSIGNED_INT_SAMPLER_2D_ARRAY, ...S], KINDS = [[gl.TEXTURE_2D, gl.TEXTURE_BINDING_2D], [gl.TEXTURE_2D_ARRAY, gl.TEXTURE_BINDING_2D_ARRAY], [gl.TEXTURE_3D, gl.TEXTURE_BINDING_3D], [gl.TEXTURE_CUBE_MAP, gl.TEXTURE_BINDING_CUBE_MAP]];
  const colours = how.colours || [gl.RGBA8], fb = gl.createFramebuffer(), rbs = [], buf = gl.createBuffer(), vao = gl.createVertexArray(), units = [], blocks = [], generic = [], keep = [], depths = []; const top = get(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS) - 1;
  try {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); const target = (fmt, at) => { const r = gl.createRenderbuffer(); rbs.push(r); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorage(gl.RENDERBUFFER, fmt, 1, 1); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r); };
    colours.forEach((f, i) => target(f, gl.COLOR_ATTACHMENT0 + i)); if (how.depth || !colours.length) target(how.depth || gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT); gl.drawBuffers(colours.length ? colours.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]); gl.viewport(0, 0, 1, 1); gl.useProgram(p);
    // a unit to itself for every texture the shader reads, counted down from the last: empty, or a depth picture of one dot for a shadow map
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); if (!ANY.includes(a.type)) continue; for (let j = 0; j < a.size; j++) { const l = gl.getUniformLocation(p, a.name.replace(/\[0\]$/, '') + (a.size > 1 ? `[${j}]` : '')), u = top - units.length; if (!l || u < 0) continue; keep.push([l, gl.getUniform(p, l)]); gl.activeTexture(gl.TEXTURE0 + u); units.push([u, KINDS.map(([, b]) => get(b)), get(gl.SAMPLER_BINDING)]); gl.bindSampler(u, null); KINDS.forEach(([k]) => gl.bindTexture(k, null)); if (S.includes(a.type)) { const k = a.type === gl.SAMPLER_2D_SHADOW ? gl.TEXTURE_2D : a.type === gl.SAMPLER_CUBE_SHADOW ? gl.TEXTURE_CUBE_MAP : gl.TEXTURE_2D_ARRAY, t = gl.createTexture(); depths.push(t); gl.bindTexture(k, t); if (k === gl.TEXTURE_2D_ARRAY) gl.texStorage3D(k, 1, gl.DEPTH_COMPONENT16, 1, 1, 1); else gl.texStorage2D(k, 1, gl.DEPTH_COMPONENT16, 1, 1); gl.texParameteri(k, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(k, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(k, gl.TEXTURE_MAG_FILTER, gl.NEAREST); } gl.uniform1i(l, u); } }
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORM_BLOCKS); i < n; i++) { const at = gl.getActiveUniformBlockParameter(p, i, gl.UNIFORM_BLOCK_BINDING), b = gl.createBuffer(); blocks.push([at, gl.getIndexedParameter(gl.UNIFORM_BUFFER_BINDING, at), gl.getIndexedParameter(gl.UNIFORM_BUFFER_START, at), gl.getIndexedParameter(gl.UNIFORM_BUFFER_SIZE, at), b]); gl.bindBuffer(gl.UNIFORM_BUFFER, b); gl.bufferData(gl.UNIFORM_BUFFER, gl.getActiveUniformBlockParameter(p, i, gl.UNIFORM_BLOCK_DATA_SIZE), gl.STATIC_DRAW); gl.bindBufferBase(gl.UNIFORM_BUFFER, at, b); }
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, 256, gl.STATIC_DRAW); const INTS = [gl.INT, gl.INT_VEC2, gl.INT_VEC3, gl.INT_VEC4], UINTS = [gl.UNSIGNED_INT, gl.UNSIGNED_INT_VEC2, gl.UNSIGNED_INT_VEC3, gl.UNSIGNED_INT_VEC4];
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i < n; i++) { const a = gl.getActiveAttrib(p, i), l = gl.getAttribLocation(p, a.name), h = how.attributes && how.attributes[a.name], whole = INTS.includes(a.type) ? gl.INT : UINTS.includes(a.type) ? gl.UNSIGNED_INT : 0; if (l < 0) continue; const columns = { [gl.FLOAT_MAT2]: 2, [gl.FLOAT_MAT3]: 3, [gl.FLOAT_MAT4]: 4 }[a.type] || 1;
      for (let c = 0; c < columns; c++) { gl.enableVertexAttribArray(l + c); if (whole || h && h.integer) gl.vertexAttribIPointer(l + c, h && h.size || 4, h && h.type || whole, 0, 0); else gl.vertexAttribPointer(l + c, h && h.size || 4, h && h.type || gl.FLOAT, !!(h && h.normalized), 0, 0); } generic.push(l); }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  } finally {
    gl.useProgram(p); keep.forEach(([l, v]) => gl.uniform1i(l, v)); units.forEach(([u, t, s]) => { gl.activeTexture(gl.TEXTURE0 + u); KINDS.forEach(([k], i) => gl.bindTexture(k, t[i])); gl.bindSampler(u, s); }); gl.activeTexture(old.u);
    blocks.forEach(([at, b, from, size, mine]) => { if (b && size) gl.bindBufferRange(gl.UNIFORM_BUFFER, at, b, from, size); else gl.bindBufferBase(gl.UNIFORM_BUFFER, at, b); gl.deleteBuffer(mine); }); gl.bindBuffer(gl.UNIFORM_BUFFER, old.b);
    gl.useProgram(old.p); gl.bindVertexArray(old.v); gl.bindBuffer(gl.ARRAY_BUFFER, old.a); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, old.d); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, old.r); gl.bindRenderbuffer(gl.RENDERBUFFER, old.k); gl.viewport(...old.w); gl.deleteVertexArray(vao); gl.deleteBuffer(buf); gl.deleteFramebuffer(fb); rbs.forEach(r => gl.deleteRenderbuffer(r)); depths.forEach(t => gl.deleteTexture(t));
  }
}
// Heights of the ground on a grid, remembered to the last digit, and written to a file so the next visitor need not work them out. Unlike record and replay they can be asked for in any order.
// key names the ground: put into it everything the heights depend on. A file for another key, a damaged one, or one with a single height that differs from the real sum is left alone.
const HEIGHTS = 0x32485546, SIDE = 2 ** 25, markOf = (a, h = 2166136261, from = 0) => { for (let i = from; i < a.length; i++) h = Math.imul(h ^ a[i], 16777619); return h >>> 0; }, nameOf = key => { const b = new TextEncoder().encode(String(key)); return [markOf(b), markOf(b, 0x9747b28c)]; };
FuseEngine.heights = (work, { step = .25, key = '', most = 2e5, check = 64 } = {}) => {
  if (!(step > 0 && isFinite(step))) throw new FuseError('unsupported', 'The step must be above nought.'); const notes = new Map; let name = nameOf(key), sums = 0, state = 'working them out';
  const spot = (i, j) => (i + SIDE) * 2 * SIDE + j + SIDE, sum = (i, j) => { sums++; return +work(i * step, j * step); }, inside = i => i >= -SIDE && i < SIDE;
  const corner = (i, j) => { if (!inside(i) || !inside(j)) return sum(i, j); const k = spot(i, j); let v = notes.get(k); if (v === undefined) { v = sum(i, j); if (notes.size >= most) notes.clear(); notes.set(k, v); } return v; };
  const read = bytes => {
    const a = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), d = new DataView(a.buffer, a.byteOffset, a.byteLength); if (a.length < 32 || d.getUint32(0, true) !== HEIGHTS) return 'not a file of heights'; const n = d.getUint32(4, true); if (markOf(a, 2166136261, 32) !== d.getUint32(24, true)) return 'damaged'; if (d.getFloat64(8, true) !== step || d.getUint32(16, true) !== name[0] || d.getUint32(20, true) !== name[1]) return 'other ground'; if (!n || n > most || n * 9 > a.length - 32) return n > most ? 'too many heights' : 'damaged';
    const K = new Float64Array(n), H = new Float64Array(n), o = new Uint8Array(H.buffer); let p = 32, k = 0; for (let i = 0; i < n; i++) { let m = 1, c; do { if (p >= a.length || m > 2 ** 49) return 'damaged'; c = a[p++]; k += (c & 127) * m; m *= 128; } while (c > 127); K[i] = k; } if (a.length - p !== n * 8) return 'damaged'; for (let b = 0; b < 8; b++) for (let i = 0; i < n; i++) o[i * 8 + b] = a[p++]; return [K, H];
  };
  return {
    corner, // the height at a corner of the grid, by its two whole numbers
    at(x, z) { const u = x / step, v = z / step, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, a = corner(i, j), b = s ? corner(i + 1, j) : a, c = t ? corner(i, j + 1) : a, e = s && t ? corner(i + 1, j + 1) : s ? b : c; return (a * (1 - s) + b * s) * (1 - t) + (c * (1 - s) + e * s) * t; }, // anywhere, evenly between the four corners round it
    // Hand over a file. True if its heights are in use now. `why` says what happened; false costs nothing but the time, and every height is a sum as before.
    offer(bytes) {
      let r; try { r = read(bytes); } catch { r = 'not a file of heights'; } if (typeof r === 'string') { state = r; return false; } const [K, H] = r, n = K.length, each = Math.max(1, Math.floor(n / Math.max(1, check)));
      for (let q = 0; q < n; q++) { let v = notes.get(K[q]); if (v === undefined && q % each === 0) v = sum(Math.floor(K[q] / (2 * SIDE)) - SIDE, K[q] % (2 * SIDE) - SIDE); if (v !== undefined && !Object.is(v, H[q])) { state = 'different heights'; return false; } } if (notes.size + n > most) notes.clear(); for (let q = 0; q < n; q++) notes.set(K[q], H[q]); state = 'ready made'; return true;
    },
    // Everything asked so far, as a file. It squeezes well, so serve it compressed.
    bytes() { const all = [...notes].filter(([, v]) => isFinite(v)).sort((a, b) => a[0] - b[0]), n = all.length, H = new Float64Array(all.map(x => x[1])), o = new Uint8Array(H.buffer), out = []; let last = 0; for (const [k] of all) { let d = k - last; last = k; while (d > 127) { out.push(d % 128 + 128); d = Math.floor(d / 128); } out.push(d); } const a = new Uint8Array(32 + out.length + n * 8), d = new DataView(a.buffer); a.set(out, 32); let p = 32 + out.length; for (let b = 0; b < 8; b++) for (let i = 0; i < n; i++) a[p++] = o[i * 8 + b]; d.setUint32(0, HEIGHTS, true); d.setUint32(4, n, true); d.setFloat64(8, step, true); d.setUint32(16, name[0], true); d.setUint32(20, name[1], true); d.setUint32(24, markOf(a, 2166136261, 32), true); return a; },
    // The ground has changed: forget the lot. Give the new key if there is one.
    clear(next) { notes.clear(); if (next !== undefined) name = nameOf(next); state = 'working them out'; }, get why() { return state; }, get known() { return notes.size; }, get sums() { return sums; }
  };
};

// ---- the stage: a scene of things that change every frame, for games. Each thing keeps its own corners and pictures on the card, so moving, showing or hiding one costs next to nothing,
// and a game may add its own lines to how a surface looks and how it is lit. What it draws goes through the same corner shading, outlines, looks and stylised modes as everything else.
// It reads plain objects: { visible, children, matrixWorld: { elements }, geometry: { index, attributes }, material } and so on, whoever made them.
const PLACES = ['position', 'normal', 'uv', 'uv1', 'color', 'skinIndex', 'skinWeight', 'instanceMatrix', null, null, null, 'instanceColor']; // where each list of corners is plugged in; a game's own names take the last four
const STAGE_VS = (o, k) => `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
${o.defs}
in vec3 position,normal; in vec2 uv,uv1; in vec4 color,skinIndex,skinWeight; in mat4 instanceMatrix; in vec3 instanceColor;
uniform mat4 modelMatrix,uVP,uV; uniform vec4 uSnap; uniform vec3 uEye; uniform mat3 uMapT,uOwnT; uniform float uSize,uTall; uniform vec4 uPaint; uniform vec3 uFwd;
out vec3 vW,vN; out vec2 vMapUv,vOwnUv,vUv0,vUv1; out vec4 vColor; out float vDeep;
#ifdef MORPH
uniform sampler2D uMorph; uniform float uMorphK[MORPH]; uniform int uMorphN;
vec3 morphAt(int t,int s){ int i=(t*2+s)*uMorphN+gl_VertexID; return texelFetch(uMorph,ivec2(i&1023,i>>10),0).xyz; }
#endif
#ifdef USE_SKINNING
uniform sampler2D uBones; uniform mat4 uBind,uBindInv;
mat4 getBoneMatrix(float f){ int i=int(f)*4; return mat4(texelFetch(uBones,ivec2(i,0),0),texelFetch(uBones,ivec2(i+1,0),0),texelFetch(uBones,ivec2(i+2,0),0),texelFetch(uBones,ivec2(i+3,0),0)); }
#endif
${k.vpars || ''}
void main(){
 vec3 transformed=position,objectNormal=normal; vUv0=uv; vUv1=uv1;
 vMapUv=(uMapT*vec3(MAP_UV,1.)).xy; vOwnUv=(uOwnT*vec3(uv,1.)).xy;
 vColor=vec4(1.);
#ifdef USE_COLOR
 vColor=color;
#endif
#ifdef USE_ICOLOR
 vColor.rgb*=instanceColor;
#endif
 ${k.begin || ''}
#ifdef MORPH
 for(int i=0;i<MORPH;i++)if(uMorphK[i]!=0.){ transformed+=morphAt(i,0)*uMorphK[i]; objectNormal+=morphAt(i,1)*uMorphK[i]; }
#endif
#ifdef USE_SKINNING
 { mat4 b=skinWeight.x*getBoneMatrix(skinIndex.x)+skinWeight.y*getBoneMatrix(skinIndex.y)+skinWeight.z*getBoneMatrix(skinIndex.z)+skinWeight.w*getBoneMatrix(skinIndex.w); b=uBindInv*b*uBind; transformed=(b*vec4(transformed,1.)).xyz; objectNormal=mat3(b)*objectNormal; }
#endif
 mat4 M=modelMatrix;
#ifdef USE_INSTANCING
 M=M*instanceMatrix;
#endif
 vec4 wq=M*vec4(transformed,1.); vW=wq.xyz; mat3 m3=mat3(M); vN=m3*(objectNormal/max(vec3(dot(m3[0],m3[0]),dot(m3[1],m3[1]),dot(m3[2],m3[2])),vec3(1e-12)));
 ${k.world || ''}
#ifdef INK
 { vec3 away=vW-uEye; float d=max(dot(away,uFwd),.05); vW+=normalize(vN)*min(uPaint.z*.55*d,.0065+.0011*uPaint.w)+normalize(away)*.012; } // a little bigger than itself and a little further off, so only the edge shows
#endif
 gl_Position=uVP*vec4(vW,1.); vDeep=-(uV*vec4(vW,1.)).z;
 ${k.project || ''}
 if(uSnap.z>0.&&gl_Position.w>1e-3){ vec2 s=uSnap.xy/uSnap.z; gl_Position.xy=floor(gl_Position.xy/gl_Position.w*s+.5)/s*gl_Position.w; }
#ifdef POINTS
 gl_PointSize=uSize*uTall*.5/max(vDeep,.01);
#endif
}`;
const STAGE_PARS = `
#define texture2D texture
#define saturate(x) clamp(x,0.,1.)
in vec3 vW,vN; in vec2 vMapUv,vOwnUv,vUv0,vUv1; in vec4 vColor; in float vDeep;
uniform vec3 uEye,uDiffuse,uGlow,uFwd; uniform float uOpacity,uCutoff,uRough,uMetal,uTime,uBump,uOcc,uEnvPower; uniform vec2 uNormalK,uEnvT; uniform mat4 uV; uniform sampler2D map,normalMap,roughnessMap,metalnessMap,emissiveMap,aoMap,bumpMap; uniform vec4 uFog,uSolidC,uToon,uPaint; uniform vec3 uPaintC; uniform float uFolk; uniform vec2 uFogFar; uniform int uSolid; uniform vec2 uRes;
uniform sampler2DArray uSpec; uniform float uSpecN;
uniform highp sampler2DArrayShadow uLampS; uniform highp sampler2DArray uLampD; uniform int uLampN; uniform vec4 uLampP[8],uLampK[8]; uniform vec4 uLampE[8]; uniform mat4 uLampM[8];
#define PI 3.14159265359
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
${PAINT}
float ggxD(float nh,float a){ float a2=a*a,d=nh*nh*(a2-1.)+1.; return a2/(PI*d*d); }
float ggxV(float nv,float nl,float a){ float a2=a*a; return .5/max(1e-6,nl*sqrt(a2+(1.-a2)*nv*nv)+nv*sqrt(a2+(1.-a2)*nl*nl)); }
vec3 ggx(vec3 L,vec3 V,vec3 N,vec3 f0,float f90,float r){ float a=r*r; vec3 H=normalize(L+V); float nl=saturate(dot(N,L)),nv=saturate(dot(N,V)),nh=saturate(dot(N,H)),vh=saturate(dot(V,H)); return (f0+(f90-f0)*exp2((-5.55473*vh-6.98316)*vh))*ggxV(nv,nl,a)*ggxD(nh,a); }
vec2 envFit(float nv,float r){ vec4 q=r*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04); float a=min(q.x*q.x,exp2(-9.28*nv))*q.x+q.y; return vec2(-1.04,1.04)*a+q.zw; }
vec3 around(vec3 d,float r){ vec2 u=vec2(atan(d.x,-d.z)/(2.*PI)+.5,acos(clamp(d.y,-1.,1.))/PI); float l=sqrt(r)*(uSpecN-1.),f=floor(l); return mix(textureLod(uSpec,vec3(u,f),0.).rgb,textureLod(uSpec,vec3(u,min(f+1.,uSpecN-1.)),0.).rgb,l-f); }
// lamps that throw a moving shadow. uLampP: where it is (w 1) or which way it lies (w 0). uLampK: how much of the picture a metre covers a metre away, how far shadows are pushed off a surface, how much it counts, how wide the lamp is
// uLampE: its colour, and how far its picture reaches. The wider the lamp and the further from what blocks it, the softer the edge, as it is in life
vec3 lampWay(int i,vec3 p){ return uLampP[i].w>.5?normalize(uLampP[i].xyz-p):uLampP[i].xyz; }
float lampShade(int i,vec3 p,vec3 n){ vec4 q=uLampM[i]*vec4(p+n*uLampK[i].y,1.); if(q.w<=0.)return 1.; vec3 c=q.xyz/q.w*.5+.5; vec2 e=min(c.xy,1.-c.xy); float in1=min(e.x,e.y); if(in1<=0.||c.z>=1.||c.z<=0.)return 1.;
 bool sun=uLampP[i].w<.5; float far=uLampE[i].w,near=.12,here=sun?c.z*far:q.w,k=sun?uLampK[i].x:uLampK[i].x/here,wide=uLampK[i].w*(uPaint.x>0.?.1:1.),a=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2832,sum=0.,num=0.;
 float look=sun?wide*2.5:wide*.6; for(int j=0;j<10;j++){ float r=sqrt((float(j)+.5)/10.),t=a+float(j)*2.39996,z=textureLod(uLampD,vec3(c.xy+vec2(cos(t),sin(t))*r*look*k,float(i)),0.).r; if(z<c.z){ sum+=sun?z*far:near*far/(far-z*(far-near)); num+=1.; } }
 if(num<.5)return 1.; float gap=max(here-sum/num,0.),blur=max((sun?wide*gap:wide*.5*gap/max(sum/num,.05))*k,.0011),s=0.; for(int j=0;j<16;j++){ float r=sqrt((float(j)+.5)/16.),t=a+float(j)*2.39996; s+=texture(uLampS,vec4(c.xy+vec2(cos(t),sin(t))*r*blur,float(i),c.z)); } return mix(1.,s/16.,smoothstep(0.,.06,in1)); }
// the way a surface faces once a height in metres is worked into it
vec3 bumped(vec3 n,float h,float k){ vec3 sx=dFdx(vW),sy=dFdy(vW); vec2 dh=vec2(dFdx(h),dFdy(h))*k; vec3 r1=cross(sy,n),r2=cross(n,sx); float dt=dot(sx,r1); vec3 g=sign(dt)*(dh.x*r1+dh.y*r2); return normalize(abs(dt)*n-g); }
`;
const STAGE_FS = (o, k, pass) => `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray; precision highp sampler3D;
${o.defs}
${STAGE_PARS}
out vec4 outColour;
${k.pars || ''}
void main(){
 vec4 diffuseColor=vec4(uDiffuse,uOpacity); vec3 Ng=normalize(cross(dFdx(vW),dFdy(vW))); if(dot(Ng,uEye-vW)<0.)Ng=-Ng;
#ifdef POINTS
#define PUV vec2(gl_PointCoord.x,1.-gl_PointCoord.y)
#else
#define PUV vMapUv
#endif
#ifdef USE_MAP
 diffuseColor*=texture(map,PUV,uPaint.x>0.?(uFolk>.5?.4:1.8):0.); // painted pictures leave out the finest marks
#endif
#ifdef ANY_COLOR
 diffuseColor*=vColor;
#endif
${pass === 'depth' || pass === 'geo' || pass === 'ink' ? `
#ifdef USE_ALPHATEST
 if(diffuseColor.a<uCutoff)discard;
#endif
 ${k.cut || ''}
 ${pass === 'geo' ? 'vec3 N=normalize(vN); if(dot(N,uEye-vW)<0.)N=-N; outColour=vec4(mat3(uV)*N*(uFolk>.5&&uPaint.z>0.?.5:1.),vDeep);' : pass === 'ink' ? 'float f=uFog.w>0.?smoothstep(uFogFar.x,uFogFar.y,vDeep):0.; outColour=vec4(mix(uPaintC*uPaintC,uFog.rgb,f),1.);' : 'outColour=vec4(1.);'}
}` : `
 float roughnessFactor=uRough,metalnessFactor=uMetal,face=gl_FrontFacing?1.:-1.;
 ${k.colour || ''}
 ${k.alpha || ''}
 if(uPaint.x>0.||uPaint.y>0.)diffuseColor.rgb=painted(diffuseColor.rgb,uFolk>.5?2.4:1.5,uFolk>.5?0.:.62); // pictures as if painted by hand
#ifdef USE_ALPHATEST
#ifdef USE_A2C
 diffuseColor.a=smoothstep(uCutoff,uCutoff+max(fwidth(diffuseColor.a),1e-4),diffuseColor.a); if(diffuseColor.a<=0.)discard;
#else
 if(diffuseColor.a<uCutoff)discard;
#endif
#endif
#ifdef OPAQUE
 diffuseColor.a=1.;
#endif
#ifdef USE_ROUGHNESSMAP
 roughnessFactor*=texture(roughnessMap,vOwnUv).g;
#endif
#ifdef USE_METALNESSMAP
 metalnessFactor*=texture(metalnessMap,vOwnUv).b;
#endif
 ${k.rough || ''}
 vec3 V=normalize(uEye-vW),N=normalize(vN),geoN; N*=TURN; geoN=N;
#ifdef USE_NORMALMAP
 { vec3 q0=dFdx(vW),q1=dFdy(vW); vec2 s0=dFdx(vOwnUv),s1=dFdy(vOwnUv); vec3 a=cross(q1,N),b=cross(N,q0),T=a*s0.x+b*s1.x,B=a*s0.y+b*s1.y; float d=max(dot(T,T),dot(B,B)),q=d==0.?0.:inversesqrt(d); vec3 n=texture(normalMap,vOwnUv).xyz*2.-1.; n.xy*=uNormalK*NORMAL_K; N=normalize(T*q*n.x+B*q*n.y+N*n.z); }
#endif
#ifdef USE_BUMPMAP
 { vec3 sx=normalize(dFdx(vW)),sy=normalize(dFdy(vW)); float h=texture(bumpMap,vOwnUv).r; vec2 dh=vec2(texture(bumpMap,vOwnUv+dFdx(vOwnUv)).r-h,texture(bumpMap,vOwnUv+dFdy(vOwnUv)).r-h)*uBump; vec3 r1=cross(sy,N),r2=cross(N,sx); float dt=dot(sx,r1); N=normalize(abs(dt)*N-sign(dt)*(dh.x*r1+dh.y*r2)); }
#endif
 ${k.normal || ''}
 vec3 emit=uGlow;
#ifdef USE_EMISSIVEMAP
 emit*=texture(emissiveMap,vOwnUv).rgb;
#endif
 float occ=1.;
#ifdef USE_AOMAP
 occ=(texture(aoMap,vUv1).r-1.)*uOcc+1.;
#endif
 if(uSolid>0){ vec3 n=normalize(mat3(uV)*N),c=uSolidC.a>.5?min(diffuseColor.rgb,vec3(.9)):uSolidC.rgb; float q=max(dot(n,normalize(vec3(-.45,.75,.6))),0.),f=max(dot(n,normalize(vec3(.8,.1,.35))),0.),r=max(dot(n,normalize(vec3(.1,-.5,-.75))),0.); vec3 L=vec3(1.,.97,.93)*q*.78+vec3(.80,.89,1.)*f*.30+vec3(.55,.6,.7)*r*.3+.17+.08*n.y; if(uSolid==2)L=mix(vec3(.30,.20,.17),vec3(1.05,.95,.88),smoothstep(-.4,1.,dot(n,normalize(vec3(-.4,.7,.6))))); outColour=vec4(c*L,diffuseColor.a); return; }
#ifdef BASIC
 vec3 c=diffuseColor.rgb;
#else
 float metal=saturate(metalnessFactor),rough=clamp(roughnessFactor,.0525,1.); { vec3 d=max(abs(dFdx(geoN)),abs(dFdy(geoN))); rough=min(rough+max(max(d.x,d.y),d.z),1.); }
 vec3 dif=diffuseColor.rgb*(1.-metal),f0=mix(vec3(.04),diffuseColor.rgb,metal),lit=vec3(0.),shine=vec3(0.),E=vec3(.5),radiance; float f90=1.; radiance=around(normalize(mix(reflect(-V,N),N,rough*rough)),rough)*uEnvPower;
 ${k.light || ''}
 lit+=dif*E*occ; { vec2 ab=envFit(saturate(dot(N,V)),rough); shine+=radiance*(f0*ab.x+f90*ab.y)*occ; }
 ${k.finish || ''}
  if(uToon.x>0.&&uPaint.x>0.){
   if(uFolk>.5){ // people: lit or not, with one clean edge between the two, as wide as a pen would leave it
    float S=0.,K=0.,top=0.; for(int i=0;i<uLampN;i++){ float p=lum(uLampE[i].rgb)*uLampK[i].z; if(p<=0.)continue; vec3 l=lampWay(i,vW); S+=p; top=max(top,p); K+=p*smoothstep(.05,.5,dot(N,l))*lampShade(i,vW,N); }
    float x=S>0.?K/S:saturate(N.y*.5+.5),w=max(fwidth(x),.02),t=smoothstep(.42-w,.42+w,x),M=(lum(E)+S*.8)/PI+lum(E)*.25; vec3 hue=lit/max(dif,vec3(1e-3)); hue/=max(lum(hue),1e-4);
    lit=dif*mix(vec3(1.),hue,.4)*M*mix((1.-uToon.z)*.8*uPaintS*marks(1.-t),vec3(1.16,1.12,1.04),t); shine=vec3(step(.35,lum(shine)))*M*.35*t; }
   else { // places: light keeps its shape and loses its fuss. Shadows are crisp and lean to blue
    float a=lum(lit)/max(lum(dif),1e-4),q=.37*uToon.x,z=log2(max(a,1e-5))*q,w=clamp(max(fwidth(z)*1.5,max(.12,uToon.y)),.02,1.),b=exp2((floor(z)+smoothstep(.5-w,.5+w,fract(z))+.05)/q),s=mix(a,b,.42),dark=1.-smoothstep(.10,.55,a); vec3 hue=lit/max(dif,vec3(1e-3))/max(a,1e-4);
    lit=dif*mix(vec3(1.),hue,.7)*pow(s,.86)*1.06*mix(vec3(1.),uPaintS*(1.3-.545*uToon.z),dark*.75)*marks(dark*.85); shine*=smoothstep(.12,.3,lum(shine)); } }
  else if(uToon.x>0.){ float a=lum(lit)/max(lum(dif),1e-4),z=log2(max(a,1e-5))*uToon.x*.36,w=clamp(max(fwidth(z),uToon.y),.02,1.),s=exp2((floor(z)+smoothstep(1.-w,1.,fract(z))+.4)/(uToon.x*.36)); lit=dif*mix(vec3(1.),lit/max(dif,vec3(1e-3))/max(a,1e-4),.75)*s*marks((1.-smoothstep(.10,.55,a))*.85); shine*=smoothstep(.12,.3,lum(shine)); }
 vec3 c=lit+shine+emit;
#endif
 ${k.last || ''}
#ifdef USE_FOG
 { float f=uFog.w>0.?smoothstep(uFogFar.x,uFogFar.y,vDeep):0.; c=mix(c,uFog.rgb,f); }
#endif
 outColour=vec4(min(c,vec3(6e4)),diffuseColor.a);
}`}`;
const STAGE_SKY = [`#version 300 es
out vec2 q; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.; q=p; gl_Position=vec4(p,1.,1.); }`, `#version 300 es
precision highp float; precision highp sampler2D; in vec2 q; out vec4 o; uniform mat4 uBackP; uniform mat4 uCamM; uniform sampler2D uSky; uniform vec4 uFlatSky;
void main(){ if(uFlatSky.a>.5){ o=vec4(uFlatSky.rgb,1.); return; } vec4 a=uBackP*vec4(q,1.,1.); vec3 d=normalize(mat3(uCamM)*(a.xyz/a.w)); vec2 u=vec2(atan(d.z,d.x)/6.2831853+.5,asin(clamp(d.y,-1.,1.))/3.14159265+.5); o=vec4(textureLod(uSky,u,0.).rgb,1.); }`];
const STAGE_ROUND = [FULL, `#version 300 es
precision highp float; precision highp sampler2DArray; in vec2 vUv; out vec4 o; uniform sampler2DArray uFaces;
void main(){ float p=(vUv.x-.5)*6.2831853,t=vUv.y*3.14159265; vec3 d=vec3(sin(p)*sin(t),cos(t),-cos(p)*sin(t)),a=abs(d); float f; vec2 u; if(a.x>=a.y&&a.x>=a.z){ f=d.x>0.?0.:1.; u=vec2(d.x>0.?d.z:-d.z,d.y)/a.x; } else if(a.y>=a.z){ f=d.y>0.?2.:3.; u=vec2(d.x,d.y>0.?d.z:-d.z)/a.y; } else { f=d.z>0.?4.:5.; u=vec2(d.z>0.?-d.x:d.x,d.y)/a.z; } o=vec4(texture(uFaces,vec3(u*.5+.5,f)).rgb,1.); }`];
const FACES = [[[1, 0, 0], [0, 1, 0]], [[-1, 0, 0], [0, 1, 0]], [[0, 1, 0], [0, 0, 1]], [[0, -1, 0], [0, 0, -1]], [[0, 0, 1], [0, 1, 0]], [[0, 0, -1], [0, 1, 0]]];

// a box round something, asked of the card: would any of it be seen?
const STAGE_BOX = [`#version 300 es
uniform mat4 uVP; uniform mat4 uM; uniform vec3 uLo; uniform vec3 uHi;
void main(){ int k=gl_VertexID/6,c=gl_VertexID%6; vec2 q=vec2(c==1||c==2||c==4,c==2||c==4||c==5); float s=float(k&1); vec3 p=k<2?vec3(s,q):k<4?vec3(q.x,s,q.y):vec3(q,s); gl_Position=uVP*(uM*vec4(mix(uLo,uHi,p),1.)); }`, `#version 300 es
precision mediump float; out vec4 o; void main(){ o=vec4(1.); }`];
// a lens in the live view: every point spread as wide as the lens makes it, with the path tracer's own sums. What is sharp and nearer is never smeared over what is behind it
PROGRAMS.soft = [FULL, `#version 300 es
precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o; uniform sampler2D uC; uniform sampler2D uG; uniform vec2 uRes; uniform vec4 uSoft; uniform float uTaps;
float deep(vec2 u){ float d=textureLod(uG,u,0.).w; return d>0.?d:1e5; }
float wide(float d){ return min(uSoft.x*abs(d-uSoft.y)/d,uSoft.z); }
void main(){ vec4 c=textureLod(uC,vUv,0.); float d0=deep(vUv),w0=wide(d0),tot=1.,k=uSoft.z*uSoft.z/uTaps,a=0.;
  for(float i=.5;i<uTaps;i+=1.){ float r=sqrt(i*k); a+=2.39996323; vec2 u=vUv+vec2(cos(a),sin(a))*r/uRes; float d=deep(u),w=wide(d); if(d>d0)w=min(w,w0*2.); vec4 q=textureLod(uC,u,0.); c+=mix(c/tot,q,smoothstep(r-.5,r+.5,w)); tot+=1.; }
  o=c/tot; }`];

// one place to draw into that a surface can then wear: a mirror, a screen
class StageTarget { constructor(w = 8, h = 8) { this.width = w; this.height = h; this.texture = { isTexture: true, isTarget: true, target: this }; this.scissor = null; this.on = new Set; } setSize(w, h) { this.width = w; this.height = h; } dispose() { for (const s of this.on) s.letGo(this); this.on.clear(); } }

const FILLING = 31; // where pictures are bound while they are filled, so none that is about to be drawn loses its place
class Stage {
  constructor(engine) { this.e = engine; this.fog = null; this.scene = this.cam = null; this.lamps = []; this.globals = {}; this.around = null; this.heard = new WeakSet; this.sent = 0; this.reset(); }
  // everything on the card, forgotten: when the card has been taken away and given back
  reset() { this.hides = null; this.ask = null; this.geos = new Map; this.pics = new WeakMap; this.progs = new Map; this.poses = new Map; this.wasAt = null; this.samplers = {}; this.names = {}; this.targets = new Map; this.around = null; this.none = null; this.lampT = this.lampF = null; this.tally = { draws: 0, triangles: 0, items: 0 }; }
  get gl() { return this.e.gl; }

  // ---- pictures
  sampler(t, levels) { const { gl } = this, A = this.e.g.aniso, W = w => w === 1000 ? gl.REPEAT : w === 1002 ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE, near = t.magFilter === 1003, an = levels > 1 && !near && A ? Math.min(t.anisotropy || 1, this.e.g.finest) : 1, k = [t.wrapS, t.wrapT, near, levels > 1, an].join(); let s = this.samplers[k]; if (!s) { s = this.samplers[k] = gl.createSampler(); gl.samplerParameteri(s, gl.TEXTURE_WRAP_S, W(t.wrapS)); gl.samplerParameteri(s, gl.TEXTURE_WRAP_T, W(t.wrapT)); gl.samplerParameteri(s, gl.TEXTURE_MAG_FILTER, near ? gl.NEAREST : gl.LINEAR); gl.samplerParameteri(s, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : near ? gl.NEAREST : gl.LINEAR); if (an > 1) gl.samplerParameterf(s, A.TEXTURE_MAX_ANISOTROPY_EXT, an); } return s; }
  plain() { const { gl } = this; let s = this.samplers.plain; if (!s) { s = this.samplers.plain = gl.createSampler(); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.samplerParameteri(s, k, gl.NEAREST); gl.samplerParameteri(s, gl.TEXTURE_COMPARE_MODE, gl.NONE); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.samplerParameteri(s, k, gl.CLAMP_TO_EDGE); } return s; } // a depth picture read as plain numbers
  kindOf(t) { return (t.colorSpace === 'srgb' ? 's' : '') + (t.flipY && !(t.source?.data?.depth > 1) ? 'f' : '') + (t.generateMipmaps === false ? 'n' : ''); } // one source may be on the card in several ways
  picture(t) {
    const { gl } = this, g = this.e.g; if (t.isTarget) { const q = this.targets.get(t.target); return q ? { tex: q.tex, s: this.sampler({ wrapS: 1001, wrapT: 1001 }, 1), kind: gl.TEXTURE_2D } : null; }
    if (t.isDepth || t.raw) return { tex: t.tex, s: t.s || null, kind: t.kind }; const src = t.source, im = src && src.data; let by = this.pics.get(src); if (!by) { by = {}; this.pics.set(src, by); } const vol = im && im.depth > 1, flip = t.flipY && !vol, k = this.kindOf(t); let q = by[k];
    if (!q || q.v < t.version) {
      const w = im ? im.videoWidth || im.naturalWidth || im.width : 0, h = im ? im.videoHeight || im.naturalHeight || im.height : 0; if (!w || !h || !t.version || im.complete === false) return q || null; const kind = vol ? gl.TEXTURE_3D : gl.TEXTURE_2D, levels = vol || t.generateMipmaps === false || t.minFilter === 1003 ? 1 : Math.floor(Math.log2(Math.max(w, h))) + 1, ifmt = t.colorSpace === 'srgb' ? gl.SRGB8_ALPHA8 : gl.RGBA8; gl.activeTexture(gl.TEXTURE0 + FILLING);
      if (!q || q.w !== w || q.h !== h || q.levels !== levels) { if (q) g.free(q.tex); const tex = g.hold('Texture', gl.createTexture(), w * h * (vol ? im.depth : 1) * 4 * (levels > 1 ? 4 / 3 : 1)); gl.bindTexture(kind, tex); if (vol) gl.texStorage3D(kind, 1, ifmt, w, h, im.depth); else gl.texStorage2D(kind, levels, ifmt, w, h); for (const c of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(kind, c, gl.LINEAR); for (const c of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) if (vol || c !== gl.TEXTURE_WRAP_R) gl.texParameteri(kind, c, gl.CLAMP_TO_EDGE); q = by[k] = { tex, w, h, levels, kind }; }
      gl.bindTexture(kind, q.tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); if (vol) gl.texSubImage3D(kind, 0, 0, 0, 0, w, h, im.depth, gl.RGBA, gl.UNSIGNED_BYTE, im.data); else if (im.data && !im.close && !im.getContext) gl.texSubImage2D(kind, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, im.data); else gl.texSubImage2D(kind, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); if (levels > 1) gl.generateMipmap(kind); q.v = t.version; if (!this.heard.has(t)) { this.heard.add(t); t.addEventListener?.('dispose', () => { const B = this.pics.get(t.source), i = this.kindOf(t); if (B?.[i]) { this.e.g.free(B[i].tex); delete B[i]; } }); } t.onUpdate?.(t);
    } return { tex: q.tex, s: vol ? null : this.sampler(t, q.levels), kind: q.kind };
  }

  // ---- shapes
  typeOf(a) { const { gl } = this; return a instanceof Float32Array ? gl.FLOAT : a instanceof Uint16Array ? gl.UNSIGNED_SHORT : a instanceof Int16Array ? gl.SHORT : a instanceof Uint32Array ? gl.UNSIGNED_INT : a instanceof Int8Array ? gl.BYTE : a instanceof Int32Array ? gl.INT : gl.UNSIGNED_BYTE; }
  buffer(a, kind) { // a list of numbers, sent when it is new or has changed
    const { gl } = this, d = a.data?.array ? a.data : a, had = this.geos.get(d); if (had && had.v === (d.version | 0)) return had; const g = this.e.g, u = d.array; if (!u.length && had) return had; let q = had; gl.bindVertexArray(null);
    if (!q || q.bytes < u.byteLength) { if (q) g.free(q.b); const now = q || {}; now.b = g.hold('Buffer', gl.createBuffer(), u.byteLength); now.bytes = u.byteLength; now.type = this.typeOf(u); now.n = ++this.sent; /* never the same twice, so whoever used the old one sees that it has gone */ now.count = a.count; q = now; this.geos.set(d, q); gl.bindBuffer(kind, q.b); gl.bufferData(kind, u, d.usage === 35048 ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); }
    else { gl.bindBuffer(kind, q.b); const r = d.updateRanges; if (r && r.length) { for (const x of r) gl.bufferSubData(kind, x.start * u.BYTES_PER_ELEMENT, u, x.start, x.count); d.updateRanges.length = 0; } else gl.bufferSubData(kind, 0, u); q.count = a.count; }
    q.v = d.version | 0; const up = d.onUploadCallback; if (up) up.call(d); return q;
  }
  place(name) { const i = PLACES.indexOf(name); return i < 0 ? this.names[name] : i; } // nothing for a list that no surface reads
  // a place for each list of a game's own that a program reads. There are four, so two lists that are never read together may share one
  seat(own) {
    if (own.length > 4) throw new FuseError('unsupported', `A surface can read four lists of its own, not ${own.length}: ${own.join(', ')}.`); for (const n of own) if (this.names[n] == null) { const taken = Object.values(this.names), beside = own.map(x => this.names[x]); this.names[n] = [12, 13, 14, 15].find(i => !taken.includes(i)) ?? [12, 13, 14, 15].find(i => !beside.includes(i)); }
    if (new Set(own.map(n => this.names[n])).size < own.length) throw new FuseError('unsupported', `${own.join(', ')} cannot be read together: a stage has four places for lists of a game's own, and two of these were given one place by surfaces made before.`);
  }
  shape(o, G = o.geometry) { // the corners of a thing, plugged in
    const { gl } = this, A = G.attributes; let key = '', S = this.shapes ||= new WeakMap, h = o.isInstancedMesh && G === o.geometry ? o : G, q = S.get(h); if (!q || q.of !== this.progs) { q = { of: this.progs, vao: null, key: '' }; S.set(h, q); const drop = all => { for (const a of all) { const d = a && (a.data?.array ? a.data : a), b = d && this.geos.get(d); if (b) { this.e.g.free(b.b); this.geos.delete(d); } } }; h.addEventListener?.('dispose', () => { const x = S.get(h); if (x?.wire) this.e.g.free(x.wire.b); if (x?.vao) { gl.deleteVertexArray(x.vao); S.delete(h); } if (h !== G) drop([h.instanceMatrix, h.instanceColor]); }); G.addEventListener?.('dispose', () => { drop([G.index, ...Object.values(G.attributes)]); const x = this.shifts?.get(G); if (x) { this.e.g.free(x.tex); this.shifts.delete(G); } }); }
    const L = q.list ||= []; L.length = 0; for (const n in A) { if (this.place(n) == null) continue; const a = A[n], b = this.buffer(a, gl.ARRAY_BUFFER); L.push([n, a, b]); key += n + ':' + b.n + ','; } if (o.isInstancedMesh) { const b = this.buffer(o.instanceMatrix, gl.ARRAY_BUFFER); L.push(['instanceMatrix', o.instanceMatrix, b]); key += 'M' + b.n; if (o.instanceColor) { const c = this.buffer(o.instanceColor, gl.ARRAY_BUFFER); L.push(['instanceColor', o.instanceColor, c]); key += 'C' + c.n; } } const I = G.index && this.buffer(G.index, gl.ELEMENT_ARRAY_BUFFER); if (I) key += 'I' + I.n;
    if (q.key !== key || q.geo !== G) { if (q.vao) gl.deleteVertexArray(q.vao); q.vao = gl.createVertexArray(); q.key = key; q.geo = G; gl.bindVertexArray(q.vao); const seats = {}; for (const [n, a, b] of L) { const at = this.place(n); if (at in seats) throw new FuseError('unsupported', `One shape has both ${seats[at]} and ${n}, and a stage has four places for lists of a game's own. Take off the one its surface does not read.`); seats[at] = n; const size = a.itemSize, st = a.data?.array ? a.data.stride * a.data.array.BYTES_PER_ELEMENT : 0, off = a.data?.array ? a.offset * a.data.array.BYTES_PER_ELEMENT : 0; gl.bindBuffer(gl.ARRAY_BUFFER, b.b); if (n === 'instanceMatrix') for (let k = 0; k < 4; k++) { gl.enableVertexAttribArray(at + k); gl.vertexAttribPointer(at + k, 4, gl.FLOAT, false, 64, k * 16); gl.vertexAttribDivisor(at + k, 1); } else { gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, b.type, !!a.normalized, st, off); if (n === 'instanceColor') gl.vertexAttribDivisor(at, 1); } } if (I) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, I.b); gl.bindVertexArray(null);
      const now = [...L.map(x => x[1]), I && G.index].filter(Boolean).map(a => a.data?.array ? a.data : a); for (const d of q.had || []) if (!now.includes(d)) { const b = this.geos.get(d); if (b) { this.e.g.free(b.b); this.geos.delete(d); } } q.had = now; } // a list that was swapped for another is given back
    q.index = I; q.total = I ? I.count : A.position.count; return q;
  }
  wires(o, q) { // each side of each triangle once, for Wireframe
    const { gl } = this, G = o.geometry; if (q.wire && q.wireKey === q.key) return q.wire; const I = G.index?.array, n = I ? I.length : G.attributes.position.count, seen = new Set, out = []; if (I && !I.length) return null; for (let i = 0; i + 2 < n; i += 3) { const t = I ? [I[i], I[i + 1], I[i + 2]] : [i, i + 1, i + 2]; for (let k = 0; k < 3; k++) { const a = Math.min(t[k], t[(k + 1) % 3]), b = Math.max(t[k], t[(k + 1) % 3]), key = a * 67108864 + b; if (!seen.has(key)) { seen.add(key); out.push(a, b); } } } gl.bindVertexArray(null); if (q.wire) this.e.g.free(q.wire.b); const b = this.e.g.hold('Buffer', gl.createBuffer(), out.length * 4); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(out), gl.STATIC_DRAW); q.wireKey = q.key; return q.wire = { b, n: out.length };
  }
  bones(o) { // where every joint is, once a frame for each skeleton
    const { gl } = this, S = o.skeleton; let q = this.poses.get(S); const n = S.bones.length; if (!q) { gl.activeTexture(gl.TEXTURE0 + FILLING); q = { d: new Float32Array(n * 16), tex: this.e.g.tex2(n * 4, 1, gl.RGBA32F, gl.RGBA, gl.FLOAT, null), at: -1 }; this.poses.set(S, q); }
    if (q.at !== this.frame) { q.at = this.frame; for (let i = 0; i < n; i++) mulInto(q.d, i * 16, S.bones[i].matrixWorld.elements, S.boneInverses[i].elements); gl.activeTexture(gl.TEXTURE0 + FILLING); gl.bindTexture(gl.TEXTURE_2D, q.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n * 4, 1, gl.RGBA, gl.FLOAT, q.d); } return q.tex;
  }
  morphs(G) { const { gl } = this, S = this.shifts ||= new WeakMap; let q = S.get(G); if (q && q.of === this.progs) return q.tex; const P = G.morphAttributes.position, N = G.morphAttributes.normal, n = G.attributes.position.count, T = P.length, H = Math.ceil(n * T * 2 / 1024), d = new Float32Array(H * 4096), rel = G.morphTargetsRelative !== false; for (let t = 0; t < T; t++) for (const [s, L, base] of [[0, P, G.attributes.position], [1, N, G.attributes.normal]]) if (L?.[t]) for (let i = 0; i < n; i++) { const o = ((t * 2 + s) * n + i) * 4; d[o] = L[t].getX(i) - (rel ? 0 : base.getX(i)); d[o + 1] = L[t].getY(i) - (rel ? 0 : base.getY(i)); d[o + 2] = L[t].getZ(i) - (rel ? 0 : base.getZ(i)); } gl.activeTexture(gl.TEXTURE0 + FILLING); q = { of: this.progs, tex: this.e.g.tex2(1024, H, gl.RGBA32F, gl.RGBA, gl.FLOAT, d) }; S.set(G, q); return q.tex; }

  // ---- programs
  keyOf(o, m, pass) {
    const G = o.geometry, k = m.look, a = pass === 'shade'; let d = pass === 'ink' ? '#define INK\n' : '';
    if (m.map) d += '#define USE_MAP\n'; if (m.vertexColors && G.attributes.color) d += '#define USE_COLOR\n'; if (o.instanceColor) d += '#define USE_ICOLOR\n'; if (m.vertexColors || o.instanceColor) d += '#define ANY_COLOR\n'; if (m.alphaTest > 0) d += '#define USE_ALPHATEST\n'; d += `#define MAP_UV ${m.map?.channel ? 'uv1' : 'uv'}\n`;
    if (o.isSkinnedMesh) d += '#define USE_SKINNING\n'; if (o.isInstancedMesh) d += '#define USE_INSTANCING\n'; if (o.isPoints) d += '#define POINTS\n'; const T = G.morphAttributes?.position?.length; if (T && o.morphTargetInfluences) d += `#define MORPH ${T}\n`;
    if (a) { d += `#define NORMAL_K ${k?.normalK || '1.'}\n#define TURN ${m.side === 2 ? 'face' : m.side === 1 ? '-1.' : '1.'}\n`; if (!m.isMeshStandardMaterial) d += '#define BASIC\n'; else for (const n of ['roughnessMap', 'metalnessMap', 'normalMap', 'emissiveMap', 'aoMap', 'bumpMap']) if (m[n]) d += `#define USE_${n.toUpperCase()}\n`; if (m.alphaToCoverage) d += '#define USE_A2C\n'; else if (!m.transparent) d += '#define OPAQUE\n'; if (m.fog !== false) d += '#define USE_FOG\n'; }
    return pass + (k ? k.key : '') + d; // look.key names the lines a game has added
  }
  program(o, m, pass, wait = true) {
    const own = m.progs ||= {}, tag = pass + (o.isSkinnedMesh ? 's' : '') + (o.isInstancedMesh ? 'i' : '') + (o.instanceColor ? 'c' : '') + (o.morphTargetInfluences ? 'm' + (o.geometry.morphAttributes?.position?.length | 0) : '') + (m.vertexColors && o.geometry.attributes.color ? 'v' : '') + (o.isPoints ? 'p' : ''), was = own[tag]; if (was && was.of === this.progs && was.v === m.version && was.t === m.transparent && was.a === m.alphaTest > 0 && was.mp === m.map && was.k === (m.look && m.look.key)) return was.p;
    const key = this.keyOf(o, m, pass); let p = this.progs.get(key); if (!p) { const defs = key.slice(key.indexOf('#define')), k = m.look || {}; const vs = STAGE_VS({ defs }, k), fs = STAGE_FS({ defs }, k, pass), src = vs + fs; /* two surfaces that come to the same lines share one program */ const same = this.progs.same ||= new Map; p = same.get(src); if (!p) { p = this.build(vs, fs); p.key = key; same.set(src, p); } this.progs.set(key, p); } own[tag] = { p, of: this.progs, v: m.version, t: m.transparent, a: m.alphaTest > 0, mp: m.map, k: m.look && m.look.key }; void wait; return p;
  }
  build(vs, fs) { const { gl } = this, p = gl.createProgram(), sh = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([t, s]) => { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); return h; }); PLACES.forEach((n, i) => n && gl.bindAttribLocation(p, i, n)); const own = [...vs.matchAll(/\bin\s+(?:(?:high|medium|low)p\s+)?(?:vec[234]|float)\s+([\w,\s]+);/g)].flatMap(m => m[1].split(',').map(n => n.trim())).filter(n => !PLACES.includes(n)); this.seat(own); for (const n of own) gl.bindAttribLocation(p, this.place(n), n); gl.linkProgram(p); return { p, sh, fs, u: null }; }
  done(q) { const x = this.e.g.par; return !!q.u || (x ? !!this.gl.getProgramParameter(q.p, x.COMPLETION_STATUS_KHR) : true); }
  use(q) {
    const { gl } = this; if (!q.u) { if (!gl.getProgramParameter(q.p, gl.LINK_STATUS)) { if (gl.isContextLost()) throw new FuseError('context-lost', 'The graphics card stopped responding.'); const log = q.sh.map(h => gl.getShaderInfoLog(h)).join('\n') + (gl.getProgramInfoLog(q.p) || ''), at = /0:(\d+)/.exec(log); throw new FuseError('unsupported', `A stage surface (${(q.key || '').slice(0, 60)}) did not compile: ${log.slice(0, 1200)}${at ? '\n> ' + q.fs.split('\n').slice(Math.max(0, at[1] - 2), +at[1] + 1).join('\n> ').slice(0, 900) : ''}`); } q.sh.forEach(h => gl.deleteShader(h)); q.u = []; let unit = 0; gl.useProgram(q.p); const S = { [gl.SAMPLER_2D]: gl.TEXTURE_2D, [gl.SAMPLER_3D]: gl.TEXTURE_3D, [gl.SAMPLER_2D_ARRAY]: gl.TEXTURE_2D_ARRAY, [gl.SAMPLER_2D_SHADOW]: gl.TEXTURE_2D, [gl.SAMPLER_2D_ARRAY_SHADOW]: gl.TEXTURE_2D_ARRAY };
      for (let i = 0, n = gl.getProgramParameter(q.p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(q.p, i), l = gl.getUniformLocation(q.p, a.name), u = { name: a.name.replace('[0]', ''), l, t: a.type, n: a.size, unit: -1, kind: S[a.type] }; if (u.kind) { u.unit = unit++; gl.uniform1i(l, u.unit); } q.u.push(u); q.u[u.name] = u; } }
    else gl.useProgram(q.p); return q;
  }
  blank(u) { const { gl } = this, g = this.e.g; if (u.t === gl.SAMPLER_2D_SHADOW) { if (!this.none) { const t = this.none = this.depthPic(1), to = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING), mask = gl.getParameter(gl.DEPTH_WRITEMASK); gl.depthMask(true); gl.bindTexture(gl.TEXTURE_2D, t); const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.deleteFramebuffer(f); gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.depthMask(mask); } return this.none; } return u.kind === gl.TEXTURE_3D ? g.none3 : u.t === gl.SAMPLER_2D_ARRAY_SHADOW ? g.noneS : u.kind === gl.TEXTURE_2D_ARRAY ? g.noneA : g.none; }
  put(u, v) {
    const { gl } = this; if (u.unit >= 0) { const p = v && (v.isTexture || v.raw || v.isDepth) ? this.picture(v) : null; const tex = p?.tex || this.blank(u); gl.activeTexture(gl.TEXTURE0 + u.unit); if (this.bound[u.unit] !== tex) { gl.bindTexture(u.kind, tex); this.bound[u.unit] = tex; } const s = p?.s || null; if (this.sam[u.unit] !== s) { gl.bindSampler(u.unit, s); this.sam[u.unit] = s; } return; }
    if (v == null) return; const F = v.elements || v; switch (u.t) {
      case gl.FLOAT: if (u.n > 1) gl.uniform1fv(u.l, v); else if (u.was !== v) { gl.uniform1f(u.l, v); u.was = v; } break; case gl.INT: case gl.BOOL: if (u.was !== v) { gl.uniform1i(u.l, v); u.was = v; } break;
      case gl.FLOAT_VEC2: if (v.x !== undefined) gl.uniform2f(u.l, v.x, v.y); else gl.uniform2fv(u.l, this.list(v, 2)); break; case gl.FLOAT_VEC3: if (v.x !== undefined) gl.uniform3f(u.l, v.x, v.y, v.z); else if (v.r !== undefined) gl.uniform3f(u.l, v.r, v.g, v.b); else gl.uniform3fv(u.l, this.list(v, 3)); break; case gl.FLOAT_VEC4: if (v.x !== undefined) gl.uniform4f(u.l, v.x, v.y, v.z, v.w); else gl.uniform4fv(u.l, this.list(v, 4)); break;
      case gl.FLOAT_MAT3: gl.uniformMatrix3fv(u.l, false, F); break; case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.l, false, F); break; }
  }
  list(v, n) { if (typeof v[0] === 'number') return v; const o = v.flat32 ||= new Float32Array(v.length * n); v.forEach((q, i) => { o[i * n] = q.x; o[i * n + 1] = q.y; if (n > 2) o[i * n + 2] = q.z; if (n > 3) o[i * n + 3] = q.w; }); return o; }

  // ---- what is there to draw
  // eye: { VP }. out: lists of [thing, material, first, count, distance]
  collect(root, eye, want) {
    const solid = [], clear = [], see = edgesOf(eye.VP), lo = [0, 0, 0], hi = [0, 0, 0], VP = eye.VP; const walk = o => {
      if (!o.visible) return; const m = o.material; if (m && o.geometry && (o.isMesh || o.isPoints || o.isLine) && !(want && !want(o)) && o.count !== 0) { const G = o.geometry; let ok = true; if (o.frustumCulled !== false && !o.isSkinnedMesh) { if (o.isInstancedMesh) { if (!o.boundingSphere) o.computeBoundingSphere(); } else if (!G.boundingSphere) G.computeBoundingSphere(); const s = o.isInstancedMesh ? o.boundingSphere : G.boundingSphere, e = o.matrixWorld.elements, c = s.center, x = e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12], y = e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13], z = e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14], r = s.radius * Math.sqrt(Math.max(e[0] * e[0] + e[1] * e[1] + e[2] * e[2], e[4] * e[4] + e[5] * e[5] + e[6] * e[6], e[8] * e[8] + e[9] * e[9] + e[10] * e[10])); lo[0] = x - r; hi[0] = x + r; lo[1] = y - r; hi[1] = y + r; lo[2] = z - r; hi[2] = z + r; ok = see(lo, hi); }
        if (ok) { const e = o.matrixWorld.elements, d = VP[3] * e[12] + VP[7] * e[13] + VP[11] * e[14] + VP[15], put = (mt, a, n) => { if (mt && mt.visible !== false) (mt.transparent ? clear : solid).push({ o, m: mt, a, n, d }); }; if (Array.isArray(m)) for (const q of G.groups) put(m[q.materialIndex || 0], q.start, q.count); else put(m, 0, -1); } }
      for (const c of o.children) walk(c); }; walk(root); const turn = (a, b) => (a.o.renderOrder || 0) - (b.o.renderOrder || 0); solid.sort((a, b) => turn(a, b) || (a.m.id || 0) - (b.m.id || 0) || a.d - b.d); clear.sort((a, b) => turn(a, b) || b.d - a.d); return { solid, clear };
  }
  begin() { this.bound = []; this.sam = []; }
  end() { const { gl } = this; for (let i = 0; i < this.sam.length; i++) if (this.sam[i]) gl.bindSampler(i, null); this.sam = []; this.bound = []; gl.bindVertexArray(null); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.POLYGON_OFFSET_FILL); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.enable(gl.DEPTH_TEST); gl.frontFace(gl.CCW); gl.activeTexture(gl.TEXTURE0); }
  // draw a list. pass: shade, geo or depth. all: what every surface is told
  run(list, pass, all, wire) {
    const { gl, tally } = this; let q = null, mat = null, side = -1, ccw = true, a2c = false, off = false, dw = true, dt = true, mix = 0;
    for (const { o, m } of list) this.program(o, m, pass === 'first' ? 'depth' : pass); // start whatever is new all together. One at a time, each would hold the page up until it was built
    for (const { o, m, a, n } of list) {
      const p = this.program(o, m, pass === 'first' ? 'depth' : pass); if (p !== q) { this.use(p); q = p; mat = null; const again = p.told === all; p.told = all; for (const u of p.u) { if (again && u.unit < 0) continue; const v = all[u.name]; if (v !== undefined) this.put(u, v); } } // numbers this program already holds are not sent twice
      const U = p.u, S = pass === 'depth' && n < 0 && !o.isInstancedMesh && (!o.morphTargetInfluences || o.geometry.light?.attributes.position.count === o.geometry.attributes.position.count) && o.geometry.light ? this.shape(o, o.geometry.light) : this.shape(o); // geometry.light: a lighter copy, for shadows only
       if (m !== mat) {
        mat = m; if (U.uDiffuse) this.put(U.uDiffuse, m.color); if (U.uOpacity) this.put(U.uOpacity, m.opacity); if (U.uCutoff) this.put(U.uCutoff, m.alphaTest); if (U.uRough) this.put(U.uRough, m.roughness ?? 1); if (U.uMetal) this.put(U.uMetal, m.metalness ?? 0); if (U.uGlow) { const c = m.emissive, k = c ? m.emissiveIntensity ?? 1 : 0; gl.uniform3f(U.uGlow.l, k && c.r * k, k && c.g * k, k && c.b * k); } if (U.uNormalK) this.put(U.uNormalK, m.normalScale || [1, 1]); if (U.uBump) this.put(U.uBump, m.bumpScale ?? 1); if (U.uOcc) this.put(U.uOcc, m.aoMapIntensity ?? 1); if (U.uEnvPower) this.put(U.uEnvPower, m.envMapIntensity ?? 1); if (U.uSize) this.put(U.uSize, m.size);
        for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'bumpMap']) if (U[k]) this.put(U[k], m[k]); if (U.uMapT) this.put(U.uMapT, lie(m.map)); if (U.uOwnT) this.put(U.uOwnT, lie(m.normalMap || m.roughnessMap || m.emissiveMap || m.bumpMap || m.metalnessMap)); const own = m.look && m.look.uniforms; if (own) for (const k in own) if (U[k]) { this.put(U[k], own[k].value); if (k in all) p.told = null; }
        const cut = pass === 'shade' && !!m.alphaToCoverage; if (cut !== a2c) { a2c = cut; cut ? gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE) : gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); } const po = !!m.polygonOffset || pass === 'depth' || pass === 'first'; if (po !== off) { off = po; po ? gl.enable(gl.POLYGON_OFFSET_FILL) : gl.disable(gl.POLYGON_OFFSET_FILL); } if (pass === 'depth' || pass === 'first') gl.polygonOffset(1.5, 2); else if (po) gl.polygonOffset(m.polygonOffsetFactor || 0, m.polygonOffsetUnits || 0);
        const w = m.depthWrite !== false || pass !== 'shade'; if (w !== dw) { dw = w; gl.depthMask(w); } const t = m.depthTest !== false; if (t !== dt) { dt = t; t ? gl.enable(gl.DEPTH_TEST) : gl.disable(gl.DEPTH_TEST); } const b = pass === 'shade' && m.transparent ? m.blending === 2 ? 2 : 1 : 0; if (b !== mix) { mix = b; if (!b) gl.disable(gl.BLEND); else { gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFuncSeparate(gl.SRC_ALPHA, b === 2 ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); } }
      }
      const e = o.matrixWorld.elements, flip = e[0] * (e[5] * e[10] - e[9] * e[6]) - e[4] * (e[1] * e[10] - e[9] * e[2]) + e[8] * (e[1] * e[6] - e[5] * e[2]) < 0, sd = pass === 'depth' ? 2 : pass === 'ink' ? 1 : m.side; if (U.uFolk) gl.uniform1f(U.uFolk.l, isFolk(o) ? 1 : 0); if (sd !== side) { side = sd; if (sd === 2) gl.disable(gl.CULL_FACE); else { gl.enable(gl.CULL_FACE); gl.cullFace(sd === 1 ? gl.FRONT : gl.BACK); } } if (flip === ccw) { ccw = !flip; gl.frontFace(flip ? gl.CW : gl.CCW); }
      if (U.modelMatrix) gl.uniformMatrix4fv(U.modelMatrix.l, false, e); if (o.isSkinnedMesh) { if (U.uBones) this.put(U.uBones, { raw: 1, tex: this.bones(o), kind: gl.TEXTURE_2D }); if (U.uBind) gl.uniformMatrix4fv(U.uBind.l, false, o.bindMatrix.elements); if (U.uBindInv) gl.uniformMatrix4fv(U.uBindInv.l, false, M.inv(o.bindMode === 'attached' ? e : o.bindMatrix.elements)); }
      if (U.uMorph) { this.put(U.uMorph, { raw: 1, tex: this.morphs(o.geometry), kind: gl.TEXTURE_2D }); gl.uniform1i(U.uMorphN.l, o.geometry.attributes.position.count); gl.uniform1fv(U.uMorphK.l, o.morphTargetInfluences); }
      gl.bindVertexArray(S.vao); let from = a, count = n < 0 ? S.total : Math.min(n, S.total - a); const dr = S.geo.drawRange; if (dr) { const end = Math.min(from + count, dr.start + dr.count); from = Math.max(from, dr.start); count = end - from; } if (count <= 0) continue; const copies = o.isInstancedMesh ? o.count : 0; tally.draws++; tally.triangles += count / 3 * Math.max(1, copies);
      if (wire && o.isMesh) { const w = this.wires(o, S); if (!w) continue; gl.bindVertexArray(S.vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, w.b); if (copies) gl.drawElementsInstanced(gl.LINES, w.n, gl.UNSIGNED_INT, 0, copies); else gl.drawElements(gl.LINES, w.n, gl.UNSIGNED_INT, 0); if (S.index) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, S.index.b); continue; }
      const kind = o.isPoints ? gl.POINTS : o.isLine ? gl.LINES : gl.TRIANGLES; if (S.index) { const t = S.index.type, sz = t === gl.UNSIGNED_INT ? 4 : t === gl.UNSIGNED_SHORT ? 2 : 1; if (copies) gl.drawElementsInstanced(kind, count, t, from * sz, copies); else gl.drawElements(kind, count, t, from * sz); } else if (copies) gl.drawArraysInstanced(kind, from, count, copies); else gl.drawArrays(kind, from, count);
    }
    if (side !== 2) gl.disable(gl.CULL_FACE); if (!ccw) gl.frontFace(gl.CCW); if (a2c) gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); if (off) gl.disable(gl.POLYGON_OFFSET_FILL); if (!dw) gl.depthMask(true); if (!dt) gl.enable(gl.DEPTH_TEST); if (mix) gl.disable(gl.BLEND);
  }
  eye(cam) { const V = cam.matrixWorldInverse.elements, P = cam.projectionMatrix.elements, W = cam.matrixWorld.elements; return { V, P, W, VP: M.mul(P, V), at: [W[12], W[13], W[14]], fwd: [-W[8], -W[9], -W[10]] }; }
  told(eye, w, h, more) { // what every surface is told about this view
    const L = this.lamps, f = this.scene.fog, A = this.around, n = L.length, q = this.lampU ||= { P: new Float32Array(32), K: new Float32Array(32), E: new Float32Array(32), M: new Float32Array(128) }; L.forEach((l, i) => { q.P.set(l.at, i * 4); q.P[i * 4 + 3] = l.sun ? 0 : 1; q.K.set([l.span || 1, l.push || 0, l.power ?? 1, l.wide ?? (l.sun ? .03 : .3)], i * 4); q.E.set(l.colour, i * 4); q.E[i * 4 + 3] = l.reach || 1; if (l.VP) q.M.set(l.VP, i * 16); });
    return { uVP: eye.VP, uV: eye.V, uEye: eye.at, uFwd: eye.fwd, uRes: [w, h], uTall: h, uFog: f ? [f.color.r, f.color.g, f.color.b, 1] : [0, 0, 0, 0], uFogFar: f ? [f.near, f.far] : [0, 1], uSpec: A ? { raw: 1, tex: A.spec, kind: this.gl.TEXTURE_2D_ARRAY } : null, uSpecN: A ? 7 : 1, uLampS: this.lampT ? { raw: 1, tex: this.lampT, kind: this.gl.TEXTURE_2D_ARRAY } : null, uLampD: this.lampT ? { raw: 1, tex: this.lampT, kind: this.gl.TEXTURE_2D_ARRAY, s: this.plain() } : null, uLampN: n, uLampP: q.P, uLampK: q.K, uLampE: q.E, uLampM: q.M, uSnap: [0, 0, 0, 0], uToon: [0, 0, 0, 0], uSolid: 0, uSolidC: [.75, .75, .77, 1], uPaint: [0, 0, 0, 0], uPaintC: [0, 0, 0], uMark: [0, 0, 1, 0], uPaintS: [1, 1, 1], ...this.globals, ...more };
  }
  sky(eye) { const { gl } = this, b = this.scene.background; if (!b) return; const p = this.skyP ||= {}; if (p.of !== this.progs) { p.q = this.build(...STAGE_SKY); p.of = this.progs; } this.use(p.q); const pic = b.isTexture; this.put(p.q.u.uFlatSky, pic ? [0, 0, 0, 0] : [b.r, b.g, b.b, 1]); this.put(p.q.u.uBackP, M.inv(eye.P)); this.put(p.q.u.uCamM, eye.W); this.put(p.q.u.uSky, pic ? b : null); gl.bindVertexArray(this.e.g.vao); gl.disable(gl.CULL_FACE); gl.depthMask(false); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true); }

  // ---- things hidden behind other things. Each has a box; once the solid things are drawn the card says whether any of the box would show. A hidden thing is left out until it would.
  // set stage.cull = false to draw everything
  bounds(o) { const G = o.geometry; if (o.isInstancedMesh) { const s = o.boundingSphere, c = s.center, r = s.radius; return [[c.x - r, c.y - r, c.z - r], [c.x + r, c.y + r, c.z + r]]; } if (!G.boundingBox) G.computeBoundingBox(); const { min: a, max: b } = G.boundingBox; return [[a.x, a.y, a.z], [b.x, b.y, b.z]]; }
  unseen(lists) { // leave out what was hidden when last asked
    const H = this.hides ||= new WeakMap, t = this.turn = (this.turn | 0) + 1, { gl } = this; this.ask = []; if (this.cull === false || this.e.mode === 'wireframe') return lists; const could = new Map, A = this.main, B = this.wasAt, cut = !!B && (Math.hypot(A.at[0] - B.at[0], A.at[1] - B.at[1], A.at[2] - B.at[2]) > 2 || V3dot(A.fwd, B.fwd) < .7); this.wasAt = { at: [...A.at], fwd: [...A.fwd] }; /* cut: the eye has jumped, so what was hidden from the last place says nothing about this one */ const pick = x => { const o = x.o; let s = could.get(o); if (s === undefined) { s = null; if (o.isMesh && !o.isSkinnedMesh && !o.morphTargetInfluences && o.frustumCulled !== false && o.userData?.cull !== false && [].concat(o.material).every(m => !m || m.depthTest !== false)) { s = H.get(o); if (!s) H.set(o, s = { hid: false, at: -9, q: null, wait: false, n: (this.many = (this.many | 0) + 1) % 8 });
      if (s.at < t - 2) { s.hid = false; s.old = true; } else if (cut) { s.hid = false; s.old ||= s.wait; } s.at = t; if (s.wait && gl.getQueryParameter(s.q, gl.QUERY_RESULT_AVAILABLE)) { s.wait = false; const seen = gl.getQueryParameter(s.q, gl.QUERY_RESULT); if (!s.old) s.hid = !seen; s.old = false; } if (!s.wait && (s.hid || (t + s.n) % 8 === 0)) this.ask.push([o, s]); } could.set(o, s); } if (s?.hid) { this.tally.hidden = (this.tally.hidden | 0) + 1; return false; } return true; };
    return { solid: lists.solid.filter(pick), clear: lists.clear.filter(pick) };
  }
  askSeen(eye) {
    const { gl } = this, L = this.ask; if (!L?.length) return; this.ask = null; const p = this.boxP ||= {}; if (p.of !== this.progs) { p.q = this.build(...STAGE_BOX); p.of = this.progs; } this.use(p.q); const U = p.q.u; this.put(U.uVP, eye.VP); gl.bindVertexArray(this.e.g.vao); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(false); gl.colorMask(false, false, false, false);
    for (const [o, s] of L) { const [lo, hi] = this.bounds(o), e = o.matrixWorld.elements; let inside = true; for (let k = 0; k < 3; k++) { const z = Math.hypot(e[k * 4], e[k * 4 + 1], e[k * 4 + 2]) || 1, m = .25 / z; lo[k] -= m; hi[k] += m; } for (let r = 0; r < 3; r++) { let c = e[12 + r], w = .5; for (let k = 0; k < 3; k++) { c += e[k * 4 + r] * (lo[k] + hi[k]) / 2; w += Math.abs(e[k * 4 + r]) * (hi[k] - lo[k]) / 2; } if (Math.abs(eye.at[r] - c) > w) inside = false; } if (inside) { s.hid = false; continue; }
      s.q ||= gl.createQuery(); gl.uniformMatrix4fv(U.uM.l, false, e); gl.uniform3fv(U.uLo.l, lo); gl.uniform3fv(U.uHi.l, hi); gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, s.q); gl.drawArrays(gl.TRIANGLES, 0, 36); gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE); s.wait = true; }
    gl.colorMask(true, true, true, true); gl.depthMask(true);
  }
  // the lens. stage.lens = { aperture (its radius in metres), focus (metres), most (the widest blur in dots of the picture), taps }
  soften(F, cam, w, h, from = F.col) {
    const { gl } = this, g = this.e.g, L = this.lens; if (!(L?.aperture > 0) || cam.flat) return from; if (!F.softT) { F.softT = g.tex2(w, h, gl.RGBA16F, 0, 0, null, gl.LINEAR); F.soft = g.fbo([F.softT]); }
    const q = g.use('soft'), [ap, focus] = cam.dof; g.flat(F.soft, w, h); g.set(q, { uC: from, uG: F.geoT, uRes: [w, h], uSoft: [ap / focus * h / (2 * cam.hh), focus, L.most || h / 60, 0], uTaps: L.taps || 96 }); g.tri(); return F.softT;
  }

  // ---- called by drawTriangles, inside its passes
  geo(s, w, h) { const eye = this.main, own = s.own || {}; this.begin(); this.run(this.lists.solid.filter(x => !x.o.userData?.noAO && !x.m.isLineBasicMaterial), 'geo', this.told(eye, w, h, own)); this.end(); }
  shade(s, w, h) { const { gl } = this, eye = this.main, all = this.told(eye, w, h, s.own); this.begin(); if (!s.wire) { if (!all.uSolid) this.nearest(this.lists.solid, all); this.run(this.lists.solid, 'shade', all); this.inked(all); this.askSeen(eye); } if (!s.wire && !all.uSolid) this.sky(eye); if (s.wire) this.run([...this.lists.solid, ...this.lists.clear], 'shade', { ...all, uSolid: 2, uSolidC: s.wire }, true); else this.run(this.lists.clear, 'shade', all); this.end(); void gl; }
  // how far off the nearest solid thing is, before anything is lit: lamps and shadows are then only worked out for what shows. It lies a hair further back than the thing itself, so the picture is the same.
  // Worth it where light is dear and things stand in front of each other, such as a room with several lamps. Off unless stage.first = true
  nearest(list, all) { if (!this.first) return; const { gl } = this, L = list.filter(({ o, m }) => o.isMesh && !m.alphaToCoverage && !m.polygonOffset && m.depthWrite !== false && m.depthTest !== false); if (L.length < 2) return; gl.colorMask(false, false, false, false); this.run(L, 'first', all); gl.colorMask(true, true, true, true); }
  // ink round people: a copy of each a little bigger, turned inside out and drawn in ink behind it. userData.ink says who has it; by default, whatever has joints
  inked(all) { if (!(all.uPaint?.[2] > 0)) return; const L = this.lists.solid.filter(({ o, m }) => isFolk(o) && !(m.alphaTest > 0) && !m.alphaToCoverage); if (L.length) this.run(L, 'ink', all); }
  // who throws a shadow from the lamps that follow the player
  shadows() {
    const { gl } = this, g = this.e.g, L = this.lamps, S = this.shadowSize || 1024; if (!L.length) return; if (!this.lampT || this.lampS !== S) { g.free(this.lampT); this.lampT = g.shadows(S, 8); this.lampS = S; this.lampF ||= g.hold('Framebuffer', gl.createFramebuffer(), 0); }
    this.begin(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.lampF); L.forEach((l, i) => {
      const c = l.about, r = l.radius; let P, V; if (l.sun) { const W = M.look(l.at, [0, 0, 0]), t = 2 * r / S; let at = c; for (const k of [0, 4]) { const x = [W[k], W[k + 1], W[k + 2]], d = V3dot(at, x), m = Math.round(d / t) * t - d; at = [at[0] + x[0] * m, at[1] + x[1] * m, at[2] + x[2] * m]; } V = M.inv(M.look([at[0] + l.at[0] * 12, at[1] + l.at[1] * 12, at[2] + l.at[2] * 12], at)); P = M.proj(r, r, 0, 0, .05, 12 + r * 3, true); l.push = t * 1.5; l.span = .5 / r; l.reach = 12 + r * 3; }
      else { const d = Math.hypot(l.at[0] - c[0], l.at[1] - c[1], l.at[2] - c[2]), t = Math.min(1.6, r / Math.max(d, .1)); V = M.inv(M.look(l.at, c, Math.abs(l.at[0] - c[0]) + Math.abs(l.at[2] - c[2]) < .05 * d ? [0, 0, 1] : undefined)); P = M.proj(t, t, 0, 0, .12, d + r * 2.5, false); l.push = 2 * r / S * 1.8; l.span = .5 / t; l.reach = d + r * 2.5; } l.VP = M.mul(P, V);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, this.lampT, 0, i); gl.drawBuffers([gl.NONE]); gl.viewport(0, 0, S, S); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); if (!((l.dim ?? 1) > .01)) return; const eye = { VP: l.VP, V, at: l.at, fwd: [0, -1, 0] }, q = this.collect(this.scene, eye, o => o.castShadow && !o.userData?.still); this.run(q.solid.concat(q.clear.filter(x => x.m.alphaTest > 0 && !/Soft$/.test(x.m.name))), 'depth', this.told(eye, S, S)); }); this.end();
  }
  // everything put in order for one picture. Call before the engine draws
  ready(scene, cam) { if (this.lamps.length > 8) throw new FuseError('unsupported', 'A stage has room for eight lamps at a time.'); this.scene = scene; this.frame = (this.frame | 0) + 1; scene.updateMatrixWorld(); if (!cam.parent) cam.updateMatrixWorld(); if (this.frame - (this.swept | 0) > 600) { for (const [S, q] of this.poses) if (q.at < this.swept) { this.e.g.free(q.tex); this.poses.delete(S); } this.swept = this.frame; } /* joints of people who have gone */ this.tally = { draws: 0, triangles: 0 }; this.shadows(); this.main = this.eye(cam); this.lists = this.unseen(this.collect(scene, this.main)); const L = this.lens; this.e.setCamera({ matrix: this.main.W, projectionMatrix: this.main.P, near: cam.near, far: cam.far, ...(L?.aperture > 0 && { aperture: L.aperture, focus: L.focus }) }); }
  // the scene from somewhere else, into a picture a surface can wear
  letGo(target) { const q = this.targets.get(target); if (q) { this.e.g.free(q.tex, q.d, q.fb, q.mc, q.mf); this.targets.delete(target); } }
  into(target, scene, cam, hide = []) {
    const { gl } = this, g = this.e.g, { width: w, height: h } = target; let q = this.targets.get(target); if (!q || q.w !== w || q.h !== h) { this.letGo(target); target.on.add(this); const ms = g.ms; q = { w, h, tex: g.tex2(w, h, gl.RGBA16F, 0, 0, null, gl.LINEAR), d: g.rb(w, h, gl.DEPTH_COMPONENT24, ms, 4), mc: ms ? g.rb(w, h, gl.RGBA16F, ms, 8) : null }; q.fb = g.fbo([q.tex], ms ? undefined : q.d); q.mf = ms ? g.fbo([q.mc], q.d) : q.fb; this.targets.set(target, q); }
    const was = this.scene, vis = hide.map(o => o.visible); hide.forEach(o => o.visible = false); this.scene = scene; this.frame = (this.frame | 0) + 1; scene.updateMatrixWorld(); const eye = this.eye(cam); gl.bindFramebuffer(gl.FRAMEBUFFER, q.mf); gl.viewport(0, 0, w, h); const s = target.scissor; if (s) { gl.enable(gl.SCISSOR_TEST); gl.scissor(...s); } gl.disable(gl.BLEND); gl.colorMask(true, true, true, true); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.clearColor(0, 0, 0, 1); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); const L = this.collect(scene, eye), all = this.told(eye, w, h, { ...this.styleU }); this.begin(); this.run(L.solid, 'shade', all); this.sky(eye); this.run(L.clear, 'shade', all); this.end(); if (q.mf !== q.fb) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, q.mf); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, q.fb); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); } gl.disable(gl.SCISSOR_TEST); hide.forEach((o, i) => o.visible = vis[i]); this.scene = was;
  }
  depthPic(n) { const { gl } = this, g = this.e.g, t = g.hold('Texture', gl.createTexture(), n * n * 4); gl.activeTexture(gl.TEXTURE0 + FILLING); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, n, n); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); return t; }
  // a whole place as the sun sees it, kept until it is asked for again. Read with a sampler2DShadow
  sunPicture(scene, cam, n, old, want) {
    const { gl } = this, g = this.e.g, q = old && old.n === n && old.of === this.progs ? old : { n, of: this.progs, tex: this.depthPic(n), isDepth: true, kind: gl.TEXTURE_2D }; q.fb ||= g.hold('Framebuffer', gl.createFramebuffer(), 0); if (old && old !== q && old.of === this.progs) g.free(old.tex, old.fb); const was = this.scene; this.scene = scene; this.frame = (this.frame | 0) + 1; scene.updateMatrixWorld(); const eye = this.eye(cam); gl.bindFramebuffer(gl.FRAMEBUFFER, q.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, q.tex, 0); gl.drawBuffers([gl.NONE]); gl.viewport(0, 0, n, n); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); const L = this.collect(scene, eye, want); this.begin(); this.run(L.solid.concat(L.clear.filter(x => x.m.depthWrite !== false)), 'depth', this.told(eye, n, n)); this.end(); this.scene = was; return q;
  }
  // what a room full of lamps can see, a layer each: every lamp hangs at `at` and shines down, as wide as `tan`. A surface asks it whether a lamp reaches a place.
  // only: which layers to draw again. want: which things count. Gives { raw, tex, kind, at (one mat4 after another) }, to hand to a sampler2DArrayShadow
  lampPictures(scene, lamps, { size = 1024, count = lamps.length, old = null, only = null, want } = {}) {
    const { gl } = this, g = this.e.g; let q = old; if (!q || q.size !== size || q.count !== count || q.of !== this.progs) { if (q && q.of === this.progs) g.free(q.tex, q.fb); q = { raw: 1, kind: gl.TEXTURE_2D_ARRAY, size, count, of: this.progs, tex: g.shadows(size, count), fb: g.hold('Framebuffer', gl.createFramebuffer(), 0), at: new Float32Array(16 * count) }; only = null; }
    const was = this.scene; this.scene = scene; this.frame = (this.frame | 0) + 1; if (!only) scene.updateMatrixWorld(); this.begin(); gl.bindFramebuffer(gl.FRAMEBUFFER, q.fb); gl.drawBuffers([gl.NONE]); gl.viewport(0, 0, size, size); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.clearDepth(1);
    for (const i of only || lamps.keys()) { const l = lamps[i]; if (!l) continue; const t = l.tan || 2.2, V = M.inv(M.look(l.at, [l.at[0], l.at[1] - 1, l.at[2]], [0, 0, 1])), VP = M.mul(M.proj(t, t, 0, 0, l.near || .3, l.far || 30, false), V); q.at.set(VP, i * 16); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, q.tex, 0, i); gl.clear(gl.DEPTH_BUFFER_BIT); const eye = { VP, V, at: l.at, fwd: [0, -1, 0] }, L = this.collect(scene, eye, want); this.run(L.solid.concat(L.clear.filter(x => x.m.alphaTest > 0)), 'depth', this.told(eye, size, size)); }
    this.end(); this.scene = was; return q;
  }
  // what shiny things reflect: the scene looked at all round from one spot, and blurred step by step
  lookAround(scene, at, cam, hide = []) {
    const { gl } = this, g = this.e.g, N = 128, faces = g.arr(N, N, 6, gl.RGBA16F, 1, gl.LINEAR), d = g.rb(N, N, gl.DEPTH_COMPONENT24, 0, 4), fb = g.hold('Framebuffer', gl.createFramebuffer(), 0), vis = hide.map(o => o.visible), was = this.scene; hide.forEach(o => o.visible = false); this.scene = scene; this.frame = (this.frame | 0) + 1; scene.updateMatrixWorld();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    FACES.forEach(([f, up], i) => { const W = M.look(at, [at[0] + f[0], at[1] + f[1], at[2] + f[2]], up), P = M.proj(1, 1, 0, 0, cam.near, cam.far, false), V = M.inv(W), eye = { V, P, W, VP: M.mul(P, V), at, fwd: f }; gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, faces, 0, i); gl.drawBuffers([gl.COLOR_ATTACHMENT0]); gl.viewport(0, 0, N, N); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.clearColor(0, 0, 0, 1); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); const L = this.collect(scene, eye), all = this.told(eye, N, N, { uSnap: [0, 0, 0, 0] }); this.begin(); this.run(L.solid, 'shade', all); this.sky(eye); this.run(L.clear, 'shade', all); this.end(); });
    const lv = 10, env = g.tex2(512, 256, gl.RGBA16F, 0, 0, null, gl.LINEAR, lv), ef = g.fbo([env]); gl.bindTexture(gl.TEXTURE_2D, env); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); const R = this.roundP ||= {}; if (R.of !== this.progs) { R.q = this.build(...STAGE_ROUND); R.of = this.progs; } g.flat(ef, 512, 256); this.begin(); this.use(R.q); this.put(R.q.u.uFaces, { raw: 1, tex: faces, kind: gl.TEXTURE_2D_ARRAY }); g.tri(); this.end(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, env); gl.generateMipmap(gl.TEXTURE_2D);
    const spec = g.arr(256, 128, 7, gl.RGBA16F, 1, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); const sf = g.hold('Framebuffer', gl.createFramebuffer(), 0); for (let i = 0; i < 7; i++) { g.flat(sf, 256, 128); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, spec, 0, i); const q = g.use('spec'); g.set(q, { uEnv: env, uRough: Math.pow(i / 6, 2), uTop: lv - 1, uN: [512, 256] }); g.tri(); }
    g.free(faces, d, fb, env, ef, sf, this.around?.spec); this.around = { spec }; hide.forEach((o, i) => o.visible = vis[i]); this.scene = was;
  }
  // build every program a scene needs with the page left free
  async prepare(root, told) { const all = [], k = this.e.options?.stylised, hull = k?.style === 'cel' && k.cel.hull > 0; root.traverse(o => { if (!o.material || !o.geometry || !(o.isMesh || o.isPoints || o.isLine)) return; for (const m of [].concat(o.material)) { all.push(this.program(o, m, 'shade')); if (!m.transparent) all.push(this.program(o, m, 'geo')); all.push(this.program(o, m, 'depth')); if (hull && isFolk(o) && !m.transparent) all.push(this.program(o, m, 'ink')); } }); const list = [...new Set(all)]; let left = list, was = -1; for (let i = 0; i < 2400; i++) { left = left.filter(p => !this.done(p)); if (left.length !== was) told?.(1 - (was = left.length) / Math.max(1, list.length)); if (!left.length) break; await new Promise(r => setTimeout(r, 25)); } } // told: how far along it is, 0 to 1
}
const isFolk = o => o.userData?.ink ?? !!o.isSkinnedMesh;
const V3dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mulInto = (o, at, a, b) => { for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[at + c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; };
const SAME3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
const lie = t => { if (!t || !t.repeat) return SAME3; const c = Math.cos(t.rotation), s = Math.sin(t.rotation), sx = t.repeat.x, sy = t.repeat.y, cx = t.center.x, cy = t.center.y; if (!t.rotation && sx === 1 && sy === 1 && !t.offset.x && !t.offset.y) return SAME3; return [sx * c, -sy * s, 0, sx * s, sy * c, 0, -sx * (c * cx + s * cy) + cx + t.offset.x, -sy * (-s * cx + c * cy) + cy + t.offset.y, 1]; };

Object.assign(Engine.prototype, {
  // the stage of this engine, made the first time it is asked for
  getStage() { this.check(); if (!this.stage) { this.stage = new Stage(this); this.on('restored', () => this.stage.reset()); } return this.stage; },
  // draw what is there now, at once: for a game with a loop of its own. False while the programs it needs are still being built
  drawNow() {
    if (this.lost || this.dead || this.busy || !this.flat) return false; this.arrange(); this.sendRows(); const s = this.now(); if (s.mode === 'rendered') s.mode = 'preview'; const o = s.options, c = this.canvas, styl = ![null, 'cel'].includes(styleFor(s.mode, o)), cell = this.cellNow(s.mode), big = styl || cell > 1, k = o.resolution * this.scaleNow(performance.now(), true), w = big ? Math.ceil(c.width / cell) : Math.max(8, Math.round(c.width * k)), h = big ? Math.ceil(c.height / cell) : Math.max(8, Math.round(c.height * k)); this.live ||= {}; if (!this.g.all(this.drawsWith(s.mode, s))) return false;
    const F = this.live.F = this.liveSet(w, h, styl ? 0 : this.g.ms); this.drawTriangles(F, s, 0); this.present(F.accT, big ? [c.width / cell / w, c.height / cell / h] : [1, 1], big, [w, h]); return true;
  },
  // what the stage's surfaces are told in each mode
  stageSet(s, own, w, h) { const o = s.options, m = s.mode; this.stage.styleU = own?.draw || {}; return { wire: m === 'wireframe' ? [.86, .9, .95, 0] : null, own: { ...(own?.draw || {}), uSolid: m === 'solid' ? { studio: 1, clay: 2, metal: 3 }[o.solid.light] || 1 : 0, uSolidC: [...(o.solid.single || [.75, .75, .77]), o.solid.colour === 'single' ? 0 : 1] } }; }
});
FuseEngine.StageTarget = StageTarget;
FuseEngine.simplify = simplify;

// A tube driven by a moving backbone. Keep the same number of corners as the path grows.
// Points are [x,y,z,radius] in mesh space. Each extra ring folds into the tip.
FuseEngine.flexTube = function flexTube(rings, sides = 12) {
  if (!Number.isInteger(rings) || rings < 2 || rings > 1024 || !Number.isInteger(sides) || sides < 3 || sides > 64) throw new RangeError('Invalid tube resolution');
  const positions = new Float32Array((rings - 1) * sides * 18), normals = new Float32Array(positions.length);
  const rows = new Float32Array(rings * sides * 6);
  const cs = Array.from({length:sides}, (_,j) => [Math.cos(j*2*Math.PI/sides),Math.sin(j*2*Math.PI/sides)]);
  const unit = (x,y,z) => { const n=Math.hypot(x,y,z); return n>1e-8 ? [x/n,y/n,z/n] : null; };
  const cross = ([x,y,z],[a,b,c]) => unit(y*c-z*b,z*a-x*c,x*b-y*a);
  function update(path) {
    if (!Array.isArray(path) || path.length < 2 || path.length > rings || path.some(p=>!p || p.length!==4 || !p.every(Number.isFinite) || p[3]<0)) throw new TypeError('Expected a list of points with radii');
    let right=[1,0,0], tangent=[0,0,1];
    for(let i=0;i<rings;i++){
      const n=Math.min(i,path.length-1), p=path[n], a=path[Math.max(0,n-1)], b=path[Math.min(n+1,path.length-1)];
      tangent=unit(b[0]-a[0],b[1]-a[1],b[2]-a[2]) || tangent;
      const up=cross(tangent,right) || cross(tangent,[0,1,0]) || cross(tangent,[0,0,1]);
      right=cross(up,tangent);
      for(let j=0;j<sides;j++){
        const at=(i*sides+j)*6;
        for(let k=0;k<3;k++){
          const normal=right[k]*cs[j][0]+up[k]*cs[j][1];
          rows[at+k]=p[k]+normal*p[3]; rows[at+3+k]=normal;
        }
      }
    }
    let offset=0;
    function emit(i){for(let k=0;k<3;k++){positions[offset]=rows[i*6+k]; normals[offset++]=rows[i*6+3+k];}}
    for(let i=0;i<rings-1;i++)for(let j=0;j<sides;j++){
      const a=i*sides+j,b=i*sides+(j+1)%sides;
      emit(a);emit(b);emit(b+sides);emit(a);emit(b+sides);emit(a+sides);
    }
    return {positions,normals};
  }
  return {update};
};

FuseEngine.plants = (() => {
// Metres, +Y up. Material slots stay in the caller's palette.
function plantParts({form='mushroom',seed=1,height=2,spread=1,lean=.23,segments=12,spots=7,variant=0}={}){
 const {sin,cos,PI}=Math,parts=[],type=variant,h=height/2
 if(!['flower','mushroom'].includes(form)||![seed,variant,segments,spots].every(Number.isSafeInteger)||segments<5||segments>64||variant<0||variant>4||spots<0||spots>48||![height,spread,lean].every(Number.isFinite)||height<=0||spread<=0)throw RangeError('Invalid plant recipe')
   const R=spread*[1.09,.66,1.17,.84,.91][type],H=[.79,1.23,.31,.58,.98][type],Y=[1.32,1.14,1.62,1.17,1.35][type]
   const bend=lean*sin(seed*7),n=segments
   function lathe(target,profile){
    const points=[],faces=[]
    for(const [j,[rad,height,flute=0]] of profile.entries())for(let k=0;k<n;k++){
     const a=2*PI*k/n,radius=rad*(1+flute*cos(a*5))
     points.push([h*(radius*cos(a)+bend*Math.min(1,height/Y)),h*(height+.07*flute*sin(a*3)),h*radius*sin(a)])
     if(j){const a=j*n+k,b=j*n+(k+1)%n;faces.push([a-n,a,b,b-n])}
    }
    parts.push({slot:target,v:points,f:faces})
   }
   if(form==='flower'){
    lathe(5,[[.12,-.14],[.055,Y]])
    lathe(6,[[.05,Y-.1],[R,Y+.15,.31],[.025,Y+.23]])
    return parts
   }
   lathe(5,[[.26,-.34],[.18,Y*.34],[.105,Y*.74],[.27,Y+.02]])
   lathe(6,[[.15,Y-.05],[R*.65,Y-.105],[R,Y]])
   lathe(type,[[R,Y,type===2?.16:0],[R*(type===1?.56:.92),Y+H*.46,type===2?.2:.025],[R*.54,Y+H*.84],[.012,Y+H]])
   if(type===3||type===4)lathe(type,[[.12,.67],[R*.63,.74],[.14,.92]])
   if(type===0||type===4)for(let j=0;j<spots;j++){
    const a=j*PI*2/spots,q=.093+.03*cos(3*j),x=bend+R*.74*cos(a),z=R*.74*sin(a),y=Y+H*.645
    const v=[[0,q,0],[q,0,0],[0,0,q],[-q,0,0],[0,0,-q],[0,-q,0]]
    parts.push({slot:5,v:v.map(([u,v,w])=>[(x+u)*h,(y+v)*h,(z+w)*h]),f:[[0,2,1],[0,3,2],[0,4,3],[0,1,4],[5,1,2],[5,2,3],[5,3,4],[5,4,1]]})
   }
   if(type===1||type===2)lathe(6,[[R*.83,Y+.09],[R*.94,Y+.125]])
 return parts
}
// Sink one rooted layer and grow its replacement. Reversing progress retraces the path.
function plantTransition(progress){
 const ramp=x=>{const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t)}
 return [1-ramp(progress/.64),ramp((progress-.36)/.64)]
}
function plantPair(treeGrow,tree,plant){
 if(typeof treeGrow!=='function')throw TypeError('Provide a tree grower')
 const source=treeGrow(tree)
 return {tree:source,alternate:plantParts({height:source.recipe.height,seed:source.recipe.seed,...plant})}
}
return {plantParts,plantTransition,plantPair};})();

if (typeof module !== 'undefined' && module.exports) module.exports = FuseEngine; else root.FuseEngine = FuseEngine;
})(typeof globalThis !== 'undefined' ? globalThis : this);
