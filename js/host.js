import { createBot } from './bot.js';
import { MSG, snapshotFor, trackEvents } from './protocol.js';

const clampLever = (v) => Math.max(-1, Math.min(1, +v || 0));
const finite = (v) => (Number.isFinite(+v) ? +v : undefined); // 무한·NaN 은 sim 이 직전 값 유지

// 방장 세션. 빈 자리(bot:true)는 입장한 참가자가 차지하고, 끊기면 다시 봇이 맡는다.
// hostPlayerId: 방장 본인 자리(사람, 입장 불가). world: 봇 시야·조준용.
// lingerMs: 게임이 끝난 뒤 END 가 참가자에게 닿도록 연결을 이만큼 늦게 닫는다.
export function createHostSession({ transport, sim, world, hostPlayerId = null, tickHz = 20, lingerMs = 1500, timer = { setInterval, clearInterval, setTimeout } }) {
  if (!world) throw new Error('createHostSession: world required');
  const dt = 1 / tickHz;
  const peers = new Map();            // peerId -> playerId
  const bots = new Map();             // playerId -> bot
  let started = false, finished = false, closed = false, handle = null;

  const tankOf = (id) => sim.state.tanks.find((t) => t.id === id);
  const botify = (t) => { t.bot = true; bots.set(t.id, createBot(t.id, world)); };
  if (hostPlayerId) { const h = tankOf(hostPlayerId); if (h) h.bot = false; }
  for (const t of sim.state.tanks) if (t.bot) botify(t);

  transport.onMessage((peerId, m) => {
    if (!m || typeof m !== 'object') return;
    if (m.type === MSG.JOIN) {
      if (peers.has(peerId)) return transport.send(peerId, { type: MSG.JOINED, playerId: peers.get(peerId) });
      if (started) return transport.send(peerId, { type: MSG.REJECTED, reason: 'started' });
      const taken = new Set(peers.values());
      const slot = sim.state.tanks.find((t) => t.bot && t.id !== hostPlayerId && !taken.has(t.id));
      if (!slot) return transport.send(peerId, { type: MSG.REJECTED, reason: 'full' });
      peers.set(peerId, slot.id);
      slot.bot = false;
      bots.delete(slot.id);
      transport.send(peerId, { type: MSG.JOINED, playerId: slot.id });
      return;
    }
    const id = peers.get(peerId);
    if (!id) return;
    if (m.type === MSG.INPUT) sim.input(id, { l: clampLever(m.l), r: clampLever(m.r), yaw: finite(m.yaw), pitch: finite(m.pitch), scoped: m.scoped });
    else if (m.type === MSG.CMD) sim.command(id, m.c);
    else if (m.type === MSG.LEAVE) drop(peerId);
  });
  transport.onLeave((peerId) => drop(peerId));

  function drop(peerId) {
    const id = peers.get(peerId);
    if (!id) return;
    peers.delete(peerId);
    const t = tankOf(id);
    if (t) botify(t);
  }

  function tick() {
    if (finished) return;
    for (const [id, b] of bots) if (tankOf(id).alive) b.think(sim, dt);
    sim.step(dt);
    trackEvents(sim, sim.drainEvents());
    for (const [peerId, id] of peers) transport.send(peerId, { type: MSG.SNAP, s: snapshotFor(sim, id) });
    if (sim.state.ended) {
      finished = true;
      transport.broadcast({ type: MSG.END, winner: sim.state.winner, score: { ...sim.state.score } });
      stop();
    }
  }

  function stop() {
    if (handle !== null) { timer.clearInterval(handle); handle = null; }
    if (closed) return;
    closed = true;
    const close = () => { transport.broadcast({ type: MSG.CLOSED }); transport.close(); };
    // 끝난 게임은 바로 닫으면 PeerJS 가 아직 안 보낸 END 를 버려 참가자에게 '방장 나감' 이 뜬다
    if (!finished) close();
    else if (timer.setTimeout) timer.setTimeout(close, lingerMs);
    else setTimeout(close, lingerMs);
  }

  return {
    start() { if (started) return; started = true; handle = timer.setInterval(tick, 1000 / tickHz); },
    stop,
    tick,
    get started() { return started; },
    players: () => new Map(peers),
  };
}
