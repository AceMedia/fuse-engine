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
