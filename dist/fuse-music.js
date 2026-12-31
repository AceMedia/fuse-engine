// Fuse Music, part of Fuse Engine 0.10.0. MIT licence, (c) AceMedia. https://fuse.acemedia.ninja
(function (root) {
'use strict';
// ---- Fuse Music: music that follows a game. Sections with an intro, a loop and an ending; layers that keep together; changes and stingers that wait for the beat.
//   const music = FuseMusic.create({ sound }), piece = await music.open({ tempo: 120, sections: { calm: { layers: { pads: 'pads.ogg', drums: 'drums.ogg' }, loop: true } } });
//   piece.play('calm'); piece.go('fight', { at: 'bar' });
// Everything is put on the audio clock the moment it is asked for, so a slow frame does not put it out. Layers are opened whole: streams cannot be kept exactly together.

class FuseMusicError extends Error { constructor(m) { super(m); this.name = 'FuseMusicError'; this.code = 'unsupported'; } }
const refuse = m => new FuseMusicError(m), within = (v, lo, hi, or) => Number.isFinite(+v) && v != null ? Math.min(hi, Math.max(lo, +v)) : or, SMALL = 1e-7;
/** A number a game keeps, such as danger, to how loud a layer is: [from, to] rises between the two, and [[number, loudness], ...] goes through each. */
function loudAt(curve, x) {
  if (!Array.isArray(curve) || !curve.length) return x; const C = Array.isArray(curve[0]) ? curve : [[curve[0], 0], [curve[1], 1]]; if (x <= C[0][0]) return C[0][1];
  for (let i = 1; i < C.length; i++) if (x < C[i][0]) { const [a, b] = [C[i - 1], C[i]]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); } return C[C.length - 1][1];
}
/** One section with its times worked out, in seconds from the beginning of its files. A time is a number of seconds, { bar } or { beat }, counted from 0 at `start`, the first beat. */
function sectionOf(name, s, all) {
  if (!s || typeof s !== 'object' || !s.layers && !s.source) throw refuse(`The section ${name} needs layers, or one source.`); const tempo = +(s.tempo ?? all.tempo ?? 120), beats = +(s.beats ?? all.beats ?? 4), start = +(s.start ?? 0);
  if (!(tempo >= 10 && tempo <= 1000)) throw refuse(`${name} needs a tempo in beats a minute, from 10 to 1000.`); if (!Number.isInteger(beats) || beats < 1 || beats > 64) throw refuse(`${name} needs a whole number of beats to a bar.`); if (!(start >= 0)) throw refuse(`${name} has to start at 0 seconds or later.`);
  const beat = 60 / tempo, time = (v, what) => { const t = typeof v === 'number' ? v : v && v.bar != null ? start + v.bar * beats * beat : v && v.beat != null ? start + v.beat * beat : NaN; if (!(t >= 0)) throw refuse(`${what} of ${name} must be seconds, { bar } or { beat }.`); return t; };
  let loop = null; if (Array.isArray(s.loop)) { loop = s.loop.map(v => time(v, 'The loop')); if (!(loop[1] - loop[0] > .02)) throw refuse(`${name} has to loop from one time to a later one.`); } else if (s.loop) loop = true;
  const layers = {}; for (const [k, l] of Object.entries(s.layers || { main: s.source })) { const o = l && typeof l === 'object' && 'source' in l ? l : { source: l }; if (!o.source) throw refuse(`The layer ${k} of ${name} needs a sound.`); layers[k] = { volume: within(o.volume, 0, 8, 1), by: o.by ?? null, curve: o.curve ?? null, source: o.source }; }
  return { name, tempo, beats, start, beat, loop, layers, length: s.length == null ? null : time(s.length, 'The length'), markers: Object.entries(s.markers || {}).map(([k, v]) => [k, time(v, 'A marker')]).sort((a, b) => a[1] - b[1]), next: s.next ?? null, ending: s.ending ?? all.ending ?? null, go: s.go || {} };
}

/** Where one run through a section is at a time on the audio clock, going round with its loop. A run: { s, at: when it began, from: where in the section, round: [a, b] or null, end } */
const elapsed = (r, t) => r.from + t - r.at, foldIn = (r, e) => r.round && e >= r.round[1] - SMALL ? r.round[0] + Math.max(0, e - r.round[0]) % (r.round[1] - r.round[0]) : e;
/** The next time, from t on, that a run comes to: 'beat', 'bar', 'end' (of the loop, or of the section) or a marker. Null if it never does. */
function nextTime(r, t, what) {
  t = Math.max(t, r.at); const { s } = r, stop = r.round ? r.round[1] : r.end; if (what === 'now') return t; let e = elapsed(r, t); if (!r.round && e > stop + SMALL) return null; let p = foldIn(r, e); if (r.round && r.round[1] - p < SMALL) p = r.round[0]; if (what === 'end') return t + stop - p;
  const step = what === 'beat' ? s.beat : what === 'bar' ? s.beat * s.beats : 0, marks = step ? null : s.markers.filter(m => what === 'marker' || m[0] === what).map(m => m[1]); if (marks && !marks.length) throw refuse(`${s.name} has no marker called ${what}. A change can wait for now, beat, bar, end, marker, or a marker's name.`);
  const after = q => step ? s.start + Math.max(0, Math.ceil((q - s.start) / step - SMALL * 10)) * step : marks.find(m => m >= q - SMALL) ?? Infinity; let g = after(p); if (g < stop - SMALL || !r.round && g <= stop + SMALL) return t + g - p; if (!r.round) return null;
  t += stop - p; g = after(r.round[0]); return g < stop - SMALL ? t + g - r.round[0] : step ? t : null; // round again; a loop shorter than a bar counts as one
}

/** sound: from FuseEngine.sound(). group: the volume group it goes to. */
function create({ sound, group = 'music' } = {}) {
  if (!sound || typeof sound.out !== 'function' || typeof sound.buffer !== 'function') throw refuse('Fuse Music needs the sound it plays through: FuseMusic.create({ sound }), from Fuse Engine 0.10 or newer.'); const open = new Set; let made = 0;
  /**
   * Opens a piece: { tempo, beats, sections: { name: { layers, loop, start, length, tempo, beats, markers, next, ending, go } }, stingers, ending }. Gives it once all its files are open.
   */
  async function piece(def) {
    if (!def || !def.sections || !Object.keys(def.sections).length) throw refuse('A piece needs sections: { calm: { layers: { drums: address } } }.'); const S = {}, id = `music ${++made}`, mine = [], kept = []; for (const k in def.sections) S[k] = sectionOf(k, def.sections[k], def); const need = (k, why) => { if (k != null && !S[k]) throw refuse(`${why} ${k}, and there is no section called that.`); return k; };
    for (const s of Object.values(S)) { need(s.next, `${s.name} leads to`); need(s.ending, `${s.name} ends with`); for (const [k, g] of Object.entries(s.go)) { need(k, `${s.name} goes to`); need(g.through, `${s.name} goes through`); } }
    const get = async (k, source) => { let name = source; if (typeof source !== 'string' || !sound.has(source)) { name = `${id} ${k}`; sound.add(name, source, { stream: false }); mine.push(name); } else if (!kept.includes(name)) kept.push(name); const b = await sound.buffer(name); if (!b) throw refuse(`${k} could not be opened. ${sound.problems[sound.problems.length - 1] || ''}`.trim()); return b; };
    const letGo = () => { for (const n of kept) sound.buffer(n, false); for (const n of mine) sound.remove(n); }, stings = {}, bufs = new Set, problems = []; let way = sound.out(group);
    if (way) try { await Promise.all([...Object.values(S).flatMap(s => Object.entries(s.layers).map(async ([k, l]) => { bufs.add(l.buffer = await get(`${s.name} ${k}`, l.source)); })), ...Object.entries(def.stingers || {}).map(async ([k, v]) => { bufs.add(stings[k] = await get(k, v)); })]); } catch (e) { letGo(); throw e; }
    const audio = way && way.audio, rate = audio ? audio.sampleRate : 48000, dot = t => Math.round(t * rate) / rate, whole = !!audio && typeof audio.startRendering === 'function', finish = whole ? audio.length / rate : Infinity;
    for (const s of Object.values(S)) { const long = Object.values(s.layers).map(l => l.buffer ? l.buffer.duration : 0), most = Math.max(...long); if (s.loop === true) s.loop = [0, s.length ?? most]; if (s.loop) { s.loop = s.loop.map(dot); if (way && s.loop[1] > Math.min(...long) + 1 / rate) { problems.push(`The loop of ${s.name} goes on after its shortest layer ends, at ${Math.min(...long).toFixed(3)} seconds.`); s.loop[1] = dot(Math.min(...long)); if (s.loop[1] <= s.loop[0]) { letGo(); throw refuse(`${s.name} has a layer that ends before its loop begins.`); } } } s.all = most; s.length = dot(Math.min(s.length ?? most, most)); }

    const main = audio && audio.createGain(), ears = {}, numbers = {}, ask = {}, runs = [], ringing = new Set; if (main) main.connect(way.to); let timer = 0, over = false, dipped = 0, playing = false;
    const now = () => audio ? audio.currentTime : 0, emit = (k, d) => { for (const f of [...ears[k] || []]) try { f(d); } catch (e) { console.error(e); } }, soon = () => now() + (whole ? 0 : .02);
    // Loudness as straight lines between times, kept here too, as a browser will not say what a value will be later
    const line = v => ({ p: [[0, v]] }), worth = (l, t) => { const P = l.p; let i = P.length - 1; while (i > 0 && P[i][0] > t) i--; const a = P[i], b = P[i + 1]; return b && t > a[0] ? a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]) : a[1]; };
    const bendTo = (l, v, t, seconds) => { const from = worth(l, t), P = l.p.filter(q => q[0] < t); while (P.length > 1 && P[1][0] < now() - 1) P.shift(); P.push([t, from], [t + Math.max(.005, seconds), v]); l.p = P; }, put = (l, param) => { const t = now(); param.cancelScheduledValues(t); param.setValueAtTime(worth(l, t), t); for (const [at, v] of l.p) if (at > t) param.linearRampToValueAtTime(v, at); };
    const wants = (k, l) => (ask[k] ?? 1) * l.volume * (l.by == null ? 1 : within(loudAt(l.curve, numbers[l.by] ?? 0), 0, 8, 0)); for (const s of Object.values(S)) for (const [k, l] of Object.entries(s.layers)) l.line = line(wants(k, l));
    const level = (test, t, seconds) => { for (const s of Object.values(S)) for (const [k, l] of Object.entries(s.layers)) if (test(k, l)) { bendTo(l.line, wants(k, l), t, seconds); for (const r of runs) if (r.s === s) put(l.line, r.gains[k].gain); } };

    // Puts a section on the clock. Every layer is given the same moment, so they cannot come apart.
    function begin(s, at, { from = 0, rise = 0, loop = s.loop } = {}) {
      at = dot(at); from = dot(from); const r = { s, at, from, round: loop && from < loop[1] - SMALL ? loop : null, end: s.length, gains: {}, sources: [], out: audio.createGain(), over: null, told: at }; if (!r.round && from >= s.length) r.end = s.all; r.out.connect(main); let into = r.out; if (rise > 0) { into = audio.createGain(); into.gain.setValueAtTime(0, 0); into.gain.setValueAtTime(0, at); into.gain.linearRampToValueAtTime(1, at + rise); into.connect(r.out); }
      for (const [k, l] of Object.entries(s.layers)) { const n = audio.createBufferSource(), g = audio.createGain(); n.buffer = l.buffer; if (r.round) { n.loop = true; n.loopStart = r.round[0]; n.loopEnd = r.round[1]; } n.connect(g); g.connect(into); g.gain.value = worth(l.line, now()); put(l.line, g.gain); n.start(at, from); r.gains[k] = g; r.sources.push(n); }
      runs.push(r); return r;
    }
    const drop = r => { const i = runs.indexOf(r); if (i >= 0) runs.splice(i, 1); for (const n of r.sources) try { n.stop(); } catch { /* over already */ } r.out.disconnect(); };
    /** The run that is heard now. Those after it in the list have not begun. */
    const here = (t = now()) => { let r = null; for (const q of runs) if (q.at <= t + SMALL || !r) r = q; return r; };
    function leave(r, at, fade) { r.over = [at, fade]; if (fade == null) return; const p = r.out.gain; p.cancelScheduledValues(0); p.setValueAtTime(1, 0); if (!fade) return void p.setValueAtTime(0, at); const t = fade < 0 ? Math.max(at + fade, now()) : at; p.setValueAtTime(1, t); p.linearRampToValueAtTime(0, t + Math.abs(fade)); } // below nought: gone by then, so the beat of the old one is not heard under the new
    function forget(r) { for (const q of runs.slice(runs.indexOf(r) + 1)) drop(q); r.over = null; const p = r.out.gain; p.cancelScheduledValues(0); p.setValueAtTime(1, 0); } // what was to come after it is called off
    /** What follows a section by itself is put on the clock while it plays; when all is drawn at once, as far as the end. */
    function follow() { for (let i = 0; i < 500; i++) { const r = runs[runs.length - 1]; if (!r || r.over || r.round || !r.s.next || r.last) return; const at = r.at + r.end - r.from; if (at > (whole ? finish : now() + 1)) return; leave(r, at, null); begin(S[r.s.next], at); } }
    function change(name, how = {}) {
      const r = here(), s = S[need(name, 'You asked for')]; if (!r) { begin(s, whole ? now() : now() + .03, how); follow(); return now(); } const set = { ...r.s.go[name], ...how }, t = soon(), at0 = set.at ?? 'bar', T = nextTime(r, t, at0) ?? nextTime(r, t, 'end') ?? t, at = dot(T); if (set.through != null) need(set.through, 'You asked to go through'); forget(r); const natural = !r.round && Math.abs(elapsed(r, at) - r.end) < 2 / rate;
      leave(r, at, natural ? null : within(set.fade, .002, 60, -.01)); let to = at, rise = within(set.rise, 0, 60, 0); if (set.through != null) { const q = begin(S[set.through], at, { rise, loop: null }); rise = 0; to = dot(at + q.end); leave(q, to, null); q.last = true; }
      let from = 0; if (set.keep) { const e = foldIn(r, elapsed(r, at)); from = s.start + (e - r.s.start) / r.s.beat * s.beat; if (s.loop && from >= s.loop[1]) from = s.loop[0] + (from - s.loop[0]) % (s.loop[1] - s.loop[0]); else if (!s.loop && from >= s.length) from = 0; from = Math.max(0, from); } begin(s, to, { from, rise }); follow(); return at;
    }
    // Tells the page about the beats that have gone by, in order, even after a slow frame.
    function tick() {
      if (over || !playing) return; if (audio.state === 'closed') return api.stop(0); const t = now(); follow();
      for (const r of [...runs]) {
        if (r.at > t) break; if (!r.said) { r.said = true; emit('section', { section: r.s.name, time: r.at }); } const until = Math.min(t, r.over ? r.over[0] - SMALL : t); let from = Math.max(r.told, t - 5); const all = [];
        for (const what of ['beat', 'marker']) { if (what === 'marker' && !r.s.markers.length) continue; let q = from; for (let i = 0; i < 200; i++) { const n = nextTime(r, q, what); if (n == null || n > until) break; all.push([n, what]); q = n + 2e-5; } } r.told = Math.max(r.told, until + 1e-5); all.sort((a, b) => a[0] - b[0]);
        for (const [at, what] of all) { const p = placeOf(r, at + 1e-6), d = { ...p, time: at }; if (what === 'marker') { const e = foldIn(r, elapsed(r, at + 1e-6)); emit('marker', { ...d, marker: r.s.markers.reduce((a, m) => m[1] <= e + 1e-5 ? m : a)[0] }); continue; } d.beat = Math.floor(p.beat + 1e-4); emit('beat', d); if (d.beat % r.s.beats === 0) emit('bar', d); }
        if (r.over && t > r.over[0] + (r.over[1] ?? r.s.all - r.end) + .1) { drop(r); continue; } if (!r.over && !r.round && elapsed(r, t) > r.s.all + .05) { drop(r); if (!runs.length) { playing = false; clearInterval(timer); emit('end', { section: r.s.name }); } }
      }
    }
    const placeOf = (r, t) => { const e = foldIn(r, elapsed(r, Math.max(t, r.at))), beat = (e - r.s.start) / r.s.beat; return { section: r.s.name, at: e, beat, bar: Math.floor(beat / r.s.beats + 1e-6), inBar: ((beat % r.s.beats) + r.s.beats) % r.s.beats, tempo: r.s.tempo }; };
    const api = {
      problems, /** The bytes its opened files take in memory. */ get bytes() { let n = 0; for (const b of bufs) n += b.length * b.numberOfChannels * 4 || 0; return n; },
      get playing() { return playing; }, /** Where it is: { section, at: seconds into it, beat, bar, inBar, tempo }, all counted from 0. Null when it is quiet. */ get now() { const r = playing && here(); return r ? placeOf(r, now()) : null; },
      /** Starts from a section, or the first. One that is playing goes over to it straight away. rise: seconds to come in over. */
      play(name = Object.keys(S)[0], { rise = 0, from = 0 } = {}) { need(name, 'You asked for'); if (!audio || over) return api; for (const r of [...runs]) drop(r); main.gain.cancelScheduledValues(0); main.gain.setValueAtTime(1, now()); begin(S[name], whole ? now() : now() + .03, { rise, from }); playing = true; follow(); if (!whole) { clearInterval(timer); timer = setInterval(tick, 25); } return api; },
      /** Goes to another section. at: 'now', 'beat', 'bar', 'end', 'marker' or a marker's name. through: a section to play once between. fade: seconds the old one goes on under the new while it dies away; without it, it is gone by the beat. rise: seconds the new one takes to come. keep: carry on from the same beat. Gives when it will happen, on the audio clock. */
      go(name, how) { need(name, 'You asked for'); if (!audio || over) return null; if (!playing) { api.play(name); return now(); } return change(name, how); },
      /** Brings it to its ending: the section named for that, or whatever is in the files after the loop. */
      finish(how = {}) { const r = playing && here(); if (!r) return null; if (r.s.ending != null) { const at = change(r.s.ending, how); runs[runs.length - 1].last = true; return at; } if (!r.round) { forget(r); r.last = true; return r.at + r.end - r.from; } const at = dot(nextTime(r, soon(), 'end')); forget(r); leave(r, at, 0); const q = begin(r.s, at, { from: r.round[1], loop: null }); q.last = true; q.end = q.s.all; return at; },
      /** A short sound on top, at the next beat, bar or marker. dip: how far the rest goes down for it, from 0 to 1. */
      stinger(name, { at = 'beat', volume = 1, dip = 1 } = {}) { if (!stings[name] && audio) throw refuse(`There is no stinger called ${name}.`); const r = playing && here(); if (!audio || over) return null; const T = dot(r ? nextTime(r, soon(), at) ?? soon() : soon()), n = audio.createBufferSource(), g = audio.createGain(), b = stings[name]; n.buffer = b; g.gain.value = within(volume, 0, 8, 1); n.connect(g); g.connect(way.to); n.start(T); ringing.add(n); n.onended = () => { ringing.delete(n); g.disconnect(); };
        if (dip < 1 && T >= dipped) { const p = main.gain, low = within(dip, 0, 1, 1); p.setValueAtTime(1, T); p.linearRampToValueAtTime(low, T + .03); p.setValueAtTime(low, Math.max(T + .03, T + b.duration - .1)); p.linearRampToValueAtTime(1, dipped = T + b.duration + .2); } return T; },
      /** One layer's own volume, in every section that has it. at: as for go(). */
      layer(name, v, seconds = .5, at = 'now') { if (!Object.values(S).some(s => s.layers[name])) throw refuse(`There is no layer called ${name}.`); ask[name] = within(v, 0, 8, 1); const r = playing && here(); level(k => k === name, r ? nextTime(r, now(), at) ?? now() : now(), seconds); return api; },
      /** A number the game keeps, which the layers with by: name follow. */
      set(name, v, seconds = .5) { v = +v; if (!Number.isFinite(v)) throw refuse(`${name} must be a number.`); if (numbers[name] === v) return api; numbers[name] = v; level((k, l) => l.by === name, now(), seconds); return api; },
      /** Calls back on 'beat', 'bar', 'marker', 'section' and 'end', within about 25 ms of hearing it. Gives a function that takes it off. */
      on(what, f) { if (!['beat', 'bar', 'marker', 'section', 'end'].includes(what)) throw refuse(`There is no ${what} to listen for: beat, bar, marker, section or end.`); (ears[what] ||= new Set).add(f); return () => ears[what].delete(f); },
      stop(fade = .05) { if (!playing) return; playing = false; clearInterval(timer); const t = now(), f = Math.max(.005, fade), p = main.gain, all = runs.splice(0), v = p.value; p.cancelScheduledValues(t); p.setValueAtTime(v, t); p.linearRampToValueAtTime(0, t + f); dipped = 0; for (const r of all) for (const n of r.sources) try { n.stop(t + f); } catch { /* over already */ } if (!whole) setTimeout(() => all.forEach(r => r.out.disconnect()), f * 1000 + 100); },
      /** Stops it and lets its files go. */
      dispose() { if (over) return; api.stop(.01); over = true; open.delete(api); for (const n of ringing) try { n.stop(); } catch { /* over already */ } if (audio) { letGo(); setTimeout(() => main.disconnect(), 200); } }, /** For tests: does what the timer does. */ tick
    }; open.add(api); return api;
  }
  return { open: piece, /** Stops every piece. */ stop(fade) { for (const p of open) p.stop(fade); }, dispose() { for (const p of [...open]) p.dispose(); } };
}

const FuseMusic = { create };
if (typeof module !== 'undefined' && module.exports) module.exports = FuseMusic; else root.FuseMusic = FuseMusic;
})(typeof globalThis !== 'undefined' ? globalThis : this);
