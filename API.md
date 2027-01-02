# Fuse Engine API, version 0.10.0

Status: this is the contract the Blender add-on can build against. Names here will not change; new optional fields may be added.
The library is one plain script, `dist/fuse-engine.js` (global `FuseEngine`), or a module, `dist/fuse-engine.mjs`
(`import FuseEngine from 'fuse-engine'` after `npm install fuse-engine`). It needs WebGL2 with float render targets, and it never makes an outside request by itself.

## Conventions

- Right-handed, **Y up**, metres, as in glTF. Matrices are 16 numbers, **column-major** (translation is 12, 13, 14).
- Cameras and lights point down their own **-Z**, with +Y up. This is the same as Blender, so a Blender object matrix `M`
  (Z up) becomes `C * M`, where `C` turns Z up into Y up: `(x, y, z) -> (x, z, -y)`. `FuseEngine.fromBlender(m)` does this for a
  column-major matrix. Blender's `matrix_world` prints by rows: flatten it by columns first.
- Colours are linear RGB, 0 to 1 and above, unless the name says sRGB. Angles are **radians**.

## Quick start (headless Chrome)

    const engine = await FuseEngine.create();                    // no canvas: draws off screen
    await engine.load(glbArrayBuffer, { format: 'glb' });
    const out = await engine.render({
      width: 960, height: 540, mode: 'rendered', samples: 64,
      camera: { matrix: [/* 16 */], fovY: 0.69 },
      lights: [{ type: 'point', position: [3, 4, 2], power: 800, radius: 0.1 }],
      world: { type: 'colour', colour: [0.05, 0.05, 0.05], strength: 1 },
      transparent: false,
      onProgress: p => console.log(p.samples, p.of)
    });
    // out.data: Uint8ClampedArray, RGBA, top row first, sRGB, straight (not premultiplied) alpha
    const png = await engine.toBlob(out, 'image/png');
    engine.dispose();

## FuseEngine

| Call | What it does |
|---|---|
| `FuseEngine.supported()` | `{ ok, reason, card, software, notice }`. `reason` is a plain sentence to show people |
| `FuseEngine.canDraw()` | `{ ok, reason, detail, webgpu, software, notice }`: the same question for code, asked afresh each time and with no engine left behind. See [When 3D will not start](#when-3d-will-not-start) |
| `await FuseEngine.create(canvas?, options?)` | Makes an engine. Options: `alpha`, `maxPixelRatio` (2), `textureBudgetMB` (256), `maxTextureSize` (2048), `warm` (true: get Rendered ready in the background) |
| `FuseEngine.fromBlender(m16)` | Z up to Y up, for objects, cameras and lights |
| `FuseEngine.samples` | Names of the built-in models. `FuseEngine.sample(name)` returns GLB bytes or a scene description |
| `FuseEngine.controls(engine, element?, options?)` | Orbit, pan, zoom by mouse, touch and keyboard |
| `FuseEngine.MODES`, `PRESETS`, `VERSION` | Lists |

### When 3D will not start

A browser that has WebGL 2 can still refuse it: it is turned off for that graphics driver, graphics acceleration is off, or the card is busy. `create()` asks in four ways (the power you chose and not slow, the same but slow will do, no choice of power, then low power), and if that fails it waits a quarter of a second and then three quarters and asks again, unless the browser's answer is final. Then it rejects with a `FuseError` whose `message` is a plain sentence to show people, whose `reason` is one of these words, and whose `detail` is the browser's own text, if it gave any.

| `reason` | What happened |
|---|---|
| `blocked-by-browser` | The browser has WebGL 2 and has turned it off on this device |
| `acceleration-off` | Graphics acceleration is off, or the driver did not start. A browser that has run short before this page drew anything can say the same |
| `no-webgl2` | There is no WebGL 2 in this browser, or it is switched off in its settings |
| `busy` | It worked on this page before, or the browser says it has run out: too many 3D views, or no memory left on the card |
| `lost` | The graphics card stopped, and the browser is holding 3D back |
| `missing-feature` | WebGL 2 started, but without float pictures |
| `unknown` | None of these could be told from what the browser said |

**Drawing without the graphics card.** After a card has hung, a browser may still start 3D but draw it on the processor, often until it is restarted. `engine.software` is then `true` and `engine.notice` is a sentence to show people: "This browser is drawing without your graphics card, so 3D will be slow. Restart your browser. If that does not help, turn on graphics acceleration in its settings." Otherwise `notice` is empty. Both are looked at again when a stopped card comes back, and `restored` carries them. `canDraw()` and `supported()` give them too, before there is an engine; in `canDraw()`, `notice` is the plain sentence for a refusal as well. This is found by asking for a context with `failIfMajorPerformanceCaveat`, not by timing. The card's name counts only when it is the name of a drawing program, because Firefox reports a made-up card. One gap: Firefox on Linux grants that context even when it draws in software, and hides the name, so there `software` stays `false`.

`detail` can name the graphics card, so think before you send it anywhere; `reason` is safe to count. `webgpu` in `canDraw()` is only whether the browser offers WebGPU. The engine draws with WebGL 2.

A browser keeps only so many WebGL contexts alive on a page, and Chrome drops the oldest one after 16. Use one engine for many pictures where you can, and `dispose()` of those you have finished with.

## Engine

### `await engine.load(source, options?)` -> facts
`source`: a URL on your own site, `File`, `Blob`, `ArrayBuffer`, `Uint8Array`, a `FileList` or array of files (a .gltf with its .bin and
pictures, an .obj with its .mtl), or a scene description. `options`: `format` (`'glb' | 'gltf' | 'obj' | 'stl' | 'rbxl'`, otherwise worked out),
`name`, `files` (`{ 'name.bin': ArrayBuffer }`), `images` (`{ 0: { width, height, data } }`: 8-bit RGBA dots, top row first, used in place of that glTF image, which then needs no file), `frame` (true: aim the camera at it), `empty` (true: open a file even if it has no surfaces, such as one with only lamps; new in 0.10.0), `onProgress(text)`.
Pass `rigidNodes` as an array of node indices to keep large, opaque, unshared meshes on the graphics card as they move. Leave out nodes whose vertices you edit with `updateMeshRuns`. Skins, morph targets and meshes with tangents keep their usual path.

For a folding layer in Preview or Stylised, give an eligible rigid glTF mesh explicit normals and a `_FUSE_FOLD` VEC4 attribute. The first three values are a displacement in local space. The last value is a signed timing code. Use 100 plus a phase from 0 to 1 for a canopy, or 102 plus the phase for a stem. Positive codes fold towards the displaced position as `world.fold` rises from 0 to 1. Negative codes unfold from it. The phase delays the start by up to 18% of the transition. Both texture coordinate sets remain available. Omit `world.fold` to show the unmodified mesh. This is a GPU effect. Offline rendering, picking and collisions use the original positions.
With culling enabled, large rigid meshes are checked in groups of 128 triangles. Each shadow map checks its own view so an object outside the camera can still cast a shadow.
The old model is freed first. Lights and cameras inside a glTF are returned in the facts and used unless you set your own.
Facts: `{ name, format, triangles, vertices, copies, batches, meshes, nodes, materials, textures, animations: [{name, seconds}], lights, cameras, bounds: {min, max, centre, radius}, warnings: [] }`.

Roblox places and models (`.rbxl`, `.rbxlx`, `.rbxm`, `.rbxmx`) open the same way. Only shapes, places, colours and materials are read; scripts are
stepped over and never run, and nothing is fetched from Roblox. Facts then carry `roblox: { shown, blocks, balls, cylinders, wedges, outlines, meshBoxes, hidden, scripts, pictures, terrain }`
and `warnings` holds plain sentences about what was left out. One stud becomes 0.28 metres.

MagicaVoxel models (`.vox`) open the same way. Every model in the file is set in its place, hidden faces are dropped and flat runs of one colour are joined. Colours come from the file's palette; glass, glowing and metal blocks keep those looks. Facts then carry `vox: { blocks, models, size, colours, faces }`. One block becomes 0.1 metres.

Blockbench models (`.bbmodel`) open the same way: boxes and meshes, with the pictures kept inside the file drawn sharp, pixel for pixel. Turns of pieces and groups are kept; animations are left out. Facts then carry `blockbench: { cubes, meshes, faces, textures, groups, skipped }`. Sixteen units become one metre.

Scene description, for sending geometry without a file:

    { materials: [{ name, colour:[r,g,b,a], metallic, roughness, emission:[r,g,b], transmission, ior, alphaMode:'OPAQUE|MASK|BLEND', alphaCutoff, doubleSided, clearcoat, clearcoatRoughness, subsurface, sheen:[r,g,b], sheenRoughness, volume }],
      meshes: [{ positions: Float32Array, indices?: Uint32Array, normals?, uvs?, colours?, material: 0, matrix?: [16], holdout?, shadowCatcher? }],
      volumes?: [...] }

`subsurface` is how far light travels between bounces under the skin, in metres (0 is off; about 0.0004 suits dough or wax). Only Rendered works it out; Preview softens the shading a little.
A scene may also carry `view: { camera, world, options, lights }`, used when it is opened (`load(..., { view: false })` ignores it) and returned as `facts.view`; `detail`, the size in metres
of its main object when the scene is much wider; `pictures: [{ bitmap }]` with `tex: { colour, normal, rough, emission, occlusion, light }` in a material; and `nodes` and `animations`.

### `engine.setMode(mode)`
`'wireframe' | 'solid' | 'preview' | 'rendered' | 'stylised'`.

### `engine.setCamera(camera)`, `engine.getCamera()`
Give either `matrix` (camera to world, 16) or `position`, `target` and `up`. Also:
`projection: 'perspective' | 'orthographic' | 'equirect' | 'fisheye'`, `fovY`, or `lens` + `sensor` (both mm) + `sensorFit: 'auto' | 'horizontal' | 'vertical'` as in Blender, `orthoHeight` (metres
seen from bottom to top), `shiftX`, `shiftY` (parts of the longer side, as Blender), `near`, `far`, `focus` (metres), `aperture` (lens radius in metres; or `fStop` with `lens`).
`maxAutoNear` (positive metres) caps the automatic near distance for perspective previews in very large scenes. An explicit near distance still sets a minimum. Smaller values reduce depth precision. Orthographic views, custom projection matrices and traced renders stay unchanged.
`projectionMatrix` (16 numbers, column-major, OpenGL clip space) replaces `fovY`, `lens`, the shifts, `orthoHeight`, `near` and `far`. It may be off-centre, and may be
perspective or orthographic; the path tracer builds its rays from the same numbers, so every mode lines up.

`equirect` sees the whole sphere, or part of it with `longitude: [from, to]` (0 is straight ahead, right is above zero) and `latitude: [from, to]`. `fisheye` (equidistant) takes `fov`, the full angle; the circle fills
the picture, so it is an ellipse unless the picture is square, as in Cycles, and outside it is see-through. Only Rendered can draw these: `render()` in another mode is refused, and the live view shows a plain camera. They have no lens blur.

### `engine.setLights(lights)`
`null` goes back to the lights in the file or the studio. Each light: `type: 'sun' | 'point' | 'spot' | 'area'`, `colour`, and `matrix`, or `position` + `direction`.
- `point`, `spot`: `power` in watts (intensity = power / 4π, as Blender) or `intensity` (per steradian); `radius`. Spot: `angle` (full cone), `blend` (0 to 1).
- `sun`: `strength` (W/m²), `angle` (full width).
- `area`: `power` in watts (radiance = power / (π × area)) or `radiance`; `width`, `height`, `shape: 'rect' | 'disc'`.
- `range` in metres (point, spot and area, 0.9.0 and newer) makes the light fade away to nothing at that distance, by the glTF rule. It is measured from the middle of the lamp. Without it the light goes on for ever, getting weaker. A range written in a glTF file is not used.
- `visible: false` may be given and changes nothing. No lamp is in the picture by itself in any mode, only the light it gives, though in Rendered a lamp with a size still shows in a mirror and through glass.
- `shadow: false` turns its shadow off. Up to 4,096 lights. Rendered uses them all, choosing by power and distance; the other modes draw the 16 strongest.
Glowing triangles are sampled in the same way, so a room lit only by panels settles as fast as one lit by lamps.

### `engine.setWorld(world)`
`{ type: 'studio' | 'sky' | 'sunset' | 'kitchen' | 'clouds' | 'colour' | 'equirect', colour, strength, rotation, visible, background, data, width, height }`.
`equirect` takes `data` (Float32Array, RGB or RGBA, linear, top row first; centre of the picture is -Z). `background: [r,g,b]` shows a flat colour behind the
model while the world still lights it. `visible: false` is the same as a see-through background.

`clouds` is a painted cloudscape: high sheets that run away to the horizon and a bank of heaped clouds along it, in a few flat tones with a dithered edge. It lights the model too, with a sun of its own, and it works in every mode that shows its surroundings.
Its settings are `cover` (0 to 1, 0.45), `storm` (0 to 1, 0), `night` (0 to 1, 0), `sun` (the direction towards the sun; a low sun warms the sky), `drift` (seconds of wind, 0), and `top` and `horizon` (linear colours in place of the usual ones).
Add `visible: true` to see it behind the model in the live view. The same settings always paint the same sky. Changing one paints it again on the page's own thread, a tenth of a second or so, so step `drift` now and then rather than every frame.

    engine.setWorld({ type: 'clouds', visible: true, cover: 0.6, sun: [0.8, 0.15, -0.5] });

Use `skyDip` (0 to 45 degrees) for the lower horizon seen above a globe. The sun stays at its true elevation.
With a shadow-casting sun, `shafts` (0 to 1) scatters light along the view ray. A positive `shadowRadius` (up to 200 metres) follows the camera unless an explicit shadow box takes precedence. All three default to zero.
Set `world.prism` to `{ strength: 1, seconds: 0, distance: 0, still: false }` for an animated sky with ringed planets and a colour shift in perspective Preview and Stylised views. Strength runs from 0 to 1. Zero distance keeps all geometry in front of the sky. A positive distance replaces scenery beyond that many metres. Use still for reduced motion. Omit prism to restore the original colours.

For shafts of light in dusty air, set `world.beams` to up to eight entries such as `{ from: [0, 5, 0], to: [1, 0, 0], width: .08, colour: [1, .62, .23] }`. Endpoints are world coordinates at least .01 apart. Width is the starting radius (.001 to 100). Linear RGB values (0 to 100) control brightness. Each beam widens and fades towards its end. Opaque surfaces hide the glow behind them. The beams do not illuminate objects. Use an empty list to clear them.

For curling tongues of fire, set `flame.folded` to true. Independently, `flame.radialLogs` adds glowing cracks to visible surfaces along six spokes at 60 degree intervals starting at +X. Use only with matching logs. In flame units each spoke has two tapered logs, from (radius, height) (0.524, -0.027) to (-0.092, 0.366) with thickness radius 0.126 to 0.084, and from (0.54, 0) to (0.127, 0.378) with radius 0.084 to 0.053. Both switches default to false.

For an animated flame in Preview or Stylised views, pass `flame: { position: [0, 0, 0], seconds: 0, size: 1 }` in the world. Position is the base in world units. Advance seconds with game time and hold it steady when paused. Size scales the whole volume from 0.01 to 100. At size 1 it reaches about 1.7 units above its base. Omit flame to switch it off. Add a point light separately to light nearby objects.

For moving low mist in perspective Preview and Stylised views, set fog and pass `mist: { height: 11, radius: 384, density: 0.0032, colour: [0.6, 0.8, 0.95], seconds: 0 }`. Height runs from 0 to 200 metres, radius from 0 to 2000 metres (zero for flat ground), density from 0 to 0.5. Advance seconds to move the bank. Omit mist for volume fog alone.

Call `engine.prepareClouds(nextWorld)` before a known weather change. It returns false when busy with another sky or when workers are unavailable. While `engine.preparingClouds(nextWorld)` is true, keep the current sky and lighting together. Then use `setWorld(nextWorld)` as usual. A cache miss draws synchronously. Use `clearClouds()` to cancel preparation and discard the spare sky.

`FuseEngine.flexTube(rings, sides = 12)` creates a reusable tube with 2 to 1024 rings and 3 to 64 sides. Pass an array of [x, y, z, radius] points to its `update` method. It returns reusable positions and normals. Unused rings fold into the tip.

An `equirect` picture is worked through once, when it is first drawn, which takes a moment for a big one. The engine knows it again by its `data`, the very same list. Give it an `id` as well (0.9.0 and newer), such as `id: 'hall'`, and it is known by that, so a new copy of the same dots is not worked through again. Change the `id` when the picture changes. Only the picture in use is kept, not the ones before it.
`backgroundStrength` and `backgroundBlur` (0.9.0 and newer) change how the world looks behind the model, and leave the light it gives alone. `backgroundStrength` takes the place of `strength` there, so 0 is black, and without it the two are the same. `backgroundBlur` goes from 0 (sharp) to 1 (only broad patches of colour).
They work in every mode. Reflections, and what is seen through glass, still show the world as it lights the model. They do nothing to a flat `background` or to `seen`.

    engine.setWorld({ type: 'sky', visible: true, strength: 1, backgroundStrength: 0.4, backgroundBlur: 0.3 });

`seen: { data, width, height }` is a second sky picture, in the same form as `equirect`, that only the camera sees (straight on or through clear glass), while the world above gives the light. Finished as it is: `strength` is not applied to it, `rotation` is. It may have an `id` too.
`fog: { scatter: [r,g,b], absorb: [r,g,b], anisotropy, emission: [r,g,b] }` fills the whole world with fog. See "Fog and smoke".

### `await engine.loadWorld(source, { maxWidth }?)` -> `{ width, height, data }`

New in 0.9.0. Reads a Radiance `.hdr` picture, the usual kind for photographs that light a scene. `source` is an address, a File or Blob, or the bytes. What comes back goes straight into `setWorld`; it is not used until you do that.
`maxWidth` makes a wider picture smaller by averaging, so a small bright sun keeps all its light. It is never made wider than the graphics card can take. 2048 is plenty for lighting; a sharp backdrop wants more. OpenEXR files, and pictures stored sideways or upside down, are refused with a `FuseError`.

    const picture = await engine.loadWorld('hall.hdr', { maxWidth: 2048 });
    engine.setWorld({ type: 'equirect', ...picture, id: 'hall.hdr', visible: true });

### Fog and smoke
One form everywhere, in linear light per metre: `{ scatter, absorb, anisotropy, emission }`. `scatter` is light turned aside, `absorb` is light lost, `anisotropy` runs from -1 (back) to 1 (onwards), `emission` is light given off. Only Rendered draws it; the other styles leave it out.
- **The world:** `world.fog`. It has no edge, so a sky or a sun behind any fog is hidden completely; a lamp is not.
- **A closed mesh:** `extras.fuse.volume` on its glTF material, or `volume` in a scene description's material. The mesh then has no surface of its own. Either winding will do. The camera may be inside it.
- **A box of dots (smoke, fire, cloud):** `extras.fuse.grid` on a glTF node: `{ bufferView, size: [x,y,z], matrix, emissionBufferView? }` with the fields above beside them, or, if they are left out, those of the volume material on the node's own mesh (that mesh is then only a stand-in and is replaced by the box). `matrix` is column by column and takes the unit cube to the node's own space. x runs fastest. Dots may be uint8 (0 to 1; half the memory or less) or float32 (any size), told apart by length. A dot multiplies `scatter` and `absorb`; the second set multiplies `emission`, and without it the first set does. In a scene description: `volumes: [{ size, data, emissionData?, matrix, scatter, absorb, anisotropy, emission }]`.
Volumes that overlap add up. The first 31 are drawn. Light may turn `volumeBounces` times in fog (64; 0 is one turn, as Cycles does by default), within `bounces`. The see-through background of a picture allows for fog: alpha is 1 less the share of light that gets through.
Very thick or very uneven volumes need more samples: a ray gives up after 1,024 steps.

### Cut-outs and shadow catchers
`extras.fuse.holdout: true` on a node: the camera sees nothing there (alpha 0), and it still blocks and reflects light. `extras.fuse.shadowCatcher: true`: the camera sees only the shadow that falls on it, black with alpha = 1 - (light with the other things there / light without them).
In a scene description they go on the mesh. A `'float'` picture is premultiplied, so it can be laid straight over a photograph. A catcher in a picture costs about three times the drawing. Shadows only: light thrown on to a catcher by other things does not show, and mirrors do not show catchers their own shadows.

### How Rendered gets ready
Rendered is built only with the parts a scene uses (glass, coats, skin, lens blur, many lights and so on), because Windows takes many seconds to compile all of it. `create()` starts a small one at once, and `load()` starts the right one.
In the live view people see Preview first (`progress` with `state: 'preparing'`), then a quick Rendered that leaves the costly parts out (`quick: true` in `progress`), then the full one. `render()` always waits for the full one, so finished
pictures never depend on this. A program that can do more than a scene needs is used again, not compiled again; a page that keeps asking for something new gets the whole path tracer in the background (unless `warm: false`).

### `engine.setOptions(options)`
`resolution` (0.25 to 1), `samples` (the still view stops here), `bounces` (6), `volumeBounces` (64), `clamp` (10, 0 is off), `denoise` (true: smoothing that starts to fade at 200 samples and is off by about 2,300), `clearGlassShadows` (true: light passes straight through glass, quick and clean; false: glass blocks direct light and only bent light gets through, as Cycles does, with more grain), `exposure` (stops, 0), `view` (`'natural' | 'photo' | 'filmic' | 'aces' | 'standard' | 'raw'`; `'aces'`, new in 0.10.0, is the ACES film curve as many games have it, where very bright colours go pale),
`grid` (`false`, `true` or an object, below), `backdrop` (`null`, or what is behind the model in the live view, below), `transparent` (the live view lets the page show through behind the model), `floor` (`false` or `true` or `{ colour, roughness, height, shadow }`; with `shadow: true` nothing of it is seen but the shadows on it), `wire: { colour, hidden, width }` (`width` is 1 to 4 pixels), `steady` (false; true: when frames run long while the camera or the model moves, the live Wireframe, Solid and Preview drop to 80%, 65% and then 50% of their resolution, a step at a time; a still view is always drawn in full), `cull` (true: a model of 65,536 triangles or more is drawn in parts, and the parts out of view are left out; the picture is the same either way, and `engine.drawn` says how much of the last one was drawn), `farShadows` (0; milliseconds: while an animation plays and the model fills less than about a quarter of the view, its shadows are redrawn only this often; 250 is a fair figure), `solid: { colour: 'material' | 'single' | 'random', cavity, light: 'studio' | 'clay' | 'metal' }`,
`stylised: { rows: 270, levels: 16, dither: 1, outline: 1, style: 'pixel', cel, handheld, console }`, below.

**Styles.** `stylised.style` is `'pixel' | 'cel' | 'handheld' | 'console'` (also in `FuseEngine.STYLES`). `rows`, `levels`, `dither` and `outline` belong to `'pixel'`, the look Stylised has always had, and its pictures are the same in every byte. Each of the others has settings of its own, and changing one leaves the rest. They work in the live view, in `render()` and with bloom, colour and particles. Programs for a style are built the first time it is asked for. A name or a value that is not known throws `unsupported`.

- `cel: { bands: 3, soft: 0, shadow: .55, line: 2, lineColour: [.05, .04, .08], creases: 1, rim: .25 }`. Light falls in flat bands (2 to 4), whose edges can be `soft` (0 to 1). They are cut from how much of the light that could reach a place does, so a dim scene has as many as a bright one. `shadow` is how dark the last band is, 0 to 1. `line` is the width of the ink in dots of a picture 720 high, and grows with the picture, so it looks as wide at any size and at any distance; it is never under one dot, and 0 is no ink. `lineColour` is in screen colours. `creases` is how strongly ridges and corners inside a shape are drawn, beside its outline. `rim` is a band of light along the upper edge. These are off (0) unless you ask: `fade` is how many metres off the ink has gone, getting thinner first; `hull` (0 to 12), on a stage only, gives people (things with joints, or `userData.ink`) a smooth outline of their own about this many dots wide, with no lines inside, so faces stay clean; `flat` (0 to 1) paints pictures in a few flat tones; `pop` (0 to 1) is extra colour; `hatch` (0 to 1) puts pen strokes in the shade, crossed where it is darkest; and `dots` (0 to 1) puts printed dots there, bigger where it is darker. Strokes and dots stay still on the screen and grow with the picture, as the ink does. `shadowColour` (`[.58, .69, 1]`) is what the shade leans to when `flat` is on. Only its hue counts, so it makes nothing darker. With a lens, the ink goes out of focus with what it is drawn on. It is drawn at the full size of the view and smoothed, 24 passes while still, like Preview.
- Set `celInk: false` on a material to omit its cel outline, for example on fine leaves or lettering. The default follows the scene. A glTF material can set `extras.fuse.celInk` to `false`. Other styles ignore this setting.
- **Ready-made cartoons.** `FuseEngine.CELS` has `classic` (what `cel` is if you say nothing), `street` (bright and clean), `comic` (heavy ink and pen strokes), `racer` (a thin line and strong flat colour), `hero` (thick ink and printed dots) and `storybook` (soft, with hardly any line). New in 0.10.0. Use one with `setOptions({ stylised: { style: 'cel', cel: FuseEngine.CELS.comic } })`. Each is a whole set, so going from one to another leaves nothing behind. To change a part, spread it: `cel: { ...FuseEngine.CELS.comic, hatch: .4 }`. They cannot be changed themselves.
- `handheld: { rows: 144, palette: 'green', dither: 1, contrast: 1.2, outline: 1 }`. Exactly four shades with a 4 by 4 ordered dither. `rows` is how many big dots there are along the short side, whichever that is, to the nearest whole size of dot, so there are no bars and no blur. `outline` is dark on what is light and light on what is dark, so a dark shape is not lost on a dark ground. `palette` is `'green' | 'grey' | 'warm'` (their colours are in `FuseEngine.SHADES`), or four screen colours from dark to light.
- `console: { rows: 240, snap: 1, affine: 1, texels: 256, levels: 32, dither: 1, outline: 0, fog: 0, fogColour: null }`. An early 3D console. `snap` rounds corners to whole dots (2 is every other one, 0 is off), which wobbles as things move. `affine` (0 to 1) lays pictures on without perspective. How far that may stray is held to a tenth of the picture, because a floor of two triangles would otherwise be past reading. `texels` is the most dots across a picture, never smoothed; normal pictures are left out. `levels: 32` is 15-bit colour. `fog` is how many metres off things are gone (they start to fade at 0.4 of that; 0 is none), into the backdrop, or into `fogColour`.

The grid is part of the picture, so in `handheld` and `console` it is drawn in the same dots and shades. Marks, outlines and sprites (`engine.overlay`, `engine.sprites`) are laid over at the full size and in their own colours.

```js
engine.setMode('stylised');
engine.setOptions({ stylised: { style: 'cel', cel: { bands: 2, line: 3 } } });
const p = await engine.render({ width: 640, height: 576, mode: 'stylised', stylised: { style: 'handheld', handheld: { palette: 'grey' } } });
```

`grid: { height, step, big: 10, strength: 1, size: 0, gap: 5, below: 0.5, finer: true, colour, bigColour, x, y, z, width: 1, horizon: 0.05 }`. The ground grid has no end unless `size` says how many metres it goes each way. Its smallest cell is `step` metres (picked from the size of the model when left out), and every `big` cells there is a heavier line. As you go further off, a set of lines fades out when its cells would be under `gap` pixels wide, and the next set takes over, so there is always a grid; `finer` lets smaller cells come in close up. `x`, `y` and `z` are the colours of the lines through the middle, or `false`. Colours are screen colours, 0 to 1, with how strong they are fourth. `below` is how strong it is from underneath, `width` is in pixels, and `horizon` is how near the horizon it fades. A flat camera that looks along an axis has the grid behind the model, facing it. It is drawn in every live mode, and never by `render()` unless you give it there (Rendered has it in the live view only).

`backdrop: { top, bottom, horizon, horizonLow }`, in screen colours, 0 to 1. `top` alone is one plain colour, `top` and `bottom` run down the screen, and with `horizon` they are a sky and a ground that meet at the horizon. It takes the place of the world behind the model in Solid and Wireframe, and in Preview and Rendered when the world is not `visible`. The light does not change. Setting it again replaces all of it. Like the grid, it is not in `render()` unless you give it there.

### `await engine.render(settings)` -> picture
Draws one finished picture at an exact size, without changing the view on the page.
`width`, `height`, `samples`, `mode`, `camera`, `lights`, `world`, `transparent` (background alpha 0), `seed`, `time` + `animation`, `signal` (AbortSignal),
`onProgress({ samples, of, ms, fraction })`, `onPicture(picture)` with `pictureEvery` (milliseconds, 1000): the picture so far, in the same `output` and `flip` form as the
result, so a long render can be watched sharpening; and every field of `setOptions` for this picture only. `output: 'uint8'` (default, display-ready) or `'float'`
(`Float32Array`, scene linear, RGBA, no view transform, premultiplied alpha: what Blender's Combined pass wants; in wireframe, solid and stylised it is the linear value whose plain sRGB encoding is the picture shown). `flip: true` puts the bottom row first, as Blender wants.
`passes: ['depth', 'normal', 'albedo', 'objectIndex', 'materialIndex']` adds `out.passes.NAME`, each a `Float32Array` in the same size and `flip`, in any mode. One number a dot: `depth` (metres along the view axis, or straight-line distance
for `equirect` and `fisheye`; 1e10 where there is nothing), `objectIndex` and `materialIndex` (from `extras.fuse.index` on the node or material, otherwise 0). These three look through the middle of each dot, once, with no lens blur. Three numbers a dot:
`normal` (world space) and `albedo` (0 to 1), both averaged over 32 rays and 0 where there is nothing.
**Light passes** (three numbers a dot, Rendered's light in any mode, at the picture's own `samples`, not smoothed): `diffuseDirect`, `diffuseIndirect`, `glossyDirect`, `glossyIndirect`, `transmissionDirect`, `transmissionIndirect`, `volumeDirect`, `volumeIndirect`, `emission`, `environment`, and the colours
`diffuseColour`, `glossyColour`, `transmissionColour`. Light is sorted by what the first surface did with it, and has that surface's colour divided out. The picture is diffuseColour * (diffuseDirect + diffuseIndirect) + glossyColour * (glossyDirect + glossyIndirect) +
transmissionColour * (transmissionDirect + transmissionIndirect) + volumeDirect + volumeIndirect + emission + environment, exactly, when `denoise` is false. Where a surface has no such colour but still sends light, the colour is 1 and the light is left whole. Direct is light met or felt after one turn. Light under the skin and cloth count as diffuse, a clear coat as glossy.
Asking for a light also gives its colour. Ask for both halves of a kind in one call, or the colour may be patched differently. Each light pass is drawn on its own, so a full set takes several times as long as the picture.
Returns `{ width, height, data, samples, ms, mode, stats, passes }`. It rejects with `AbortError`, or an `Error` whose `code` is `'context-lost' | 'too-big' | 'bad-file' | 'unsupported'`.
Every draw is short, so the graphics card is never held for long.

**After one `load()`, any number of `render()` calls keep the model, its pictures and its search tree on the graphics card.** Only a new camera is sent, so this is the way to
drive a viewport. Nothing is rebuilt unless you call `load()`, change `time`, or change lights or world (those two are small).

### Materials that are honoured
Core metal and roughness with all five pictures (colour, metal-rough, normal, emission, occlusion), vertex colours, OPAQUE, MASK and BLEND. Extensions:
`KHR_materials_transmission`, `_ior`, `_volume` (colour and distance only), `_clearcoat`, `_emissive_strength`, `_specular`, `_unlit`, and `_pbrSpecularGlossiness` (approximate). Pictures
belonging to those extensions are not used, only their numbers. `KHR_materials_sheen` (colour and roughness; Rendered only; the base underneath gets what the cloth does not send back). `_anisotropy`, `_iridescence` and `_dispersion` are ignored and named in `facts.warnings`.
Also `KHR_texture_transform` (one transform for each material, taken from its first picture), `KHR_animation_pointer` (see Materials that move), `KHR_lights_punctual`, `KHR_mesh_quantization`, `EXT_texture_webp`, `EXT_meshopt_compression`. Not Draco, not KTX2.
There is no fixed limit on the number of pictures: they share one graphics card array each for colours and for data, as many of each as the card allows (256 at least, 2048 at most; it was 256 before 0.10.0), scaled together to fit `textureBudgetMB`.
Light under the skin has no glTF extension, so `extras.fuse: { subsurface: 0 to 1, subsurfaceRadius: [r, g, b] }` (metres) on a material is read: on at 0.5 and above, and the three distances are averaged.
`extras.fuse.normalSpace: 'object'` on a material means its normal picture holds normals in the node's own space (glTF axes, Y up, dot × 2 − 1, no tangents); they are turned with the node. Not for skinned models.
`extras.fuse.atlas: true` samples all of a material's pictures smoothly at full size only, never wrapped or shrunk with distance, for baked pictures whose neighbouring dots belong to other triangles.
Pictures are only made smaller when they pass `maxTextureSize`, the card's own limit or `textureBudgetMB` (each may be raised in `create`, for example to 4096 and 1024); `facts.warnings` then says so.
Glass: a file with `transmission` but no `volume` is thin glass by the glTF rules. For files written by Blender the engine treats it as solid glass; `load(..., { solidGlass: true | false })` decides it.

### The live view
`engine.start()`, `engine.stop()`, `engine.resize()`, `engine.redraw()`, `engine.frame()` (aim at the model), `engine.facts()`,
`engine.play(index = 0)`, `engine.pause()`, `engine.seek(seconds)`,
`engine.on(event, fn)`: `'progress' | 'mode' | 'error' | 'load' | 'lost' | 'restored' | 'camera'`; returns a function that removes it.
The view pauses itself while the page is hidden or the canvas is out of sight.

### `await engine.warm(modes?, { onProgress }?)`
Builds the shaders for some modes with the page left free, and tells you how far it has got, so you can show a loading bar. `modes` is one name or a list; left out, it is the mode in use. `onProgress({ done, of, fraction })` is called at the start and each time one is finished; `fraction` counts shaders, and the path tracer, which is built last, takes longer than any other.

```js
await engine.load(file);
await engine.warm(['preview', 'rendered'], { onProgress: p => { bar.value = p.fraction; } });
```

Call it after `load()`, `setWorld()` and `setLook()`, because what is needed depends on them. With no model open it builds what it can guess. What is ready already is not built again. You do not have to call it: the live view draws nothing new until its shaders are ready, and does not stop the page meanwhile.

Browsers with `KHR_parallel_shader_compile` build them all at once in the background. Firefox does not have it, and used to stop the page until every shader begun so far was finished. There the engine now builds one at a time, what is on screen first, and asks about each only when the graphics card has passed it. While one is being built the live view keeps its last picture, because drawing then would stop the page. A finished picture from `render()` waits in the same way.

### `await engine.prepare(modes?, { onProgress }?)`
The same as `warm`, then each mode is drawn once at 16 dots across, out of sight, because a graphics card can put off some of the work until the first draw. That small draw can still take some tens of milliseconds, so call it behind a loading screen, after `load()`: `await engine.prepare(['preview', 'stylised'])`. With no model open it only builds the shaders.

`engine.inView(pad = 0)` gives a function `(min, max) => boolean` that says whether a box is in the live view. `pad` widens the sides: 0.15 is 15% more.

### Editing a loaded model
For an editor built on the engine: change the model where it lies, without `load()`. New in 0.8.0. All of it is taken at once and the live view draws again by itself. An edit made while `render()` is drawing waits until that picture is finished; if it then fails, `error` is fired.
A mesh or a node is named by its number in the file, from 0, or by its name (the first one with it). In a scene description without `nodes`, mesh `i` is on node `i`. A mistake throws a `FuseError` that says what is wrong, and leaves the model as it was.

**`engine.updateSurfaceRelief([x, z, material, inverseWidth], pixels, grain = 0, meadow = 0)`** sets one transient square contact map for a material in the raster shading passes. Supply a 256 by 256 RGBA Uint8Array. Red sets groove strength and green blends earth into snow. Blue and alpha carry the ground and rock grain tiles, each 128 by 128 repeated twice in each direction. Grain strength runs from 0 to 2. Meadow strength runs from 0 to 1 and adds directional grass detail on green slopes with globe UVs. It works independently of the grain tiles. Set the centre in world metres, the zero-based material index and the reciprocal of the width in metres. Pass `null` to clear the effect. This does not alter geometry or collision.

**`engine.updateMeshRuns(target, runs)`** updates separate patches of one rigid mesh in one pose. Give a list of `{range: {start, count}, positions, normals, colours?}` in ascending corner order, without overlaps. Each range uses the same units as `updateMesh`. All ranges are checked before any change. Use a single part with explicit normals, without tangents, bones, morphs or instancing.

**`engine.updateMesh(target, { positions, normals?, colours?, uvs?, uvs1?, indices?, range?, part? })`** changes the corners of a mesh, for every node that shows it. Give any one or more of the lists; they are copied.
- `positions` and `normals` have three numbers for each corner, `uvs` and `uvs1` two each, `colours` three or four (linear, 0 to 1). They are in the mesh's own space, numbered as in the file, even where the engine split corners to keep edges sharp.
- `range: { start, count }` says the lists hold only that run of corners. This is the one for sculpting: only what changed, and what it shades, is worked out and sent. To replace triangles as well, supply `range.indexStart` (a multiple of three) and `indices` using absolute mesh vertex numbers. This requires positions and normals on a static indexed mesh without copies or tangents. The new triangles must fit the existing index buffer.
- Without `normals` they are worked out again. A file that came with normals keeps its hard edges hard and its smooth ones smooth; one without is split by angle, as when it was opened. Sending your own is quicker.
- When the number of corners or triangles changes, the buffers are made again. Send `indices`, or the corners are taken in threes. Send `uvs` and `colours` too, as the old ones no longer fit.
- `part` is needed when a mesh has more than one, which in a glTF means more than one material.
- A mesh with bones needs `joints` and `weights` again when it is given more or fewer corners, and a morphing one can only be reshaped. A mesh cannot be emptied: hide it. Tangents, for normal pictures, are only worked out again when the whole mesh is sent.

**`engine.setTransform(target, matrix)`** places a node, relative to its parent as in glTF, and takes its children, lamps and skins along. Give 16 numbers, or any of `{ translation: [x,y,z], rotation: [x,y,z,w], scale: [x,y,z] or one number }`; what is left out stays. While an animation that moves the node is showing, the animation wins.

**`engine.setVisible(target, on)`** hides or shows a node and everything under it, in every mode. A hidden model still counts in `facts().bounds`, so the light and the floor do not jump. A hidden lamp gives no light.

**`engine.updateTexture(target, pixels, rect?)`** (0.9.0 and newer) paints on a picture of the model, for every material that uses it. `target` is the picture's number in the file, from 0, or its name. In a glTF that is a place in `images`, not in `textures`.

- `rect` is `{ x, y, width, height }` in the picture's own dots, from its top left corner. Without it the whole picture is replaced. The picture cannot change size.
- `pixels` is a Uint8Array or Uint8ClampedArray, four numbers for each dot, top row first and not multiplied by alpha. It may also be an ImageData, which brings its own width and height, so `rect` can be just `{ x, y }`. They are copied.
- Colours are as in the picture file (sRGB). For a normal or roughness picture they are the plain numbers.
- The first touch on a picture takes longer, as the engine makes a copy to work on, in memory and on the card. After that only the patch is sent. It does not need the search tree again, so Rendered starts over at once.

    const ink = paint.getContext('2d').getImageData(x, y, 64, 64);
    engine.updateTexture('Skin', ink, { x, y });

Rendered needs its search tree after an edit of the shape. It is built once the edits have stopped for a quarter of a second, and Preview is shown until then. `render()` does not wait for that. In Wireframe, edges are looked for again when the edits stop. The bounds follow an edit, but the camera does not: call `frame()`.

### Finding things: `pick`, `project`, `unproject`
`x` and `y` are CSS pixels from the top left corner of the canvas, so `event.offsetX` and `offsetY` will do.

**`engine.pick(x, y)`** gives the nearest surface there, or `null`: `{ node, mesh, part, triangle, position, normal, distance }`. `node`, `mesh`, `part` and `triangle` are numbers, `triangle` in the mesh's own order. `position` and `normal` are in world space. The normal is the triangle's own, and points away from you on a back face.

**`engine.ray(from, direction, { near, far, skip }?)`** (0.10.0 and newer) does the same along any line, for what is in the way of a shot, a look or a sound. Distances are in lengths of `direction`. `skip(node)` says which nodes it goes through; hidden ones never count. The first line to meet a mesh sorts that mesh's triangles once, which for a big one takes a moment.
It works on the page's own thread from the triangles themselves, as they are posed, moved and hidden now. Glass and cut-outs count as solid, and the floor is not found. The first pick on a mesh builds a search tree (about 0.6 seconds for 200,000 triangles on a Raspberry Pi 5), so call it once behind a loading screen. After that a pick takes a small part of a millisecond, and the first one after an edit brings the tree up to date.

**`engine.unproject(x, y)`** gives the ray: `{ origin, direction }`. For an orthographic camera it starts at the near edge of the view. **`engine.project([x, y, z])`** gives `{ x, y, distance, seen }`: where a place is on the canvas, how far along the view, and whether that is in front of the camera and inside the canvas (it does not look for things in the way).

    canvas.onpointerdown = e => { const hit = engine.pick(e.offsetX, e.offsetY); if (hit) engine.setVisible(hit.node, false); };

### Building a scene while it is open
New in 0.10.0. Start with nothing, or with a model, and add, change, move and take away parts without `load()`. The live view and Rendered follow by themselves.

    await engine.clear();                                             // an empty scene
    const wood = engine.addMaterial({ name: 'Wood', colour: [0.4, 0.2, 0.08], roughness: 0.7 });
    const box = engine.addMesh({ name: 'Box', ...FuseEngine.shapes.cube(0, 0, 0, 1, 1, 1), material: wood });
    const crate = engine.addNode({ name: 'Crate', mesh: box, translation: [0, 1, 0] });
    engine.setMaterial('Wood', { roughness: 0.2 });
    engine.removeNode(crate);

**`await engine.clear()`** opens a scene with nothing in it. `load({ meshes: [] })` does the same. Every mode draws one, with its surroundings, floor and grid. Its bounds are 2 metres across, so lamps and the camera have a size to go by.

Each `add` call gives back a number, which works wherever a number or a name does. Things keep their numbers when others go, but a freed number may be given to the next thing added. As with other edits, a mistake throws a `FuseError` and changes nothing, and calls made while `render()` is drawing wait until that picture is finished. The numbers come back at once all the same.

- **`addMaterial(settings)`** takes what a scene description does. `tex: { colour, normal, rough, emission, occlusion, light }` names pictures by number or name, or as `{ picture, nearest, wrapS, wrapT, offset, scale, rotation }`. `wrapS` and `wrapT` are `'repeat'` (what you get if you say nothing), `'clamp'` or `'mirror'`. The numbers WebGL and glTF use for these work too.
- **Baked light.** `tex.light` is light worked out beforehand, for an `unlit` material. The colour is multiplied by it and by `lightStrength` (1), so a room can have its shadows and glow at the cost of one more look at a picture. It lies on the mesh's second texture coordinates, `uvs1`, which run once over the whole room while `uvs` repeat a small, sharp picture. Its colours are sRGB. Lights in the scene do not change it.
- **Shadows on baked light.** `shadowed` (0 to 1, 0) on an `unlit` material is how much darker it goes where something else stands in the way of a light that casts shadows. A material with it casts no shadow of its own, because its own are in the picture already.
- **Shadows near one place.** `setOptions({ shadows: { centre: [x, y, z], radius: 5, reach: 2.5 } })` keeps all the detail of a sun's shadows for the metres round a place, such as the player, in place of the whole model. `reach` (the radius) is how far beyond the centre they go, so they do not fall through a floor to the one below. They fade out at the edges. Something further towards the sun than twice the radius (6 metres at least) casts none. `null` goes back to the whole model.
- **`setMaterial(target, settings)`** changes only what you give. In `tex`, `null` takes a picture off. Colours, glow, metal, coat, roughness, clear parts and where a picture lies are cheap enough for every frame. A different picture is not, as the pictures are packed again.
- **`addTexture(image, { name }?)`** takes an image, a canvas, an ImageBitmap or `{ width, height, data }`. It is then the engine's own copy; paint on it with `updateTexture`.
- **`addMesh({ name, positions, indices?, normals?, uvs?, uvs1?, colours?, joints?, weights?, material })`** adds a shape, which is not seen until a node shows it. `parts: [{ positions, ..., material }]` gives it several materials. To change its shape, use `updateMesh`.
- **`useMaterial(mesh, material, part?)`** puts another material on a mesh. `null` is plain grey.
- **`addNode({ name, parent, mesh, skin, translation, rotation, scale, matrix, visible, light, camera, index, holdout, shadowCatcher, copies })`** puts something in the scene. All of it may be left out. Many nodes can show one mesh. `light` and `camera` are as in a glTF: `{ type: 'point' | 'spot' | 'directional', color, intensity, spot }`.
- **`setNode(target, changes)`** takes the same settings and changes only those given. `mesh: null`, `light: null` or `camera: null` takes one off.
- **`setParent(target, parent, { keepPlace: true })`** hangs a node from another, or from nothing with `null`. It stays where it is in the world unless `keepPlace` is false.
- **`removeNode(target)`** takes out a node and everything under it, with the labels that follow them. **`removeMesh(target)`** also takes the mesh off its nodes. **`removeMaterial(target)`** refuses while a mesh wears it.
- **`dropUnused()`** frees the meshes no node shows, the materials no mesh wears and the pictures no material uses. It returns how many of each. `removeNode` leaves them, as you may want them again.
- **`await append(source, { name, parent, translation, ... })`** opens another file, of any kind `load` can, under a new node of its own. It returns `{ node, nodes, meshes, materials, animations }` with their new numbers. `removeNode(node)` takes it all out again.
- **`batch(() => { ... })`** makes many changes as one. Adding or removing something that is drawn lays out the whole scene's corners again, which takes about a millisecond for 40,000 corners on a Raspberry Pi 5, and then sends them. Inside a batch that is done once, at the end.

For things that come and go all the time in a game, keep some nodes and use `setVisible` and `setTransform`, which send much less. `facts()` stays up to date, in the same object. A volume cannot be turned into an ordinary material, and morph targets can only come in with `load` or `append`.

### The stage: scenes that change every frame, for games
New in 0.10.0. `engine.getStage()` gives a scene of its own for a game that has a loop of its own and moves many things at once. Each thing keeps its corners and pictures on the card, so moving, showing or hiding one costs next to nothing. A game can add its own lines to how a surface looks and how it is lit. Solid, Wireframe, the styles, bloom and the corner shading work on it as they do on a model. It is not in Rendered, which draws the engine's own model.

    const engine = await FuseEngine.create(canvas), stage = engine.getStage();
    await engine.clear();                       // the engine needs something open, and it may be empty
    engine.setOptions({ view: 'aces' });
    stage.lamps = [{ at: [0, 4, 0], about: [0, 1, 0], radius: 2.5, wide: .4, colour: [9, 8.5, 8], power: 1, dim: 1 }];
    await stage.prepare(scene);                 // build the programs before it is shown
    function frame() { move(); stage.ready(scene, camera); engine.drawNow(); requestAnimationFrame(frame); }

**What it reads.** Plain objects, whoever made them, with the names and numbers three.js uses.

- The scene has `children`, `updateMatrixWorld()`, `background` (a colour `{ r, g, b }` or an all-round picture) and `fog` (`{ color, near, far }`). `prepare` also needs `traverse(f)`.
- A thing has `visible`, `children`, `matrixWorld.elements`, `geometry`, `material`, `renderOrder`, `userData`, and one of `isMesh`, `isPoints` and `isLine`. Lines are taken two corners at a time, as three.js's `LineSegments` are. `castShadow` lets it stand in the way of lamps. `frustumCulled: false` draws it even when it seems out of view. Copies (`isInstancedMesh`), skins (`isSkinnedMesh`) and morphs work. `userData.still` keeps it out of the lamps' shadows, for a building whose shadows are worked out already. `userData.noAO` keeps it out of the corner shading.
- A geometry has `attributes`, `index`, `groups`, `drawRange` a `boundingSphere` and a `boundingBox`, or `computeBoundingSphere()` and `computeBoundingBox()` to make them. `light` may be another geometry with fewer triangles, which is drawn for shadows in its place. Put a list's `version` up when its numbers change, and put a new list in its place when it is to be longer. `updateRanges` sends only a part.
- A material has `id`, `version`, `color`, `opacity`, `side` (0 front, 1 back, 2 both), `transparent`, `alphaTest`, `depthWrite`, `depthTest`, `blending` (2 adds), `map` and so on. With `isMeshStandardMaterial` it is lit, and has `roughness`, `metalness`, `emissive` and their pictures. Without it, it is plain colour. Put `version` up when you change what kind of surface it is.
- A picture has `source.data`, `version`, `wrapS`, `wrapT`, `repeat`, `offset`, `center`, `rotation`, `flipY` and `colorSpace`.
- Things with `addEventListener` are listened to for `dispose`, and what the card held for them is given back. The joints of a skin are given back some time after it was last drawn.

**The calls**

| | |
|---|---|
| `stage.ready(scene, camera)` | puts one picture in order: where everything is, what is in view, and the lamps' shadows. It also sets the engine's camera, with the `near` and `far` you gave. Call it once before each `drawNow()` |
| `engine.drawNow()` | draws at once, with no waiting. `false` means nothing was drawn: programs of the engine's own are still being built, a `render()` is under way, nothing is open, or the card has gone. `resolution` and `renderScale` both count. Rendered is drawn as Preview |
| `await stage.prepare(scene)` | builds every program the scene will need, all started together, with the page left free. Choose the style first: the ink of `hull` is only built if it is on. `prepare(scene, f)` calls `f` with how far it has got, 0 to 1. Do it before anything else is drawn, `lookAround` included, or the page stops while they are built one by one. A program that was not prepared is built when it is first drawn, which can stop a game for a moment |
| `stage.into(target, scene, camera, hide?)` | draws the scene into a `StageTarget`, without the things in the list `hide`. For mirrors and screens |
| `stage.lookAround(scene, at, { near, far }, hide?)` | what shiny things reflect, seen all round from one spot. Do it once for a place, not every frame |
| `stage.sunPicture(scene, camera, size, old?, want?)` | what the sun can see of a whole place, through a flat camera of yours. Keep it and give it back as `old` to draw it again. `want(thing)` picks who is in it. A surface reads it with a `sampler2DShadow` |
| `stage.lampPictures(scene, lamps, { size, count, old, only, want })` | what each lamp of a room can see, a layer each. A lamp is `{ at, tan: 2.2, near: .3, far: 30 }` and shines straight down, `tan` metres to each side for each metre down. `only: [2, 5]` draws just those again, so a room can take turns. `at` in what comes back is a matrix for each, one after another. A surface reads it with a `sampler2DArrayShadow` |

`new FuseEngine.StageTarget(width, height)` is a picture to draw into. Its `texture` goes wherever a picture does, such as `map`. `setSize(width, height)` changes it from the next `into`, and `scissor: [x, y, width, height]` draws only a part. Call `dispose()` when you have finished with it, or its picture stays on the card. The colours in it are light, before exposure and `view`.

`stage.first = true` settles what is nearest before anything is coloured. It is quicker where many lamps fall on many layers of things, and slower elsewhere.

`stage.corners = false` leaves out the soft shading in corners, which is one of the dearer parts on a small card. `stage.shadowSize` (1024) is how many dots across each lamp's shadow picture is. `stage.globals = { uTime: seconds }` is told to every surface that asks for it. `stage.tally` counts the draws and triangles of the last picture, shadows and all, and `hidden` is how many things were left out.

**What is behind a wall** is not drawn. After the solid things, the card is asked whether any of the box round a thing would show, and a hidden thing is left out until it would. The answer comes a picture or two later. The boxes are asked after a quarter of a metre bigger than they are, so at a walk things are back before they show. When the eye jumps more than two metres, or turns most of the way round, between two pictures, everything is drawn. In between, with a quick camera close to a corner, something can be missing for a picture or two: set `userData.cull = false` on what must not be. Hidden things still cast shadows, and are in what `into`, `lookAround`, `sunPicture` and `lampPictures` draw. Skins, things with morphs, things whose material has `depthTest: false`, and things with `frustumCulled: false` or `userData.cull = false` are always drawn. Set that on something whose own lines move it out of its box. `stage.cull = false` turns all of it off. Wireframe shows everything.

**Preview focus without a stage scene.** Set `engine.getStage().lens` to `{ preview: true, aperture: .02, focus: 5, band: 1, clearNear: 1.5, most: 4, taps: 12 }` for a perspective model in Preview. The optional band keeps objects within one metre of the focus distance sharp in this example. Objects closer than 1.5 metres also stay sharp. Both distances default to zero. Restore the previous lens when leaving the scene.

**A lens.** `stage.lens = { aperture: .02, focus: 3 }` puts what is nearer or further than `focus` metres out of focus. `aperture` is the radius of the lens in metres, as it is for the camera of a finished picture, so give both. `most` is the widest blur, in dots of the picture (a sixtieth of its height), and `taps` (96) is how many looks are taken for each dot; fewer is quicker and rougher. It works in Preview, Solid and the cel style, not in the other styles, Wireframe or with a flat camera. `null` takes it off. See-through things are blurred as if they were as far off as what is behind them.

After a card has gone and come back, a `StageTarget` is empty until the next `into`, `lookAround` has to be called again, and pictures from `sunPicture` and `lampPictures` are lost. They are out of date when their `of` is not `stage.progs`.

**Lamps.** `stage.lamps` is up to eight lamps whose shadows are drawn again for every picture. They are for the person you follow and what is near them. A see-through thing casts a shadow only if its material has `alphaTest`, and not if the material's `name` ends in `Soft`, for the thin edges of hair.

| | |
|---|---|
| `at` | where the lamp is. For a sun, the way to it, one metre long |
| `about`, `radius` | the middle of the place that gets sharp shadows, and how far it goes. Small is sharp. Outside it nothing is in shadow |
| `wide` | how wide the lamp is, in metres (.3). Shadows are sharp where a thing touches the ground and soften further from it, and a wider lamp softens them sooner. For a sun it is how fast they soften for each metre (.03) |
| `colour` | how bright, as light |
| `power` | how much the lamp counts, for a surface to use (1) |
| `dim` | at .01 or less nobody casts a shadow from it, which saves the work (1). Take it and `power` down together to let a lamp fade out |
| `sun: true` | light from a long way off, all one way. What is more than 12 metres towards it from `about` casts nothing |

A lamp on this list lights nothing by itself. A surface adds it in its own `light` lines, so a game with light worked out beforehand can use a lamp only to take light away:

    material.look = { key: 'lit|', light: `
      E = vec3(.05);
      for (int i = 0; i < uLampN; i++) {
        vec3 L = lampWay(i, vW); float d = length(uLampP[i].xyz - vW), far = uLampP[i].w > .5 ? 1. / (d * d + .3) : 1.;
        vec3 c = uLampE[i].rgb * uLampK[i].z * far * max(dot(N, L), 0.) * lampShade(i, vW, N);
        lit += c * dif / PI; shine += c * ggx(L, V, N, f0, f90, rough);
      }` };

**Lines of your own.** `material.look` is `{ key, uniforms, ...lines }`. Each set of lines is GLSL, put in at one place. `key` has to be different for every different set of lines, because surfaces with one key share a program. `uniforms` is `{ uName: { value } }`, read again for every picture; declare them in `pars` or `vpars`. When you swap one look for another with the same key, put `version` up.

| | where | what you may change |
|---|---|---|
| `vpars` | before the corners' `main` | uniforms, `in` lists of your own (see below), `out` values, functions |
| `begin` | first, before morphs and joints | `transformed`, `objectNormal`, `vColor`, `vMapUv` |
| `world` | once it is placed in the world | `vW`, `vN`, and `M`, the matrix it was placed with |
| `project` | last | `gl_Position` |
| `pars` | before the surface's `main` | uniforms, `in` values, functions |
| `colour` | after the map and corner colours | `diffuseColor`, `roughnessFactor`, `metalnessFactor` |
| `alpha` | before cut-outs | `diffuseColor.a` |
| `rough` | after the roughness and metal pictures | `roughnessFactor`, `metalnessFactor` |
| `normal` | after the normal and bump pictures | `N`. `V` is the way to the eye, and `geoN` is `N` before any picture |
| `normalK` | not lines but a number, as text | how strong the normal picture is, such as `'1.5'` |
| `light` | before the light is added up | `E`, light from all round. `lit` and `shine`, light added so far. `dif`, `f0`, `f90`, `rough`, `metal`, `radiance` (what is reflected) and `occ` |
| `finish` | after it is added up | `lit`, `shine`, `emit` |
| `last` | before fog | `c`, the colour |
| `cut` | only when drawing depth and shape | `discard` where `colour` or `alpha` would have made a hole |

`light` and `finish` are only for lit materials. For depth and shape, which is what shadows and corner shading are drawn from, only `pars`, `cut` and the corners' lines go in.

A surface may use `vW` (where it is in the world), `vN`, `vUv0`, `vUv1`, `vMapUv`, `vOwnUv`, `vColor`, `vDeep` (metres from the eye, straight ahead), `Ng` (the way the flat triangle faces), `face`, `uEye`, `uFwd`, `uRes`, `uV` and `uTime`, which is 0 until you set it in `globals`. The corners have `uVP`, `uV`, `uEye`, `modelMatrix` and, for skins, `getBoneMatrix(joint)`. These help:

- `lum(c)`, `saturate(x)` and `PI`.
- `ggx(L, V, N, f0, f90, rough)` is the shine from one direction, and `envFit(dot(N, V), rough)` how much of what is all round is reflected.
- `around(direction, rough)` is what `lookAround` saw that way.
- `bumped(N, height, strength)` works a height in metres into the way a surface faces.
- `lampWay(i, place)` is the way to lamp `i`, and `lampShade(i, place, N)` how much of it gets there, 0 to 1.
- `uLampN` lamps are on. `uLampP[i]` is where one is (`w` is 1) or the way to a sun (`w` is 0). `uLampE[i].rgb` is its colour. `uLampK[i].z` is its `power` and `.w` how wide it is.

A surface may read up to four lists of corners with names of a game's own. Lists that no surface reads, such as `tangent`, are not sent to the card. There are four places in all, given out as programs are built, so a fifth name shares a place with an earlier one. That is fine until one surface or one shape has both, which is refused with `unsupported` and the names.

Lines that do not compile throw `unsupported` the first time they are drawn, with the browser's words and the lines round the fault.

`FuseEngine.simplify(mesh, goals)` is the engine's own maker of simpler shapes, for a game that wants them for its stage. `mesh` is `{ pos, nrm, idx }`, and may have `uv`, `uv1` and `col` (four numbers a corner). `goals` are how many triangles to aim for, most first. You get a mesh for each, with `error`, the furthest it strays from the one you gave.

### Drawing at another size: `renderScale` and Fuse Upscale
New in 0.10.0. The live view can draw fewer dots than the canvas has, for a card that is slow, or more, for smoother edges. Only the 3D picture changes: marks, gizmos and outlines (`overlay`) are drawn over it at full size, and so is everything of the page's own.

    engine.setOptions({ renderScale: 0.75 });                  // about half the dots while it moves, all of them when it stops
    import FuseUpscale from 'fuse-engine/upscale';             // a file of its own, 2 KB compressed: only pages that want it load it
    engine.setUpscaler(FuseUpscale.create({ sharpness: 0.5 }));

- **`renderScale`** is 1 unless you change it, and then every picture is what it always was. From 0.25 to 1 it is the share of the width and of the height that is drawn, and from 1 to 2 the picture is drawn larger and made smaller. It works in Wireframe, Solid, Preview and Rendered. Stylised keeps its own rows, and so does a view with pixel art. `render()` and films have a size of their own and are not changed.
- **`sharpStill`** (`true`): under 1, the size comes down only while the camera or the model keeps moving, and the view is whole again about a fifth of a second after it stops. A path traced picture is always whole unless an animation plays. `false` keeps the smaller size all the time, and then Rendered uses it too.
- **`setUpscaler(u)`** says how a smaller picture is put on the canvas: with an upscaler it is enlarged along its edges and then made crisp, and with `null` it is stretched smoothly. It also takes over for `resolution` and `steady`, so `steady: true` with an upscaler goes smaller only when frames run long. An upscaler is `{ grow, crisp, sharpness }`, two pieces of GLSL and a number, if you want to write one.

The upscaler is a filter of the one picture. It makes edges clean, but it cannot bring back what is thinner than a dot of the smaller picture, so thin wires and leaves far off can still shimmer as they move. It was written for this engine from published methods, under the same MIT licence.

### Several displays: `FuseEngine.displays` and `engine.setDisplays`
New in 0.10.0. One world seen through several displays of any size, wherever they stand on the desk. Each is a window into the world in true perspective from where the person sits, so a road that leaves one carries on in the next. `examples/displays.html` shows it in one window.

    const layout = FuseEngine.displays.use({ eye: [0, 0, 0.62], displays: [
      { id: 'main', role: 'windscreen', width: 0.598, height: 0.336, pixels: [2560, 1440], refresh: 144 },
      { id: 'left', role: 'side window', centre: [-0.47, 0.05, 0.2], yaw: 52, width: 0.509, height: 0.286 } ] });
    engine.setDisplays({ layout });                 // all of them in this canvas, side by side at one scale
    engine.setDisplays({ layout, show: 'left' });   // or this canvas is the left display
    engine.setCamera({ position, target });         // the camera is the eye. The displays set the angle of view, so fovY is not used

**The room.** Metres: x to the right, y up, z towards the person. `eye` is where they look from (`[0, 0, 0.6]`). A display has an `id`, the `centre` of what lights up, its real `width` and `height` in metres (0.05 to 20), and three angles in degrees: `yaw` (turned to the right), `pitch` (leant back) and `roll` (clockwise as looked at), done in the order roll, pitch, yaw. `name`, `role`, `pixels: [across, down]`, `refresh` (hertz) and `measured` (true once somebody has checked its size) may be left out. `role` is a word of your own. `main` is the id of the main display, the first unless you say. Frames round the glass need nothing: leave the gap that is really there, and the world is hidden behind it as it is behind a window frame.

| `FuseEngine.displays` | |
| --- | --- |
| `read(layout or JSON text)` | checks a layout, fills in what was left out and gives a plain object to save (`format: 'fuse-displays'`, `version: 1`). Throws in words when something is wrong. At most 16 displays |
| `use(layout)` | a layout in use, below |
| `size(inches, across?, down?)` | `[width, height]` in metres of a display that size from corner to corner. 16 by 9 unless you give its dots |
| `camera(display, { eye, seat, camera, scale, part, near, far })` | the camera that sees through it, for `setCamera()` or `render()`, or `null` when the eye is not in front of it |
| `where(display, eye, point)` | where a point of the room shows on it, `[across, down]` from 0 to 1, or `null` |
| `pane(display)` | its `right`, `up` and `normal`, and `corners` from the top left, clockwise |
| `arrange(layout, { width, height, gap })` | `[x, y, width, height]` for each id, from 0 to 1: all side by side at one scale |
| `link(options)` | keeps windows to the same moment, below |

**A layout in use** has `all`, `here`, `main`, `eye`, `get(id)`, `set(id, change)`, `setEye(point)`, `setMain(id)`, `add(display)`, `remove(id)` and `toJSON()`. When a display is unplugged call `away(id)`, and `back(id)` when it returns, or `present(ids)` with all that are there now, which gives back the ids it does not know. A display that has gone keeps its place and is still saved. The world goes on in those that are left, and the next one is `main` while the main one is away. `on(f)` and `engine.on('displays', f)` tell you `{ why, ids, here, main }`, where `why` is `away`, `back`, `moved`, `eye`, `main`, `added` or `removed`.

**`engine.setDisplays({ layout, views, show, scale, steady })`**, or `null` for one plain view again. It gives back the layout in use.
- `views` says where each display goes: `{ id: [x, y, width, height] }` as parts of the canvas from its top left. A view can also be `{ box, part, to, scale, rate }`. `part` is the piece of the display that is shown, for a window that does not fill it. `to` is another canvas to draw into, which can be in another window of the same page: one engine and one world, with nothing to keep in step. It is drawn on the way through the engine's own canvas, so it can have no more dots than that has. `scale` is a share of the dots, `rate` the most pictures a second.
- `show: id` gives the whole canvas to one display.
- `scale` is how many units of your world are a metre of the room, 1 unless you say. It counts only when the eye moves: with a still eye the picture is the same at any scale.
- `engine.setEye(point)` moves the eye for head tracking and leaves the displays where they are in the world. `null` puts it back.
- `engine.displayCamera(id)` is the camera of one display, ready for `render()`. `engine.displayAt(x, y)` says which display is under a point of the canvas and where on it. `pick`, `project`, `unproject` and `inView` work through the displays, though not in canvases given with `to`.
- `progress` has `displays: [{ id, samples, size, seen }]`. `seen` is false for a display the eye is behind, which is left empty.

**What each display is for.** A game says what it can use, and the player says which display plays which. Without `roles` every display is a window into the world.

    const roles = [
      { id: 'windscreen', name: 'Windscreen', required: true },
      { id: 'lower', name: 'Lower windscreen', side: 'below' },
      { id: 'dash', name: 'Dashboard', kind: 'surface', surface: 'dashboard', side: 'below', without: 'world' },
      { id: 'mirror', kind: 'surface', surface: 'mirror', side: 'above', look: { yaw: 180, fov: 30 }, without: 'inset' } ];
    layout.choose('my-game', 'under', 'dash');      // the player's choice, saved with the layout
    engine.setDisplays({ layout, roles, game: 'my-game' });

- `kind` is `window`, the world in true perspective from the eye, or `surface`, something of its own. `surface` is `dashboard`, `map`, `hud`, `mirror` or `screen`; a mirror is turned over from left to right.
- `look: { yaw, pitch, fov, offset }` gives a surface a camera, turned and set off from the game's own, in degrees and in units of your world. `setDisplays({ cameras: { mirror: camera } })` gives it one that stands in the world instead, or a function `(gameCamera) => camera`; call `engine.redraw()` when only that one has moved. A surface with neither is left empty for the page to draw: `engine.displayBox(role)` says where it is.
- `side` (`left`, `right`, `above` or `below`) is where such a display would stand, and is how roles are given out before the player has chosen. `required` ones always have a display: the main one, if nothing else plays them.
- `without` says what to do when no display plays it. `hide` drops it, `inset` draws it in a corner of the main picture (or in `box: [x, y, width, height]`, from 0 to 1), `over` tells you to lay it over the main picture and `world` that it is in the world itself, as with a dashboard that is modelled in the car.
- `engine.displayCast()` gives `{ main, displays: { id: role }, roles: { id: { on, how } } }`. `FuseEngine.displays.cast(roles, layout, choice)` works it out without an engine, `roles(list)` checks a list and `look(camera, look)` gives the camera of a surface.
- When only one display is a window, it keeps the camera you set, angle of view and all. `always: true` gives it true perspective too.
- A layout in use has `choice(game)`, `choose(game, id, role)` (`''` for nothing, `null` to leave it to the game) and `replace(layout)`. The `away` event has `mainGone`, which is when to pause: another display is the main one from then on.

**Different speeds.** All the displays of one canvas are put up in the same frame. A display whose `refresh` is lower than the main one's is drawn no more often than that. With `steady` (on unless you say `false`) the displays other than the main one drop to three quarters and then half of their dots when frames run long, and at last are drawn every other frame. That last step is the only one that can be seen at a join: something quick is a frame behind there. It does not step back by itself; call `setDisplays` again. The live view draws Rendered as Preview here, and `render()` with `displayCamera()` gives finished pictures in every mode. Bloom and vignette are worked out for each display by itself.

**A window for each display.** When each window has its own engine, one window leads and sends its state:

    const link = FuseEngine.displays.link({ channel: 'my-game', lead: true });   // lead: false in the other windows
    link.send({ camera: { position, target }, car: { x, z } });                  // the leader, every frame
    const now = link.read(); if (now) draw(now.state);                           // every window, the leader too

- `read()` gives the state for one moment, `delay` milliseconds ago (40), as `{ state, at, behind }`. Numbers between two states are worked out, in lists and objects too; give `mix(a, b, f)` for your own way, for turns above all. When nothing newer has come the last state is held, and `behind` says how old it is.
- The clocks of the windows are compared by asking the leader the time. `clockError` is the most they can be out by, half of the quickest round trip, in milliseconds.
- **How far apart they can be.** The states are for the same moment to within `clockError`. Browsers cannot make monitors light up together, so a picture can also be up to one frame of each display older than its neighbour's: about 17 ms at 60 hertz and 7 ms at 144. A window that is late with its own drawing adds that.
- `on('lost')` comes when the leader closes or is not heard for `lostAfter` (1000), and `on('found')` when it is back. `say(data)` sends a word to the leader, such as a key pressed in another window, which hears it with `on('message')`. `time()` is the leader's clock. `close()` ends it.
- `channel` is a name, for windows of one browser and one site, or anything with `postMessage` and `message` events.

### Fuse Input (unreleased)

The optional `dist/fuse-input.js` exposes `FuseInput` as a plain script. Import `create` and `sample` from `dist/fuse-input.mjs` in a browser or use `fuse-engine/input` from a local build. See [the input course](examples/input.html).

```js
const controls = FuseInput.create({ dead: 0.15 })
addEventListener('keydown', () => controls.use('key'))
addEventListener('pointerdown', e => controls.use(e.pointerType === 'mouse' ? 'mouse' : 'touch', e))
function frame(pad) {
  const state = controls.update(pad)
  const hint = controls.prompt({ key: 'Space', pad: 'Bottom button', touch: 'Jump' })
  return { horizontal: state?.left[0] ?? 0, jump: state?.buttons[0] > 0.5, hint }
}
```

- Create one reader per local player. The host polls once per frame, assigns pads to seats and passes null on disconnect or denied access. The reader installs no event handlers and stores no controller IDs.
- `sample(pad, layout, dead)` returns null for missing, disconnected or unrecognised pads. Standard pads need no layout. To opt into a known raw layout, pass e.g. `{ buttons: [1, 0], axes: [2, 3, 0, 1], invert: [false, true] }`. Each entry is the physical index for that standard position. Omitted arrays retain standard order. Unassigned positions in a supplied array are neutral. Inversion applies to the mapped axes.
- A sample contains 17 button values from 0 to 1, and `left` and `right` pairs with positive right and up. The radial dead zone is a fraction from 0 inclusive to 1 exclusive, default 0.15. The remaining travel is rescaled to a unit disc. Apply it once.
- `update(pad, layout)` returns the sample and updates `source` when a button crosses 0.5 or a stick crosses 0.2 after rescaling. Held input leaves newer prompts alone. Call `use` on deliberate key, touch and mouse events. Pass the event to ignore mouse events marked as coming from a touch.
- `prompt(labels)` returns `{ source, text }` for the most recently used device with a label, falling back to another binding, or null when none is available. Supply labels from the current bindings. The reader starts on keyboard and drops the pad label when disconnected.

### Fuse Kit: setting displays up
`dist/fuse-kit.js` (`FuseKit`, or `fuse-engine/kit`) is a file of its own with parts of a page that games and tools share. `examples/roles.html` uses all of it.

    const edit = FuseKit.editor({ host: element, roles, game: 'my-game', onChange: layout => {} });
    const play = FuseKit.stage({ engine, layout, roles, game: 'my-game', paint: { dash(context, width, height) {} } });
    button.onclick = () => play.start();            // from a press, or the browser opens nothing
    engine.onTick = () => { play.frame(); };        // paints the surfaces the page draws

| `FuseKit` | |
| --- | --- |
| `editor({ host, lib, layout, roles, game, keep, page, onChange })` | the screens in a room to look round, with handles to move, turn and resize them, snapping to edges, angles and the floor, number fields, the diagonal in inches, what each is for, undo, and the grid. `lib` is `FuseEngine` when it is not a global. It gives back `layout`, `chosen`, `mode`, `find()`, `check()`, `undo()` and `close()`. The page's `--fuse-accent`, `--fuse-on-accent`, `--fuse-surface`, `--fuse-raised`, `--fuse-text`, `--fuse-quiet`, `--fuse-line` and `--fuse-font` set its look |
| `stage({ engine, layout, roles, cameras, game, paint, page, title, fill, onChange })` | a window for each display but the main one, all drawn by one engine. `start()` finds the monitors and opens what one press allows; `waiting` says how many are left, and `openNext()` or the button in each window opens the next. `onChange` hears `opened`, `closed` and `away`, with `mainGone` when it is time to pause. `pageOf(id)` is an element over the picture of a display, for a surface made of ordinary page parts. `page` is an empty page of your site, for sites whose rules do not allow a blank one. `close()` when done |
| `monitors.find()` | the monitors, where the browser can list them (Chrome and Edge on a computer, after asking), or the one the page is on. `monitors.ask()` opens a small window to drag on to a monitor instead. `monitors.layout(list)` makes a first layout and `join(layout, list)` adds the new ones to one that was set |
| `store.read()`, `store.save(layout)` | the layout on this device, under one key for every page of a site |
| `grid.paint(context, display, layout, width, height)` | the grid cast from the eye on to one screen: 10 cm squares on the main one, lines that run straight on into the others, and a bank card at true size |
| `gizmo` | the room and handles by themselves, for other things: `lens`, `orbit`, `pan`, `zoom`, `viewOf`, `see`, `handles`, `grab`, `take`, `pull`, `under`, `paint` |

No browser says how big a monitor really is, so sizes start as guesses and `measured` is `false` until the person gives one.

### Haze and moving clouds

After loading a scene, call `engine.setAtmospheres([{ node: 0, radius: 100, haze: .7, clouds: .5, seed: 4 }])` to surround a round world. The list replaces all previous layers. Pass an empty list to clear it. Each layer follows its node and shares its visibility. Use local coordinates for the centre (default origin) and radius. For a plane use `round: false, half: [100, 80], up: [1, 1]` instead of a radius. The half lengths follow the two axes after the up axis in cyclic order. The second number in up is the sign.

Haze defaults to 1 and cloud cover to 0. Both run from 0 to 1. The optional top is the thickness as a fraction of the radius or longer half length, greater than zero and at most 1 (default .16). A seed repeats the cloud pattern. Set the clock with `engine.setAtmosphereTime(seconds)` before drawing a frame. Replacing the layers resets it to zero.

The effect uses surface depth in raster views except Wireframe. It is absent from path tracing, picking and mesh exports. Each layer adds a screen pass. The first active sun sets the light direction, with a daylight direction when there is none. Clouds cast no shadows.

### Many copies in one draw: `setCopies` and `setBatching`
New in 0.10.0. Trees, rocks, fence posts and crates. The mesh is on the card once, with a short list of places beside it, so thousands cost one draw, take little memory and are quick to move.

    const tree = engine.addNode({ mesh: treeMesh });
    engine.setCopies(tree, { matrices, tints });               // Float32Arrays: 16 numbers for each place, 3 or 4 for each colour
    engine.updateCopies(tree, 40, { matrices: oneMatrix });    // move the one numbered 40, and leave the rest
    engine.setBatching(true);                                  // and find copies among ordinary nodes by itself

- **`setCopies(node, { matrices, tints? })`** draws the mesh of a node at every place in the list, in place of once. Places are as seen from the node, so all of them go where it goes, hide when it hides and are taken out with it. `matrices` is 16 numbers for each, or a list of matrices or of `{ translation, rotation, scale }`. `tints` are colours from 0 to 1 that the material's colour is multiplied by, 3 or 4 numbers for each. `null` in place of the list puts the node back. `addNode({ mesh, copies })`, `setNode(node, { copies })` and the `nodes` of a scene description take the same list.
- **`updateCopies(node, first, { matrices?, tints? })`** changes some of them, from the one numbered `first` on. Only those near them in the list are sent, so a few can move every frame. To have more or fewer, give a new list with `setCopies`.
- **`setBatching(true)`** draws separate nodes that show the same mesh, and so the same material, together. Nothing else changes: they are moved, hidden, picked and outlined as before. It is off until asked for, and stays as set when another model is opened. The engine leaves alone what would gain nothing (a few copies of a small shape) and takes the best 200 meshes.
- **`pick()` and `ray()`** also say which copy was hit, as `copy`, for a node that has copies. `facts()` counts every copy in `triangles` and `vertices`, and has `copies` and `batches`. `engine.drawn` has `copies` and `draws`: how many copies the last picture drew, and in how many draws.

Every mode, shadows, outlines and things behind the model work with copies. Copies out of view are left out, 64 at a time, and each patch of 64 lies close together. See-through copies (`BLEND` and glass) are drawn one at a time from the back, as their order shows, so they gain memory but not speed, and `setBatching` leaves them alone. **Rendered** lays every copy out as triangles before it traces them, so there it costs what separate meshes would, and stops at ten million triangles. Things that bend (skins and morphs) cannot be copied this way, fog and smoke are drawn once only, and a normal picture in object space is turned with the node and not with each copy.

### Simpler shapes for far copies: `setFarShapes` and `setMeshFar`
New in 0.10.0, and off until asked for. A tree that is forty dots high does not need six thousand triangles. With this on, the live view draws the copies that are far off with fewer.

    engine.setBatching(true);
    engine.setFarShapes(true);                                   // every copied mesh that is worth it, by itself
    engine.setMeshFar('Oak', { distances: [40, 120] });          // or say where each version begins
    engine.setMeshFar('Oak', { distances: [40], meshes: [low] }); // with a mesh of your own
    engine.setMeshFar('Statue', false);                          // never for this one

- **`setFarShapes(on)`** takes `true`, `false` for none at all, or `null`, as it is to begin with, for only the meshes that `setMeshFar` gave some. In place of `true` it takes `{ pixels, least, total, tint }`. `pixels` (1.5) is how many dots of the screen a simpler shape may be out by before it is used, so a zoom, a big screen and a big copy are all allowed for. `least` (200) is how many triangles a mesh must have, and `total` (0) how many all the copies of such meshes must have between them, so that a light scene is left alone. `tint: true` colours the copies by what they wear: as they are for the mesh itself, green for the simpler one and pink for the simplest. It stays as set when another model is opened.
- **`setMeshFar(mesh, how)`** is for one mesh. `null` does as `setFarShapes` says, `false` is never, `{ distances }` is one or two distances in the units of the scene, and `{ distances, meshes }` also gives your own simpler meshes, the finer first, with the same number of parts. A mesh in `addMesh` or a scene description can say it as `far`, and one in a glTF as `extras.fuse.far`.
- **`farShapes()`** says what there is: `{ on, waiting, ms, bytes, meshes: [{ name, copies, triangles, out }] }`. `out` is how far each version is from the mesh at its worst corner. `engine.drawn.far` is how many copies of the last picture wore each.

The simpler meshes are made in a worker, one at a time, and until they are ready the mesh is drawn whole. They keep about 30% and 8% of the triangles. Corners stay where they were or go, so pictures, colours and materials stay as made. Edges of a sheet and seams in a picture are kept, and a crown of loose leaves is thinned while those that stay grow, so it covers as much. They are remembered by what is in the mesh, so opening the same scene again does not make them again. While a mesh is being shaped it is drawn whole.

A copy goes a little past the line before it changes, both ways, so nothing flickers there. Copies are sorted within their patch of 64, which costs a fraction of a millisecond for thousands. Shadows use a simpler shape only where the shadow map could not show the difference. Finished pictures (`render`), Rendered, `pick`, `ray` and `facts` always go by the mesh itself, and copies of see-through materials, things that bend, and single nodes are always drawn whole. There is no flat picture of a mesh for the very far distance.

### Materials that move: `moveTexture` and frames
New in 0.10.0. Flowing water, belts, flickering signs. Each change is a few numbers for the graphics card, sent once a frame however many there were, and no picture is packed again.

    engine.moveTexture('Water', { offset: [time * 0.1, 0] });          // everything in this material
    engine.moveTexture({ node: 'Belt 3' }, { offset: [0, time] });     // one node of many that share it
    engine.setMaterial('Sign', { emission: [glow, glow, 0] });
    engine.setMaterial('Fire', { frames: { columns: 4, rows: 4, count: 15, blend: true, frame: time * 12 } });

- **`moveTexture(target, { offset, scale, rotation })`** works as `KHR_texture_transform` does: scale, then turn (radians), then slide, in widths of the picture. `scale` can be one number. What you leave out stays as it is, and `null` in place of the settings puts it back. All the pictures of a material move together.
- **`{ node }`** is the node that has the mesh, by number or name. Its move comes on top of its material's. The first one in a scene makes a small table; after that each costs a few numbers. 200 nodes moving take about 1.3 ms a frame on a Raspberry Pi 5.
- **`frames`** in `setMaterial` or `addMaterial` shows one place of a sheet at a time: `columns`, `rows`, `count` when the last places are empty, and `frame`, from 0, which goes round. With `blend`, frame 2.5 is half of each of two for colour and glow; the other pictures change at whole frames. `frames: null` shows the whole picture again. Leave a little space round each frame, as smaller sizes of the picture mix with what is beside them.
- **Rendered** shows Preview while things move, and starts again a quarter of a second after they stop, as it does for poses.
- **glTF files** with `KHR_animation_pointer` play with the other animations. It can move a material's colour, glow, metal, roughness, cut-off, coat, sheen, glass and where its picture lies, a lamp's colour, brightness, range and cone, and a camera's angle, size and near edge. Whatever else a file moves that way is named in `facts.warnings`.

Pictures of 4096 dots move at the same cost as small ones: ask for them with `create(canvas, { maxTextureSize: 4096, textureBudgetMB: 1024 })`. Each takes about 85 MB on the card, and all pictures of a kind share the size of the biggest.

### Posing characters: `setPose`, `setTransforms`, skins
New in 0.10.0. Move every bone of a character in one call, from your own animation, a physics body or a player's hands.

    const bones = engine.addSkin({ joints: 24, inverse });                      // inverse: 24 x 16 numbers, or leave it out
    const body = engine.addMesh({ positions, normals, indices, joints, weights, material });  // four joints and four weights a corner
    const ann = engine.addNode({ name: 'Ann', mesh: body, skin: bones });
    engine.setPose(ann, matrices);                                              // 24 x 16 numbers, every frame if you like
    engine.setTransforms([[ann, { translation: [1, 0, 0] }], ['Door', doorMatrix]]);

- **`setPose(target, matrices)`** takes 16 numbers for each joint, column first, in the skin's own order: where that joint is now, as seen from the node that shows the mesh. One long list or a list of matrices will do. The engine multiplies each by the skin's `inverse`. A skin without `inverse` takes your matrices as they are, so ready-made skinning matrices work too. `target` is a node, or `{ skin }` for every node that wears that skin. `null` gives the bones back to their nodes, or to rest. It works on characters from a file as well. A pose set by hand stays until `null`, even while an animation plays.
- **`addSkin({ joints, inverse, name })`** makes a set of bones and gives its number. `joints` is how many there are, or a list of nodes; with nodes, moving a node moves its bone. **`removeSkin(target)`** refuses while a node wears it. `dropUnused()` takes unworn skins too.
- **`joints` and `weights`** in `addMesh` and `updateMesh`: four of each for every corner. `skin` in `addNode` and `setNode` puts a skin on; `null` takes it off.
- **`setTransforms(list)`** places many nodes as one change. Each entry is `[node, what setTransform takes]`. A mistake in any of them changes none. Use it in place of a loop of `setTransform`.

**Where the bending is done.** From the first `setPose` the graphics card bends the mesh, for Wireframe, Solid, Preview and Stylised, with the same shadows and marks as ever. Meshes with morph targets, and volumes, are bent by the page. So is everything on a card that turns out not to do it: the engine checks each time that all the corners were written, and takes over if not. Live, one or two frames can be late when that happens. Animations from a file are still bent by the page unless `setPose` has been used on that mesh.

**Rendered cannot follow a moving pose.** It needs its search tree made again for each one. The live view shows Preview while poses keep coming, and Rendered starts afresh a quarter of a second after the last. `render()` always draws the pose exactly, in every mode, and waits for the tree first. `pick`, and changing the mesh, work out the posed corners on the page when they need them, which costs a few milliseconds for a big mesh.

### Particles: `engine.particles`
New in 0.10.0. Fire, smoke, sparks, dust, rain, snow, or your own.

    engine.particles.set('camp fire', { preset: 'fire', position: [0, 0, 0] });
    engine.particles.set('trail', { preset: 'dust', node: 'Player 2', shape: 'sphere', radius: 0.2 });
    engine.particles.burst('trail', 30);
    engine.particles.step(1 / 60);          // in your own loop: they only move when you say so

`set(id, settings)`, `update(id, changes)`, `remove(id)`, `clear()`, `ids`, `has(id)` work as they do for marks. **`step(seconds)`** moves time on. **`seek(time)`** goes to a moment, and works it out from the start, so a film can be drawn in any order. **`burst(id, count)`** throws out some more now. `count(id?)` is how many are alive, `positions(id)` where they are, `time` the clock and `presets` the names. The same seed, settings and steps always give the same particles; so does any other size of step, as long as the emitter is not moved, changed or burst by hand. `seek` forgets bursts made by hand and takes a moving emitter to have been where it is now.

| Setting | What it is |
|---|---|
| `preset` | `'fire' 'smoke' 'sparks' 'dust' 'rain' 'snow'`: a starting point; anything else you give goes over it |
| `node`, `position`, `rotation` | where they come from. With a `node`, by number or name, the place is measured from it and follows it. They are thrown along the emitter's own Y |
| `space` | `'world'` (left behind as the emitter moves) or `'local'` (carried along) |
| `shape` | `'cone'` with `angle` (radians from the middle) and `radius`; `'sphere'` with `radius`, thrown outwards; `'box'` with `box: [x, y, z]`, and `angle` |
| `rate`, `bursts`, `duration` | how many a second; `[{ time, count, every }]`; seconds until it stops making them |
| `life`, `speed` | seconds, and metres a second: one number, or `[least, most]` |
| `gravity`, `wind`, `drag`, `wander` | metres a second squared, down as a minus number, or `[x, y, z]`; the air's speed, which counts only with `drag`; how fast the air slows them; how far they drift, in metres |
| `size`, `vary` | metres, or up to eight sizes spread over a life; how much sizes differ, 0 to 1 |
| `colour` | one colour, or up to eight over a life: `[r, g, b, cover]`, linear, and above 1 to glow |
| `spin`, `stretch` | most radians a second; seconds of travel to draw them out by, for sparks and rain |
| `image` | a picture, as `addTexture` takes. Left out, a soft round dot |
| `blend`, `sort` | `'blend'` or `'add'`; blended ones are drawn from the back unless `sort` is false |
| `soft` | metres over which they fade where they meet the model |
| `flat` | true: they start and are thrown in the X and Y plane they stand in, for flat games. `wander` and `wind` can still take them out of it |
| `layer`, `order` | they are drawn among the sprites of `engine.scene2d`, on that layer and in that order, after sprites of the same order. The layer's `order`, `parallax`, `visible`, `depth` and `sort` apply, and its tint does not. The model hides them only if the layer's `depth` is `'test'`. `render({ sprites: false })` leaves them out as well |
| `max`, `seed`, `warm`, `visible` | the most at once (100,000); a whole number; true: begin as if it had been going for a while |

They are in the pictures `render()` makes, in every mode; `render({ particles: false })` leaves them out. Particles take no light and cast no shadow, are not seen in mirrors, and are drawn over glass even when they are behind it. Each emitter is sorted within itself, and emitters are drawn one after another. In Rendered they are laid over the traced picture, hidden by the model as they should be but with hard edges where they meet it, and bloom does not reach them. The trace goes on beneath them while they move. They do not count towards the model's bounds.

### Bloom and colour: `engine.setLook`
New in 0.10.0. Everything here is off to begin with, and then no picture differs by a single dot from one made without it.

    engine.setLook({ bloom: 0.5, contrast: 1.1, saturation: 1.1, vignette: 0.3 });
    engine.setLook(null);                                      // all of it off, with exposure and view back as they were at first

| Setting | From, to | At first | |
|---|---|---|---|
| `bloom` | 0, 10 | 0 | how much of the spread light is added |
| `threshold` | 0, 100 | 1 | how bright a dot must be to spread, after exposure. Solid and Wireframe have little above 1, so go lower there |
| `radius` | 0, 1 | 0.5 | how far it spreads, by the height of the picture, so any size looks the same |
| `contrast`, `saturation` | 0, 4 | 1 | about middle grey; 0 is black and white |
| `temperature`, `tint` | -1, 1 | 0 | cold to warm; green to pink |
| `vignette` | 0, 1 | 0 | dark corners |
| `exposure`, `view` | | 0, `'natural'` | the same settings as in `setOptions`: stops, and the tone curve |

`setLook` changes only what you name, and `getLook()` gives it all back. It works in all five modes, live and in `render()`, where `render({ look: { bloom: 1 } })` sets it for one picture. Marks, labels and pictures in the scene are not touched. `output: 'float'` from Preview and Rendered is raw light and leaves the look out.

### Lines and handles: `engine.overlay`
A layer over the live view, in any mode, for grids, outlines and gizmos. It is not part of `render()`. A change to it does not start the picture beneath again. It uses the live camera, whatever its kind, and is seen in that engine's canvas only: where a page has several views, each has its own.

**`overlay.set(id, mark)`** puts something under a name, or replaces all of what was there. Any of these can go in one mark:

| | |
|---|---|
| `lines` | pairs of places, six numbers a line |
| `paths` | a list of lists, each a run of places joined up with round corners. `closed: true` joins the last to the first. New in 0.10.0 |
| `points` | three numbers each. `shape` is `'round'`, `'ring'` or `'square'`, and `sizes` gives each its own size |
| `triangles` | nine numbers each |
| `rings`, `discs` | `[{ centre, radius, normal }]`, radius in metres. With a `normal` it lies flat across it; without one it faces you. New in 0.10.0 |
| `outline` | a node or a list of nodes, by number or name: a line round them and all that is under them. Drawn beneath the other marks. New in 0.10.0 |

How it looks:

- `colour` is `[r, g, b, a]`, linear like every other colour here (white). `colours` has four numbers for each place in the list instead, and `colour` then tints them.
- `width` (1) is for lines, rings and outlines, `size` (6) for points across. Both are CSS pixels. `units: 'world'` makes `size` and `sizes` metres. `round: true` gives `lines` round ends.
- `edge` is a second colour round lines and points, `edgeWidth` (1) pixels wide, so they stand out on pale models.
- `depth: 'test'` (usual) hides what is behind the model, though not behind glass; `'always'` shows it regardless; `'dim'` shows the hidden part at `dim` (0.25) of its strength.
- `matrix` places it in the world. With `keepSize: true` one unit is one CSS pixel at that place, however far off it is, which is what a gizmo wants. `faceCamera: true` turns it to face you.
- `visible: false` keeps it but does not draw it.

Things are drawn in the order their names were first set, and do not hide each other. Where a see-through path has corners, the colour is a little stronger there.

**`overlay.update(id, changes)`** changes some settings and leaves the rest. A list is only sent to the card when it is given again, so moving, colouring and hiding cost nothing much. A list sent every frame goes into the same buffer.

**`overlay.remove(id)`** and **`overlay.clear()`** take them away; `overlay.ids` lists them and `overlay.has(id)` asks for one. They stay through `load()`, but nothing is drawn before a model or an empty scene is open.

    engine.overlay.set('selected', { outline: 'Crate', colour: [1, 0.45, 0, 1], width: 2, depth: 'dim' });
    engine.overlay.set('x arrow', { lines: [0, 0, 0, 70, 0, 0], matrix: place, keepSize: true, colour: [1, 0.05, 0.05, 1], width: 3, edge: [0, 0, 0, 0.5], depth: 'always' });
    engine.overlay.update('x arrow', { matrix: moved });

### Labels, pictures and bars: `engine.sprites`
New in 0.10.0. Name tags, signs and health bars that have a place in the scene. The model hides them, they are drawn from the furthest to the nearest, and marks go on top. Unlike marks, they are also in the pictures `render()` makes, the same size beside the picture as in the live view; `render({ sprites: false })` leaves them out. They take no light, cast no shadow and are not seen in mirrors or through glass that bends.

**`sprites.set(id, sprite)`** shows one thing:

- `text`, with `font`, `fontSize` (16 CSS pixels), `weight` (600), `align` (`'left'`, `'centre'`, `'right'`), `colour`, `background`, `edge` and `edgeWidth` for a rim round the letters, `padding`, and `corner` for rounded corners. `\n` starts a new line. Load a web font before you use it.
- `image`, a picture that has loaded: an image, a canvas, an ImageBitmap or `{ width, height, data }`. `colour` tints it, and `nearest: true` keeps its dots sharp. When you have drawn on a canvas again, give it again.
- `bar: { value, colour, back }`, with `value` from 0 to 1. It is 60 by 6 unless you give a `size`.

Where it goes:

- `position`, in the world, or from `node` if you give one (by number or name). It then follows that node, hides with it and goes when it is removed.
- `size` is a height, or `[width, height]`. `units` is `'pixels'` (the usual) or `'world'` for metres, where a label is 0.25 high unless you say.
- `facing` is `'camera'`, `'upright'` (it turns to you but stands straight) or `'fixed'` (turned by `rotation`, a quaternion, and its node).
- `anchor` is the part of it that sits at the place: `[0.5, 0.5]` is the middle, `[0.5, 0]` the middle of the bottom edge. `offset` moves it by CSS pixels, right and up.
- `opacity`, `visible`, and `depth` and `dim` as for marks.

`sprites.update(id, changes)`, `remove(id)`, `clear()`, `ids` and `has(id)` work as they do for the overlay. Changing a place or a bar's `value` is cheap; new words are drawn on a canvas and sent.

    engine.sprites.set('ann', { text: 'Ann', node: 'Player 2', position: [0, 2, 0], anchor: [0.5, 0], edge: [0, 0, 0, 0.8] });
    engine.sprites.set('ann health', { bar: { value: 1 }, node: 'Player 2', position: [0, 2, 0], anchor: [0.5, 1] });
    engine.sprites.update('ann health', { bar: { value: 0.6 } });

### Flat games: sprites, sheets and layers with `engine.scene2d`
New in 0.10.0. Sprites cut from sheets, moving pictures and maps of tiles. There is no separate 2D mode. Flat things stand in the same world as models, hang from nodes and are seen by any camera, so a scene can be all flat, all solid or any mix. They face along Z, with X to the right and Y up.

They are drawn on the same layer as labels, over the model. So they keep their own colours in every style, they are in the pictures `render()` makes (`render({ sprites: false })` leaves them out), and moving them does not start Rendered afresh. They take no light unless they ask for it (see Light below), cast no shadow on models, are not seen in mirrors, and bloom and the tone curve leave them alone. Labels and marks go on top of them, and so do particles unless they are given a `layer`.

**`scene2d.setSheet(id, sheet)`** gives a picture and says how it is cut up:

- `image`: an image that has loaded, a canvas, an ImageBitmap or `{ width, height, data }`.
- `tile` (a number or `[w, h]`, in dots) with `margin` and `spacing` cuts it into a grid, counted from 0 at the top left. Or `frames`, a list, or an object by name, of `[x, y, w, h]` or `{ x, y, w, h, trim, pivot, slice }`. `trim: [x, y, w, h]` is for packed sheets: where this part lay, and the size of the whole picture it was cut from.
- `animations: { run: { frames: [0, 1, 2], fps: 12 }, die: { from: 8, to: 12, loop: false } }`. A plain list will do. `seconds` gives each frame its own time, and `pingpong` goes there and back.
- `atlas`: the JSON, read or as text, that Aseprite, TexturePacker and others save beside the picture. Its frames, their names, trims and turning points, its animations or tags with their times, and its slices are all taken. A slice is also a frame by its own name, with edges that keep their size if it has a middle. `animations` you give are added to it. Frames packed on their side are fine for sprites, but not for `slice` or for maps. `FuseEngine.readAtlas(json)` gives `{ frames, animations }` if you want to look first.
- `pixelsPerUnit` (16), `pivot` (`[0.5, 0.5]`, from the left and the bottom), `nearest` (true: sharp dots, with clean edges at any size) and `mipmaps` for smooth art seen small.

Setting a sheet again with the same id swaps the picture. `removeSheet(id)` is refused while something shows it.

**`scene2d.set(id, sprite)`** shows one thing, **`update(id, changes)`** changes part of it, and `remove(id)`, `clear()`, `ids` and `has(id)` are as for labels.

- `sheet` and `frame` (a number or a name), or `play` (an animation), with `speed`, `at` (seconds in) and `restart: true`. With no sheet it is a plain square of `colour`, and needs a `size`.
- `position` `[x, y]` or `[x, y, z]`, `rotation` (radians, or a quaternion), `scale`, `size` in units if not the art's own, `flipX`, `flipY`, `pivot`.
- `colour` tints it, and `opacity`.
- `slice`, four edges in dots (left, top, right, bottom) or one for all, that keep their size as it is stretched. For panels and boxes. With `sliceRepeat: true` the edges and the middle repeat, dot for dot, where they would stretch.
- `flash` (0 to 1) takes it towards `flashColour` (white), for a hit. `dissolve` (0 to 1) takes its dots away one by one, with an edge of `dissolveColour` if you give one. Sprites with the same settings beside each other do not share a draw while these last.
- `repeat`: `'x'`, `'y'` or `'both'`, to fill the view with copies. For skies and hills.
- `node`: it stands from that node, turns and hides with it, and goes when it is removed.
- `facing`: `'fixed'`, `'upright'` or `'camera'`, as for labels, for flat people among solid things.
- `layer` (a name or a number), `order`, and `depth`: `'always'` goes strictly by layer and order, `'test'` lets the model hide it, `'dim'` shows it faintly there. Left out, it is the layer's, which is `'always'` unless you say.
- `visible`.

**`scene2d.move(id, x, y, z?, angle?)`** is the quick way for what moves every frame. **`scene2d.step(seconds)`** moves the moving pictures on, and returns those that just ended, `[{ id, play }]`. Nothing is drawn again until a frame has changed.

**`scene2d.setLayer(name, settings)`**: `order` (lower is further back), `parallax` (1 stays in the world, 0 stays with the camera, or `[x, y]`), `sort: 'y'` to put what is lower down in front (a map's layer there is sorted a row at a time), `depth`, `opacity`, `colour`, `visible`, `lit`, and `snap`, steps to a unit. A layer given as a number needs no setting up. In front goes by layer, then `order`, then height or depth where that is asked for, then whichever was set last.

**Writing.** A font is part of a sheet, and `scene2d.set('score', { sheet: 'digits', text: '1,250' })` writes with it. The letters are squares from the sheet, so everything written with one font is one draw, however many texts there are. Use it for damage numbers, pixel fonts and speech. For name tags and other words in the page's own fonts, `engine.sprites` is simpler.

The sheet's `font` is one of these:

- `{ chars: 'ABC...', first, fixed, gap, space, kerning, line }` for letters in a grid, cut by the sheet's `tile`. `chars` is the letters in order, from frame `first` (0). Each is as wide as what is drawn in it, with `gap` dots between (1). With `fixed: true` they are all as wide as the grid. `space` is how wide a space is, and `kerning` is pairs with how far to move the second, in dots: `{ 'AV': -1 }`.
- `{ data }` for a font made by BMFont or a tool like it: the `.fnt` file as text, XML or JSON, with all its letters in one picture. Kerning is taken from it. A file that says it is a distance field is drawn as one.
- `{ css: '600 40px sans-serif', chars, range }`, and no `image`, to make a distance field here from any font the page has loaded. It stays sharp at any size. The letters are those of western Europe unless you give `chars`, and `range` (8) is how many dots the field goes across an edge. Making it takes a moment, so do it once.

`outline: { width, colour }` puts a line round the letters of a distance field, up to half its range wide. It belongs to the font. A small letter with no picture uses its capital, and anything else that is missing uses `?`.

Text takes all the settings of a sprite but flips, `slice` and `dissolve` on a distance field, and these: `size` (how high a line is, in units), `align` (`'left'`, `'centre'`, `'right'`), `wrap` (how wide the lines may be, in units), `lineHeight` (1), `spacing` (dots more between letters) and `reveal` (how many letters to show, for speech that comes a letter at a time: nothing moves as it does). `pivot` is of the whole block. `scene2d.textSize(id)` gives `{ width, height, lines, letters }`. With a pixel-perfect camera every dot of a letter covers whole dots of the screen.

    s.setSheet('digits', { image, tile: [6, 8], font: { chars: '0123456789', fixed: true } });
    s.set('hit', { sheet: 'digits', text: String(damage), position: [x, y], colour: [1, 0.3, 0.1, 1] });

Neighbours in that order that share a sheet, a layer's tint and a `depth` are one draw, however many there are. So keep things that overlap on as few sheets as you can. `engine.drawn2d` says how many sprites and draws the last picture took.

**Light.** Sprites keep their own colours unless they ask. `lit: true`, on a sprite, a map or a layer, has them lit by a shader of its own. What does not ask is drawn by the plain one, as before.

- `scene2d.setLighting({ ambient, scene })`: `ambient` is how bright lit things are away from any lamp, a number or a colour (1). With `scene: true` they take the first eight lights of the solid scene too, and its world, by `ambient`. Models throw no shadow on them.
- `scene2d.setLight(id, { position, radius, colour, strength, falloff, height, cone, direction, blend, soft, shadows, visible, on })` makes a lamp in the plane, or changes one. `radius` (6) is its reach, and `falloff` (1.5) how soon it dies away. `cone` is an angle for a torch that points along `direction`, with `blend` of its edge soft. `on` is the id of a sprite it goes with, and then `position` is from that. `moveLight(id, x, y, direction?)` is the quick way, and `removeLight(id)`. The nearest sixteen in view are used.
- Shadows: `shade: true` on a map has its solid tiles stop light. They are lit themselves, and what is behind them is dark. `scene2d.setWall(id, [[x, y], ...], { closed }?)` marks an edge that stops light from both sides, and `null` takes it away. `soft` (0.15 units) blurs the edge of a lamp's shadows, and `shadows: false` leaves them out.
- `normals` in a sheet is a picture of the same size that says which way each dot faces, green up. `height` (1) is how far in front of the plane a lamp is, for these. Flipped and turned sprites are right, but frames packed on their side are not.

Writing with a distance field is never lit. Bloom does not reach flat things yet.

    s.setLayer('cave', { lit: true }); s.setLighting({ ambient: 0.05 });
    s.set('level', { map, sheet: 'tiles', layer: 'cave', shade: true });
    s.setLight('torch', { on: 'hero', position: [0.3, 0.8], radius: 7, colour: [1, 0.7, 0.4] });

**A sprite as a node.** `engine.addNode({ name: 'Hero', translation: [0, 1, 0], sprite: { sheet: 'hero', play: 'run' } })` makes one that is moved, parented, hidden and removed like any other node. `setNode(node, { sprite: { frame: 3 } })` changes it, and `sprite: null` takes it off. Its id is `node ` and the node's number.

**`engine.pick2d(x, y, { solid, sprites, tiles, ignore }?)`** finds the topmost sprite or tile under a point on the canvas, in CSS pixels, or null: `{ type: 'sprite', id, node, frame, at, position, distance }` or `{ type: 'tile', id, layer, cell, tile, position, distance }`. `solid: true` looks through the clear parts of a picture. What goes by depth is not found behind the model. `ignore` is a list of ids.

**`engine.pickAll2d(x, y, settings?)`** gives everything there, the topmost first. **`engine.pickBox2d(x0, y0, x1, y1, { whole, ignore }?)`** gives the sprites that touch a box on the canvas, or with `whole: true` those all inside it, as `[{ type, id, node, frame }]`, the topmost first. Sprites that repeat are left out, and the model hides nothing from it.

    const s = engine.scene2d;
    s.setSheet('hero', { image, tile: 16, animations: { run: { frames: [0, 1, 2, 3], fps: 12 } } });
    s.setLayer('hills', { order: -10, parallax: 0.5 });
    s.set('hills', { sheet: 'hills', layer: 'hills', repeat: 'x' });
    s.set('hero', { sheet: 'hero', play: 'run', position: [3, 2] });

Three small games to look at: `examples/flat-platformer.html`, `examples/flat-rooms.html` and `examples/flat-in-3d.html`.

### Maps of tiles: `FuseEngine.tilemap(settings)`
New in 0.10.0. `{ width, height, tile, layers, tiles, rules, chunk }`. A map is only numbers, and needs no page. A cell holds 0 for nothing, or a frame of the sheet and one more, so 1 is frame 0. Cells are counted from the top left. The map stands with its bottom left corner at its place, and `tile` (1, or `[w, h]`) is a tile's size in units. Tiled's bits for turned tiles are understood (`FuseEngine.tileFlips`).

- `layers: [{ name, data, order, layer, visible, collide, opacity }]`. `data` is a row at a time from the top. `layer` puts it on a layer of the scene.
- `tiles: { 1: { solid: true }, 2: { oneWay: true }, 3: { shape: [[0, 0], [1, 0], [1, 1]] }, 4: { trigger: 'coin' }, 5: { play: 'water' } }` says what each number is. `shape` is a bulging outline from 0 to 1 with Y up, for slopes. `friction` and `bounce` go to the physics, and `play` is an animation of the sheet. `foot` is for rows (below), and `shadow: false` lets light through a solid tile.
- `get(x, y, layer?)`, `set(x, y, tile, layer?)`, `fill(x, y, w, h, tile, layer?)`, `cellAt(x, y)` and `middleOf(cx, cy)` between places and cells, `addLayer`, `setLayer`, `setTile`, `size`, `toJSON()`.
- `setRule(name, tiles)` and `paint(x, y, name, layer?)`, or `paintAll(cells, name, layer?)`, for edges that choose themselves. `tiles` is 16 numbers, by which neighbours match: up 1, right 2, down 4, left 8. Or a function `(sides, x, y, map)`, which is told of corners too: top right 16, bottom right 32, bottom left 64, top left 128. `joins` names other rules that count as the same, and `outside: false` stops the edge of the map from counting. `paint(x, y, null)` rubs out. Cells put in with `set` belong to no rule.
- `solids()` gives what is solid as few boxes as will do, and slopes as edges.

Show it with `scene2d.set('level', { map, sheet: 'tiles' })`. It is kept on the card in squares of 32 tiles. Only those in view are drawn, and only those that changed are made again.

**Walking behind tiles.** Give a map's layer a `layer` whose `sort` is `'y'`, and put the people on that layer too. Its rows then go in front of and behind them by height, each tile by the bottom edge of its square. A tree two tiles high should go by its trunk: say `foot: 1` for the tiles of its top, which is how many tiles below them it stands. The ground goes in another layer. `order` does not count between rows and people, only height. Rows with nobody between them are one draw. A turned map cannot be sorted this way.

**Several sheets.** `sheet: ['land', 'trees']` numbers the tiles of the second on from the end of the first. Or say where each begins: `[{ sheet: 'land', first: 1 }, { sheet: 'trees', first: 65, own: true }]`. With `own: true` its tiles keep their own size and stand on the bottom left of their square, so one tile can be a whole tree. Each sheet in view is a draw of its own.

**`FuseEngine.readTiled(json, { tilesets }?)`** opens a map saved from Tiled as JSON. It gives `{ map, sheets, layers, objects, properties, skipped }`, and fetches nothing. Each of `sheets` is ready for `setSheet`, but `image` is only the picture's name, so put the picture there. `sheet` and `image` are those of the first, for a map with one. Tilesets kept in files of their own go in `tilesets`, by file name, as the JSON (`.tsj`) that Tiled exports.

    const t = FuseEngine.readTiled(json);
    for (const q of t.sheets) s.setSheet(q.name, { ...q, image: pictures[q.image] });
    for (const name in t.layers) s.setLayer(name, t.layers[name]);  // those that slide at their own pace
    s.set('level', { map: t.map, sheet: t.sheets.map(q => ({ sheet: q.name, first: q.first, own: q.own })) });

One unit is one tile across. A tile with a shape in Tiled's collision editor is solid (the first shape counts), and `solid`, `oneWay`, `trigger`, `friction`, `bounce`, `foot` and `shadow` may be set as properties of a tile. A layer with a property `collide` of false is only for show, and one with `sort` of `y` is sorted with people by height, on a layer of the scene with its own name. `objects` are `{ id, name, type, layer, position, size, rotation, points, tile, visible, properties }`, measured from the map's bottom left with Y up, by their middles. Maps without edges are as big as what is on them. Tiles of another size than the map's squares keep it. It needs a map that is not isometric or hexagonal, tilesets that are each one picture, and layers saved as CSV or plain base64. `skipped` says what was left out.

### A flat camera: `FuseEngine.camera2d(engine, settings)`
New in 0.10.0. It makes ordinary cameras for `setCamera`, so it works with solid scenes too. Without an engine (`null`, and a `size` function giving `[width, height]`) `step` only returns the camera.

- `height` (10 units from top to bottom), `zoom`, `position`.
- `pixelPerfect: true` with `pixelsPerUnit` (16): every dot of the art covers the same whole number of screen dots, as many as still show `height`, and the camera and unturned sprites stop on whole dots.
- `lowRes: true` draws the whole live picture at the art's own size and scales it up by a whole number of screen dots. So sprites that turn, particles, light and solid models are all made of the same square dots, at any window size. The last row and column may be cut by the edge of the canvas. Labels and marks stay fine. Finished pictures are drawn at the size you ask for.
- `follow`: the id of a sprite, a function that gives `[x, y]`, or a list of either to follow the middle of them all. `fit: { margin: 2, most }` then draws back to keep them all in view, never closer than `height` nor showing more than `most` units from top to bottom. `deadZone` is how far it may stray, in all, before the camera moves, `lead` looks ahead, `smooth` is how soon it catches up in seconds (0.12), and `bounds: [left, bottom, right, top]` keeps it inside a level.
- `rooms: [[left, bottom, right, top], ...]` keeps it inside the room that what it follows is in, and slides to the next in `slide` seconds (0.5). `room` is which one, and `sliding` says when to hold the game still.
- `fovY` gives it depth, for 2.5D: it sees as much as before where z is 0, and near things slide past far ones. `pitch` and `yaw` lean it.

`step(seconds)` once a frame. `follow(what, now)`, `shake(strength, seconds)`, `set(settings)`, `view` (what can be seen, as for `bounds`), `scale` (screen dots to a unit) and `toWorld(x, y, z = 0)` from CSS pixels.

### Flat physics: `FuseEngine.physics2d`
New in 0.10.0. It is `FuseEngine.physics` with everything held to the X and Y plane, so layers, events, joining in with solid bodies, snapshots and moving things by hand all work the same. Places are `[x, y]` and turns are radians.

- `createWorld({ gravity = -9.81 })`, a number or `[x, y]`, and 0 for a game seen from above.
- `shapes.box(w, h)`, whole sizes, `shapes.circle(r)`, `shapes.capsule(r, height)` and `shapes.polygon(points)`, any outline, for things that do not fall.
- `addBody(world, { id, shape, p, angle, kind, spin, oneWay, tag, ... })`. `spin: false` keeps it upright. `oneWay: true` is solid from above only, or give the side as `[x, y]`. The rest is as for `physics.addBody`, which takes `oneWay` as well, as `[x, y, z]`.
- `addMap(world, id, map, { p, layer, friction, bounce }?)` stands a map's solid tiles in the world. Call it again when the map changes. `removeMap(world, id)`. A tile's `trigger` is the `tag` of its body.
- `at(world, id)` gives `{ x, y, angle }`. `show(world, engine, pairs?)` puts each sprite where the body of the same name is.
- `raycast(world, from, direction, max?, options?)`, `sweep(world, shape, from, direction, max?, options?)`, `overlaps(world, shape, p, options?)`, `setPlace`, `moveTo`, `setVelocity`, `applyForce`, `applyImpulse`, `drop(world, id, seconds?)`.
- **`platformer(world, id, { speed, jump, coyote, buffer, cut, airJumps })`** drives a `kind: 'character'` with a capsule. `step({ x, jump, down })` before each step, with `jump` true while it is held. A tap jumps lower, a jump just after an edge (`coyote`, 0.08 s) or just before landing (`buffer`, 0.1 s) still counts, and down with jump drops through a one-way platform. `state` is `'idle'`, `'run'`, `'jump'` or `'fall'`, and `facing` is 1 or -1.
- **`topDown(world, id, { speed, rate })`** drives a `kind: 'dynamic'` body seen from above, with `step({ x, y })`.

        const P = FuseEngine.physics2d, world = P.createWorld();
        P.addMap(world, 'level', map);
        P.addBody(world, { id: 'hero', kind: 'character', shape: P.shapes.capsule(0.3, 0.95), p: [3, 3] });
        const hero = P.platformer(world, 'hero', { speed: 6, jump: 3 }), camera = FuseEngine.camera2d(engine, { height: 11, pixelPerfect: true, follow: 'hero' });
        function frame(seconds) {
          P.advance(world, seconds, { each: () => hero.step({ x, jump }) });
          P.show(world, engine); engine.scene2d.update('hero', { flipX: hero.facing < 0 }); engine.scene2d.step(seconds); camera.step(seconds);
        }

### Sound: `FuseEngine.sound`

    const sound = FuseEngine.sound({ engine });
    sound.add('song', 'song.webm', { loop: [4.2, 62.5] }).addSheet('effects.webm', sheet);
    sound.bus('music', { duck: { under: 'voices', level: 0.3 } });
    sound.music('song'); sound.play('coin', { at: [2, 1, 0] });
    sound.update();                                              // once a frame

The README has the everyday calls. All of this works, silently, where there is no Web Audio.

`FuseEngine.sound({ engine, groups, volume, most: 48, page, context, limiter: true, background: false, seed, memory: 128, loads: 4 })`. `memory` is how many megabytes of opened sound to keep, letting go of what was used longest ago and never of what is sounding; `loads` is how many files are fetched and opened at once. `context` can be an `OfflineAudioContext`, which draws the sound to a buffer. Sound is held while the page is hidden unless `background` is true.

**`add(name, source, options)`**. `source` is an address, a list of them (the first this browser plays is used, and the next if it will not open), a File or Blob, bytes, an AudioBuffer, `{ notes }`, `{ any: [...] }` for one of several sounds, or `{ all: [...] }` for several together. In a list, `'name'` or `{ cue: 'name', after, volume, rate }`.

| Option | |
|---|---|
| `volume`, `rate` | A number, or `[least, most]` for a different one each time |
| `loop` | `true`, or `[from, to]` in seconds: what comes before `from` is heard once |
| `stream` | `true` plays it as it arrives, `false` opens it whole. Left out, files over 1 MB are streamed (8 MB for WAV and FLAC) |
| `group`, `range`, `priority` | What `play` uses unless it is told otherwise. Priority is 0 unless you say, and higher matters more |
| `most`, `every` | How many of it at once, and the shortest time between two, in seconds |
| `late` | Leave it out if it would start more than this many seconds late |
| `pick` | For `any`: `'shuffle'` (never the same twice running, the usual), `'random'` or `'turn'` |

`seed(n)` makes those choices come out the same again.

Streaming takes a few megabytes whatever the length, where a sound opened whole takes about 23 MB for each stereo minute. In exchange it starts and loops to within a few hundredths of a second. A loop that must be seamless needs `stream: false`. Files from another site need that site's permission (CORS), and `problems` says so when it is missing. Say `stream: true` for a long file at an address and it is not asked for twice. `load(...names)` opens sounds ahead of time and gets a stream ready to start. End it with `{ idle: true }` for what can wait. Sounds that are waiting to be heard always go first, and `remove` stops one that is still being fetched.

**`play(name, how)`** also takes `after` (seconds to wait, to the dot for sounds that are open), `fade` (seconds to come in over), `priority`, and `loop` as above. What it returns also has `time`. `music(name, { volume, loop, seconds, fade, rate })`: `seconds` is how long the last piece takes to go, `fade` how long this one takes to come.

When there are too many sounds, the least important makes way, then the quietest, then the oldest. A new one is refused if everything there matters more. A loop too far off to hear stops using a voice, and comes back where it would have been. `stats()` gives `voices`, `asleep`, `streams`, `taken`, `refused`, `late` (began over 50 ms after they were asked for, because they were not open), `skipped`, `released` (let go to save memory), `waiting` (files being fetched or in the queue), `bytes` (what opened sounds take in memory) and `files` (the size of their files).

**`addSheet(source, sheet)`**: many sounds in one file. Version 1 of the sheet:

    { "fuseSounds": 1, "cues": {
      "coin":  { "start": 0,   "length": 0.35 },
      "step1": { "start": 0.5, "length": 0.2, "volume": 0.8 },
      "step2": { "start": 0.8, "length": 0.2, "volume": 0.8 },
      "engine": { "start": 1.2, "length": 2, "loop": [0.5, 1.5], "group": "ambience" },
      "step":  { "any": ["step1", "step2"], "rate": [0.95, 1.05], "every": 0.1 } } }

Times are in seconds. `loop` counts from the cue's own start. Every option of `add` can be given to a cue, apart from `stream`: a sheet is always opened whole. `length` should take in the sound's tail, and there should be a tenth of a second of quiet between cues, because squeezing a file smears it a little.

**`bus(name, settings)`** sets up a group. Groups you name are made as they are needed, and nothing is made for what one does not use.

| Setting | |
|---|---|
| `volume` | The same as `setVolume` |
| `to` | The group it leads into, or nothing for the way out |
| `sends` | `{ hall: 0.3 }`: how much of it also goes to other groups |
| `most` | How many sounds it can have at once |
| `duck` | `{ under: 'voices', level: 0.3, attack: 0.1, release: 0.6 }`: turns down to `level` while anything can be heard in `under`, a name or a list |
| `filter` | `{ type: 'lowpass' or 'highpass', frequency, q }` |
| `eq` | `{ low, middle, high }` in decibels, at 200, 1200 and 5000 Hz |
| `compressor` | `{ threshold: -24, ratio: 4, knee: 12, attack: 0.005, release: 0.2 }` |
| `echo`, `reverb` | `{ time: 0.3, again: 0.4, tone: 4000 }`, `{ seconds: 1.8, tone: 5000 }`. The group gives back only the echo or the room, so give it a group of its own and use `sends` |

`null` takes a setting away. `snapshot(name, { group: settings })` keeps a set of changes and `blend(name, seconds)` goes over to it, or back with `null`. A volume in a snapshot goes on top of the group's own, so it never undoes a volume slider. `mix()` gives the whole mix as plain data and `mix(data)` puts it back. `level(group)` is `{ peak, rms }` at this moment, for meters. `limiter(on)` turns the one at the way out on or off: it only touches sound within 1.5 dB of too loud.

Which files open, from `node test/sound-browser.mjs` on Linux with Chromium 159 and Firefox 151. All of them opened whole and streamed in both. The last columns are what is added to half a second of sound when it is opened whole.

| | Chromium | Firefox | Added in Chromium | Added in Firefox |
|---|---|---|---|---|
| WAV, FLAC | yes | yes | nothing | nothing |
| Opus in WebM | yes | yes | 0.5 ms short | nothing |
| Opus in Ogg | yes | yes | nothing | nothing |
| Vorbis in Ogg | yes | yes | 2.7 ms short | nothing |
| MP3 | yes | yes | nothing | 12 ms before, 5 ms after, so loops have a gap |
| AAC in MP4 | yes | yes | nothing | nothing |

AAC depends on the system, so it may not open everywhere. Safari has not been tested. A three minute stereo song (2 MB, Opus) took 67 to 68 MB of the browser's memory opened whole, and 0 to 3 MB streamed.

### Tunes: `FuseSynth`, in `dist/fuse-synth.js`

A file of its own (`import FuseSynth from 'fuse-engine/synth'`), so pages without it load nothing more. `FuseSynth.create({ sound, group: 'music', voices: 'synth' or 'chip', most: 48 })` plays through a `FuseEngine.sound`, so its groups, ducking and pause work on tunes too.

- `FuseSynth.readMidi(bytes)` opens MIDI files of type 0 and 1, with changes of tempo, volume, panning, the sustain pedal and pitch bends. `warnings` says what was left out. Type 2, files timed in film frames, and damaged ones are refused with a sentence that says why.
- `FuseSynth.readTune({ fuseTune: 1, tempo: 120, steps: 4, loop, channels })` reads a tune written by hand. `steps` is how many to a beat, and `loop` is `true` or `[from step, to step]`.
- `play(tune, { loop, volume, tempo: 1, key: 0, from, group, voices, onBeat })` returns `{ playing, time, beat, stop(fade), seek(seconds), tempo(times), key(semitones), volume(v), channel(number, v) }`. Notes are planned ahead on the audio clock, so a slow frame does not put them out. `onBeat(number)` is called to within about 25 ms, for things you can see.

A channel is `{ voice, notes, volume, pan, attack, decay, sustain, release, arpeggio }`. Voices: `pulse` (with `duty`, 0.125 to 0.75), `wave` (with `shape`, 32 numbers from 0 to 15), `noise` (`short: true` for a harsher one), `drums`, and `piano bell organ guitar bass strings choir brass reed flute lead pad glass pluck block`.

`notes` has one step each, split by spaces: `C4` a note, `-` it goes on, `.` quiet, `C4*3` three steps long, `C4>G4` slides, `C4:E4:G4` goes round them fast, `C4~` wavers, `C4!` is louder, and `|` is only for reading. Drums are `k` kick, `s` snare, `h` hat, `o` open hat, `c` cymbal, `t` `l` toms and `p` clap.

    synth.play(FuseSynth.readTune({ fuseTune: 1, tempo: 140, loop: true, channels: [
      { voice: 'pulse', duty: 0.25, notes: 'C4 E4 G4 C5 | A3 C4 E4 A4' },
      { voice: 'wave',  notes: 'C3*4 A2*4' },
      { voice: 'drums', notes: 'k h s h k h s h' } ] }));

The instruments are waves and noise, so MIDI files will not sound like a real orchestra. With `'chip'`, notes struck together on one channel go round fast, as those machines did it. `sound.out(group)` gives `{ audio, to }` for anything else of your own that makes sound.

### Music that follows the game: `FuseMusic`, in `dist/fuse-music.js`
New in 0.10.0. A file of its own (`import FuseMusic from 'fuse-engine/music'`). It plays through a `FuseEngine.sound`, so its groups, effects, pause and memory count work on it too.

    const music = FuseMusic.create({ sound, group: 'music' });
    const piece = await music.open({ tempo: 120, beats: 4,
      sections: {
        calm:  { layers: { pads: 'pads.ogg', drums: { source: 'drums.ogg', by: 'danger', curve: [0.3, 0.7] } },
                 loop: [{ bar: 2 }, { bar: 10 }], markers: { breath: { bar: 6 } }, go: { fight: { through: 'riser' } } },
        riser: { source: 'riser.ogg', length: { bar: 1 } },
        fight: { source: 'fight.ogg', loop: true, tempo: 150, ending: 'over' },
        over:  { source: 'over.ogg' } },
      stingers: { found: 'found.ogg' } });
    piece.play('calm'); piece.set('danger', 0.6); piece.go('fight'); piece.stinger('found', { at: 'bar', dip: 0.5 }); piece.finish();

**A section** has `layers`, or one `source`. A source is whatever `sound.add` takes, or the name of a sound already added.

| Setting | |
|---|---|
| `tempo`, `beats` | Beats a minute and beats to a bar. The piece's own are used if a section has none (120 and 4) |
| `start` | Where its first beat is, in seconds. 0 unless you say |
| `loop` | `true` for all of it, or `[from, to]`. What comes before is the intro, heard once, and what comes after is the ending |
| `length` | Where the next section begins, if there is a tail that should ring on over it |
| `next` | The section that follows by itself, for one that does not loop |
| `ending` | The section that `finish()` goes to |
| `markers` | `{ name: time }`, for changes to wait for |
| `go` | `{ section: { at, through, fade, rise, keep } }`: how to go there unless `go()` says otherwise |

A time is in seconds, `{ bar }` or `{ beat }`, counted from 0. A layer can be `{ source, volume, by, curve }`: `by` is the number it follows, and `curve` is `[from, to]`, quiet at one and full at the other, or a list of `[number, loudness]`.

- **`play(section?, { rise, from })`** begins, with the first section if you do not say which.
- **`go(section, { at: 'bar', through, fade, rise, keep })`** changes over. `at` is `'now'`, `'beat'`, `'bar'`, `'end'` (of the loop), `'marker'` or a marker's name. `through` is a section to play once between. The old section is gone by the beat, unless `fade` says how many seconds it goes on underneath; `rise` is how long the new one takes to come. `keep` carries on from the same beat. It returns when it will happen, on the audio clock. Asking again before then changes your mind.
- **`finish({ at })`** goes to the `ending`, or on past the end of the loop into the rest of the file. **`stop(fade)`** stops now.
- **`stinger(name, { at: 'beat', volume, dip })`** plays a short sound on top. `dip` is how far the music goes down under it, from 0 to 1.
- **`layer(name, volume, seconds, at?)`** sets one layer in every section that has it, and **`set(number, value, seconds)`** moves the layers that follow a number.
- **`on('beat' | 'bar' | 'marker' | 'section' | 'end', fn)`** tells you `{ section, beat, bar, inBar, tempo, time }`, all counted from 0, within about 25 ms. A slow frame gets the ones it missed, in order. `now` is the same, for this moment.
- `bytes` is what its files take in memory, `problems` says what looks wrong, and `dispose()` lets it all go.

Everything is put on the audio clock as soon as it is asked for, so nothing the page does moves it. In a drawn test, beats, joins and changes are within one sample over two minutes. Layers are opened whole and never streamed, as streams cannot be kept together: allow about 23 MB for each stereo minute of each layer. Layers of a loop should be the same length; if one is shorter, the loop ends where it does.

**`await sound.buffer(name)`** gives the opened sound as an AudioBuffer, for players of your own. It is kept in memory until `sound.buffer(name, false)`.

### Sound in a space: `FuseSpace`, in `dist/fuse-space.js`
New in 0.10.0. A file of its own (`import FuseSpace from 'fuse-engine/space'`). Without it, sounds with a place go from ear to ear and fade with distance. With it, they come from in front, behind and above, walls muffle them, rooms ring, and things going by change pitch. Nothing else about `FuseEngine.sound` changes, and `sound.update()` once a frame does the work.

    const space = FuseSpace.create({ sound, engine, most: 8 });
    space.zone('cave', { node: 'Cave', seconds: 3, tone: 2500, level: 0.6, edge: 2 });
    sound.add('car', 'car.ogg', { loop: true, range: 60, space: { doppler: 1, curve: 'natural' } });
    sound.play('car', { node: 'Car' }); sound.play('voice', { node: 'Guard', space: { hrtf: true } });

`create({ sound, engine, ear, turn, most: 8, rays: 4, walls, wall: { quieter: 0.35, tone: 700 }, speed: 343 })` also takes any of the settings below, for every sound that does not say. Each sound can have its own in `space`, in `add` or in `play`.

| Setting | |
|---|---|
| `hrtf` | `true` works out what each ear would hear (HRTF), which is what tells front from behind. It is meant for headphones. Left out, it is simple panning. `most` is how many may have it at once: the loudest get it, and changing over is a short blend. Firefox takes a moment to fetch what HRTF needs, and sounds are panned until then: `await space.ready()` while loading avoids it |
| `curve` | How it fades: `'smooth'` (as before), `'linear'`, `'natural'` (half as loud at twice as far), a function of `(distance, inner, range)`, or `[[distance, loudness], ...]` |
| `inner` | It is full up to here. A quarter of the range or a metre, whichever is less, unless you say |
| `cone` | `{ facing, inner, outer, outside: 0.2 }` for a sound that faces a way. `inner` and `outer` are whole angles in radians. Without `facing` it is the way its node faces, +z |
| `walls` | `false` for one that goes through them |
| `wet` | How much of it rings in rooms: 1 unless you say |
| `doppler` | 0 unless you say, and 1 is as in life. Not for streamed sounds or notes |

- **Walls** are found with `engine.ray`, `rays` lines a frame shared among the sounds, so 32 sounds take eight frames to go round once. A sound is looked for once as it starts, so a shot behind a wall is right from its first moment. Its own node and the ear's are not in the way. Or give a function, `walls: (from, to) => 0 to 1`, for example one that asks your game's physics. `wall` is how loud and how dull a sound is right behind one. Sound does not go round corners or through doors by itself.
- **`zone(name, { node, or min and max, or centre and radius, seconds, tone, level, edge, to })`** is a room that rings while the ear is in it, coming in over `edge` metres from its walls. A node is taken as the upright box round it, seen or hidden, and goes where the node goes. The ring is made on the spot. It is heard in the group `to`, `'effects'` unless you say, and is itself the group `room NAME`. `null` takes a room away. Where two meet they share.
- **`ear(node, { turn })`** hears from a node, such as the hero, in place of the camera; `null` goes back. `turn: 'camera'` keeps left and right as they are on the screen, and `'node'` takes them from the node, which looks along +z.
- **A flat camera** (orthographic) works too: how far off it stands does not count, and the edge of the screen is all the way to one side.
- `stats()` gives `{ hrtf, rays, rooms }`, and `dispose()` goes back to simple panning. Sounds that were playing before `create` stay as they were until they are played again.

On a Raspberry Pi 5, 32 moving sounds take 0.2 to 0.4 ms of each frame on the page. The browser's own sound work is about 9% of one core for simple panning, 21% with 8 on HRTF, 31 to 36% with walls and a room as well, and 43 to 52% with all 32 on HRTF, so keep `most` low on phones.

### Land and whole worlds: `FuseTerrain`, in `dist/fuse-terrain.js`

A file of its own (`import FuseTerrain from 'fuse-engine/terrain'`), with no page and no graphics card in it. It makes land from a seed, all the way round a ball or over a flat rectangle, with seas, mountains and colours by height, slope and latitude.

    const world = FuseTerrain.create({ preset: 'earth', seed: 4, sea: 0.6 }, { round: true, radius: 200 });
    const land = world.build({ detail: 64 }), sea = world.water({ detail: 64 });
    engine.addMesh({ positions: land.positions, normals: land.normals, colours: land.colours, indices: land.indices });

- **The recipe:** `preset` is `earth`, `desert`, `ice`, `moon` or `lava`. `seed` is a whole number. `sea` is the share that is under water, 0 to 0.95. `relief` is how far the highest land is above the sea and `feature` how wide the largest shapes are, both as a share of the radius (or of half the longer side). `island: true` sinks the edges of flat land. `colours` is nine screen colours, named in `FuseTerrain.NAMES`. What is left out comes from the preset. `settings(recipe)` gives the whole of it, with wrong numbers put right, and `LIMITS` the least and most of each.
- **The shape:** `{ round: true, radius, centre }`, or `{ half: [across, along], centre, up: [axis, sign] }`. `up` is the way flat land faces, `[1, 1]` for up. `across` and `along` are the next two axes round from it, so z and then x.
- **`height(x, y, z, fine)`** is metres above the sea at the place under a point, or above the middling ground of a dry world. `fine` leaves out what is smaller than that many metres.
- **`build({ detail })`** gives `{ positions, normals, colours, indices, heights, low, high }`, one joined mesh. `detail` is the squares along each of the six sides of a ball, or along the longer side of flat land. More detail sharpens the land and does not move it. Colours are light, not screen colours.
- **`water({ detail })`** gives the sea in the same way, or null when it is dry. `glows` says it is lava. The sea lies exactly on the radius or on the plane.

The optional source module `terrain/edits.mjs` adds height and paint strokes. Import its `create` when loading an edited recipe. Use the same module in workers, as the supplied patch and scatter workers do.

    import { create, applyDabs } from './terrain/edits.mjs';
    const shape = { round: true, radius: 100 };
    const edits = applyDabs({}, shape, [
      { point: [0, 100, 0], radius: 10, height: 2 },
      { point: [0, 100, 0], radius: 8, colour: [.1, .6, .2], opacity: .8 }
    ]);
    const hill = create({ seed: 4, edits }, shape);

Pass the previous edit map to keep earlier strokes. A dab uses local metres, including the shape centre. Use negative height to lower ground or three linear RGB values from 0 to 1 to paint. Opacity defaults to 1. With `erase: true`, the height or colour field selects the channel to erase. Each dab may reach half a radius or a quarter of the longer side. A face has 512 cells across, grouped in tiles of eight. Small marks need enough mesh detail to appear. Edits stay fixed when the seed changes. Keep maps immutable and save them with the recipe. The decoder accepts at most 2 MiB of tile keys and encoded samples per world.

For collision on a large surface, the fourth argument to `shapes.mesh(positions, indices, scale, { precise: true })` keeps double precision for the points and the boxes used for hit tests. This costs more memory. Keep the points close to their patch origin and put the body at that origin.

For a large world, choose patches in the same coordinate system as the recipe. With a perspective camera, use the height of the viewport in pixels divided by twice the tangent of half the vertical field of view in radians.

    const pixels = height / (2 * Math.tan(fovY / 2));
    const selection = world.patches({ eye, pixels, limit: 64 });
    const meshes = selection.draw.map(tile => world.patch(tile, { water: true }));

- Pass the last selection’s `split` array as `previous` to reduce changes close to a boundary. The limit counts land patches, from one for a plane or six for a sphere up to 128. Allow room for water separately.
- For asynchronous loading, supply `ready(tile)`. Missing children go in `pending`. The parent stays in `draw` until the four children are ready. Load the root patches first.
- Each patch has 33 by 33 ground points. Add `origin` to its positions or place the mesh at that offset. Use the same offset for its optional `water` mesh. The extra triangles at the rim hide joins between levels of detail. Use `skirt: false` for collision geometry without the rim or sea.
- In a source checkout, `terrain/stream.mjs` provides `patchPool()` for sharing two module workers and `patchStream(world, changed, failed, pool)` for a single world. Call `view({ eye, pixels, limit })` when the camera moves or `changed` runs. Keep the last surface if `draw` is empty. For a gradual change, call `advance(previousDraw, draw, limit)` each frame, keeping its result as the next `previousDraw` until it returns the target array itself. Call `close()` on each stream when leaving the scene.
- In a source checkout, `scatterPool()` from `terrain/stream.mjs` shares a worker among worlds. Call `const layer = pool.register(world, density, show, fail)` and send `layer.view([point])` with a point near the ground in local coordinates. An array of points keeps several neighbourhoods visible. Call `layer.close()` when the world goes away. The last layer closes the worker.
- `show({ tree, grass, rock })` receives three arrays of local matrices. For each non-empty array, call `engine.setCopies(node, { matrices })` on a child with its base at the origin and its top along positive Y. Hide the node when its array is empty. You supply the meshes. Changing density from 1 towards 0 thins out the same places. To change it, close the layer and register another.
- For generation without a worker, `world.scatter(face, x, y, density)` returns the places at `world.scatterLevel`. Use `scatterCopies(places)` for matrices. Neither the camera nor the level of detail of the ground changes a place. These are visual copies and add no collision bodies.

The same recipe is the same land in every browser and every version, so a game can keep the recipe and not the mesh. A ball of 24,578 points takes about 0.1 s on a Raspberry Pi 5.

### Gravity on round worlds

Give a solid static body a `pull` to draw loose objects and ordinary walking characters towards its centre. The shape still determines where they land. A sphere gives a smooth surface. Use `shapes.mesh(land.positions, land.indices)` from Fuse Terrain for hills and craters.

    const P = FuseEngine.physics, scene = P.createWorld();
    P.addBody(scene, { id: 'planet', shape: P.shapes.sphere(25), pull: { r: 25, g: 1 } });
    P.addBody(scene, { id: 'walker', kind: 'character', shape: P.shapes.capsule(.3, 1.8), p: [0, 25.9, 0] });
    const view = P.controller(scene, 'walker', { yaw: 0 });
    P.advance(scene, seconds, { each: () => view.step({ y: 1 }) });
    engine.setCamera(view.camera(seconds));

- `r` is the radius in metres. `reach` is the distance above that radius where the pull ends. It defaults to one radius. `c` is an optional centre in metres along the body's own axes, relative to the collider centre.
- `g` multiplies the strength of scene gravity. It defaults to 1. In a zero-gravity scene the reference is 9.81 m/s². Try 0.35 for a moon, where the same jump takes you higher. Zero switches the pull off.
- `P.gravityAt(scene, [x, y, z])` returns an acceleration vector before the body's gravity scale. The closest surface in range wins, with the first added winning ties. Outside all fields the scene's gravity applies. At the exact centre the source has no direction and is ignored.
- Movement and facing use the walker's local ground plane. Velocities, forces and impulses use scene axes. The controller returns an `up` vector on a planet. Keep it with the position and target so the view follows the walker at the poles and during a jump between worlds.
- This applies to the built-in physics controller. The optional Fuse Character moves and water behaviour are separate.

### Things made of several shapes, damping, and changing kind
New in 0.10.0. These belong to `FuseEngine.physics`. The rest of it is under Game physics in the README.

**`shapes.parts([{ shape, p }])`** is one body of several boxes, balls and capsules, for things that fall and are not one plain shape, such as a table or a car. `p` is where the middle of each is, from the thing's own middle. All of them lie the way the body does, so a part cannot be turned on its own.

    const P = FuseEngine.physics, { box, parts } = P.shapes;
    const table = parts([
      { shape: box(1.6, .1, 1), p: [0, .75, 0] },
      ...[-.7, .7].flatMap(x => [-.4, .4].map(z => ({ shape: box(.1, .7, .1), p: [x, .35, z] })))
    ]);
    P.addBody(world, { id: 'table', kind: 'dynamic', shape: table, offset: table.middle, mass: 20, p: [0, 1, 0], damping: [.05, .4] });

- **Always give `offset: shape.middle`.** `middle` is where the weight is, worked out from the size of each part, and the body turns about it. `placeOf` still says where the thing's own middle is.
- `spread` is how hard it is to turn about each of its own axes, for one kilogram. `reach` is how far the furthest part goes from `middle`. A box cut in two weighs, turns and falls as the whole box does. The weight is taken to be even about the three axes, so a very lopsided shape, such as an L, tumbles nearly right and not exactly.
- Parts may touch and overlap. Where they overlap the weight counts twice.
- Rays, `sweep()` and `overlaps()` find each part, and go between them. What stands inside a part touches it, and what stands in a gap does not.
- A body of parts may be still, falling, carried or a trigger. It cannot be a character or a one-way platform, and a one-way platform is solid to it from both sides. It cannot be what is slid along in `sweep()`. Every part costs about as much as a body when things touch, so use a few. At most eight touches are kept for each direction: the four that hold it up best, and up to four more that have sunk in a little, so it settles and does not rock. A thing with more feet than that stands on some of them at a time, and they may change as it is loaded.

**`damping: [move, turn]`** in `addBody` is how fast a falling body slows down by itself, as a share of its speed for each second. It is `[.01, .3]` if you say nothing. `[0, 0]` never slows, and `[2, 4]` is like moving through water. It works between touches, beside `friction`, which works where things rub. Both are 0 or more. `body.damping` can be changed at any time.

**`near`** in `addBody` is how far off, in metres, a body starts to meet things. Left out, it grows with the body's speed, so nothing fast is missed. Give a small number, such as `.02`, to a carried body your game steps about by itself, so it does not ram what it only stepped past. A small number on something fast lets it go through thin things.

**`moveTo(world, id, place, { jump })`** carries a `'kinematic'` body there over the next step, and that counts as real speed, so it pushes what it meets. With `jump: 1`, a move of more than 1 metre puts it there at once with no speed, and nothing is flung. Without `jump` every move is carried, however long.

**`setKind(world, id, kind)`** changes how a body is moved: `'static'` stands still, `'dynamic'` falls and `'kinematic'` is carried with `moveTo()`. The body stays where it is and keeps its shape, mass and name. It starts from rest, and whatever lay on it wakes up. It gives `false` when there is no such body. A mesh can be carried but cannot fall, and a character cannot change.

`snapshot()` and `restore()` bring all of this back.

### Moves for characters: `FuseCharacter`, in `dist/fuse-character.js`

A file of its own (`import FuseCharacter from 'fuse-engine/character'`), so pages without it load nothing more. It gives a character in the game physics the moves of the player in Fuse Quest.

    const { physics } = FuseEngine, world = physics.createWorld();
    physics.addBody(world, { id: 'me', kind: 'character', shape: physics.shapes.capsule(0.3, 1.7), p: [0, 0.85, 0] });
    const hero = FuseCharacter.create(physics, world, 'me', { preset: 'parkour', height: 1.7 });
    const view = physics.controller(world, 'me'), keys = FuseCharacter.controls(canvas, { touch: false });
    physics.advance(world, seconds, { each: dt => hero.step({ ...keys.read(), heading: view.yaw }, dt) });
    engine.setCamera(view.camera(seconds));

| Move | How it is asked for | Its numbers (for a character 0.86 m tall) |
| --- | --- | --- |
| `walk` | `x`, `y` | `speed` 1.56, `slow` 0.585 at the lightest lean, `grip` |
| `run` | `sprint` while moving | `speed` 2.652 |
| `step` | walking into something low | `height` 0.55; feet that just miss a ledge in the air catch it by as much |
| `jump` | `jump`, from the ground or the water | `speed` 6.3 (0.90 m high), `hold` 0.12 s (held: 1.66 m), `carry` 0.35, `fade` |
| `vault` | `climb`, or running at it (`auto`) | `low` 0.2, `high` 1.05, `deep` 0.8, `tuck` 0.55, `reach` 1.1, `time` 0.82 s |
| `mantle` | `climb` | `low` 0.3, `high` 1.8, `reach` 1.1, `time` 1.05 s |
| `roll` | `roll` | `time` 1.167 s, `height` 0.56 while it lasts |
| `slide` | `roll` while running | `time` 1.533 s, `height` 0.56 |
| `landRoll` | `roll` just before landing | `drop` 1.6, `window` 0.4 s, `time` 1.8 s, `height` |
| `wallRun` | in the air with `sprint`, along an upright wall at its side | `time` 0.9 s, `speed` 2.652, `rise` 0.8, `reach` 0.25, `kick` 3 when it jumps off |
| `hang` | coming down past a ledge while facing it | `grip` 0.88 above the feet, `catch` 0.25 either way, `reach` 0.4, `time` 1.05 s to pull up |
| `shimmy` | leaning to a side while it hangs | `speed` 0.5 |
| `doubleJump` | `jump` again in the air, once | `speed` 5.5 (0.69 m more), `time` 0.45 s for the picture |
| `swim` | water deeper than `deep` | `deep` 1.02, `blend` 0.2, `speed` 0.62 and `wade` 0.42 of the pace on land |

`fall` holds the pull (22) and the fastest fall (18). It has its own pull, whatever the world's is. The player in Fuse Quest does not have the wall run, the ledge hang, the shimmy or the double jump: those are new.

- **Sets of moves.** `preset: 'parkour'` has them all but `doubleJump`, which changes how far apart a level can put things: switch it on with `{ doubleJump: true }`. `'walk'`, called Walk and run, has run, step, jump and swim. `height` makes the lengths, speeds and pulls fit a character of that size; times stay. Then your own: `{ preset: 'walk', vault: true, jump: { speed: 8 }, step: false }`. `FuseCharacter.settings(how)` gives every number, and `hero.change({ slide: false })` changes some while it plays.
- **Each step.** `hero.step({ x, y, sprint, jump, roll, climb, cancel, heading, walk, face }, dt)` comes before each physics step and returns what happened: `{ type: 'start' | 'end', move, how, over, done }` and `{ type: 'land', drop, speed }`. `done` is false for one that turned back. Use it in place of `controller().step()`; the controller's camera still works.
- **What it is doing.** `hero.now` is `{ move, how, time, long, progress, facing, grounded, speed, rise, swim, landed, drop }`. `move` is also `stand` or `fall`. `how` is `step-over` or `tucked` for a vault, `left` or `right` for a wall run (the side the wall is on) and a shimmy (the way it goes), `pull-up` for a mantle from a ledge, and `wade` for walking in water. `landed` is how many seconds ago it came down and `drop` how far that was. Play your own clip at `progress`: the file has no pictures or clips. `hero.ahead()` says `'vault'` or `'mantle'` when there is one in front, for a prompt. `hero.face(angle)` turns it at once, and `hero.reset()` forgets what it was doing.
- **What can be climbed.** Anything still with a flat top and an upright face: boxes and exact meshes. Things that fall and things on the move are not. `avoid: 'glass'` leaves out a layer. A vault needs the far side to be level with the near one, and `room` (1.3) of clear height all the way. The whole way is checked before it sets off. `roll` or `cancel` early on goes back, and so does a way that shuts.
- **On a ledge.** It hangs until it is told something: `jump` or `climb`, pressed afresh, pulls it up if there is room to stand; `roll` or `cancel` lets go; `jump` with the stick away from the wall leaps off. It goes along a ledge as far as both hands have something to hold, and not round corners. Ledges and walls to run along have to be still, as for vaults, and `avoid` counts here too.
- **Along a wall.** It lasts as long as `sprint` and the stick are held along the wall, `time` at most, and once for each wall until it has been on the ground. `jump` throws it off, which can take it to a wall on the other side.
- **Water** is a box trigger with `layer: 'water'`. The floor under it is the bed.
- **Low.** A roll or a slide makes the body shorter, so it goes under things. Where there is no room to stand up it stays down and creeps. For a slide that is only for show, as in Fuse Quest, give `height` the character's own.
- **Going back.** What it remembers is on the body, so `physics.snapshot()` holds it, in the middle of a vault too.

`FuseCharacter.controls(element, { keys, pad, dead, lean, touch })` listens for WASD or the arrows, Shift, Space, C to roll and R to climb, and for a gamepad: the left stick, which runs when it is pushed all the way, A, B and RB. `touch: true` draws a stick and three buttons. `press(name, on)` and `stick(x, y)` are for buttons of your own. The element has to be able to take the keyboard: `tabIndex = 0`. Any other input will do, as `step()` only wants the values.

### Controls and samples
`FuseEngine.controls(engine, element?, { turntable, wheel: true | false | 'ctrl' })` adds mouse, touch and keyboard control. It returns `{ turntable, view(name), state, dispose() }`; `turntable` is in radians a
second and names are front, back, left, right, top and bottom. `FuseEngine.samples` lists the built-in models, `await FuseEngine.sample(name)` makes one, and
`FuseEngine.addSample(key, title, make)` adds another. `FuseEngine.shapes` has the small mesh builders they use.

### Flying
`FuseEngine.flight(engine, element?, options?)` flies the camera through the scene. Use it in place of `controls`, not beside it: call `dispose()` on the controls first.
A click, a steering key or `start()` sets off. W, S, A, D or the arrow keys steer, W and Up lift the nose, Shift goes faster, C slower, and Escape or leaving the view stops. The mouse is a stick: the further it is from the middle of the view, the harder the turn. The first gamepad works too: left stick, triggers for faster, B for slower.
Keys are eased, so a tap is a nudge. Far from the model the camera turns itself back, and it does not go below the floor. It does not steer round walls, and it does not answer to touch.
Options: `speed` (metres a second), `turn` (radians a second, 1.3), `reach` (how far from the middle before it turns back), `floor` (`(x, z) => height` for ground that is not flat, or `false`), `gap` (the least height above it), `lean: false`, `invert: true` (up and down swapped), `mouse: false`, `gamepad: false`, `onChange(flying)`.
It returns `{ state, flying, start(), stop(), dispose() }`. People who ask their device for less motion get no lean and no widening of the view.

### Helpers for scenes people walk about in
These draw nothing and need no engine.

`FuseEngine.floors()` keeps other people on the right storey of a building. `add(id, { near(x, z), floorAt(x, z, y), shows?(x, z, y), levels?(x, z) })` and `remove(id)` look after the buildings; `at(x, z, y)` is the floor under those feet or `null`; `shows(x, z, y)` says whether somebody there can be seen;
`send(y, ground)` is the height worth sending, or `undefined` for somebody on the ground; `stand(was, sent, floor, seconds)` is where the feet go this frame: locked to a floor when they are close to it, eased up a lift or a stair, and set down at once after a big jump.
When two devices do not quite agree on the height of a building, send the storey as well. Give the building `levels(x, z)`, the heights of its storeys from the bottom. `level(x, z, y)` is the number of the storey somebody is standing on, or `undefined` on the stairs, in a lift or outside. The other end calls `put(last, x, z, height, storey)`, where `last` is what it gave for that person before, and passes the `height` and `floor` it returns to `stand()`. `examples/floors.html` shows both ends.

`FuseEngine.record(work, { scale: 1024 })` and `FuseEngine.replay(bytes, work, { check: 16, tolerance })` save working out the same numbers on every visit, such as the height of the ground under thousands of plants. `work` takes numbers and gives one number, kept to 1/`scale`. Ask the recorder every question once and keep its `bytes()`. Later, ask `replay` the same questions in the same order.
It checks the questions every 64 answers and works out one answer in 16 afresh. If anything differs it uses `work` from there on. Finish with `done()`: `false` means some answers may have been wrong, `why` says how, and the work should be done again from the start.

    const plant = ask => spots.map(([x, z]) => [x, ask(x, z), z]);
    const tape = FuseEngine.replay(bytes, groundHeight);
    let plants = plant(tape.ask);
    if (!tape.done()) plants = plant(groundHeight);

`FuseEngine.ladder({ steps: 3, slow: 22, wait: 90 })` decides when to leave work out of your own drawing. Call `frame(ms)` once a frame; it returns the step, from 0 up to `steps`, and goes up one each time a run of `wait` frames has averaged more than `slow` milliseconds (a single frame counts as 60 at most). It never comes back down by itself, so nothing flickers; `reset()` starts again.

### Helpers for scenes built while somebody is in them
These need no engine either, apart from `inView`. Each has a small page in `examples/`.

`FuseEngine.share({ ms: 7, turns: 2 })` is one time limit a frame for every job that builds a piece at a time. Call `frame()` once a frame. Then each job calls `run(id, work, want)`: `work(ms)` is called if there is time left, and timed. Or call `ask(id, want)`, which gives the milliseconds the job may take or 0 for not now, and `spent(ms)` afterwards. A job turned away `turns` frames running goes ahead of the others, whatever order they ask in. The limit is checked before a job starts, so one long job can still go over it.

`FuseEngine.pace({ ms: 700 })` gathers up changes. `mark()` says something has changed, and `due(far)` is true when it is time to do the work again: at once when `far` is false, every `ms` when it is true. `clear()` makes it due now.

`FuseEngine.hold({ frames: 3, ms: 100, turn: 0.055, move: 1.5, lens: 0.05 })` keeps a sorted list of what is in view for a few frames. `keep(camera)` is true while the last list will still do. When it is false, make a new one, with wider edges than the view: `engine.inView(0.15)`. `turn` is in radians and `move` in metres, so allow more of it from further off. Call `clear()` when the things in the list change.

    const see = () => { const inView = engine.inView(.15); return things.filter(t => inView(t.min, t.max)).sort(byDistance); };
    if (!hold.keep(engine.getCamera())) list = see();

`FuseEngine.shaders(gl)` builds shaders of your own in the background, on any WebGL2 context. `add(name, vertex, fragment, { rehearse })` starts one. `ready(name)` says whether it can be used without a wait, so leave the effect out until it can. `take(name)` hands the program over, and waits if it must. `await all()` waits for the lot (one at a time in Firefox, where asking `ready(name)` moves that one to the front), `failed` lists any that did not compile, and `dispose()` puts away what was not taken.
`rehearse` draws it once out of sight, as some drivers build a finished program again on its first draw. `true` means one plain colour target. For anything else say what it will draw into: `{ colours: [gl.RGBA8, gl.RGBA16F], depth: gl.DEPTH_COMPONENT24, attributes: { aJoints: { size: 4, type: gl.UNSIGNED_BYTE, integer: true } } }`; `colours: []` is depth alone. Everything it touches on the context is put back. Where the browser cannot say when a shader is finished there is no rehearsal.

`FuseEngine.heights(work, { step: 0.25, key, most: 200000, check: 64 })` remembers the height of the ground on a grid, and reads heights worked out before. `corner(i, j)` is `work(i * step, j * step)` to the last digit, `at(x, z)` is anywhere in between, and `bytes()` is a file of everything asked so far. Later, `offer(bytes)` takes that file and is true if it is in use.
`key` must name everything the heights depend on. A file for another key, a damaged one, or one where any of about 64 heights worked out afresh differs at all is left alone, and every height is worked out as before; `why` says which. It is a check against mistakes, not against somebody who means harm. Unlike `replay` it can be asked in any order. Call `clear(newKey)` when the ground is edited.

### `engine.toBlob(picture, type?, quality?)`, `engine.dispose()`
`dispose()` frees everything on the graphics card. Call `load()` again instead if you only want another model.

### Procedural plants

`FuseEngine.grass.ribbons(mesh, count, heightScale = 1, widthScale = 1, splay = 0)` returns a new indexed mesh and a Float32Array called `shape`. Supply the grass cards first, four vertices per blade ordered from the two roots to the opposite upper corners. Triangles use 012 and 023. Leave flower geometry after the last card. The third triangle adds a point. Splay is a fraction of the scaled height.

In Preview and Stylised, give the rigid mesh normals and a float VEC4 attribute named `_FUSE_GRASS` containing the shape records. Use a separate primitive for folding layers. Set `world.grassTime` to elapsed seconds to animate wind and respond to the surface relief map. Hold the time to pause wind or omit it to restore the still mesh. The shadow pass uses the same displacement.

Each shape record contains the local root X and Z, scaled height in metres and 128 plus the fraction up the blade. Other vertices have zero records. In a custom WebGL2 vertex shader include `FuseEngine.grass.vertex` and add the displacement returned by `bendBlade(worldRoot, fraction, height, seconds, pushXZ, pressure)` to the world position. Supply the same time and contact field to the shadow pass. A zero fraction keeps both feet planted. This helper does not install a shader or allocate a texture.

`FuseEngine.plants.plantParts({form: "mushroom", seed: 47, variant: 2, height: 4})` returns local mesh parts with an indexed face list `f`, metre coordinates `v` and a palette `slot`. Y points up. Forms include `mushroom` and `flower`. Choose variant 0 to 4, spread, lean, segments (5 to 64) and spots (0 to 48). The palette belongs to the game. Slots 0 to 4 colour caps, 5 is the stalk and spots, and 6 is the gills or petals.

`plantPair(grow, treeRecipe, plantRecipe)` accepts an existing tree grower returning a recipe with height and seed. It returns the original tree and an alternate sharing its height and seed unless overridden. Bake both at the same root. Call `plantTransition(progress)` for a pair of eased growth weights from 0 to 1. Scale about the root, or move a globe layer radially. Reverse progress to return. Collision and save IDs can stay attached to the root.
