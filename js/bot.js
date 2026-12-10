import { pitchForRange, flightTime } from './ballistics.js';
import { createRng } from './rng.js';
import { eyeVisible, hasLineOfSight } from './vision.js';
import { muzzleOf } from './sim.js';

// 봇은 자기 전차와 sim.visibleTo(playerId)(사람과 같은 시야·정찰 규칙)만 본다. 조작은 sim.input/command.
// world 를 주면 팀이 찾은 적 중 내 조준경에 보이고 포구에서 겨눌 곳이 트인 적에게만 쏜다(언덕·나무 너머 헛사격 방지).
const RAD = Math.PI / 180;
const THINK_S = 0.1;          // 생각 간격
const REACTION_S = 0.4;       // 표적을 처음 본 뒤 첫 사격까지
const AIM_ERR = 0.5 * RAD;    // 조준 오차 ±0.5도
const AIM_HS = [1.5, 2.1];    // 표적 겨누는 높이(m): 차체, 가리면 포탑
const MUZZLE_U = 2.02, MUZZLE_F = 3.9; // 포구 높이·앞 거리(sim.muzzleOf)
const ENGAGE_M = 500;         // 이보다 멀면 표적 쪽으로 다가감
const WAYPOINT_M = 60;
const STUCK_S = 2, STUCK_M = 3, DETOUR_S = 4; // STUCK_S 동안 목표에 STUCK_M 도 못 다가가면 비켜 감(연속이면 2배씩, 최대 16 s)
const EVADE_S = 3;
const FEELER_M = [8, 16], FEELER_R = 3.5;  // 앞을 살피는 거리(m)·반경(m)
const FEELER_OFFS = [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2]; // 목표 방위에서 꺾는 각(rad), 작은 것부터
const SCOUT_GAP_S = 10;

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v) => Math.max(-1, Math.min(1, v));
const bearing = (a, b) => Math.atan2(b.x - a.x, -(b.z - a.z));

// 탄도 계산은 비싸서 5 m 단위로 기억
const pitchMemo = new Map(), timeMemo = new Map();
function ballistic(range) {
  const k = Math.max(1, Math.round(range / 5));
  if (!pitchMemo.has(k)) {
    const p = pitchForRange(k * 5);
    pitchMemo.set(k, p);
    timeMemo.set(k, flightTime(k * 5, p));
  }
  return { pitch: pitchMemo.get(k), time: timeMemo.get(k) };
}

function seedOf(id) {
  let h = 0x811C9DC5;
  for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  return h;
}

export function createBot(playerId, world = null) {
  const rng = createRng(seedOf(playerId));
  const err = () => (rng.next() - 0.5) * 2 * AIM_ERR;
  let clock = 0, acc = 0;
  let route = null, wp = 0, lastHp = null, lastScout = -Infinity;
  let target = null;                 // { id, seenAt, x, z, t, vx, vz }
  let lastKnown = null;              // 놓친 표적의 마지막 위치
  let check = null, detourUntil = -1, detourYaw = 0, detourSide = 1, detours = 0, evadeUntil = -1, evadeSide = 1;

  // 방위 쪽으로 몰기. 오른쪽(시계)으로 돌려면 왼쪽 궤도가 빠르게(l > r).
  function steer(me, yaw) {
    const e = wrap(yaw - me.yaw);
    if (Math.abs(e) > 0.6) return { l: Math.sign(e) * 0.6, r: -Math.sign(e) * 0.6 };
    return { l: Math.max(0, clamp(1 + 2 * e)), r: Math.max(0, clamp(1 - 2 * e)) };
  }

  // 앞쪽 8·16 m 가 막혔으면 목표 방위에서 가장 덜 꺾인 트인 방향(나무·바위를 미리 비켜 감)
  function clearYaw(me, want) {
    if (!world) return want;
    for (const off of FEELER_OFFS) {
      const y = want + off, sx = Math.sin(y), cz = -Math.cos(y);
      if (FEELER_M.every((d) => !world.blocked(me.x + sx * d, me.z + cz * d, FEELER_R))) return y;
    }
    return want;
  }

  function drive(me, goal) {
    if (clock < evadeUntil) return { l: evadeSide, r: evadeSide * 0.2 };
    if (!goal) { check = null; return { l: 0, r: 0 }; }
    // 끼임(나무를 따라 미끄러지는 것 포함): 목표에 못 다가가면 DETOUR_S 동안 좌우 번갈아 90도 비켜 감
    const d = Math.hypot(goal.x - me.x, goal.z - me.z);
    if (clock < detourUntil) check = null;
    else if (!check) check = { d, t: clock };
    else if (clock - check.t >= STUCK_S) {
      if (check.d - d < STUCK_M) {
        detourSide = -detourSide;
        detourYaw = me.yaw + detourSide * Math.PI / 2;
        detourUntil = clock + DETOUR_S * 2 ** Math.min(detours++, 2);
      } else detours = 0;
      check = null;
    }
    return steer(me, clock < detourUntil ? detourYaw : clearYaw(me, bearing(me, goal)));
  }

  // 순찰: 월드 중심 -> 적 구역(배치 구역은 z=0 대칭) -> 적 구역 좌우를 훑음. 처음 본 내 위치로 정한다.
  function patrolGoal(me) {
    if (!route) {
      const z = -0.85 * me.z, w = 0.5 * Math.abs(me.z);
      route = [{ x: 0, z: 0 }, { x: 0, z }, { x: -w, z }, { x: w, z }];
    }
    if (Math.hypot(me.x - route[wp].x, me.z - route[wp].z) < WAYPOINT_M) wp = wp + 1 < route.length ? wp + 1 : 1;
    return route[wp];
  }

  // 표적 위치 기록, 속도는 직전 관측과의 차이
  function track(e) {
    if (!target || target.id !== e.id) {
      target = { id: e.id, seenAt: clock, x: e.x, z: e.z, t: clock, vx: 0, vz: 0 };
      return;
    }
    const dt = clock - target.t;
    if (dt > 1e-9) { target.vx = (e.x - target.x) / dt; target.vz = (e.z - target.z) / dt; }
    Object.assign(target, { x: e.x, z: e.z, t: clock });
  }

  // 포구에서 표적까지 트인 겨눌 높이, 없으면 null
  function aimHeight(me, e) {
    if (!world) return AIM_HS[0];
    if (!eyeVisible(world, me, e, true)) return null;
    const m = muzzleOf({ ...me, turretYaw: bearing(me, e), pitch: 0 });
    return AIM_HS.find((h) => hasLineOfSight(world, m, { x: e.x, y: e.y + h, z: e.z })) ?? null;
  }

  // 표적 미래 위치로 리드: 비행시간만큼 앞을 겨눈다(3회 반복)
  function solution(me, e, h) {
    let px = e.x, pz = e.z, b = null;
    for (let i = 0; i < 3; i++) {
      const d = Math.hypot(px - me.x, pz - me.z);
      b = ballistic(d - MUZZLE_F);
      px = e.x + target.vx * b.time;
      pz = e.z + target.vz * b.time;
    }
    const d = Math.hypot(px - me.x, pz - me.z);
    const drop = (e.y + h - (me.y + MUZZLE_U)) / d;
    return { yaw: bearing(me, { x: px, z: pz }), pitch: b.pitch + drop };
  }

  return {
    think(sim, dt) {
      clock += dt;
      acc += dt;
      if (acc < THINK_S - 1e-9) return;
      acc = 0;
      const me = sim.state.tanks.find((t) => t.id === playerId);
      if (!me || !me.alive) { target = null; lastHp = null; return; }
      // 맞으면 차체 방향을 틀어 피한다
      if (lastHp !== null && me.hp < lastHp) { evadeUntil = clock + EVADE_S; evadeSide = -evadeSide; }
      lastHp = me.hp;

      // 내 눈에 보이는 적 우선, 그다음 가까운 적
      let near = null, nd = Infinity, aimH = null;
      for (const e of sim.visibleTo(playerId)) {
        const d = Math.hypot(e.x - me.x, e.z - me.z), h = aimHeight(me, e);
        if ((h !== null && aimH === null) || ((h === null) === (aimH === null) && d < nd)) { nd = d; near = e; aimH = h; }
      }
      const see = aimH !== null;
      if (!near) {
        target = null;
        if (lastKnown && Math.hypot(me.x - lastKnown.x, me.z - lastKnown.z) < WAYPOINT_M) lastKnown = null;
        sim.input(playerId, { ...drive(me, lastKnown || patrolGoal(me)), yaw: me.turretYaw, pitch: 0, scoped: true });
        if (me.scoutCount > 0 && clock - lastScout >= SCOUT_GAP_S) { lastScout = clock; sim.command(playerId, 'scout'); }
        return;
      }
      track(near);
      lastKnown = { x: near.x, z: near.z };
      const move = drive(me, nd > ENGAGE_M || !see ? near : null);
      if (see && me.reload <= 0 && clock - target.seenAt >= REACTION_S - 1e-9) {
        const s = solution(me, near, aimH);
        sim.input(playerId, { ...move, yaw: s.yaw + err(), pitch: s.pitch, scoped: true });
        sim.command(playerId, 'fire');
      } else {
        sim.input(playerId, { ...move, yaw: bearing(me, near), pitch: me.pitch, scoped: true });
      }
    },
  };
}