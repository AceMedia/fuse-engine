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
