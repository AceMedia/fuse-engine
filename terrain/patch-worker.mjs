import { create } from '../dist/fuse-terrain.mjs';
const worlds = new Map();
let transform;
export function transformPatch(fn) { transform = fn; }
self.onmessage = ({ data }) => {
  const {id,tile} = data;
  if (data.remove) { worlds.delete(id); return; }
  if (data.shape) { worlds.set(id,{world:create(data.recipe,data.shape),options:data.options}); return; }
  const {world,options}=worlds.get(id);
  const mesh = world.patch(tile,{water:true}), sea = mesh.water;

  if (sea) {
    // Share the land topology. Extend the rim down to cover differences in curvature between levels.
    const start = sea.count, drop = world.round ? mesh.cell * mesh.cell / world.radius : 0;
    for (const name of ['positions','normals','colours']) {
      const values = new Float32Array(mesh.positions.length);
      values.set(sea[name]);
      for (let i = start, at = sea.indices.length; i < mesh.heights.length; i++, at += 6) {
        const src = mesh.indices[at+(world.round || world.up[1] > 0 ? 1 : 5)];
        for (let c=0;c<3;c++) values[3*i+c] = values[3*src+c] - (name === 'positions' ? sea.normals[3*src+c]*drop : 0);
      }
      sea[name] = values;

    }
    sea.indices = mesh.indices;
    sea.count = mesh.heights.length;
  }
  if (transform) transform(mesh,options);
  const buffers = new Set();
  for (const part of [mesh,sea]) if (part) for (const a of Object.values(part)) {
    if (ArrayBuffer.isView(a)) buffers.add(a.buffer);
  }
  self.postMessage(mesh,[...buffers]);
};
