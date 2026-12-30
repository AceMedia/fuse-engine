// ---- the grid and the backdrop over a traced picture, in the live view. The tracer keeps no depth, so the shape of the model is drawn once for each new view of it.
PROGRAMS.ground = [FULL, FULLFRAG(GRID + `uniform sampler2D uG; uniform vec2 uRes; uniform vec4 uLens; uniform float uFlat; uniform mat4 uCam; uniform int uPass;
void main(){ if(uPass==0){ vec3 d=uFlat>.5?-uCam[2].xyz:normalize(mat3(uCam)*vec3(uLens.zw+(vUv*2.-1.)*uLens.xy,-1.)); o=vec4(dropAt(vUv,d,gl_FragCoord.xy),1.); return; }
 float z,w=abs(texelFetch(uG,ivec2(gl_FragCoord.xy),0).w); vec4 r=gridAt(vUv,uLens,uRes,uFlat,uCam,z); if(w>0.&&(z<0.||z>w))r.a=0.; o=vec4(r.rgb*r.a,r.a); }`)];
Object.assign(Engine.prototype, {
  groundOver(T, s, vw, vh) {
    const { g, gl, m, flat } = this, o = s.options, drop = dropNumbers(s); if (!s.live || !o.grid && !drop[3]) return; const cam = this.view(s.camera, vw, vh, null), b = flat.bounds; if (cam.kind > 1) return; let G = this.live.G;
    if (o.grid && (!G || G.w !== T.w || G.h !== T.h)) { if (G) g.free(G.t, G.d, G.f); G = this.live.G = { w: T.w, h: T.h }; G.t = g.tex2(T.w, T.h, gl.RGBA16F, 0, 0, null, gl.NEAREST); G.d = g.rb(T.w, T.h, gl.DEPTH_COMPONENT24, 0, 4); G.f = g.fbo([G.t], G.d); }
    const key = [vw, vh, cam.m, cam.hw, cam.hh, this.geometry, this.poseAt, this.editedAt, this.treeAt].join(); if (o.grid && (G.key !== key || T.n < 3)) {
      G.key = key; g.flat(G.f, vw, vh); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); const q = g.use('geo'), shape = { uVP: M.mul(cam.P(), cam.V), uV: cam.V, uEye: [...cam.eye, cam.flat ? 0 : 1], uFwd: cam.fwd, uMat: m.mat, uTexC: m.colours, uTexD: m.data, uTexN: m.sizes, uFloor: this.floorAt(o), uCentre: b.centre, uSeed: 0 }; g.set(q, shape); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, flat.idx.length, gl.UNSIGNED_INT, 0);
      const many = this.readyCopies(); if (many.length) { g.set(g.use('geoI'), shape); this.drawCopies(many, edgesOf(shape.uVP)); }
    }
    const q = g.use('ground'), draw = (pass, a, z) => { g.flat(T.out, vw, vh); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(a, z); g.set(q, { uG: G ? G.t : null, uGrid: gridNumbers(o, this.floorAt(o)[0], b.radius, true), uDrop: drop, uRes: [vw, vh], uLens: [cam.hw, cam.hh, cam.ox, cam.oy], uFlat: cam.flat ? 1 : 0, uCam: cam.m, uPass: pass }); g.tri(); gl.disable(gl.BLEND); };
    if (drop[3]) draw(0, gl.ONE_MINUS_DST_ALPHA, gl.ONE); if (o.grid) draw(1, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
});
FuseEngine.gridNumbers = gridNumbers; // for tests
