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
