import {
  TILE_M, SIGHT_NAKED_TILES, SIGHT_SCOPE_TILES, RADAR_RANGE_TILES, RADAR_ARC_DEG, RADAR_PERIOD_S,
  VIEWSHED_RAYS, SCOUT_MAX, SCOUT_CHARGE_S, SCOUT_LIFETIME_S,
} from './config.js';

// 눈높이(전차 바닥 위) 와 표적 중심 높이. 시선은 눈 -> 표적 중심 선분.
export const EYE_H = 2.6;
export const TARGET_H = 1.5;
export const SCOUT_EYE_H = 3;
const TERRAIN_STEP = 5;
const CELL = 32;
const TWO_PI = Math.PI * 2;

// 장애물 격자(중심 기준). world.obstacles 배열마다 한 번만 만든다.
const grids = new WeakMap();
function gridOf(obstacles) {
  let g = grids.get(obstacles);
  if (!g) {
    g = new Map();
    for (const o of obstacles) {
      const k = Math.floor(o.x / CELL) * 100003 + Math.floor(o.z / CELL);
      const a = g.get(k);
      if (a) a.push(o); else g.set(k, [o]);
    }
    grids.set(obstacles, g);
  }
  return g;
}

// 선분 근처 장애물. 24 m 간격 표본의 3x3 칸(칸 32 m > 반경 + 12 m) 이면 선분에 닿는 것은 모두 잡힌다.
function nearSegment(world, x0, z0, x1, z1) {
  const obs = world.obstacles;
  if (!obs || !obs.length) return [];
  const g = gridOf(obs), len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(len / 24));
  const seen = new Set(), out = [];
  for (let i = 0; i <= n; i++) {
    const cx = Math.floor((x0 + ((x1 - x0) * i) / n) / CELL), cz = Math.floor((z0 + ((z1 - z0) * i) / n) / CELL);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const list = g.get((cx + a) * 100003 + cz + b);
      if (list) for (const o of list) if (!seen.has(o)) { seen.add(o); out.push(o); }
    }
  }
  return out;
}

// 정사각 범위 안 장애물(중심 기준)
function nearBox(world, x0, z0, x1, z1) {
  const obs = world.obstacles;
  if (!obs || !obs.length) return [];
  const g = gridOf(obs), out = [];
  for (let cx = Math.floor(x0 / CELL) - 1; cx <= Math.floor(x1 / CELL) + 1; cx++) {
    for (let cz = Math.floor(z0 / CELL) - 1; cz <= Math.floor(z1 / CELL) + 1; cz++) {
      const list = g.get(cx * 100003 + cz);
      if (list) for (const o of list) out.push(o);
    }
  }
  return out;
}

// 눈 from -> 표적 to 사이를 지형 높이와 장애물 원통이 가리지 않으면 true
export function hasLineOfSight(world, from, to) {
  const dx = to.x - from.x, dz = to.z - from.z, len = Math.hypot(dx, dz);
  if (len < 1e-6) return true;
  const steps = Math.ceil(len / TERRAIN_STEP);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (world.heightAt(from.x + dx * t, from.z + dz * t) > from.y + (to.y - from.y) * t) return false;
  }
  const a = dx * dx + dz * dz;
  for (const o of nearSegment(world, from.x, from.z, to.x, to.z)) {
    const fx = from.x - o.x, fz = from.z - o.z;
    const b = 2 * (fx * dx + fz * dz), c = fx * fx + fz * fz - o.r * o.r, disc = b * b - 4 * a * c;
    if (disc < 0) continue;
    const s = Math.sqrt(disc);
    const t0 = Math.max(0, (-b - s) / (2 * a)), t1 = Math.min(1, (-b + s) / (2 * a));
    if (t0 > t1) continue;
    const y0 = from.y + (to.y - from.y) * t0, y1 = from.y + (to.y - from.y) * t1;
    if (Math.min(y0, y1) <= o.baseY + o.h && Math.max(y0, y1) >= o.baseY) return false;
  }
  return true;
}

const eyeOf = (t, h) => ({ x: t.x, y: t.y + h, z: t.z });

export function eyeVisible(world, viewer, target, scoped) {
  const range = (scoped ? SIGHT_SCOPE_TILES : SIGHT_NAKED_TILES) * TILE_M;
  if (Math.hypot(target.x - viewer.x, target.z - viewer.z) > range) return false;
  return hasLineOfSight(world, eyeOf(viewer, EYE_H), eyeOf(target, TARGET_H));
}

export function createScout(team, x, z, now) {
  return { team, x, z, placedAt: now, expiresAt: now + SCOUT_LIFETIME_S };
}

// 레이더 빔 중심 방위(북 기준 시계 방향, 라디안 0..2PI). 2초에 1회전.
export function radarAngle(scout, now) {
  const a = (((now - scout.placedAt) / RADAR_PERIOD_S) * TWO_PI) % TWO_PI;
  return a < 0 ? a + TWO_PI : a;
}

export function radarSees(world, scout, target, now) {
  const dx = target.x - scout.x, dz = target.z - scout.z;
  if (Math.hypot(dx, dz) > RADAR_RANGE_TILES * TILE_M) return false;
  let diff = Math.atan2(dx, -dz) - radarAngle(scout, now);
  diff = ((diff + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI;
  if (Math.abs(diff) > (RADAR_ARC_DEG * Math.PI) / 360) return false;
  const y = world.heightAt(scout.x, scout.z) + SCOUT_EYE_H;
  return hasLineOfSight(world, { x: scout.x, y, z: scout.z }, eyeOf(target, TARGET_H));
}

export class ScoutPool {
  constructor() { this.count = SCOUT_MAX; this.progress = 0; }
  charge(dt) {
    if (this.count >= SCOUT_MAX) { this.progress = 0; return; }
    this.progress += dt;
    while (this.progress >= SCOUT_CHARGE_S && this.count < SCOUT_MAX) { this.progress -= SCOUT_CHARGE_S; this.count++; }
    if (this.count >= SCOUT_MAX) this.progress = 0;
  }
  use() {
    if (this.count <= 0) return false;
    this.count--;
    return true;
  }
}
export const createScoutPool = () => new ScoutPool();

// 수평선 알고리즘: origin 에서 각 방향으로 가려지기 직전까지의 거리(최대 rangeM)를 꼭짓점으로 돌려준다.
// 지형은 5 m 간격 표본, 장애물은 광선-원 교차로 처음 만나는 면에서 끝난다(원통 윗면이 시선 아래면 무시).
export function viewshedPolygon(world, origin, rangeM, eyeH, rays = VIEWSHED_RAYS) {
  const eyeY = world.heightAt(origin.x, origin.z) + eyeH;
  const near = nearBox(world, origin.x - rangeM, origin.z - rangeM, origin.x + rangeM, origin.z + rangeM);
  const out = [];
  for (let i = 0; i < rays; i++) {
    const ang = (i / rays) * TWO_PI, ux = Math.sin(ang), uz = -Math.cos(ang);
    // 이 광선에 닿는 장애물의 (진입 거리, 윗면 기울기)
    const hits = [];
    for (const o of near) {
      const fx = origin.x - o.x, fz = origin.z - o.z, b = fx * ux + fz * uz, c = fx * fx + fz * fz - o.r * o.r;
      if (c <= 0) continue; // 시작점이 안
      const disc = b * b - c;
      if (disc < 0) continue;
      const d = -b - Math.sqrt(disc);
      if (d > 0 && d <= rangeM) hits.push({ d, slope: (o.baseY + o.h - eyeY) / d });
    }
    hits.sort((p, q) => p.d - q.d);
    let maxBlock = -Infinity, hi = 0, result = rangeM;
    let prev = 0, d = 0;
    scan: while (d < rangeM) {
      prev = d;
      d = Math.min(rangeM, d + Math.max(TERRAIN_STEP, d * 0.03)); // 멀수록 성긴 표본
      while (hi < hits.length && hits[hi].d <= d) {
        const h = hits[hi++];
        if (h.slope >= maxBlock - 1e-9) { result = h.d; break scan; }
      }
      const g = (world.heightAt(origin.x + ux * d, origin.z + uz * d) - eyeY) / d;
      if (g < maxBlock - 1e-9) { result = prev; break; }
      if (g > maxBlock) maxBlock = g;
    }
    result = Math.max(0, Math.min(rangeM, result));
    out.push({ x: origin.x + ux * result, z: origin.z + uz * result });
  }
  return out;
}
