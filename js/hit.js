// 전차 로컬 좌표: f = 앞(+), s = 오른쪽(+), u = 위(+). 치수는 mockups/tanks.js(sherman)와 같다.
// part: 'hull' 차체 기준, 'turret' 포탑 기준(turretYaw 따라 회전), 'barrel' 포탑 기준 + 포신 고각.
export const ZONES = [
  { zone: 'non', part: 'hull', min: [-2.9, -1.35, 0], max: [2.95, -0.95, 0.9] },   // 왼쪽 캐터필러
  { zone: 'non', part: 'hull', min: [-2.9, 0.95, 0], max: [2.95, 1.35, 0.9] },     // 오른쪽 캐터필러
  { zone: 'crit', part: 'hull', min: [-2.9, -1.15, 0.45], max: [0.3, 1.15, 1.6] }, // 차체 후면(엔진)
  { zone: 'non', part: 'hull', min: [0.3, -1.15, 0.45], max: [2.95, 1.15, 1.6] },  // 차체 전면
  { zone: 'crit', part: 'turret', min: [-1.0, -0.95, 1.6], max: [1.05, 0.95, 2.55] }, // 포탑
  { zone: 'non', part: 'barrel', min: [1.0, -0.1, 1.92], max: [3.9, 0.1, 2.12] },  // 포신
];
const BARREL_PIVOT = [1.0, 2.02];

// 선분 vs 축 정렬 상자(slab). 처음 닿는 t(0..1) 또는 null.
function slab(p, d, min, max) {
  let t0 = 0, t1 = 1;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-12) {
      if (p[i] < min[i] || p[i] > max[i]) return null;
    } else {
      let a = (min[i] - p[i]) / d[i], b = (max[i] - p[i]) / d[i];
      if (a > b) [a, b] = [b, a];
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
      if (t0 > t1) return null;
    }
  }
  return t0;
}

// 월드 점 -> 차체 로컬 [f, s, u]. yaw 는 R10: 앞 = (sin yaw, -cos yaw), 오른쪽 = (cos yaw, sin yaw)
function toHull(tank, v) {
  const dx = v.x - tank.x, dz = v.z - tank.z, sy = Math.sin(tank.yaw), cy = Math.cos(tank.yaw);
  return [dx * sy - dz * cy, dx * cy + dz * sy, v.y - tank.y];
}
function toTurret([f, s, u], d) {
  const c = Math.cos(d), n = Math.sin(d);
  return [f * c + s * n, -f * n + s * c, u];
}
function toBarrel([f, s, u], pitch) {
  const pf = f - BARREL_PIVOT[0], pu = u - BARREL_PIVOT[1], c = Math.cos(pitch), n = Math.sin(pitch);
  return [pf * c + pu * n + BARREL_PIVOT[0], s, -pf * n + pu * c + BARREL_PIVOT[1]];
}

export function segmentHit(tank, a, b) {
  if (!tank.alive) return null;
  if (![a.x, a.y, a.z, b.x, b.y, b.z].every(Number.isFinite)) return null;
  const dTurret = (tank.turretYaw ?? tank.yaw) - tank.yaw, pitch = tank.pitch || 0;
  const frames = {
    hull: (v) => toHull(tank, v),
    turret: (v) => toTurret(toHull(tank, v), dTurret),
    barrel: (v) => toBarrel(toTurret(toHull(tank, v), dTurret), pitch),
  };
  const pa = {}, pb = {};
  for (const k in frames) { pa[k] = frames[k](a); pb[k] = frames[k](b); }
  let best = null;
  for (const z of ZONES) {
    const p = pa[z.part], q = pb[z.part];
    const t = slab(p, [q[0] - p[0], q[1] - p[1], q[2] - p[2]], z.min, z.max);
    if (t === null) continue;
    if (!best || t < best.t - 1e-9 || (Math.abs(t - best.t) <= 1e-9 && z.zone === 'crit')) best = { zone: z.zone, t };
  }
  return best;
}

export function applyHit(tank, zone) {
  if (zone === 'crit') { tank.hp = 0; tank.alive = false; return 'destroyed'; }
  tank.hp -= 1;
  if (tank.hp <= 0) { tank.alive = false; return 'destroyed'; }
  return 'damaged';
}
