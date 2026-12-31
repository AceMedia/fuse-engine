// One host runs the rules. The transport supplies the peer identity and a fresh room ID for each game.
// A guest can ask for a named action once per invitation. Never accept a player number from the wire.
FuseEngine.playerTurns = ({ room, players, actions }) => {
  const name = x => typeof x === 'string' && x.length > 0 && x.length <= 128;
  if (!name(room) || !Number.isInteger(players) || players < 2 || players > 4 ||
      !Array.isArray(actions) || !actions.length || actions.length > 40 || !actions.every(name)) throw Error('Invalid game or controls');
  const allowed = new Set(actions), seats = Array(players).fill(null);
  let revision = 0, turn = null, open = false;
  function show() { return { room, revision, turn, open: open && seats[turn] !== null, present: seats.map(peer => peer !== null) }; }
  return {
    show,
    join(peer, seat) {
      if (!name(peer) || seats.includes(peer) || !Number.isInteger(seat) || seats[seat] !== null) return false;
      seats[seat] = peer; revision++; return true;
    },
    leave(peer) {
      const seat = seats.indexOf(peer);
      if (!name(peer) || seat < 0) return false;
      seats[seat] = null; revision++; return true;
    },
    // Only the host may invite the next player, including another go for the same player.
    invite(seat) {
      if (!Number.isInteger(seat) || seat < 0 || seat >= players) throw Error('Unknown player');
      turn = seat; open = true; revision++; return show();
    },
    take(peer, packet) {
      if (!open || !name(peer) || seats[turn] !== peer || !packet || typeof packet !== 'object' ||
          Array.isArray(packet) || Object.keys(packet).length !== 3 || packet.room !== room ||
          packet.revision !== revision || !allowed.has(packet.action)) return null;
      open = false; revision++;
      return { player: turn, action: packet.action };
    }
  };
};
