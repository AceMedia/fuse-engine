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
