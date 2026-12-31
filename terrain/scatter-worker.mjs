// Keep generation away from the page and from the geometry workers.
import { create } from '../dist/fuse-terrain.mjs';
import { scatterStream } from './stream.mjs';

const streams = new Map();
self.onmessage = ({data}) => {
  const {id,recipe,shape,density,points,remove} = data;
  if (remove) { streams.delete(id); return; }
  try {
    if (shape) streams.set(id, scatterStream(create(recipe,shape),density));
    const groups = streams.get(id)(points);
    self.postMessage({id,groups},groups ? Object.values(groups).map(m=>m.buffer) : []);
  } catch(e) {
    streams.delete(id);
    self.postMessage({id,error:e.message});
  }
};
