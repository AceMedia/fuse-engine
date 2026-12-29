// The same refusals in real browsers: Firefox with WebGL 2 or all of WebGL switched off, Chromium without its graphics, and both working.
// node test/refused-browser.mjs  (PLAYWRIGHT_FIREFOX and PLAYWRIGHT_CHROMIUM name folders to find Playwright from, when the two browsers need different ones)
import fs from 'fs'; import http from 'http'; import assert from 'assert'; import { createRequire } from 'module'; import { fileURLToPath } from 'url';
const kit = (name, dir) => createRequire(dir ? dir + '/x.js' : import.meta.url)('playwright')[name], code = fs.readFileSync(fileURLToPath(new URL('../dist/fuse-engine.js', import.meta.url)));
const srv = http.createServer((q, r) => { if (q.url === '/e.js') { r.setHeader('content-type', 'text/javascript'); return r.end(code); } r.setHeader('content-type', 'text/html'); r.end('<!doctype html><meta charset=utf-8><canvas></canvas><script src="/e.js"></script>'); }); await new Promise(k => srv.listen(0, '127.0.0.1', k));
const env = { ...process.env, EGL_PLATFORM: 'surfaceless', LIBGL_ALWAYS_SOFTWARE: '1', MOZ_WEBGL_FORCE_EGL: '1' }, soft = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const runs = [
  ['firefox', 'WebGL 2 off', { env, firefoxUserPrefs: { 'webgl.enable-webgl2': false } }, 'no-webgl2', 4], ['firefox', 'all WebGL off', { env, firefoxUserPrefs: { 'webgl.disabled': true } }, 'blocked-by-browser', 4], ['firefox', 'as it comes', { env }, null, 4], ['firefox', 'working', { env, firefoxUserPrefs: { 'webgl.force-enabled': true } }, '', null],
  ['chromium', 'no graphics', { args: ['--disable-gpu', '--disable-software-rasterizer'] }, 'acceleration-off', 12], ['chromium', '3D switched off', { args: ['--disable-3d-apis'] }, 'blocked-by-browser', 4], ['chromium', 'working', { args: soft }, '', null, true]
];
let bad = 0;
for (const [name, what, opt, reason, asked, software] of runs) {
  let b; try {
    b = await kit(name, process.env['PLAYWRIGHT_' + name.toUpperCase()]).launch(opt); const p = await b.newPage(); await p.goto(`http://127.0.0.1:${srv.address().port}/`);
    const r = await p.evaluate(async () => {
      const asked = [], own = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, w = {}) { asked.push([w.powerPreference ?? null, w.failIfMajorPerformanceCaveat ?? null]); return own.call(this, kind, w); };
      const out = { asked }, t = performance.now(); try { const e = await FuseEngine.create(document.querySelector('canvas')); out.reason = ''; out.card = e.g.card; out.software = e.software; out.notice = e.notice; out.echo = e.gl.getContextAttributes().failIfMajorPerformanceCaveat; e.dispose(); } catch (e) { Object.assign(out, { name: e.name, code: e.code, reason: e.reason, detail: e.detail, message: e.message }); } out.ms = Math.round(performance.now() - t);
      HTMLCanvasElement.prototype.getContext = own; out.probe = FuseEngine.canDraw(); return out;
    });
    console.log(`==   ${name}, ${what}:`, JSON.stringify({ ...r, asked: r.asked.length }));
    // null: the machine decides, so only that a word was given, and that Firefox as it comes is not told to be replaced
    if (reason === null) assert(r.reason === '' || r.reason && r.reason !== 'no-webgl2', 'a truthful word'); else assert.equal(r.reason, reason);
    if (reason !== null && asked) assert.equal(r.asked.length, asked); if (r.reason) assert.deepEqual(r.asked.slice(0, 4), [['high-performance', true], ['high-performance', null], [null, null], ['low-power', false]]); assert.equal(r.probe.ok, !r.reason); assert.equal(r.probe.reason, r.reason); assert.equal(typeof r.probe.webgpu, 'boolean');
    if (software) assert(r.software && /Restart your browser/.test(r.notice), 'it says it is drawing without the card'); console.log('ok  ', name, what);
  } catch (e) { bad++; console.log('FAIL', name, what, String(e.message || e).slice(0, 600)); } await b?.close();
}
srv.close(); process.exit(bad ? 1 : 0);
