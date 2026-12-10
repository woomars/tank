// Transport = { send(peerId, msg), broadcast(msg), onMessage(cb(peerId, msg)), onLeave(cb(peerId)), close() }
// 방장 쪽 peerId 는 참가자 id, 참가자 쪽에서 방장의 peerId 는 항상 'host'.
const PEER_PREFIX = 'woomars-tank-';
const CODE_RE = /^\d{4}$/;
const clone = (m) => JSON.parse(JSON.stringify(m));

export const peerIdOf = (code) => PEER_PREFIX + code;
export const makeRoomCode = (rnd = Math.random) => String(Math.floor(rnd() * 10000)).padStart(4, '0');

// 메모리 전송(시험·혼자 모드). 전달은 즉시(동기), 메시지는 JSON 복사.
export function createLocalPair(n = 1) {
  let hostMsg = [], hostLeave = [], open = true;
  const clients = [];
  const host = {
    send(id, m) { const c = clients.find((x) => x.id === id); if (open && c && c.open) c.msg.forEach((f) => f('host', clone(m))); },
    broadcast(m) { for (const c of clients) host.send(c.id, m); },
    onMessage(cb) { hostMsg.push(cb); },
    onLeave(cb) { hostLeave.push(cb); },
    close() {
      if (!open) return;
      open = false;
      for (const c of clients) if (c.open) { c.open = false; c.leave.forEach((f) => f('host')); }
    },
  };
  for (let i = 1; i <= n; i++) {
    const c = { id: 'c' + i, open: true, msg: [], leave: [] };
    clients.push(c);
    c.transport = {
      send(_to, m) { if (c.open && open) hostMsg.forEach((f) => f(c.id, clone(m))); },
      broadcast(m) { c.transport.send('host', m); },
      onMessage(cb) { c.msg.push(cb); },
      onLeave(cb) { c.leave.push(cb); },
      close() { if (!c.open) return; c.open = false; if (open) hostLeave.forEach((f) => f(c.id)); },
    };
  }
  return { host, clients: clients.map((c) => c.transport) };
}

const defaultPeer = () => globalThis.Peer;

// PeerJS 방장. Peer 생성자는 opts.Peer 로 주입(시험), 기본은 전역 Peer(vendor/peerjs).
export function createPeerHost(roomCode, { Peer = defaultPeer(), peerOpts } = {}) {
  return new Promise((resolve, reject) => {
    if (!CODE_RE.test(String(roomCode))) return reject(new Error('bad room code'));
    if (!Peer) return reject(new Error('PeerJS not loaded'));
    const peer = new Peer(peerIdOf(roomCode), peerOpts);
    const conns = new Map();
    let msgCbs = [], leaveCbs = [], opened = false;
    const transport = {
      send(id, m) { const c = conns.get(id); if (c && c.open) c.send(m); },
      broadcast(m) { for (const id of conns.keys()) transport.send(id, m); },
      onMessage(cb) { msgCbs.push(cb); },
      onLeave(cb) { leaveCbs.push(cb); },
      close() { for (const c of conns.values()) c.close(); conns.clear(); peer.destroy(); },
    };
    peer.on('open', () => { opened = true; resolve(transport); });
    peer.on('error', (e) => { if (!opened) reject(new Error('peer error: ' + (e && e.type || e))); });
    peer.on('connection', (conn) => {
      conn.on('open', () => conns.set(conn.peer, conn));
      conn.on('data', (m) => msgCbs.forEach((f) => f(conn.peer, m)));
      const gone = () => { if (conns.delete(conn.peer)) leaveCbs.forEach((f) => f(conn.peer)); };
      conn.on('close', gone);
      conn.on('error', gone);
    });
  });
}

export function joinPeer(roomCode, { Peer = defaultPeer(), timeoutMs = 10000, peerOpts } = {}) {
  return new Promise((resolve, reject) => {
    if (!CODE_RE.test(String(roomCode))) return reject(new Error('bad room code'));
    if (!Peer) return reject(new Error('PeerJS not loaded'));
    const peer = new Peer(undefined, peerOpts);
    let msgCbs = [], leaveCbs = [], conn = null, done = false;
    const fail = (why) => { if (done) return; done = true; clearTimeout(timer); try { peer.destroy(); } catch {} reject(new Error(why)); };
    const timer = setTimeout(() => fail('timeout'), timeoutMs);
    const transport = {
      send(_to, m) { if (conn && conn.open) conn.send(m); },
      broadcast(m) { transport.send('host', m); },
      onMessage(cb) { msgCbs.push(cb); },
      onLeave(cb) { leaveCbs.push(cb); },
      close() { if (conn) conn.close(); peer.destroy(); },
    };
    // 연결 뒤의 peer 오류(신호 서버 끊김 'network' 등)는 데이터 연결이 살아 있으면 무시
    peer.on('error', (e) => { if (!done) fail('peer error: ' + (e && e.type || e)); });
    peer.on('open', () => {
      // 순서·도착 보장 채널, JSON(무한·NaN 은 실을 수 없음). 기본은 순서 없는 BinaryPack.
      conn = peer.connect(peerIdOf(roomCode), { reliable: true, serialization: 'json' });
      conn.on('open', () => { if (done) return; done = true; clearTimeout(timer); resolve(transport); });
      conn.on('data', (m) => msgCbs.forEach((f) => f('host', m)));
      conn.on('close', () => { if (!done) fail('closed'); else leaveCbs.forEach((f) => f('host')); });
      conn.on('error', () => { if (!done) fail('connection error'); });
    });
  });
}
