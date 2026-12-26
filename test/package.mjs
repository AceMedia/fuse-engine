// The built files as different pages and bundlers load them: does each one hand over the library, and does the tag find it?
import fs from 'fs'; import vm from 'vm'; import assert from 'assert'; import path from 'path'; import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
const V = JSON.parse(read('package.json')).version;
// A page with just enough in it for the element to be defined and put to work.
function load(file, bundled) {
  const made = {}, page = { customElements: { get: n => made[n], define: (n, c) => { made[n] = c; } }, HTMLElement: class {}, console, setTimeout, clearTimeout };
  vm.createContext(page); const module = { exports: {} };
  if (bundled) vm.runInContext(`(function (module, exports) {${read(file)}\n})`, page)(module, module.exports); else vm.runInContext(read(file), page);
  return { page, module, tag: made['fuse-viewer'] };
}
let r = load('dist/fuse-viewer.js', false); assert.equal(r.page.FuseEngine.VERSION, V); assert(r.tag); console.log('ok   viewer as a plain script');
r = load('dist/fuse-viewer.js', true); assert(r.tag); assert.equal(r.module.exports.VERSION, V); assert.equal(r.page.FuseEngine, r.module.exports, 'the tag cannot find the library in a bundle'); console.log('ok   viewer in a bundle');
r = load('dist/fuse-engine.js', true); assert.equal(r.module.exports.VERSION, V); assert.equal(r.page.FuseEngine, undefined); console.log('ok   library in a bundle leaves the page alone');
assert.equal((await import('../dist/fuse-engine.mjs')).default.VERSION, V); console.log('ok   library as a module');
