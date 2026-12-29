// ---- sound that comes from somewhere: from a place or a node, heard by a listener that follows the camera, in groups that each have a volume.
//   const sound = FuseEngine.sound({ engine }); sound.add('hum', 'hum.ogg');
//   sound.play('hum', { node: 'Fridge', loop: true });          // then sound.update() once a frame
// Grown from Fuse Forge's play mode. Where there is no Web Audio every call still works, and nothing is heard.

/** How a sound at a place is heard: { gain, pan }. ear is { eye, right }. Full up to a quarter of the range or a metre, whichever is less, and nothing at `range`. */
function heardFrom(at, ear, range = 20) {
  const d = V.sub(at, ear.eye), far = V.len(d), near = Math.min(1, range / 4), k = far <= near ? 1 : Math.max(0, 1 - (far - near) / Math.max(1e-6, range - near));
  return { gain: k * k, pan: far < .01 ? 0 : clamp(V.dot(d, ear.right) / Math.max(far, near), -.8, .8) };
}
/** A camera, as engine.getCamera() gives it, as an ear. { eye, right } is let through. */
function earOf(c) {
  if (c.eye) return { eye: c.eye, right: c.right || [1, 0, 0] };
  const m = c.matrix || (c.position ? M.look(c.position, c.target || [0, 0, 0], c.up) : M.id()); return { eye: [m[12], m[13], m[14]], right: V.norm([m[0], m[1], m[2]]) };
}
/** Notes made on the spot, so there is no file to fetch. Each is [wave, from (Hz), to (Hz), starts at, lasts (seconds), loudness]. Gives a function that ends them at a time on the audio clock. */
function playNotes(audio, notes, { loop, out, done }) {
  const all = notes.map(([wave, from, to, at, long, loud]) => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at; o.type = wave; o.frequency.setValueAtTime(from, t); if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + long);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + .006); o.connect(g); g.connect(out); o.start(t); if (loop) return o; // until it is stopped
    g.gain.setValueAtTime(loud, t + long * .6); g.gain.linearRampToValueAtTime(0, t + long); o.stop(t + long + .02); return o;
  });
  let left = all.length; for (const o of all) o.onended = () => { if (!--left) done(); }; return t => { for (const o of all) try { o.stop(t); } catch { /* over already */ } };
}

FuseEngine.heardFrom = heardFrom;
/**
 * One game's sound. groups: the volume groups and how loud each begins. engine: lets a sound go with a node, and the ear with the camera.
 * page: where the first tap is listened for. context: an AudioContext of your own, or a function that makes one. most: how many may sound at once.
 */
FuseEngine.sound = ({ engine = null, groups = {}, volume = 1, most = 48, page = typeof document === 'undefined' ? null : document, context } = {}) => {
  const G = typeof globalThis === 'undefined' ? {} : globalThis, Make = G.AudioContext || G.webkitAudioContext, make = typeof context === 'function' ? context : context ? () => context : Make ? () => new Make : null;
  const levels = { music: 1, effects: 1, ...groups }, clips = new Map, live = new Set, outs = {}, problems = [], off = [];
  let audio = null, main = null, music = null, over = false, held = false, muted = false, tapped = false, ear = { eye: [0, 0, 0], right: [1, 0, 0] }, dead = !make;
  const level = v => Math.max(0, Number.isFinite(+v) ? +v : 0), slide = (param, v, s = .03) => param.setTargetAtTime(v, audio.currentTime, s), quiet = p => { if (p && p.catch) p.catch(() => {}); };
  const problem = text => { if (!problems.includes(text)) problems.push(text); };
  function open() { // the way out is made the first time it is needed
    if (over || dead) return false; if (audio) return true;
    try { audio = make(); main = audio.createGain(); main.gain.value = muted ? 0 : level(volume); main.connect(audio.destination); for (const g of Object.keys(levels)) group(g); return true; } catch (e) { audio = null; dead = true; problem('This browser would not start its sound: ' + e.message); return false; }
  }
  function group(name) { if (!outs[name]) { const g = outs[name] = audio.createGain(); g.gain.value = level(levels[name] ??= 1); g.connect(main); } return outs[name]; }
  const wake = () => { if (audio && !held && !over && audio.state !== 'running') quiet(audio.resume()); };
  // Browsers keep a page quiet until somebody has tapped it or pressed a key.
  const allowed = () => tapped || !!(audio && audio.state === 'running') || !!(G.navigator && G.navigator.userActivation && G.navigator.userActivation.hasBeenActive);
  const tap = () => { tapped = true; if (open()) wake(); };
  if (page && page.addEventListener && !dead) for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) { page.addEventListener(type, tap, { capture: true, passive: true }); off.push(() => page.removeEventListener(type, tap, { capture: true })); }

  function decode(c) { // once for each sound, when it is first wanted
    return c.ready ||= (async () => {
      try {
        let s = c.source; if (s && typeof s.getChannelData === 'function') return s;
        if (typeof s === 'string') { const r = await fetch(s); if (!r.ok) throw Error('the file could not be fetched (' + r.status + ')'); s = await r.arrayBuffer(); } else if (s && typeof s.arrayBuffer === 'function') s = await s.arrayBuffer();
        return await audio.decodeAudioData(ArrayBuffer.isView(s) ? s.buffer.slice(s.byteOffset, s.byteOffset + s.byteLength) : s.slice(0)); // it keeps the bytes it is given, so it gets a copy
      } catch (e) { problem(`${c.name} could not be opened: ${e.message}`); return null; }
    })();
  }
  /** Where a sound is now: [x, y, z], null when what it came from has gone, undefined when it is not anywhere. */
  function whereIs(v) {
    if (v.node != null) { const f = engine && engine.flat; if (!f || !f.world) return null; if (v.index === undefined || v.model !== f.model) { v.model = f.model; v.index = typeof v.node === 'number' ? v.node : f.model.nodes.findIndex(n => n && n.name === v.node); } const m = f.world[v.index]; return m && !(f.model.nodes[v.index] || {}).gone ? [m[12], m[13], m[14]] : null; }
    const p = typeof v.at === 'function' ? v.at() : v.at; return p == null ? (typeof v.at === 'function' ? null : undefined) : p;
  }
  const dud = () => ({ get playing() { return false; }, stop() {}, volume() {}, move() {} });
  function begin(c, how, name) {
    const gain = audio.createGain(), pan = audio.createStereoPanner ? audio.createStereoPanner() : null, v = { clip: c.name, from: how.from ?? how.node ?? null, node: how.node ?? null, at: how.at, range: how.range ?? 20, loud: level(how.volume ?? 1), own: c.volume, loop: !!how.loop, group: name, gain, pan, ended: false, halt() {} };
    const p = whereIs(v), h = p ? heardFrom(p, ear, v.range) : null; gain.gain.value = p === null ? 0 : v.loud * v.own * (h ? h.gain : 1); if (pan) { if (h) pan.pan.value = h.pan; gain.connect(pan); pan.connect(group(name)); } else gain.connect(group(name));
    const done = () => { v.ended = true; live.delete(v); gain.disconnect(); if (pan) pan.disconnect(); }, rate = how.rate > 0 ? how.rate : 1;
    v.stop = (fade = .03) => { if (v.ended) return; v.ended = true; live.delete(v); const t = audio.currentTime, end = t + Math.max(.005, fade); gain.gain.cancelScheduledValues(t); gain.gain.setValueAtTime(gain.gain.value, t); gain.gain.linearRampToValueAtTime(0, end); v.halt(end); };
    v.handle = { get playing() { return !v.ended; }, stop: v.stop, volume(x) { v.loud = level(x); if (!v.ended && whereIs(v) === undefined) slide(gain.gain, v.loud * v.own); }, move(at) { v.at = at; v.node = null; } };
    live.add(v); if (c.notes) v.halt = playNotes(audio, c.notes, { loop: v.loop, out: gain, done });
    else decode(c).then(b => { if (v.ended || over || !b) return done(); const n = audio.createBufferSource(); n.buffer = b; n.loop = v.loop; n.playbackRate.value = rate; n.connect(gain); n.onended = done; n.start(); v.halt = t => { try { n.stop(t); } catch { /* over already */ } }; });
    return v;
  }
  const find = name => clips.get(String(name)) || null;
  const api = {
    /** False where nothing can ever be heard. */
    get supported() { return !dead; },
    /** True while the browser is waiting for a tap or a key before it will make a sound: the time to show "Tap for sound". */
    get waiting() { return !dead && !over && !allowed(); },
    /** What went wrong, in plain sentences. */
    problems, volumes: levels,
    /** Names a sound. source: an address, a File or Blob, bytes, an AudioBuffer, or { notes: [...] }. Nothing is fetched until it is wanted. */
    add(name, source, { volume: v = 1 } = {}) { if (!source) throw unsure(`${name} needs a sound: an address, a file, its bytes, or notes.`); clips.set(String(name), { name: String(name), source, notes: Array.isArray(source.notes) ? source.notes : null, volume: level(v) }); return api; },
    has: name => clips.has(String(name)),
    remove(name) { api.stop({ name }); if (music && music.clip === String(name)) api.music(null); return clips.delete(String(name)); },
    /** Fetches and opens sounds ahead of time: the ones named, or all. */
    async load(...names) { if (!open()) return false; const all = await Promise.all((names.length ? names.map(find) : [...clips.values()]).map(c => c ? c.notes || decode(c) : null)); return all.every(Boolean); },
    /**
     * Starts a sound, and gives { playing, stop(fade), volume(v), move(at) }, or null when there is none of that name. at: [x, y, z] or a function that gives one.
     * node: a node of the engine's model. from: whose sound it is, for stop(). A loop that is going round already, from the same one, carries on.
     */
    play(name, how = {}) {
      const c = find(name); if (!c) return null; if (!how.loop && (held || !allowed()) || !open()) return dud(); wake(); // a short sound asked for before the first tap is let go, or they would all come at once
      const from = how.from ?? how.node ?? null; if (how.loop) for (const v of live) if (v !== music && v.loop && v.clip === c.name && v.from === from && (from !== null || v.at === how.at)) return v.handle;
      let n = 0, first = null; for (const v of live) if (v !== music) { n++; first ||= v; } if (n >= most) first.stop(); return begin(c, how, how.group || 'effects').handle;
    },
    /** Stops one sound, everything from one thing, a whole group, or with nothing said all but the music. */
    stop({ name = null, from = null, group: g = null, fade } = {}) { for (const v of [...live]) if (v !== music && (name === null || v.clip === String(name)) && (from === null || v.from === from) && (g === null || v.group === g)) v.stop(fade); },
    /** One piece of music at a time. The same one again carries on, and null stops it. */
    music(name, { volume: v = .6, loop = true, seconds = 1 } = {}) {
      const c = name == null ? null : find(name); if (name != null && !c) return null; if (c && !open() || !audio) return dud();
      if (c && music && !music.ended && music.clip === c.name) return music.handle; if (music) { music.stop(Math.max(.03, seconds)); music = null; } if (!c) return dud(); wake(); music = begin(c, { volume: v, loop }, 'music'); return music.handle;
    },
    /** How loud a group is, from 0 up; 'all' is everything. A name not seen before makes a group. */
    setVolume(name, v) { if (name === 'all') { volume = level(v); if (audio && !muted) slide(main.gain, volume, .02); return; } levels[name] = level(v); if (audio) slide(group(name).gain, levels[name], .02); },
    mute(on = true) { muted = !!on; if (audio) slide(main.gain, muted ? 0 : level(volume), .02); },
    /** Once a frame: moves the ear and the sounds. camera: as engine.getCamera() gives it, or { eye, right }. A loop ends with the thing it came from; a short sound is left to finish where it was. */
    update(camera = engine && engine.getCamera()) {
      if (camera) ear = earOf(camera); if (!audio || over) return;
      for (const v of [...live]) { const p = whereIs(v); if (p === undefined) continue; if (p === null) { if (v.loop) v.stop(.1); else { v.node = null; v.at = v.last; } continue; } v.last = p; const h = heardFrom(p, ear, v.range); slide(v.gain.gain, h.gain * v.loud * v.own); if (v.pan) slide(v.pan.pan, h.pan); }
    },
    /** Holds everything where it is while the game is paused, and lets it go on again. */
    pause(on = true) { held = !!on; if (!audio) return; if (held) quiet(audio.suspend()); else wake(); }, resume() { api.pause(false); },
    /** Call it from a click of your own if the page's taps do not reach `page`, such as in another frame. */
    unlock: tap,
    /** For tests and tools: what is sounding. */
    playing: () => [...live].map(v => ({ name: v.clip, music: v === music, group: v.group, from: v.from, loop: v.loop, gain: +v.gain.gain.value.toFixed(3) })),
    dispose() { over = true; off.splice(0).forEach(f => f()); live.clear(); music = null; if (audio && !(context && typeof context !== 'function')) quiet(audio.close()); audio = null; }
  };
  return api;
};
