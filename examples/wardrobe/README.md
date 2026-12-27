# Fuse Wardrobe 1

[Open the wardrobe](https://fuse.acemedia.ninja/wardrobe/) or serve this folder with `python3 -m http.server 8080` and visit http://localhost:8080. The editor runs on your device. It includes Fuse Engine 0.7.0 and uses the browser’s gzip decompressor for parts.bin and WebGL2 for the 3D preview.

Choose a starting look, then mix parts, colours and fit independently. Shuffle affects the open tab and respects its locks. A preset is a small JSON file you can load back into this editor or into the Fuse Quest character wardrobe. The four-legged Ozzy is a companion model. Choose dogfolk Ozzy for a playable character. In Quest, open Wardrobe, select Character wardrobe and use Load preset. Select Wear in Quest to keep a look on this device. Cancel restores the previous outfit. Quest stows the skateboard on the back to leave both hands free.

## Use in Fuse Engine

With fuse-engine.js loaded, run this in a module beside wardrobe.js.

    import {openWardrobe, presets} from './wardrobe.js'
    const wardrobe = await openWardrobe()
    const look = structuredClone(presets.find(p => p.id === 'busker_alternative'))
    look.parts.jacket = 'varsity'
    const bytes = wardrobe.glb(look)
    const engine = await FuseEngine.create(document.querySelector('canvas'))
    await engine.load(bytes, {format:'glb'})
    engine.start()

The GLB contains the chosen mesh, vertex colours, joint hierarchy, two motion clips, morph targets and starting weights. Its extras.fuseWardrobe contains the same choices as the preset. Units are metres with +Y up and +Z forward. The origin is on the floor below the body. For new presets, copy an existing one and keep its ID and version. Read wardrobe.choices for available parts. The seven biped sliders are Build, Waist, Hips, Stature, Chest, Seat and Stance. Stance runs from 0 to 1. Other sliders run from -1 to 1. The terrier has Build, Stature and Ears.

## Edit in Blender

Open Fuse-Wardrobe.blend in Blender 4.5 or later. John and Ozzy are visible. Other components are hidden in named Outliner collections. Toggle both the viewport and render icons when swapping parts. Pose the People or Terrier armature. Edit the mesh colour attribute and shape keys per part. To work on your exact customised character, import its GLB into a new scene with File > Import > glTF 2.0. Its colours, fit and chosen pieces are already applied. Keep the JSON to make later changes through the wardrobe.

## Credits

Use the artwork in games with credit to Fuse Quest by AceMedia. See ART.txt. The software is MIT licensed. See ENGINE-LICENCE.txt.

## Download the current model

Choose Model, tick one or more formats, then download. Select all bundles all ten in one ZIP. Multi-format archives also contain the editable JSON preset and artwork terms. Conversion runs in a local browser worker.

- GLB and embedded glTF preserve the skeleton, animations and editable fit.
- Binary FBX 7.4 uses centimetres and preserves the skeleton and skin weights with the fitted shape baked in. It does not carry the clips or morph sliders. The FBX embeds a base colour PNG, UVs and vertex colours. Use the base colour texture alone to avoid double tinting.
- OBJ, PLY, COLLADA, USDA and USDZ are static. OBJ downloads as a ZIP. Extract it before importing, keep the OBJ, MTL and base colour PNG together and enable splitting by object. The export uses a distinct object, group and material for each selected part. The UV atlas is baked for this look, so keep its matching PNG when swapping parts.
- STL and 3MF use millimetres and Z up. Inspect and repair the separate clothing shells before printing. STL omits colours.

The Blender library is the full editable collection. To save a single look as a .blend, import its GLB and use Save As.
