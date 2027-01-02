// ---- many copies of a mesh in one draw. The mesh is on the card once, in its own space, with a list of places beside it: twelve numbers of a matrix, a tint, and whose copy it is.
// A batch is one part of a mesh and all its copies: the ones a node was given with setCopies(), and with setBatching(true) also separate nodes that show the same mesh.
// Things in a batch have no corners in the big list (n and count are 0), so all that is drawn from there goes on as before. Only Rendered needs every copy laid out: see laid().
const CELL = 64, EACH_COPY = 14, MOST_BATCHES = 200, WORTH = 1200; // copies in one cell, words for one copy, and when separate nodes are worth a draw of their own: corners saved
const GRASS_VERTEX=`
vec3 bendBlade(vec3 root,float t,float h,float seconds,vec2 push,float press){
 float phase=dot(root.xz,vec2(.59,.34));
 float seed=fract(52.982*fract(dot(root.xz,vec2(.06711,.00584))));
 float gust=sin(phase-seconds*1.83)+.42*sin(phase*2.31-root.z*.73-seconds*3.94);
 float flutter=sin(seconds*5.3+6.283*seed);
 vec2 breeze=vec2(.84,.45)*(.12+.12*gust)+vec2(-.04,.074)*flutter;
 vec2 lean=breeze+push*.74;
 return vec3(lean.x,-.5*press-.1*dot(breeze,breeze),lean.y)*h*t*t;
}`;
const COPY_VS = put1(put1(DRAW_VS, 'uniform mat4 uVP;', 'layout(location=8) in vec4 aX; layout(location=9) in vec4 aY; layout(location=10) in vec4 aZ; layout(location=11) in vec4 aTint; layout(location=12) in uint aWho;\nuniform mat4 uVP;'), DRAW_VS.slice(DRAW_VS.indexOf('void main(){')),
  `layout(location=13) in vec4 aFold;
uniform float uFold,uGrassTime;
uniform highp sampler2D uContact;
uniform highp vec4 uContactInfo;
${GRASS_VERTEX}
vec3 grassOffset(float scale){
 float t=aFold.w-128.;
 if(uGrassTime<0.||t<=0.||t>1.)return vec3(0.);
 vec4 localRoot=vec4(aFold.x,aPos.y-t*aFold.z,aFold.y,1.);
 vec3 root=vec3(dot(aX,localRoot),dot(aY,localRoot),dot(aZ,localRoot));
 float press=0.;vec2 push=vec2(0.);
 vec2 uv=.5+(root.xz-uContactInfo.xy)*uContactInfo.w;
 if(uContactInfo.w>0.&&all(lessThan(abs(uv-.5),vec2(.488)))){
  vec2 d=vec2(.011,0.);
  press=textureLod(uContact,uv,0.).r;
  push=vec2(textureLod(uContact,uv-d,0.).r-textureLod(uContact,uv+d,0.).r,
            textureLod(uContact,uv-d.yx,0.).r-textureLod(uContact,uv+d.yx,0.).r);
 }
 return bendBlade(root,t,aFold.z*scale,uGrassTime,push,press);
}
vec3 folded(vec3 p){
 float code=abs(aFold.w);
 if(uFold<0.||code<100.||code>=128.)return p;
 bool stem=code>=102.;
 float phase=code-(stem?102.:100.);
 float k=smoothstep(0.,.82,uFold-.18*phase);
 float amount=aFold.w>0.?smoothstep(stem?.30:.02,1.,k):1.-smoothstep(0.,stem?.61:.93,k);
 return p+aFold.xyz*amount;
}
void main(){ vec4 p=vec4(folded(aPos),1.); vP=vec3(dot(aX,p),dot(aY,p),dot(aZ,p)); vec3 a=vec3(aX.x,aY.x,aZ.x),b=vec3(aX.y,aY.y,aZ.y),c=vec3(aX.z,aY.z,aZ.z),q=cross(b,c),n=unDir(aNrm); float s=dot(a,q)<0.?-1.:1.; n=(q*n.x+cross(c,a)*n.y+cross(a,b)*n.z)*s; float l=length(n); vN=l>0.?n/l:vec3(0.,0.,1.);
 vP+=grassOffset(length(b));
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
function boxOf(p) { if (p.box && p.box.rev === p.rev && p.box.of === p.pos) return p.box; const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; for (let i = 0; i < p.pos.length; i++) { const v = p.pos[i], k = i % 3; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v;
    if (p.grass && !k) p.maxGrass = Math.max(p.maxGrass || 0, p.grass[i/3*4+2]);
    if (p.fold) { const to = v + p.fold[(i-k)/3*4+k]; lo[k] = Math.min(lo[k], to); hi[k] = Math.max(hi[k], to); }
  } return p.box = { lo, hi, rev: p.rev, of: p.pos }; }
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
    if (this.prim.maxGrass) {
      // Wind and contact are world-space displacements scaled by the local up axis.
      const reach = 1.2 * this.prim.maxGrass * Math.hypot(m[4], m[5], m[6]);
      for (let r=0;r<3;r++) { B[b+r] -= reach; B[b+3+r] += reach; }
    }
    this.exact[i] = straight; if (this.slot) this.write(i);
  }
  // A turned box is bigger than what is in it. Where that could show, in the size of the whole scene, the corners themselves are asked
  tight(i) { if (this.rigid || this.prim.fold || this.prim.grass || this.exact[i]) return; this.exact[i] = 1; const { W, box: B, prim: { pos } } = this, o = i * 12; for (let r = 0; r < 3; r++) { const a = W[o + r * 4], b = W[o + r * 4 + 1], c = W[o + r * 4 + 2], d = W[o + r * 4 + 3]; let lo = Infinity, hi = -Infinity; for (let k = 0; k < pos.length; k += 3) { const v = a * pos[k] + b * pos[k + 1] + c * pos[k + 2] + d; if (v < lo) lo = v; if (v > hi) hi = v; } B[i * 6 + r] = lo; B[i * 6 + 3 + r] = hi; } }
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
      const rigid = this.rigidWorld?.has(it.node) && uses.get(it.prim) === 1 && !c && (!!it.prim.fold || !!it.prim.grass || it.prim.pos.length >= 12000) && !it.clear && !q.objectNormals && !it.prim.joints && !it.prim.tan;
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
    gl.bindVertexArray(null); const vbo = g.hold('Buffer', gl.createBuffer(), X.buf.byteLength), ibo = g.hold('Buffer', gl.createBuffer(), p.idx.byteLength); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, X.buf, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, p.idx, gl.STATIC_DRAW); const s = { rev: p.rev, tan: p.tan, pos: p.pos, material: p.material, vbo, ibo, held: [vbo, ibo], lines: null, lineN: 0, count: p.idx.length };
    const motion = p.fold || p.grass;
    if (motion) {
      s.fold = g.hold('Buffer', gl.createBuffer(), motion.byteLength); s.held.push(s.fold);
      gl.bindBuffer(gl.ARRAY_BUFFER, s.fold); gl.bufferData(gl.ARRAY_BUFFER, motion, gl.STATIC_DRAW);
    }
    m.shapes.set(p, s); return s;
  },
  // the batches, with everything that has changed sent. Whatever draws them asks for them here
  readyCopies() {
    const { g, gl, m, flat } = this; if (!m || !flat.batches.length && !m.cards) return []; m.cards ||= new Map; if (m.cardsOf !== flat.batches) { m.cardsOf = flat.batches; const worn = new Set(flat.batches), shapes = new Set(flat.batches.flatMap(b => b.far ? [b.prim, ...b.far.prims] : [b.prim])); for (const [b, c] of m.cards) if (!worn.has(b)) { g.free(c.held); m.cards.delete(b); } for (const [p, s] of m.shapes || []) if (!shapes.has(p)) { g.free(s.held); m.shapes.delete(p); } }
    return flat.batches.map(b => {
      const shape = this.shapeOf(b.prim); let c = m.cards.get(b); const due = b.settle(); if (c && c.shape !== shape) { g.free(c.held); m.cards.delete(b); c = null; }
      if (!c) { const list = g.hold('Buffer', gl.createBuffer(), b.data.byteLength); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, list); gl.bufferData(gl.ARRAY_BUFFER, b.data, gl.DYNAMIC_DRAW); c = { b, shape, list, vao: this.copyLayout(shape.vbo, shape.ibo, list, shape.fold), lineVao: null, first: 0, lineFirst: 0, held: [list], prim: b.prim }; c.held.push(c.vao); m.cards.set(b, c); }
      else if (due.length) { gl.bindBuffer(gl.ARRAY_BUFFER, c.list); for (let i = 0; i < due.length; i += 2) gl.bufferSubData(gl.ARRAY_BUFFER, due[i] * EACH_COPY * 4, b.u, due[i] * EACH_COPY, (due[i + 1] - due[i]) * EACH_COPY); } if (b.far || c.far) this.farCards(c); return c;
    });
  },
  copyLayout(vbo, ibo, list, fold) { const { gl } = this, a = this.layout(vbo);
    if (fold) { gl.bindBuffer(gl.ARRAY_BUFFER, fold); gl.enableVertexAttribArray(13); gl.vertexAttribPointer(13, 4, gl.FLOAT, false, 0, 0); }
    gl.bindBuffer(gl.ARRAY_BUFFER, list); for (let i = 8; i < 13; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); } this.copiesFrom(0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bindVertexArray(null); return a; },
  copiesFrom(n) { const { gl } = this, S = EACH_COPY * 4, o = n * S; for (let k = 0; k < 3; k++) gl.vertexAttribPointer(8 + k, 4, gl.FLOAT, false, S, o + k * 16); gl.vertexAttribPointer(11, 4, gl.UNSIGNED_BYTE, true, S, o + 48); gl.vertexAttribIPointer(12, 1, gl.UNSIGNED_INT, S, o + 52); },
  // runs of copies: [from, count ...]. WebGL has no first copy in a draw, so where a run begins later the list is pointed at from there
  drawRuns(c, runs, lines) {
    if (!runs.length) return; // A mesh with one simpler shape has no card for the empty third span.
    const { gl } = this, s = c.shape, n = lines ? s.lineN : s.count, at = lines ? 'lineFirst' : 'first'; if (!n) return; gl.bindVertexArray(lines ? c.lineVao : c.vao); for (let i = 0; i < runs.length; i += 2) { if (c[at] !== runs[i]) { gl.bindBuffer(gl.ARRAY_BUFFER, c.list); this.copiesFrom(c[at] = runs[i]); } gl.drawElementsInstanced(lines ? gl.LINES : gl.TRIANGLES, n, gl.UNSIGNED_INT, 0, runs[i + 1]); }
  },
  // One opaque, unshared mesh. Preserve the original order and first instance.
  drawRigid(c, vp, tally) {
    const { b, shape } = c;
    if (!vp || !b.rigid || b.prim.fold || b.prim.grass || b.off[0] || shape.count < RUN) return false;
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
  copyLines(cards) { const { g, gl } = this; let n = 0; for (const c of cards) for (const w of this.wears(c) ? [c, ...c.far] : [c]) { const s = w.shape, p = w.prim; if (!s.lines) { const e = edgesIn(p.pos, p.idx); s.lineN = e.length; s.lines = g.hold('Buffer', gl.createBuffer(), e.byteLength); s.held.push(s.lines); gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, s.lines); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, e, gl.STATIC_DRAW); } if (!w.lineVao) { w.lineVao = this.copyLayout(s.vbo, s.lines, c.list, s.fold); c.held.push(w.lineVao); } if (w === c) n += s.lineN * c.b.n; } return n; },
  drawCopyLines(c, see) { if (!this.wears(c)) this.drawRuns(c, c.b.runs(see), true); else c.b.spans(see).forEach((r, j) => this.drawRuns(j ? c.far[j - 1] : c, r, true)); }
});
