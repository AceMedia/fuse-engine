// Host-side controls for a small game. Each packet replaces the entire previous input.
// The room supplies the peer ID. The host supplies the object, clock and game rules.
FuseEngine.playerInputs = ({ room, seats, now = () => performance.now() }) => {
  const name = s => typeof s === 'string' && s.length > 0 && s.length <= 128;
  if (!name(room) || !Array.isArray(seats) || seats.length < 2 || seats.length > 4) throw Error('Choose two to four players');
  const peers = new Map(), objects = new Map(), buttons = ['jump', 'sprint', 'roll', 'climb'];
  for (const { peer, object } of seats) {
    if (!name(peer) || !name(object) || peers.has(peer) || objects.has(object)) throw Error('Each player needs a different character');
    const state = { n: 0, x: 0, y: 0, bits: 0, until: 0, taps: 0 };
    peers.set(peer, state);
    const bit = id => buttons.includes(id) ? 1 << buttons.indexOf(id) : 0;
    objects.set(object, {
      axis: id => id === 'horizontal' ? state.x : id === 'vertical' ? state.y : 0,
      action: id => ({ down: !!(state.bits & bit(id)) }),
      tapped: id => !!(state.taps & bit(id))
    });
  }
  function neutral(s) { s.x = s.y = s.bits = s.taps = s.until = 0; }
  return {
    take(peer, m) {
      const s = peers.get(peer);
      if (!s || !m || typeof m !== 'object' || Array.isArray(m) || Object.keys(m).length !== 5 ||
          m.room !== room || !Number.isSafeInteger(m.n) || m.n <= s.n ||
          !Number.isFinite(m.x) || Math.abs(m.x) > 1 || !Number.isFinite(m.y) || Math.abs(m.y) > 1 ||
          !Number.isInteger(m.bits) || m.bits < 0 || m.bits > 15) return false;
      const t = now(), scale = Math.max(1, Math.hypot(m.x, m.y));
      if (t >= s.until) neutral(s);
      s.n = m.n; s.x = m.x / scale; s.y = m.y / scale;
      s.taps |= m.bits & ~s.bits; s.bits = m.bits; s.until = t + 350;
      return true;
    },
    leave(peer) {
      const s = peers.get(peer);
      if (s) { neutral(s); peers.delete(peer); }
    },
    forObject(id) { return objects.get(id); },
    beginStep() { const t = now(); for (const s of peers.values()) if (t >= s.until) neutral(s); },
    endStep() { for (const s of peers.values()) s.taps = 0; }
  };
};
