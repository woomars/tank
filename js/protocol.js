import { FIRE_MARK_S } from './config.js';

// 메시지 종류
//   참가자 -> 방장: join, input{l,r,yaw,pitch,scoped}, cmd{c}, leave
//   방장 -> 참가자: joined{playerId}, rejected{reason}, snap{s}, end{winner,score}, closed
//   snap.you.killer (죽었을 때) = { id, x, z } 처치 순간 처치자 위치 또는 null
export const MSG = {
  JOIN: 'join', INPUT: 'input', CMD: 'cmd', LEAVE: 'leave',
  JOINED: 'joined', REJECTED: 'rejected', SNAP: 'snap', END: 'end', CLOSED: 'closed',
};

const HIT_DIR_S = 2;
const r2 = (v) => Math.round(v * 100) / 100;
const trackers = new WeakMap();
const trackerOf = (sim) => {
  if (!trackers.has(sim)) trackers.set(sim, { marks: [], hits: [], killers: new Map() });
  return trackers.get(sim);
};

// 방장이 sim.drainEvents() 결과를 넘기면 피격 방향·처치자를 기억한다
export function trackEvents(sim, events) {
  const tr = trackerOf(sim), tanks = sim.state.tanks;
  for (const e of events) {
    if (e.type === 'hit') {
      const v = tanks.find((t) => t.id === e.victim), a = tanks.find((t) => t.id === e.attacker);
      if (v && a) tr.hits.push({ victim: v.id, yaw: Math.atan2(a.x - v.x, -(a.z - v.z)), t: e.t });
    } else if (e.type === 'fire') {
      const s = tanks.find((t) => t.id === e.shooter);
      if (s) tr.marks.push({ team: s.team, x: e.x, z: e.z, t: e.t });
    } else if (e.type === 'kill') {
      // 처치 순간 처치자 위치(킬 화면 거리용). 그 뒤 안 보여도 같은 값.
      const a = tanks.find((t) => t.id === e.attacker);
      tr.killers.set(e.victim, a ? { id: a.id, x: r2(a.x), z: r2(a.z) } : { id: e.attacker, x: null, z: null });
    }
    else if (e.type === 'respawn') tr.killers.delete(e.player);
  }
}

const pose = (t) => ({ id: t.id, x: r2(t.x), z: r2(t.z), yaw: r2(t.yaw), turretYaw: r2(t.turretYaw), speed: r2(t.speed) });

// 플레이어 한 명이 알아도 되는 것만: 자기 상태, 아군 전부, sim.visibleTo 의 적, 그 적의 포탄
export function snapshotFor(sim, playerId) {
  const { state } = sim, me = state.tanks.find((t) => t.id === playerId);
  if (!me) return null;
  const tr = trackerOf(sim);
  tr.marks = tr.marks.filter((m) => state.t - m.t <= FIRE_MARK_S);
  tr.hits = tr.hits.filter((h) => state.t - h.t <= HIT_DIR_S);

  const seen = sim.visibleTo(playerId), seenIds = new Set(seen.map((e) => e.id));
  const you = {
    ...pose(me), team: me.team, y: r2(me.y), pitch: r2(me.pitch), hp: me.hp, alive: me.alive,
    reload: r2(me.reload), invuln: r2(me.invuln), scoped: !!me.scoped, scoutCount: me.scoutCount,
    respawnAt: me.respawnAt === null ? null : r2(me.respawnAt),
  };
  if (!me.alive) you.killer = tr.killers.get(me.id) ?? null;
  return {
    t: r2(state.t),
    you,
    allies: state.tanks.filter((t) => t.team === me.team && t.id !== me.id).map((t) => ({ ...pose(t), alive: t.alive })),
    enemies: seen.map(pose),
    shells: state.shells
      .filter((s) => s.team === me.team || seenIds.has(s.shooter))
      .map((s) => ({ x: r2(s.x), y: r2(s.y), z: r2(s.z), vx: r2(s.vx), vy: r2(s.vy), vz: r2(s.vz), own: s.team === me.team })),
    marks: tr.marks.filter((m) => m.team !== me.team).map((m) => ({ x: r2(m.x), z: r2(m.z), t: r2(m.t) })),
    scouts: state.scouts.filter((s) => s.team === me.team).map((s) => ({ x: r2(s.x), z: r2(s.z), placedAt: r2(s.placedAt), expiresAt: r2(s.expiresAt) })),
    score: { ...state.score },
    hitDirs: tr.hits.filter((h) => h.victim === me.id).map((h) => ({ yaw: r2(h.yaw), t: r2(h.t) })),
    ended: state.ended,
    winner: state.ended ? state.winner : null,
  };
}
