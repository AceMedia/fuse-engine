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
    // Explicit normals preserve vertex order when preparing a folding mesh.
    const fold = get('_FUSE_FOLD');
    if (fold && (A.NORMAL == null || G('accessors')[A._FUSE_FOLD].type !== 'VEC4' || fold.length !== n * 4 ||
        !fold.every((x,i) => Number.isFinite(x) && (i % 4 !== 3 || (Math.abs(x) >= 100 && Math.abs(x) <= 101) || (Math.abs(x) >= 102 && Math.abs(x) <= 103)))))
      throw bad('A folding mesh needs normals and one valid fold vector per vertex.');
    const grass = get('_FUSE_GRASS');
    if (grass) {
      if (fold || A.NORMAL == null || G('accessors')[A._FUSE_GRASS].type !== 'VEC4' || grass.length !== n*4 || !grass.every(Number.isFinite))
        throw bad('Grass needs normals and its own four values per vertex.');
      for (let i=0;i<grass.length;i+=4) {
        const t=grass[i+3];
        if (t===0 && !grass[i] && !grass[i+1] && !grass[i+2]) continue;
        if (t<128 || t>129 || grass[i+2]<=0) throw bad('Invalid grass height or bend.');
      }
    }
    return { pos, fold, grass, nrm: get('NORMAL'), tan: get('TANGENT'), uv: get('TEXCOORD_0'), uv1: get('TEXCOORD_1'), col, joints: get('JOINTS_0'), weights: get('WEIGHTS_0'), idx, material: p.material ?? -1, targets: (p.targets || []).map(t => ({ pos: t.POSITION != null ? acc(t.POSITION) : null, nrm: t.NORMAL != null ? acc(t.NORMAL) : null })) };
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
