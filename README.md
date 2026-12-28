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

`node test/unit.mjs` needs no browser. `node test/run.mjs NAME...` runs cases from `test/cases.mjs` in headless Chrome (needs Playwright). `light` compares lamps with Cycles, `models` checks moving and still models written by Blender (`test/make-blender-models.py`) against where Blender puts every corner, `drop` drags files and a folder onto the viewer,
`formats` opens the same scene from every kind of file, `wait` checks what people see while Rendered gets ready, and `speed` and `cold` are only meaningful on an idle machine.
`node test/helpers.mjs` checks the clouds, flight, floors and recorded answers without a browser; `clouds`, `flying` and `steady` in `test/run.mjs` check them in one.
`node test/scenes.mjs` checks the 0.7 helpers without a browser; `culling`, `farshadows`, `shaders`, `prepare` and `scenes` in `test/run.mjs` check the rest and the example pages.
`node test/edit.mjs` checks editing, picking and the overlay's list without a browser; `editing` in `test/run.mjs` compares edited models with the same ones opened afresh, in every mode, and prints what an edit costs beside `load()`.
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
