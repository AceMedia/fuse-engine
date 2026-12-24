# Run by Blender: writes test models from its own built-in shapes, and where it says every corner should be at some moments.
# Blender -b --factory-startup -P make-blender-models.py -- OUTPUT_FOLDER
import bpy, json, math, os, sys
out = sys.argv[sys.argv.index('--') + 1]; truth = {}; S = lambda: bpy.context.scene
def clean():
    bpy.ops.wm.read_factory_settings(use_empty=True); S().render.fps = 24; S().frame_start = 0; S().frame_end = 24
def mat(name, col, rough=.5, metal=0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; return m
def save(name, frames=(), **k):
    bpy.ops.export_scene.gltf(filepath=os.path.join(out, name + '.glb'), export_format='GLB', export_yup=True, **k); t = {}
    for f in frames:
        S().frame_set(f); d = bpy.context.evaluated_depsgraph_get(); p = []
        for o in S().objects:
            if o.type == 'MESH':
                e = o.evaluated_get(d); m = e.to_mesh(); p += [[round(v, 5) for v in (w.x, w.z, -w.y)] for w in (e.matrix_world @ q.co for q in m.vertices)]; e.to_mesh_clear()
        t[f] = p
    truth[name] = t
def monkey(loc=(0, 0, 0)):
    bpy.ops.mesh.primitive_monkey_add(location=loc); o = bpy.context.object; bpy.ops.object.shade_smooth(); return o
# 1. a bending post on three bones, weights worked out by Blender
clean(); bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=.4, depth=3, location=(0, 0, 1.5)); c = bpy.context.object; c.data.materials.append(mat('Clay', (.7, .3, .15)))
c.modifiers.new('cut', 'REMESH').voxel_size = .12; bpy.ops.object.modifier_apply(modifier='cut')
bpy.ops.object.armature_add(location=(0, 0, 0)); a = bpy.context.object; bpy.ops.object.mode_set(mode='EDIT'); b0 = a.data.edit_bones[0]; b0.head = (0, 0, 0); b0.tail = (0, 0, 1); last = b0
for i in (1, 2): b = a.data.edit_bones.new(f'Bone{i}'); b.head = (0, 0, i); b.tail = (0, 0, i + 1); b.parent = last; b.use_connect = True; last = b
bpy.ops.object.mode_set(mode='OBJECT'); bpy.ops.object.select_all(action='DESELECT'); c.select_set(True); a.select_set(True); bpy.context.view_layer.objects.active = a; bpy.ops.object.parent_set(type='ARMATURE_AUTO')
bpy.context.view_layer.objects.active = c; c.select_set(True); bpy.ops.object.vertex_group_limit_total(limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False)
for f, k in ((0, 0), (12, .7), (24, -.5)):
    for i, p in enumerate(a.pose.bones): p.rotation_mode = 'XYZ'; p.rotation_euler = (k * (i > 0), 0, k * .6 * i); p.keyframe_insert('rotation_euler', frame=f)
a.location = (.2, 0, 0); a.rotation_euler = (0, 0, .4); save('skinned', (0, 7, 12, 20, 24))
# 2. the monkey with two shapes to blend between
clean(); o = monkey(); o.data.materials.append(mat('Moss', (.2, .4, .15))); o.shape_key_add(name='Basis')
for n, fn in (('Wide', lambda v: (v.x * 1.6, v.y, v.z * .8)), ('Twist', lambda v: (v.x * math.cos(v.z) - v.y * math.sin(v.z), v.x * math.sin(v.z) + v.y * math.cos(v.z), v.z))):
    k = o.shape_key_add(name=n)
    for i, v in enumerate(o.data.vertices): k.data[i].co = fn(v.co)
for f, x, y in ((0, 0, 0), (12, 1, .2), (24, .3, 1)):
    for n, v in (('Wide', x), ('Twist', y)): q = o.data.shape_keys.key_blocks[n]; q.value = v; q.keyframe_insert('value', frame=f)
save('morphing', (0, 6, 12, 18, 24))
# 3. every built-in shape, with materials, a picture, nested and mirrored parts, lamps and a camera
clean(); A = bpy.ops.mesh; made = []
for i, f in enumerate((A.primitive_cube_add, A.primitive_uv_sphere_add, A.primitive_ico_sphere_add, A.primitive_cylinder_add, A.primitive_cone_add, A.primitive_torus_add, A.primitive_monkey_add, A.primitive_plane_add, A.primitive_grid_add)):
    f(location=((i % 3 - 1) * 3, (i // 3 - 1) * 3, 1)); o = bpy.context.object; o.data.materials.append(mat(f'M{i}', ((i % 3) / 3 + .1, (i // 3) / 3 + .1, .5), .2 + .08 * i, i % 2)); made.append(o)
im = bpy.data.images.new('Grid', 256, 256); im.generated_type = 'COLOR_GRID'; im.filepath_raw = os.path.join(out, 'Grid.png'); im.file_format = 'PNG'; im.save(); m = made[0].data.materials[0]; t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = im; m.node_tree.links.new(t.outputs['Color'], m.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
made[6].scale = (-1.2, 1.1, .9); made[6].rotation_euler = (.3, .2, .8); made[5].parent = made[3]; made[5].rotation_euler = (1, .4, 0); made[3].rotation_euler = (.2, 0, .3); bpy.context.view_layer.update()
bpy.ops.object.light_add(type='SUN', location=(4, -4, 8), rotation=(.6, .3, 0)); bpy.context.object.data.energy = 3; bpy.ops.object.light_add(type='POINT', location=(0, 0, 5)); bpy.context.object.data.energy = 500; bpy.ops.object.camera_add(location=(9, -10, 8), rotation=(1.0, 0, .75)); S().camera = bpy.context.object
save('shapes', (0,), export_lights=True, export_cameras=True)
bpy.ops.export_scene.gltf(filepath=os.path.join(out, 'draco.glb'), export_format='GLB', export_draco_mesh_compression_enable=True)
bpy.ops.export_scene.gltf(filepath=os.path.join(out, 'apart.gltf'), export_format='GLTF_SEPARATE')
bpy.ops.wm.obj_export(filepath=os.path.join(out, 'shapes.obj'), path_mode='COPY'); bpy.ops.wm.stl_export(filepath=os.path.join(out, 'shapes.stl'))
json.dump(truth, open(os.path.join(out, 'truth.json'), 'w'))
