// Checks for the Roblox reader that need no browser: the unpacker against Node's own, and our example place.
import fs from 'fs'; import zlib from 'zlib'; import path from 'path'; const here = path.dirname(new URL(import.meta.url).pathname), src = path.join(here, '../src');
const code = fs.readdirSync(src).filter(f => /^(10|20|25)/.test(f)).sort().map(f => fs.readFileSync(path.join(src, f), 'utf8')).join('\n');
const { rbxZstd, readModel } = new Function('"use strict";\n' + code + '\nreturn { rbxZstd, readModel };')();
let bad = 0; const ok = (n, v, x = '') => { console.log(v ? 'ok  ' : 'FAIL', n, x); if (!v) bad++; };
let seed = 5; const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647;
const makers = [k => Buffer.alloc(k, 7), k => Buffer.from(Array.from({ length: k }, () => rnd() * 256 | 0)), k => Buffer.from(Array.from({ length: k }, () => rnd() * 4 | 0)), k => Buffer.from(Array.from({ length: k }, (_, i) => 'the quick brown fox jumps '.charCodeAt(i % 26) ^ (rnd() < .02 ? 1 : 0))), k => Buffer.from(new Float32Array(Array.from({ length: k >> 2 }, (_, i) => Math.sin(i / 50) * 100)).buffer), k => Buffer.from(code).subarray(0, k)];
if (zlib.zstdCompressSync) { let good = 0, n = 0; for (const size of [0, 1, 100, 5000, 70000, 300000]) for (const mk of makers) for (const level of [1, 3, 19]) { const data = mk(size), z = zlib.zstdCompressSync(data, { params: { [zlib.constants.ZSTD_c_compressionLevel]: level } }); n++; try { if (Buffer.compare(Buffer.from(rbxZstd(new Uint8Array(z))), data) === 0) good++; } catch { } } ok('unpacker matches Node on every input', good === n, `${good} of ${n}`); }
else console.log('     (this Node has no Zstandard of its own, so the unpacker check is skipped)');
const town = await readModel(new Uint8Array(fs.readFileSync(path.join(here, '../examples/tiny-town.rbxlx'))), { name: 'tiny-town.rbxlx' });
ok('example place opens', town.format === 'roblox-xml' && town.roblox.shown === 136, JSON.stringify(town.roblox));
ok('its script is skipped, not read', town.roblox.scripts === 1 && !JSON.stringify(town.warnings).includes('never run by'));
for (const [n, d] of [['empty', new Uint8Array(0)], ['cut short', new Uint8Array(fs.readFileSync(path.join(here, '../examples/tiny-town.rbxlx')).subarray(0, 300))], ['rubbish', Uint8Array.from('<roblox!' + 'x'.repeat(200), c => c.charCodeAt(0))]]) { let said = ''; try { await readModel(d, { name: 'x.rbxl' }); } catch (e) { said = e.message; } ok('a ' + n + ' file gives a plain message', said.length > 10 && !/undefined|TypeError|RangeError/.test(said), said); }
process.exit(bad ? 1 : 0);
