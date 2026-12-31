// Fuse Terrain streaming. All coordinates here are in the same space as the world recipe.
const clamp = (v, n) => Math.min(n - 1, Math.max(0, Math.floor(v)));
const axes = f => {
  const a = f >> 1, s = f & 1;
  return [a, (a + (s ? 1 : 2)) % 3, (a + (s ? 2 : 1)) % 3];
};

/** The finest cell neighbourhood of each body. Fold edge neighbours onto the next face. */
export function collisionTiles(world, points) {
  const { round, reach } = world;
  const level = Math.max(0, Math.min(20, Math.ceil(Math.log2((round ? Math.PI / 2 : 2) * reach / 16))));
  return nearby(world, points, level);
}

function nearby(world, points, level) {
  const { round, centre, half, up } = world;
  const n = 2 ** level, found = new Map();
  const add = (face, x, y) => {
    const key = [face,level,x,y].join('/');
    found.set(key, { face, level, x, y, key });
  };
  for (const point of points) {
    if (point?.length !== 3 || !Array.from(point).every(Number.isFinite)) throw RangeError('Invalid body position');
    const p = centre.map((c,i) => point[i] - c);
    let face = 0, x, y;
    if (round) {
      const d = Math.max(...p.map(Math.abs));
      if (!d) continue;
      const a = p.findIndex(v => Math.abs(v) === d);
      face = a * 2 + Number(p[a] > 0);
      const [,u,v] = axes(face), index = k => clamp(n * (.5 + 2 * Math.atan(p[k] / d) / Math.PI), n);
      x = index(u); y = index(v);
    } else {
      const index = i => Math.floor(n * (.5 + .5 * p[(up[0]+1+i)%3] / half[i]));
      x = index(0); y = index(1);
      if (x < -1 || x > n || y < -1 || y > n) continue;
    }
    for (let i = x-1; i <= x+1; i++) for (let j = y-1; j <= y+1; j++) {
      const outX = i < 0 || i >= n, outY = j < 0 || j >= n;
      if (!outX && !outY) { add(face,i,j); continue; }
      if (!round || (outX && outY)) continue;
      // The diagonal beyond a cube corner has no fourth face.
      const [a,u,v] = axes(face), next = 2 * (outX ? u : v) + Number((outX ? i : j) >= n);
      const [,r,s] = axes(next), q = [];
      q[a] = face & 1 ? n-1 : 0;
      q[outX ? v : u] = outX ? j : i;
      add(next,q[r],q[s]);
    }
  }
  return [...found.values()].sort((a,b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
}

/** Keep overlapping bodies on the same static meshes, including when another walker leaves. */
export function collisionStream(world, physics, scene, prefix, gravity = 1) {
  const active = new Map();
  return points => {
    const tiles = collisionTiles(world, points), needed = new Set(tiles.map(t => t.key));
    const added = [];
    try {
      for (const tile of tiles) {
        if (active.has(tile.key)) continue;
        const id = prefix + ':' + tile.key;
        const { positions, indices, origin } = world.patch(tile, { skirt:false });
        const pull = world.round && gravity ? { r:world.radius, g:gravity, c:world.centre.map((v,i) => v-origin[i]) } : undefined;
        physics.addBody(scene,{ id, shape:physics.shapes.mesh(positions,indices,undefined,{precise:true}), p:origin, pull });
        active.set(tile.key,id);
        added.push(tile.key);
      }
    } catch (e) {
      for (const k of added) { physics.removeBody(scene,active.get(k)); active.delete(k); }
      throw e;
    }
    for (const [k,id] of active) if (!needed.has(k)) { physics.removeBody(scene,id); active.delete(k); }
    return { count:active.size, added:added.length };
  };
}

// A viewport shares a pair of workers across all its planets. Dispatch one job
// per client in turn and discard replies that belong to a discarded scene.
export function patchPool(url = new URL('./patch-worker.mjs',import.meta.url)) {
  const workers = [], clients = new Map(), jobs = new Map();
  let serial = 0, stopped = false;
  function close() {
    stopped = true;
    for (const worker of workers) worker.terminate();
    clients.clear(); jobs.clear();
  }
  function pump() {
    for (const worker of workers) {
      if (jobs.has(worker)) continue;
      for (const [id, client] of clients) {
        const tile = client.take();
        if (!tile) continue;
        clients.delete(id); clients.set(id,client);
        jobs.set(worker,id);
        worker.postMessage({id,tile});
        break;
      }
    }
  }
  try {
    for (let i=0; i<2; i++) {
      const worker = new Worker(url,{type:'module'});
      workers.push(worker);
      worker.onerror = e => {
        const listeners = [...clients.values()];
        close();
        for (const client of listeners) client.fail(new Error(e.message || 'Terrain worker failed'));
      };
      worker.onmessage = ({data}) => {
        const id=jobs.get(worker);
        jobs.delete(worker);
        clients.get(id)?.done(data);
        pump();
      };
    }
  } catch (e) { close(); throw e; }
  function register(setup,client) {
    if (stopped) throw Error('Terrain workers stopped');
    const id=++serial;
    clients.set(id,client);
    for (const worker of workers) worker.postMessage({id,...setup});
    return () => {
      if (!clients.delete(id)) return;
      for (const worker of workers) worker.postMessage({id,remove:true});
      if (!clients.size) close();
    };
  }
  return {register,pump,close};
}

// Move one complete family at a time. A split replaces its parent with
// all four children, and a merge does the reverse, so no frame has a hole.
function advance(previous, target, lookup, capacity, parents) {
 if(!previous.length||previous.length>capacity)return target;
 const want=new Set(target.map(t=>t.key));
 const old=previous.filter(t=>!want.has(t.key));
 if(old.length<=5&&target.length-previous.length+old.length<=5)return target;
 const parent=t=>[t.face,t.level-1,t.x>>1,t.y>>1].join('/');
 const children=t=>[0,1,2,3].map(i=>[t.face,t.level+1,t.x*2+(i&1),t.y*2+(i>>1)].join('/'));
 const branches=new Set();
 for(let t of target)while(t.level){
  const key=parent(t);
  if(branches.has(key))break;
  branches.add(key);t=lookup(key);
  if(!t)return target;
 }
 const split=old.find(t=>branches.has(t.key));
 const next=split?children(split).map(lookup):[];
 if(split&&!next.every(Boolean))return target;
 if(split&&previous.length+3<=capacity)return previous.filter(t=>t!==split).concat(next);
 const leaves=new Set(old.map(t=>t.key));
 for(const t of old){
  if(!t.level)continue;
  const key=parent(t);
  if(branches.has(key))continue;
  const coarse=lookup(key)||parents.get(t);
  if(!coarse)continue;
  const family=children(coarse);
  if(family.every(k=>leaves.has(k))){
   // At capacity a merge frees three slots for a simultaneous split.
   return previous.filter(t=>t!==split&&!family.includes(t.key)).concat(coarse,next);
  }
 }
 return target;
}

export function patchStream(world, changed, failed, pool = patchPool(), options) {
  const cache = new Map(), busy = new Set();
  // A previous view can still be on screen when its parents leave the cache.
  // Keep a path back to the roots for as long as these children are in use.
  const parents = new WeakMap();
  const { round, radius, half, up, centre } = world;
  let wanted = new Set(), queue = [], previous = [], settled = null, closed = false;
  function close() {
    closed = true; release();
    settled = null; queue = []; cache.clear(); busy.clear(); wanted.clear();
  }
  const release=pool.register({options,recipe:world.settings,shape:{round,radius,half,up,centre}},{
    take() {
      const t=queue.shift();
      if (t) busy.add(t.key);
      return t;
    },
    fail(e) { close(); failed(e); },
    done(data) {
      busy.delete(data.key);
      if (wanted.has(data.key)) cache.set(data.key,data);
      while (cache.size > 192) {
        const old = [...cache.keys()].find(key => !wanted.has(key));
        if (old === undefined) break;
        cache.delete(old);
      }
      changed();
    }
  });
  function view({eye,pixels,limit}) {
    if (closed) throw new Error('Terrain stream is closed');
    const target = world.patches({eye,pixels,limit,previous});
    // A finished view with the same splits needs no new queue or tree traversal.
    if (settled && target.split.length === previous.length && target.split.every((key,i) => previous[i] === key)) {
      return { draw: settled.slice(), pending: 0, cached: cache.size };
    }
    settled = null;
    previous = target.split;
    const split = new Set(previous), roots = [], all = [], draw = [];
    for (let face=0; face<(round?6:1); face++) roots.push({face,x:0,y:0,level:0,key:face+'/0/0/0'});
    const visit = (tile,show) => {
      all.push(tile);
      if (!split.has(tile.key)) { if (show) draw.push(cache.get(tile.key)); return; }
      const children = [];
      for (let j=0;j<2;j++) for (let i=0;i<2;i++) {
        const face=tile.face, x=tile.x*2+i, y=tile.y*2+j, level=tile.level+1;
        children.push({face,x,y,level,key:[face,level,x,y].join('/')});
      }
      const finer = show && children.every(c => cache.has(c.key));
      if (finer) for (const child of children) parents.set(cache.get(child.key),cache.get(tile.key));
      if (show && !finer) draw.push(cache.get(tile.key));
      for (const child of children) visit(child,finer);
    };
    const visible = roots.every(r => cache.has(r.key));
    for (const root of roots) visit(root,visible);
    wanted = new Set(all.map(t => t.key));
    const loading = new Set(busy.values());
    queue = all.filter(t => !cache.has(t.key) && !loading.has(t.key)).sort((a,b)=>a.level-b.level);
    pool.pump();
    const pending = queue.length + busy.size;
    if (!pending) settled = draw.slice();
    return { draw, pending, cached:cache.size };
  }
  return {view,close,advance:(previous,target,capacity)=>{
    if (closed) throw new Error('Terrain stream is closed');
    return advance(previous,target,key=>cache.get(key),capacity,parents);
  }};
}

/** Local transforms for setCopies, grouped by the mesh to draw. */
export function scatterCopies(places) {
  const groups = { tree: [], grass: [], rock: [] };
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  for (const { kind, p, up, size, angle } of places) {
    const r = cross(up, Math.abs(up[1]) < .9 ? [0,1,0] : [1,0,0]), length = Math.hypot(...r);
    const right = r.map(v => v/length), forward = cross(right,up);
    const a = right.map((v,k) => v*Math.cos(angle) + forward[k]*Math.sin(angle));
    groups[kind].push(...a.map(v=>v*size), 0, ...up.map(v=>v*size), 0, ...cross(a,up).map(v=>v*size), 0, ...p, 1);
  }
  return Object.fromEntries(Object.entries(groups).map(([k,v]) => [k, new Float32Array(v)]));
}

/** Per-world cache. A camera move inside the same neighbourhood makes no new buffers. */
export function scatterStream(world, density = 1) {
  let active = new Map(), last = '';
  return points => {
    const tiles = nearby(world, points, world.scatterLevel);
    const key = tiles.map(t=>t.key).join(',');
    if (key === last) return null;
    const next = new Map();
    for (const t of tiles) next.set(t.key, active.get(t.key) ?? world.scatter(t.face,t.x,t.y,density));
    const copies = scatterCopies([...next.values()].flat());
    active = next;
    last = key;
    return copies;
  };
}

/** Share one worker. While it is busy keep only the latest camera request per world. */
export function scatterPool(url = new URL('./scatter-worker.mjs',import.meta.url)) {
  const worker = new Worker(url,{type:'module'}), clients = new Map();
  let serial = 0, busy = false, stopped = false;
  function pump() {
    if (busy || stopped) return;
    for (const [id,c] of clients) {
      if (!c.next) continue;
      clients.delete(id);clients.set(id,c);
      busy = true;
      worker.postMessage({id,...c.setup,points:c.next});
      c.next = c.setup = null;
      break;
    }
  }
  function close() {
    stopped = true;
    worker.terminate();
    clients.clear();
  }
  worker.onerror = e => {
    const listeners = [...clients.values()];
    close();
    for (const c of listeners) c.fail(new Error(e.message || 'Scatter worker failed'));
  };
  worker.onmessage = ({data:{id,error,groups}}) => {
    busy = false;
    const c = clients.get(id);
    try {
      if (!c) return;
      if (error) { c.close();c.fail(new Error(error)); }
      else {
        if (groups) c.latest = groups;
        if (!c.next && c.latest) { const result = c.latest; c.latest = null; c.show(result); }
      }
    } finally { pump(); }
  };
  function register(world,density,show,fail) {
    if (stopped) throw Error('Scatter worker stopped');
    const id = ++serial, {round,radius,half,up,centre} = world;
    const setup = {recipe:world.settings,shape:{round,radius,half,up,centre},density};
    const c = {setup,show,fail,close:release};
    clients.set(id,c);
    function release() {
      if (!clients.delete(id)) return;
      if (!clients.size) close();
      else if (!c.setup) worker.postMessage({id,remove:true});
    }
    let stamp = '';
    return {close:release, view(points) {
      if (!clients.has(id)) throw Error('Scatter stream closed');
      const key = nearby(world,points,world.scatterLevel).map(t=>t.key).join(',');
      if (key === stamp) return;
      stamp = key;
      c.next = points.map(p=>Array.from(p));pump();
    }};
  }
  return {register,close};
}
