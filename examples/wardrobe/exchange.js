// Static snapshots of the fitted mesh. All three formats share one vertex index.
const credit = 'Fuse Quest by AceMedia';
const xml = '<?xml version="1.0" encoding="UTF-8"?>';
const label = name => String(name || 'Wardrobe').replace(/[^a-zA-Z0-9_-]/g, '_');
const linear = v => +(v / 255).toFixed(7);

export function usda({pos, norm, paint, idx, name}) {
  const tuples = (a, step) => {
    const values = [];
    for (let i = 0; i < a.length; i += step) {
      values.push(step === 4
        ? `(${linear(a[i])}, ${linear(a[i+1])}, ${linear(a[i+2])})`
        : `(${a[i]}, ${a[i+1]}, ${a[i+2]})`);
    }
    return values.join(', ');
  };
  const opacity = [];
  for (let i = 3; i < paint.length; i += 4) opacity.push(linear(paint[i]));
  return `#usda 1.0
# ${credit}
(
    defaultPrim = "Character"
    metersPerUnit = 1
    upAxis = "Y"
)

def Mesh "Character" (
    displayName = "${label(name)}"
)
{
    uniform token subdivisionScheme = "none"
    int[] faceVertexCounts = [${Array(idx.length / 3).fill(3).join(', ')}]
    int[] faceVertexIndices = [${idx.join(', ')}]
    point3f[] points = [${tuples(pos, 3)}]
    normal3f[] normals = [${tuples(norm, 3)}] (interpolation = "vertex")
    color3f[] primvars:displayColor = [${tuples(paint, 4)}] (interpolation = "vertex")
    float[] primvars:displayOpacity = [${opacity.join(', ')}] (interpolation = "vertex")
}
`;
}

export function dae({pos, norm, paint, idx, name}) {
  const source = (id, data, fields) => `<source id="${id}">
<float_array id="${id}-array" count="${data.length}">${data.join(' ')}</float_array>
<technique_common><accessor source="#${id}-array" count="${data.length / fields.length}" stride="${fields.length}">
${Array.from(fields, key => `<param name="${key}" type="float"/>`).join('')}
</accessor></technique_common></source>`;
  const now = new Date().toISOString();
  return `${xml}
<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">
<asset><contributor><author>${credit}</author></contributor><created>${now}</created><modified>${now}</modified><unit name="meter" meter="1"/><up_axis>Y_UP</up_axis></asset>
<library_geometries><geometry id="Character" name="${label(name)}"><mesh>
${source('positions', pos, 'XYZ')}
${source('normals', norm, 'XYZ')}
${source('colours', Array.from(paint, linear), 'RGBA')}
<vertices id="vertices"><input semantic="POSITION" source="#positions"/></vertices>
<triangles count="${idx.length / 3}">
<input semantic="VERTEX" source="#vertices" offset="0"/>
<input semantic="NORMAL" source="#normals" offset="0"/>
<input semantic="COLOR" source="#colours" offset="0" set="0"/>
<p>${idx.join(' ')}</p></triangles>
</mesh></geometry></library_geometries>
<library_visual_scenes><visual_scene id="Scene"><node id="Model" name="${label(name)}"><instance_geometry url="#Character"/></node></visual_scene></library_visual_scenes>
<scene><instance_visual_scene url="#Scene"/></scene>
</COLLADA>`;
}

const srgb = Array.from({length:256}, (_, i) => {
  const c = i / 255;
  return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1/2.4) - 0.055))
    .toString(16).padStart(2, '0').toUpperCase();
});

export function threeMF({pos, paint, idx, name}) {
  const vertices = [], triangles = [], colours = new Map(), ids = [];
  const mm = n => +(1000 * n).toFixed(5);
  for (let i = 0, c = 0; i < pos.length; i += 3, c += 4) {
    // Rotate about X to stand on the build plate without mirroring the faces.
    vertices.push(`<vertex x="${mm(pos[i])}" y="${mm(-pos[i+2])}" z="${mm(pos[i+1])}"/>`);
    const rgba = srgb[paint[c]] + srgb[paint[c+1]] + srgb[paint[c+2]] +
      paint[c+3].toString(16).padStart(2, '0').toUpperCase();
    if (!colours.has(rgba)) colours.set(rgba, colours.size);
    ids.push(colours.get(rgba));
  }
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i+1], c = idx[i+2];
    triangles.push(`<triangle v1="${a}" v2="${b}" v3="${c}" pid="1" p1="${ids[a]}" p2="${ids[b]}" p3="${ids[c]}"/>`);
  }
  return {
    '[Content_Types].xml': `${xml}
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>`,
    '_rels/.rels': `${xml}
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>`,
    '3D/3dmodel.model': `${xml}
<model unit="millimeter" xml:lang="en-GB" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:m="http://schemas.microsoft.com/3dmanufacturing/material/2015/02">
<metadata name="Designer">${credit}</metadata>
<resources>
<m:colorgroup id="1">${Array.from(colours.keys(), c => `<m:color color="#${c}"/>`).join('')}</m:colorgroup>
<object id="2" name="${label(name)}" type="model" pid="1" pindex="0">
<mesh><vertices>${vertices.join('')}</vertices><triangles>${triangles.join('')}</triangles></mesh>
</object></resources>
<build><item objectid="2"/></build>
</model>`
  };
}
