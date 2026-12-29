// ---- the mixer. Every sound goes to a bus, a bus goes to another or to the way out, and nothing is made for what a bus does not use.
// The settings are plain data and are kept here whether or not there is any sound to be had, so a mix can be set before the first tap.

const fit = (v, lo, hi, or) => v == null || !Number.isFinite(+v) ? or : Math.min(hi, Math.max(lo, +v)), loudness = db => 10 ** (db / 20), copyOf = v => JSON.parse(JSON.stringify(v));
/** The order a bus's parts come in, and how each is made and set. Set with null, a part leaves the sound as it was. */
const MIX_PARTS = {
  echo: {
    make(a) { const d = a.createDelay(4), back = a.createGain(), tone = a.createBiquadFilter(); d.connect(tone); tone.connect(back); back.connect(d); return { first: d, last: tone, back }; },
    set(p, s, to) { to(p.first.delayTime, fit(s?.time, .001, 4, .3)); to(p.back.gain, s ? fit(s.again, 0, .95, .4) : 0); to(p.last.frequency, fit(s?.tone, 20, 20000, 4000)); }
  },
  reverb: { // a room is noise that dies away: 60 dB down by the end
    make(a) { const n = a.createConvolver(); return { first: n, last: n, of: '' }; },
    set(p, s, to, a) {
      const long = fit(s?.seconds, .05, 10, 1.8), tone = fit(s?.tone, 100, 20000, 5000), of = long + ' ' + tone; if (p.of === of) return; p.of = of; const n = Math.ceil(long * a.sampleRate), b = a.createBuffer(2, n, a.sampleRate), k = 1 - Math.exp(-2 * Math.PI * tone / a.sampleRate), any = seeded(7);
      for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let last = 0; for (let i = 0; i < n; i++) d[i] = last += ((any() * 2 - 1) * Math.exp(-6.9 * i / n) - last) * k; } p.first.buffer = b;
    }
  },
  filter: {
    make(a) { const n = a.createBiquadFilter(); return { first: n, last: n }; },
    set({ first: n }, s, to) { const high = (s ? s.type : n.type) === 'highpass'; n.type = high ? 'highpass' : 'lowpass'; to(n.frequency, fit(s?.frequency, 10, 22000, high ? 10 : 22000)); to(n.Q, fit(s?.q, 0, 30, 0)); }
  },
  eq: {
    make(a) { const all = ['lowshelf', 'peaking', 'highshelf'].map((type, i) => { const n = a.createBiquadFilter(); n.type = type; n.frequency.value = [200, 1200, 5000][i]; n.gain.value = 0; return n; }); all[0].connect(all[1]); all[1].connect(all[2]); return { first: all[0], last: all[2], all }; },
    set(p, s, to) { ['low', 'middle', 'high'].forEach((k, i) => to(p.all[i].gain, fit(s?.[k], -40, 24, 0))); }
  },
  compressor: {
    make(a) { const n = a.createDynamicsCompressor(); return { first: n, last: n }; },
    set({ first: n }, s, to) { to(n.threshold, s ? fit(s.threshold, -100, 0, -24) : 0); to(n.ratio, s ? fit(s.ratio, 1, 20, 4) : 1); to(n.knee, s ? fit(s.knee, 0, 40, 12) : 0); to(n.attack, fit(s?.attack, 0, 1, .005)); to(n.release, fit(s?.release, .01, 1, .2)); }
  }
}, BUS_KEYS = ['to', 'most', 'sends', 'duck', ...Object.keys(MIX_PARTS)];
/** Numbers that look random and come out the same each time from the same seed. */
function seeded(seed) { let s = seed >>> 0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

class Mixer {
  constructor(levels, volume, limiter) { Object.assign(this, { levels, volume, limiter, muted: false, sets: {}, shots: {}, shot: null, buses: {}, audio: null, main: null, meters: {} }); }
  names(...more) { return new Set([this.levels, this.sets, ...more].flatMap(o => Object.keys(o || {}))); }
  open(audio) { this.audio = audio; this.main = audio.createGain(); this.main.gain.value = this.loud(); this.limit(this.limiter); for (const n of this.names()) this.bus(n); }
  loud() { return this.muted ? 0 : this.volume; }
  /** The limiter only touches what is within a decibel or two of too loud. A browser's compressor makes everything louder to make up for itself, so that is taken off again. */
  limit(on) {
    this.limiter = !!on; if (!this.main) return; const { audio: a, main: m } = this; m.disconnect(); if (this.edge) this.edge.forEach(n => n.disconnect()); this.edge = null; let end = m;
    if (on && a.createDynamicsCompressor) { const c = a.createDynamicsCompressor(), g = a.createGain(), at = -1.5, ratio = 20; Object.entries({ threshold: at, knee: 0, ratio, attack: .001, release: .1 }).forEach(([k, v]) => { c[k].value = v; }); g.gain.value = loudness(.6 * (at - at / ratio)); m.connect(c); c.connect(g); this.edge = [c, g]; end = g; }
    end.connect(a.destination); this.end = end; if (this.meters.all) end.connect(this.meters.all);
  }
  /** What a bus is set to now: its own settings with the snapshot's laid over them. A snapshot's volume goes on top of the player's own, so it never undoes a volume slider. */
  now(name) {
    const own = this.sets[name] || {}, s = this.shot !== null && this.shots[this.shot][name], all = { ...own, volume: this.levels[name] ?? 1 };
    for (const [k, v] of Object.entries(s || {})) all[k] = k === 'volume' ? all.volume * fit(v, 0, 16, 1) : v && typeof v === 'object' ? { ...own[k], ...v } : v; return all;
  }
  /** The bus of that name, made if it has to be. */
  bus(name) { if (this.buses[name]) return this.buses[name]; this.levels[name] ??= 1; const n = this.audio.createGain(), b = this.buses[name] = { name, in: n, vol: n, parts: {}, sends: {}, to: null, duck: null, ducked: false }; n.gain.value = this.now(name).volume; this.tune(name, 0, true); return b; }
  /** Brings what is heard into line with the settings, over that many seconds. */
  tune(name, seconds = .02, fresh = false) {
    if (!this.audio) return; const b = this.bus(name), s = this.now(name), a = this.audio, blend = seconds > .1, slide = (p, v) => { if (seconds) this.glide(p, v, seconds); else p.value = v; }; let changed = fresh;
    for (const k in MIX_PARTS) {
      const P = MIX_PARTS[k], p = b.parts[k]; if (s[k] && !p) { const q = b.parts[k] = P.make(a); P.set(q, blend ? null : s[k], (n, v) => { n.value = v; }, a); if (blend) P.set(q, s[k], slide, a); changed = true; } // it comes in from doing nothing
      else if (!s[k] && p && !blend) { for (const n of [p.first, p.last, p.back, ...(p.all || [])]) if (n) n.disconnect(); delete b.parts[k]; changed = true; } else if (p) P.set(p, s[k] || null, slide, a);
    }
    const list = Object.keys(MIX_PARTS).map(k => b.parts[k]).filter(Boolean), sends = s.sends || {}, to = s.to || null; if (list.length && b.vol === b.in) { b.vol = a.createGain(); b.vol.gain.value = b.in.gain.value; b.in.gain.cancelScheduledValues(0); b.in.gain.value = 1; }
    if (s.duck && !b.duck) { b.duck = a.createGain(); changed = true; } if (to !== b.to) { b.to = to; changed = true; }
    for (const k of new Set([...Object.keys(sends), ...Object.keys(b.sends)])) { const v = fit(sends[k], 0, 4, 0); if (!b.sends[k]) { if (!v) continue; b.sends[k] = a.createGain(); b.sends[k].gain.value = 0; b.sends[k].connect(this.bus(k).in); changed = true; } slide(b.sends[k].gain, v); }
    if (!fresh) slide(b.vol.gain, s.volume); if (!changed) return;
    for (const n of [b.in, b.vol, b.duck, ...list.map(p => p.last)]) if (n) n.disconnect(); let end = b.in; for (const p of list) { if (p.back) p.last.connect(p.back); end.connect(p.first); end = p.last; } if (end !== b.vol) end.connect(b.vol); end = b.vol; if (b.duck) { end.connect(b.duck); end = b.duck; }
    b.end = end; end.connect(to ? this.bus(to).in : this.main); for (const k in b.sends) end.connect(b.sends[k]); if (this.meters[name]) end.connect(this.meters[name]);
  }
  /** From where it is to a new value, whatever it was on its way to: quick changes settle, slow ones go in a straight line. */
  glide(p, v, seconds) { const t = this.audio.currentTime, now = p.value; p.cancelScheduledValues(t); p.setValueAtTime(now, t); if (seconds <= .1) p.setTargetAtTime(v, t, seconds); else p.linearRampToValueAtTime(v, t + seconds); }
  /** Changes a bus. What is not named stays as it was, and null takes a thing away. */
  change(name, { volume, ...rest } = {}) {
    const was = this.sets[name], next = { ...was }; for (const [k, v] of Object.entries(rest)) { if (!BUS_KEYS.includes(k)) throw unsure(`A bus has no "${k}". It has volume, ${BUS_KEYS.join(', ')}.`); if (v == null || v === false) delete next[k]; else next[k] = copyOf(v); }
    this.sets[name] = next; if (this.loops(name)) { if (was) this.sets[name] = was; else delete this.sets[name]; throw unsure(`${name} would end up feeding itself.`); }
    this.levels[name] = volume === undefined ? this.levels[name] ?? 1 : fit(volume, 0, Infinity, 0); this.tune(name);
  }
  feeds(name) { return [this.sets, ...Object.values(this.shots)].flatMap(q => { const s = q[name]; return s ? [s.to, ...Object.keys(s.sends || {})] : []; }).filter(Boolean); }
  loops(name) { const seen = new Set, go = n => this.feeds(n).some(m => m === name || !seen.has(m) && (seen.add(m), go(m))); return go(name); }
  /** Keeps a snapshot, { bus: settings }: only what is different. */
  keep(name, buses) {
    for (const s of Object.values(buses)) for (const k of Object.keys(s)) if (k !== 'volume' && !BUS_KEYS.includes(k)) throw unsure(`A bus has no "${k}".`);
    const was = this.shots[name]; this.shots[name] = copyOf(buses); const bad = Object.keys(buses).find(n => this.loops(n)); if (bad) { if (was) this.shots[name] = was; else delete this.shots[name]; throw unsure(`${bad} would end up feeding itself.`); } if (this.shot === name) this.blend(name, .02);
  }
  /** Goes over to a snapshot, or with null back to the plain settings. */
  blend(shot, seconds) { if (shot !== null && !this.shots[shot]) throw unsure(`There is no snapshot called ${shot}.`); this.shot = shot; for (const n of this.names(shot === null ? null : this.shots[shot])) this.tune(n, Math.max(.02, seconds)); }
  /** Which buses have something to be heard in them. They, and those they lead to, are what others turn down for. */
  heard(names) {
    const on = new Set; for (let n of names) while (n && !on.has(n)) { on.add(n); n = this.buses[n]?.to; }
    for (const b of Object.values(this.buses)) if (b.duck) { const d = this.now(b.name).duck, want = !!d && [d.under].flat().some(n => on.has(n)); if (want === b.ducked) continue; b.ducked = want; b.duck.gain.setTargetAtTime(want ? fit(d.level, 0, 1, .3) : 1, this.audio.currentTime, Math.max(.001, (want ? fit(d.attack, 0, 10, .1) : fit(d?.release, 0, 10, .6)) / 3)); }
  }
  /** How loud a bus is at this moment, from 0 up: { peak, rms }. It is only listened to from the first time it is asked about. */
  level(name) {
    const a = this.audio, b = name === 'all' ? this : this.buses[name]; if (!a || !b) return { peak: 0, rms: 0 }; let m = this.meters[name]; if (!m) { m = this.meters[name] = a.createAnalyser(); m.fftSize = 1024; m.dots = new Float32Array(1024); b.end.connect(m); }
    m.getFloatTimeDomainData(m.dots); let peak = 0, sum = 0; for (const v of m.dots) { peak = Math.max(peak, Math.abs(v)); sum += v * v; } return { peak, rms: Math.sqrt(sum / 1024) };
  }
  save() { const buses = {}; for (const n of this.names()) buses[n] = { volume: this.levels[n] ?? 1, ...this.sets[n] }; return copyOf({ fuseMix: 1, volume: this.volume, limiter: this.limiter, buses, snapshots: this.shots }); }
  /** Puts a saved mix in place of this one. Buses it does not name go back to plain, and if any of it is wrong nothing changes. */
  load(d) {
    if (!d || d.fuseMix !== 1 || !d.buses || typeof d.buses !== 'object') throw unsure('That is not a saved mix this version can read.'); const test = new Mixer({}, 1, true); for (const [n, s] of Object.entries(d.buses)) test.change(n, s); for (const [n, s] of Object.entries(d.snapshots || {})) test.keep(n, s);
    for (const n of Object.keys(this.levels)) this.levels[n] = test.levels[n] ?? 1; Object.assign(this.levels, test.levels); this.sets = test.sets; this.shots = test.shots; this.shot = null; this.volume = fit(d.volume, 0, Infinity, 1); for (const n of this.names()) this.tune(n); if (this.main) this.glide(this.main.gain, this.loud(), .02); this.limit(d.limiter !== false);
  }
}
