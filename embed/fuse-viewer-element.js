// <fuse-viewer>: one 3D model in a page. Needs FuseEngine (the build joins the two into dist/fuse-viewer.js).
//
//   <fuse-viewer src="chair.glb" mode="preview" turn style="height:420px"></fuse-viewer>
//
// Attributes: src (a .glb, .gltf, .obj or .stl address), sample (a built-in model when there is no src), mode (preview,
// rendered, wireframe, solid or stylised), turn (turn slowly), buttons="off" (hide the mode buttons), world (studio, sky,
// sunset, kitchen or clouds), background (six hex digits, world to show the surroundings, or none to let the page show through), floor="off" (no floor under the model), alt (what the model is, for
// screen readers).
// Events: fuse-load (detail: the model's facts) and fuse-error (detail: { message }). The engine is at element.engine.
(function () {
  'use strict';
  if (typeof customElements === 'undefined' || customElements.get('fuse-viewer')) return;
  const FE = typeof FuseEngine !== 'undefined' ? FuseEngine : globalThis.FuseEngine;
  const CSS = ':host{display:block;position:relative;width:100%;aspect-ratio:16/10;min-height:160px;overflow:hidden;background:#2b2d31;color:#eeeae4;font:14px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;contain:content}:host([hidden]){display:none}' +
    'canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:pan-y;cursor:grab;outline-offset:-3px}canvas:active{cursor:grabbing}canvas:focus-visible,button:focus-visible{outline:2px solid #62c4c9;outline-offset:-3px}' +
    '#bar{position:absolute;left:10px;bottom:10px;display:flex;border-radius:8px;overflow:hidden;background:#1e2125}#bar[hidden]{display:none}button{font:inherit;min-height:40px;padding:0 12px;border:0;background:none;color:#a9a69f;cursor:pointer}button[aria-pressed=true]{background:#62c4c9;color:#0d2224}' +
    '#say{position:absolute;inset:0;display:grid;place-items:center;text-align:center;padding:20px;pointer-events:none}#say:empty{display:none}';
  const BUTTONS = [['preview', 'Preview'], ['rendered', 'Rendered'], ['wireframe', 'Wireframe']];
  const hexOf = v => /^#?[0-9a-f]{6}$/i.test(v || '') ? v.replace('#', '') : '2b2d31';

  class FuseViewer extends HTMLElement {
    static get observedAttributes() { return ['src', 'sample', 'mode', 'turn', 'buttons', 'world', 'background', 'floor', 'alt']; }
    constructor() {
      super(); this.engine = null; this.control = null; this._job = 0; this._seen = false;
      const root = this.attachShadow({ mode: 'open' }), style = document.createElement('style'); style.textContent = CSS;
      this._canvas = document.createElement('canvas'); this._canvas.tabIndex = 0;
      this._bar = document.createElement('div'); this._bar.id = 'bar'; this._bar.hidden = true;
      this._say = document.createElement('div'); this._say.id = 'say'; this._say.setAttribute('role', 'status');
      root.append(style, this._canvas, this._bar, this._say);
    }
    connectedCallback() {
      this._label();
      // Nothing is fetched or compiled until the viewer is near the screen.
      if (typeof IntersectionObserver === 'undefined') { this._seen = true; this._open(); return; }
      this._watch = new IntersectionObserver(list => { if (list.some(x => x.isIntersecting)) { this._watch.disconnect(); this._watch = null; this._seen = true; this._open(); } }, { rootMargin: '200px' });
      this._watch.observe(this);
    }
    disconnectedCallback() {
      if (this._watch) { this._watch.disconnect(); this._watch = null; }
      this._job++; this._seen = false;
      if (this.control) { this.control.dispose(); this.control = null; }
      if (this.engine) { this.engine.dispose(); this.engine = null; }
    }
    attributeChangedCallback(name, was, now) {
      if (was === now) return;
      if (name === 'alt') return this._label();
      if (!this.engine) return;
      if (name === 'src' || name === 'sample') this._load();
      else if (name === 'mode') this._mode();
      else if (name === 'turn') { if (this.control) this.control.turntable = this._turn(); }
      else if (name === 'buttons') this._buttons();
      else if (name === 'floor') this.engine.setOptions({ floor: this.getAttribute('floor') !== 'off' });
      else this._world();
    }
    _label() { this._canvas.setAttribute('aria-label', (this.getAttribute('alt') || '3D model') + '. Drag or use the arrow keys to turn it.'); }
    _turn() { return this.hasAttribute('turn') && this.getAttribute('turn') !== 'off' && !matchMedia('(prefers-reduced-motion:reduce)').matches ? .4 : 0; }
    _fail(e) { const message = (e && e.message) || 'This model could not be opened.'; this._say.textContent = message; this.dispatchEvent(new CustomEvent('fuse-error', { detail: { message } })); }
    _world() {
      const world = this.getAttribute('world'), clear = this.getAttribute('background') === 'none', all = this.getAttribute('background') === 'world', hex = hexOf(this.getAttribute('background')); this.engine.setOptions({ transparent: clear });
      this.engine.setWorld({ type: FE.WORLDS.includes(world) && world !== 'equirect' && world !== 'colour' ? world : 'studio', visible: all, background: all ? null : [0, 2, 4].map(i => Math.pow(parseInt(hex.slice(i, i + 2), 16) / 255, 2.2)) });
      this.style.background = clear ? 'transparent' : '#' + hex;
    }
    _mode() { const m = this.getAttribute('mode'); if (m === 'rendered' && this.engine.anim && this.engine.anim.playing) this.engine.pause(); this.engine.setMode(FE.MODES.includes(m) ? m : 'preview'); }
    _buttons() {
      const off = this.getAttribute('buttons') === 'off' || this.getAttribute('buttons') === '0'; this._bar.hidden = off; if (off) return;
      this._bar.replaceChildren(...BUTTONS.map(([m, t]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.setAttribute('aria-pressed', String(this.engine.mode === m)); b.onclick = () => { if (m === 'rendered' && this.engine.anim && this.engine.anim.playing) this.engine.pause(); this.engine.setMode(m); }; return b; }));
    }
    async _open() {
      const job = ++this._job;
      if (!FE) return this._fail({ message: 'Fuse Engine did not load.' });
      const sup = FE.supported(); if (!sup.ok) return this._fail({ message: sup.reason });
      this._say.textContent = 'Opening the model';
      try {
        const engine = await FE.create(this._canvas, { textureBudgetMB: 96, warm: this.getAttribute('mode') === 'rendered' });
        if (job !== this._job) { engine.dispose(); return; }
        this.engine = engine; this._world(); engine.setOptions({ floor: this.getAttribute('floor') !== 'off', samples: 256 }); this._mode();
        this.control = FE.controls(engine, this._canvas, { wheel: 'ctrl', turntable: this._turn() });
        engine.on('mode', () => this._buttons()); engine.on('lost', e => { this._say.textContent = e.message; }); engine.on('restored', () => { this._say.textContent = ''; }); engine.on('error', e => this._fail(e));
        this._buttons(); await this._load(); if (job === this._job) engine.start();
      } catch (e) { if (job === this._job) this._fail(e); }
    }
    // Show a model you already hold: a File, a Blob, bytes, or a list of files (a .gltf with its parts). Nothing is fetched.
    open(source, options) { this._data = source ? { source, options } : null; if (this.engine) return this._load(); if (!this._seen) { this._seen = true; if (this._watch) { this._watch.disconnect(); this._watch = null; } return this._open(); } }
    async _load() {
      const engine = this.engine, src = this.getAttribute('src'), sample = this.getAttribute('sample'), n = this._n = (this._n || 0) + 1;
      if (!this._data && !src && sample === 'none') { this._say.textContent = ''; return; } // waiting for open()
      this._say.textContent = 'Opening the model';
      try {
        const own = this._data, facts = own ? await engine.load(own.source, own.options) : await engine.load(src ? new URL(src, document.baseURI).href : await FE.sample(FE.samples.includes(sample) ? sample : 'doughnut'));
        if (n !== this._n || engine !== this.engine) return;
        this._say.textContent = ''; if (facts.animations && facts.animations.length && engine.mode !== 'rendered') engine.play(0);
        this.dispatchEvent(new CustomEvent('fuse-load', { detail: facts }));
      } catch (e) { if (n === this._n && engine === this.engine) this._fail(e); }
    }
  }
  customElements.define('fuse-viewer', FuseViewer);
})();
