import {
  TILE_M, TANK_LEN_M, TEAM_MIN_DIST_TILES, HITS_NON, RELOAD_S, RESPAWN_S, INVULN_S, PITCH_MIN_DEG, PITCH_MAX_DEG,
} from './config.js';
import { createRng } from './rng.js';
import { createTank, stepTank } from './tank.js';
import { fireShell, stepShell } from './ballistics.js';
import { segmentHit, applyHit } from './hit.js';
import { eyeVisible, createScout, radarSees, ScoutPool } from './vision.js';

const RAD = Math.PI / 180;
const TAU = Math.PI * 2;
const EPS = 1e-6;
const RADIUS = TANK_LEN_M / 2;
const SPAWN_GAP = 12;            // 같은 팀 최소 간격(m)
const SHELL_LIFE_S = 30;
const TERRAIN_STEP = 2;          // 포탄 선분 지형 표본 간격(m)
// hit.js 포신 치수: 포탑 기준 앞 1.0 m·높이 2.02 m 축, 길이 2.9 m
const PIVOT_F = 1.0, PIVOT_U = 2.02, BARREL_L = 2.9;

// 레버는 -1..1, 숫자가 아니거나 무한이면 0
const lever = (v) => { const n = +v; return Number.isFinite(n) ? Math.max(-1, Math.min(1, n)) : 0; };

export function muzzleOf(tank) {
  const p = tank.pitch || 0, f = PIVOT_F + BARREL_L * Math.cos(p);
  return {
    x: tank.x + Math.sin(tank.turretYaw) * f,
    y: tank.y + PIVOT_U + BARREL_L * Math.sin(p),
    z: tank.z - Math.cos(tank.turretYaw) * f,
  };
}

// 선분 a->b 가 지형·장애물에 처음 막히는 비율(0..1) 또는 null
function blockedAt(world, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len2 = dx * dx + dz * dz;
  let best = null;
  const n = Math.max(1, Math.ceil(Math.sqrt(len2) / TERRAIN_STEP));
  for (let i = 1; i <= n; i++) {
    const f = i / n;
    if (a.y + dy * f < world.heightAt(a.x + dx * f, a.z + dz * f)) { best = f; break; }
  }
  if (len2 < 1e-12) return best;
  for (const o of world.obstacles || []) {
    const fx = a.x - o.x, fz = a.z - o.z;
    const B = 2 * (fx * dx + fz * dz), C = fx * fx + fz * fz - o.r * o.r, disc = B * B - 4 * len2 * C;
    if (disc < 0) continue;
    const s = Math.sqrt(disc);
    const t0 = Math.max(0, (-B - s) / (2 * len2)), t1 = Math.min(1, (-B + s) / (2 * len2));
    if (t0 > t1 || (best !== null && t0 >= best)) continue;
    const y0 = a.y + dy * t0, y1 = a.y + dy * t1;
    if (Math.min(y0, y1) <= o.baseY + o.h && Math.max(y0, y1) >= o.baseY) best = t0;
  }
  return best;
}

export function createSim({ world, mode, durationSec = 300, slots, seed }) {
  const rng = createRng(seed);
  const state = { t: 0, tanks: [], shells: [], scouts: [], score: { A: 0, B: 0 }, ended: false, winner: null };
  const byId = new Map(), inputs = new Map(), pools = new Map();
  let events = [], commands = [];
  const emit = (e) => events.push({ ...e, t: state.t });
  const enemyMin = TEAM_MIN_DIST_TILES * TILE_M;
  const facing = (team) => (team === 'A' ? Math.PI : 0); // A 북 -> 남쪽을 봄
  const clearInput = (t) => inputs.set(t.id, { l: 0, r: 0, yaw: t.turretYaw, pitch: t.pitch, scoped: false });

  // 자기 구역 타일 중심 중 막히지 않고 아군과 SPAWN_GAP, 적과 enemyMin 이상 떨어진 곳(없으면 조건 완화)
  function spot(team, others) {
    const zone = world.spawnZone(team), start = rng.int(zone.length);
    const free = (p) => !world.blocked(p.x, p.z, RADIUS);
    const gap = (p) => others.every((o) => o.team !== team || Math.hypot(o.x - p.x, o.z - p.z) >= SPAWN_GAP);
    const far = (p) => others.every((o) => o.team === team || Math.hypot(o.x - p.x, o.z - p.z) >= enemyMin);
    for (const ok of [(p) => free(p) && gap(p) && far(p), (p) => free(p) && gap(p), () => true]) {
      for (let k = 0; k < zone.length; k++) {
        const p = zone[(start + k) % zone.length];
        if (ok(p)) return p;
      }
    }
    return zone[start];
  }

  for (const s of slots) {
    const p = spot(s.team, state.tanks);
    const t = createTank({ id: s.playerId, team: s.team, x: p.x, z: p.z, yaw: facing(s.team) });
    Object.assign(t, { y: world.heightAt(p.x, p.z), bot: !!s.bot, reload: 0, invuln: 0, scoped: false, respawnAt: null, scoutCount: 0 });
    state.tanks.push(t);
    byId.set(t.id, t);
    pools.set(t.id, new ScoutPool());
    t.scoutCount = pools.get(t.id).count;
    clearInput(t);
  }
  const teams = new Set(slots.map((s) => s.team));

  function respawn(t) {
    const p = spot(t.team, state.tanks.filter((o) => o.alive));
    Object.assign(t, {
      x: p.x, z: p.z, y: world.heightAt(p.x, p.z), yaw: facing(t.team), turretYaw: facing(t.team), pitch: 0,
      vl: 0, vr: 0, speed: 0, yawRate: 0, hp: HITS_NON, alive: true, reload: 0, invuln: INVULN_S, respawnAt: null,
    });
    clearInput(t);
    emit({ type: 'respawn', player: t.id, x: t.x, z: t.z });
  }

  function fire(t) {
    if (t.reload > EPS) return;
    t.reload = RELOAD_S;
    t.invuln = 0;
    const m = muzzleOf(t);
    state.shells.push({ ...fireShell(m, t.turretYaw, t.pitch), shooter: t.id, team: t.team, born: state.t });
    emit({ type: 'fire', shooter: t.id, x: t.x, z: t.z });
  }

  function scout(t) {
    const pool = pools.get(t.id);
    if (!pool.use()) return;
    t.scoutCount = pool.count;
    state.scouts.push({ ...createScout(t.team, t.x, t.z, state.t), owner: t.id });
    emit({ type: 'scout', player: t.id, team: t.team, x: t.x, z: t.z });
  }

  function hitTank(v, zone, attacker) {
    if (v.invuln > EPS) return; // 무적: 포탄만 막고 피해 없음
    emit({ type: 'hit', victim: v.id, zone, attacker: attacker.id });
    if (applyHit(v, zone) !== 'destroyed') return;
    state.score[attacker.team]++;
    emit({ type: 'kill', victim: v.id, attacker: attacker.id, x: v.x, z: v.z });
    clearInput(v);
    if (mode === 'endless') v.respawnAt = state.t + RESPAWN_S;
  }

  function stepShells(dt) {
    const keep = [];
    for (const s of state.shells) {
      const a = { x: s.x, y: s.y, z: s.z };
      Object.assign(s, stepShell(s, dt));
      if (!Number.isFinite(s.x + s.y + s.z)) continue; // 잘못된 포탄은 버림
      let tank = null, best = Infinity, zone = null;
      for (const v of state.tanks) {
        if (!v.alive || v.team === s.team) continue; // 아군은 관통
        const h = segmentHit(v, a, s);
        if (h && h.t < best) { best = h.t; tank = v; zone = h.zone; }
      }
      const block = blockedAt(world, a, s);
      if (tank && (block === null || best <= block)) { hitTank(tank, zone, byId.get(s.shooter)); continue; }
      if (block !== null || state.t - s.born > SHELL_LIFE_S) continue;
      keep.push(s);
    }
    state.shells = keep;
  }

  function end(winner) {
    state.ended = true;
    state.winner = winner;
    emit({ type: 'end', winner });
  }

  function checkEnd() {
    if (mode === 'endless') {
      if (state.t < durationSec - EPS) return;
      const { A, B } = state.score;
      end(A > B ? 'A' : B > A ? 'B' : 'draw');
    } else if (teams.size > 1) {
      const alive = (team) => state.tanks.some((t) => t.alive && t.team === team);
      const a = alive('A'), b = alive('B');
      if (!a || !b) end(a ? 'A' : b ? 'B' : 'draw');
    }
  }

  return {
    state,
    input(playerId, i) {
      const t = byId.get(playerId);
      if (!t || !t.alive || state.ended) return;
      // Infinity·NaN 각도는 버리고 직전 값 유지(무한 각도 포탄이 모든 판정을 통과하던 문제)
      const prev = inputs.get(playerId), yaw = +i.yaw, pitch = +i.pitch;
      inputs.set(playerId, {
        l: lever(i.l), r: lever(i.r),
        yaw: Number.isFinite(yaw) ? ((yaw % TAU) + TAU) % TAU : prev.yaw,
        pitch: Number.isFinite(pitch) ? pitch : prev.pitch,
        scoped: !!i.scoped,
      });
    },
    command(playerId, c) {
      const t = byId.get(playerId);
      if (t && t.alive && !state.ended && (c === 'fire' || c === 'scout')) commands.push([playerId, c]);
    },
    step(dt) {
      if (state.ended) return;
      state.t += dt;
      for (const t of state.tanks) {
        if (!t.alive) {
          if (t.respawnAt !== null && state.t >= t.respawnAt - EPS) respawn(t);
          continue;
        }
        const i = inputs.get(t.id);
        t.turretYaw = i.yaw;
        t.pitch = Math.min(PITCH_MAX_DEG * RAD, Math.max(PITCH_MIN_DEG * RAD, i.pitch));
        t.scoped = i.scoped;
        if (i.l || i.r) t.invuln = 0;
        t.invuln = Math.max(0, t.invuln - dt);
        t.reload = Math.max(0, t.reload - dt);
        stepTank(t, i, world, dt);
      }
      for (const t of state.tanks) {
        const pool = pools.get(t.id);
        pool.charge(dt);
        t.scoutCount = pool.count;
      }
      const cmds = commands;
      commands = [];
      for (const [id, c] of cmds) {
        const t = byId.get(id);
        if (!t.alive) continue;
        if (c === 'fire') fire(t); else scout(t);
      }
      stepShells(dt);
      state.scouts = state.scouts.filter((s) => state.t < s.expiresAt - EPS);
      checkEnd();
    },
    drainEvents() {
      const out = events;
      events = [];
      return out;
    },
    // 플레이어 팀이 지금 보는 적: 살아 있는 아군 맨눈/조준경 또는 자기 팀 정찰병 레이더 빔
    visibleTo(playerId) {
      const me = byId.get(playerId);
      if (!me) return [];
      const allies = state.tanks.filter((t) => t.alive && t.team === me.team);
      const scouts = state.scouts.filter((s) => s.team === me.team && state.t < s.expiresAt - EPS);
      return state.tanks.filter((e) => e.alive && e.team !== me.team
        && (allies.some((a) => eyeVisible(world, a, e, a.scoped)) || scouts.some((s) => radarSees(world, s, e, state.t))));
    },
  };
}
