#!/usr/bin/env node
// Is the release really out, and the same everywhere? Compares this repository, npm, GitHub and the website, installs the
// package from npm in an empty folder and draws with it. Reads public addresses only, so it needs no sign-in.
//   node tools/check-release.mjs                 the whole check (needs Playwright and Chrome, see README)
//   node tools/check-release.mjs --no-browser    everything but the drawing: not enough to call a release finished
//   node tools/check-release.mjs --before        only what is in this folder, to run before anything is published
import fs from 'fs'; import os from 'os'; import path from 'path'; import crypto from 'crypto'; import http from 'http';
import { execFileSync } from 'child_process'; import { createRequire } from 'module'; import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), SITE = 'https://fuse.acemedia.ninja', REPO = 'AceMedia/fuse-engine';
const browser = !process.argv.includes('--no-browser');
const read = f => fs.readFileSync(path.join(root, f), 'utf8'), pkg = JSON.parse(read('package.json')), V = pkg.version;
const sha = (b, how = 'sha256', as = 'hex') => crypto.createHash(how).update(b).digest(as);
let failed = 0;
const ok = (name, good, note = '') => { if (!good) failed++; console.log((good ? 'ok    ' : 'FAIL  ') + name + (note ? ': ' + note : '')); };
const same = (name, got, want = V) => ok(name, got === want, got === want ? String(got) : `${got}, expected ${want}`);
const step = async (name, fn) => { try { await fn(); } catch (e) { ok(name, false, String(e.message || e).split('\n')[0]); } };
const get = async url => { const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(30000), headers: { 'user-agent': 'fuse-engine-release-check' } }); if (!r.ok) throw Error(`${url} answered ${r.status}`); return r; };
const text = async url => (await get(url)).text(), json = async url => (await get(url)).json();
console.log(`Fuse Engine ${V}\n`);

const manifest = JSON.parse(read('dist/manifest.json'));
same('dist is built for this version', manifest.version);
same('src has this version', (read('src/70-engine.js').match(/VERSION: '([^']+)'/) || [])[1]);
for (const f of manifest.files) same(`dist/${f.name} is the file in the manifest`, sha(fs.readFileSync(path.join(root, 'dist', f.name))), f.sha256);
same('posts and docs read for this version (RELEASING.md)', (read('RELEASING.md').match(/^Posts and docs read for: (\S+)$/m) || [])[1]);

// CHANGES.txt is the one changelog. The website is built from its dated entries, and says which text it had with this sum.
const entries = fs.existsSync(path.join(root, 'CHANGES.txt')) ? read('CHANGES.txt').split(/^(?== \d)/m).slice(1).map(s => s.trim()).filter(s => /^Release Date: \S/m.test(s)) : [];
const number = s => s.match(/^= (\S+) =/)?.[1];
same('CHANGES.txt, newest entry with a release date', entries.length ? number(entries[0]) : 'none');
ok('CHANGES.txt says what changed', /^\* \S/m.test(entries[0] || ''));
if (process.argv.includes('--before')) { console.log(failed ? `\n${failed} failed. Do not publish ${V} yet.` : `\n${V} is ready to publish.`); process.exit(failed ? 1 : 0); }

await step('npm', async () => same('npm, latest', (await json('https://registry.npmjs.org/fuse-engine'))['dist-tags'].latest));
let sums = '', live = {};
await step('website', async () => {
  live = await json(SITE + '/release.json'); same('website', live.version);
  same('website viewer is this build', live.integrity, manifest.files.find(f => f.name === 'fuse-viewer.js').integrity);
  same('changelog, newest entry', ((await text(SITE + '/changelog/')).match(/\b\d+\.\d+\.\d+\b(?=\s*<)/) || [])[0]);
  same('website changelog is this CHANGES.txt', live.changes, sha(entries.join('\n\n')));
  const page = await text(SITE + '/download/'); sums = await text(SITE + '/download/SHA256SUMS.txt');
  ok('download page offers this version', page.includes(`fuse-engine-${V}.zip`));
  ok('download page has the npm command', page.includes('npm install fuse-engine'));
  same('download zip matches its checksum', sha(Buffer.from(await (await get(`${SITE}/download/fuse-engine-${V}.zip`)).arrayBuffer())), (sums.match(new RegExp(`(\\w{64})  fuse-engine-${V.replace(/\./g, '\\.')}\\.zip`)) || [])[1]);
});
await step('GitHub', async () => {
  const r = await json(`https://api.github.com/repos/${REPO}/releases/latest`); same('GitHub, latest release', r.tag_name, 'v' + V);
  const zip = r.assets.find(a => a.name === `fuse-engine-${V}.zip`);
  same('GitHub zip is the website zip', zip && zip.digest, 'sha256:' + ((sums.match(/(\w{64})  fuse-engine-/) || [])[1] || 'missing'));
});

// Every page people read: a script it tells them to load must exist and match its integrity value, and nothing may still say npm is on its way.
await step('posts and docs', async () => {
  const posts = [...new Set([...(await text(SITE + '/blog/')).matchAll(/href="[^"]*?([a-z0-9-]+)\/"/g)].map(m => m[1]))].filter(s => fs.existsSync(path.join(root, '../fuse-site/blog', s)) || /-.*-/.test(s));
  const pages = ['/', '/docs/', '/api/', '/download/', '/demo/', ...posts.map(s => `/blog/${s}/`)], seen = new Map();
  ok('found the blog posts', posts.length > 0, `${posts.length} posts`);
  await Promise.all(pages.map(async p => {
    const body = (await text(SITE + p)).replace(/<[^>]*>/g, m => m.startsWith('<script') ? m : '').replace(/&quot;|&#34;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&');
    const late = body.match(/npm (shortly|soon)|(coming|soon) (to|on) npm/i); if (late) ok(p, false, `says "${late[0]}"`);
    for (const m of body.matchAll(/fuse-engine@(\d+\.\d+\.\d+)/g)) if (m[1] !== V) ok(p, false, `tells people to install ${m[0]}`);
    for (const m of body.matchAll(/src="(?:https:\/\/fuse\.acemedia\.ninja)?(\/cdn\/[^"]+)"\s+integrity="([^"]+)"/g)) seen.set(m[1] + ' ' + m[2], p);
  }));
  await Promise.all([...seen].map(async ([k, p]) => {
    const [file, want] = k.split(' '), got = 'sha384-' + sha(Buffer.from(await (await get(SITE + file)).arrayBuffer()), 'sha384', 'base64');
    ok(`${p} script ${file.split('/')[2]} loads and matches`, got === want);
  }));
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fuse-npm-'));
try {
  await step('install from npm', async () => {
    fs.writeFileSync(path.join(dir, 'package.json'), '{"private":true}');
    execFileSync('npm', ['install', '--prefer-online', '--no-audit', '--no-fund', '--ignore-scripts', `fuse-engine@${V}`], { cwd: dir, stdio: 'pipe', timeout: 120000 });
    const at = path.join(dir, 'node_modules/fuse-engine');
    for (const f of manifest.files) same(`npm ${f.name} is this build`, sha(fs.readFileSync(path.join(at, 'dist', f.name))), f.sha256);
    const run = (...a) => execFileSync(process.execPath, a, { cwd: dir, encoding: 'utf8' }).trim();
    same('npm package, import', run('--input-type=module', '-e', "import F from 'fuse-engine'; console.log(F.VERSION)"));
    same('npm package, require', run('-e', "console.log(require('fuse-engine').VERSION)"));
  });
  if (browser) await step('drawing with the npm package', async () => {
    let chromium; try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch (e) { throw Error('Playwright is not installed, so nothing was drawn'); }
    fs.writeFileSync(path.join(dir, 'index.html'), `<!doctype html><script type="importmap">{"imports":{"fuse-engine":"/node_modules/fuse-engine/dist/fuse-engine.mjs"}}</script>
<script defer src="/node_modules/fuse-engine/dist/fuse-viewer.js"></script><fuse-viewer sample="windmill" style="height:300px"></fuse-viewer><canvas id="c" width="400" height="300"></canvas>
<script type="module">import FuseEngine from 'fuse-engine'; const e = await FuseEngine.create(document.getElementById('c')); const f = await e.load(FuseEngine.sample('windmill')); e.setMode('preview'); FuseEngine.controls(e); e.start(); window.lib = f.triangles;</script>`);
    // The same file as a bundler wraps it, with a module of its own.
    fs.writeFileSync(path.join(dir, 'bundled.html'), `<!doctype html><fuse-viewer sample="windmill" style="height:300px"></fuse-viewer><script>(function (module, exports) {${fs.readFileSync(path.join(dir, 'node_modules/fuse-engine/dist/fuse-viewer.js'), 'utf8').replace(/<\/script/gi, '<\\/script')}\n})({ exports: {} }, {});</script>`);
    const server = http.createServer((q, a) => { const f = path.join(dir, q.url === '/' ? 'index.html' : q.url); if (!fs.existsSync(f)) return a.writeHead(404).end(); a.writeHead(200, { 'content-type': /js$/.test(f) ? 'text/javascript' : 'text/html' }).end(fs.readFileSync(f)); });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const b = await chromium.launch({ channel: 'chrome', headless: true, args: process.platform === 'darwin' ? ['--use-angle=metal'] : [] });
    try {
      const page = await b.newPage(), errors = []; page.on('pageerror', e => errors.push(String(e)));
      await page.addInitScript(() => addEventListener('fuse-load', e => { window.tag = e.detail.triangles; }, true));
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      await page.waitForFunction(() => window.lib && window.tag, null, { timeout: 45000 }).catch(() => {});
      const got = await page.evaluate(() => ({ lib: window.lib, tag: window.tag }));
      ok('npm library opens a model in a browser', got.lib > 0, `${got.lib} triangles`); ok('npm viewer tag opens a model in a browser', got.tag > 0, `${got.tag} triangles`);
      await page.goto(`http://127.0.0.1:${server.address().port}/bundled.html`);
      await page.waitForFunction(() => window.tag, null, { timeout: 45000 }).catch(() => {});
      const inBundle = await page.evaluate(() => window.tag); ok('npm viewer tag opens a model when bundled', inBundle > 0, `${inBundle} triangles`);
      ok('no page errors', !errors.length, errors[0]);
    } finally { await b.close(); server.close(); }
  });
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

console.log(failed ? `\n${failed} failed. ${V} is not finished.` : browser ? `\n${V} is out, and the same everywhere.` : `\nAll the same, but nothing was drawn. Run it without --no-browser before calling ${V} finished.`);
process.exitCode = failed ? 1 : 0;
