#!/usr/bin/env node
// Joins src/ into dist/: the library as a plain script and as a module, the one-tag embed (library + <fuse-viewer>),
// and the self-contained viewer pages. No dependencies: node build.mjs
import fs from 'fs'; import path from 'path'; import crypto from 'crypto';
const here = path.dirname(new URL(import.meta.url).pathname);
const R = f => fs.readFileSync(path.join(here, f), 'utf8');
const W = (f, s) => { fs.mkdirSync(path.dirname(path.join(here, f)), { recursive: true }); fs.writeFileSync(path.join(here, f), s); console.log(f, (Buffer.byteLength(s) / 1024).toFixed(0) + ' KB'); };
const parts = fs.readdirSync(path.join(here, 'src')).filter(f => /^\d.*\.js$/.test(f)).sort().map(f => R('src/' + f)).join('\n');
const version = (parts.match(/VERSION: '([^']+)'/) || [])[1]; if (!version) throw Error('No VERSION in src');
const note = `Fuse Engine ${version}. Draws 3D models in a browser with WebGL2. MIT licence, (c) AceMedia. https://fuse.acemedia.ninja`;
const body = `(function (root) {\n'use strict';\n${parts}\nif (typeof module !== 'undefined' && module.exports) module.exports = FuseEngine; else root.FuseEngine = FuseEngine;\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n`;
const lib = `// ${note}\n${body}`;
W('dist/fuse-engine.js', lib);
W('dist/fuse-engine.mjs', `// ${note}\n${parts}\nexport { FuseEngine };\nexport default FuseEngine;\n`);
// The element looks for the global, so this file always sets it. Inside a bundle the library used to go to module.exports alone, and the tag then drew nothing.
const both = body.replace('module.exports = FuseEngine; else root.FuseEngine = FuseEngine;', 'module.exports = FuseEngine;\nroot.FuseEngine = FuseEngine;');
if (both === body) throw Error('The end of the library has changed: see how the viewer gets it');
const viewer = `// ${note}\n// One tag for a page: the library and the <fuse-viewer> element.\n${both}${R('embed/fuse-viewer-element.js')}`;
W('dist/fuse-viewer.js', viewer);
for (const p of fs.readdirSync(path.join(here, 'viewer')).filter(f => f.endsWith('.html')))
  W('dist/' + p, R('viewer/' + p)
    .replace(/<script src="([^"]+)"><\/script>/g, (_, f) => '<script>' + (f.includes('fuse-engine') ? lib : R('viewer/' + f)).replace(/<\/script/gi, '<\\/script') + '</script>')
    .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, f) => `<style>${R('viewer/' + f)}</style>`));
// Files of their own, for the pages that want them.
for (const [file, Name, what, names] of [['input', 'FuseInput', 'Fuse Input', 'sample, create'], ['synth', 'FuseSynth', 'Fuse Synth', 'readMidi, readTune, create'], ['music', 'FuseMusic', 'Fuse Music', 'create'], ['space', 'FuseSpace', 'Fuse Space', 'create'], ['character', 'FuseCharacter', 'Fuse Character', 'BODY, MOVES, PRESETS, settings, create, controls'], ['terrain', 'FuseTerrain', 'Fuse Terrain', 'PRESETS, LIMITS, NAMES, settings, create'], ['upscale', 'FuseUpscale', 'Fuse Upscale', 'create'], ['kit', 'FuseKit', 'Fuse Kit', 'gizmo, monitors, store, grid, stage, editor']]) {
  const src = file === 'kit' ? fs.readdirSync(path.join(here, 'kit')).filter(f => f.endsWith('.js')).sort().map(f => R('kit/' + f)).join('\n') : file === 'terrain' ? R('terrain/fuse-terrain.js').replace(/^[ \t]*(?:\/\/[^\n]*|\/\*\*[^\n]*\*\/)\n/gm, '') : R(`${file}/fuse-${file}.js`), about = `// ${what}, part of Fuse Engine ${version}. MIT licence, (c) AceMedia. https://fuse.acemedia.ninja`;
  W(`dist/fuse-${file}.js`, `${about}\n(function (root) {\n'use strict';\n${src}\nconst ${Name} = { ${names} };\nif (typeof module !== 'undefined' && module.exports) module.exports = ${Name}; else root.${Name} = ${Name};\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n`);
  W(`dist/fuse-${file}.mjs`, `${about}\n${src}\nexport { ${names} };\nexport default { ${names} };\n`);
}
// What a page needs to pin the embed: its size and integrity value.
const sri = f => 'sha384-' + crypto.createHash('sha384').update(fs.readFileSync(path.join(here, f))).digest('base64');
W('dist/manifest.json', JSON.stringify({ version, files: ['fuse-viewer.js', 'fuse-engine.js', 'fuse-engine.mjs', 'fuse-input.js', 'fuse-input.mjs', 'fuse-synth.js', 'fuse-synth.mjs', 'fuse-music.js', 'fuse-music.mjs', 'fuse-space.js', 'fuse-space.mjs', 'fuse-character.js', 'fuse-character.mjs', 'fuse-terrain.js', 'fuse-terrain.mjs', 'fuse-upscale.js', 'fuse-upscale.mjs', 'fuse-kit.js', 'fuse-kit.mjs', 'embed.html'].map(f => ({ name: f, bytes: fs.statSync(path.join(here, 'dist', f)).size, integrity: sri('dist/' + f), sha256: crypto.createHash('sha256').update(fs.readFileSync(path.join(here, 'dist', f))).digest('hex') })) }, null, 1) + '\n');
