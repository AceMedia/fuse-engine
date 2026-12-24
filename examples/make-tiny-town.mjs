// Writes examples/tiny-town.rbxlx: a small place of our own, in Roblox's XML file kind, for trying the importer.
// Blocks, wedges, balls and cylinders only. Run: node examples/make-tiny-town.mjs
import fs from 'fs'; import path from 'path';
const items = []; let id = 0;
const M = { plastic: 256, smooth: 272, neon: 288, wood: 512, brick: 848, metal: 1088, grass: 1280, glass: 1568, concrete: 816, sand: 1296 };
const rotY = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; }, rotZ90 = [0, -1, 0, 1, 0, 0, 0, 0, 1];
function part(name, cls, shape, size, pos, rgb, mat = 'plastic', rot = rotY(0), tr = 0) {
  const R = rot.map((v, i) => `<R${(i / 3 | 0)}${i % 3}>${+v.toFixed(6)}</R${(i / 3 | 0)}${i % 3}>`).join('');
  items.push(`  <Item class="${cls}" referent="RBX${id++}">
   <Properties>
    <string name="Name">${name}</string>
    <bool name="Anchored">true</bool>
    <CoordinateFrame name="CFrame"><X>${pos[0]}</X><Y>${pos[1]}</Y><Z>${pos[2]}</Z>${R}</CoordinateFrame>
    <Color3uint8 name="Color3uint8">${(0xff000000 + (rgb[0] << 16) + (rgb[1] << 8) + rgb[2]) >>> 0}</Color3uint8>
    <token name="Material">${M[mat]}</token>
    <float name="Transparency">${tr}</float>${cls === 'Part' ? `\n    <token name="shape">${shape}</token>` : ''}
    <Vector3 name="size"><X>${size[0]}</X><Y>${size[1]}</Y><Z>${size[2]}</Z></Vector3>
   </Properties>
  </Item>`);
}
const block = (n, s, p, c, m, r, t) => part(n, 'Part', 1, s, p, c, m, r, t), ball = (n, d, p, c, m) => part(n, 'Part', 0, [d, d, d], p, c, m), wedge = (n, s, p, c, m, r) => part(n, 'WedgePart', 1, s, p, c, m, r);
const post = (n, d, h, p, c, m) => part(n, 'Part', 2, [h, d, d], p, c, m, rotZ90); // a cylinder lies along its X, so stand it up
block('Grass', [120, 2, 120], [0, -1, 0], [86, 150, 72], 'grass'); block('Road', [120, .4, 14], [0, .2, 0], [70, 72, 78], 'concrete'); block('Path', [8, .4, 40], [-26, .2, -27], [196, 180, 150], 'sand');
for (let i = -5; i <= 5; i++) block('Road line', [5, .1, .6], [i * 10, .45, 0], [240, 232, 200], 'smooth');
function house(x, z, w, wall, roof, turn) {
  const h = 10, d = 14, a = turn ? Math.PI : 0, f = turn ? -1 : 1;
  block('Wall', [w, h, d], [x, h / 2, z], wall, 'brick'); block('Door', [3.2, 6.4, .5], [x - w / 4, 3.2, z - f * (d / 2 + .1)], [92, 58, 40], 'wood');
  block('Window', [4, 3.4, .4], [x + w / 5, 6, z - f * (d / 2 + .1)], [170, 215, 235], 'glass', rotY(0), .5); block('Step', [5, .8, 2.4], [x - w / 4, .4, z - f * (d / 2 + 1.2)], [150, 150, 150], 'concrete');
  wedge('Roof', [w + 2, 5, d / 2 + 1], [x, h + 2.5, z - (d / 4 + .5)], roof, 'smooth', rotY(0)); wedge('Roof', [w + 2, 5, d / 2 + 1], [x, h + 2.5, z + (d / 4 + .5)], roof, 'smooth', rotY(Math.PI));
  block('Chimney', [2.4, 6, 2.4], [x + w / 3, h + 4, z + 2], [120, 70, 60], 'brick'); void a;
}
house(-30, -22, 18, [214, 190, 150], [170, 70, 60]); house(-4, -22, 16, [190, 200, 215], [70, 90, 130]); house(22, -22, 20, [225, 205, 160], [90, 120, 80]);
house(-20, 24, 18, [205, 170, 160], [110, 70, 110], true); house(10, 24, 22, [180, 205, 190], [150, 90, 50], true);
function tree(x, z, s = 1) { post('Trunk', 1.6 * s, 6 * s, [x, 3 * s, z], [110, 78, 50], 'wood'); ball('Leaves', 8 * s, [x, 8.5 * s, z], [60, 140, 70], 'grass'); ball('Leaves', 5.5 * s, [x + 2 * s, 11 * s, z + 1], [80, 165, 80], 'grass'); }
tree(-44, -10); tree(40, -12, 1.2); tree(-42, 14, .9); tree(34, 16); tree(46, 34, 1.3); tree(-48, 40, 1.1); tree(0, 44, .8);
for (let i = -2; i <= 2; i++) { post('Lamp post', .6, 12, [i * 22, 6, 9], [60, 62, 70], 'metal'); ball('Lamp', 2, [i * 22, 12.6, 9], [255, 226, 150], 'neon'); }
// a little playground: slide, climbing frame, ball pool
block('Sand pit', [26, .6, 20], [38, .3, -38], [230, 205, 150], 'sand'); block('Slide tower', [5, 8, 5], [32, 4, -42], [230, 90, 70], 'smooth'); wedge('Slide', [4, 8, 12], [32, 4, -33.5], [250, 205, 60], 'metal', rotY(Math.PI));
for (const [dx, dz] of [[0, 0], [8, 0], [0, 8], [8, 8]]) post('Frame leg', .5, 9, [40 + dx, 4.5, -44 + dz], [70, 130, 220], 'metal');
for (const dz of [0, 8]) part('Frame bar', 'Part', 2, [8.5, .5, .5], [44, 9, -44 + dz], [70, 130, 220], 'metal'); for (const dx of [0, 8]) part('Frame bar', 'Part', 2, [8.5, .5, .5], [40 + dx, 9, -40], [70, 130, 220], 'metal', rotY(Math.PI / 2));
let s = 3; const rnd = () => (s = s * 48271 % 2147483647) / 2147483647; const cols = [[235, 80, 80], [80, 160, 235], [250, 210, 70], [110, 200, 110], [190, 110, 220]];
for (let i = 0; i < 40; i++) ball('Ball', 1.6, [42 + rnd() * 7, 1.4 + rnd() * 1.2, -34 + rnd() * 5], cols[i % 5], 'smooth');
block('Sign', [10, 3, .6], [0, 9, -8], [40, 44, 52], 'metal'); block('Sign light', [8.6, 1.6, .2], [0, 9, -8.4], [98, 196, 201], 'neon'); for (const x of [-4, 4]) post('Sign post', .5, 8, [x, 4, -8], [60, 62, 70], 'metal');
part('Corner stone', 'CornerWedgePart', 1, [4, 4, 4], [-12, 2, 10], [150, 150, 160], 'concrete');
// one script on purpose, to show that scripts are skipped and never run
items.push(`  <Item class="Script" referent="RBX${id++}"><Properties><string name="Name">Hello</string><ProtectedString name="Source"><![CDATA[print("this is never run by Fuse Engine")]]></ProtectedString></Properties></Item>`);
const xml = `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
 <Item class="Workspace" referent="RBX${id++}">
  <Properties><string name="Name">Workspace</string></Properties>
${items.join('\n')}
 </Item>
</roblox>
`;
const out = path.join(path.dirname(new URL(import.meta.url).pathname), 'tiny-town.rbxlx'); fs.writeFileSync(out, xml); console.log(out, xml.length, 'bytes', items.length, 'items');
