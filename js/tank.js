import { SPEED_MAX, BACK_MAX, ACCEL, TRACK_W, TANK_LEN_M, HITS_NON, MAX_SLOPE_DEG, CLIMB_SLOPE_DEG, FOREST_SPEED_K } from './config.js';

const RAD = Math.PI / 180;
const RADIUS = TANK_LEN_M / 2;

export function createTank({ id, team, x, z, yaw }) {
  return {
    id, team, x, y: 0, z, yaw,
    vl: 0, vr: 0, speed: 0, yawRate: 0,
    turretYaw: yaw, pitch: 0,
    hp: HITS_NON, alive: true,
  };
}

const target = (lever) => {
  const l = Math.max(-1, Math.min(1, lever || 0));
  return l * (l >= 0 ? SPEED_MAX : BACK_MAX);
};
const approach = (v, to, d) => (v < to ? Math.min(to, v + d) : Math.max(to, v - d));

// yaw = 북 기준 시계 방향(R10). 오른쪽 궤도가 더 빠르면 왼쪽(yaw 감소)으로 휜다.
export function stepTank(t, input, world, dt) {
  if (!t.alive) { t.vl = t.vr = t.speed = t.yawRate = 0; return; }
  let tl = target(input.l), tr = target(input.r);
  // 반대 방향 입력이면 작은 쪽 크기로 맞춰 제자리 선회가 대칭이 되게 한다
  if (tl * tr < 0) { const m = Math.min(Math.abs(tl), Math.abs(tr)); tl = Math.sign(tl) * m; tr = Math.sign(tr) * m; }
  t.vl = approach(t.vl, tl, ACCEL * dt);
  t.vr = approach(t.vr, tr, ACCEL * dt);
  t.speed = (t.vl + t.vr) / 2;
  t.yawRate = (t.vl - t.vr) / TRACK_W;
  t.yaw += t.yawRate * dt;

  let k = 1;
  const tile = world.tileAt(t.x, t.z);
  if (tile && tile.theme === 'forest') k *= FOREST_SPEED_K;
  const hx = Math.sin(t.yaw), hz = -Math.cos(t.yaw), dir = t.speed < 0 ? -1 : 1;
  const slope = world.slopeAt(t.x, t.z) / RAD;
  if (slope > CLIMB_SLOPE_DEG && t.speed !== 0) {
    const ahead = world.heightAt(t.x + hx * dir, t.z + hz * dir) - world.heightAt(t.x, t.z);
    if (ahead > 0) k *= Math.max(0.3, 1 - (0.7 * (slope - CLIMB_SLOPE_DEG)) / (MAX_SLOPE_DEG - CLIMB_SLOPE_DEG));
  }

  const dx = hx * t.speed * k * dt, dz = hz * t.speed * k * dt;
  // 막히면 축별로 미끄러지고, 둘 다 막히면 제자리
  if (!world.blocked(t.x + dx, t.z + dz, RADIUS)) { t.x += dx; t.z += dz; }
  else if (dx && !world.blocked(t.x + dx, t.z, RADIUS)) t.x += dx;
  else if (dz && !world.blocked(t.x, t.z + dz, RADIUS)) t.z += dz;
  t.y = world.heightAt(t.x, t.z);
}
