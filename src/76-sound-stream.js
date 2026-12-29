// ---- long sounds, played as they arrive. Opened whole, a stereo minute takes about 23 MB however small its file is; this way it is a few seconds' worth.
// The browser's own player does the work and leads into the mixer. It starts and loops to within a few hundredths of a second, not to the dot.

class SoundStream {
  /** source: an address, a File or Blob, or bytes. It begins to fetch at once, and start() plays it. */
  constructor(audio, source) {
    Object.assign(this, { audio, loop: false, rate: 1, out: null, why: '', over: false, held: false, going: false, now: 0, timer: 0 }); this.made = typeof source !== 'string'; this.url = this.made ? URL.createObjectURL(source instanceof Blob ? source : new Blob([source])) : source; this.decks = [this.deck()];
  }
  deck() {
    const el = new globalThis.Audio, { audio } = this; if (!/^(blob|data):/.test(this.url)) el.crossOrigin = 'anonymous'; el.preload = 'auto'; el.preservesPitch = false; el.loop = this.loop === true; el.src = this.url; const node = audio.createMediaElementSource(el), gain = audio.createGain(), d = { el, node, gain }; gain.gain.value = this.decks ? 0 : 1; node.connect(gain); if (this.out) gain.connect(this.out);
    d.ready = new Promise(k => { for (const type of ['canplay', 'suspend']) el.addEventListener(type, () => k(!el.error), { once: true }); el.addEventListener('error', () => { this.why = `${(el.error && el.error.message) || 'it did not open'}${/^https?:/.test(this.url) && globalThis.location && new URL(this.url).origin !== globalThis.location.origin ? '. It is on another site, which has to allow its sounds to be used here (CORS)' : ''}`; k(false); }, { once: true }); });
    el.addEventListener('ended', () => { if (this.over || d !== this.decks[this.now]) return; if (Array.isArray(this.loop)) this.turn(); else { this.end(); this.done(); } }); return d;
  }
  get el() { return this.decks[this.now].el; }
  get time() { return this.el.currentTime; }
  start(out, { loop, rate, done, failed, at = 0 }) { Object.assign(this, { out, loop, rate, done, failed }); const d = this.decks[0]; d.el.loop = loop === true; d.gain.connect(out); if (at) d.el.currentTime = at; this.going = true; this.go(); d.ready.then(ok => { if (this.over) return; if (!ok) { failed(this.why); return; } if (!Array.isArray(loop)) return; const e = this.deck(); this.decks.push(e); e.el.currentTime = loop[0]; }); }
  /** Plays, or tries again after the first tap. */
  go() { if (this.over || this.held || !this.going) return; const { el } = this; el.playbackRate = this.rate; const p = el.play(); if (p) p.catch(() => {}); /* no tap yet, or stopped at once: it is asked again */ this.watch(); }
  hold(on) { this.held = on; if (on) { clearTimeout(this.timer); for (const d of this.decks) d.el.pause(); } else this.go(); }
  /** Loops with an intro: near the end of the part that goes round, the other player starts from its beginning and takes over. */
  watch() { clearTimeout(this.timer); if (!Array.isArray(this.loop) || this.over || this.held) return; const left = (this.loop[1] - this.el.currentTime) / this.rate; if (left <= .02 && this.decks[1]) { this.turn(); return; } this.timer = setTimeout(() => this.watch(), left > .3 ? Math.min(1000, left * 1000 - 200) : 8); }
  turn() {
    if (!this.decks[1]) { this.el.currentTime = this.loop[0]; this.go(); return; } const was = this.decks[this.now], d = this.decks[this.now = 1 - this.now], swap = () => { if (this.over) return; const t = this.audio.currentTime; was.gain.gain.setTargetAtTime(0, t, .008); d.gain.gain.setTargetAtTime(1, t, .008); setTimeout(() => { if (this.over || was === this.decks[this.now]) return; was.el.pause(); was.el.currentTime = this.loop[0]; }, 80); };
    d.el.addEventListener('playing', swap, { once: true }); this.go();
  }
  /** Lets go of the file and everything that was made for it. */
  end() { if (this.over) return; this.over = true; clearTimeout(this.timer); for (const { el, node, gain } of this.decks) { el.pause(); node.disconnect(); gain.disconnect(); el.removeAttribute('src'); el.load(); } if (this.made) URL.revokeObjectURL(this.url); }
}
