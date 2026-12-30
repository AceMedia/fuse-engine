// Finding the monitors, a first guess at how big they are, where the layout is kept, and a window for each display while a game runs.
// Browsers tell nobody the real size of a monitor. So: a guess from its dots, then the person types the diagonal and checks it with the grid.
const GUESS = { '1366x768': 15.6, '1920x1080': 24, '1920x1200': 24, '2560x1080': 29, '2560x1440': 27, '2560x1600': 16, '2880x1800': 15.4, '2880x2560': 27.6, '3440x1440': 34, '3840x1600': 38, '3840x2160': 27, '5120x1440': 49, '5120x2160': 40, '5120x2880': 27 };
const INCH = 0.0254, UNKNOWN = INCH / 96;
const STORE = 'fuse-displays'; // one key for every Fuse game and tool on the site
function sizeGuess(across, down) { const key = `${Math.max(across, down)}x${Math.min(across, down)}`, inches = GUESS[key]; if (!inches) return null; const k = (inches * INCH) / Math.hypot(across, down); return [across * k, down * k]; }
// What a browser says of a screen, as this kit uses it. id: its name and its dots, as nothing better is given
function readScreen(s, i, all) {
  const ratio = s.devicePixelRatio || 1, across = Math.round(s.width * ratio), down = Math.round(s.height * ratio), base = `${(s.label || 'screen').slice(0, 120)}|${across}x${down}`, twins = all.filter((q) => (q.label || 'screen') === (s.label || 'screen') && q.width === s.width && q.height === s.height).sort((a, b) => (a.left ?? 0) - (b.left ?? 0) || (a.top ?? 0) - (b.top ?? 0)), n = twins.indexOf(s);
  return { id: n > 0 ? `${base}|${n + 1}` : base, name: s.label || `Screen ${i + 1}`, left: s.left ?? s.availLeft ?? 0, top: s.top ?? s.availTop ?? 0, width: s.width, height: s.height, ratio, pixels: [across, down], main: !!s.isPrimary, screen: s };
}
const monitors = {
  // Can this browser list them? Chrome and Edge on a computer can, after asking. Firefox and Safari cannot
  can: (win = window) => 'getScreenDetails' in win,
  // Every monitor, or only the one this window is on where the browser cannot say or was told no. Must be called from a press, as the browser may ask
  async find(win = window) {
    if (monitors.can(win)) try { const d = await win.getScreenDetails(), all = [...d.screens]; return { all: all.map(readScreen), whole: true, watch: (f) => { d.addEventListener('screenschange', f); return () => d.removeEventListener('screenschange', f); } }; } catch { /* told no: the one it is on */ }
    const s = win.screen, one = { width: s.width, height: s.height, left: s.availLeft ?? 0, top: s.availTop ?? 0, devicePixelRatio: win.devicePixelRatio, isPrimary: true }; return { all: [readScreen(one, 0, [one])], whole: false, watch: () => () => { } };
  },
  // A layout to begin with: flat on the wall as the desktop has them, each at the size it is taken to be, meeting the main one where their edges meet
  layout(list, eye = [0, 0, 0.6]) {
    const main = list.find((m) => m.main) || list[0], size = (m) => sizeGuess(...m.pixels) || [m.width * UNKNOWN, m.height * UNKNOWN], [mw, mh] = size(main), k = mw / main.width;
    const displays = list.map((m) => { const [w, h] = size(m); let x = (m.left - main.left) * k, y = (m.top - main.top) * k; // its top left, from the main one's
      if (m !== main) { if (m.left + m.width <= main.left + 2) x = (m.left + m.width - main.left) * k - w; else if (m.left < main.left + main.width - 2) { if (m.top + m.height <= main.top + 2) y = (m.top + m.height - main.top) * k - h; } }
      return { id: m.id, name: m.name, centre: [x + w / 2 - mw / 2, mh / 2 - y - h / 2, 0], yaw: 0, pitch: 0, roll: 0, width: w, height: h, pixels: [...m.pixels], refresh: null, role: '', measured: false }; });
    return { format: 'fuse-displays', version: 1, eye: [...eye], main: main.id, displays, games: {} };
  },
  // The layout with any monitor it did not know put in beside the rest. What the person has set is not touched
  join(layout, list) { const known = new Set(layout.displays.map((d) => d.id)), fresh = list.filter((m) => !known.has(m.id)); if (!fresh.length) return layout; const made = monitors.layout(list), right = Math.max(...layout.displays.map((d) => d.centre[0] + d.width / 2)); let x = right + 0.02; return { ...layout, displays: [...layout.displays, ...made.displays.filter((d) => !known.has(d.id)).map((d) => { const c = [x + d.width / 2, layout.displays[0].centre[1], 0]; x += d.width + 0.02; return { ...d, centre: c }; })].slice(0, 16) }; },
  // For browsers that cannot list them: a small window to drag on to a monitor, which reads that one when its button is pressed. null if it was shut or could not be opened
  ask(win = window, page = '') {
    const w = win.open(page, 'fuse-display-ask', 'popup,width=460,height=260'); if (!w) return Promise.resolve(null);
    return new Promise((done) => { let over = false; const end = (v) => { if (over) return; over = true; clearInterval(t); try { w.close(); } catch { /* shut already */ } done(v); }, t = setInterval(() => { if (w.closed) end(null); }, 300);
      const fill = () => { const q = w.document, b = q.createElement('button'), p = q.createElement('p'); q.title = 'Which screen?'; Object.assign(q.body.style, { margin: 0, height: '100vh', display: 'grid', placeContent: 'center', justifyItems: 'center', gap: '16px', background: '#11161b', color: '#eaf1f1', font: '18px system-ui,sans-serif', textAlign: 'center' }); p.textContent = 'Drag this window on to the screen to add, then press the button.'; Object.assign(p.style, { margin: '0 20px' }); b.textContent = 'It is on that screen now'; Object.assign(b.style, { font: '600 18px system-ui,sans-serif', padding: '12px 20px', border: 0, borderRadius: '10px', background: '#7ef0c8', color: '#0b0e10' }); q.body.replaceChildren(p, b); b.onclick = () => { const s = w.screen, one = { width: s.width, height: s.height, left: s.availLeft ?? 0, top: s.availTop ?? 0, devicePixelRatio: w.devicePixelRatio }, mine = win.screen, got = readScreen(one, 0, [one]); end({ ...got, same: s.width === mine.width && s.height === mine.height && one.left === (mine.availLeft ?? 0) && one.top === (mine.availTop ?? 0) }); }; };
      if (page && (w.document.readyState !== 'complete' || w.location.href === 'about:blank')) w.addEventListener('load', fill, { once: true }); else fill(); });
  },
  size: sizeGuess
};

// The layout on this device, shared by every Fuse game and tool that is served from the same address. named: others that were put by under a name
const store = {
  key: STORE,
  read(where = globalThis.localStorage) { try { const s = JSON.parse(where.getItem(STORE)); return s && s.v === 1 && s.layout ? { layout: s.layout, named: s.named && typeof s.named === 'object' ? s.named : {} } : { layout: null, named: {} }; } catch { return { layout: null, named: {} }; } },
  write(change, where = globalThis.localStorage) { const now = store.read(where); try { where.setItem(STORE, JSON.stringify({ v: 1, layout: now.layout, named: now.named, ...change })); return true; } catch { return false; } },
  save: (layout, where) => store.write({ layout: typeof layout.toJSON === 'function' ? layout.toJSON() : layout }, where),
  // told when another window or tab has changed it
  watch(f, win = window) { const g = (e) => { if (e.key === STORE) f(store.read()); }; win.addEventListener('storage', g); return () => win.removeEventListener('storage', g); }
};

const grid = { lines: gridOn, paint: paintGrid, card: CARD };

// ---- a game over several displays: one engine in the game's own window, which is the main display, and a window of its own for each other one.
// { engine, layout, roles, game, paint: { role: (context, width, height, scale) => ... }, page, title, fill, onChange }
// page: an empty page of the site to open in the windows, where the site's rules do not allow a blank one. fill: what to put on the whole of the main display.
// Without an engine there is only what is painted: the calibration grid uses it so.
function stage({ engine = null, layout, roles = null, cameras = {}, game = '', paint = {}, page = '', title = 'Display', fill = null, onChange = () => { }, win = window }) {
  const open = new Map(), left = new Set(), offs = []; let dead = false, gridUp = false, screens = null, last = '';
  const others = () => layout.all.filter((d) => d.id !== layout.main), whole = (n) => Math.max(1, Math.round(n)), all = () => ({ open: [...open.keys()], waiting: others().filter((d) => !open.has(d.id) && there(d.id)).length }), there = (id) => !screens || screens.all.some((m) => m.id === id);
  const tell = (e) => { try { onChange({ mainGone: false, ...e, ...all() }); } catch (x) { console.error(x); } };
  // Which part of its monitor a picture covers, so that a window that does not fill it is still a true hole in the glass. null: all of it, or the browser does not say
  function partOf(w, d, box) {
    const m = screens && screens.all.find((q) => q.id === d.id), W = m ? m.width : w.screen.width, H = m ? m.height : w.screen.height, left = m ? m.left : w.screen.availLeft ?? 0, top = m ? m.top : w.screen.availTop ?? 0, b = box || { left: 0, top: 0, width: w.innerWidth, height: w.innerHeight }; if (b.width >= W - 2 && b.height >= H - 2) return null;
    const full = !!w.document.fullscreenElement, side = full ? 0 : Math.max(0, (w.outerWidth - w.innerWidth) / 2), x = ((full ? 0 : w.screenX + side - left) + b.left) / W, y = ((full ? 0 : w.screenY + Math.max(0, w.outerHeight - w.innerHeight - side) - top) + b.top) / H, p = [x, y, b.width / W, b.height / H].map((n) => Math.round(n * 1e4) / 1e4); return p.every(Number.isFinite) && p[0] >= 0 && p[1] >= 0 && p[2] > 0 && p[3] > 0 && p[0] + p[2] <= 1.001 && p[1] + p[3] <= 1.001 ? [p[0], p[1], Math.min(p[2], 1 - p[0]), Math.min(p[3], 1 - p[1])] : null;
  }
  function views() { const out = {}; for (const d of layout.here) { const o = open.get(d.id), box = o ? null : d.id === layout.main ? engine.canvas.getBoundingClientRect() : null, part = o ? partOf(o.win, d) : box && partOf(win, d, box); if (o) out[d.id] = { to: o.canvas, ...(part ? { part } : {}), ...(o.rate ? { rate: o.rate } : {}) }; else if (box) out[d.id] = { box: [0, 0, 1, 1], ...(part ? { part } : {}) }; } return out; }
  function say(force) { if (dead || !engine) return; const v = views(), key = JSON.stringify(Object.entries(v).map(([id, q]) => [id, q.part, q.rate, !!q.to])); if (force || key !== last) { last = key; engine.setDisplays({ layout, roles, cameras, game, views: v }); } }
  function shape(o) { const r = o.win.devicePixelRatio || 1, w = whole(o.win.innerWidth * r), h = whole(o.win.innerHeight * r); for (const c of [o.canvas, o.over]) if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } if (engine) engine.redraw(); paintAll(); }
  function drop(id) { const o = open.get(id); if (!o) return; open.delete(id); left.add(id); o.gone = true; if (layout.get(id) && id !== layout.main) layout.away(id); say(true); knobs(); }
  const knobs = () => { for (const o of open.values()) if (o.knob && !o.win.closed) o.knob(); };
  const shut = (id) => { const o = open.get(id); if (!o) return; o.gone = true; open.delete(id); try { o.win.close(); } catch { /* shut already */ } };
  function openOn(d) {
    if (open.has(d.id)) return true; const m = screens && screens.all.find((q) => q.id === d.id), spot = m ? `left=${m.left},top=${m.top},width=${m.width},height=${m.height}` : 'width=960,height=540', w = win.open(page, `fuse-display-${d.id}`.replace(/[^\w-]/g, '_'), `popup,${m ? 'fullscreen,' : ''}${spot}`); if (!w) return false;
    const o = { id: d.id, win: w, rate: 0, gone: false, canvas: null, over: null, page: null }; open.set(d.id, o);
    const begin = () => {
      if (o.gone || w.closed || o.canvas) return; const q = w.document, make = (tag, look, more) => { const e = Object.assign(q.createElement(tag), more); Object.assign(e.style, look); q.body.append(e); return e; }, cover = { position: 'fixed', inset: '0', width: '100%', height: '100%', display: 'block' };
      q.title = `${d.name} · ${title}`; Object.assign(q.body.style, { margin: 0, background: '#000', overflow: 'hidden', height: '100vh' }); q.body.replaceChildren(); o.canvas = make('canvas', cover); o.over = make('canvas', { ...cover, pointerEvents: 'none' }); o.page = make('div', cover);
      const b = make('button', { position: 'fixed', left: '50%', bottom: '8%', transform: 'translateX(-50%)', padding: '14px 22px', font: '600 18px system-ui,sans-serif', color: '#0b0e10', background: '#7ef0c8', border: '0', borderRadius: '10px', cursor: 'pointer' }, { type: 'button', textContent: m ? 'Fill this screen' : `Drag this window on to ${d.name}, then press here to fill it` }), filled = () => !!q.fullscreenElement || w.innerWidth >= w.screen.width - 2 && w.innerHeight >= w.screen.height - 2, ask = b.textContent, knob = () => { const full = filled(), more = others().some((d) => !open.has(d.id) && !left.has(d.id) && there(d.id)); b.textContent = full ? 'Open the next screen' : ask; b.style.display = full && !more ? 'none' : ''; q.body.style.cursor = full && !more ? 'none' : ''; }, tidy = () => { knob(); shape(o); say(); }; o.knob = knob; // it stays while another display waits for a press
      b.onclick = () => { const f = q.documentElement.requestFullscreen; if (f && !filled()) f.call(q.documentElement).catch(() => { }); S.openNext(); };
      w.addEventListener('resize', tidy); q.addEventListener('fullscreenchange', tidy); w.addEventListener('pagehide', () => { if (!o.gone) { drop(d.id); tell({ why: 'closed', ids: [d.id] }); } });
      for (const k of ['keydown', 'keyup']) w.addEventListener(k, (e) => { if (!e.isTrusted || q.activeElement === b && (e.key === 'Enter' || e.key === ' ')) return; const c = new win.KeyboardEvent(k, { key: e.key, code: e.code, location: e.location, repeat: e.repeat, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey, bubbles: true, cancelable: true }); (win.document.activeElement || win.document.body).dispatchEvent(c); if (c.defaultPrevented) e.preventDefault(); });
      let t0 = 0, n = 0; const beat = (t) => { if (o.gone || w.closed || dead) return; if (!t0) t0 = t; if (++n === 61) { const hz = 60000 / (t - t0); o.rate = hz > 20 && hz < 58 ? Math.round(hz) : 0; say(); return; } w.requestAnimationFrame(beat); }; w.requestAnimationFrame(beat); // how fast this monitor is: only a slower one matters
      layout.back(d.id); say(true); tidy(); knobs(); tell({ why: 'opened', ids: [d.id] });
    };
    if (page && (w.document.readyState !== 'complete' || w.location.href === 'about:blank')) w.addEventListener('load', begin, { once: true }); else begin(); return true;
  }
  function paintAll() { if (dead) return; const cast = engine ? engine.displayCast() : null; for (const o of open.values()) { const d = layout.get(o.id); if (!d || !o.over) continue; const x = o.over.getContext('2d'); x.clearRect(0, 0, o.over.width, o.over.height); if (gridUp) { S.drawGrid(o.over, o.id); continue; } const f = cast && paint[cast.displays[o.id]]; if (f) f(x, o.over.width, o.over.height, o.win.devicePixelRatio || 1); } }
  // The monitors have changed. Losing a side one is told and played on; losing the main one moves the game's own picture to another, and mainGone says to pause
  async function changed() {
    const got = await monitors.find(win); if (dead || !got.whole) return; screens = { ...screens, all: got.all }; const lost = layout.all.filter((d) => d.here && !there(d.id)), was = layout.main, gone = lost.some((d) => d.id === was); for (const d of lost) { shut(d.id); layout.away(d.id); }
    if (gone) shut(layout.main); else for (const d of layout.all) if (!d.here && there(d.id) && d.id === layout.toJSON().main) { shut(d.id); layout.back(d.id); if (was !== d.id) layout.away(was); } say(true); tell({ why: lost.length ? 'away' : 'monitors', ids: lost.map((d) => d.id), mainGone: gone });
  }
  const S = {
    layout, get open() { return [...open.keys()]; }, get waiting() { return all().waiting; }, get windows() { return new Map([...open].map(([id, o]) => [id, o.win])); },
    // the element over the picture of a display that has a window, for a surface made of ordinary page parts
    pageOf: (id) => open.get(id)?.page || null,
    // From a press. Finds the monitors, then opens what the browser allows for one press; `waiting` says how many are left, and each "Fill this screen" opens the next
    async start() {
      if (!screens) { const got = await monitors.find(win); if (dead) return all(); if (got.whole) { screens = got; offs.push(got.watch(() => { changed(); })); } }
      if (fill && fill.requestFullscreen) { const m = screens && screens.all.find((q) => q.id === layout.main); try { fill.requestFullscreen(m ? { screen: m.screen } : {}).catch(() => { }); } catch { /* not allowed here */ } } for (const d of others()) if (there(d.id) && !openOn(d)) break; return all();
    },
    openNext() { for (const d of others()) if (!open.has(d.id) && there(d.id)) return openOn(d); return true; },
    frame: paintAll, drawGrid(canvas, id = layout.main) { const d = layout.get(id); if (d) paintGrid(canvas.getContext('2d'), d, layout.toJSON(), canvas.width, canvas.height); }, grid(on) { gridUp = on !== false; paintAll(); },
    close() { if (dead) return; for (const id of [...open.keys()]) shut(id); dead = true; clearInterval(timer); win.removeEventListener('pagehide', S.close); for (const f of offs) f(); }
  };
  for (const d of others()) layout.away(d.id); offs.push(layout.on((e) => { if (e.why === 'moved' || e.why === 'role' || e.why === 'main') { say(true); paintAll(); } })); say(true);
  const timer = win.setInterval(() => { for (const o of [...open.values()]) if (o.win.closed) { drop(o.id); tell({ why: 'closed', ids: [o.id] }); } say(); }, 400); win.addEventListener('pagehide', S.close); return S;
}
