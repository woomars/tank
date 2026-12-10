import { MSG } from './protocol.js';

// 참가자 세션. 만들자마자 join 을 보낸다.
export function createClientSession({ transport, onSnapshot = () => {}, onEnd = () => {}, onHostLeft = () => {}, onJoined = () => {}, onRejected = () => {} }) {
  let playerId = null, over = false;
  const hostGone = () => { if (over) return; over = true; onHostLeft(); };
  transport.onMessage((_from, m) => {
    if (!m || over) return;
    if (m.type === MSG.SNAP) {
      onSnapshot(m.s);
      // END 를 놓쳐도 마지막 스냅샷의 결과로 끝낸다
      if (m.s && m.s.ended && m.s.winner && !over) { over = true; onEnd({ winner: m.s.winner, score: m.s.score }); }
    }
    else if (m.type === MSG.JOINED) { playerId = m.playerId; onJoined(playerId); }
    else if (m.type === MSG.REJECTED) onRejected(m.reason);
    else if (m.type === MSG.END) { over = true; onEnd({ winner: m.winner, score: m.score }); }
    else if (m.type === MSG.CLOSED) hostGone();
  });
  transport.onLeave(hostGone);
  transport.send('host', { type: MSG.JOIN });
  return {
    get playerId() { return playerId; },
    sendInput(i) { transport.send('host', { type: MSG.INPUT, l: i.l, r: i.r, yaw: i.yaw, pitch: i.pitch, scoped: !!i.scoped }); },
    sendCommand(c) { transport.send('host', { type: MSG.CMD, c }); },
    leave() { over = true; transport.send('host', { type: MSG.LEAVE }); transport.close(); },
  };
}
