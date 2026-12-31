// Fuse Input, part of Fuse Engine 0.10.0. MIT licence, (c) AceMedia. https://fuse.acemedia.ninja
(function (root) {
'use strict';
// Fuse Input. A layout maps standard button and axis positions to physical indices.
// No global listeners or stored controller identifiers. Give each local seat its own reader.
const unit = n => Number.isFinite(n) ? Math.max(-1, Math.min(1, n)) : 0;
const indexOf = (list, i) => list === undefined ? i : Number.isInteger(list?.[i]) && list[i] >= 0 ? list[i] : -1;

function sample(pad, layout, dead = 0.15) {
  if (!pad || pad.connected === false || (pad.mapping !== 'standard' && !layout)) return null;
  if (!Number.isFinite(dead) || dead < 0 || dead >= 1) throw new RangeError('Dead zone must be at least zero and less than one.');
  const buttons = Array.from({ length: 17 }, (_, i) => {
    const k = indexOf(layout?.buttons, i), b = k < 0 ? null : pad.buttons?.[k];
    return Math.max(0, unit(b?.value)) || (b?.pressed ? 1 : 0);
  });
  function axis(i) {
    const k = indexOf(layout?.axes, i);
    return k < 0 ? 0 : unit(pad.axes?.[k]) * (layout?.invert?.[i] ? -1 : 1);
  }
  function stick(i) {
    const x = axis(i), y = -axis(i + 1), length = Math.hypot(x, y);
    if (length <= dead) return [0, 0];
    const scale = (Math.min(length, 1) - dead) / ((1 - dead) * length);
    return [x ? x * scale : 0, y ? y * scale : 0];
  }
  return { buttons, left: stick(0), right: stick(2) };
}

function create({ dead = 0.15 } = {}) {
  let last = 'key', other = 'key', previous = null;
  // Call on genuine events. Browsers may also send mouse events after a tap.
  function use(source, event) {
    if (source === 'mouse' && (event?.pointerType === 'touch' || event?.sourceCapabilities?.firesTouchEvents)) return;
    if (source === 'key' || source === 'touch' || source === 'mouse') last = other = source;
  }
  function update(pad, layout) {
    const next = sample(pad, layout, dead);
    if (!next) {
      if (last === 'pad') last = other;
    } else {
      const pressed = next.buttons.some((v, i) => v >= 0.5 && !(previous?.buttons[i] >= 0.5));
      const moved = ['left', 'right'].some(k => Math.hypot(...next[k]) >= 0.2 && (!previous || Math.hypot(...previous[k]) < 0.2));
      if (pressed || moved) last = 'pad';
    }
    previous = next;
    return next;
  }
  function prompt(bindings) {
    const order = [last, other, 'key', 'mouse', 'touch', 'pad'];
    for (const source of order) {
      if (source === 'pad' && !previous) continue;
      const text = bindings?.[source];
      if (typeof text === 'string' && text.trim()) return { source, text };
    }
    return null;
  }
  return { use, update, prompt, get source() { return last; } };
}

const FuseInput = { sample, create };
if (typeof module !== 'undefined' && module.exports) module.exports = FuseInput; else root.FuseInput = FuseInput;
})(typeof globalThis !== 'undefined' ? globalThis : this);
