// ---- particles among the flat things: smoke behind one layer and in front of another. One emitter takes one place in the order, with its layer's order, parallax, visible and depth.
Object.assign(Engine.prototype, {
  // The list of what is drawn, with the emitters put in where they go. With none it is the list as it was
  withMotes2d(laid, all) {
    if (!laid.length) return all; const S = this.scene2d; return [...all, ...laid.map((it, i) => { const L = S.layerOf(it.layer), at = this.moteAt(it); return { it, L, motes: it, on: L.visible, lo: L.order, order: it.order, k: L.sort === 'y' && at ? -at[13] : 0, n: Infinity, i }; })].sort(inOrder);
  },
  laidMotes(E, { it, L }, from) {
    const { gl } = this, { eye } = E.cam, [a, b] = L.parallax, o = (from.options || this.options), deep = L.depth !== 'always'; gl.disable(gl.CULL_FACE); if (deep) { gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); } else gl.disable(gl.DEPTH_TEST); this.over();
    this.putMotes(E.cam, a === 1 && b === 1 ? E.VP : M.mul(E.VP, M.trs([eye[0] * (1 - a), eye[1] * (1 - b), 0], [0, 0, 0, 1], [1, 1, 1])), [it], { uInk: true, uClear: from.back ? !from.back[3] : false, uExp: 2 ** o.exposure, uView: viewNo(o.view) }, false);
  }
});
