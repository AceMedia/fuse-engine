// A road with red and white posts, trees and houses, for the pages that show one world through several displays
function road(engine) {
  const mat = (colour, more) => engine.addMaterial({ colour, roughness: .85, ...more }), shapes = FuseEngine.shapes, box = (x, y, z, w, h, d, material) => engine.addNode({ mesh: boxes[material] ??= engine.addMesh({ ...shapes.cube(0, 0, 0, 1, 1, 1), material }), translation: [x, y, z], scale: [w, h, d] }), boxes = {};
  engine.batch(() => {
    const grass = mat([.17, .3, .1]), tar = mat([.07, .075, .08]), white = mat([.85, .85, .8]), red = mat([.7, .08, .05]), trunk = mat([.2, .12, .06]), leaf = mat([.08, .26, .07]), walls = [[.72, .6, .45], [.5, .6, .66], [.7, .42, .34]].map(c => mat(c)), roof = mat([.3, .1, .08]);
    box(0, -.3, -60, 260, .5, 400, grass); box(0, -.04, -60, 9, .1, 400, tar); for (let z = 40; z > -240; z -= 6) box(0, .02, z, .18, .02, 3, white); for (const x of [-4.2, 4.2]) box(x, .02, -60, .16, .02, 400, white); for (const x of [-2.3, -.9]) box(x, .02, -60, .12, .02, 400, red); for (let z = 40; z > -240; z -= 2) box(-1.6, .02, z, 1.3, .02, .1, white);
    for (let z = 40, i = 0; z > -240; z -= 4, i++) for (const x of [-5.2, 5.2]) box(x, .45, z, .16, .9, .16, i % 2 ? red : white); for (const x of [-5.2, 5.2]) box(x, .72, -60, .1, .22, 400, white);
    for (let i = 0; i < 46; i++) { const z = 34 - i * 6, l = i % 2 ? 1 : -1, x = l * (10 + i * 37 % 7); if (i % 3) { box(x, 1.4, z, .5, 2.8, .5, trunk); box(x, 4, z, 3, 3.4, 3, leaf); } else { const h = 4 + i % 4; box(l * 14, h / 2, z, 7, h, 7, walls[i % walls.length]); box(l * 14, h + .3, z, 7.8, .6, 7.8, roof); } }
  });
}
