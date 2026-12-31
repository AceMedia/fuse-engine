// Fuse Synth, part of Fuse Engine 0.10.0. MIT licence, (c) AceMedia. https://fuse.acemedia.ninja
(function (root) {
'use strict';
// ---- Fuse Synth: MIDI files and tiny tunes, played by a small synth or by a set of old handheld voices. A file of its own, so a page that has no use for it never loads it.
//   const synth = FuseSynth.create({ sound });                    // sound: from FuseEngine.sound()
//   synth.play(FuseSynth.readMidi(bytes), { loop: true });        // or readTune({ fuseTune: 1, ... })
// Nothing here is a recording. Every voice is worked out from waves, noise and envelopes.

const refuse = m => Object.assign(new Error(m), { name: 'FuseSynthError', code: 'unsupported' }), within = (v, lo, hi, or) => v == null || !Number.isFinite(+v) ? or : Math.min(hi, Math.max(lo, +v)), hertz = key => 440 * 2 ** ((key - 69) / 12);
const MOST = { bytes: 8 << 20, events: 1e6, notes: 2e5, seconds: 4 * 3600 };

// ---- reading MIDI files, types 0 and 1
/** Gives a tune: { notes: [{ on, off, channel, key, loud, pan, program, bends }], length, beats, tempos, warnings }, with times in seconds. */
function readMidi(source) {
  const d = source instanceof Uint8Array ? source : ArrayBuffer.isView(source) ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength) : new Uint8Array(source); if (d.length > MOST.bytes) throw refuse('This MIDI file is too big to be a tune.');
  let at = 0, end = d.length; const need = n => { if (at + n > end) throw refuse('This MIDI file is cut short or damaged.'); }, byte = () => { need(1); return d[at++]; }, u16 = () => byte() << 8 | byte(), u32 = () => (u16() * 65536 + u16()), word = () => { need(4); return String.fromCharCode(...d.subarray(at, at += 4)); }, long = () => { let v = 0; for (let i = 0; i < 4; i++) { const b = byte(); v = v << 7 | b & 127; if (b < 128) return v; } throw refuse('This MIDI file is damaged: a time in it is too long.'); };
  if (word() === 'RIFF') { at = 20; } else at = 0; if (word() !== 'MThd') throw refuse('This is not a MIDI file.'); const head = u32(), type = u16(), count = u16(), per = u16(); if (type > 1) throw refuse(type === 2 ? 'This MIDI file is type 2, a set of separate patterns, which is not supported. Save it as type 0 or 1.' : 'This is not a MIDI file.'); if (per & 0x8000) throw refuse('This MIDI file is timed in film frames, which is not supported. Save it timed in beats.'); if (!per || head < 6) throw refuse('This MIDI file is damaged.'); at += head - 6;
  const all = [], tempos = [[0, 500000]], metres = [], warnings = new Set; let seen = 0, tracks = 0, last = 0;
  while (at + 8 <= d.length && tracks < count) {
    const kind = word(), size = u32(), stop = at + size; if (kind !== 'MTrk') { at = Math.min(stop, d.length); continue; } if (stop > d.length) warnings.add('The end of the file is missing.'); end = Math.min(stop, d.length); tracks++; let tick = 0, was = 0;
    try {
      while (at < end) {
        tick += long(); let s = byte(); if (++seen > MOST.events) throw refuse('This MIDI file has too much in it to be a tune.'); if (s < 128) { if (!was) throw refuse('This MIDI file is damaged.'); s = was; at--; } else if (s < 240) was = s;
        if (s === 255) { const what = byte(), n = long(); need(n); if (what === 0x51 && n === 3) tempos.push([tick, Math.max(1, d[at] << 16 | d[at + 1] << 8 | d[at + 2])]); if (what === 0x58 && n >= 2) metres.push([tick, d[at], 2 ** Math.min(6, d[at + 1])]); at += n; if (what === 0x2F) break; }
        else if (s === 240 || s === 247) { const n = long(); need(n); at += n; was = 0; } else if (s > 240) throw refuse('This MIDI file is damaged.');
        else { const a = byte() & 127, b = s >= 192 && s < 224 ? 0 : byte() & 127; all.push([tick, all.length, s >> 4, s & 15, a, b]); } last = Math.max(last, tick);
      }
    } catch (e) { if (end < stop && /cut short/.test(e.message)) at = end; else throw e; } at = end; end = d.length;
  }
  if (!tracks) throw refuse('There is nothing to play in this MIDI file.'); if (tracks < count) warnings.add('Some tracks are missing.');
  // times: from ticks to seconds, by way of every change of tempo
  const map = []; for (const [t, us] of tempos.map((q, i) => [...q, i]).sort((a, b) => a[0] - b[0] || a[2] - b[2])) { const p = map[map.length - 1], s = p ? p.at + (t - p.tick) * p.each : 0; if (p && p.tick === t) map.pop(); map.push({ tick: t, at: s, each: us / 1e6 / per }); }
  const seconds = t => { let lo = 0, hi = map.length - 1; while (lo < hi) { const m = lo + hi + 1 >> 1; if (map[m].tick <= t) lo = m; else hi = m - 1; } return map[lo].at + (t - map[lo].tick) * map[lo].each; }; if (seconds(last) > MOST.seconds) throw refuse('This MIDI file goes on for hours, so it is probably damaged.');
  const C = Array.from({ length: 16 }, () => ({ program: 0, volume: 100, loud: 127, pan: 64, bend: 0, reach: 2, rpn: -1, foot: false, open: new Map, kept: [], bends: [] })), notes = [];
  const shut = (n, t) => { n.off = Math.max(n.on + .01, seconds(t)); }, off = (c, key, t) => { const q = c.open.get(key); if (!q || !q.length) return; const n = q.shift(); if (c.foot) c.kept.push(n); else shut(n, t); }, lift = (c, t) => { for (const n of c.kept) shut(n, t); c.kept = []; };
  for (const [t, , kind, ch, a, b] of all.sort((p, q) => p[0] - q[0] || p[1] - q[1])) {
    const c = C[ch]; if (kind === 9 && b) { if (notes.length >= MOST.notes) throw refuse('This MIDI file has too many notes in it to be a tune.'); const n = { on: seconds(t), off: 0, channel: ch, key: a, loud: (b * c.volume * c.loud / 2048383) ** 1.5, pan: Math.max(-1, (c.pan - 64) / 63), program: c.program, drum: ch === 9, bends: c.bends }; notes.push(n); if (!c.open.has(a)) c.open.set(a, []); c.open.get(a).push(n); }
    else if (kind === 8 || kind === 9) off(c, a, t); else if (kind === 12) c.program = a; else if (kind === 14) { c.bends.push([seconds(t), ((a | b << 7) - 8192) / 8192 * c.reach * 100]); }
    else if (kind === 11) { if (a === 7) c.volume = b; else if (a === 11) c.loud = b; else if (a === 10) c.pan = b; else if (a === 101) c.rpn = b * 128 | c.rpn & 127; else if (a === 100) c.rpn = c.rpn & ~127 | b; else if (a === 6 && c.rpn === 0) c.reach = Math.min(24, b); else if (a === 64) { c.foot = b >= 64; if (!c.foot) lift(c, t); } else if (a === 121) { c.foot = false; lift(c, t); c.loud = 127; c.bends.push([seconds(t), 0]); } else if (a === 120 || a === 123) { c.foot = false; lift(c, t); for (const k of c.open.keys()) while (c.open.get(k).length) off(c, k, t); } else if (a === 0 && b || a === 32 && b) warnings.add('It asks for other banks of instruments. The usual ones are used.'); }
    else if (kind === 10 || kind === 13) warnings.add('Pressure on the keys is left out.');
  }
  for (const c of C) { lift(c, last); for (const q of c.open.values()) for (const n of q) shut(n, last); } if (!notes.length) throw refuse('There are no notes in this MIDI file.');
  return { notes, length: Math.max(seconds(last), notes.reduce((m, n) => Math.max(m, n.off), 0)), tempos: map.map(m => ({ at: m.at, bpm: 60 / (m.each * per) })), metres: metres.map(([t, top, under]) => ({ at: seconds(t), beats: top, of: under })), warnings: [...warnings] };
}

// ---- a tune written by hand: { fuseTune: 1, tempo, steps, loop, channels: [{ voice, notes: 'C4 - E4 . G4>C5' }] }
const STEPS = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }, DRUMS = { k: 36, s: 38, h: 42, o: 46, c: 49, t: 45, l: 41, p: 39 };
function keyOf(name, whole) { const m = /^([a-g])([#b]?)(-?\d)$/i.exec(name); if (!m) throw refuse(`"${whole}" is not a note. Notes are like C4, F#3 or Bb5.`); return 12 * (+m[3] + 1) + STEPS[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] ? -1 : 0); }
/** One step each, split by spaces. C4: a note. -: it goes on. .: quiet. |: only for reading. C4>G4 slides, C4:E4:G4 goes round them fast, C4~ wavers, C4! is louder, C4*3 lasts three steps. For drums: k s h o c t l p. */
function readTune(d) {
  if (!d || d.fuseTune !== 1 || !Array.isArray(d.channels)) throw refuse('That is not a tune this version can read.'); const tempo = within(d.tempo, 20, 999, 120), each = 60 / tempo / within(d.steps, 1, 64, 4), notes = []; let long = 0;
  d.channels.forEach((c, channel) => {
    const drum = c.voice === 'drums', voice = drum ? null : voiceOf(c); let at = 0, n = null; for (const word of String(c.notes || '').split(/\s+/)) {
      if (!word || /^\|+$/.test(word)) continue; const [, body, times] = /^(.*?)(?:\*(\d{1,3}))?$/.exec(word), steps = Math.max(1, +(times || 1)); if (notes.length > MOST.notes || at > 1e6) throw refuse('This tune is too long.');
      if (body === '-') { if (n) n.off += steps * each; } else if (body === '.') n = null; else { const loud = body.includes('!') ? 1 : .8, waver = body.includes('~'), plain = body.replace(/[!~]/g, ''), [from, to] = plain.split('>'), all = from.split(':').map(k => drum ? DRUMS[k] ?? (() => { throw refuse(`"${word}" is not a drum. They are ${Object.keys(DRUMS).join(' ')}.`); })() : keyOf(k, word)); n = { on: at * each, off: (at + steps) * each, channel, key: all[0], loud, pan: within(c.pan, -1, 1, 0), drum, voice, bends: [], waver, slide: to ? keyOf(to, word) : null, chord: all.length > 1 ? all.map(k => k - all[0]) : null }; notes.push(n); } at += steps;
    } long = Math.max(long, at * each);
  });
  const loop = Array.isArray(d.loop) ? d.loop.map(s => within(s, 0, 1e6, 0) * each) : !!d.loop; if (Array.isArray(loop) && !(loop[1] > loop[0])) throw refuse('The tune has to loop from one step to a later one.'); if (!notes.length) throw refuse('There are no notes in this tune.'); notes.sort((a, b) => a.on - b.on);
  return { notes, length: long, loop, tempos: [{ at: 0, bpm: tempo }], metres: [], warnings: [], volumes: d.channels.map(c => within(c.volume, 0, 4, 1)) };
}

// ---- voices. a, d, s, r: seconds to come in and to settle, how loud it stays, seconds to go. cut: where the filter is, in times the note's own pitch, and open: how much further it starts. two: a second wave, that far off in cents
const V = (wave, a, d, s, r, loud = 1, more = {}) => ({ wave, a, d, s, r, loud, ...more });
const FAMILIES = [
  V('triangle', .003, 1.2, 0, .15, 1.1, { two: 3, cut: 6, open: 8 }), V('sine', .001, 1, 0, .4, 1, { two: 1902 }), V('square', .01, .1, .8, .06, .45, { cut: 6 }), V('triangle', .002, .8, 0, .12, 1.2, { two: -5, cut: 5, open: 8 }), V('triangle', .004, .5, .35, .08, 1.5, { cut: 4, open: 6 }), V('sawtooth', .12, .2, .85, .2, .4, { two: 7, cut: 5, waver: 1 }), V('sawtooth', .16, .2, .85, .3, .4, { two: -9, cut: 4 }), V('sawtooth', .03, .15, .75, .1, .45, { cut: 4, open: 4 }),
  V('square', .03, .1, .85, .08, .4, { cut: 4, waver: 1 }), V('sine', .04, .1, .9, .1, .9, { waver: 1 }), V('sawtooth', .005, .2, .7, .08, .4, { two: 8, cut: 8, open: 6 }), V('sawtooth', .4, .5, .8, .8, .35, { two: 11, cut: 3 }), V('triangle', .3, .6, .7, 1, .7, { two: 1207, cut: 6 }), V('sawtooth', .002, .5, .05, .1, .6, { cut: 7, open: 10 }), V('sine', .001, .35, 0, .15, 1.1, { two: 702 }), V('sawtooth', .1, .5, .4, .4, .3, { two: 50, cut: 3 })
];
const NAMED = { piano: 0, bell: 1, organ: 2, guitar: 3, bass: 4, strings: 5, choir: 6, brass: 7, reed: 8, flute: 9, lead: 10, pad: 11, glass: 12, pluck: 13, block: 14 }, HAND = { pulse: 1, wave: 1, noise: 1 }, SOFT = [15, 15, 14, 13, 11, 9, 6, 3, 0, 0, 3, 6, 9, 11, 13, 14, 15, 15, 14, 13, 11, 9, 6, 3, 0, 0, 3, 6, 9, 11, 13, 14];
/** A channel's own voice: one by name, with anything about it changed. pulse has duty (0.125, 0.25, 0.5, 0.75), wave has shape (32 numbers from 0 to 15), noise has short. */
function voiceOf(c) {
  const name = c.voice ?? 'pulse', own = {}; for (const [k, from, hi] of [['a', 'attack', 10], ['d', 'decay', 20], ['s', 'sustain', 1], ['r', 'release', 10]]) if (c[from] != null) own[k] = within(c[from], 0, hi, 0);
  if (HAND[name]) { const shape = name === 'wave' ? Array.isArray(c.shape) ? c.shape.slice(0, 64).map(v => within(v, 0, 15, 0)) : SOFT : name === 'pulse' ? pulse(within(c.duty, .05, .95, .5)) : null; return { chip: name, shape, short: !!c.short, a: 0, d: name === 'noise' ? .15 : 0, s: name === 'noise' ? 0 : 1, r: 0, loud: name === 'wave' ? .55 : .35, fast: within(c.arpeggio, 5, 120, 60), ...own }; }
  if (!(name in NAMED)) throw refuse(`There is no voice called ${name}. There are ${[...Object.keys(HAND), ...Object.keys(NAMED), 'drums'].join(', ')}.`); return { ...FAMILIES[NAMED[name]], fast: within(c.arpeggio, 5, 120, 60), ...own };
}
const pulse = duty => Array.from({ length: 32 }, (_, i) => i < duty * 32 ? 15 : 0);
const CHIPS = [[.5], [.25], [.5], [.25], null, [.25], [.25], [.5], [.25], [.5], [.5], [.25], [.25], [.125], [.125], [.125]].map(q => voiceOf(q ? { voice: 'pulse', duty: q[0] } : { voice: 'wave' }));
/** A MIDI tune for the handheld voices: notes struck together on one channel go round fast instead, as those machines did it. */
function forChips(notes) { const out = [], by = new Map; for (const n of notes) { if (n.drum || n.voice) { out.push(n); continue; } const id = n.channel + ' ' + Math.round(n.on * 50), f = by.get(id); if (f) { f.keys.push(n.key); f.off = Math.max(f.off, n.off); continue; } const c = { ...n, keys: [n.key] }; by.set(id, c); out.push(c); } for (const n of out) if (n.keys) { n.keys = [...new Set(n.keys)].sort((a, b) => a - b).slice(0, 6); n.key = n.keys[0]; n.chord = n.keys.length > 1 ? n.keys.map(k => k - n.key) : null; } return out; }

class Voices { // what makes the sound, for one AudioContext
  constructor(audio) { this.audio = audio; this.waves = new Map; }
  /** A wave from its steps, without the parts that are too high to be heard, which would come out as other notes. */
  wave(steps) { const id = steps.join(); if (this.waves.has(id)) return this.waves.get(id); const N = steps.length, K = 96, re = new Float32Array(K), im = new Float32Array(K); for (let k = 1; k < K; k++) for (let i = 0; i < N; i++) { const a = 2 * Math.PI * k * i / N, b = 2 * Math.PI * k * (i + 1) / N, v = steps[i] / 7.5 - 1; re[k] += v * (Math.sin(b) - Math.sin(a)) / (Math.PI * k); im[k] += v * (Math.cos(a) - Math.cos(b)) / (Math.PI * k); } const w = this.audio.createPeriodicWave(re, im, { disableNormalization: true }); this.waves.set(id, w); return w; }
  /** Noise as those machines made it: a row of bits that feeds back on itself, 32767 long or, for a harsher sound, 127. */
  noise(short) { const id = short ? 'short' : 'long'; if (this[id]) return this[id]; const n = short ? 127 : 32767, b = this[id] = this.audio.createBuffer(1, n * (short ? 64 : 1), this.audio.sampleRate), d = b.getChannelData(0); let r = 0x7fff; for (let i = 0; i < d.length; i++) { const bit = (r ^ r >> 1) & 1; r = r >> 1 | bit << 14; if (short) r = r & ~64 | bit << 6; d[i] = r & 1 ? .6 : -.6; } return b; }
  hiss(t, end, { rate = 1, short = false } = {}) { const n = this.audio.createBufferSource(); n.buffer = this.noise(short); n.loop = true; n.playbackRate.value = rate; n.start(t); n.stop(end); return n; }
  filter(type, frequency, q = .7) { const f = this.audio.createBiquadFilter(); f.type = type; f.frequency.value = Math.min(frequency, this.audio.sampleRate * .45); f.Q.value = q; return f; }
  /** One note. Gives { end, stop(t) }: what is made for it always has an end, so nothing can stick. */
  note(n, voice, t, long, key, out, curve) {
    const { audio } = this, g = audio.createGain(), e = g.gain, top = n.loud * voice.loud * .5, off = t + long, end = off + Math.max(.004, voice.r) + .01, made = []; g.connect(out);
    e.setValueAtTime(0, t); if (voice.chip) { // loudness goes in sixteen steps, sixty-four times a second at the quickest
      const at = x => x < voice.a ? x / voice.a : Math.max(voice.s, voice.d ? 1 - (x - voice.a) / voice.d * (1 - voice.s) : voice.s); let was = -1; for (let i = 0; i < 1280; i++) { const x = i / 64; if (x >= long) break; const v = Math.round(at(x) * 15) / 15; if (v !== was) { e.setTargetAtTime(v * top, t + x, .0004); was = v; } if (x > voice.a + voice.d) break; } e.setTargetAtTime(0, off, Math.max(.001, voice.r / 5));
    } else { const a = Math.min(voice.a, long); e.linearRampToValueAtTime(top, t + Math.max(.001, a)); e.setTargetAtTime(top * voice.s, t + Math.max(.001, a), Math.max(.01, voice.d / 3)); e.setTargetAtTime(0, off, Math.max(.002, voice.r / 5)); }
    const f = hertz(key); if (voice.chip === 'noise') made.push(this.hiss(t, end, { rate: Math.min(8, f / 440), short: voice.short })); else {
      for (const cents of voice.two == null ? [0] : [0, voice.two]) { const o = audio.createOscillator(); if (voice.shape) o.setPeriodicWave(this.wave(voice.shape)); else o.type = voice.wave; o.frequency.setValueAtTime(f, t); o.detune.value = cents; if (n.slide != null) o.frequency.exponentialRampToValueAtTime(f * 2 ** ((n.slide - n.key) / 12), off); if (n.chord) { const step = 1 / (voice.fast || 60); for (let i = 1; i * step < long && i < 4096; i++) o.frequency.setValueAtTime(f * 2 ** (n.chord[i % n.chord.length] / 12), t + i * step); } if (curve) for (const [x, c] of curve) o.detune.setValueAtTime(cents + c, Math.max(t, x)); made.push(o); }
      if (n.waver || voice.waver && long > .3) { const l = audio.createOscillator(), d = audio.createGain(); l.frequency.value = 5.5; d.gain.setValueAtTime(0, t); d.gain.linearRampToValueAtTime(n.waver ? 30 : 9, t + (n.waver ? .1 : .5)); l.connect(d); for (const o of made) d.connect(o.detune); made.push(l); l.lfo = true; } for (const o of made) { o.start(t); o.stop(end); }
    }
    let into = g; if (voice.cut) { const c = this.filter('lowpass', f * voice.cut + 300); if (voice.open) { const hi = Math.min(audio.sampleRate * .45, f * (voice.cut + voice.open * n.loud) + 300); c.frequency.setValueAtTime(hi, t); c.frequency.setTargetAtTime(Math.min(hi, f * voice.cut + 300), t, .12); } c.connect(g); into = c; } for (const o of made) if (!o.lfo) o.connect(into);
    made[0].onended = () => g.disconnect(); return { end, stop: at => { e.cancelScheduledValues(at); e.setTargetAtTime(0, at, .008); for (const o of made) try { o.stop(at + .06); } catch { /* over already */ } } };
  }
  drum(n, t, out, chip) {
    const { audio } = this, g = audio.createGain(), k = n.key, made = []; g.connect(out); const top = n.loud * .7, hit = (loud, long, node, at = t) => { const e = audio.createGain(); e.gain.setValueAtTime(0, t); e.gain.setValueAtTime(loud * top, at); e.gain.setTargetAtTime(0, at + .001, long / 4); node.connect(e); e.connect(g); return e; }, sweep = (from, to, fast, long, loud, type = 'sine') => { const o = audio.createOscillator(); o.type = chip ? 'square' : type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + fast); o.start(t); o.stop(t + long); made.push(o); hit(loud * (chip ? .35 : 1), long, o); return t + long; }, hiss = (type, f, long, loud, more) => { const h = this.hiss(t, t + long, more); made.push(h); if (chip) hit(loud * .6, long, h); else { const q = this.filter(type, f); h.connect(q); hit(loud, long, q); } return t + long; };
    let end; if (k === 35 || k === 36) end = sweep(150, 45, .09, .32, 1.2); else if (k === 37 || k >= 75 && k <= 77) end = sweep(k === 37 ? 1700 : 2300 - (k - 75) * 500, 900, .02, .06, .5, 'triangle'); else if (k === 38 || k === 40) { sweep(230, 160, .05, .13, .5, 'triangle'); end = hiss('highpass', 1500, .22, .55); } else if (k === 39) { end = hiss('bandpass', 1500, .2, .9); }
    else if (k === 42 || k === 44 || k === 69 || k === 70 || k === 82) end = hiss('highpass', 8000, .06, .4, { rate: 2 }); else if (k === 46) end = hiss('highpass', 7500, .4, .35, { rate: 2 }); else if ([49, 51, 52, 53, 55, 57, 59].includes(k)) end = hiss('highpass', k === 51 || k === 53 || k === 59 ? 9000 : 5000, k === 51 || k === 53 || k === 59 ? .7 : 1.4, .3, { rate: 2 }); else if (k === 56 || k === 67 || k === 68) end = sweep(k === 68 ? 650 : 800, k === 68 ? 640 : 790, .1, .25, .35, 'square');
    else { const f = 75 + Math.max(0, Math.min(20, k - 41)) * 14; end = sweep(f * 1.6, f, .1, .3, .9); } made[0].onended = () => setTimeout(() => g.disconnect(), 1500); return { end, stop: at => { g.gain.setTargetAtTime(0, at, .008); for (const o of made) try { o.stop(at + .06); } catch { /* over already */ } } };
  }
}

/** sound: from FuseEngine.sound(). group: the one it goes to. voices: 'synth', or 'chip' for two pulses, a wave and noise. most: notes at once. ahead: seconds planned ahead of time. */
function create({ sound, group = 'music', voices = 'synth', most = 48, ahead = .15 } = {}) {
  if (!sound || typeof sound.out !== 'function') throw refuse('Fuse Synth needs the sound it plays through: FuseSynth.create({ sound }).'); let kit = null; const playing = new Set;
  function play(tune, { loop = tune.loop ?? false, volume = 1, tempo = 1, key = 0, from = 0, group: into = group, voices: set = voices, onBeat = null } = {}) {
    const way = sound.out(into); if (!way) return { get playing() { return false; }, get time() { return 0; }, get beat() { return 0; }, stop() {}, seek() {}, tempo() {}, key() {}, volume() {}, channel() {} };
    const { audio, to } = way; if (!kit || kit.audio !== audio) kit = new Voices(audio); const chip = set === 'chip', notes = [...(chip ? forChips(tune.notes) : tune.notes)].sort((a, b) => a.on - b.on), round = Array.isArray(loop) ? loop : loop ? [0, tune.length] : null, whole = typeof audio.startRendering === 'function', main = audio.createGain(), ways = new Map; main.gain.value = within(volume, 0, 8, 1); main.connect(to);
    let speed = within(tempo, .1, 8, 1), shift = within(key, -48, 48, 0), zero = audio.currentTime + (whole ? 0 : .03), base = within(from, 0, tune.length, 0), next = 0, laps = 0, over = false, timer = 0, sounding = [], beat = 0;
    const lap = () => round ? round[1] - round[0] : 0, when = s => zero + (s - base) / speed, now = () => base + Math.max(0, audio.currentTime - zero) * speed, find = s => { let i = notes.findIndex(n => n.on >= s - 1e-6); return i < 0 ? notes.length : i; }, fold = s => round && s >= round[1] ? round[0] + (s - round[0]) % lap() : s;
    const channel = (i, pan) => { let c = ways.get(i); if (!c) { const g = audio.createGain(), p = audio.createStereoPanner ? audio.createStereoPanner() : null; g.gain.value = tune.volumes ? tune.volumes[i] : 1; if (p) { g.connect(p); p.connect(main); } else g.connect(main); ways.set(i, c = { g, p }); } if (c.p && c.pan !== pan) { c.pan = pan; c.p.pan.setValueAtTime(pan, audio.currentTime); } return c.g; };
    const beats = s => { let n = 0; const T = tune.tempos; for (let i = 0; i < T.length && T[i].at < s; i++) n += (Math.min(s, T[i + 1] ? T[i + 1].at : Infinity) - T[i].at) * T[i].bpm / 60; return n; };
    function plan() { // on the audio's own clock, so a slow frame does not put it out
      if (over) return; if (audio.state === 'closed') { end(); return; } const t0 = audio.currentTime, until = now() + (whole ? 1e9 : ahead * speed); sounding = sounding.filter(v => v.end > t0); let count = 0;
      for (;;) {
        if (next >= notes.length || round && notes[next].on >= round[1] - 1e-6) { if (!round || ++count > (whole ? 200 : 4)) break; next = find(round[0]); if (next >= notes.length || notes[next].on >= round[1]) break; laps++; continue; }
        const n = notes[next], s = n.on + laps * lap(); if (s > until || whole && when(s) > audio.length / audio.sampleRate) break; next++; const t = Math.max(t0, when(s)); if (when(s) < t0 - .1) continue; // too late to be any use
        const long = Math.max(.01, (n.off - n.on) / speed), out = channel(n.channel, n.pan); if (sounding.length >= most) sounding.shift().stop(t);
        if (n.drum) { sounding.push(kit.drum(n, t, out, chip)); continue; } const v = n.voice || (chip ? CHIPS[n.program >> 3] : FAMILIES[n.program >> 3]), B = n.bends || []; let curve = null; if (B.length) { curve = []; let was = 0; let lo = 0, hi = B.length; while (lo < hi) { const m = lo + hi >> 1; if (B[m][0] <= n.on) lo = m + 1; else hi = m; } if (lo) was = B[lo - 1][1]; for (; lo < B.length && B[lo][0] < n.off; lo++) curve.push([t + (B[lo][0] - n.on) / speed, B[lo][1]]); curve.unshift([t, was]); } sounding.push(kit.note(n, v, t, long, Math.min(135, Math.max(0, n.key + shift)), out, curve));
      }
      if (onBeat && !whole) { const b = Math.floor(beats(fold(now()))); if (b !== beat) { beat = b; onBeat(b); } } if (!round && now() > tune.length + 1 && !whole) end();
    }
    const hush = () => { const t = audio.currentTime; for (const v of sounding) v.stop(t); sounding = []; }, end = () => { if (over) return; over = true; clearInterval(timer); playing.delete(me); setTimeout(() => main.disconnect(), 300); }, again = (s, fast = speed) => { hush(); base = s; zero = audio.currentTime + .01; speed = fast; laps = 0; next = find(s); plan(); };
    const me = {
      get playing() { return !over; }, /** Where it is in the tune, in the tune's own seconds, and in beats. */ get time() { return fold(now()); }, get beat() { return beats(fold(now())); },
      stop(fade = .03) { if (over) return; const t = audio.currentTime, f = Math.max(.005, fade); over = true; clearInterval(timer); playing.delete(me); main.gain.setTargetAtTime(0, t, f / 5); for (const v of sounding) v.stop(t + f); setTimeout(() => main.disconnect(), f * 1000 + 300); },
      seek(s) { if (!over) again(within(s, 0, tune.length, 0)); }, /** 1 is as it was written. */ tempo(x) { base = now(); zero = Math.max(zero, audio.currentTime); speed = within(x, .1, 8, 1); }, /** Up or down by that many semitones, from the next notes on. */ key(k) { shift = within(k, -48, 48, 0); }, volume(v) { main.gain.setTargetAtTime(within(v, 0, 8, 1), audio.currentTime, .02); },
      /** One channel's volume. */ channel(i, v) { channel(i, ways.get(i)?.pan ?? 0).gain.setTargetAtTime(within(v, 0, 8, 1), audio.currentTime, .02); }
    }; playing.add(me); next = find(base); plan(); if (!whole) timer = setInterval(plan, 25); return me;
  }
  return { play, /** Stops everything it is playing. */ stop(fade) { for (const p of [...playing]) p.stop(fade); } };
}

const FuseSynth = { readMidi, readTune, create };
if (typeof module !== 'undefined' && module.exports) module.exports = FuseSynth; else root.FuseSynth = FuseSynth;
})(typeof globalThis !== 'undefined' ? globalThis : this);
