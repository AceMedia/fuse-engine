// Fuse Engine 0.9.0. Draws 3D models in a browser with WebGL2. MIT licence, (c) AceMedia. https://fuse.acemedia.ninja
// One tag for a page: the library and the <fuse-viewer> element.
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
const MATERIAL = () => ({ name: '', colour: [1, 1, 1, 1], metallic: 0, roughness: .5, emission: [0, 0, 0], normalScale: 1, occlusion: 1, alphaMode: 'OPAQUE', alphaCutoff: .5, doubleSided: false, index: 0, atlas: false, objectNormals: false, transmission: 0, ior: 1.5, thin: false, clearcoat: 0, sheen: [0, 0, 0], sheenRoughness: 0, subsurface: 0, clearcoatRoughness: .03, specular: 1, specularColour: [1, 1, 1], attenuation: [1, 1, 1], attenuationDistance: 0, unlit: false, tex: {} });
const blank = (name, format) => ({ name, format, materials: [], pictures: [], meshes: [], nodes: [], roots: [], skins: [], animations: [], warnings: [], lightScale: 1 });
const CT = { 5120: [Int8Array, 127], 5121: [Uint8Array, 255], 5122: [Int16Array, 32767], 5123: [Uint16Array, 65535], 5125: [Uint32Array, 4294967295], 5126: [Float32Array, 1] }, NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const PLAIN = p => ({ picture: p, wrapS: 0, wrapT: 0, nearest: false, uv: 0, offset: [0, 0], scale: [1, 1], rotation: 0 });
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
  const KNOWN = ['transmission', 'ior', 'volume', 'clearcoat', 'emissive_strength', 'specular', 'unlit', 'sheen', 'pbrSpecularGlossiness'].map(k => 'KHR_materials_' + k).concat('KHR_texture_transform', 'KHR_mesh_quantization', 'KHR_lights_punctual', 'EXT_texture_webp', 'EXT_meshopt_compression', 'KHR_meshopt_compression');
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
    if (vol) { o.attenuation = vol.attenuationColor || [1, 1, 1]; o.attenuationDistance = vol.attenuationDistance || 0; } o.thin = o.transmission > 0 && (opt.solidGlass != null ? !opt.solidGlass : !(vol && vol.thicknessFactor > 0) && !blender);
    if (sg) { o.colour = sg.diffuseFactor || [1, 1, 1, 1]; o.metallic = 0; o.roughness = 1 - (sg.glossinessFactor ?? 1); o.specularColour = sg.specularFactor || [1, 1, 1]; o.tex.colour = texOf(sg.diffuseTexture); out.warnings.push(`${o.name}: old shiny-material format, shown approximately`); }
    const v = volumeOf(own.volume); if (v) return { ...volumeMaterial(v, o.name), index: o.index };
    for (const k in o.tex) if (k !== 'occlusion' && o.tex[k] && o.tex[k].uv) { out.warnings.push(`${o.name}: the second texture layout is only used for occlusion`); break; } return o;
  });
  // meshes
  let skipped = 0;
  out.meshes = G('meshes').map((m, i) => ({ name: m.name || `Mesh ${i + 1}`, weights: m.weights || null, prims: m.primitives.map(p => {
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
  out.animations = G('animations').map((a, i) => { let end = 0; const tracks = a.channels.filter(c => c.target.node != null && ['translation', 'rotation', 'scale', 'weights'].includes(c.target.path)).map(c => { const s = a.samplers[c.sampler], time = acc(s.input); end = Math.max(end, time[time.length - 1] || 0); return { node: c.target.node, path: c.target.path, time, value: acc(s.output), how: s.interpolation || 'LINEAR' }; }); return { name: a.name || `Animation ${i + 1}`, seconds: end, tracks }; }).filter(a => a.tracks.length);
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
const simple = (name, format, parts, materials) => { const o = blank(name, format); o.materials = materials; o.meshes = parts.map((p, i) => ({ name: p.name || `Mesh ${i + 1}`, weights: null, prims: [{ pos: p.pos, nrm: p.nrm || null, tan: null, uv: p.uv || null, uv1: null, col: p.col || null, joints: null, weights: null, idx: p.idx, material: p.material ?? -1, targets: [] }] })); o.nodes = parts.map((p, i) => ({ name: o.meshes[i].name, children: [], parent: -1, t: [0, 0, 0], r: [0, 0, 0, 1], s: [1, 1, 1], part: partOf(p), m: p.matrix ? [...p.matrix] : null, mesh: i, skin: -1, w: null, light: null, camera: null })); o.roots = parts.map((_, i) => i); return o; };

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
function loadScene(s, opt) {
  if (!(s.meshes && s.meshes.length) && !(s.volumes && s.volumes.length)) throw bad('There is nothing in this scene.'); s = { ...s, meshes: s.meshes || [] };
  const mats = (s.materials || []).map((m, i) => { const o = { ...MATERIAL(), name: `Material ${i + 1}`, ...m, tex: m.tex || {} }; o.colour = [...o.colour]; if (o.colour.length < 4) o.colour.push(1); const v = volumeOf(m.volume); return v ? { ...volumeMaterial(v, o.name), index: o.index } : o; });
  const o = simple(opt.name || s.name || 'scene', 'scene', s.meshes.map(m => { const n = m.positions.length / 3, c = m.colours; let col = null; if (c) { const w = c.length / n; col = new Float32Array(n * 4).fill(1); for (let i = 0; i < n; i++) for (let j = 0; j < w; j++) col[i * 4 + j] = c[i * w + j]; } return { name: m.name, pos: Float32Array.from(m.positions), nrm: m.normals && Float32Array.from(m.normals), uv: m.uvs && Float32Array.from(m.uvs), col, idx: m.indices ? Uint32Array.from(m.indices) : Uint32Array.from({ length: n }, (_, k) => k), material: m.material ?? 0, matrix: m.matrix, holdout: m.holdout, shadowCatcher: m.shadowCatcher }; }), mats);
  for (const q of s.volumes || []) { const i = o.nodes.push({ name: q.name || 'Smoke', children: [], parent: -1, t: [0, 0, 0], r: [0, 0, 0, 1], s: [1, 1, 1], m: null, mesh: -1, skin: -1, w: null, light: null, camera: null }) - 1; o.roots.push(i); addGrid(o, i, q, q.data, q.emissionData); }
  o.view = s.view || null; o.detail = s.detail || 0; o.pictures = s.pictures || []; o.animations = s.animations || []; if (s.nodes) { o.nodes = s.nodes.map((n, i) => ({ name: `Node ${i + 1}`, children: [], parent: -1, t: [0, 0, 0], r: [0, 0, 0, 1], s: [1, 1, 1], m: null, mesh: -1, skin: -1, w: null, light: null, camera: null, ...n })); o.nodes.forEach((n, i) => n.children.forEach(c => o.nodes[c].parent = i)); o.roots = o.nodes.map((n, i) => i).filter(i => o.nodes[i].parent < 0); } return o;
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

class Flat {
  constructor(model) {
    this.model = model; const mats = this.materials = model.materials.slice(), items = this.items = []; let nv = 0, ni = 0, fallback = -1;
    const visit = i => { const n = model.nodes[i]; if (!n || n.seen) return; n.seen = true; if (n.mesh >= 0 && model.meshes[n.mesh]) for (let p of model.meshes[n.mesh].prims) {
      if (!p.nrm) { const f = p.joints || p.targets.length ? { ...p, nrm: normalsFor(p.pos, p.idx) } : { ...facet(p), from: p.idx, given: p.pos.length / 3 }; Object.assign(p, f); } if (p.material < 0 || !mats[p.material]) { if (fallback < 0) { fallback = mats.length; mats.push({ ...MATERIAL(), name: 'Plain', colour: [.8, .8, .8, 1] }); } p.material = fallback; }
      if (p.uv && !p.tan && mats[p.material].tex.normal && !mats[p.material].objectNormals) p.tan = tangentsFor(p); const q = mats[p.material]; items.push({ node: i, prim: p, count: p.idx.length, material: p.material, object: items.length, name: n.name, clear: q.alphaMode === 'BLEND' || q.transmission > 0 }); } n.children.forEach(visit); };
    // each volume used gets a row in the volume table, and so a bit that says a ray is inside it
    model.nodes.forEach(n => n.seen = false); model.roots.forEach(visit); this.volumes = []; for (const it of items) { const q = mats[it.material]; if (!q.volume) continue; if (!it.prim.faced) { it.prim.faced = true; outward(it.prim); } let k = this.volumes.findIndex(v => v.of === q); if (k < 0 && this.volumes.length < 31) k = this.volumes.push({ of: q, volume: q.volume, grid: q.grid, node: it.node }) - 1; q.slot = k + 1; } if (items.some(it => mats[it.material].volume && !mats[it.material].slot)) model.warnings.push('Only the first 31 volumes are drawn'); items.sort((a, b) => a.clear - b.clear); for (const it of items) { it.v = nv; it.i = ni; nv += it.n = it.prim.pos.length / 3; ni += it.count; } if (nv > 2e7 || ni > 3e7) throw new FuseError('too-big', 'This model is too big to open here: the limit is ten million triangles.'); this.solidCount = items.filter(i => !i.clear).reduce((s, i) => s + i.count, 0);
    if (!ni) throw bad('There are no surfaces in this file to show.');
    this.vertices = nv; this.triangles = ni / 3; this.buf = new ArrayBuffer(nv * STRIDE * 4); this.f = new Float32Array(this.buf); this.u = new Uint32Array(this.buf); this.idx = new Uint32Array(ni);
    for (const it of items) { this.join(it); this.dress(it); }
    this.parts = []; for (const it of items) this.parts[it.object] = model.nodes[it.node].part || 0;
    // which nodes can move
    const mv = new Set; for (const a of model.animations) for (const t of a.tracks) mv.add(t.node); const moves = i => { for (let k = i; k >= 0; k = model.nodes[k].parent) if (mv.has(k)) return true; return false; };
    for (const it of items) { const s = model.nodes[it.node].skin; it.moves = moves(it.node) || s >= 0 && model.skins[s] && model.skins[s].joints.some(moves); }
    this.pose(null); this.pictures = model.pictures;
  }
  // the corner numbers of one object; a hidden one keeps its room in the list, with every triangle shrunk to nothing, so no mode has to know about it
  join(it) { const { idx } = this, { i, v, count } = it, I = it.prim.idx; if (it.hidden) { idx.fill(v, i, i + count); return; } for (let k = 0; k < count; k++) idx[i + k] = I[k] + v; if (it.flipped) for (let k = i; k < i + count; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; } }
  // everything about an object's corners that does not move; only: a list of them, or all
  dress(it, only) {
    const p = it.prim, { f, u } = this, n = only ? only.length : p.pos.length / 3; for (let q = 0; q < n; q++) { const k = only ? only[q] : q, o = (it.v + k) * STRIDE; if (p.uv) { f[o + 4] = p.uv[k * 2]; f[o + 5] = p.uv[k * 2 + 1]; } if (p.uv1) { f[o + 8] = p.uv1[k * 2]; f[o + 9] = p.uv1[k * 2 + 1]; } let c = 0xffffffff; if (p.col) { c = 0; for (let j = 0; j < 4; j++) c |= Math.round(clamp(p.col[k * 4 + j], 0, 1) * 255) << j * 8; } u[o + 7] = c; u[o + 10] = it.material; u[o + 11] = it.object; }
  }
  // put every node where it belongs at one moment. Returns each node's own settings.
  stand(anim, time) {
    const N = this.model.nodes, L = N.map(n => ({ t: n.t, r: n.r, s: n.s, m: n.m, w: n.w })); if (anim) for (const tr of anim.tracks) { const l = L[tr.node]; if (!l) continue; const v = sample(tr, time); if (tr.path === 'translation') l.t = v; else if (tr.path === 'rotation') l.r = v; else if (tr.path === 'scale') l.s = v; else l.w = v; if (tr.path !== 'weights') l.m = null; }
    const W = this.world = new Array(N.length), get = i => W[i] || (W[i] = (l => N[i].parent >= 0 ? M.mul(get(N[i].parent), l) : l)(L[i].m || M.trs(L[i].t, L[i].r, L[i].s))); N.forEach((_, i) => get(i)); this.last = [anim, time]; return L;
  }
  // then work out world places. Returns what changed, in corners. only: a set of objects, or whatever the animations can move
  pose(anim, time = 0, only) {
    const L = this.stand(anim, time), W = this.world, all = !this.posed; let from = Infinity, to = 0; for (const it of this.items) if (only ? only.has(it) : all || it.moves) { this.place(it, W, L[it.node].w); from = Math.min(from, it.v); to = Math.max(to, it.v + it.prim.pos.length / 3); } this.posed = true; this.measure(); return { from, to };
  }
  measure() {
    const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; for (const it of this.items) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], it.lo[k]); hi[k] = Math.max(hi[k], it.hi[k]); } if (!lo.concat(hi).every(Number.isFinite)) throw bad('This file is damaged: some of its corners are not numbers.'); this.bounds = { min: lo, max: hi, centre: V.mul(V.add(lo, hi), .5), radius: Math.max(1e-6, V.len(V.sub(hi, lo)) / 2) };
  }
  place(it, W, weights, only) {
    const p = it.prim, n = p.pos.length / 3, { f, u } = this, sk = this.model.nodes[it.node].skin >= 0 && p.joints && p.weights ? this.model.skins[this.model.nodes[it.node].skin] : null, mw = p.targets.length ? weights || this.model.meshes[this.model.nodes[it.node].mesh].weights || [] : [], lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; let m = W[it.node], J = null;
    if (sk) { J = sk.joints.map((j, k) => sk.inverse ? M.mul(W[j], sk.inverse.subarray(k * 16, k * 16 + 16)) : W[j]); m = new Array(16).fill(0); } const flip = !sk && M.det3(m) < 0; if (flip !== !!it.flipped) { it.flipped = flip; for (let k = it.i; k < it.i + it.count; k += 3) { const t = this.idx[k + 1]; this.idx[k + 1] = this.idx[k + 2]; this.idx[k + 2] = t; } this.indexChanged = true; }
    // normals go by the cofactors, so uneven scaling stays right
    let c; const cof = () => { c = [m[5] * m[10] - m[6] * m[9], m[6] * m[8] - m[4] * m[10], m[4] * m[9] - m[5] * m[8], m[2] * m[9] - m[1] * m[10], m[0] * m[10] - m[2] * m[8], m[1] * m[8] - m[0] * m[9], m[1] * m[6] - m[2] * m[5], m[2] * m[4] - m[0] * m[6], m[0] * m[5] - m[1] * m[4]]; if (flip) c = c.map(x => -x); }; if (!sk) cof(); it.turn = sk ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : c;
    for (let q = 0, many = only ? only.length : n; q < many; q++) {
      const k = only ? only[q] : q; let x = p.pos[k * 3], y = p.pos[k * 3 + 1], z = p.pos[k * 3 + 2], a = p.nrm[k * 3], b = p.nrm[k * 3 + 1], d = p.nrm[k * 3 + 2]; const o = (it.v + k) * STRIDE;
      for (let j = 0; j < mw.length; j++) { const w = mw[j], t = p.targets[j]; if (!w || !t) continue; if (t.pos) { x += w * t.pos[k * 3]; y += w * t.pos[k * 3 + 1]; z += w * t.pos[k * 3 + 2]; } if (t.nrm) { a += w * t.nrm[k * 3]; b += w * t.nrm[k * 3 + 1]; d += w * t.nrm[k * 3 + 2]; } }
      if (sk) { m.fill(0); let s = 0; for (let j = 0; j < 4; j++) { const w = p.weights[k * 4 + j], q = J[p.joints[k * 4 + j]]; if (!w || !q) continue; s += w; for (let r = 0; r < 16; r++) m[r] += w * q[r]; } if (!s) for (let r = 0; r < 16; r++) m[r] = r % 5 ? 0 : 1; else if (Math.abs(s - 1) > .001) for (let r = 0; r < 16; r++) m[r] /= s; cof(); }
      const X = m[0] * x + m[4] * y + m[8] * z + m[12], Y = m[1] * x + m[5] * y + m[9] * z + m[13], Z = m[2] * x + m[6] * y + m[10] * z + m[14]; f[o] = X; f[o + 1] = Y; f[o + 2] = Z; if (X < lo[0]) lo[0] = X; if (X > hi[0]) hi[0] = X; if (Y < lo[1]) lo[1] = Y; if (Y > hi[1]) hi[1] = Y; if (Z < lo[2]) lo[2] = Z; if (Z > hi[2]) hi[2] = Z; if (X !== X || Y !== Y || Z !== Z) lo[0] = NaN;
      u[o + 3] = pack(c[0] * a + c[3] * b + c[6] * d, c[1] * a + c[4] * b + c[7] * d, c[2] * a + c[5] * b + c[8] * d);
      if (p.tan) { const e = p.tan[k * 4], g = p.tan[k * 4 + 1], h = p.tan[k * 4 + 2]; u[o + 6] = pack(m[0] * e + m[4] * g + m[8] * h, m[1] * e + m[5] * g + m[9] * h, m[2] * e + m[6] * g + m[10] * h, flip ? -p.tan[k * 4 + 3] : p.tan[k * 4 + 3]); }
    }
    if (only) for (let k = 0; k < 3; k++) { let a = 1e30, b = -1e30; for (let o = it.v * STRIDE + k, end = o + n * STRIDE; o < end; o += STRIDE) { const v = f[o]; if (v < a) a = v; if (v > b) b = v; } lo[k] = a; hi[k] = b; } it.lo = lo; it.hi = hi;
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
function buildTree(pos, stride, idx, STACK) {
  const n = idx.length / 3, B = 16, LEAF = 4, box = new Float32Array(n * 6), mid = new Float32Array(n * 3), order = new Uint32Array(n);
  for (let i = 0; i < n; i++) { order[i] = i; const a = idx[i * 3] * stride, b = idx[i * 3 + 1] * stride, c = idx[i * 3 + 2] * stride; for (let k = 0; k < 3; k++) { const x = pos[a + k], y = pos[b + k], z = pos[c + k], lo = x < y ? x < z ? x : z : y < z ? y : z, hi = x > y ? x > z ? x : z : y > z ? y : z; box[i * 6 + k] = lo; box[i * 6 + 3 + k] = hi; mid[i * 3 + k] = (lo + hi) / 2; } }
  const nodes = new Float32Array(Math.max(1, n) * 16), cnt = new Uint32Array(B), bb = new Float64Array(B * 6), right = new Float64Array(B), area = (a, b, c) => a < 0 ? 0 : a * b + b * c + c * a;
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
vec2 uvMove(int id,vec2 uv){ vec4 a=mt(id,12); vec2 r=mt(id,13).xy; uv*=a.xy; return vec2(r.x*uv.x+r.y*uv.y,-r.y*uv.x+r.x*uv.y)+a.zw; }
Mat getMat(int id,vec2 uv0,vec2 uv1,vec4 col,vec3 N,vec3 T,float ts,int ob){
 Mat m; vec4 a=mt(id,0),b=mt(id,1),c=mt(id,2),d=mt(id,3),e=mt(id,4),f=mt(id,5),g=mt(id,6),t0=mt(id,7),t1=mt(id,8),t2=mt(id,9),t3=mt(id,10),t4=mt(id,11); vec2 uv=uvMove(id,uv0);
#ifdef GRADS
 vec2 gx=dFdx(uv),gy=dFdy(uv),hx=dFdx(uv1),hy=dFdy(uv1);
#endif
 m.base=a*col; m.emit=b.rgb; m.metal=b.a; m.rough=c.x; m.occ=1.; m.cut=c.w; m.mode=int(d.x); m.trans=d.z; m.ior=d.w; m.coat=e.x; m.coatR=max(e.y,.02); m.spec=e.z; m.unlit=e.w>.5; m.atten=f.rgb; m.dens=f.a; m.specC=g.rgb; m.thin=g.a>.5; m.ns=N;
 if(PICS&&t0.x>=0.)m.base*=TEX(uTexC,t0,uv,uTexN.x);
 if(PICS&&t1.x>=0.){ vec4 r=TEX(uTexD,t1,uv,uTexN.y); m.rough*=r.g; m.metal*=r.b; }
 if(PICS&&t3.x>=0.)m.emit*=TEX(uTexC,t3,uv,uTexN.x).rgb;
 float ow=mt(id,13).w; if(BUMP&&t2.x>=0.&&(ow>0.||dot(T,T)>.1)){ vec3 n=TEX(uTexD,t2,uv,uTexN.y).xyz*2.-1.; if(ow>0.){ int i=int(ow)-1+ob*3; m.ns=normalize(mt(0,i).xyz*n.x+mt(0,i+1).xyz*n.y+mt(0,i+2).xyz*n.z); if(dot(m.ns,N)<0.)m.ns=-m.ns; } else { n.xy*=c.y; vec3 t=normalize(T-N*dot(T,N)+1e-6); m.ns=normalize(t*n.x+cross(N,t)*ts*n.y+N*max(n.z,.05)); } }
#ifdef GRADS
 if(t4.x>=0.){ gx=t4.z>.5?hx:gx; gy=t4.z>.5?hy:gy; m.occ=mix(1.,TEX(uTexD,t4,(t4.z>.5?uv1:uv),uTexN.y).r,c.z); }
#endif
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
float shadow(int s,vec3 p,vec3 n,float nl){ float b=uSlot[s].z; vec4 q=uSM[s]*vec4(p+n*b*(1.5+2.*(1.-nl)),1.); vec3 c=q.xyz/q.w*.5+.5; if(any(lessThan(c,vec3(0.)))||any(greaterThan(c,vec3(1.))))return 1.; float a=noise1(gl_FragCoord.xy)*6.2832,sum=0.; for(int i=0;i<12;i++){ float r=sqrt((float(i)+.5)/12.),t=a+float(i)*2.39996; sum+=texture(uShadow,vec4(c.xy+vec2(cos(t),sin(t))*r*uSlot[s].y,float(s),c.z)); } return sum/12.; }
vec4 lt(int i,int k){ return texelFetch(uLights,ivec2(k,i),0); }
void main(){
 vec3 V,Ng,N=facing(V,Ng); Mat m=getMat(vM,vUv.xy,vUv.zw,vCol,N,vT,vS,vO); float fade=1.; if(m.mode==4)discard; if(m.mode==3)fade=floorFade(vP); if(m.mode==1&&m.base.a<m.cut)discard;
 if(uSolid>0){ vec3 n=normalize(mat3(uV)*N),c=uSolidC.a>1.5?.35+.5*fract(vec3(.618,.755,.569)*float(vO*7+3)):uSolidC.a>.5?mt(vM,0).rgb*vCol.rgb*(mt(vM,7).x>=0.?textureLod(uTexC,vec3(uvFix(mt(vM,7),uvMove(vM,vUv.xy),uTexN.x),mt(vM,7).x),mt(vM,7).y>15.?0.:log2(uTexN.x)-5.).rgb:vec3(1.)):uSolidC.rgb; c=min(c,vec3(.9)); // three fixed lamps that follow the camera
  float k=max(dot(n,normalize(vec3(-.45,.75,.6))),0.),f=max(dot(n,normalize(vec3(.8,.1,.35))),0.),r=max(dot(n,normalize(vec3(.1,-.5,-.75))),0.); vec3 h=normalize(normalize(vec3(-.45,.75,.6))+vec3(0,0,1)); float s=pow(max(dot(n,h),0.),uSolid==3?60.:26.);
  vec3 L=vec3(1.,.97,.93)*k*.78+vec3(.80,.89,1.)*f*.30+vec3(.55,.6,.7)*r*.3+.17+.08*n.y; if(uSolid==2)L=mix(vec3(.30,.20,.17),vec3(1.05,.95,.88),smoothstep(-.4,1.,dot(n,normalize(vec3(-.4,.7,.6))))); if(uSolid==3)c=mix(c,vec3(.8),.5)*.6;
  o=vec4(c*L+s*(uSolid==3?.9:uSolid==2?.03:.16),1.)*fade; return; }
 if(m.unlit){ o=vec4(m.base.rgb,1.)*(m.mode==2?m.base.a:1.); return; }
 vec3 f0d=min(pow((m.ior-1.)/(m.ior+1.),2.)*m.specC*m.spec,vec3(1.)),f0=mix(f0d,m.base.rgb,m.metal),dif=m.base.rgb*(1.-m.metal)*(1.-m.trans); vec3 dn=max(abs(dFdx(N)),abs(dFdy(N))); float rough=clamp(m.rough+.25*max(dn.x,max(dn.y,dn.z)),.045,1.),al=rough*rough; // tight creases sparkle less
 N=m.ns; float nv=clamp(abs(dot(N,V)),1e-3,1.); vec2 ab=envBrdf(nv,rough); vec3 Fe=f0*ab.x+ab.y*clamp(50.*f0.g,0.,1.),ms=1.+f0*(1./(ab.x+ab.y)-1.); vec3 R=reflect(-V,N),kd=dif*(1.-Fe);
 float horizon=clamp(1.+dot(R,Ng),0.,1.); vec3 df=kd*shIrr(envTurn(N))*uEnvK*m.occ,sp=Fe*ms*envSpec(R,rough)*horizon*mix(1.,m.occ,.7); float cf=0.; vec3 cs=vec3(0.); if(m.coat>0.){ cf=m.coat*(.04+.96*pow(1.-nv,5.)); cs=envSpec(R,m.coatR)*cf; }
 float soft=mt(vM,13).z>0.?.4:0.; df*=1.+soft; // light creeps round things it can soak into
 for(int i=0;i<uLightN;i++){ vec4 a=lt(i,0),b=lt(i,1),c=lt(i,2),u=lt(i,3),v=lt(i,4); int ty=int(a.x); vec3 L,E; float w=0.; if(ty==0){ L=b.xyz; E=c.rgb; w=a.w<1.?acos(a.w):0.; } else { vec3 q=b.xyz-vP; float d2=max(dot(q,q),1e-8),d=sqrt(d2); L=q/d; float cl=dot(L,cross(u.xyz,v.xyz)); if(ty==3){ float A=a.z*a.w*(b.w>.5?PI:4.); E=c.rgb*A*max(cl,0.)/max(d2,A*.3); w=sqrt(A/PI)/d; } else { E=c.rgb/max(d2,a.z*a.z); w=a.z/d; if(ty==2)E*=smoothstep(c.a,max(u.a,c.a+1e-4),cl); } E*=tail(d,v.a); }
  float nl=dot(N,L),nd=(nl+soft)/(1.+soft); if(nd<=0.||lum(E)<=0.)continue; nl=max(nl,1e-4); float sh=1.; for(int s=0;s<4;s++)if(int(uSlot[s].x)==i)sh=shadow(s,vP,Ng,clamp(dot(Ng,L),0.,1.)); if(uStand)sp*=mix(.3,1.,sh); if(sh<=0.&&soft<=0.)continue; // the lamp stands in for a bright window, so its shadow hides the reflection too
  vec3 H=normalize(L+V); float nh=clamp(dot(N,H),0.,1.),vh=clamp(dot(V,H),0.,1.),a2=clamp(al+w*.35,0.,1.); vec3 F=fres(f0,vh);
  df+=kd/PI*E*nd*mix(sh,1.,soft*.5); sp+=F*ms*min(ggxD(nh,a2)*al*al/(a2*a2),200.)*ggxV(nv,nl,al)*E*nl*sh; if(m.coat>0.){ float k0=m.coatR*m.coatR,ca=clamp(k0+w*.35,0.,1.); cs+=m.coat*(.04+.96*pow(1.-vh,5.))*min(ggxD(nh,ca)*k0*k0/(ca*ca),200.)*ggxV(nv,nl,k0)*E*nl*sh; } }
 float al1=m.mode==2?m.base.a:1.; vec3 c=df*al1+sp+m.emit*al1; if(m.trans>0.){ float g=m.trans*(1.-m.metal); vec3 rd=m.thin?-V:refract(-V,N,1./m.ior); vec2 uv=gl_FragCoord.xy/uRes+(m.thin?vec2(0.):(mat3(uV)*(rd+V)).xy*vec2(uRes.y/uRes.x,1.)*.32); vec4 bh=textureLod(uBehind,clamp(uv,.001,.999),log2(uRes.y*.12)*m.rough); vec3 tint=m.base.rgb*(m.dens>0.?pow(max(m.atten,vec3(1e-3)),vec3(min(4.,uFloor.w*.3*m.dens))):vec3(1.)); c+=(bh.rgb+(1.-bh.a)*envSpec(rd,m.rough))*tint*g*(1.-fres(f0d,nv)); }
 c=c*(1.-cf)+cs; o=vec4(c,clamp(al1+(m.mode==2?lum(Fe):0.)*(1.-al1),0.,1.))*fade; }`;
const CUT = `vec2 uv=uvMove(vM,vUv.xy); vec2 gx=dFdx(uv),gy=dFdy(uv); vec4 t=mt(vM,7); float a=mt(vM,0).a*vCol.a; if(t.x>=0.)a*=TEX(uTexC,t,uv,uTexN.x).a;`;
// facing and distance, for soft corners, outlines and the grid
const GEO_FS = HEAD + `#define GRADS\n` + MATERIALS + INS + `out vec4 o; uniform mat4 uV; void main(){ vec3 V,Ng,N=facing(V,Ng); int mode=int(mt(vM,3).x); if(mode==4||mode==3&&floorFade(vP)<.5)discard; if(mode==1){ ${CUT} if(a<mt(vM,2).w)discard; } o=vec4(mat3(uV)*N,-(uV*vec4(vP,1.)).z*(mode==3?-1.:1.)); }`;
const SHADOW_FS = HEAD + `#define GRADS\n` + MATERIALS + INS + `void main(){ vec4 d=mt(vM,3); if(d.x>2.5)discard; if(d.x>.5||d.z>0.){ ${CUT} if(d.x==1.?a<mt(vM,2).w:(d.x<.5?1.:a)*(1.-.75*d.z)<noise1(gl_FragCoord.xy))discard; } }`;
const LINE_FS = HEAD + `out vec4 o; uniform vec4 uCol; void main(){ o=uCol; }`;

const VIEW = `
uniform float uExp; uniform int uView;
vec3 toS(vec3 c){ c=clamp(c,0.,1.); return mix(12.92*c,1.055*pow(max(c,vec3(1e-6)),vec3(1./2.4))-.055,step(.0031308,c)); }
vec3 look(vec3 c){ if(uView==4)return c; c=max(c,vec3(0.))*uExp; if(uView==3)return clamp(c,0.,1.);
 if(uView==0){ float p=max(c.r,max(c.g,c.b)); if(p>.76){ float n=1.-.0576/(p-.52); c*=n/p; c=mix(c,vec3(n),1.-1./(.15*(p-n)+1.)); } } // bright colours keep their hue, after the Khronos PBR Neutral curve (Apache 2.0)
 if(uView==5){ c=mat3(.88,.055,.05, .085,.89,.10, .035,.055,.85)*max(c,1e-6); vec3 y=1./(1.+exp(-.7316*log2(c/.18)+.02)); y=mix(y,y*y*(3.-2.*y),.42); return clamp(mat3(1.13,-.055,-.05, -.095,1.115,-.10, -.035,-.06,1.15)*y,0.,1.); } // our own film curve, from the doughnut picture
 if(uView==1){ c*=.72; c=clamp(c*(2.51*c+.03)/(c*(2.43*c+.59)+.14),0.,1.); } // Narkowicz's public-domain filmic fit
 return toS(c); }
`;
// joins the triangle picture to its corners, outlines, grid and backdrop
const JOIN_FS = FULLFRAG(WORLD + 'uniform vec4 uSky;' + BEHIND + VIEW + `
uniform sampler2D uC,uG; uniform vec2 uRes; uniform vec4 uLens; uniform float uFlat,uRad,uSeed; uniform mat4 uCam; uniform vec4 uBack,uGrid,uFx,uCrush;
vec3 at(vec2 uv,float d){ vec2 q=uLens.zw+(uv*2.-1.)*uLens.xy; return uFlat>.5?vec3(q,-d):vec3(q*d,-d); }
float hash(vec2 p){ return fract(52.9829189*fract(dot(p+5.588238*uSeed,vec2(.06711056,.00583715)))); }
float bayer(ivec2 p){ int m[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); return float(m[(p.y&3)*4+(p.x&3)])/16.-.5; }
void main(){
 vec4 c=texture(uC,vUv),g=texture(uG,vUv); bool base=g.w<0.; g.w=abs(g.w); ivec2 px=ivec2(gl_FragCoord.xy); vec2 e=1./uRes; vec3 q=vec3(uLens.zw+(vUv*2.-1.)*uLens.xy,-1.); vec3 ro=uCam[3].xyz,rd=normalize(mat3(uCam)*q); if(uFlat>.5){ ro+=mat3(uCam)*vec3(q.xy,0.); rd=-uCam[2].xyz; }
 if(g.w>0.&&uFx.x>0.){ vec3 P=at(vUv,g.w),N=normalize(g.xyz); float R=uRad*uFx.y,occ=0.,a=hash(gl_FragCoord.xy)*6.2832,pr=min((uFlat>.5?R/uLens.y:R/(g.w*uLens.y))*.5,.2); for(int i=0;i<14;i++){ float r=(float(i)+.6)/14.,t=a+float(i)*2.39996; vec2 uv=vUv+vec2(cos(t)*uRes.y/uRes.x,sin(t))*r*pr; float d=abs(texture(uG,uv).w); if(d<=0.)continue; vec3 v=at(uv,d)-P; float l=length(v)+1e-6; occ+=max(0.,dot(v/l,N)-.08)*(1.-smoothstep(R*.4,R*1.2,l)); } c.rgb*=1.-uFx.x*min(1.,occ/14.*2.2); }
 if(uFx.z>0.&&g.w>0.&&!base){ vec4 l=texture(uG,vUv-vec2(e.x,0)),r=texture(uG,vUv+vec2(e.x,0)),d=texture(uG,vUv-vec2(0,e.y)),u=texture(uG,vUv+vec2(0,e.y)); float k=(r.x-l.x)+(u.y-d.y),far=max(max(abs(l.w-g.w),abs(r.w-g.w)),max(abs(d.w-g.w),abs(u.w-g.w))); if(far<uRad*.02)c.rgb*=1.+clamp(k,-.5,.5)*uFx.z*(k<0.?.9:.5); }
 float ed=0.; if(uFx.w>0.){ float w=g.w>0.?g.w:1e4; for(int i=0;i<4;i++){ vec2 j=i==0?vec2(e.x,0):i==1?vec2(-e.x,0):i==2?vec2(0,e.y):vec2(0,-e.y); vec4 s=texture(uG,vUv+j); if(base&&s.w<=0.||s.w<0.&&g.w<=0.)continue; s.w=abs(s.w); float sw=s.w>0.?s.w:1e4; if(w-sw>uRad*.05+w*.012)ed=1.; else if(w<9e3&&abs(w-sw)<uRad*.05+w*.02&&dot(s.xyz,g.xyz)<.55&&s.w>=g.w)ed=max(ed,.55); } }
 vec4 bg=vec4(0.); if(uBack.a>.5)bg=vec4(uBack.rgb,1.); else if(uBack.a>.25)bg=vec4(behind(envTurn(rd)),1.);
 if(uGrid.w>0.){ float t=(uGrid.x-ro.y)/(abs(rd.y)<1e-5?1e-5:rd.y); vec3 p=ro+rd*t; float z=dot(p-uCam[3].xyz,-uCam[2].xyz); vec2 s=p.xz/uGrid.y,w=fwidth(s)+1e-6,a=abs(fract(s-.5)-.5)/w,s2=s*.1,w2=fwidth(s2)+1e-6,b=abs(fract(s2-.5)-.5)/w2; if(t>0.){ float f=(1.-min(1.,min(a.x,a.y)))*.35*(1.-smoothstep(.1,.5,max(w.x,w.y))); f=max(f,(1.-min(1.,min(b.x,b.y)))*.6*(1.-smoothstep(.1,.5,max(w2.x,w2.y)))); vec3 col=vec3(.5); vec2 ax=abs(s)/w; if(ax.y<1.2){ f=.9*(1.-smoothstep(.5,1.2,ax.y)); col=vec3(.75,.16,.18); } if(ax.x<1.2){ f=.9*(1.-smoothstep(.5,1.2,ax.x)); col=vec3(.15,.32,.75); } f*=(1.-smoothstep(uGrid.z*.3,uGrid.z,length(p-uCam[3].xyz)))*uGrid.w; vec4 li=vec4(col*.55*f,f); c=g.w<=0.||z<g.w?c*(1.-f)+li:c+(1.-c.a)*li; } }
 c=c+(1.-c.a)*bg; vec3 r=look(c.rgb/max(c.a,1e-4)); r=mix(r,r*vec3(.10,.09,.16),ed*uFx.w); c.a=max(c.a,ed*uFx.w);
 if(uCrush.x>1.){ r=pow(r,vec3(.94))*vec3(1.03,1.,.96); r=(r-.5)*1.06+.5; r=floor(clamp(r+bayer(px)*uCrush.y/uCrush.x,0.,1.)*uCrush.x+.5)/uCrush.x; c.a=c.a>.5?1.:0.; }
 o=vec4(r*c.a,c.a); }`);
// lines, dots and triangles laid over the scene. A line is a strip as wide as asked for, facing the camera, cut where it goes behind it.
const OVER_VS = HEAD + `layout(location=0) in vec3 aA; layout(location=1) in vec3 aB; uniform mat4 uVP; uniform vec2 uHalf; uniform float uKind,uWide,uNear; out vec2 vP;
void main(){ vec4 a=uVP*vec4(aA,1.),p=a; vP=vec2(0.); if(uKind>.5){ vec4 b=uVP*vec4(aB,1.); vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; float da=a.z+a.w,db=b.z+b.w; if(da<0.&&db<0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
 if(da<0.)a=mix(a,b,da/(da-db)); else if(db<0.)b=mix(b,a,db/(db-da)); vec2 d=(b.xy/b.w-a.xy/a.w)*uHalf,t=uKind>1.5||length(d)<1e-6?vec2(1.,0.):normalize(d); p=uKind>1.5||c.x<0.?a:b; p.xy+=(uKind>1.5?c:vec2(-t.y,t.x)*c.y)*uWide/uHalf*p.w; vP=c; }
 p.z-=uNear*(p.w-p.z); gl_Position=p; }`;
const OVER_FS = HEAD + `in vec2 vP; out vec4 o; uniform vec4 uCol; uniform float uKind; void main(){ float r=length(vP),w=fwidth(r); o=uCol*(uKind>1.5?1.-smoothstep(1.-w,1.,r):1.); }`;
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
   /*FOG*/bool/*-*//*NOT FOG*/const bool/*-*/ fog=FOG/*FOG*/&&hI==-3/*-*/; if(FLOOR&&fl)col.a=1.-smoothstep(.3,1.,length(p.xz-uCentre.xz)/uFloor.y);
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
        if(TRI&&tri){ vec4 a=texelFetch(uTris,at(t*3),0),b=texelFetch(uTris,at(t*3+1),0),c=texelFetch(uTris,at(t*3+2),0); float sr=sqrt(r.x); vec2 w=vec2(sr*(1.-r.y),r.y*sr); vec3 z=a.xyz+b.xyz*w.x+c.xyz*w.y-org; float d=length(z); wl=z/d; dl=d*.9999-eps*2.; uvec4 ix=texelFetch(uIdx,at(int(a.w)),0); vec2 tu=vec2(0.); int mi=0; for(int j=0;j<uThree;j++){ int v=int(j==0?ix.x:j==1?ix.y:ix.z)*3; tu+=(j==0?1.-w.x-w.y:j==1?w.x:w.y)*uintBitsToFloat(texelFetch(uVerts,at(v+1),0).xy); mi=int(texelFetch(uVerts,at(v+2),0).z); } E=mt(mi,1).rgb; vec4 tx=mt(mi,10); if(tx.x>=0.)E*=textureLod(uTexC,vec3(uvFix(tx,uvMove(mi,tu),uTexN.x),tx.x),0.).rgb; pl*=d*d*2./max(abs(dot(cross(b.xyz,c.xyz),wl)),1e-12); }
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

// ---- the graphics card: programs that compile in the background, targets, tables, and a record of what is held so it can all be freed
const hidden = () => typeof document !== 'undefined' && document.hidden;
class GL {
  constructor(canvas, opt) {
    const gl = this.gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: opt.powerPreference || 'high-performance' }); if (!gl) throw new FuseError('unsupported', 'This browser cannot show 3D here. It needs WebGL 2: try a newer browser, or turn on graphics acceleration in its settings.');
    if (!gl.getExtension('EXT_color_buffer_float')) throw new FuseError('unsupported', 'This graphics card or browser is missing something the viewer needs (float pictures). A newer device should work.');
    this.blend32 = !!gl.getExtension('EXT_float_blend'); this.par = gl.getExtension('KHR_parallel_shader_compile'); this.aniso = gl.getExtension('EXT_texture_filter_anisotropic'); this.max = gl.getParameter(gl.MAX_TEXTURE_SIZE); this.maxRb = Math.min(this.max, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)); this.held = new Map; this.bytes = 0; this.progs = {}; const ms = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES); this.ms = ms && ms.length ? Math.min(4, ms[0]) : 0;
    this.none = this.tex2(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); this.noneA = this.arr(1, 1, 1, gl.RGBA8, 1, gl.LINEAR); this.noneU = this.tex2(1, 1, gl.RGBA32UI, gl.RGBA_INTEGER, gl.UNSIGNED_INT, new Uint32Array(4)); this.noneS = this.shadows(1, 1); this.none3 = this.block([1, 1, 1], new Uint8Array(2)); this.vao = this.hold('VertexArray', gl.createVertexArray(), 0);
    const x = gl.getExtension('WEBGL_debug_renderer_info'); this.card = x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  }
  hold(kind, o, bytes) { if (!o) throw new FuseError('context-lost', 'The graphics card stopped responding.'); this.held.set(o, { kind, bytes }); this.bytes += bytes; return o; }
  free(...all) { for (const o of all.flat()) { const h = o && this.held.get(o); if (!h) continue; this.held.delete(o); this.bytes -= h.bytes; this.gl['delete' + h.kind](o); } }
  freeAll() { for (const o of [...this.held.keys()]) this.free(o); for (const k in this.progs) this.gl.deleteProgram(this.progs[k].p); this.progs = {}; }
  // start: begin compiling. ready: finished, without waiting. use: finished, waiting if need be.
  start(name) {
    if (this.progs[name]) return this.progs[name]; const gl = this.gl, [kind, on] = name.split(':'), vs = PROGRAMS[kind][0], want = on == null ? null : on.split(','), fs = trim(PROGRAMS[kind][1], want).replace('//parts', partsOf(want)), p = gl.createProgram(), sh = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([t, s]) => { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); return h; }); gl.linkProgram(p); return this.progs[name] = { p, sh, u: null, at: performance.now() };
  }
  ready(name) { const q = this.start(name); return !!q.u || !this.par || !!this.gl.getProgramParameter(q.p, this.par.COMPLETION_STATUS_KHR); }
  // the leanest finished program that can do all of this, or null
  best(kind, on) { const want = made(kind, on).slice(kind.length + 1).split(','); let b = null, n = 99; for (const k in this.progs) { if (!k.startsWith(kind + ':')) continue; const has = k.slice(kind.length + 1).split(','); if (has.length < n && want.every(p => !p || has.includes(p)) && !has.some(p => RARE.includes(p) && !want.includes(p)) && this.ready(k)) { b = k; n = has.length; } } return b; }
  use(name) {
    const gl = this.gl, q = this.start(name); if (!q.u) {
      if (!gl.getProgramParameter(q.p, gl.LINK_STATUS)) { if (gl.isContextLost()) throw new FuseError('context-lost', 'The graphics card stopped responding.'); throw new FuseError('unsupported', `The ${name} shader did not compile here: ` + q.sh.map(h => gl.getShaderInfoLog(h)).join('\n').slice(0, 1500) + (gl.getProgramInfoLog(q.p) || '').slice(0, 500)); }
      q.ms = performance.now() - q.at; q.sh.forEach(h => gl.deleteShader(h)); q.u = {}; let unit = 0; gl.useProgram(q.p); const n = gl.getProgramParameter(q.p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(q.p, i), nm = a.name.replace('[0]', ''), l = gl.getUniformLocation(q.p, a.name), smp = { [gl.SAMPLER_2D]: [gl.TEXTURE_2D, this.none], [gl.SAMPLER_2D_ARRAY]: [gl.TEXTURE_2D_ARRAY, this.noneA], [gl.UNSIGNED_INT_SAMPLER_2D]: [gl.TEXTURE_2D, this.noneU], [gl.SAMPLER_2D_ARRAY_SHADOW]: [gl.TEXTURE_2D_ARRAY, this.noneS], [gl.SAMPLER_3D]: [gl.TEXTURE_3D, this.none3] }[a.type]; if (smp) { gl.uniform1i(l, unit); q.u[nm] = { unit: unit++, target: smp[0], none: smp[1] }; } else q.u[nm] = { l, t: a.type }; }
    } else gl.useProgram(q.p); return q;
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
  fbo(cols, depth) { const gl = this.gl, f = this.hold('Framebuffer', gl.createFramebuffer(), 0); gl.bindFramebuffer(gl.FRAMEBUFFER, f); cols.forEach((c, i) => c instanceof WebGLTexture ? gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, c, 0) : gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.RENDERBUFFER, c)); if (depth) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth); if (cols.length > 1) gl.drawBuffers(cols.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); const s = gl.checkFramebufferStatus(gl.FRAMEBUFFER); if (s !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new FuseError('too-big', 'This picture is too big for this graphics card.'); return f; }
  flat(fbo, w, h) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, w, h); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true); gl.depthMask(true); }
  tri() { this.gl.bindVertexArray(this.vao); this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }
  // wait for the card without stopping the page
  async done(alive = () => true) { const gl = this.gl, t0 = performance.now(), f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); try { while (true) { if (gl.isContextLost()) throw new FuseError('context-lost', 'The graphics card stopped responding.'); const r = gl.clientWaitSync(f, 0, 0); if (r === gl.ALREADY_SIGNALED || r === gl.CONDITION_SATISFIED) return performance.now() - t0; if (r === gl.WAIT_FAILED) throw new FuseError('context-lost', 'The graphics card stopped responding.'); if (!alive()) return performance.now() - t0; await soon(performance.now() - t0 > 30); } } finally { gl.deleteSync(f); } }
  async read(fbo, x, y, w, h, float) { const gl = this.gl, b = gl.createBuffer(), out = float ? new Float32Array(w * h * 4) : new Uint8Array(w * h * 4); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbo); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.bufferData(gl.PIXEL_PACK_BUFFER, out.byteLength, gl.STREAM_READ); gl.readPixels(x, y, w, h, gl.RGBA, float ? gl.FLOAT : gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); await this.done(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, out); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.deleteBuffer(b); return out; }
}
// a posted message comes round far sooner than Windows' 15 ms timer
let chan = null; const waiting = [];
const soon = slow => new Promise(k => { if (slow || typeof MessageChannel === 'undefined') { setTimeout(k, 1); return; } if (!chan) { chan = new MessageChannel; chan.port1.onmessage = () => { const f = waiting.shift(); if (f) f(); }; } waiting.push(k); chan.port2.postMessage(0); });
const PROGRAMS = { shade: [DRAW_VS, SHADE_FS], geo: [DRAW_VS, GEO_FS], shadow: [DRAW_VS, SHADOW_FS], line: [DRAW_VS, LINE_FS], join: [FULL, JOIN_FS], copy: [FULL, COPY_FS], resize: [FULL, RESIZE_FS], spec: [FULL, SPEC_FS], trace: [FULL, TRACE_FS], guide: [FULL, GUIDE_FS], clean0: [FULL, CLEAN0_FS], clean: [FULL, CLEAN_FS], show: [FULL, SHOW_FS], over: [OVER_VS, OVER_FS] };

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
const cloudsOf = w => { const n = (v, d) => clamp(isFinite(v) && v != null ? +v : d, 0, 1), col = (v, d) => Array.isArray(v) && v.length >= 3 && v.every(isFinite) ? v.slice(0, 3).map(x => clamp(x, 0, 100)) : d, sun = Array.isArray(w.sun) && w.sun.length >= 3 && w.sun.every(isFinite) && V.len(w.sun) > 1e-6 ? V.norm(w.sun) : V.norm([.5, .8, .42]), night = n(w.night, 0), warm = Math.max(0, 1 - Math.abs(sun[1]) / .42) * (1 - night); return { cover: n(w.cover, .45), storm: n(w.storm, 0), night, sun, warm, drift: isFinite(w.drift) ? +w.drift || 0 : 0, top: col(w.top, mix3(mix3([.20, .42, .85], [.13, .20, .46], warm), [.004, .007, .020], night)), horizon: col(w.horizon, mix3(mix3([.85, .92, 1], [1, .50, .26], warm), [.012, .018, .040], night)) }; };
let puffs = null; // a tile of noise that repeats without a seam: the first number is billowy and detailed, the second broad and soft
function puffTile() {
  if (puffs) return puffs; const N = 128, a = new Float32Array(N * N * 2); let s = 7; const rnd = () => { s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0; let v = s; v = Math.imul(v ^ v >>> 13, 3266489917); return ((v ^ v >>> 16) >>> 0) / 4294967296; };
  const layer = n => { const g = Float32Array.from({ length: n * n }, rnd); return (x, y) => { x *= n / N; y *= n / N; const i = x | 0, j = y | 0, i1 = (i + 1) % n, j1 = (j + 1) % n; let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (g[j * n + i] * (1 - u) + g[j * n + i1] * u) * (1 - v) + (g[j1 * n + i] * (1 - u) + g[j1 * n + i1] * u) * v; }; }, L = [5, 10, 20, 40].map(layer), W = [.5, .27, .15, .08];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let r = 0, g = 0; for (let k = 0; k < 4; k++) { const v = L[k](x, y); r += W[k] * (k ? 1 - Math.abs(v * 2 - 1) : v); if (k < 2) g += v * (k ? .3 : .7); } a[(y * N + x) * 2] = clamp((r - .12) * 1.294, 0, 1); a[(y * N + x) * 2 + 1] = clamp((g - .1) * 1.255, 0, 1); } return puffs = a;
}
function cloudPicture(w) {
  const { cover, storm, night, sun, warm, drift, top, horizon } = cloudsOf(w), N = puffTile(), W = 1024, H = 512, a = new Float32Array(W * H * 4), show = c => c.map(v => Math.pow(v, 1 / 2.2)), T = show(top), Z = show(horizon), grey = V.mul([.27, .30, .34], 1 - .97 * night), edge = mix3(horizon, grey, storm * .8), BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + .5) / 16);
  const puff = (u, v, k) => { u = (u - Math.floor(u)) * 128 - .5; v = (v - Math.floor(v)) * 128 - .5; const i = Math.floor(u), j = Math.floor(v), x = u - i, y = v - j, i0 = i & 127, i1 = i + 1 & 127, j0 = (j & 127) * 128, j1 = (j + 1 & 127) * 128; return (N[(j0 + i0) * 2 + k] * (1 - x) + N[(j0 + i1) * 2 + k] * x) * (1 - y) + (N[(j1 + i0) * 2 + k] * (1 - x) + N[(j1 + i1) * 2 + k] * x) * y; };
  const ax = drift * .00042, ay = drift * .00013, bx = drift * .00005, sheet = (x, y) => puff(x * .045 + ax, y * .045 + ay, 0) * .62 + puff(x * .13 + ax * 1.7 + .37, y * .13 + ay * 1.7 + .37, 0) * .26 + puff(x * .41 + ax * 2.3 + .11, y * .41 + ay * 2.3 + .11, 0) * .12;
  // The bank is on a drum round the world. Every count across it is whole, so it meets itself behind without a seam.
  const bank = (x, y) => { const h = y * 2.3; return puff(x * .5 + bx, .2, 1) * 1.25 + (puff(x * 2 + bx * 2, h * .5, 0) * .7 + puff(x * 5 + bx * 3, h * 1.3, 0) * .3) * .55 - h * 1.15; };
  const white = mix3([1, .99, .96], [1, .80, .62], warm), shade = mix3([T[0] * .55 + .26, T[1] * .55 + .25, T[2] * .55 + .33], [Z[0] * .62, Z[1] * .50, Z[2] * .62], warm), dim = 1 - .2 * warm, foot = .50 + .34 * (1 - cover), cut = .69 - .36 * cover - storm * .26, low = mix3([.42, .41, .38], [.20, .19, .17], .5), gloom = (1 - .985 * night) * (1 - .55 * storm);
  for (let y = 0; y < H; y++) { const t = (y + .5) / H * Math.PI, s = Math.sin(t), dy = Math.cos(t); for (let x = 0; x < W; x++) {
    const g = ((x + .5) / W - .5) * 2 * Math.PI, dx = Math.sin(g) * s, dz = -Math.cos(g) * s, o = (y * W + x) * 4; a[o + 3] = 1; if (dy < 0) { const k = smooth(0, .12, -dy); for (let i = 0; i < 3; i++) a[o + i] = edge[i] * (1 - k) + low[i] * gloom * k; continue; }
    let c = mix3(horizon, top, Math.pow(smooth(-.05, .9, dy), .55)); if (storm) c = mix3(c, grey, storm * .8); const toSun = Math.max(0, dx * sun[0] + dy * sun[1] + dz * sun[2]); if (night < 1) { const k = (Math.pow(toSun, 600) * 6 + Math.pow(toSun, 24) * .25) * (1 - night) * (1 - storm); c = [c[0] + white[0] * k, c[1] + white[1] * k, c[2] + white[2] * k]; }
    if (dy > .004) { const b = BAYER[(y & 3) * 4 + (x & 3)], px = dx / (dy + .05) * 2, pz = dz / (dy + .05) * 2, n = sheet(px, pz), az = Math.atan2(dx, dz) / Math.PI, m = bank(az, dy); let far = smooth(.02, .16, dy), on = (n - cut) / .08 * (far + (smooth(.004, .07, dy) - far) * storm) > b, lit = 0;
      if ((m - foot) / .05 * smooth(.004, .035, dy) > b) { on = true; lit = clamp(.36 + (m - bank(az - Math.sign(sun[0] * dz - sun[2] * dx) * .012, dy + .035)) * 2.6, 0, 1); far = smooth(0, .22, dy) * .7 + .3; } else if (on) lit = clamp(.62 + (n - sheet(px + sun[0] * 1.1, pz + sun[2] * 1.1)) * 3.4 - Math.max(0, n - cut) * 1.5, 0, 1);
      if (on) { lit *= 1 - .55 * storm; lit = Math.floor(lit * 4 + b) / 4; const glow = Math.pow(toSun, 24) * .22 * (1 - night), haze = smooth(0, .075, dy) * (.55 + .45 * far); for (let i = 0; i < 3; i++) { let v = shade[i] + (white[i] - shade[i]) * lit + white[i] * glow; const lid = ([.36, .39, .45][i] + [.42, .42, .40][i] * lit) * dim; v += (lid - v) * storm * .9; v += (T[i] * 1.3 + [.030, .036, .055][i] + lit * .055 - v) * night; c[i] += (Math.pow(clamp(v, 0, 1.2), 2.2) - c[i]) * haze; } } }
    a[o] = c[0]; a[o + 1] = c[1]; a[o + 2] = c[2]; } } return { w: W, h: H, a };
}
const WORLDS = ['studio', 'sky', 'sunset', 'kitchen', 'colour', 'equirect', 'clouds'];
// what makes one world picture different from another
const picId = v => v.id == null ? v.data : 'id:' + v.id; // a picture with a name is known by it, so another copy of its dots is not worked through again
const worldId = w => w.type === 'equirect' ? picId(w) : w.type === 'clouds' ? 'clouds' + JSON.stringify(cloudsOf(w)) : w.type;
const dotsIn = v => v && v.data && v.width > 0 && v.height > 0 && [3, 4].includes(v.data.length / v.width / v.height);
function checkWorld(w) { // said when a world is chosen, not when it is drawn
  if (!WORLDS.includes(w.type)) throw new FuseError('unsupported', `There is no world called ${w.type}.`); if (w.type === 'equirect' && !dotsIn(w)) throw new FuseError('unsupported', 'An equirect world needs width, height and data, with three or four numbers for each dot.');
  if (w.backgroundStrength != null && !(w.backgroundStrength >= 0 && w.backgroundStrength < 1e9)) throw new FuseError('unsupported', 'backgroundStrength is a number, 0 or above.'); if (w.backgroundBlur != null && !(w.backgroundBlur >= 0 && w.backgroundBlur <= 1)) throw new FuseError('unsupported', 'backgroundBlur goes from 0 to 1.'); return w;
}
const worldColour = w => w.type === 'colour' ? w.colour || [.05, .05, .05] : w.colour || [1, 1, 1];
const skyOf = w => [...V.mul(worldColour(w), w.backgroundStrength ?? w.strength ?? 1).slice(0, 3), (w.backgroundBlur || 0) * .5];
function worldPicture(w) {
  if (w.type === 'clouds') return cloudPicture(w);
  if (w.type === 'equirect') { const n = w.width * w.height, k = w.data.length / n, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) { for (let j = 0; j < 3; j++) a[i * 4 + j] = clamp(w.data[i * k + j] || 0, 0, 60000); a[i * 4 + 3] = 1; } return { w: w.width, h: w.height, a }; }
  if (w.type === 'colour') { const a = new Float32Array(16 * 8 * 4); for (let i = 0; i < 128; i++) a.set([1, 1, 1, 1], i * 4); return { w: 16, h: 8, a }; }
  const f = SKIES[w.type] || SKIES.studio, W = 768, H = 384, a = new Float32Array(W * H * 4); for (let y = 0; y < H; y++) { const t = (y + .5) / H * Math.PI, s = Math.sin(t), c = Math.cos(t); for (let x = 0; x < W; x++) { const p = ((x + .5) / W - .5) * 2 * Math.PI, v = f([Math.sin(p) * s, c, -Math.cos(p) * s]), o = (y * W + x) * 4; a[o] = v[0]; a[o + 1] = v[1]; a[o + 2] = v[2]; a[o + 3] = 1; } } return { w: W, h: H, a };
}
// what the shaders need to know about a world: where its light is strongest, and its soft overall colour
function worldTables(p) {
  const W = Math.min(256, p.w), H = Math.min(128, p.h), L = new Float64Array(W * H), sh = Array.from({ length: 9 }, () => [0, 0, 0]); let area = 0, mean = [0, 0, 0];
  for (let y = 0; y < p.h; y++) { const t = (y + .5) / p.h * Math.PI, s = Math.sin(t), c = Math.cos(t), dw = s * 2 * Math.PI * Math.PI / p.w / p.h, by = Math.min(H - 1, Math.floor((y + .5) * H / p.h)); for (let x = 0; x < p.w; x++) { const o = (y * p.w + x) * 4, r = p.a[o], g = p.a[o + 1], b = p.a[o + 2], a = ((x + .5) / p.w - .5) * 2 * Math.PI, X = Math.sin(a) * s, Y = c, Z = -Math.cos(a) * s; L[by * W + Math.min(W - 1, Math.floor((x + .5) * W / p.w))] += (r * .2126 + g * .7152 + b * .0722) * s; area += dw; const B = [1, Y, Z, X, X * Y, Y * Z, 3 * Z * Z - 1, X * Z, X * X - Y * Y]; for (let i = 0; i < 9; i++) { const k = B[i] * dw; sh[i][0] += r * k; sh[i][1] += g * k; sh[i][2] += b * k; } mean[0] += r * dw; mean[1] += g * dw; mean[2] += b * dw; } }
  const K = [.282095, .488603, .488603, .488603, 1.092548, 1.092548, .315392, 1.092548, .546274], A = [1, 2 / 3, 2 / 3, 2 / 3, .25, .25, .25, .25, .25], SH = new Float32Array(27); sh.forEach((c, i) => c.forEach((v, j) => SH[i * 3 + j] = v * K[i] * K[i] * A[i]));
  const T = new Float32Array(W * (H + 1) * 4), rows = new Float64Array(H); let all = 0; for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) rows[y] += L[y * W + x]; all += rows[y]; }
  const flatY = all <= 0; let run = 0; for (let y = 0; y < H; y++) { const sy = flatY ? Math.sin((y + .5) / H * Math.PI) : 0; let r = 0; const tot = flatY ? sy * W : rows[y]; for (let x = 0; x < W; x++) { const v = flatY ? sy : L[y * W + x]; r += v; const o = (y * W + x) * 4; T[o] = tot > 0 ? r / tot : (x + 1) / W; T[o + 1] = flatY ? sy * Math.PI / 2 : v / all * W * H; } run += flatY ? sy : rows[y]; T[(H * W + y) * 4] = run; } for (let y = 0; y < H; y++) T[(H * W + y) * 4] /= run || 1;
  return { W, H, T, SH, mean: mean.map(v => v / 4 / Math.PI) };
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
const MODES = ['wireframe', 'solid', 'preview', 'rendered', 'stylised'], VIEWS = ['natural', 'filmic', 'standard', 'raw', 'photo'], viewNo = v => v === 'photo' ? 5 : Math.max(0, VIEWS.indexOf(v));
const PRESETS = { quick: { resolution: .5, samples: 16 }, normal: { resolution: 1, samples: 128 }, good: { resolution: 1, samples: 512 }, best: { resolution: 1, samples: 2000 } };
const DEFAULTS = { resolution: 1, samples: 256, bounces: 6, volumeBounces: 64, clamp: 10, denoise: true, clearGlassShadows: true, exposure: 0, view: 'natural', grid: false, transparent: false, steady: false, cull: true, farShadows: 0, floor: false, wire: { colour: [.82, .85, .9], hidden: false, width: 1 }, solid: { colour: 'material', single: [.75, .75, .77], cavity: true, light: 'studio' }, stylised: { rows: 270, levels: 16, dither: 1, outline: 1 } };
const mergeOptions = (a, b) => { const o = { ...a }; for (const k in b || {}) if (k in DEFAULTS && b[k] !== undefined) o[k] = a[k] && typeof a[k] === 'object' && !Array.isArray(a[k]) && b[k] && typeof b[k] === 'object' && k !== 'floor' ? { ...a[k], ...b[k] } : b[k]; return o; };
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
function partsIn(flat) { const { idx, f, items } = flat, n = Math.ceil(idx.length / RUN), box = new Float32Array(n * 6), moves = new Uint8Array(n); for (let p = 0; p < n; p++) { let a = Infinity, b = Infinity, c = Infinity, d = -Infinity, e = -Infinity, g = -Infinity; for (let i = p * RUN, to = Math.min(idx.length, i + RUN); i < to; i++) { const o = idx[i] * STRIDE, x = f[o], y = f[o + 1], z = f[o + 2]; if (x < a) a = x; if (x > d) d = x; if (y < b) b = y; if (y > e) e = y; if (z < c) c = z; if (z > g) g = z; } box.set([a, b, c, d, e, g], p * 6); } for (const it of items) if (it.moves && it.count) for (let p = Math.floor(it.i / RUN); p <= Math.floor((it.i + it.count - 1) / RUN); p++) moves[p] = 1; return { n, box, moves }; }
const STEADY = [1, .8, .65, .5]; // how much of the live view's resolution each step keeps while it moves

class Engine {
  constructor(canvas, opt) {
    this.opt = { maxPixelRatio: 2, textureBudgetMB: 256, maxTextureSize: 2048, warm: true, ...opt }; this.canvas = canvas; this.own = !!opt.own; this.options = mergeOptions(DEFAULTS, {}); this.mode = 'preview'; this.lights = null; this.world = { type: 'studio', strength: 1, rotation: 0, visible: false, background: null }; this.camera = { position: [3, 2, 5], target: [0, 0, 0], fovY: .69 }; this.ears = {}; this.flat = null; this.info = null; this.running = false; this.n = 0; this.queue = Promise.resolve(); this.job = 0; this.cost = 0; this.pace = ladder({ steps: STEADY.length - 1 }); this.anim = { index: 0, time: 0, playing: false, last: 0 }; this.later = []; this.overlay = new Overlay(() => { this.overDirty = true; this.wake(); });
    this.setup(); this.onLost = e => { e.preventDefault(); this.lost = true; this.emit('lost', { message: 'The graphics card stopped for a moment. Trying to bring the picture back.' }); }; this.onBack = () => { this.lost = false; try { this.setup(); if (this.flat) this.upload(); this.touch(); this.emit('restored', {}); } catch (e) { this.emit('error', e); } };
    canvas.addEventListener('webglcontextlost', this.onLost); canvas.addEventListener('webglcontextrestored', this.onBack);
  }
  setup() { this.g = new GL(this.canvas, this.opt); this.gl = this.g.gl; this.live = null; this.shot = null; this.worldKey = null; this.shadowKey = null; this.lightKey = null; this.seenOf = null; this.sheenT = null; this.m = null; this.treeAt = -1; this.treeJob = -1; this.shownBy = null; for (const k of ['shade', 'join', 'copy', 'geo', 'shadow', 'spec', 'resize']) this.g.start(k); if (this.opt.warm) for (const k of [made('trace', GUESS), made('guide', GUESS), 'show', 'clean0', 'clean']) this.g.start(k); this.wanted = new Set; }
  // which parts of the path tracer a picture calls for
  needs(s) {
    const mt = this.flat.materials, w = s.world, c = s.camera, on = new Set, lamps = (s.lights || (this.ownLights.length ? this.ownLights : rig(w, this.flat.bounds))).filter(l => !l.stand), put = (v, ...n) => { if (v) n.forEach(k => on.add(k)); }, glow = mt.some(m => lum(m.emission) > 0), kinds = { sun: 'SUN', area: 'AREA', point: 'BALL', spot: 'BALL' };
    for (const l of lamps) put(kinds[l.type], kinds[l.type]); put((w.strength ?? 1) > 0 && !(w.type === 'colour' && w.colour && !w.colour.some(v => v > 0)), 'ENV'); put(glow, 'TRI', 'TREE'); this.nearLamps = lamps.filter(l => l.type !== 'sun').length; put(this.nearLamps > 1, 'TREE');
    for (const m of mt) { put(Object.values(m.tex).some(Boolean), 'PICS'); put(m.tex.normal, 'BUMP'); put(m.alphaMode !== 'OPAQUE', 'SEE'); put(m.transmission > 0, 'SEE', 'GLASS'); put(m.clearcoat > 0, 'COAT'); put(m.subsurface > 0, 'SKIN'); put(m.unlit, 'BARE'); }
    put(mt.some(m => m.volume), 'SEE', 'FOG'); put(thick(volumeOf(w.fog)), 'FOG'); put(mt.some(m => m.grid), 'SMOKE'); put(mt.some(m => lum(m.sheen) > 0), 'SHEEN'); put(w.seen, 'SEEN'); put(w.backgroundBlur > 0 && !w.seen, 'BLUR'); put(s.split, 'PASS'); put(this.flat.parts.includes(1), 'HOLD'); put(this.flat.parts.includes(2), 'CATCH'); put(s.options.floor, 'FLOOR', 'SEE'); put(c.aperture > 0 || c.fStop && c.lens, 'LENS'); put(['equirect', 'fisheye'].includes(c.projection), 'PANO'); return [...on];
  }
  // the same without what is slow to compile and can wait a moment
  lean(need) { const clear = this.flat.materials.some(m => m.alphaMode !== 'OPAQUE' || m.transmission > 0), many = this.nearLamps > 1; return need.filter(p => !HEAVY.includes(p) && (p !== 'SEE' || clear) && (p !== 'TREE' || many)); }
  // the programs to draw with now: the right ones, else quick ones that leave the costly parts out, else null. Starts whatever is missing.
  plan(s, quick = true) {
    const g = this.g, need = this.needs(s), t = g.best('trace', need), u = g.best('guide', need), all = made('trace', need); this.wanted.add(all); if (!t) { g.start(all); if (this.opt.warm && this.wanted.size > 2) g.start(made('trace', [...PARTS.filter(p => !RARE.includes(p)), ...need])); } if (!u) g.start(made('guide', need)); // a page that keeps asking for something new gets the lot
    if (t && u) return { trace: t, guide: u, full: true }; if (!quick) return null; const less = this.lean(need); if (less.length === need.length) return null; const a = g.best('trace', less), b = g.best('guide', less); if (!a) g.start(made('trace', less)); if (!b) g.start(made('guide', less)); return a && b ? { trace: a, guide: b, full: false } : null;
  }
  on(ev, fn) { (this.ears[ev] ||= new Set).add(fn); return () => this.ears[ev].delete(fn); }
  emit(ev, d) { for (const f of this.ears[ev] || []) try { f(d); } catch (e) { console.error(e); } }
  check() { if (this.dead) throw new FuseError('context-lost', 'This viewer has been closed.'); if (this.lost || this.gl.isContextLost()) throw new FuseError('context-lost', 'The graphics card stopped responding.'); }
  lock(fn) { const r = this.queue.then(fn); this.queue = r.catch(() => { }); return r; }

  // ---- models
  async load(source, opt = {}) {
    const job = ++this.job, say = opt.onProgress || (() => { }), stale = () => { if (job !== this.job) throw new FuseError('abort', 'Another model was opened instead.'); }; this.check(); say('Reading the file'); const model = await readModel(source, opt); stale(); say('Preparing the model'); await soon(true); const flat = new Flat(model);
    return this.lock(async () => { stale(); this.check(); this.drop(); this.flat = flat; this.poseAt = 'rest'; this.editedAt = 0; this.geometry = (this.geometry || 0) + 1; this.anim = { index: 0, time: 0, playing: false, last: 0 }; say('Sending it to the graphics card'); this.upload(); this.fileLights(); this.pace.reset(); this.info = this.makeFacts(); const v = model.view; if (v && opt.view !== false) { if (v.world) this.setWorld(v.world); if (v.options) this.setOptions(v.options); if (v.lights) this.setLights(v.lights); } if (opt.frame !== false) this.frame(); this.touch(); this.emit('load', this.info); if (this.opt.warm || this.mode === 'rendered') { this.plan(this.now()); this.tree(); } return this.info; });
  }
  drop() { const m = this.m; if (m) this.g.free((m.places || []).flatMap(q => [q.tex, q.square]), m.grid, m.vols, m.vbo, m.ibo, m.vao, m.lines, m.lineVao, m.mat, m.colours, m.data, m.verts, m.idx, m.nodes, m.tris, m.emit, m.floorVbo, m.floorVao); this.m = null; if (this.flat) for (const p of this.flat.pictures) if (p && p.bitmap && p.bitmap.close) p.bitmap.close(); this.flat = null; this.info = null; this.treeAt = -1; this.shadowKey = null; this.lightKey = null; }
  upload() {
    const { g, gl, flat } = this, m = this.m = {}; m.vbo = g.hold('Buffer', gl.createBuffer(), flat.buf.byteLength); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, m.vbo); gl.bufferData(gl.ARRAY_BUFFER, flat.buf, flat.model.animations.length ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    m.vao = this.layout(m.vbo); m.ibo = g.hold('Buffer', gl.createBuffer(), flat.idx.byteLength); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, flat.idx, gl.STATIC_DRAW); gl.bindVertexArray(null); flat.indexChanged = false;
    m.floorVbo = g.hold('Buffer', gl.createBuffer(), 192); m.floorVao = this.layout(m.floorVbo); gl.bindVertexArray(null); this.pictures(); this.materials(); this.treeAt = -1; this.treeJob = -1; this.shadowKey = null; this.lightKey = null;
  }
  layout(vbo) { const { g, gl } = this, a = g.hold('VertexArray', gl.createVertexArray(), 0), S = STRIDE * 4; gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); const f = (i, n, o) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, S, o); }, u = (i, o) => { gl.enableVertexAttribArray(i); gl.vertexAttribIPointer(i, 1, gl.UNSIGNED_INT, S, o); }; f(0, 3, 0); u(1, 12); f(2, 2, 16); u(3, 24); gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, S, 28); f(5, 2, 32); u(6, 40); u(7, 44); return a; }
  // all colour pictures go in one stack and all data pictures in another, so a whole model is one draw
  pictures() {
    const { g, gl, flat, m } = this, kinds = { colours: { ifmt: gl.SRGB8_ALPHA8, keys: ['colour', 'emission'], list: [] }, data: { ifmt: gl.RGBA8, keys: ['rough', 'normal', 'occlusion'], list: [] } }; this.layers = new Map; this.dots = new Map; m.sizes = [1, 1]; m.places = [];
    for (const k in kinds) { const q = kinds[k]; for (const mt of flat.materials) for (const s of q.keys) { const t = mt.tex[s]; if (!t || !flat.pictures[t.picture]) continue; const id = t.picture + (t.nearest ? 'n' : '') + (mt.atlas ? 'a' : ''); let i = q.list.findIndex(x => x.id === id); if (i < 0 && q.list.length < 256) i = q.list.push({ id, t, atlas: mt.atlas }) - 1; this.layers.set(t, i); } }
    const total = kinds.colours.list.length + kinds.data.list.length; Object.keys(kinds).forEach((k, ki) => {
      const q = kinds[k]; if (!q.list.length) return; let big = 1; for (const x of q.list) { const b = flat.pictures[x.t.picture].bitmap; big = Math.max(big, b.width, b.height); } let size = Math.min(this.opt.maxTextureSize, g.max, 1 << Math.ceil(Math.log2(big))); while (size > 64 && size * size * 4 * 4 / 3 * total > this.opt.textureBudgetMB * 1048576) size /= 2; if (size < big) flat.model.warnings.push(`${ki ? 'Data' : 'Colour'} pictures were shrunk from ${big} to ${size} dots to fit the limits set`);
      const levels = Math.log2(size) + 1, arr = m[k] = g.arr(size, size, q.list.length, q.ifmt, levels, gl.LINEAR), fb = g.hold('Framebuffer', gl.createFramebuffer(), 0); m.sizes[ki] = size; if (g.aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, g.aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(g.aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      q.list.forEach((x, i) => { const b = flat.pictures[x.t.picture].bitmap, w = b.width, h = b.height, lv = Math.floor(Math.log2(Math.max(w, h))) + 1, t = g.tex2(w, h, q.ifmt, gl.RGBA, gl.UNSIGNED_BYTE, null, x.t.nearest ? gl.NEAREST : gl.LINEAR, lv); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); if (b.data && !b.close) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b.data); else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, b); if (lv > 1) gl.generateMipmap(gl.TEXTURE_2D);
        const as = !x.atlas ? null : w <= size && h <= size ? [w, h] : [Math.max(1, Math.round(w * size / Math.max(w, h))), Math.max(1, Math.round(h * size / Math.max(w, h)))]; if (as) this.dots.set(k + i, as); m.places.push({ kind: k, layer: i, picture: x.t.picture, nearest: x.t.nearest, as, ifmt: q.ifmt, tex: null }); g.flat(fb, ...(as || [size, size])); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, arr, 0, i); /* an atlas keeps its own dots, in the corner */ const p = g.use('resize'); g.set(p, { uC: t, uLod: as && as[0] === w ? 0 : Math.max(0, Math.log2(Math.max(w, h) / size)) }); g.tri(); g.free(t); });
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, arr); if (levels > 1) gl.generateMipmap(gl.TEXTURE_2D_ARRAY); g.free(fb);
    });
  }
  materials() {
    const { g, gl, flat, m } = this, fl = this.floorOf(this.options), list = flat.materials.concat({ ...MATERIAL(), name: 'Floor', colour: [...(fl.colour || [.40, .40, .41]), 1], roughness: fl.roughness ?? .55, floor: true }), H = Math.ceil(list.length / 64), O = this.turns(), T = new Float32Array(1024 * (H + Math.ceil(O.length / 4096)) * 4); T.set(O, H * 4096); m.turnAt = H; g.free(m.mat);
    list.forEach((x, i) => { const tx = k => { const t = x.tex[k], l = t ? this.layers.get(t) ?? -1 : -1; const d = this.dots.get((k === 'colour' || k === 'emission' ? 'colours' : 'data') + l); return x.atlas && d ? [l, 16, t.uv ? 1 : 0, d[0] - 1 + (d[1] - 1) * 4096] : [l, t ? t.wrapS + 4 * t.wrapT : 0, t && t.uv ? 1 : 0, 0]; }, any = Object.values(x.tex).find(t => t) || { offset: [0, 0], scale: [1, 1], rotation: 0 }, cx = x.tex.colour || any; T.set([...x.colour.slice(0, 4), ...x.emission, x.metallic, x.roughness, x.normalScale, x.occlusion, x.alphaCutoff, x.volume ? 4 : x.floor ? 3 : x.alphaMode === 'MASK' ? 1 : x.alphaMode === 'BLEND' ? 2 : 0, x.doubleSided ? 1 : 0, x.transmission, x.ior || 1.5, x.clearcoat, x.clearcoatRoughness, x.specular, x.unlit ? 1 : 0, ...x.attenuation, x.attenuationDistance > 0 && isFinite(x.attenuationDistance) ? 1 / x.attenuationDistance : 0, ...x.specularColour, x.thin ? 1 : 0, ...tx('colour'), ...tx('rough'), ...tx('normal'), ...tx('emission'), ...tx('occlusion'), ...cx.scale, ...cx.offset, Math.cos(cx.rotation), Math.sin(cx.rotation), x.subsurface || 0, x.objectNormals ? H * 1024 + 1 : 0, x.slot || 0, 0, 0, 0, ...x.sheen, Math.max(.1, x.sheenRoughness)], i * 64); });
    m.mat = g.tex2(1024, T.length / 4096, gl.RGBA32F, gl.RGBA, gl.FLOAT, T); this.floorKey = JSON.stringify(this.options.floor);
  }
  // which way each object is turned, for materials whose normal pictures are in object space
  turns() { const { flat } = this; if (!flat.materials.some(x => x.objectNormals)) return new Float32Array(0); const O = new Float32Array(Math.ceil(flat.items.length * 3 / 1024) * 4096); for (const it of flat.items) { const c = it.turn, o = flat.u[it.v * STRIDE + 11] * 12; for (let k = 0; k < 9; k++) O[o + (k / 3 | 0) * 4 + k % 3] = c[k]; } return O; }
  floorOf(o) { return o.floor && typeof o.floor === 'object' ? o.floor : {}; }
  floorAt(o) { const b = this.flat.bounds, f = this.floorOf(o), y = f.height ?? b.min[1]; return [y - (f.height == null ? b.radius * 5e-4 : 0), b.radius * 7, o.floor ? 1 : 0, b.radius]; }
  makeFacts() { const f = this.flat, M0 = f.model; return { name: M0.name, format: M0.format, triangles: f.triangles, vertices: f.vertices, meshes: f.items.length, nodes: M0.nodes.length, materials: f.materials.length, materialNames: f.materials.map(x => x.name), textures: M0.pictures.filter(Boolean).length, animations: M0.animations.map(a => ({ name: a.name, seconds: a.seconds })), lights: this.ownLights.length, cameras: this.cameras.length, bounds: f.bounds, view: M0.view || null, warnings: M0.warnings, roblox: M0.roblox || null, vox: M0.vox || null, blockbench: M0.blockbench || null }; }
  facts() { return this.info; }
  fileLights() { // lamps and cameras that came in the file
    const { flat } = this, k = flat.model.lightScale; this.ownLights = []; this.cameras = []; flat.model.nodes.forEach((n, i) => { const m = flat.world[i]; if (n.light) { const l = n.light, c = l.color || [1, 1, 1], v = (l.intensity ?? 1) * k, s = l.spot || {}, o = Math.cos(s.outerConeAngle ?? Math.PI / 4); this.ownLights.push(flat.hides(i) ? { type: 'point', matrix: m, colour: c, intensity: 0, shadow: false } : l.type === 'directional' ? { type: 'sun', matrix: m, colour: c, strength: v } : l.type === 'spot' ? { type: 'spot', matrix: m, colour: c, intensity: v, angle: 2 * (s.outerConeAngle ?? Math.PI / 4), blend: clamp((Math.cos(s.innerConeAngle || 0) - o) / Math.max(1e-6, 1 - o), 0, 1), radius: flat.bounds.radius * .01 } : { type: 'point', matrix: m, colour: c, intensity: v, radius: flat.bounds.radius * .01 }); } if (n.camera) { const c = n.camera, p = c.perspective, q = c.orthographic; this.cameras.push({ name: n.name, matrix: m, ...(p ? { fovY: p.yfov, near: p.znear } : { projection: 'orthographic', orthoHeight: 2 * q.ymag, near: q.znear }) }); } });
  }

  // ---- settings
  touch() { this.n = 0; this.still = performance.now(); this.wake(); }
  setMode(mode) { if (!MODES.includes(mode)) throw new FuseError('unsupported', `There is no mode called ${mode}.`); if (this.mode === mode) return; this.mode = mode; this.touch(); this.emit('mode', { mode }); }
  setCamera(c) { const next = { ...c }; if (!next.matrix && !next.position) { Object.assign(next, { ...this.camera, ...c }); } else if (next.fovY == null && next.lens == null && !next.projectionMatrix) next.fovY = this.camera.fovY || .69; this.camera = next; this.moved = performance.now(); this.touch(); this.emit('camera', next); }
  getCamera() { return { ...this.camera }; }
  setLights(l) { this.lights = l && l.map(x => ({ ...checkLight(x) })); this.touch(); }
  setWorld(w) { this.world = checkWorld({ type: 'studio', strength: 1, rotation: 0, visible: false, background: null, ...w }); this.touch(); }
  // a Radiance .hdr picture, ready to go into setWorld. source: an address, a File or Blob, or the bytes
  async loadWorld(source, { maxWidth } = {}) {
    if (maxWidth != null && !(maxWidth >= 1)) throw new FuseError('unsupported', 'maxWidth is a number of dots, 1 or more.'); let d = source; if (typeof d === 'string' || typeof URL !== 'undefined' && d instanceof URL) { const r = await fetch(d); if (!r.ok) throw bad(`The picture could not be fetched (${r.status}).`); d = await r.arrayBuffer(); }
    if (typeof Blob !== 'undefined' && d instanceof Blob) d = await d.arrayBuffer(); if (!(d instanceof ArrayBuffer || ArrayBuffer.isView(d))) throw bad('There is no picture to open.'); return readHdr(bytes(d), Math.min(Math.floor(maxWidth ?? Infinity), this.g.max));
  }
  setOptions(o) { if (o && 'steady' in o) this.pace.reset(); this.options = mergeOptions(this.options, o); this.touch(); }
  frame() { if (!this.flat) return; const own = this.flat.model.view && this.flat.model.view.camera; if (own) { const a = this.canvas.width / Math.max(1, this.canvas.height); this.camera = { ...own, fovY: 2 * Math.atan(Math.tan((own.fovY || .69) / 2) * Math.max(1, 1.25 / a)) }; this.touch(); this.emit('camera', this.camera); return; } const { centre: C, radius: R } = this.flat.bounds, a = this.canvas.width / Math.max(1, this.canvas.height), f = this.camera.fovY || .69, t = Math.tan(f / 2), dir = V.norm([.62, .42, 1]), X = V.norm(V.cross([0, 1, 0], dir)), Y = V.cross(dir, X), { min, max } = this.flat.bounds; let d = R * .5; for (let i = 0; i < 8; i++) { const p = V.sub([i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]], C), z = V.dot(p, dir); d = Math.max(d, z + Math.abs(V.dot(p, X)) / (t * a) * 1.08, z + Math.abs(V.dot(p, Y)) / t * 1.14); } this.camera = { position: V.add(C, V.mul(dir, d)), target: C, fovY: f }; this.touch(); this.emit('camera', this.camera); }
  play(i = this.anim.index) { if (!this.info || !this.info.animations[i]) return; this.anim = { index: i, time: this.anim.index === i ? this.anim.time : 0, playing: true, last: performance.now() }; this.touch(); } pause() { this.anim.playing = false; this.touch(); }
  seek(t, i = this.anim.index) { this.anim.index = i; this.anim.time = t; this.touch(); }
  // put the model in the pose for one moment of one animation
  pose(i, t) { const { flat, g, gl, m } = this, a = flat.model.animations[i]; if (!a) return; const key = i + ':' + t; if (this.poseAt === key) return; this.poseAt = key; const r = flat.pose(a, t); if (r.to > r.from) { gl.bindBuffer(gl.ARRAY_BUFFER, m.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, r.from * STRIDE * 4, new Uint8Array(flat.buf, r.from * STRIDE * 4, (r.to - r.from) * STRIDE * 4)); } if (flat.indexChanged) { flat.indexChanged = false; gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ibo); gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, flat.idx); } const O = this.turns(); if (O.length) { gl.bindTexture(gl.TEXTURE_2D, m.mat); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, m.turnAt, 1024, O.length / 4096, gl.RGBA, gl.FLOAT, O); } this.geometry++; this.fileLights(); this.info.bounds = flat.bounds; void g; }

  // ---- the search tree, built away from the page and sent up once
  tree() {
    if (this.treeAt === this.geometry) return Promise.resolve(); if (this.treeJob === this.geometry) return this.treeWait; const want = this.treeJob = this.geometry, flat = this.flat; return this.treeWait = treeFor(flat).then(T => {
      if (this.flat !== flat || this.geometry !== want || this.lost || this.dead) return; const { g, m } = this, n = flat.triangles, P = new Float32Array(n * 12), F = flat.f, I = flat.idx, X = new Uint32Array(n * 4), em = [], eC = [], eR = [], eW = [], glow = flat.materials.map(q => lum(q.emission)), shine = flat.materials.map(q => this.shine(q)), clear = flat.materials.map(q => q.alphaMode !== 'OPAQUE' || q.transmission > 0 ? 1 : 0); this.seeThrough = clear.some(Boolean); this.skin = flat.materials.some(q => q.subsurface > 0);
      for (let i = 0; i < n; i++) { const t = T.order[i], a = I[t * 3] * STRIDE, b = I[t * 3 + 1] * STRIDE, c = I[t * 3 + 2] * STRIDE, mt = flat.u[a + 10], o = i * 12; for (let k = 0; k < 3; k++) { P[o + k] = F[a + k]; P[o + 4 + k] = F[b + k] - F[a + k]; P[o + 8 + k] = F[c + k] - F[a + k]; X[t * 4 + k] = I[t * 3 + k]; } P[o + 3] = t; const pt = flat.parts[flat.u[a + 11]] || 0; X[t * 4 + 3] = pt; P[o + 7] = clear[mt] + (pt === 2 ? 2 : 0); if (glow[mt] > 0) { const A = V.len(V.cross([P[o + 4], P[o + 5], P[o + 6]], [P[o + 8], P[o + 9], P[o + 10]])) / 2 * glow[mt] * (shine[mt] ? shine[mt](a, b, c) : 1); if (A > 0 && em.length < 4e6) { em.push(i); eW.push(A); let r = 0; const mid = [0, 1, 2].map(k => (F[a + k] + F[b + k] + F[c + k]) / 3); eC.push(...mid); for (const v of [a, b, c]) r = Math.max(r, (F[v] - mid[0]) ** 2 + (F[v + 1] - mid[1]) ** 2 + (F[v + 2] - mid[2]) ** 2); eR.push(r); } } }
      const E = lightTree(eC, eR, eW); em.forEach((t, i) => { P[t * 12 + 11] = E.way[i] * 2 + 2; }); for (let i = 0, k = Math.max(0, em.length > 1 ? em.length - 1 : em.length); i < k; i++) for (const j of [10, 11]) { const v = E.nodes[i * 12 + j]; if (v < 0) E.nodes[i * 12 + j] = -1 - em[-1 - v]; } g.free(m.nodes, m.tris, m.idx, m.verts, m.emit); m.nodes = g.table(T.nodes); m.tris = g.table(P); m.idx = g.table(X, true); m.verts = g.table(flat.u, true); m.emit = null; m.glow = E; m.depth = T.depth; this.treeAt = want; this.lightKey = null;
    }).catch(e => { this.treeJob = -1; throw e; });
  }

  // how much of a glowing picture falls on a triangle, where the dots are to hand; a rough look is enough
  shine(q) {
    const t = q.tex.emission, b = t && this.flat.pictures[t.picture] && this.flat.pictures[t.picture].bitmap, d = b && b.data; if (!d) return null; const F = this.flat.f, c = Math.cos((q.tex.colour || t).rotation), s = Math.sin((q.tex.colour || t).rotation), m = q.tex.colour || t, e = V.mul(q.emission, 1 / Math.max(1e-9, lum(q.emission))), W = [[1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4], [5, 5, 1], [1, 5, 5], [5, 1, 5]].map(w => { const k = w[0] + w[1] + w[2]; return w.map(v => v / k); });
    return (i, j, k) => { let sum = 0; for (const w of W) { const x = (F[i + 4] * w[0] + F[j + 4] * w[1] + F[k + 4] * w[2]) * m.scale[0], y = (F[i + 5] * w[0] + F[j + 5] * w[1] + F[k + 5] * w[2]) * m.scale[1], u = c * x + s * y + m.offset[0], v = c * y - s * x + m.offset[1], o = (Math.min(b.height - 1, Math.floor((v - Math.floor(v)) * b.height)) * b.width + Math.min(b.width - 1, Math.floor((u - Math.floor(u)) * b.width))) * 4; sum += lum([lin(d[o] / 255) * e[0], lin(d[o + 1] / 255) * e[1], lin(d[o + 2] / 255) * e[2]]); } return sum / W.length; };
  }

  // ---- lights and world
  light(s) { // s: { lights, world }
    const { g, gl, flat } = this, w = s.world, b = flat.bounds; if (this.worldKey !== worldId(w)) {
      this.worldKey = worldId(w); const p = worldPicture(w), t = worldTables(p), old = this.sky; if (old) g.free(old.env, old.spec, old.cdf); const lv = Math.floor(Math.log2(Math.max(p.w, p.h))) + 1, env = g.tex2(p.w, p.h, gl.RGBA16F, gl.RGBA, gl.FLOAT, p.a, gl.LINEAR, lv); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); const N = 7, spec = g.arr(256, 128, N, gl.RGBA16F, 1, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); const fb = g.hold('Framebuffer', gl.createFramebuffer(), 0); for (let i = 0; i < N; i++) { g.flat(fb, 256, 128); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, spec, 0, i); const q = g.use('spec'); g.set(q, { uEnv: env, uRough: Math.pow(i / (N - 1), 2), uTop: lv - 1, uN: [p.w, p.h] }); g.tri(); } g.free(fb);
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
    const { g, gl, m, flat } = this, key = this.geometry + this.lightKey; if (key === this.shadowKey) return;
    // a model playing far off: its shadows are a few dots, so they may wait
    const every = s.options.farShadows, setting = [s.lights, this.worldKey, s.world.rotation, this.lamps.length], now = performance.now(); if (live && every > 0 && this.anim.playing && this.shadowM === m && now - this.shadowAt < every && setting.every((v, i) => v === this.shadowFor[i])) { const c = s.camera, at = c.matrix ? [c.matrix[12], c.matrix[13], c.matrix[14]] : c.position || [0, 0, 5]; if (!c.projectionMatrix && c.projection !== 'orthographic' && !c.lens && flat.bounds.radius < V.len(V.sub(at, flat.bounds.centre)) * Math.tan((c.fovY || .69) / 2) / 4) return; } this.shadowKey = key; this.shadowM = m; this.shadowAt = now; this.shadowFor = setting; this.shadowDraws = (this.shadowDraws || 0) + 1;
     const { centre: C, radius: R } = flat.bounds, list = [], S = Math.min(2048, g.max); this.lamps.map((l, i) => ({ l, i, k: strengthAt(l, C, R) })).filter(x => x.l.shadow && x.k > 0).sort((a, b) => b.k - a.k).slice(0, 4).forEach(({ l, i }) => {
      let Pm, Vm, soft; if (l.type === 0) { Vm = M.inv(M.look(V.add(C, V.mul(l.z, R * 1.5)), C)); Pm = M.proj(R * 1.02, R * 1.02, 0, 0, .01 * R, R * 14, true); soft = Math.max(.0012, Math.tan(Math.acos(l.b)) * .35); }
      else { const d = V.len(V.sub(l.at, C)), out = d > R * 1.06, h = l.type === 2 && !(out && Math.asin(R / d) < Math.acos(l.outer)) ? Math.min(1.45, Math.acos(l.outer)) : out ? Math.asin(R / d) * 1.02 : 1.2, aim = out && !(l.type === 2 && h < Math.asin(R / d)) ? C : V.sub(l.at, l.z); if (l.type === 1 && !out) return; Vm = M.inv(M.look(l.at, aim)); const t = Math.tan(h); Pm = M.proj(t, t, 0, 0, Math.max(d - R * 1.05, d * .01, R * .002), d + R * 14, false); soft = clamp((l.size || l.a) / Math.max(d, 1e-6) * .16 / t, .0012, .04); }
      list.push({ i, m: M.mul(Pm, Vm), soft, bias: 2 * R / S * 1.6 }); });
    if (!m.shadowN || m.shadowN < list.length || !this.shadowTex) { g.free(this.shadowTex, this.shadowFb); this.shadowTex = g.shadows(S, Math.max(1, list.length)); this.shadowFb = g.hold('Framebuffer', gl.createFramebuffer(), 0); m.shadowN = Math.max(1, list.length); }
    this.slots = list; this.SM = new Float32Array(64); this.SL = new Float32Array(16).fill(-1); list.forEach((q, s) => { this.SM.set(q.m, s * 16); this.SL.set([q.i, q.soft, q.bias, 0], s * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFb); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, this.shadowTex, 0, s); gl.drawBuffers([gl.NONE]); gl.viewport(0, 0, S, S); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2); const p = g.use('shadow'); g.set(p, { uVP: q.m, uMat: m.mat, uTexC: m.colours, uTexN: m.sizes, uSeed: 0 }); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, flat.idx.length, gl.UNSIGNED_INT, 0); gl.disable(gl.POLYGON_OFFSET_FILL); });
  }

  // ---- cameras
  view(c, w, h, low, traced) { // low: the height of the floor, so the near edge of the view does not cut it off
    const m = c.matrix ? [...c.matrix] : M.look(c.position || [0, 0, 5], c.target || [0, 0, 0], c.up), a = w / h; for (let k = 0; k < 3; k++) { const l = Math.hypot(m[k * 4], m[k * 4 + 1], m[k * 4 + 2]) || 1; for (let j = 0; j < 3; j++) m[k * 4 + j] /= l; m[k * 4 + 3] = 0; } m[15] = 1; let hw, hh, ox, oy, flat, near = c.near; const P = c.projectionMatrix, round = traced ? { equirect: 2, fisheye: 3 }[c.projection] || 0 : 0;
    if (P) { flat = Math.abs(P[11]) < 1e-9; hw = 1 / P[0]; hh = 1 / P[5]; ox = flat ? -P[12] / P[0] : P[8] / P[0]; oy = flat ? -P[13] / P[5] : P[9] / P[5]; if (near == null) near = flat ? (P[14] + 1) / P[10] : P[14] / (P[10] - 1); }
    else { flat = c.projection === 'orthographic'; if (round) { const f = c.fov || Math.PI, lo = c.longitude || [-Math.PI, Math.PI], la = c.latitude || [-Math.PI / 2, Math.PI / 2]; if (round === 2) { hw = (lo[1] - lo[0]) / 2; hh = (la[1] - la[0]) / 2; } else { hw = hh = f / 2; } } else if (flat) { hh = (c.orthoHeight || 2) / 2; hw = hh * a; } else if (c.lens) { const t = (c.sensor || 36) / 2 / c.lens, fit = c.sensorFit && c.sensorFit !== 'auto' ? c.sensorFit : a >= 1 ? 'horizontal' : 'vertical'; if (fit === 'horizontal') { hw = t; hh = t / a; } else { hh = t; hw = t * a; } } else { hh = Math.tan((c.fovY || .69) / 2); hw = hh * a; } const big = 2 * Math.max(hw, hh); ox = (c.shiftX || 0) * big; oy = (c.shiftY || 0) * big; if (round) { const lo = c.longitude || [-Math.PI, Math.PI], la = c.latitude || [-Math.PI / 2, Math.PI / 2]; ox = round === 2 ? (lo[0] + lo[1]) / 2 : 0; oy = round === 2 ? (la[0] + la[1]) / 2 : 0; } }
    const V0 = M.inv(m), b = this.flat ? this.flat.bounds : { centre: [0, 0, 0], radius: 1 }, d = -M.point(V0, b.centre)[2], r = b.radius * 7.2; let n = Math.max(d - b.radius * 1.05, (d + r) * 5e-4, 1e-6), f = Math.max(d + r, n * 2); if (flat) n = d - r; else if (low != null) n = Math.max(Math.min(n, Math.abs(m[13] - low) * .5), (d + r) * 2e-4); if (near != null) n = flat ? Math.max(n, near) : Math.max(n, near); if (c.far) f = Math.max(n * 1.001 + 1e-6, Math.min(f, c.far)); if (f <= n) f = n + r; let ap = c.aperture || 0; if (c.fStop && c.lens) ap = c.lens / 1000 / c.fStop / 2;
    return { m, V: V0, hw, hh, ox, oy, flat, kind: round || (flat ? 1 : 0), near: n, far: f, clip: near ?? (flat ? n : 0), eye: [m[12], m[13], m[14]], fwd: [-m[8], -m[9], -m[10]], dof: [ap, c.focus || d], P: (jx = 0, jy = 0) => M.proj(hw, hh, ox + jx * hw, oy + jy * hh, n, f, flat) };
  }

  // ---- triangle modes
  frameSet(w, h, old, ms) {
    if (old && old.w === w && old.h === h && old.ms === ms) return old; this.dropFrame(old); const { g, gl } = this, F = { w, h, ms }; F.col = g.tex2(w, h, gl.RGBA16F, 0, 0, null, gl.LINEAR); F.geoT = g.tex2(w, h, gl.RGBA16F, 0, 0, null, gl.NEAREST); F.d = g.rb(w, h, gl.DEPTH_COMPONENT24, 0, 4); F.geo = g.fbo([F.geoT], F.d); if (ms) { F.mc = g.rb(w, h, gl.RGBA16F, ms, 8); F.md = g.rb(w, h, gl.DEPTH_COMPONENT24, ms, 4); F.draw = g.fbo([F.mc], F.md); F.res = g.fbo([F.col]); } else F.draw = F.res = g.fbo([F.col], F.d); F.accT = g.tex2(w, h, gl.RGBA16F, 0, 0, null, gl.LINEAR); F.acc = g.fbo([F.accT]); F.oneT = g.tex2(w, h, gl.RGBA16F, 0, 0, null, gl.NEAREST); F.one = g.fbo([F.oneT]); return F;
  }
  dropFrame(F) { if (F) { this.g.free(F.col, F.geoT, F.d, F.geo, F.mc, F.md, F.draw, F.res, F.accT, F.acc, F.oneT, F.one, F.behind); } }
  // one pass of any mode except the path tracer, averaged into F.acc
  drawTriangles(F, s, i) {
    const { g, gl, m, flat } = this, { w, h } = F, o = s.options, mode = s.mode, wire = mode === 'wireframe', solid = mode === 'solid', styl = mode === 'stylised', b = flat.bounds; if (this.floorKey !== JSON.stringify(o.floor)) this.setFloor(o); const L = this.light(s); if (!wire && !solid) this.shadowMaps(s, !!this.live && F === this.live.F);
    const cam = this.view(s.camera, w, h, o.floor && !wire ? this.floorAt(o)[0] : null), jit = i ? [(halton(i, 2) - .5) * 2 / w, (halton(i, 3) - .5) * 2 / h] : [0, 0], P = cam.P(...jit), VP = M.mul(P, cam.V), fl = this.floorAt(o), floor = o.floor && !wire && cam.eye[1] > fl[0], seed = styl ? 0 : i;
    const base = { uVP: VP, uV: cam.V, uEye: [...cam.eye, cam.flat ? 0 : 1], uFwd: cam.fwd, uMat: m.mat, uTexC: m.colours, uTexD: m.data, uTexN: m.sizes, uFloor: fl, uCentre: b.centre, uSeed: seed, uArea: w * h };
    const target = (fb, bufs) => { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, w, h); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.colorMask(true, true, true, true); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); void bufs; }, seen = o.cull === false ? null : this.inParts(VP), tally = { triangles: 0, of: 0 }, all = (from, n) => { gl.bindVertexArray(m.vao); tally.of += n / 3; if (!seen) { tally.triangles += n / 3; gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, from * 4); return; } for (let i = 0; i < seen.length; i += 2) { const a = Math.max(from, seen[i]), b = Math.min(from + n, seen[i] + seen[i + 1]); if (b > a) { tally.triangles += (b - a) / 3; gl.drawElements(gl.TRIANGLES, b - a, gl.UNSIGNED_INT, a * 4); } } }, ground = () => { gl.bindVertexArray(m.floorVao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
    const N = flat.idx.length, clear = solid || wire ? N : flat.solidCount; if (floor) this.putFloor(fl);
    if (!wire || o.grid) { target(F.geo); const q = g.use('geo'); g.set(q, base); all(0, N); if (floor) ground(); }
    target(F.draw); if (wire) this.drawLines(base, o, all, N); else {
      const q = g.use('shade'), sc = o.solid; g.set(q, { ...base, ...L, uSpec: this.sky.spec, uSpecN: this.sky.levels, uStand: this.soft < 1, uSH: this.soft === 1 ? this.sky.SH : this.sky.SH.map(v => v * this.soft), uShadow: this.shadowTex, uSM: this.SM, uSlot: this.SL, uRes: [w, h], uSolid: solid ? { studio: 1, clay: 2, metal: 3 }[sc.light] || 1 : 0, uSolidC: [...(sc.single || [.75, .75, .77]), sc.colour === 'random' ? 2 : sc.colour === 'single' ? 0 : 1], uBehind: null }); if (clear) all(0, clear);
      const blend = () => { gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }; if (floor) { blend(); ground(); gl.disable(gl.BLEND); }
      if (clear < N) { const list = flat.items.filter(t => t.clear).map(t => ({ t, d: V.dot(V.sub(V.mul(V.add(t.lo, t.hi), .5), cam.eye), cam.fwd) })).sort((a, b) => b.d - a.d); if (list.some(x => flat.materials[x.t.material].transmission > 0)) { const lv = Math.floor(Math.log2(Math.max(w, h))) + 1; if (!F.behind) F.behind = g.tex2(w, h, gl.RGBA16F, 0, 0, null, gl.LINEAR, lv); this.resolve(F); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, F.res); gl.bindTexture(gl.TEXTURE_2D, F.behind); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h); gl.generateMipmap(gl.TEXTURE_2D); gl.bindFramebuffer(gl.FRAMEBUFFER, F.draw); g.set(q, { uBehind: F.behind }); } blend(); gl.enable(gl.CULL_FACE); for (const { t } of list) { if (flat.materials[t.material].alphaMode === 'BLEND') { gl.depthMask(false); gl.cullFace(gl.FRONT); all(t.i, t.count); } else gl.depthMask(true); gl.cullFace(gl.BACK); all(t.i, t.count); } gl.disable(gl.CULL_FACE); gl.depthMask(true); }
    }
    this.drawn = tally; this.resolve(F); g.flat(styl || !i ? F.acc : F.one, w, h); const j = g.use('join'), step = Math.pow(10, Math.round(Math.log10(b.radius * .35))), fx = wire ? [0, .2, 0, 0] : solid ? [o.solid.cavity ? .75 : 0, .16, o.solid.cavity ? .9 : 0, 0] : styl ? [.5, .3, 0, o.stylised.outline ? .85 : 0] : [.5, .3, 0, 0];
    g.set(j, { ...L, uC: F.col, uG: F.geoT, uRes: [w, h], uLens: [cam.hw, cam.hh, cam.ox + jit[0] * cam.hw, cam.oy + jit[1] * cam.hh], uFlat: cam.flat ? 1 : 0, uCam: cam.m, uRad: flat.model.detail || b.radius, uSeed: seed, uBack: s.back, uGrid: [o.floor ? fl[0] + b.radius * .001 : 0, step, Math.max(b.radius * 14, step * 20), o.grid ? 1 : 0], uFx: fx, uCrush: styl ? [o.stylised.levels, o.stylised.dither, 0, 0] : [0, 0, 0, 0], uExp: Math.pow(2, o.exposure), uView: s.linear ? 4 : solid || wire ? 2 : viewNo(o.view) }); g.tri();
    if (i && !styl) { g.flat(F.acc, w, h); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendColor(0, 0, 0, 1 / (i + 1)); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); const c = g.use('copy'); g.set(c, { uC: F.oneT, uBox: [0, 0, 1, 1] }); g.tri(); gl.disable(gl.BLEND); }
  }
  resolve(F) { if (!F.ms) return; const gl = this.gl; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, F.draw); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, F.res); gl.blitFramebuffer(0, 0, F.w, F.h, 0, 0, F.w, F.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); }
  setFloor(o) { const keep = this.options; this.options = { ...keep, floor: o.floor }; this.materials(); this.options = keep; this.floorKey = JSON.stringify(o.floor); }
  putFloor(fl) { const { gl, m, flat } = this, k = fl[1], C = flat.bounds.centre, a = new ArrayBuffer(192), f = new Float32Array(a), u = new Uint32Array(a); [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(([x, z], i) => { const o = i * 12; f[o] = C[0] + x * k; f[o + 1] = fl[0]; f[o + 2] = C[2] + z * k; u[o + 3] = pack(0, 1, 0); u[o + 7] = 0xffffffff; u[o + 10] = flat.materials.length; u[o + 11] = 1e6; }); gl.bindBuffer(gl.ARRAY_BUFFER, m.floorVbo); gl.bufferData(gl.ARRAY_BUFFER, a, gl.DYNAMIC_DRAW); }
  drawLines(base, o, all, N) {
    const { g, gl, m, flat } = this; if (!m.lines) { // each edge once, even where corners are doubled up
      const pos = new Float32Array(flat.vertices * 3); for (let i = 0; i < flat.vertices; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = flat.f[i * STRIDE + k]; const w = weld(pos, null).idx, I = flat.idx, key = new Float64Array(I.length), rep = new Uint32Array(flat.vertices); for (let i = 0; i < flat.vertices; i++) rep[w[i]] = i; for (let i = 0; i < I.length; i++) { const a = w[I[i]], b = w[I[i % 3 === 2 ? i - 2 : i + 1]]; key[i] = Math.min(a, b) * 134217728 + Math.max(a, b); } const T = I.length / 3, nr = new Float32Array(T * 3); for (let t = 0; t < T; t++) { const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1; nr[t * 3] = x / l; nr[t * 3 + 1] = y / l; nr[t * 3 + 2] = z / l; }
      const by = new Uint32Array(I.length); for (let i = 0; i < by.length; i++) by[i] = i; by.sort((p, q) => key[p] - key[q]); const e = new Uint32Array(I.length * 2); let n = 0;
      for (let i = 0, j; i < by.length; i = j) { const k = key[by[i]]; for (j = i + 1; j < by.length && key[by[j]] === k; j++); const a = Math.floor(k / 134217728), b = k - a * 134217728; if (a === b) continue;
        if (j - i === 2) { const p = Math.floor(by[i] / 3) * 3, q = Math.floor(by[i + 1] / 3) * 3; if (nr[p] * nr[q] + nr[p + 1] * nr[q + 1] + nr[p + 2] * nr[q + 2] > .9995) continue; } // the diagonal across a flat face is not drawn
        e[n++] = rep[a]; e[n++] = rep[b]; }
      m.lineN = n; m.lineVao = this.layout(m.vbo); m.lines = g.hold('Buffer', gl.createBuffer(), n * 4); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.lines); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, e.subarray(0, n), gl.STATIC_DRAW); gl.bindVertexArray(null); }
    const q = g.use('line'), c = o.wire.colour; q.area = base.uArea; g.set(q, { ...base, uCol: [0, 0, 0, 0] }); gl.colorMask(false, false, false, false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1); all(0, N); gl.disable(gl.POLYGON_OFFSET_FILL); gl.colorMask(true, true, true, true); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.bindVertexArray(m.lineVao); const vp = gl.getParameter(gl.VIEWPORT), W = clamp(Math.round(o.wire.width || 1), 1, 4), VP = base.uVP, line = (f, a) => { gl.depthFunc(f); g.set(q, { uCol: [...c.map(x => x * a), a] }); for (let dy = 0; dy < W; dy++) for (let dx = 0; dx < W; dx++) { if (W > 1) { const ox = (dx - (W - 1) / 2) * 2 / vp[2], oy = (dy - (W - 1) / 2) * 2 / vp[3], v = VP.slice(); for (let k = 0; k < 4; k++) { v[k * 4] += ox * VP[k * 4 + 3]; v[k * 4 + 1] += oy * VP[k * 4 + 3]; } g.set(q, { uVP: v }); } gl.drawElements(gl.LINES, m.lineN, gl.UNSIGNED_INT, 0); } if (W > 1) g.set(q, { uVP: VP }); }; const thick = clamp(Math.sqrt(q.area * .08 / Math.max(1, m.lineN)), .07, .95); if (!o.wire.hidden) line(gl.GREATER, .22 * thick); line(gl.LEQUAL, thick); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND);
  }

  // ---- the path tracer
  traceSet(w, h, old) { if (old && old.w === w && old.h === h) return old; this.dropTrace(old); const { g, gl } = this, f = g.blend32 ? gl.RGBA32F : gl.RGBA16F, T = { w, h }; T.t = [0, 1, 2, 3].map(() => g.tex2(w, h, f, 0, 0, null, gl.NEAREST)); T.fb = T.t.map(t => g.fbo([t])); T.k = [0, 0]; T.gn = 0; T.c = [0, 1].map(() => g.tex2(w, h, gl.RGBA16F, 0, 0, null, gl.NEAREST)); T.cf = T.c.map(t => g.fbo([t])); T.outT = g.tex2(w, h, gl.RGBA16F, 0, 0, null, gl.LINEAR); T.out = g.fbo([T.outT]); T.n = 0; T.row = 0; return T; }
  dropTrace(T) { if (T) this.g.free(T.x, T.xf, T.t, T.fb, T.c, T.cf, T.outT, T.out); }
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
  catches() { return this.flat.parts.includes(2); }
  // some rows of one or more samples. vw, vh: the part of the target in use; full, off: where this part sits in the whole picture
  traceSetup(s, spp, full, off) {
    const { m } = this, o = s.options, L = this.light(s), cam = this.view(s.camera, full[0], full[1], null, true), b = this.flat.bounds; if (this.floorKey !== JSON.stringify(o.floor)) this.setFloor(o); const fl = this.floorAt(o);
    return { ...L, ...this.extras(s), ...this.volumes(s, cam), uPart: 0, uThree: 3, uNodes: m.nodes, uTris: m.tris, uVerts: m.verts, uIdx: m.idx, uEmit: m.emit, uCdf: this.sky.cdf, uCdfN: this.sky.n, uMat: m.mat, uTexC: m.colours, uTexD: m.data, uTexN: m.sizes, uCam: cam.m, uLens: [cam.hw, cam.hh, cam.ox, cam.oy], uOpt: [cam.kind, cam.kind === 1 && s.camera.near == null && (thick(volumeOf(s.world.fog)) || this.flat.volumes.length) ? 0 : cam.clip, o.clamp || 0, s.back[3] === .4 ? 1 : 0], uRes: full, uOff: off, uDof: cam.dof, uFloor: fl, uCentre: b.centre, uFloorM: this.flat.materials.length, uFirst: 0, uSpp: spp, uSeed: s.seed || 1, uBounces: o.bounces, uClearG: o.clearGlassShadows, uMax: spp * ((o.bounces * 2 + 3) * ((this.seeThrough ? 2 : 1) + (this.flat.volumes.length ? 2 : 0)) + (this.skin ? 90 : 0)) + 8, uPick: this.share, uStill: false };
  }
  traceRows(T, s, spp, rows, vw, vh, full, off) {
    const { g, gl } = this, vals = { ...this.traceSetup(s, spp, full, off), uFirst: T.n }; gl.bindFramebuffer(gl.FRAMEBUFFER, T.fb[T.side]); gl.viewport(0, 0, vw, vh); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.colorMask(true, true, true, true); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE); gl.enable(gl.SCISSOR_TEST); const n = Math.min(rows, vh - T.row); gl.scissor(0, T.row, vw, n);
    const q = g.use(s.prog.trace); g.set(q, { ...vals, uCatch: 0 }); if (this.catches() && !T.x) { const f = g.blend32 ? gl.RGBA32F : gl.RGBA16F; T.x = [0, 1].map(() => g.tex2(T.w, T.h, f, 0, 0, null, gl.NEAREST)); T.xf = T.x.map(t => g.fbo([t])); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); for (const b of T.xf) { gl.bindFramebuffer(gl.FRAMEBUFFER, b); gl.clear(gl.COLOR_BUFFER_BIT); } gl.enable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, T.fb[T.side]); g.set(q, vals); }
    g.tri(); if (this.catches()) for (const i of [0, 1]) { gl.bindFramebuffer(gl.FRAMEBUFFER, T.xf[i]); g.set(q, { uCatch: i + 1 }); g.tri(); } // the same light with everything there, then with only the catchers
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
    const obj = [], S = 1024, mt = flat.materials.map(x => x.index || 0); for (const it of flat.items) obj[flat.u[it.v * STRIDE + 11]] = flat.model.nodes[it.node].index || 0; const t = g.tex2(Math.min(w, S), Math.min(h, S), gl.RGBA32F, 0, 0, null, gl.NEAREST), fb = g.fbo([t]); try {
      for (const what of new Set(names.map(n => WHAT[n][0]))) { const spp = what === 2 ? 1 : 32; for (let y0 = 0; y0 < h; y0 += S) for (let x0 = 0; x0 < w; x0 += S) {
        const vw = Math.min(S, w - x0), vh = Math.min(S, h - y0), step = Math.max(1, Math.floor(2e6 / spp / vw)); for (let r = 0; r < vh; r += step) { stop(); const vals = this.traceSetup({ ...s, mode: 'rendered' }, spp, [w, h], [x0, y0]), q = g.use(s.prog.guide); g.flat(fb, vw, vh); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, r, vw, Math.min(step, vh - r)); g.set(q, { ...vals, uWhat: what, uStill: what === 2 }); g.tri(); gl.disable(gl.SCISSOR_TEST); await g.done(); }
        const px = await g.read(fb, 0, 0, vw, vh, true); for (let y = 0; y < vh; y++) { const row = flip ? y0 + y : h - 1 - y0 - y; for (let x = 0; x < vw; x++) { const a = (y * vw + x) * 4, b = row * w + x0 + x; if (what === 2) { const hit = px[a + 3] > .5; if (out.depth) out.depth[b] = hit ? px[a] : 1e10; if (out.objectIndex) out.objectIndex[b] = hit && obj[px[a + 1] - 1] || 0; if (out.materialIndex) out.materialIndex[b] = hit && mt[px[a + 2] - 1] || 0; } else { const o = out[{ 1: 'normal', 3: 'albedo', 4: 'diffuseColour', 5: 'glossyColour', 6: 'transmissionColour' }[what]]; for (let k = 0; k < 3; k++) o[b * 3 + k] = px[a + k] / spp; } } } } }
      for (const n of light) out[n] = await this.lightPass(LIGHT[n][0], s, w, h, flip, stop, want);
      // the surface's own colour comes out of the light. Where a surface has none to divide by, it counts as white, so that colour times light is always the picture
      for (const c of ['diffuseColour', 'glossyColour', 'transmissionColour']) { const C = out[c], of = light.filter(n => LIGHT[n][1] === c).map(n => out[n]); if (C && of.length) for (let i = 0; i < C.length; i++) { if (C[i] < 1e-4 && of.some(L => L[i] > 0)) C[i] = 1; if (C[i] > 0) for (const L of of) L[i] /= C[i]; } }
    } finally { g.free(t, fb); } return out;
  }
  async ready(stop, s) { await this.tree(); stop(); if (this.treeAt !== this.geometry) await this.tree(); while (!(s.prog = this.plan(s, false))) { await soon(true); stop(); } this.g.use(s.prog.trace); this.g.use(s.prog.guide); await this.g.done(); stop(); }
  develop(T, s, vw, vh) { // clean, then turn light into a picture
    const { g, gl } = this, o = s.options, cnt = T.n, own = { uS: T.t[0], uS2: T.t[1], uA: T.t[2], uN: T.t[3], uCount: [T.k[0], T.k[1], T.gn, 0] }, fade = o.denoise && (!s.live || g.ready('clean0') && g.ready('clean')) ? clamp(1 - Math.log2(cnt / 200) / 3.5, 0, 1) : 0; let from = null; // the smoothing fades away as samples build up
    if (fade > 0) { g.flat(T.cf[0], T.w, T.h); gl.viewport(0, 0, vw, vh); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, vw, vh); let q = g.use('clean0'); g.set(q, own); g.tri(); let a = 0; q = g.use('clean'); const K = cnt < 4 ? 5 : cnt < 32 ? 3 : 2; for (const st of cnt < 32 ? [1, 2, 4, 8, 16] : cnt < 128 ? [1, 2, 4] : [1, 2]) { gl.bindFramebuffer(gl.FRAMEBUFFER, T.cf[1 - a]); g.set(q, { uC: T.c[a], uN: T.t[3], uCount: T.gn, uK: K, uStep: st }); g.tri(); a = 1 - a; } gl.disable(gl.SCISSOR_TEST); from = T.c[a]; }
    g.flat(T.out, T.w, T.h); gl.viewport(0, 0, vw, vh); const q = g.use('show'); g.set(q, { ...own, uCaught: this.catches() && !!T.x, uX1: T.x && T.x[0], uX2: T.x && T.x[1], uC: from, uClean: fade, uBack: s.back[3] === 1 ? s.back : [0, 0, 0, 0], uExp: Math.pow(2, o.exposure), uView: s.linear ? 4 : viewNo(o.view) }); g.tri();
  }
  // backdrop: alpha 1 = flat colour, .4 = the world itself, 0 = see-through
  backOf(world, transparent, mode) { if (transparent) return [0, 0, 0, 0]; if (!world.background && world.visible !== false && world.type === 'kitchen' && (mode === 'wireframe' || mode === 'solid')) return [.035, .04, .045, 1]; if (world.background) return [...world.background.slice(0, 3), 1]; return world.visible === false ? [0, 0, 0, 0] : [0, 0, 0, .4]; }

  // ---- a finished picture
  // Get modes ready before anybody asks for them: the shaders in the background, then one draw of a few dots, out of sight, so the first real one does not stop the page.
  async prepare(modes = [this.mode]) {
    for (const mode of [].concat(modes)) { if (!MODES.includes(mode)) throw new FuseError('unsupported', `There is no mode called ${mode}.`); this.check(); const names = ['shade', 'join', 'copy', 'geo', 'shadow', 'spec', 'resize', ...(mode === 'wireframe' ? ['line'] : [])]; names.forEach(n => this.g.start(n)); while (!names.every(n => this.g.ready(n))) { await soon(true); this.check(); }
      for (const n of names) { this.g.use(n); await soon(); this.check(); } if (!this.flat) continue; if (mode === 'rendered') { await this.render({ width: 16, height: 16, mode, samples: 1 }); continue; }
      await this.lock(async () => { this.check(); if (!this.flat) return; const s = { ...this.now(), mode }, drawn = this.drawn, F = this.frameSet(16, 16, null, mode === 'stylised' ? 0 : this.g.ms); try { this.drawTriangles(F, s, 0); await this.g.done(); this.check(); if (mode !== 'stylised') { this.drawTriangles(F, s, 1); await this.g.done(); } } finally { this.dropFrame(F); this.drawn = drawn; } }); } this.touch();
  }
  // is a box in the live view? For a list of your own; pad .25 widens the sides by a quarter
  inView(pad = 0) { if (!this.flat) return () => true; const c = this.canvas, cam = this.view(this.camera, c.width || 1, c.height || 1, null); return edgesOf(M.mul(cam.P(), cam.V), pad); }
  render(set = {}) { return this.lock(async () => { this.busy = true; try { this.settle(); return await this.renderNow(set); } finally { this.busy = false; this.catchUp(); } }); }
  async renderNow(set) {
    this.check(); if (!this.flat) throw new FuseError('bad-file', 'Open a model first.'); const w = Math.round(set.width || this.canvas.width), h = Math.round(set.height || this.canvas.height), mode = set.mode || this.mode, t0 = performance.now(), float = set.output === 'float'; if (!MODES.includes(mode)) throw new FuseError('unsupported', `There is no mode called ${mode}.`); if (!(w > 0 && h > 0) || w > 16384 || h > 16384) throw new FuseError('too-big', 'Choose a size between 1 and 16384 dots.'); if (mode !== 'rendered' && Math.max(w, h) > this.g.maxRb) throw new FuseError('too-big', `This graphics card can only draw this mode up to ${this.g.maxRb} dots.`);
    const world = set.world ? { type: 'studio', strength: 1, rotation: 0, ...set.world } : { ...this.world, visible: this.world.visible }; checkWorld(world); const options = mergeOptions(this.options, { grid: false, ...set }), raw = float && (mode === 'preview' || mode === 'rendered'); if (float && !raw) options.view = 'standard';
    const s = { mode, options, camera: { ...(set.camera || this.camera) }, lights: set.lights !== undefined ? set.lights && set.lights.map(x => ({ ...x })) : this.lights, world, back: this.backOf(world, set.transparent, mode), seed: set.seed || 1, linear: raw, split: (set.passes || []).some(n => LIGHT[n] || / *Colour$/.test(n)) }, want = Math.max(1, Math.round(set.samples ?? (mode === 'rendered' ? options.samples : 16))), stop = () => { if (set.signal && set.signal.aborted) throw new FuseError('abort', 'The picture was stopped.'); this.check(); };
    const before = this.poseAt, anim = this.anim; if (set.time != null) this.pose(set.animation || 0, set.time); let last = performance.now(); const every = set.pictureEvery || 1000, say = (n, frac) => { if (set.onProgress) set.onProgress({ samples: n, of: want, fraction: frac, ms: performance.now() - t0 }); };
    const finish = (px, n) => ({ width: w, height: h, data: this.tidy(px, w, h, float, raw, !!set.flip), samples: n, ms: performance.now() - t0, mode, stats: { card: this.g.card, triangles: this.flat.triangles, gpuBytes: this.g.bytes, shaderMs: (s.prog && this.g.progs[s.prog.trace] || {}).ms } }), done = async r => { if (set.passes && set.passes.length) { r.passes = await this.passes(set.passes, s, w, h, !!set.flip, stop, mode === 'rendered' ? want : 64); r.ms = performance.now() - t0; } return r; }; try {
      if (mode !== 'rendered' && ['equirect', 'fisheye'].includes(s.camera.projection)) throw new FuseError('unsupported', 'Only Rendered can draw with that kind of camera.');
      if (mode !== 'rendered') {
        const st = mode === 'stylised', cell = st ? Math.max(1, Math.round(h / options.stylised.rows)) : 1, fw = Math.ceil(w / cell), fh = Math.ceil(h / cell), n = st ? 1 : want, F = this.shot && this.shot.F ? this.shot.F : null; this.shot = this.shot || {}; const S = this.shot.F = this.frameSet(fw, fh, F, 0); for (let i = 0; i < n; i++) { stop(); this.drawTriangles(S, s, i); if (i % 4 === 3 || i === n - 1) { await this.g.done(); say(i + 1, (i + 1) / n); } if (set.onPicture && i < n - 1 && performance.now() - last > every) { set.onPicture(finish(await this.g.read(S.acc, 0, 0, w, h, true), i + 1)); last = performance.now(); } }
        let px = await this.g.read(S.acc, 0, 0, fw, fh, true); if (cell > 1) { const o = new Float32Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = (y * w + x) * 4, b = ((y / cell | 0) * fw + (x / cell | 0)) * 4; o[a] = px[b]; o[a + 1] = px[b + 1]; o[a + 2] = px[b + 2]; o[a + 3] = px[b + 3]; } px = o; } return done(finish(px, n));
      }
      await this.ready(stop, s);
      // big pictures are done a piece at a time so memory stays small
      const LIM = 2400000, edge = options.denoise ? 24 : 0, nx = w * h <= LIM ? 1 : Math.ceil(w / 1600), ny = w * h <= LIM ? 1 : Math.ceil(h / 1400), cw = Math.ceil(w / nx), ch = Math.ceil(h / ny), one = nx * ny === 1, px = new Float32Array(w * h * 4); this.shot = this.shot || {}; let slow = 0;
      for (let k = 0; k < nx * ny; k++) {
        const x0 = (k % nx) * cw, y0 = Math.floor(k / nx) * ch, x1 = Math.min(w, x0 + cw), y1 = Math.min(h, y0 + ch); if (x1 <= x0 || y1 <= y0) continue; const ax = one ? 0 : Math.max(0, x0 - edge), ay = one ? 0 : Math.max(0, y0 - edge), vw = (one ? w : Math.min(w, x1 + edge)) - ax, vh = (one ? h : Math.min(h, y1 + edge)) - ay, T = this.shot.T = this.traceSet(one ? w : Math.min(w, cw + 2 * edge), one ? h : Math.min(h, ch + 2 * edge), this.shot.T); this.clearTrace(T);
        const grab = async () => { this.develop(T, s, vw, vh); const r = await this.g.read(T.out, x0 - ax, y0 - ay, x1 - x0, y1 - y0, true); for (let y = 0; y < y1 - y0; y++) px.set(r.subarray(y * (x1 - x0) * 4, (y + 1) * (x1 - x0) * 4), ((y0 + y) * w + x0) * 4); };
        while (T.n < want) { stop(); if (!this.cost) this.cost = 20 / 40000; const goal = set.slice || 45, area = vw * vh, spp = Math.max(1, Math.min(want - T.n, T.row ? T.spp : Math.floor(goal / (this.cost * area)), 8)), rows = Math.max(1, Math.min(vh, Math.floor(goal / (this.cost * vw * spp)))), r0 = T.row; T.spp = spp; const t = performance.now(); this.traceRows(T, s, spp, rows, vw, vh, [w, h], [ax, ay]); await this.g.done(); const ms = performance.now() - t, did = Math.min(rows, vh - r0) * vw * spp, c = ms / did; slow = Math.max(slow, ms); this.cost = clamp(c, this.cost * .5, this.cost * 4); if (T.row === 0 || performance.now() - last > 250) say(T.n, (k + (T.n + T.row / vh * spp) / want) / nx / ny); if (set.onPicture && T.row === 0 && T.n < want && performance.now() - last > every) { await grab(); set.onPicture(finish(px.slice(), T.n)); last = performance.now(); } }
        await grab();
      } const r = finish(px, want); r.stats.slowestDrawMs = slow; return done(r);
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
    this.drawing = true; this.lock(async () => { if (this.lost || !this.flat || !this.running) return; let more = false; try { more = await this.step(t); if (this.overDirty) { const l = this.shown; if (l && this.g.held.has(l[0])) this.present(...l); more = more || this.overDirty; } } catch (e) { if (this.lost || this.gl.isContextLost()) return; this.running = false; this.emit('error', e); } finally { this.drawing = false; } if (more) this.wake(); }).finally(() => { this.drawing = false; });
  }
  async step() {
    const a = this.anim, now = performance.now(), info = this.info; if (this.onTick) this.onTick(now); if (a.playing && info.animations[a.index]) { a.time = (a.time + Math.min(.1, (now - a.last) / 1000)) % Math.max(.001, info.animations[a.index].seconds); a.last = now; this.n = 0; } if ((a.playing || a.time > 0) && info.animations[a.index]) { const k = this.poseAt; this.pose(a.index, a.time); if (k !== this.poseAt) { this.n = 0; if (this.m.lines) { this.g.free(this.m.lines, this.m.lineVao); this.m.lines = null; } } }
    const s = this.now(), glide = this.options.steady && this.mode !== 'rendered' && this.mode !== 'stylised' && (a.playing || now - (this.moved || 0) < 180), cut = glide ? STEADY[this.pace.step] : 1, W = Math.max(8, Math.round(this.canvas.width * this.options.resolution * cut)), H = Math.max(8, Math.round(this.canvas.height * this.options.resolution * cut)); if (this.mode === 'rendered' && !a.playing) { s.live = true; s.prog = this.plan(s); if (s.prog && this.treeAt === this.geometry && this.g.ready('show')) return this.stepTrace(s, W, H, now); if (this.treeAt !== this.geometry && now - (this.editedAt || 0) > 250) this.tree(); /* not between the strokes of an edit */ this.emit('progress', { state: 'preparing', samples: 0, of: this.options.samples }); this.waitingTrace = true; }
    const pre = this.mode === 'rendered'; if (pre) s.mode = 'preview'; const styl = s.mode === 'stylised', cell = styl ? Math.max(1, Math.round(this.canvas.height / this.options.stylised.rows)) : 1, w = styl ? Math.ceil(this.canvas.width / cell) : W, h = styl ? Math.ceil(this.canvas.height / cell) : H, most = styl ? 1 : 24; this.live = this.live || {}; if (this.key !== s.mode + w + 'x' + h) { this.n = 0; this.key = s.mode + w + 'x' + h; }
    if (!['shade', 'join', 'copy', 'geo', 'shadow', 'spec'].every(k => this.g.ready(k))) return true; // the page stays free while these compile
    if (this.n < most) { const F = this.live.F = this.frameSet(w, h, this.live.F, styl ? 0 : this.g.ms), t0 = performance.now(); if (!this.n) this.seedN = 0; this.drawTriangles(F, s, this.n); this.present(F.accT, styl ? [this.canvas.width / cell / w, this.canvas.height / cell / h] : [1, 1], styl); this.n++; await this.g.done(); this.frameMs = performance.now() - t0; if (glide) this.pace.frame(this.frameMs); if (!pre) this.emit('progress', { state: this.n >= most ? 'done' : 'drawing', samples: this.n, of: most, ms: this.frameMs }); return true; } return a.playing || pre || glide;
  }
  async stepTrace(s, W, H, now) {
    this.live = this.live || {}; const L = this.live; if (this.waitingTrace) this.n = 0; /* Preview was up meanwhile: what was traced before it is of another model or shape */ this.waitingTrace = false; if (this.tracing !== s.prog.trace) { if (this.n && this.tracing && s.prog.full) this.keep = Math.min(16, s.options.samples); this.tracing = s.prog.trace; this.n = 0; } const moving = now - (this.moved || 0) < 180, t0 = performance.now(); if (!this.cost) this.cost = 14 / 30000; let k = 1; if (moving) k = clamp(Math.ceil(Math.sqrt(16 / this.cost / (W * H)) * 8) / 8, .125, 1); const vw = Math.max(8, Math.round(W * k)), vh = Math.max(8, Math.round(H * k)), T = L.T = this.traceSet(W, H, L.T); if (this.n === 0 || T.vw !== vw) { if (this.n === 0 || !moving) { this.clearTrace(T); T.vw = vw; T.vh = vh; this.began = now; this.n = 1; } }
    if (T.n >= s.options.samples && !s.prog.full) return true; if (T.n >= s.options.samples) { if (!T.told) { T.told = true; this.emit('progress', { state: 'done', samples: T.n, of: s.options.samples, ms: performance.now() - this.began }); } return moving; } T.told = false;
    const goal = moving ? 14 : 22, area = T.vw * T.vh, spp = Math.max(1, Math.min(s.options.samples - T.n, T.row ? T.spp : Math.floor(goal / (this.cost * area)), 8)), rows = Math.max(1, Math.min(T.vh, Math.floor(goal / (this.cost * T.vw * spp)))), r0 = T.row; T.spp = spp; const whole = this.traceRows(T, s, spp, rows, T.vw, T.vh, [T.vw, T.vh], [0, 0]); await this.g.done(); const ms = performance.now() - t0; this.cost = clamp(ms / (Math.min(rows, T.vh - r0) * T.vw * spp), this.cost * .5, this.cost * 4); if (this.n === 0) return true;
    if (moving || T.n >= (this.keep || 0)) this.keep = 0; // the quick picture stays up until the full one has caught up
    if (whole && !this.keep && (T.n <= 16 || now - (T.shown || 0) > 220 || T.n >= s.options.samples)) { T.shown = now; this.develop(T, s, T.vw, T.vh); this.present(T.outT, [T.vw / T.w, T.vh / T.h], false); this.emit('progress', { state: T.n >= s.options.samples && s.prog.full ? 'done' : 'rendering', quick: !s.prog.full, samples: T.n, of: s.options.samples, ms: performance.now() - this.began }); } return true;
  }
  present(tex, box, hard) { const { g, gl, canvas: c } = this; g.flat(null, c.width, c.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindTexture(gl.TEXTURE_2D, tex); const f = hard ? gl.NEAREST : gl.LINEAR; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); const q = g.use('copy'); g.set(q, { uC: tex, uBox: [0, 0, ...box] }); g.tri(); this.shown = [tex, box, hard]; this.drawOverlay(); }
  dispose() { if (this.dead) return; this.stop(); this.dead = true; clearTimeout(this.settling); this.job++; this.canvas.removeEventListener('webglcontextlost', this.onLost); this.canvas.removeEventListener('webglcontextrestored', this.onBack); this.queue.then(() => { this.drop(); this.g.freeAll(); if (this.own) { const x = this.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } }); }
}

const blankCanvas = () => typeof OffscreenCanvas !== 'undefined' && !(typeof document !== 'undefined') ? new OffscreenCanvas(16, 16) : Object.assign(document.createElement('canvas'), { width: 16, height: 16 });
let known = null;
const FuseEngine = {
  VERSION: '0.9.0', MODES, PRESETS, WORLDS, VIEWS,
  supported() { if (known) return known; try { const c = blankCanvas(), g = new GL(c, {}); known = { ok: true, reason: '', card: g.card }; g.freeAll(); const x = g.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch (e) { known = { ok: false, reason: e.message, card: '' }; } return known; },
  async create(canvas, options) { if (canvas && !canvas.getContext) { options = canvas; canvas = options.canvas; } return new Engine(canvas || blankCanvas(), { ...options, own: !canvas }); },
  fromBlender: m => { const o = [...m]; for (let c = 0; c < 4; c++) { o[c * 4 + 1] = m[c * 4 + 2]; o[c * 4 + 2] = -m[c * 4 + 1]; } return o; }
};
// the lamps that go with the current surroundings, for a model whose own lamps are turned off
FuseEngine.programs = PROGRAMS; FuseEngine.partsOf = partsOf; FuseEngine.trim = trim; FuseEngine.order = on => made('trace', on).slice(6); // for tests
FuseEngine.rig = e => e.flat ? rig(e.world, e.flat.bounds) : null;

// ---- for editors: change a loaded model where it lies, find what is under the pointer, and lay lines and handles over the picture
const COS35 = Math.cos(35 * Math.PI / 180), unsure = m => new FuseError('unsupported', m);
const numbers = (a, what, each, many) => {
  if (!a || typeof a !== 'object' || typeof a.length !== 'number') throw unsure(`${what} must be a list of numbers.`); if (a.length % each || many != null && a.length !== many * each) throw unsure(`${what} must hold ${many === 1 ? each + ' numbers' : `${each} numbers for each ${many != null ? 'corner, ' + many * each + ' in all' : 'one'}`}, not ${a.length}.`);
  let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * 0; if (s !== 0) throw unsure(`${what} holds something that is not a number, at ${Array.from(a).findIndex(v => !Number.isFinite(v))}.`); return a;
};
// a node or a mesh by its place in the file, or by the first with that name
const findIn = (list, target, what) => { const i = typeof target === 'number' ? target : list.findIndex(x => x && x.name === target); if (!list[i]) throw unsure(`There is no ${what} called ${target}.`); return i; };

// What an edit asks for, checked before anything is touched. Numbering is the caller's own: `from` leads back to it where corners were split on opening.
function checkMesh(p, d) {
  if (!d || typeof d !== 'object') throw unsure('Say what to change: positions, normals, colours, uvs or indices.'); const now = p.from ? p.given : p.pos.length / 3, r = d.range; let start = 0, count, n = now;
  if (r) { start = r.start; count = r.count; if (!Number.isInteger(start) || !Number.isInteger(count) || start < 0 || count < 1 || start + count > now) throw unsure(`That range is outside the mesh, which has ${now} corners.`); if (d.indices) throw unsure('A range is for corners only: send indices without one.'); }
  else { if (d.positions) n = numbers(d.positions, 'positions', 3).length / 3; count = n; }
  if (!n) throw unsure('A mesh cannot be emptied: hide its node with setVisible() instead.'); if (d.positions) numbers(d.positions, 'positions', 3, count); if (d.normals) numbers(d.normals, 'normals', 3, count); if (d.uvs) numbers(d.uvs, 'uvs', 2, count);
  if (d.colours) numbers(d.colours, 'colours', d.colours.length === count * 3 ? 3 : 4, count); if (!d.positions && !d.normals && !d.uvs && !d.colours && !d.indices) throw unsure('Say what to change: positions, normals, colours, uvs or indices.');
  let idx = d.indices || null; if (idx) { if (!idx.length || idx.length % 3) throw unsure('indices must hold three numbers for each triangle.'); for (let i = 0; i < idx.length; i++) if (!(idx[i] >= 0 && idx[i] < n) || idx[i] % 1) throw unsure(`indices points at a corner that is not there, at ${i}.`); const was = p.from || p.idx; if (n === now && idx.length === was.length) { let i = 0; while (i < idx.length && idx[i] === was[i]) i++; if (i === idx.length) idx = null; } }
  else if (n !== now) { if (n % 3) throw unsure('Send indices when the number of corners changes.'); idx = Uint32Array.from({ length: n }, (_, i) => i); }
  if (n !== now && (p.joints || p.targets.length)) throw unsure('The number of corners in a skinned or morphing mesh cannot change: open the model again.'); return { start, count, n, idx };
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

// ---- what is laid over the picture. This part only keeps the list; the engine draws it.
class Overlay {
  constructor(changed = () => { }) { this.items = new Map; this.changed = changed; this.version = 0; this.old = []; }
  get ids() { return [...this.items.keys()]; }
  set(id, d) {
    if (!d || typeof d !== 'object') throw unsure('Say what to draw: lines, points or triangles.'); const take = (k, each) => d[k] && d[k].length ? Float32Array.from(numbers(d[k], k, each)) : null, c = numbers(d.colour || [1, 1, 1, 1], 'colour', d.colour && d.colour.length === 3 ? 3 : 4), depth = d.depth || 'test', size = (v, or) => { if (v == null) return or; if (!(v > 0 && v < 1e4)) throw unsure('width and size are in pixels, above 0.'); return v; }; if (depth !== 'test' && depth !== 'always') throw unsure("depth is 'test' or 'always'.");
    if (c.length < 3) throw unsure('colour is [r, g, b, a].'); const it = { triangles: take('triangles', 9), lines: take('lines', 6), points: take('points', 3), colour: [c[0], c[1], c[2], c[3] ?? 1], width: size(d.width, 1), size: size(d.size, 6), depth, matrix: d.matrix ? matrixOf(d.matrix) : null, card: null }; this.shelve(id); this.items.set(id, it); this.touch(); return this;
  }
  remove(id) { if (!this.items.has(id)) return false; this.shelve(id); this.items.delete(id); this.touch(); return true; }
  clear() { if (!this.items.size) return; for (const id of this.ids) this.shelve(id); this.items.clear(); this.touch(); }
  shelve(id) { const it = this.items.get(id); if (it && it.card) this.old.push(it.card); }
  touch() { this.version++; this.changed(); }
}

const EDIT = {
  // Edits are taken at once. While a finished picture is being drawn they wait for it, so it is all of one shape.
  edit(fn, copy) { if (this.dead) this.check(); if (!this.flat) throw new FuseError('bad-file', 'Open a model first.'); if (this.busy) { const flat = this.flat; if (copy) copy(); this.later.push(() => { if (this.flat === flat) fn(); }); } else fn(); },
  catchUp() { for (const f of this.later.splice(0)) try { if (!this.dead) f(); } catch (e) { this.emit('error', e); } },
  // the card has the new shape: everything worked out from the old one is out of date, but nothing is worked out again until it is wanted
  altered(lines) {
    const { m, flat } = this; this.geometry++; this.editedAt = performance.now(); this.info.bounds = flat.bounds; this.info.triangles = flat.triangles; this.info.vertices = flat.vertices; if (m) { m.parts = null; m.inKey = null; if (lines && m.lines) { m.linesOld = true; if (this.mode !== 'wireframe' || lines === 'now') this.settle(); else { clearTimeout(this.settling); this.settling = setTimeout(() => { if (!this.busy && this.settle()) this.touch(); }, 250); } } } this.touch();
  },
  // the list of edges is slow to make, so while a mesh is being shaped the old one is kept until the hand stops
  settle() { const m = this.m; if (!m || !m.linesOld) return false; m.linesOld = false; this.g.free(m.lines, m.lineVao); m.lines = null; return true; },
  get onCard() { return !this.lost && !this.gl.isContextLost() && this.m; },
  sendCorners(from, to) { const { gl, m, flat } = this; gl.bindBuffer(gl.ARRAY_BUFFER, m.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, from * STRIDE * 4, flat.u, from * STRIDE, (to - from) * STRIDE); },
  sendOrder(from, count) { const { gl, m, flat } = this; flat.indexChanged = false; gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ibo); gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, from * 4, flat.idx, from, count); },
  sendAll() { const { g, gl, m, flat } = this; flat.indexChanged = false; gl.bindVertexArray(null); for (const [kind, b, d] of [[gl.ARRAY_BUFFER, m.vbo, flat.buf], [gl.ELEMENT_ARRAY_BUFFER, m.ibo, flat.idx]]) { gl.bindBuffer(kind, b); gl.bufferData(kind, d, gl.DYNAMIC_DRAW); const h = g.held.get(b); if (h) { g.bytes += d.byteLength - h.bytes; h.bytes = d.byteLength; } } },

  updateMesh(target, data) {
    let mesh, p; const find = () => { const flat = this.flat, all = flat.model.meshes; mesh = findIn(all, target, 'mesh'); const prims = all[mesh].prims, k = data && data.part != null ? data.part : prims.length > 1 ? -1 : 0; p = prims[k]; if (!p) throw unsure(prims.length > 1 ? `${all[mesh].name} has ${prims.length} parts, one for each material: say which with part, from 0.` : `${all[mesh].name} has no part ${k}.`); if (!flat.items.some(it => it.prim === p)) throw unsure(`${all[mesh].name} is not used in this scene.`); return checkMesh(p, data); };
    if (this.dead || !this.flat) return this.edit(() => { }); find(); this.edit(() => this.reshape(p, data, find()), () => { data = { ...data, range: data.range && { ...data.range } }; for (const k of ['positions', 'normals', 'colours', 'uvs', 'indices']) if (data[k]) data[k] = data[k].slice(); });
  },
  reshape(p, d, { start, count, n, idx }) {
    const flat = this.flat, mine = flat.items.filter(it => it.prim === p), whole = count === n, mt = flat.materials[p.material] || MATERIAL(), wants = q => q.uv && mt.tex.normal && !mt.objectNormals, four = c => { const w = c.length / count; if (w === 4) return c; const o = new Float32Array(count * 4).fill(1); for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) o[i * 4 + k] = c[i * 3 + k]; return o; };
    if (!p.own) { for (const k of ['pos', 'nrm', 'uv', 'col', 'tan']) if (p[k]) p[k] = Float32Array.from(p[k]); p.own = true; } // the first edit takes a copy: the lists may be shared with another mesh
    if (idx) { // another set of triangles: made afresh, as when it was opened
      const same = n === (p.from ? p.given : p.pos.length / 3), was = (a, w) => { if (!a || !same) return null; if (!p.from) return a; const o = new Float32Array(n * w); for (let i = 0; i < p.from.length; i++) for (let k = 0; k < w; k++) o[p.from[i] * w + k] = a[i * w + k]; return o; };
      let q = { ...p, pos: d.positions ? Float32Array.from(d.positions) : was(p.pos, 3), nrm: d.normals ? Float32Array.from(d.normals) : null, uv: d.uvs ? Float32Array.from(d.uvs) : was(p.uv, 2), uv1: was(p.uv1, 2), col: d.colours ? Float32Array.from(four(d.colours)) : was(p.col, 4), tan: null, idx: Uint32Array.from(idx), from: null, near: null, tree: null };
      if (!q.nrm) q = p.joints || p.targets.length ? { ...q, nrm: normalsFor(q.pos, q.idx) } : { ...facet(q), from: q.idx, given: n }; if (wants(q)) q.tan = tangentsFor(q); let nv = 0, ni = 0; for (const it of flat.items) { const x = it.prim === p ? q : it.prim; nv += x.pos.length / 3; ni += x.idx.length; } if (nv > 2e7 || ni > 3e7) throw new FuseError('too-big', 'That would make the model too big: the limit is ten million triangles.');
      const fits = q.pos.length === p.pos.length && q.idx.length === p.idx.length; Object.assign(p, q); if (p.faced) outward(p); if (fits) for (const it of mine) { flat.u.fill(0, it.v * STRIDE, (it.v + it.n) * STRIDE); flat.join(it); flat.dress(it); } else flat.relay(p); flat.again(mine); for (const it of mine) it.tree = null;
      if (this.onCard) if (fits) for (const it of mine) { this.sendCorners(it.v, it.v + it.n); this.sendOrder(it.i, it.count); } else this.sendAll(); this.altered('now'); return;
    }
    // the same triangles: only the numbers change
    const N = p.pos.length / 3, F = p.from; let moved = null; if (!whole) { moved = []; if (F) { for (let i = 0; i < N; i++) if (F[i] >= start && F[i] < start + count) moved.push(i); } else for (let i = start; i < start + count; i++) moved.push(i); }
    if (d.positions && !d.normals && !p.near) p.near = meeting(p); const put = (a, s, w) => { if (!F) { a.set(s, start * w); return; } const go = i => { const j = (F[i] - start) * w; for (let k = 0; k < w; k++) a[i * w + k] = s[j + k]; }; if (moved) moved.forEach(go); else for (let i = 0; i < N; i++) go(i); };
    if (d.positions) { put(p.pos, d.positions, 3); if (p.tree) p.tree.old = true; } if (d.uvs) put(p.uv ||= new Float32Array(N * 2), d.uvs, 2); if (d.colours) put(p.col ||= new Float32Array(N * 4).fill(1), four(d.colours), 4);
    if (d.normals) { put(p.nrm, d.normals, 3); if (p.near) if (p.from) p.near.fresh = false; else p.near = null; } else if (d.positions) moved = shadeAgain(p, moved && moved.length * 2 < N ? moved : null);
    if (whole && (p.tan || wants(p)) && p.uv && (d.positions || d.normals || d.uvs)) p.tan = tangentsFor(p); if (moved && !moved.length) return; // a corner no triangle uses
    let lo = 0, hi = N; if (moved) { lo = N; hi = 0; for (const v of moved) { if (v < lo) lo = v; if (v >= hi) hi = v + 1; } } for (const it of mine) if (d.uvs || d.colours) flat.dress(it, moved); flat.again(mine, moved); if (this.onCard) for (const it of mine) this.sendCorners(it.v + lo, it.v + hi); this.altered(d.positions ? 'soon' : null);
  },

  setTransform(target, to) {
    if (this.dead || !this.flat) return this.edit(() => { }); const N = this.flat.model.nodes, i = findIn(N, target, 'node'); placeOf(N[i], to); this.edit(() => {
      const flat = this.flat; Object.assign(N[i], placeOf(N[i], to)); const under = flat.under(i), mine = flat.items.filter(it => { const s = N[it.node].skin; return under.has(it.node) || s >= 0 && flat.model.skins[s] && flat.model.skins[s].joints.some(j => under.has(j)); }); flat.pose(...flat.last, new Set(mine)); this.fileLights(); if (!mine.length) { this.touch(); return; }
      if (this.onCard) { const { gl, m } = this; if (flat.indexChanged) for (const it of mine) this.sendOrder(it.i, it.count); for (const it of mine) this.sendCorners(it.v, it.v + it.n); const O = this.turns(); if (O.length) { gl.bindTexture(gl.TEXTURE_2D, m.mat); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, m.turnAt, 1024, O.length / 4096, gl.RGBA, gl.FLOAT, O); } } this.altered(null);
    }, () => { to = to.length != null ? [...to] : JSON.parse(JSON.stringify(to, (k, v) => ArrayBuffer.isView(v) ? [...v] : v)); });
  },
  setVisible(target, on = true) {
    if (this.dead || !this.flat) return this.edit(() => { }); const i = findIn(this.flat.model.nodes, target, 'node'); this.edit(() => {
      const flat = this.flat, n = flat.model.nodes[i]; if (!!n.hidden === !on) return; n.hidden = !on; const mine = flat.items.filter(it => !!it.hidden !== flat.hides(it.node)); for (const it of mine) { it.hidden = !it.hidden; flat.join(it); if (this.onCard) this.sendOrder(it.i, it.count); } this.fileLights(); if (mine.length) this.altered('now'); else this.touch();
    });
  },

  // ---- between the page and the scene. x and y are CSS pixels from the canvas's top left corner.
  sight() { // the camera as the live view last had it, and how much of its picture the canvas shows: Stylised is drawn in big dots, and the last row may be cut
    const c = this.canvas, W = c.width || 1, H = c.height || 1, cell = this.mode === 'stylised' ? Math.max(1, Math.round(H / this.options.stylised.rows)) : 1, w = Math.ceil(W / cell), h = Math.ceil(H / cell), o = this.options; return { cam: this.view(this.camera, w, h, this.flat && o.floor && this.mode !== 'wireframe' ? this.floorAt(o)[0] : null), kx: W / cell / w, ky: H / cell / h, w: c.clientWidth || W, h: c.clientHeight || H };
  },
  unproject(x, y) {
    const { cam, kx, ky, w, h } = this.sight(), a = 2 * x / w * kx - 1, b = 2 * (1 - y / h) * ky - 1, m = cam.m, X = cam.ox + a * cam.hw, Y = cam.oy + b * cam.hh, off = k => m[k] * X + m[4 + k] * Y; if (cam.flat) { const n = cam.near; return { origin: [0, 1, 2].map(k => cam.eye[k] + off(k) + cam.fwd[k] * n), direction: V.norm(cam.fwd) }; } return { origin: [...cam.eye], direction: V.norm([0, 1, 2].map(k => off(k) + cam.fwd[k])) };
  },
  project(point) {
    const { cam, kx, ky, w, h } = this.sight(), v = M.point(cam.V, numbers(point, 'point', 3, 1)), z = -v[2], s = cam.flat ? 1 : z || 1e-12, a = (v[0] / s - cam.ox) / cam.hw, b = (v[1] / s - cam.oy) / cam.hh, x = (a + 1) / 2 / kx * w, y = (1 - (b + 1) / 2 / ky) * h; return { x, y, distance: z, seen: (cam.flat || z > 0) && x >= 0 && y >= 0 && x <= w && y <= h };
  },
  pick(x, y) {
    if (this.dead || !this.flat) return null; const flat = this.flat, { cam } = this.sight(), { origin: O, direction: D } = this.unproject(x, y), k = V.dot(D, cam.fwd), t0 = cam.flat ? 0 : cam.near / k, inf = this.camera.far ? (this.camera.far - (cam.flat ? cam.near : 0)) / k : 1e30, list = []; let best = null;
    for (const it of flat.items) { if (it.hidden) continue; let a = t0, b = inf; for (let j = 0; j < 3; j++) { const i = 1 / (D[j] || 1e-300), p = (it.lo[j] - O[j]) * i, q = (it.hi[j] - O[j]) * i; a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q)); } if (a <= b + Math.abs(b) * 1e-6) list.push([a, it]); } list.sort((p, q) => p[0] - q[0]);
    for (const [at, it] of list) { if (best && at > best.t) break; const h = this.pickIn(it, O, D, t0, best ? best.t : inf); if (h) best = { ...h, it }; } if (!best) return null;
    const { it, t, triangle } = best, c = [0, 1, 2].map(i => { const o = (it.v + it.prim.idx[triangle * 3 + i]) * STRIDE; return [flat.f[o], flat.f[o + 1], flat.f[o + 2]]; }), N = V.norm(V.cross(V.sub(c[1], c[0]), V.sub(c[2], c[0]))), n = flat.model.nodes[it.node]; return { node: it.node, mesh: n.mesh, part: flat.model.meshes[n.mesh].prims.indexOf(it.prim), triangle, position: V.add(O, V.mul(D, t)), normal: it.flipped ? V.mul(N, -1) : N, distance: t };
  },
  // Each mesh has one tree in its own space, shared by every node that shows it. A mesh that bends has one for each node, where its corners are now.
  pickIn(it, O, D, t0, t1) {
    const flat = this.flat, p = it.prim, n = flat.model.nodes[it.node], bends = p.targets.length || n.skin >= 0 && p.joints, own = bends ? it : p, pos = bends ? flat.f.subarray(it.v * STRIDE, (it.v + it.n) * STRIDE) : p.pos, S = bends ? STRIDE : 3; let q = own.tree; if (bends && q && q.at !== this.geometry) q.old = true;
    if (q && q.old) { refit(q.T, pos, S, p.idx); q.old = false; if (treeCost(q.T) > q.cost * 2.5) q = null; } if (!q) { const T = buildTree(pos, S, p.idx, STACK); q = own.tree = { T, cost: treeCost(T), old: false }; } q.at = this.geometry;
    if (bends) return nearest(q.T, pos, S, p.idx, O, D, t0, t1); const W = flat.world[it.node], size = Math.max(Math.abs(W[0]) + Math.abs(W[1]) + Math.abs(W[2]), 1e-30); if (Math.abs(M.det3(W)) < size ** 3 * 1e-18) return null; const I = M.inv(W); return nearest(q.T, pos, S, p.idx, M.point(I, O), [0, 1, 2].map(k => I[k] * D[0] + I[4 + k] * D[1] + I[8 + k] * D[2]), t0, t1);
  },

  // ---- the overlay, drawn at the canvas's own size on a layer of its own, then laid over whatever mode is showing. The layer is kept while nothing in it changes.
  drawOverlay() {
    const { g, gl, m, flat, canvas: c, overlay: all } = this, free = k => { if (k.g === g) g.free(...k.held); }; all.old.splice(0).forEach(free); if (!all.items.size || !m) { this.overDirty = false; return; } if (!g.ready('over') || !g.ready('shadow')) { this.overDirty = true; return; }
    const w = c.width, h = c.height; let L = this.layer; if (!L || L.g !== g || L.w !== w || L.h !== h) { if (L) free(L); const s = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA8, gl.SAMPLES), ms = s && s.length ? Math.min(4, s[0]) : 0, t = g.tex2(w, h, gl.RGBA8, 0, 0, null, gl.LINEAR), d = g.rb(w, h, gl.DEPTH_COMPONENT24, ms, 4), r = g.rb(w, h, gl.RGBA8, ms, 4), draw = g.fbo([r], d), out = g.fbo([t]); L = this.layer = { g, w, h, t, draw, out, held: [t, d, r, draw, out], key: '', shape: '' }; }
    const { cam, kx, ky } = this.sight(), span = cam.far - cam.near, [n, f] = cam.flat ? [cam.near - span * 4, cam.far + span * 4] : [this.camera.near ? cam.near : Math.min(cam.near, cam.far * 2e-4), this.camera.far ? cam.far : cam.far * 20], P = M.proj(cam.hw, cam.hh, cam.ox, cam.oy, n, f, cam.flat); for (let i = 0; i < 4; i++) { const v = i * 4; P[v] = P[v] / kx + P[v + 3] * (1 / kx - 1); P[v + 1] = P[v + 1] / ky + P[v + 3] * (1 / ky - 1); }
    const VP = M.mul(P, cam.V), shape = this.geometry + ' ' + VP.join(), key = shape + ' ' + all.version; if (key !== L.key) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, L.draw); gl.viewport(0, 0, w, h); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.colorMask(true, true, true, true); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); const list = [...all.items.values()];
      if (L.shape !== shape && list.some(i => i.depth === 'test')) { L.shape = shape; gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.colorMask(false, false, false, false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1); g.set(g.use('shadow'), { uVP: VP, uMat: m.mat, uTexC: m.colours, uTexN: m.sizes, uSeed: 0 }); gl.bindVertexArray(m.vao); if (flat.solidCount) gl.drawElements(gl.TRIANGLES, flat.solidCount, gl.UNSIGNED_INT, 0); gl.disable(gl.POLYGON_OFFSET_FILL); gl.colorMask(true, true, true, true); } // glass hides nothing
      gl.depthMask(false); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); const q = g.use('over'), dot = w / (c.clientWidth || w), srgb = v => { v = clamp(v, 0, 1); return v <= .0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - .055; };
      for (const it of list) { if (!it.card || it.card.g !== g) it.card = this.overlayOnCard(it); const a = clamp(it.colour[3], 0, 1), test = it.depth === 'test'; test ? gl.enable(gl.DEPTH_TEST) : gl.disable(gl.DEPTH_TEST); g.set(q, { uVP: it.matrix ? M.mul(VP, it.matrix) : VP, uHalf: [w / 2, h / 2], uNear: !test ? 0 : cam.flat ? 2e-4 : 2e-3, uCol: [...it.colour.slice(0, 3).map(v => srgb(v) * a), a] }); for (const { kind, vao, n } of it.card.sets) { g.set(q, { uKind: kind, uWide: (kind === 2 ? it.size : it.width) * dot / 2 }); gl.bindVertexArray(vao); if (kind) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); else gl.drawArrays(gl.TRIANGLES, 0, n); } }
      gl.depthMask(true); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, L.draw); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, L.out); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); L.key = key; }
    g.flat(null, w, h); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); g.set(g.use('copy'), { uC: L.t, uBox: [0, 0, 1, 1] }); g.tri(); gl.disable(gl.BLEND); this.overDirty = false;
  },
  overlayOnCard(it) {
    const { g, gl } = this, card = { g, held: [], sets: [] }; for (const [kind, d, each] of [[0, it.triangles, 3], [1, it.lines, 6], [2, it.points, 3]]) { if (!d) continue; const vao = g.hold('VertexArray', gl.createVertexArray(), 0), b = g.hold('Buffer', gl.createBuffer(), d.byteLength); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); for (const i of kind ? [0, 1] : [0]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, each * 4, kind === 1 ? i * 12 : 0); gl.vertexAttribDivisor(i, kind ? 1 : 0); } gl.bindVertexArray(null); card.held.push(vao, b); card.sets.push({ kind, vao, n: d.length / each }); } return card;
  }
};
Object.defineProperties(Engine.prototype, Object.getOwnPropertyDescriptors(EDIT));
Object.assign(Flat.prototype, {
  hides(i) { const N = this.model.nodes; for (let k = i; k >= 0; k = N[k].parent) if (N[k].hidden) return true; return false; },
  under(i) { const N = this.model.nodes, s = new Set, go = k => { if (!N[k] || s.has(k)) return; s.add(k); N[k].children.forEach(go); }; go(i); return s; },
  // some objects again, where they are now; only: the corners that changed
  again(items, only) { const L = this.stand(...this.last); for (const it of items) this.place(it, this.world, L[it.node].w, only); this.measure(); },
  // one mesh has grown or shrunk: a new list, with everything else copied across as it is
  relay(p) {
    const { f, idx, items } = this, was = items.map(it => [it.v, it.i]); let nv = 0, ni = 0; for (const it of items) { it.v = nv; it.i = ni; it.n = it.prim.pos.length / 3; it.count = it.prim.idx.length; nv += it.n; ni += it.count; } this.vertices = nv; this.triangles = ni / 3; this.buf = new ArrayBuffer(nv * STRIDE * 4); this.f = new Float32Array(this.buf); const U = this.u = new Uint32Array(this.buf), u = new Uint32Array(f.buffer), I = this.idx = new Uint32Array(ni);
    items.forEach((it, k) => { if (it.prim === p) { this.join(it); this.dress(it); return; } const [v, i] = was[k], by = it.v - v; U.set(u.subarray(v * STRIDE, (v + it.n) * STRIDE), it.v * STRIDE); for (let j = 0; j < it.count; j++) I[it.i + j] = idx[i + j] + by; }); this.solidCount = items.filter(i => !i.clear).reduce((s, i) => s + i.count, 0);
  }
});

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
  const settled = q => q.state === 'ready' || q.state === 'failed', kick = () => { if (!timer && !dead) timer = setTimeout(settle, every); };
  const finish = q => {
    if (settled(q) || gl.isContextLost()) return; if (!gl.getProgramParameter(q.program, gl.LINK_STATUS)) { q.why = q.parts.map(s => gl.getShaderInfoLog(s) || '').join('\n') + (gl.getProgramInfoLog(q.program) || ''); q.state = 'failed'; gl.deleteProgram(q.program); q.program = null; }
    else { gl.getUniformLocation(q.program, 'fuse'); if (q.rehearse && par) try { rehearse(gl, q.program, q.rehearse); } catch (e) { q.unrehearsed = String(e.message || e); } q.state = 'ready'; } q.parts.forEach(s => gl.deleteShader(s)); q.parts = [];
  };
  const settle = () => { timer = 0; if (dead) return; let left = false; if (!gl.isContextLost()) for (const q of list.values()) { if (settled(q)) continue; if (!par || gl.getProgramParameter(q.program, par.COMPLETION_STATUS_KHR)) { finish(q); if ([...list.values()].some(x => !settled(x))) left = true; break; } left = true; } // one a turn, so the page breathes in between
    if (left) kick(); else waiting.splice(0).forEach(f => f()); };
  const need = name => { const q = list.get(name); if (!q) throw new FuseError('unsupported', `There is no shader called ${name} here.`); return q; };
  return {
    add(name, vertex, fragment, { rehearse = null } = {}) { if (list.has(name)) throw new FuseError('unsupported', `There is already a shader called ${name}.`); const program = gl.createProgram(), parts = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].map(([k, src]) => { const s = gl.createShader(k); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(program, s); return s; }); gl.linkProgram(program); list.set(name, { program, parts, rehearse: rehearse === true ? {} : rehearse, state: 'building', why: '' }); kick(); },
    // Finished, rehearsed and safe to use without a wait? Leave the effect out until it is.
    ready(name) { return need(name).state === 'ready'; },
    // The program, and it is yours from here. If it is not ready yet this waits for it, as if you had built it there and then.
    take(name) { const q = need(name); if (gl.isContextLost()) return null; finish(q); list.delete(name); if (q.state === 'failed') throw new FuseError('unsupported', `The ${name} shader did not compile here: ${q.why.slice(0, 1500)}`); return q.program; },
    all() { return new Promise(k => { if ([...list.values()].every(settled)) k(); else { waiting.push(k); kick(); } }); }, get failed() { return [...list].filter(([, q]) => q.state === 'failed').map(([name, q]) => ({ name, why: q.why })); },
    dispose() { dead = true; clearTimeout(timer); for (const q of list.values()) { q.parts.forEach(s => gl.deleteShader(s)); if (q.program) gl.deleteProgram(q.program); } list.clear(); waiting.splice(0).forEach(f => f()); }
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

if (typeof module !== 'undefined' && module.exports) module.exports = FuseEngine;
root.FuseEngine = FuseEngine;
})(typeof globalThis !== 'undefined' ? globalThis : this);
// <fuse-viewer>: one 3D model in a page. Needs FuseEngine (the build joins the two into dist/fuse-viewer.js).
//
//   <fuse-viewer src="chair.glb" mode="preview" turn style="height:420px"></fuse-viewer>
//
// Attributes: src (a .glb, .gltf, .obj or .stl address), sample (a built-in model when there is no src), mode (preview,
// rendered, wireframe, solid or stylised), turn (turn slowly), buttons="off" (hide the mode buttons), world (studio, sky,
// sunset, kitchen or clouds), background (six hex digits, world to show the surroundings, or none to let the page show through), floor="off" (no floor under the model), alt (what the model is, for
// screen readers).
// Events: fuse-load (detail: the model's facts) and fuse-error (detail: { message }). The engine is at element.engine.
(function () {
  'use strict';
  if (typeof customElements === 'undefined' || customElements.get('fuse-viewer')) return;
  const FE = typeof FuseEngine !== 'undefined' ? FuseEngine : globalThis.FuseEngine;
  const CSS = ':host{display:block;position:relative;width:100%;aspect-ratio:16/10;min-height:160px;overflow:hidden;background:#2b2d31;color:#eeeae4;font:14px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;contain:content}:host([hidden]){display:none}' +
    'canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:pan-y;cursor:grab;outline-offset:-3px}canvas:active{cursor:grabbing}canvas:focus-visible,button:focus-visible{outline:2px solid #62c4c9;outline-offset:-3px}' +
    '#bar{position:absolute;left:10px;bottom:10px;display:flex;border-radius:8px;overflow:hidden;background:#1e2125}#bar[hidden]{display:none}button{font:inherit;min-height:40px;padding:0 12px;border:0;background:none;color:#a9a69f;cursor:pointer}button[aria-pressed=true]{background:#62c4c9;color:#0d2224}' +
    '#say{position:absolute;inset:0;display:grid;place-items:center;text-align:center;padding:20px;pointer-events:none}#say:empty{display:none}';
  const BUTTONS = [['preview', 'Preview'], ['rendered', 'Rendered'], ['wireframe', 'Wireframe']];
  const hexOf = v => /^#?[0-9a-f]{6}$/i.test(v || '') ? v.replace('#', '') : '2b2d31';

  class FuseViewer extends HTMLElement {
    static get observedAttributes() { return ['src', 'sample', 'mode', 'turn', 'buttons', 'world', 'background', 'floor', 'alt']; }
    constructor() {
      super(); this.engine = null; this.control = null; this._job = 0; this._seen = false;
      const root = this.attachShadow({ mode: 'open' }), style = document.createElement('style'); style.textContent = CSS;
      this._canvas = document.createElement('canvas'); this._canvas.tabIndex = 0;
      this._bar = document.createElement('div'); this._bar.id = 'bar'; this._bar.hidden = true;
      this._say = document.createElement('div'); this._say.id = 'say'; this._say.setAttribute('role', 'status');
      root.append(style, this._canvas, this._bar, this._say);
    }
    connectedCallback() {
      this._label();
      // Nothing is fetched or compiled until the viewer is near the screen.
      if (typeof IntersectionObserver === 'undefined') { this._seen = true; this._open(); return; }
      this._watch = new IntersectionObserver(list => { if (list.some(x => x.isIntersecting)) { this._watch.disconnect(); this._watch = null; this._seen = true; this._open(); } }, { rootMargin: '200px' });
      this._watch.observe(this);
    }
    disconnectedCallback() {
      if (this._watch) { this._watch.disconnect(); this._watch = null; }
      this._job++; this._seen = false;
      if (this.control) { this.control.dispose(); this.control = null; }
      if (this.engine) { this.engine.dispose(); this.engine = null; }
    }
    attributeChangedCallback(name, was, now) {
      if (was === now) return;
      if (name === 'alt') return this._label();
      if (!this.engine) return;
      if (name === 'src' || name === 'sample') this._load();
      else if (name === 'mode') this._mode();
      else if (name === 'turn') { if (this.control) this.control.turntable = this._turn(); }
      else if (name === 'buttons') this._buttons();
      else if (name === 'floor') this.engine.setOptions({ floor: this.getAttribute('floor') !== 'off' });
      else this._world();
    }
    _label() { this._canvas.setAttribute('aria-label', (this.getAttribute('alt') || '3D model') + '. Drag or use the arrow keys to turn it.'); }
    _turn() { return this.hasAttribute('turn') && this.getAttribute('turn') !== 'off' && !matchMedia('(prefers-reduced-motion:reduce)').matches ? .4 : 0; }
    _fail(e) { const message = (e && e.message) || 'This model could not be opened.'; this._say.textContent = message; this.dispatchEvent(new CustomEvent('fuse-error', { detail: { message } })); }
    _world() {
      const world = this.getAttribute('world'), clear = this.getAttribute('background') === 'none', all = this.getAttribute('background') === 'world', hex = hexOf(this.getAttribute('background')); this.engine.setOptions({ transparent: clear });
      this.engine.setWorld({ type: FE.WORLDS.includes(world) && world !== 'equirect' && world !== 'colour' ? world : 'studio', visible: all, background: all ? null : [0, 2, 4].map(i => Math.pow(parseInt(hex.slice(i, i + 2), 16) / 255, 2.2)) });
      this.style.background = clear ? 'transparent' : '#' + hex;
    }
    _mode() { const m = this.getAttribute('mode'); if (m === 'rendered' && this.engine.anim && this.engine.anim.playing) this.engine.pause(); this.engine.setMode(FE.MODES.includes(m) ? m : 'preview'); }
    _buttons() {
      const off = this.getAttribute('buttons') === 'off' || this.getAttribute('buttons') === '0'; this._bar.hidden = off; if (off) return;
      this._bar.replaceChildren(...BUTTONS.map(([m, t]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.setAttribute('aria-pressed', String(this.engine.mode === m)); b.onclick = () => { if (m === 'rendered' && this.engine.anim && this.engine.anim.playing) this.engine.pause(); this.engine.setMode(m); }; return b; }));
    }
    async _open() {
      const job = ++this._job;
      if (!FE) return this._fail({ message: 'Fuse Engine did not load.' });
      const sup = FE.supported(); if (!sup.ok) return this._fail({ message: sup.reason });
      this._say.textContent = 'Opening the model';
      try {
        const engine = await FE.create(this._canvas, { textureBudgetMB: 96, warm: this.getAttribute('mode') === 'rendered' });
        if (job !== this._job) { engine.dispose(); return; }
        this.engine = engine; this._world(); engine.setOptions({ floor: this.getAttribute('floor') !== 'off', samples: 256 }); this._mode();
        this.control = FE.controls(engine, this._canvas, { wheel: 'ctrl', turntable: this._turn() });
        engine.on('mode', () => this._buttons()); engine.on('lost', e => { this._say.textContent = e.message; }); engine.on('restored', () => { this._say.textContent = ''; }); engine.on('error', e => this._fail(e));
        this._buttons(); await this._load(); if (job === this._job) engine.start();
      } catch (e) { if (job === this._job) this._fail(e); }
    }
    // Show a model you already hold: a File, a Blob, bytes, or a list of files (a .gltf with its parts). Nothing is fetched.
    open(source, options) { this._data = source ? { source, options } : null; if (this.engine) return this._load(); if (!this._seen) { this._seen = true; if (this._watch) { this._watch.disconnect(); this._watch = null; } return this._open(); } }
    async _load() {
      const engine = this.engine, src = this.getAttribute('src'), sample = this.getAttribute('sample'), n = this._n = (this._n || 0) + 1;
      if (!this._data && !src && sample === 'none') { this._say.textContent = ''; return; } // waiting for open()
      this._say.textContent = 'Opening the model';
      try {
        const own = this._data, facts = own ? await engine.load(own.source, own.options) : await engine.load(src ? new URL(src, document.baseURI).href : await FE.sample(FE.samples.includes(sample) ? sample : 'doughnut'));
        if (n !== this._n || engine !== this.engine) return;
        this._say.textContent = ''; if (facts.animations && facts.animations.length && engine.mode !== 'rendered') engine.play(0);
        this.dispatchEvent(new CustomEvent('fuse-load', { detail: facts }));
      } catch (e) { if (n === this._n && engine === this.engine) this._fail(e); }
    }
  }
  customElements.define('fuse-viewer', FuseViewer);
})();
