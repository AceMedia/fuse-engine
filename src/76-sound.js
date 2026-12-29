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
  if (c.eye) return { eye: c.eye, right: c.right || [1, 0, 0], up: c.up || [0, 1, 0] };
  const m = c.matrix || (c.position ? M.look(c.position, c.target || [0, 0, 0], c.up) : M.id()); return { eye: [m[12], m[13], m[14]], right: V.norm([m[0], m[1], m[2]]), up: V.norm([m[4], m[5], m[6]]) };
}
/** Notes made on the spot, so there is no file to fetch. Each is [wave, from (Hz), to (Hz), starts at, lasts (seconds), loudness]. Gives a function that ends them at a time on the audio clock. */
function playNotes(audio, notes, { loop, out, done, from: begins = audio.currentTime }) {
  const all = notes.map(([wave, from, to, at, long, loud]) => {
    const o = audio.createOscillator(), g = audio.createGain(), t = begins + at; o.type = wave; o.frequency.setValueAtTime(from, t); if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + long);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + .006); o.connect(g); g.connect(out); o.start(t); if (loop) return o; // until it is stopped
    g.gain.setValueAtTime(loud, t + long * .6); g.gain.linearRampToValueAtTime(0, t + long); o.stop(t + long + .02); return o;
  });
  let left = all.length; for (const o of all) o.onended = () => { if (!--left) done(); }; return t => { for (const o of all) try { o.stop(t); } catch { /* over already */ } };
}
const TYPES = { webm: 'audio/webm; codecs=opus', opus: 'audio/ogg; codecs=opus', ogg: 'audio/ogg; codecs=vorbis', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', wav: 'audio/wav' }, LONG = 1 << 20, STREAMED = Symbol(), isPlain = kind => /wav|flac|riff/i.test(kind); // a file of over a megabyte is about a minute or more, and is streamed; one that is not squeezed is given eight times that
const span = (v, or, any) => Array.isArray(v) ? v[0] + (v[1] - v[0]) * any() : v ?? or; // a number, or [least, most]

FuseEngine.heardFrom = heardFrom;
/**
 * One game's sound. groups: the volume groups and how loud each begins. engine: lets a sound go with a node, and the ear with the camera.
 * page: where the first tap is listened for. context: an AudioContext of your own, or a function that makes one. most: how many may sound at once.
 * memory: megabytes of opened sound to keep, so what was not used lately is let go. loads: how many files are fetched and opened at once.
 * limiter: keeps many sounds at once from tearing. background: go on while the page is hidden. seed: makes the chances cues take the same each time.
 */
FuseEngine.sound = ({ engine = null, groups = {}, volume = 1, most = 48, page = typeof document === 'undefined' ? null : document, context, limiter = true, background = false, seed = Math.random() * 2 ** 32, memory = 128, loads = 4 } = {}) => {
  const G = typeof globalThis === 'undefined' ? {} : globalThis, Make = G.AudioContext || G.webkitAudioContext, make = typeof context === 'function' ? context : context ? () => context : Make ? () => new Make : null;
  const level = v => Math.max(0, Number.isFinite(+v) ? +v : 0), levels = { music: 1, effects: 1, ...groups }, mix = new Mixer(levels, level(volume), limiter), clips = new Map, live = new Set, problems = [], off = [], count = { taken: 0, refused: 0, late: 0, skipped: 0, released: 0 };
  let audio = null, music = null, space = null, over = false, held = false, hidden = false, tapped = false, ear = { eye: [0, 0, 0], right: [1, 0, 0] }, dead = !make, any = seeded(seed);
  const slide = (param, v, s = .03) => param.setTargetAtTime(v, audio.currentTime, s), quiet = p => { if (p && p.catch) p.catch(() => {}); }, problem = text => { if (!problems.includes(text)) problems.push(text); };
  function open() { // the way out is made the first time it is needed
    if (over || dead) return false; if (audio) return true;
    try { audio = make(); mix.open(audio); return true; } catch (e) { audio = null; dead = true; problem('This browser would not start its sound: ' + e.message); return false; }
  }
  const drawn = () => { const a = audio || context; return !!a && typeof a.startRendering === 'function'; }; // drawn to a buffer, not played: nobody has to tap for that
  const wake = () => { if (audio && !held && !hidden && !over && audio.state !== 'running' && !drawn()) quiet(audio.resume()); };
  const holds = () => { if (!audio) return; const on = held || hidden; for (const v of live) if (v.stream) v.stream.hold(on); if (on) quiet(audio.suspend()); else wake(); };
  // Browsers keep a page quiet until somebody has tapped it or pressed a key.
  const allowed = () => tapped || drawn() || !!(audio && audio.state === 'running') || !!(G.navigator && G.navigator.userActivation && G.navigator.userActivation.hasBeenActive);
  const tap = () => { tapped = true; if (open()) { wake(); for (const v of live) if (v.stream) v.stream.go(); } };
  if (page && page.addEventListener && !dead) {
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) { page.addEventListener(type, tap, { capture: true, passive: true }); off.push(() => page.removeEventListener(type, tap, { capture: true })); }
    if (!background) { const seen = () => { hidden = !!page.hidden; holds(); }; page.addEventListener('visibilitychange', seen); off.push(() => page.removeEventListener('visibilitychange', seen)); }
  }

  const canStream = () => !!(G.Audio && audio.createMediaElementSource), isLong = (size, kind) => size > (isPlain(kind) ? 8 : 1) * LONG;
  // Files are fetched and opened a few at a time: those a sound is waiting for first, then those asked for ahead, then those that can wait.
  const queue = []; let busy = 0;
  const next = () => { while (busy < loads && queue.length) { const i = queue.reduce((m, q, k) => q.c.soon > queue[m].c.soon ? k : m, 0), [q] = queue.splice(i, 1); busy++; q.go(); } }, place = c => new Promise(go => { queue.push({ c, go }); next(); });
  /** Of several files for the same sound, those this browser says it plays, best first. */
  const playable = list => { if (!G.Audio) return list; const el = new G.Audio, can = list.filter(s => { const t = typeof s === 'string' ? TYPES[s.split(/[?#]/)[0].split('.').pop().toLowerCase()] : s.type; return !t || el.canPlayType(t); }); return can.length ? can : list; };
  async function bytesOf(c, source) {
    let s = source, kind = c.name; if (s && typeof s.getChannelData === 'function') return s; const maybe = c.stream === undefined && canStream(), long = () => { c.source = source; c.stream = true; return STREAMED; };
    if (typeof s === 'string') { c.quit = G.AbortController ? new AbortController : null; const r = await fetch(s, c.quit ? { signal: c.quit.signal } : {}); if (!r.ok) throw Error('the file could not be fetched (' + r.status + ')'); kind = s.split('?')[0].slice(-5) + (r.headers?.get('content-type') || ''); if (maybe && isLong(+r.headers?.get('content-length'), kind)) { c.quit?.abort(); return long(); } s = await r.arrayBuffer(); } else if (s && typeof s.arrayBuffer === 'function') { kind = (s.name || '').slice(-5) + s.type; if (maybe && isLong(s.size, kind)) return long(); s = await s.arrayBuffer(); }
    if (maybe && isLong(s.byteLength, kind + String.fromCharCode(...new Uint8Array(s.buffer || s, s.byteOffset || 0, 4)))) { source = new Blob([s]); return long(); } const size = s.byteLength, b = await audio.decodeAudioData(ArrayBuffer.isView(s) ? s.buffer.slice(s.byteOffset, s.byteOffset + s.byteLength) : s.slice(0)); // it keeps the bytes it is given, so it gets a copy
    c.bytes = b.length * b.numberOfChannels * 4 || 0; c.size = size; c.used = ++clock; opened.add(c); return b;
  }
  const opened = new Set; let clock = 0; // those open now, and which was used last
  /** Lets go of what was used longest ago, never of what is sounding, until the rest fits. It is opened again if it is wanted. */
  function thin(keep) { let all = 0; for (const c of opened) all += c.bytes; if (all <= memory * 1048576) return; const now = new Set([...live].map(v => v.file)); for (const c of [...opened].sort((a, b) => a.used - b.used)) { if (all <= memory * 1048576) return; if (c === keep || c.kept || now.has(c)) continue; all -= c.bytes; c.bytes = 0; c.ready = null; opened.delete(c); count.released++; } }
  function decode(c, soon = 2) { // once for each sound, when it is first wanted. STREAMED: it is long, so it is not opened whole
    if (c.sheet) return decode(c.sheet, soon); if (!c.sorted) { c.sorted = true; if (Array.isArray(c.source)) { c.others = playable(c.source); c.source = c.others.shift(); } } if (c.stream && canStream()) return Promise.resolve(STREAMED); c.soon = Math.max(c.soon || 0, soon); if (c.ready) return c.ready;
    const mine = c.ready = (async () => {
      let why = ''; await place(c); try { for (const s of [c.source, ...c.others || []]) { if (over || c.gone) return null; try { const b = await bytesOf(c, s); c.source = c.stream ? c.source : s; c.others = null; return b; } catch (e) { why ||= e.message; } } if (!c.gone && !over) problem(`${c.name} could not be opened: ${why}`); return null; } finally { busy--; c.soon = 0; next(); }
    })(); mine.then(() => { if (!over) thin(c); }); return mine;
  }
  const streamFor = c => { const ahead = c.ahead; c.ahead = null; return ahead && !ahead.why ? ahead : new SoundStream(audio, c.source); };
  /** Where a sound is now: [x, y, z], null when what it came from has gone, undefined when it is not anywhere. */
  function whereIs(v) {
    if (v.node != null) { const f = engine && engine.flat; if (!f || !f.world) return null; if (v.index === undefined || v.model !== f.model) { v.model = f.model; v.index = typeof v.node === 'number' ? v.node : f.model.nodes.findIndex(n => n && n.name === v.node); } const m = f.world[v.index]; return m && !(f.model.nodes[v.index] || {}).gone ? [m[12], m[13], m[14]] : null; }
    const p = typeof v.at === 'function' ? v.at() : v.at; return p == null ? (typeof v.at === 'function' ? null : undefined) : p;
  }
  const dud = () => ({ get playing() { return false; }, get time() { return 0; }, stop() {}, volume() {}, move() {} });
  const hear = (p, v) => space ? space.hear(p, v, ear) : heardFrom(p, ear, v.range);
  const heardNow = () => { if (audio && !over) mix.heard([...live].filter(v => v.heard > .003 && !v.asleep).map(v => v.group)); };
  /** Changes how fast a voice goes, keeping count of where it is. */
  const pace = (v, times) => { if (v.stream || !v.source || v.ended || audio.currentTime < v.began) return; const at = placeIn(v), rate = v.pace * times; if (Math.abs(rate / v.rate - 1) < 1e-4) return; v.from0 = at; v.began = audio.currentTime; v.rate = rate; slide(v.source.playbackRate, rate, .02); };
  /** How far into its sound a voice is, going round with it. */
  function placeIn(v) { if (v.stream) return v.stream.time; let at = v.from0 + Math.max(0, audio.currentTime - v.began) * v.rate; const L = v.round; if (L && at >= L[1]) at = L[0] + (at - L[0]) % (L[1] - L[0]); return at; }
  /** Sets a voice's sound going, from a place in it. It can be let go again without ending the voice: see rest(). */
  function sounds(v, c, at = 0) {
    const mine = v.turn = {}, still = () => !v.ended && !over && v.turn === mine, done = () => { if (still()) v.done(); }; v.asleep = false; v.from0 = at; v.began = Math.max(audio.currentTime, v.when); v.round = null;
    if (c.notes) { v.halt = playNotes(audio, c.notes, { loop: v.loop, out: v.gain, done, from: v.began }); return; }
    decode(c).then(b => {
      if (!still()) return; if (!b) return v.done(); const now = audio.currentTime, p = c.part, begin = p ? p.start : 0, L = v.points; v.began = Math.max(now, v.when);
      if (b === STREAMED) { const s = v.stream = streamFor(c), go = () => { if (still()) s.start(v.gain, { loop: v.loop && (L || true), rate: v.rate, done, failed: m => { problem(`${c.name} could not be opened: ${m}`); done(); }, at }); }; v.halt = t => { v.stream = null; setTimeout(() => s.end(), Math.max(0, (t - audio.currentTime) * 1000 + 20)); }; if (held || hidden) s.held = true; if (v.when > now) setTimeout(go, (v.when - now) * 1000); else go(); return; }
      if (now - v.when > .05 && !at) { count.late++; if (now - v.when > c.late) { count.skipped++; return v.done(); } } const n = audio.createBufferSource(), long = p ? p.length : b.duration; n.buffer = b; n.playbackRate.value = v.rate; n.loop = v.loop; if (v.loop) { v.round = L || [0, long]; if (at >= v.round[1]) at = v.round[0] + (at - v.round[0]) % (v.round[1] - v.round[0]); if (L || p) { n.loopStart = begin + v.round[0]; n.loopEnd = begin + v.round[1]; } }
      v.from0 = at; n.connect(v.gain); v.source = n; n.onended = done; if (v.loop || !p) n.start(v.began, begin + at); else n.start(v.began, begin + at, long - at); v.halt = t => { try { n.stop(t); } catch { /* over already */ } };
    });
  }
  /** A loop nobody can hear lets go of its sound, and remembers where it would be by now. */
  function rest(v) { const at = placeIn(v), t = audio.currentTime; if (v.stream) v.round = v.points || (v.stream.el.duration > 0 ? [0, v.stream.el.duration] : null); v.turn = null; if (v.halt) v.halt(t + .1); v.halt = null; v.stream = null; v.source = null; v.asleep = true; v.from0 = at; v.began = t; }
  function begin(c, how, name, path = [c.name]) {
    const gain = audio.createGain(), placed = space && (how.at ?? how.node) != null, pan = !placed && audio.createStereoPanner ? audio.createStereoPanner() : null, loop = how.loop ?? c.loop, v = { clip: c.name, file: c.sheet || c, path, from: how.from ?? how.node ?? null, node: how.node ?? null, at: how.at, range: how.range ?? c.range ?? 20, loud: level(how.volume ?? 1), own: level(span(c.volume, 1, any)) * (how.own ?? 1), set: how.set ?? null, loop: !!loop, points: Array.isArray(loop) ? loop : Array.isArray(c.loop) ? c.loop : null, group: name, priority: +(how.priority ?? c.priority) || 0, rate: (how.rate > 0 ? how.rate : 1) * span(c.rate, 1, any), when: audio.currentTime + level(how.after), gain, pan, ended: false, halt: null, space: { ...c.space, ...how.space } }; v.pace = v.rate;
    const p = whereIs(v), h = p ? hear(p, v) : null, full = v.heard = p === null ? 0 : v.loud * v.own * (h ? h.gain : 1), to = mix.bus(name).in; if (how.fade > 0) { gain.gain.setValueAtTime(0, v.when); gain.gain.linearRampToValueAtTime(full, v.when + how.fade); v.fading = v.when + how.fade; } else gain.gain.value = full; if (placed) v.way = space.join(v, audio, to, h); else if (pan) { if (h) pan.pan.value = h.pan; gain.connect(pan); pan.connect(to); } else gain.connect(to);
    const leave = () => { gain.disconnect(); if (pan) pan.disconnect(); if (v.way) v.way(); };
    v.done = () => { v.ended = true; live.delete(v); leave(); if (v.stream) v.stream.end(); heardNow(); };
    v.stop = (fade = .03) => { if (v.ended) return; v.ended = true; live.delete(v); const t = audio.currentTime, end = t + Math.max(.005, fade), g = gain.gain, now = g.value; g.cancelScheduledValues(t); g.setValueAtTime(now, t); g.linearRampToValueAtTime(0, end); if (v.halt) v.halt(end); if (!drawn()) setTimeout(leave, (fade + 2) * 1000); heardNow(); };
    v.handle = { get playing() { return !v.ended; }, get time() { return v.ended ? 0 : placeIn(v); }, stop: v.stop, volume(x) { v.loud = level(x); if (!v.ended && whereIs(v) === undefined) { v.heard = v.loud * v.own; mix.glide(gain.gain, v.heard, .03); } }, move(at) { v.at = at; v.node = null; } };
    live.add(v); v.file.used = ++clock; if (h && !h.gain && v.loop) { v.from0 = 0; v.began = v.when; v.asleep = true; } else sounds(v, c); heardNow(); return v;
  }
  /** Finds room for one more, from the least important, then the quietest, then the oldest. False when everything there matters more. */
  function room(name, priority, path, set) {
    const all = [...live].filter(v => v !== music && !v.asleep), fits = (list, limit) => {
      if (!(limit >= 0) || new Set(list.map(v => v.set || v)).size < limit) return true; if (!limit) return false; const v = list.reduce((a, b) => b.priority < a.priority || b.priority === a.priority && b.heard < a.heard ? b : a); if (v.priority > priority) return false;
      for (const w of list) if (w === v || w.set && w.set === v.set) { count.taken++; w.stop(.02); all.splice(all.indexOf(w), 1); } return true; // sounds that were started together go together
    };
    const ok = path.every(n => fits(all.filter(v => v.path.includes(n) && !(set && v.set === set)), find(n)?.most)) && fits(all.filter(v => v.group === name), mix.now(name).most) && fits(all, most); if (!ok) count.refused++; return ok;
  }
  const find = name => clips.get(String(name)) || null;
  /** Which of its sounds a cue plays this time. shuffle never gives the same one twice running. */
  function choose(c) { const n = c.any.length; let i = c.last ?? -1; if (c.pick === 'turn') i = (i + 1) % n; else if (c.pick === 'random' || n < 2 || i < 0) i = Math.floor(any() * n); else i = (i + 1 + Math.floor(any() * (n - 1))) % n; c.last = i; return c.any[i]; }
  const inner = q => typeof q === 'string' ? { cue: q } : q;
  function start(name, how, path = []) {
    const c = find(name); if (!c) return null; if (path.includes(c.name) || path.length > 7) { problem(`${c.name} is made of itself.`); return dud(); } path = [...path, c.name]; const now = audio.currentTime + level(how.after);
    if (c.every && now - c.played < c.every) { count.refused++; return dud(); } const group = how.group ?? c.group ?? (path.length > 1 ? how.under : null) ?? 'effects';
    if (c.any || c.all) { // the one it is made of is told what this one has to say
      c.played = now; const set = how.set || {}, play = q => { q = inner(q); return start(q.cue, { ...how, under: group, loop: how.loop ?? c.loop, range: how.range ?? c.range, priority: how.priority ?? c.priority, after: level(how.after) + level(q.after), set, own: (how.own ?? 1) * level(span(c.volume, 1, any)) * level(span(q.volume, 1, any)), rate: (how.rate > 0 ? how.rate : 1) * span(c.rate, 1, any) * span(q.rate, 1, any) }, path) || dud(); };
      if (c.any) return play(choose(c)); const all = c.all.map(play); return { get playing() { return all.some(h => h.playing); }, get time() { return Math.max(...all.map(h => h.time)); }, stop: f => all.forEach(h => h.stop(f)), volume: x => all.forEach(h => h.volume(x)), move: at => all.forEach(h => h.move(at)) };
    }
    if (!room(group, +(how.priority ?? c.priority) || 0, path, how.set)) return dud(); c.played = now; return begin(c, how, group, path).handle;
  }
  const letGo = c => { if (c.ahead) { c.ahead.end(); c.ahead = null; } const w = c.sheet; if (w) { if (![...clips.values()].some(q => q !== c && q.sheet === w)) letGo(w); } else { c.gone = true; opened.delete(c); c.quit?.abort(); } };
  const api = {
    /** False where nothing can ever be heard. */
    get supported() { return !dead; },
    /** True while the browser is waiting for a tap or a key before it will make a sound: the time to show "Tap for sound". */
    get waiting() { return !dead && !over && !allowed(); },
    /** What went wrong, in plain sentences. */
    problems, volumes: levels,
    /**
     * Names a sound. source: an address, a list of them for the first this browser plays, a File or Blob, bytes, an AudioBuffer, { notes: [...] }, { any: [names] } for one of several, or { all: [names] } for several together. Nothing is fetched until it is wanted.
     * volume and rate: a number, or [least, most] for a different one each time. late: a sound that would start more than that many seconds late is left out. loop: true, or [from, to] in seconds, with what comes before heard once. stream: true plays it as it arrives, false opens it whole; long ones are streamed unless you say.
     */
    add(name, source, { volume: v = 1, rate, loop, stream, group: g, range, priority, most: m, every, pick, late, space: air } = {}) {
      if (!source) throw unsure(`${name} needs a sound: an address, a file, its bytes, or notes.`); const list = k => Array.isArray(source[k]) && source[k].length ? source[k] : null, was = find(name); if (was) letGo(was); if (Array.isArray(loop) && !(loop[1] > loop[0] && loop[0] >= 0)) throw unsure(`${name} has to loop from one time to a later one.`);
      clips.set(String(name), { name: String(name), source, notes: list('notes'), any: list('any'), all: list('all'), volume: Array.isArray(v) ? v : level(v), rate, loop, stream, group: g, range, priority, most: m, every, pick, late, space: air, played: -Infinity }); return api;
    },
    /** Many sounds in one file. sheet: { fuseSounds: 1, cues: { name: { start, length, loop, volume, ... } } }, with times in seconds. A cue can also be { any } or { all } of the others. */
    addSheet(source, sheet) {
      if (!sheet || sheet.fuseSounds !== 1 || !sheet.cues || typeof sheet.cues !== 'object') throw unsure('That is not a sheet of sounds this version can read.'); const whole = { name: typeof source === 'string' ? source : 'The sheet of sounds', source, stream: false }, cues = Object.entries(sheet.cues), parts = cues.filter(([, q]) => !q.any && !q.all).sort((a, b) => a[1].start - b[1].start);
      for (const [n, q] of parts) if (!(q.start >= 0 && q.length > 0)) throw unsure(`${n} needs a start and a length in the sheet.`); parts.forEach(([n, q], i) => { const next = parts[i + 1]; if (next && next[1].start >= q.start + q.length && next[1].start - q.start - q.length < .03) problem(`${n} and ${next[0]} are too close together in the sheet: leave a tenth of a second of quiet between them, or one may be heard in the other.`); });
      for (const [n, q] of cues) { api.add(n, q.any || q.all ? q : source, q); if (!q.any && !q.all) Object.assign(find(n), { sheet: whole, part: { start: q.start, length: q.length } }); } return api;
    },
    has: name => clips.has(String(name)),
    remove(name) { api.stop({ name }); if (music && music.path.includes(String(name))) api.music(null); const c = find(name); if (c) letGo(c); return clips.delete(String(name)); },
    /** Fetches and opens sounds ahead of time: the ones named, or all. A long one is only made ready to start. End with { idle: true } for those that can wait for all the others. */
    async load(...names) {
      const idle = typeof names.at(-1) === 'object' && names.pop().idle; if (!open()) return false; const get = async (c, deep = 0) => { if (!c || deep > 7) return false; if (c.notes) return true; const more = c.any || c.all; if (more) return (await Promise.all(more.map(q => get(find(inner(q).cue), deep + 1)))).every(Boolean); const b = await decode(c, idle ? 0 : 1); if (b !== STREAMED) return !!b; if (over) return false; const s = c.ahead ||= streamFor(c), ok = await s.decks[0].ready; if (!ok) problem(`${c.name} could not be opened: ${s.why}`); return ok; };
      return (await Promise.all((names.length ? names.map(find) : [...clips.values()]).map(c => get(c)))).every(Boolean);
    },
    /** The whole of a sound, opened, as an AudioBuffer, for players of your own such as Fuse Music. It is kept until you say false. Null if it cannot be opened. */
    async buffer(name, keep = true) { const f = find(name), c = f && (f.sheet || f); if (!c || c.notes || c.any || c.all) return null; c.kept = keep; if (!keep) return null; if (!open()) return null; if (c.stream !== false) { c.stream = false; c.ready = null; } return decode(c, 1); },
    /**
     * Starts a sound, and gives { playing, time, stop(fade), volume(v), move(at) }, or null when there is none of that name. at: [x, y, z] or a function that gives one.
     * node: a node of the engine's model. from: whose sound it is, for stop(). after: seconds to wait, to the dot. fade: seconds to come in over. A loop that is going round already, from the same one, carries on.
     */
    play(name, how = {}) {
      const c = find(name); if (!c) return null; const loop = how.loop ?? c.loop; if (!loop && (held || hidden || !allowed()) || !open()) return dud(); wake(); // a short sound asked for before the first tap is let go, or they would all come at once
      const from = how.from ?? how.node ?? null; if (loop) for (const v of live) if (v !== music && v.loop && v.path[0] === c.name && v.from === from && (from !== null || v.at === how.at)) return v.handle;
      return start(name, how);
    },
    /** Stops one sound, everything from one thing, a whole group, or with nothing said all but the music. */
    stop({ name = null, from = null, group: g = null, fade } = {}) { for (const v of [...live]) if (v !== music && (name === null || v.path.includes(String(name))) && (from === null || v.from === from) && (g === null || v.group === g)) v.stop(fade); },
    /** One piece of music at a time. The same one again carries on, and null stops it. seconds: how long the last one takes to go. fade: how long this one takes to come. */
    music(name, { volume: v = .6, loop, seconds = 1, fade = 0, rate } = {}) {
      let c = name == null ? null : find(name); if (name != null && !c) return null; const path = c ? [c.name] : []; if (c && !open() || !audio) return dud(); if (c && music && !music.ended && music.path[0] === c.name) return music.handle;
      while (c && c.any && path.length < 8) { c = find(inner(choose(c)).cue); if (c) path.push(c.name); } if (c && (c.any || c.all)) { problem(`${path[0]} is several sounds together, and music is one.`); return dud(); }
      if (music) { music.stop(Math.max(.03, seconds)); music = null; } if (!c) return dud(); wake(); music = begin(c, { volume: v, loop: loop ?? c.loop ?? true, fade, rate }, c.group ?? 'music', path); return music.handle;
    },
    /** How loud a group is, from 0 up; 'all' is everything. A name not seen before makes a group. */
    setVolume(name, v) { if (name === 'all') { mix.volume = level(v); if (audio && !mix.muted) slide(mix.main.gain, mix.volume, .02); return; } levels[name] = level(v); if (audio) mix.tune(name); },
    mute(on = true) { mix.muted = !!on; if (audio) slide(mix.main.gain, mix.loud(), .02); },
    /** Sets up a bus, which is what a group is: { volume, to, most, sends, duck, filter, eq, compressor, echo, reverb }. null takes one away. A name not seen before makes one. */
    bus(name, settings) { mix.change(name, settings); return api; },
    /** Names a set of changes to the buses, { bus: settings }, for blend(). A volume in it goes on top of the group's own. */
    snapshot(name, buses) { mix.keep(name, buses); return api; },
    /** Goes over to a snapshot, taking that many seconds, or back to the plain mix with null. */
    blend(name, seconds = 1) { mix.blend(name ?? null, seconds); },
    /** The whole mix as plain data, to save. Given one, it is put in place. */
    mix(data) { if (data === undefined) return mix.save(); mix.load(data); return api; },
    limiter(on = true) { mix.limit(on); },
    /** How loud a group is at this moment, or 'all': { peak, rms }, where 1 is as loud as it goes. */
    level: (name = 'all') => mix.level(name),
    /** Starts the chances that cues take from a seed, so that they come out the same again. */
    seed(n) { any = seeded(n); for (const c of clips.values()) c.last = undefined; return api; },
    /** Once a frame: moves the ear and the sounds. camera: as engine.getCamera() gives it, or { eye, right }. A loop ends with the thing it came from; a short sound is left to finish where it was. */
    update(camera = engine && engine.getCamera()) {
      if (camera) ear = earOf(camera); if (space) ear = space.ear(ear, camera) || ear; if (!audio || over) return;
      for (const v of [...live]) {
        const p = whereIs(v); if (p === undefined) continue; if (p === null) { if (v.loop) v.stop(.1); else { v.node = null; v.at = v.last; } continue; } v.last = p; const h = hear(p, v); v.heard = h.gain * v.loud * v.own; if (!(v.fading > audio.currentTime)) slide(v.gain.gain, v.heard); if (v.pan) slide(v.pan.pan, h.pan);
        if (v.loop && !v.asleep && !h.gain) rest(v); else if (v.asleep && h.gain) { const c = find(v.clip); if (c && room(v.group, v.priority, v.path, v.set)) sounds(v, c, placeIn(v)); }
      } if (space) space.step([...live].filter(v => v.way && !v.ended), ear, pace); heardNow();
    },
    /** Hands places over to something that knows more about them, such as Fuse Space. null goes back to left and right. */
    use(what) { space = what || null; const c = engine && engine.getCamera && engine.getCamera(); if (space && c) ear = space.ear(earOf(c), c) || ear; return api; },
    /** For sound that something else makes, such as Fuse Synth: { audio, to }, the AudioContext and what to connect to for that group. Null where there is no sound. */
    out(name = 'music') { if (!open()) return null; wake(); return { audio, to: mix.bus(name).in }; },
    /** Holds everything where it is while the game is paused, and lets it go on again. */
    pause(on = true) { held = !!on; holds(); }, resume() { api.pause(false); },
    /** Call it from a click of your own if the page's taps do not reach `page`, such as in another frame. */
    unlock: tap,
    /** For tests and tools: what is sounding. */
    playing: () => [...live].map(v => ({ name: v.clip, music: v === music, group: v.group, from: v.from, loop: v.loop, asleep: !!v.asleep, streamed: !!v.stream, gain: +v.gain.gain.value.toFixed(3) })),
    /** voices sounding, loops asleep out of earshot, those streamed, how many were taken to make room or refused, began late, were left out for being too late, or were let go to save memory; files waiting, and the bytes opened sounds take beside the size of their files. */
    stats() { const all = [...live], sum = k => [...opened].reduce((a, c) => a + c[k], 0); return { voices: all.filter(v => !v.asleep).length, asleep: all.filter(v => v.asleep).length, streams: all.filter(v => v.stream).length, ...count, waiting: busy + queue.length, bytes: sum('bytes'), files: sum('size') }; },
    dispose() { over = true; for (const q of queue.splice(0)) q.go(); off.splice(0).forEach(f => f()); for (const v of live) { if (v.stream) v.stream.end(); else if (v.halt) v.halt(0); } live.clear(); for (const c of clips.values()) letGo(c); music = null; if (audio && !(context && typeof context !== 'function')) quiet(audio.close()); else if (mix.end) mix.end.disconnect(); audio = null; mix.audio = null; }
  };
  return api;
};
