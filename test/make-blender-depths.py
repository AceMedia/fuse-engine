# Run by Blender after make-blender-models.py: how far off everything is, seen by four kinds of camera.
# Blender -b --factory-startup -P make-blender-depths.py -- MODELS_FOLDER SCRATCH_FOLDER
import bpy,math,json,os,sys
from mathutils import Matrix,Vector
M,W=[os.path.abspath(x) for x in sys.argv[sys.argv.index('--')+1:]]
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=os.path.join(M,'apart.gltf'))
s=bpy.context.scene;s.render.engine='CYCLES';s.cycles.device='CPU';s.cycles.samples=1;s.cycles.max_bounces=0;s.render.resolution_x=300;s.render.resolution_y=200;s.view_layers[0].use_pass_z=True;s.cycles.pixel_filter_type='BOX'
s.use_nodes=True;n=s.node_tree;n.nodes.clear();a=n.nodes.new('CompositorNodeRLayers');f=n.nodes.new('CompositorNodeOutputFile');f.base_path=W;f.format.file_format='OPEN_EXR';f.format.color_depth='32';n.links.new(a.outputs['Depth'],f.inputs[0])
o={}
def go(name,eye,tgt,setup):
    c=bpy.data.cameras.new(name);ob=bpy.data.objects.new(name,c);e=Vector((eye[0],-eye[2],eye[1]));t=Vector((tgt[0],-tgt[2],tgt[1]));ob.matrix_world=Matrix.Translation(e)@(t-e).to_track_quat('-Z','Y').to_matrix().to_4x4();s.collection.objects.link(ob);s.camera=ob;c.clip_start=.001;setup(c);f.file_slots[0].path=name+'_';bpy.ops.render.render();i=bpy.data.images.load(os.path.join(W,name+'_0001.exr'));p=list(i.pixels);o[name]=[round(p[k*4],2) if p[k*4]<1e9 else -1 for k in range(60000)]
def P(t,**k):
    def g(c):
        c.type='PANO';q=c if hasattr(c,'panorama_type') else c.cycles;q.panorama_type=t
        for a,b in k.items():setattr(q,a,b)
    return g
def per(c):c.angle=2*math.atan(math.tan(.35)*1.5)
go('plain',(9,8,10),(0,1,0),per);go('equirect',(0,2.5,0),(3,1,3),P('EQUIRECTANGULAR'));go('part',(0,2.5,0),(3,1,3),P('EQUIRECTANGULAR',longitude_min=-.6,longitude_max=.9,latitude_min=-.7,latitude_max=.3));go('fisheye',(0,2.5,0),(3,1,3),P('FISHEYE_EQUIDISTANT',fisheye_fov=3.6))
json.dump(o,open(os.path.join(M,'pano.json'),'w'),separators=(',',':'))
