# Fuse Engine

A small 3D engine for web pages. It opens a model (GLB, glTF, OBJ, STL, or a place saved from Roblox Studio) and draws it in five ways, from bare lines to a path traced picture. It is one script with no dependencies, and it makes no outside requests by itself.

Fuse Engine grew out of quest.js, the WebGL2 engine of [Fuse Quest](https://talkfuse.com/quest/), the game on TalkFuse. It is made by [AceMedia](https://acemedia.ninja). Site, live demo and embed builder: **https://fuse.acemedia.ninja**

## Character wardrobe

[Make a character](https://fuse.acemedia.ninja/wardrobe/) or download the [optional wardrobe pack](https://fuse.acemedia.ninja/wardrobe/fuse-wardrobe-1.zip) with editable Blender parts. The [example](examples/wardrobe/) shows how to build a rigged GLB from a preset. The character artwork has its own [game credit terms](examples/wardrobe/ART.txt).

## Put a model on your page

    <script defer src="dist/fuse-viewer.js"></script>
    <fuse-viewer src="chair.glb" turn style="height:420px"></fuse-viewer>

`fuse-viewer.js` is the library and the `<fuse-viewer>` element in one file. Attributes: `src`, `sample` (a built-in model when there is no `src`), `mode` (`preview`, `rendered`, `wireframe`, `solid`, `stylised`), `turn`, `buttons="off"`, `world` (`studio`, `sky`, `sunset`, `kitchen`, `clouds`), `background` (six hex digits, or `world` to show the surroundings, or `none`), `floor="off"` and `alt`. It fires `fuse-load` and `fuse-error`, and the engine is at `element.engine`. Nothing is fetched or compiled until the viewer is near the screen.

A model on another website must be served with an `Access-Control-Allow-Origin` header that allows your page.

To get the files, run `npm install fuse-engine` and copy `node_modules/fuse-engine/dist/fuse-viewer.js` to your site, or take the zip from the [download page](https://fuse.acemedia.ninja/download/). The site also gives a pinned copy on a CDN with an integrity value, so you do not have to host the file. Where scripts are not allowed, use the page in an iframe: `dist/embed.html#model=https://example.com/chair.glb&turn=1`.

## What is here

- `dist/fuse-viewer.js`: the one-tag embed. `dist/fuse-engine.js`: the library alone as a plain script (`FuseEngine`). `dist/fuse-engine.mjs`: the same as a module.
- `dist/embed.html`: one model, for an iframe. `node build.mjs` also writes `dist/viewer.html` (the full viewer) and `dist/compare.html` (two looks side by side); those two hold the big samples, so they are built, not committed.
- `API.md`: every call. `src/` is the library, `embed/` the element, `viewer/` the pages.
- `node build.mjs` rebuilds `dist/`. It needs Node and nothing else.

New in 0.3, all in Rendered: fog, smoke and fire; cut-outs and shadow catchers; light passes; cloth (sheen); a sky only the camera sees. They are only compiled for a scene that uses them.

New in 0.6: a painted cloudscape (`world="clouds"`), flying the camera through a model (`FuseEngine.flight`), a live view that gives up resolution only when frames run long (`steady`), and two helpers for scenes people walk about in, `FuseEngine.floors` and `FuseEngine.record` with `FuseEngine.replay`. They grew out of work on Fuse Quest. `examples/fly.html` shows the first three together.

New in 0.7, for bigger scenes: a large model is drawn in parts and the parts out of view are left out, `engine.prepare()` gets modes ready before they are first used, and there are helpers for sharing out building work (`share`), doing less from far away (`pace`, `hold`, `farShadows`), building your own shaders ahead of time (`shaders`) and ready-made ground heights (`heights`). `examples/` has a page for each. `node test/bench7.mjs` measures them beside an older build.

Newer than 0.7, for editors: change a loaded model without opening it again (`updateMesh`, `setTransform`, `setVisible`), find what is under the pointer (`pick`, `project`, `unproject`), and lay lines, points and handles over the live view (`engine.overlay`). See "Editing a loaded model" in `API.md`.

New in 0.10, for building: start from an empty scene (`engine.clear()`) and add, change, move and remove nodes, meshes, materials and pictures while it is open (`addNode`, `addMesh`, `addMaterial`, `setParent`, `removeNode`, `append`), draw outlines round what is selected, rings, joined lines and handles that keep their size (`engine.overlay`), and hang labels, pictures and health bars in the scene (`engine.sprites`). See "Building a scene while it is open", "Lines and handles" and "Labels, pictures and bars" in `API.md`. Physics and sound are further down this page.

Also new in 0.10: particles (`engine.particles`: fire, smoke, sparks, dust, rain, snow and your own), bloom and colour grading (`engine.setLook`, all off until asked for), and whole poses at once (`setPose`, `setTransforms`, `addSkin`), bent by the graphics card. Rendered shows a pose exactly once it stops moving, and Preview until then. See "Posing characters", "Particles" and "Bloom and colour" in `API.md`.

And flat games, new in 0.10: sprites from sheets with moving pictures (`engine.scene2d`), layers that slide at their own pace, maps of tiles (`FuseEngine.tilemap`), a camera that follows and keeps pixel art sharp (`FuseEngine.camera2d`), and physics for running, jumping and walking about (`FuseEngine.physics2d`). It is not a separate mode. Sprites and tiles stand in the same world as models, so a game can be flat, solid or somewhere between. See "Flat games" in `API.md`.

    await engine.clear();
    const box = engine.addMesh({ ...FuseEngine.shapes.cube(0, 0, 0, 1, 1, 1), material: engine.addMaterial({ colour: [0.8, 0.3, 0.1] }) });
    engine.addNode({ name: 'Box', mesh: box, translation: [0, 1, 0] });
    engine.overlay.set('selected', { outline: 'Box', colour: [1, 0.45, 0, 1], width: 2 });
    engine.sprites.set('name', { text: 'My box', node: 'Box', position: [0, 1, 0], anchor: [0.5, 0] });

## The name

"Fuse.js" is a widely used JavaScript search library, and it uses the names `fuse.js` and `Fuse`. So nothing here is called that: the global is `FuseEngine`, the element is `fuse-viewer` and the files are `fuse-engine` and `fuse-viewer`.

## Use the library

    <canvas id="c"></canvas><script src="fuse-engine.js"></script>
    <script>(async () => {
      const engine = await FuseEngine.create(document.getElementById('c'));
      await engine.load('model.glb'); engine.setMode('preview'); FuseEngine.controls(engine); engine.start();
    })();</script>

If you bundle your own code, `npm install fuse-engine` and import it. The page needs a `<canvas id="c">`:

    import FuseEngine from 'fuse-engine';

    const engine = await FuseEngine.create(document.getElementById('c'));
    await engine.load('model.glb');
    engine.setMode('preview');
    FuseEngine.controls(engine);
    engine.start();

For the tag in a bundle, `import 'fuse-engine/viewer'` once and write `<fuse-viewer>` in the page. That needs 0.6.1 or newer.

The small viewer takes its settings after the `#`: `embed.html#model=chair.glb&turn=1`. Also `sample`, `mode`, `buttons=0`, `floor=0`, `world` and `back` (a colour such as `2b2d31`).

## Game physics

`FuseEngine.physics` moves a small world of solid things and tells you what met what. New in 0.10.0. It draws nothing, and needs no page and no engine, so a game can be tested in Node. Metres, seconds, kilograms and radians, with Y up. A turn is `[x, y, z, w]`.

    const { createWorld, addNode, controller, advance, show } = FuseEngine.physics;
    const world = createWorld();
    addNode(world, engine, 'Ground', { shape: 'mesh' });              // still, from its own triangles
    addNode(world, engine, 'Crate', { kind: 'dynamic', mass: 5 });    // falls and tumbles, as a box that fits it
    addNode(world, engine, 'Coin', { trigger: true });                // passed through, but told of
    addNode(world, engine, 'Hero', { kind: 'character' });            // walks, as a capsule
    const hero = controller(world, 'Hero', { view: 'third' });

    function frame(seconds) {                                         // once a frame, with the time since the last
      for (const e of advance(world, seconds, { each: () => hero.step({ x, y, sprint, jump }) }))
        if (e.type === 'trigger-enter' && e.a === 'Coin') engine.setVisible('Coin', false);
      show(world, engine); engine.setCamera({ ...hero.camera(seconds), fovY: 0.9 });
    }

**Worlds.** `createWorld({ gravity: [0, -9.81, 0], apart, stay })`. `apart` is pairs of layers that pass through each other, as `{ 'ghost|wall': true }` with the two names in alphabetical order. `stay: true` also tells, every step, of whatever is still touching.

**Planets.** Add `pull: { r: 25, g: 1 }` to a static body to walk all the way round it. See [gravity on round worlds](API.md#gravity-on-round-worlds) for the controller, reach and jumps between worlds.

**Bodies.** `addBody(world, { id, kind, shape, p, q, ... })` adds one and returns it.

- `kind`: `static` never moves, `dynamic` falls and is pushed, `kinematic` goes where you send it and carries what stands on it, `character` walks.
- `shape`: `shapes.box(x, y, z)` (whole sizes), `shapes.sphere(r)`, `shapes.capsule(r, height)` or `shapes.mesh(positions, indices?, scale?)`. A mesh is for things that do not fall, and only the front of its faces is solid. It is searched with the engine's own tree, the one Rendered uses. A character is always a capsule, and it stays upright.
- `p` and `q` are its place and turn, `offset` is from there to the middle of the shape, and `scale` is only kept for giving back: make the shape the right size.
- `mass` (1), `friction` (0.6), `bounce` (0), `gravityScale` (1), `lockMove` and `lockTurn` (`[x, y, z]`, true to hold still), `trigger`, `layer` (`'default'`).
- `character: { speed: 5, jump: 1.2, stepHeight: 0.3, maxSlope: 50 }`: metres a second, metres high, metres, and degrees. It climbs steps up to `stepHeight`, treats slopes steeper than `maxSlope` as walls, and follows the ground down again.

`fit({ positions, indices }, type, scale?)` gives a `{ shape, offset }` that goes round some geometry. `addNode(world, engine, node, options)` does that for a node of the open model, in its place; `shape` is a type or a shape of your own, `id` its name in the world, and the rest is as for `addBody`. `removeBody(world, id)` takes one away. `bodyOf(world, id)` is the body itself, with its speed `v`, and `character.grounded`, `ground` (what it stands on) and `normal`.

**Moving on.** `step(world, dt?)` does one step of a sixtieth and returns what happened. `advance(world, seconds, { each, most: 5 })` is for a frame loop: it takes as many steps of exactly a sixtieth as fit and keeps the rest for next time, so a game runs the same at any frame rate. `each` is called before every step. After a long wait it does `most` steps and drops the rest.

| Event | When | Also has |
|---|---|---|
| `collision`, `collision-end` | two solid things begin or stop touching | on `collision`: `point`, `normal` (from `a` to `b`), `speed` (how hard) |
| `trigger-enter`, `trigger-exit` | something goes into or out of a trigger. `a` is the trigger | |
| `collision-stay`, `trigger-stay` | every step in between, with `stay: true` | |

**Places.** `placeOf(world, id)` gives `{ t, r, s }`, as in a node. `setTransform(world, id, place)` puts a body somewhere at once, and `moveTo(world, id, place)` carries a kinematic one there over the next step. A place is `{ t, r }`, or `{ px, py, pz, rx, ry, rz }` with the turn in degrees (X, then Y, then Z); `transformOf` gives that kind back. `show(world, engine)` moves the nodes of everything added with `addNode`, and sends only what has moved.
`setVelocity(world, id, v, spin?)`, `applyForce(world, id, newtons)` for the next step, `applyImpulse(world, id, push, at?)` for a knock.

**Looking about.** Each gives `{ id, distance, point, normal }`, or `null`. Options: `ignore: [ids]`, `triggers: true`, and `layer` to see only what that layer meets.

- `raycast(world, from, direction, max?, options?)` is the first thing along a line.
- `sweep(world, shape, at, direction, max?, options?)` is the first thing a box, sphere or capsule would meet if it were slid along. `at` is a place or `[x, y, z]`. What it starts inside is ignored. The corners of boxes count as rounded by a millimetre.
- `overlaps(world, shape, at, options?)` lists the ids of what it would touch if it stood there.

**Characters.** `controller(world, id, options)` steers one and says where its camera goes. `view` is `third` (behind), `first` (its eyes) or `top` (from above). Options: `yaw`, `pitch`, `distance`, `speed`, `sprintSpeed` (8), `turnToFace` (true), `turnSpeed`, `aim` and `eyes` (how far up the body, 0 to 1), `nearest`, `furthest`.

- `step({ x, y, sprint, jump, walk })` before each physics step. `x` is right and `y` forwards, -1 to 1, as the camera sees it. `walk` adds a speed in the world.
- `look(across, up)` turns the view, `zoom(by)` moves it nearer or further, `setView(view, options?)` changes it.
- `camera(seconds)` gives `{ position, target }`. The third-person one comes in front of walls that are in the way.
- The front of a model is +Z. The parts are there too: `steer()`, `roomBehind()`, `setCharacterInput(world, id, { move: [x, 0, z], jump })` and `face(world, id, angle)`.

**Parkour.** `dist/fuse-character.js` is a file of its own, 13 KB compressed: run, jump, vault, mantle, roll, slide, roll out of a fall and swim, a wall run, a ledge to hang from and go along, and a double jump, each with a switch and numbers. All but the last four are those of the player in Fuse Quest. See `FuseCharacter` in `API.md`.

**Land and worlds.** `dist/fuse-terrain.js` is a file of its own, 7 KB compressed: mountains, seas and climates from a seed, all the way round a ball or over a flat rectangle. What it makes is an ordinary mesh, which the physics takes as it is. See `FuseTerrain` in `API.md`.

**Going back.** `snapshot(world)` and `restore(world, snapshot)` bring everything back exactly. The same start and the same steps give the same end, to the last digit, in the same browser. Two different browsers may differ in the last digits of a sine, so do not count on it between players.
`outline(body)` gives lines round a body for `engine.overlay.set(id, { lines })`, to see what the physics really uses.

It has no joints, ropes, wheels or cloth, and characters crouch only for the rolls and slides of `fuse-character.js`. Two hundred moving bodies in one pile take about 9 ms a step on a Raspberry Pi 5.

## Sound from a place

`FuseEngine.sound({ engine })` plays sounds that get quieter with distance and move from ear to ear. New in 0.10.0. Where there is no Web Audio, as in Node, every call still works and nothing is heard.

    const sound = FuseEngine.sound({ engine });
    sound.add('hum', 'hum.ogg').add('coin', { notes: [['square', 988, 988, 0, 0.07, 0.25], ['square', 1319, 1319, 0.07, 0.28, 0.25]] });
    sound.play('hum', { node: 'Fridge', loop: true, range: 8 });
    sound.play('coin', { at: [2, 1, 0] });
    sound.update();                                                   // once a frame

Options: `engine` (for `node`, and so the ear follows its camera), `groups` (volume groups and how loud each begins; there are always `music` and `effects`), `volume` (1), `most` (48 sounds at once), `page` (where the first tap is listened for, usually `document`) and `context` (an AudioContext of your own).

- `add(name, source, { volume }?)` names a sound. `source` is an address, a File or Blob, bytes, an AudioBuffer, or `{ notes }`, each note being `[wave, from Hz, to Hz, starts at, lasts, loudness]`. Nothing is fetched until it is wanted; `await load(...names)` gets sounds ready first, and is `false` if any would not open. `problems` says why.
- `play(name, { at, node, from, range: 20, volume, loop, rate, group })` returns `{ playing, stop(fade), volume(v), move(at) }`, or `null` if there is no sound of that name. `at` is `[x, y, z]` or a function that gives one, such as `() => physics.placeOf(world, 'Ball')?.t`. With neither `at` nor `node` it is heard everywhere. `from` is whose sound it is. A loop already going round from the same one carries on. A sound is full within a metre and gone at `range`. `rate` does not change notes.
- A loop ends when the node, or the place from `at`, is gone. A short sound finishes where it was.
- `stop({ name, from, group, fade })` stops what fits, or everything but the music. `music(name, { volume: 0.6, loop: true, seconds: 1 })` plays one piece at a time and fades the last one out; `music(null)` stops it.
- `setVolume(group, v)` with `'all'` for everything, and `mute(on)`.
- `update(camera?)` once a frame. Without an engine, give it a camera as in `setCamera`, or `{ eye, right }`.
- `pause()` and `resume()` hold everything where it is with the game.
- `waiting` is true while the browser wants a tap or a key before it will make a sound, so you can say so. The first tap on the page starts it. Loops and music asked for before then begin at that point; short sounds are let go. If taps do not reach the page, as in another frame, call `unlock()` from one.
- `playing()` lists what is sounding, and `dispose()` ends it all.

Long files are streamed, so a three minute song takes a few megabytes of memory and not seventy. Groups can lead into each other, dip under speech, echo and change together, many effects can come from one file, and important sounds keep their place when there are too many. [API.md](API.md#sound-fuseenginesound) has all of it.

`dist/fuse-synth.js` is a file of its own, for pages that want it: it plays MIDI files and small tunes written as text, with a little synth or with old handheld voices. No recordings, 10 KB compressed.

    const synth = FuseSynth.create({ sound });
    synth.play(FuseSynth.readMidi(bytes), { loop: true, voices: 'chip' });

`dist/fuse-music.js` is another, for music that follows the game: sections with an intro, a loop and an ending, layers that come in with danger, and changes that wait for the bar. 7 KB compressed. [API.md](API.md#music-that-follows-the-game-fusemusic-in-distfuse-musicjs) has it all.

    const music = FuseMusic.create({ sound }), piece = await music.open({ tempo: 120, sections });
    piece.play('calm'); piece.set('danger', 0.7); piece.go('fight', { at: 'bar' });

`dist/fuse-space.js` puts sound in a space: front and behind on headphones, walls that muffle, rooms that ring, and cars that drop in pitch as they go by. 7 KB compressed. See [API.md](API.md#sound-in-a-space-fusespace-in-distfuse-spacejs).

**Fuse Kit.** `dist/fuse-kit.js` has parts of a page that games and tools share: an editor where people lay out their monitors in 3D, and a window for each of them while a game runs. See [API.md](API.md).

    const space = FuseSpace.create({ sound, engine }); space.zone('cave', { node: 'Cave', seconds: 3 });

It pans from left to right. It does not tell in front from behind, or muffle a sound through a wall by itself.

## What each mode costs

Measured on a Windows PC with an RX 7800 XT and nothing else running, 1920x1080. "Turning" is the live view while the camera moves; 125 to 129 was the most that test page could show,
so the time on the card says more. Iced doughnut: 237,366 triangles. Knot: 260,000.

| Mode | Turning, both models | One picture on the card, doughnut / knot |
|---|---|---|
| Wireframe | 126 / 124 a second | 3.0 / 2.9 ms |
| Solid | 128 a second | 3.4 / 2.8 ms |
| Preview | 128 / 125 a second | 5.9 / 3.2 ms |
| Stylised | 128 / 125 a second | 1.5 / 1.4 ms |
| Rendered | 129 / 125 a second, coarse and grainy until it stops | see below |

Rendered, once still:

| Resolution and samples | Iced doughnut | Knot |
|---|---|---|
| 25%, 16 | 0.12 s | 0.04 s |
| 50%, 16 | 0.27 s | 0.11 s |
| 50%, 64 | 0.79 s | 0.13 s |
| 100%, 64 | 2.46 s | 0.51 s |
| 100%, 256 | 8.45 s | 1.58 s |

The doughnut costs more because light also travels under its skin.

The first time Rendered is used on a machine its shaders must be compiled. From opening the viewer on that PC, with shaders it had never seen, in seconds (two runs):

| Sample | Preview | First Rendered picture, quick version | Full version | 0.2.0, first Rendered picture |
|---|---|---|---|---|
| Iced doughnut | 0.8 to 0.9 | 2.3 to 2.6 | 3.5 to 4.2 | 6.5 to 7.6 |
| Windmill | 0.6 to 0.7 | 2.1 to 2.3 | 3.1 to 3.2 | 6.2 to 7.1 |
| Materials | 0.7 to 0.8 | 3.0 to 3.1 | 4.1 to 4.3 | not measured |
| Skateboard | 0.7 to 0.8 | 2.3 to 2.6 | 2.7 to 3.1 | not measured |

A PC that is busy compiling other things takes several times as long. Later visits are quicker.
No figures were taken on a phone.

## Tests

`node test/unit.mjs` needs no browser. `node test/run.mjs NAME...` runs cases from `test/cases.mjs` in headless Chrome (needs Playwright; on Linux it uses Playwright's own Chromium, and under WSL `GALLIUM_DRIVER=d3d12` puts it on the graphics card). `light` compares lamps with Cycles, `models` checks moving and still models written by Blender (`test/make-blender-models.py`) against where Blender puts every corner, `drop` drags files and a folder onto the viewer,
`formats` opens the same scene from every kind of file, `wait` checks what people see while Rendered gets ready, and `speed` and `cold` are only meaningful on an idle machine.
`node test/helpers.mjs` checks the clouds, flight, floors and recorded answers without a browser; `clouds`, `flying` and `steady` in `test/run.mjs` check them in one.
`node test/scenes.mjs` checks the 0.7 helpers without a browser; `culling`, `farshadows`, `shaders`, `prepare` and `scenes` in `test/run.mjs` check the rest and the example pages.
`node test/edit.mjs` checks editing, picking and the overlay's list without a browser; `editing` in `test/run.mjs` compares edited models with the same ones opened afresh, in every mode, and prints what an edit costs beside `load()`.
`node test/moving.mjs` checks what is sent when pictures slide, turn and change frame, and what a glTF animation can move, without a browser. `moving` compares moved pictures with scenes opened that way, in every mode, and prints what moving 200 things costs.
`node test/live.mjs` checks scenes built while they are open, marks and sprites without a browser; `building` compares such scenes with the same ones opened whole, in every mode, and `marks` looks for each mark and sprite where it should be. `ground` checks the grid, the backdrop and a floor that is only a shadow.
`node test/motion.mjs` checks poses, particles and the look's settings without a browser. `posing` compares meshes bent by the card with the page's own sums in every mode, `particles` looks for them in every mode, `looks` checks bloom and colour (and, with an older build at `test/old-engine.js`, that nothing changes by default), and `posecost` prints what a pose costs.
`node test/styles.mjs` checks the four looks of Stylised without a browser. `styles` counts the shades, blocks, bands and dark lines in their pictures (and, with an older build at `test/old-engine.js`, that the first look is the same in every byte, finished and live), and `stylecost` prints what each costs.
`node test/scene2d.mjs` checks sprites, layers, maps of tiles, the flat camera and flat physics without a browser. `platformer` plays a level and checks every dot of it, `mixed` puts sprites among models in every mode, `flatfx` checks flashes, dissolves, packed frames and particles between layers, `flattext` checks fonts, `flatrows` walks behind a tree from a Tiled map, `flatlight` checks lamps and shadows and prints what they cost, `lowres` checks that every dot stays square, `flatgames` plays the three examples below, and `manysprites` prints what up to 20,000 cost.

Three small games show flat things at work: `examples/flat-platformer.html`, `examples/flat-rooms.html` (seen from above, with a dark cave) and `examples/flat-in-3d.html` (flat people in a solid street). Their pictures are painted in code, and the engine does all the drawing, moving and following.
`node test/roles.mjs` and `node test/kit.mjs` check what each display is for and the shared parts of a page; `kit` works them in a browser.

`node test/displays.mjs` checks the view through each display, layouts, and windows kept to the same moment, without a browser. `displays` compares three displays with one wide picture and opens `examples/displays.html`, one road through three displays.
`node test/physics.mjs` and `node test/sound.mjs` check the game physics and the sound without a browser. `node test/synth.mjs` checks the synth and opens thousands of damaged MIDI files. `node test/music.mjs` checks when each beat, change and layer of Fuse Music falls, and `node test/space.mjs` checks distance, walls, rooms and pitch in Fuse Space. `node test/sound-browser.mjs chromium firefox` measures real sound in real browsers: clicks, loops, levels, streaming and which kinds of file open. Add `memory=FILE` to see what a long file costs. It uses the browsers that are there and never fetches one.
`node test/terrain.mjs` checks that a seed gives the land it always gave, with no holes in it and the sea where it was asked for.
`node test/character.mjs` checks each move of the character controller, and plays a small level that cannot be finished without all of them.
`fog`, `cutout`, `sorted` and `cloth` check fog, shadow catchers, light passes and sheen against sums done by hand, and `volumes` draws two pictures of them to look at.
`same` and `drift` compare finished pictures with an older build put at `test/old-engine.js`. Put Playwright where Node can find it (`npm i --no-save playwright`).

`npm run check-release` checks a release once it is out. `RELEASING.md` has the steps.

## Limits

Fog and smoke grain clears more slowly than the rest of a picture, and the smoothing does little for it. Light passes are each drawn on their own, so a full set takes several times the picture's own time.

No Draco or KTX2 files. Extension pictures are not read, only their numbers. The quick modes draw the 16 strongest lamps, four of them with shadows; Rendered takes up to 4,096. Rendered needs its shaders compiled first, in the background;
Preview, then a quick version without glass, coats, skin or lens blur, is shown until then. Moving models are shown in Preview while they play.

## Samples

The doughnuts, materials, knot and windmill are made in code. The iced doughnut is the one from our own render test (`viewer/make-doughnut.mjs`). The skateboard, theatre and flats
come from Fuse Quest and were made by the game's own tools, with no outside pictures or meshes. `viewer/make-doughnut.mjs` and `viewer/make-game-samples.mjs` are kept to show how
`iced-doughnut.js` and `game-samples.js` were written; they read files that are not in this repository.

## Credits

The code is our own. These published formulas are used: Khronos PBR Neutral tone curve (Apache 2.0); Narkowicz's filmic fit (public domain); Karis's fit for reflected
surroundings; Burley 2020, scrambled Sobol sampling; Dupuy and Benyoub 2023, visible facet sampling; Hanika 2021, smooth shadow edges; Henyey and Greenstein 1941, how fog turns light; Estevez and Kulla 2017, cloth; Chiang and others 2016, the colour of light that has been under a skin;
the meshopt compressed format, read by our own decoder. The dither pattern and pass order follow quest.js, the game's engine.

## Licence

MIT, see `LICENSE`. The sample models are part of this repository and under the same licence. The Blender add-on that renders with this engine is a separate project under the GPL: https://github.com/AceMedia/fuse-blender

## Opening a visitor's own file

    <input type="file" id="pick">
    <fuse-viewer id="v" sample="none" style="height:420px"></fuse-viewer>
    <script>pick.onchange = () => v.open(pick.files[0]);</script>

`open()` takes a `File`, a `Blob`, bytes, or a list of files (a .gltf with its .bin and pictures). The file is read in the page and is not sent anywhere.

## Roblox Studio files

`.rbxl`, `.rbxlx`, `.rbxm` and `.rbxmx` files open like any other model. The reader is our own, written from the published descriptions of the formats.

- Read: blocks, balls, cylinders and wedges, with their place, size, colour, material and transparency.
- Shown simply: unions and mesh models are drawn from the simple outline saved in the file, or as a box, because their detail is kept on Roblox's servers.
- Left out: decals and textures, terrain, characters, sounds, lighting and effects.
- Scripts are never run. Their text is not even decoded.
- Nothing is fetched from Roblox.

`examples/tiny-town.rbxlx` is a small place of our own to try (`node examples/make-tiny-town.mjs` writes it). `node test/roblox.mjs` checks the reader.

Fuse Engine is not made by, endorsed by or connected with Roblox Corporation. Open only places you made or have permission to use.

## MagicaVoxel files

`.vox` files open like any other model. The reader is our own, written from the published description of the format.

- Read: every model in the file, set in its place by the file's own tree (moves and quarter turns), with the file's palette.
- Kept: glass, glowing and metal blocks. Other material settings are read as plain colour.
- Only faces that show are drawn, and flat runs of one colour are joined, so a model is far fewer triangles than it has blocks.
- Left out: layers that are switched off are still shown, animation frames after the first are ignored, and the camera and render settings saved in the file are not used.

`examples/tiny-castle.vox` is a small castle of our own to try (`node examples/make-tiny-castle.mjs` writes it). `node test/vox.mjs` checks the reader. It has not yet been tried on a file saved by MagicaVoxel itself.

Fuse Engine is not made by or connected with the maker of MagicaVoxel.

## Blockbench files

`.bbmodel` files open like any other model. The reader is our own.

- Read: boxes and loose meshes, where they sit, the turns of pieces and of the groups they are in, and which part of a picture each face shows.
- Pictures kept inside the file are used and drawn sharp, pixel for pixel. Clear pixels are cut out. A picture that is only named, not inside the file, is used if you choose it along with the model. Nothing is fetched.
- Left out: animations, markers and other helper pieces, hidden pieces, and glow or other special picture layers.

`examples/tiny-robot.bbmodel` is a small robot of our own to try (`node examples/make-tiny-robot.mjs` writes it). `node test/blockbench.mjs` checks the reader. It has not yet been tried on a file saved by Blockbench itself, so the way round a picture sits on top and bottom faces, and turned pictures, still need checking against the program.

Fuse Engine is not made by or connected with the makers of Blockbench or of Minecraft.
