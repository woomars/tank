import { createRng, valueNoise } from './rng.js';
import { hexToWorld, worldToHex, hexDist, hexesInRadius, HEX_CIRCUMRADIUS } from './hex.js';
import { TILE_M, TANK_LEN_M, WORLD_TILES, SPAWN_SEP_M, SPAWN_HALF_W_M } from './config.js';

// 큰 육각 월드(반경 R = floor(지름/2)) 안의 작은 육각 타일. 시안 mockups/world.html 의 gen 이 기준.
// 높이·확률·가중치는 모두 정수(m, %). 북 = -z = 팀 A, 남 = +z = 팀 B.
export const CHUNK_RADIUS = 4;
const CHUNK_GAP = 2;
const SPAWN_ROWS = 3;
// 이웃 높이 차 한도. 꼭짓점 평균 면의 최대 기울기 = 4*STEP/(3*TILE_M) = tan 28° (< 30°)
const STEP = Math.floor((HEX_CIRCUMRADIUS * 3) / 4);
const OBJ_REACH = TILE_M / 2 - TANK_LEN_M / 2; // 장애물은 타일 중심에서 이 거리 안 -> 타일 경계마다 전차 폭 통로
const HILL = 59;
const THEMES = ['open', 'plain', 'forest', 'city', 'hills'];
const KINDS = ['tree', 'building', 'rock'];
const PICK = ['hills', 'forest', 'plain', 'city'];
const ROW_Z = (TILE_M * Math.sqrt(3)) / 2;

// 배치 구역 줄 |r| 범위 [lo, hi]: 안쪽 줄 사이가 SPAWN_SEP_M 가 되게, 월드가 작으면 가장자리 SPAWN_ROWS 줄
export function spawnRows(R) {
  const hi = Math.min(R, Math.ceil(SPAWN_SEP_M / 2 / ROW_Z) + SPAWN_ROWS - 1);
  return [hi - SPAWN_ROWS + 1, hi];
}

const PARAMS = {
  mountain: { w: { hills: 50, forest: 20, plain: 6, city: 0 }, amp: 59, off: 38, ns: 4, rock: 10, tree: 4, max: 6 },
  plain: { w: { hills: 10, forest: 10, plain: 50, city: 4 }, amp: 6, off: 3, ns: 3, rock: 4, tree: 4, max: 5 },
  city: { w: { hills: 0, forest: 5, plain: 15, city: 50 }, amp: 5, off: 3, ns: 3, rock: 5, tree: 1, max: 6 },
  mixed: { w: { hills: 20, forest: 20, plain: 20, city: 20 }, amp: 19, off: 12, ns: 3, rock: 6, tree: 4, max: 6 },
};

// 이웃 방향(각도 0°,60°..300° 순) 과 꼭짓점 i = 중심·이웃 i·이웃 i+1 의 무게중심
const NB = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
const CO = NB.map((a, i) => {
  const b = NB[(i + 1) % 6], pa = hexToWorld(a[0], a[1]), pb = hexToWorld(b[0], b[1]);
  return { x: (pa.x + pb.x) / 3, z: (pa.z + pb.z) / 3 };
});

function pickTheme(w, rng) {
  let x = rng.int(PICK.reduce((s, k) => s + w[k], 0));
  for (const k of PICK) { x -= w[k]; if (x < 0) return k; }
  return 'plain';
}

export function generateWorld({ seed, map, diameterTiles = WORLD_TILES }) {
  const P = PARAMS[map];
  if (!P) throw new Error('unknown map ' + map);
  seed |= 0;
  const R = Math.floor(diameterTiles / 2), W = 2 * R + 1;
  const rng = createRng(seed);
  const idx = new Int32Array(W * W).fill(-1);
  const at = (q, r) => (q < -R || q > R || r < -R || r > R ? -1 : idx[(q + R) * W + r + R]);
  const tiles = hexesInRadius(R).map(({ q, r }, i) => {
    idx[(q + R) * W + r + R] = i;
    const { x, z } = hexToWorld(q, r);
    return { q, r, x, z, h: 0, theme: 'open' };
  });
  const n = tiles.length;
  const [lo, hi] = spawnRows(R);
  const inBand = (r, pad = 0) => Math.abs(r) >= lo - pad && Math.abs(r) <= hi + pad;
  const isSpawn = (t) => inBand(t.r) && Math.abs(t.x) <= SPAWN_HALF_W_M;

  // 중형 덩어리: 겹치지 않고 간격 CHUNK_GAP 이상, 배치 구역과 그 둘레 한 줄에는 닿지 않음
  const chunks = [];
  const maxChunks = Math.max(1, Math.floor((P.max * n) / 547)); // 시안 R=13(547타일) 기준 개수를 넓이에 비례
  const minD = 2 * CHUNK_RADIUS + 1 + CHUNK_GAP;
  for (let tries = 0; tries < maxChunks * 100 && chunks.length < maxChunks; tries++) {
    const q = rng.int(W) - R, r = rng.int(W) - R;
    if (hexDist({ q, r }, { q: 0, r: 0 }) > R - CHUNK_RADIUS) continue;
    const { x, z } = hexToWorld(q, r);
    if (inBand(r, 1 + CHUNK_RADIUS) && Math.abs(x) <= SPAWN_HALF_W_M + TILE_M * (1 + CHUNK_RADIUS)) continue;
    if (chunks.some((c) => hexDist(c, { q, r }) < minD)) continue;
    chunks.push({ q, r, x, z, radius: CHUNK_RADIUS, theme: pickTheme(P.w, rng) });
  }
  const owner = new Int32Array(n).fill(-1), cdist = new Int32Array(n);
  const disk = hexesInRadius(CHUNK_RADIUS);
  chunks.forEach((c, ci) => {
    for (const d of disk) {
      const i = at(c.q + d.q, c.r + d.r);
      if (i >= 0) { owner[i] = ci; cdist[i] = hexDist(d, { q: 0, r: 0 }); }
    }
  });

  // 테마·기본 높이(정수 m)
  for (let i = 0; i < n; i++) {
    const t = tiles[i];
    let c = owner[i] >= 0 ? chunks[owner[i]] : null;
    const d = cdist[i];
    if (c && d === CHUNK_RADIUS && rng.int(100) < 35) c = null;
    t.theme = c ? c.theme : 'open';
    const nz = valueNoise((2 * t.q + t.r) / (2 * P.ns) + 5, t.r / P.ns + 9, seed) * 1024; // 정수 0..1024
    const base = Math.max(0, Math.floor(((nz - 512) * P.amp) / 512) + P.off);
    let h = base;
    if (t.theme === 'hills') h = base + Math.floor((HILL * Math.max(0, 48 - 10 * d)) / 48) + rng.int(7);
    else if (c) h = Math.floor((base * 35) / 100);
    if (inBand(t.r, 1) && Math.abs(t.x) <= SPAWN_HALF_W_M + TILE_M) h = 0; // 배치 구역 + 둘레 한 줄은 평지
    t.h = h;
  }

  // 경사 완화: 이웃보다 STEP 넘게 높으면 낮춤. 높이 오름차순 버킷 처리라 한 번에 수렴.
  let maxH = 0;
  for (const t of tiles) maxH = Math.max(maxH, t.h);
  const buckets = Array.from({ length: maxH + 1 }, () => []);
  tiles.forEach((t, i) => buckets[t.h].push(i));
  for (let b = 0; b <= maxH; b++) {
    for (const i of buckets[b]) {
      const t = tiles[i];
      if (t.h !== b) continue;
      for (const [dq, dr] of NB) {
        const j = at(t.q + dq, t.r + dr);
        if (j >= 0 && tiles[j].h > b + STEP) { tiles[j].h = b + STEP; buckets[b + STEP].push(j); }
      }
    }
  }

  // 꼭짓점 높이 = 그 꼭짓점을 공유하는 (있는) 타일들의 평균
  const ch = new Float64Array(n * 6);
  tiles.forEach((t, i) => {
    for (let k = 0; k < 6; k++) {
      const a = at(t.q + NB[k][0], t.r + NB[k][1]), b = at(t.q + NB[(k + 1) % 6][0], t.r + NB[(k + 1) % 6][1]);
      let s = t.h, m = 1;
      if (a >= 0) { s += tiles[a].h; m++; }
      if (b >= 0) { s += tiles[b].h; m++; }
      ch[i * 6 + k] = s / m;
    }
  });

  const tileIndexAt = (x, z) => { const { q, r } = worldToHex(x, z); return at(q, r); };
  // 점이 든 삼각형(중심, 꼭짓점 k, k+1) 과 무게 u(꼭짓점 k), v(꼭짓점 k+1)
  function locate(x, z) {
    const i = tileIndexAt(x, z);
    if (i < 0) return null;
    const t = tiles[i], px = x - t.x, pz = z - t.z;
    for (let k = 0; k < 6; k++) {
      const a = CO[k], b = CO[(k + 1) % 6], D = a.x * b.z - a.z * b.x;
      const u = (px * b.z - pz * b.x) / D, v = (a.x * pz - a.z * px) / D;
      if (u >= -1e-9 && v >= -1e-9) return { i, k, u, v, D };
    }
    return null;
  }
  function heightAt(x, z) {
    const L = locate(x, z);
    if (!L) return 0;
    const h0 = tiles[L.i].h;
    return h0 + L.u * (ch[L.i * 6 + L.k] - h0) + L.v * (ch[L.i * 6 + (L.k + 1) % 6] - h0);
  }
  function slopeAt(x, z) {
    const L = locate(x, z);
    if (!L) return 0;
    const h0 = tiles[L.i].h, A = ch[L.i * 6 + L.k] - h0, B = ch[L.i * 6 + (L.k + 1) % 6] - h0;
    const a = CO[L.k], b = CO[(L.k + 1) % 6];
    return Math.atan(Math.hypot(A * b.z - B * a.z, -A * b.x + B * a.x) / Math.abs(L.D));
  }

  // 장애물(순수 데이터). 기둥은 baseY 에서 baseY + h 까지. 배치 구역에는 없음.
  const objs = tiles.map(() => []);
  const add = (i, kind, r, h, maxOff) => {
    const m = Math.min(maxOff, Math.floor(((OBJ_REACH - r) * 7) / 10)); // 7/10 < 1/sqrt2 -> 중심 거리 + r <= OBJ_REACH
    const t = tiles[i], x = t.x + rng.int(2 * m + 1) - m, z = t.z + rng.int(2 * m + 1) - m;
    const sink = Math.ceil((r * 6) / 10); // 경사 30° 에서 밑면이 뜨지 않게
    objs[i].push({ x, z, r, h: h + sink, baseY: heightAt(x, z) - sink, kind });
  };
  for (let i = 0; i < n; i++) {
    const t = tiles[i];
    if (isSpawn(t)) continue;
    if (t.theme === 'forest') {
      if (rng.int(100) >= 15) for (let k = 0; k < 2; k++) add(i, 'tree', 3 + rng.int(3), 14 + rng.int(18), 6);
    } else if (t.theme === 'city') {
      if (((t.q % 4) + 4) % 4 === 0 || ((t.r % 5) + 5) % 5 === 0) t.road = true;
      else if (rng.int(100) < 75) {
        const tall = rng.int(100) < 18;
        add(i, 'building', 5 + rng.int(5), tall ? 87 + rng.int(70) : 24 + rng.int(56), 2);
        if (rng.int(100) < 30) add(i, 'building', 2 + rng.int(2), 14 + rng.int(21), 5);
      }
    } else if (rng.int(100) < P.rock) add(i, 'rock', 4 + rng.int(5), 9 + rng.int(20), 7);
    else if (rng.int(100) < P.tree) add(i, 'tree', 5 + rng.int(3), 16 + rng.int(14), 7);
  }

  const zones = {
    A: tiles.filter((t) => t.r < 0 && isSpawn(t)).map((t) => ({ x: t.x, z: t.z })),
    B: tiles.filter((t) => t.r > 0 && isSpawn(t)).map((t) => ({ x: t.x, z: t.z })),
  };

  const spawnZone = (team) => zones[team].map((p) => ({ ...p }));
  const tileAt = (x, z) => { const i = tileIndexAt(x, z); return i < 0 ? null : tiles[i]; };

  // 길 점검·보정 뒤 타일별 목록을 다시 만든다(장애물은 제 타일 안에 있음)
  const obstacles = repairPath({ diameterTiles, tileAt, spawnZone }, objs.flat());
  objs.forEach((_, i) => { objs[i] = []; });
  for (const o of obstacles) objs[tileIndexAt(o.x, o.z)].push(o);

  const reach = (radius) => Math.floor((HEX_CIRCUMRADIUS + OBJ_REACH + radius) / ((TILE_M * Math.sqrt(3)) / 2));
  const rings = new Map();
  function blocked(x, z, radius) {
    const { q, r } = worldToHex(x, z);
    if (at(q, r) < 0) return true;
    const k = reach(radius);
    if (!rings.has(k)) rings.set(k, hexesInRadius(k));
    for (const d of rings.get(k)) {
      const j = at(q + d.q, r + d.r);
      if (j < 0) continue;
      for (const o of objs[j]) {
        const dx = x - o.x, dz = z - o.z, rr = o.r + radius;
        if (dx * dx + dz * dz < rr * rr) return true;
      }
    }
    return false;
  }

  let hashStr = null;
  function hash() {
    if (hashStr) return hashStr;
    let h = 0x811c9dc5;
    const mix = (v) => { h = Math.imul(h ^ (v | 0), 0x01000193); };
    for (const t of tiles) { mix(t.h); mix(THEMES.indexOf(t.theme)); mix(t.road ? 1 : 0); }
    for (const o of obstacles) {
      mix(Math.round(o.x * 100)); mix(Math.round(o.z * 100)); mix(o.r); mix(o.h);
      mix(Math.round(o.baseY * 100)); mix(KINDS.indexOf(o.kind));
    }
    hashStr = (h >>> 0).toString(16).padStart(8, '0');
    return hashStr;
  }

  return {
    diameterTiles, tiles, chunks, obstacles, heightAt, slopeAt, blocked, hash, spawnZone, tileAt,
  };
}

// 막히면 가운데 세로 띠(타일 중심 |x| <= TILE_M) 장애물을, 그래도 막히면 전부 걷어낸 목록을 돌려줌.
export function repairPath(w, obstacles) {
  if (pathClear(w, obstacles)) return obstacles;
  const strip = obstacles.filter((o) => { const t = w.tileAt(o.x, o.z); return !t || Math.abs(t.x) > TILE_M; });
  return pathClear(w, strip) ? strip : [];
}

// 반경 TANK_LEN_M/2 전차가 북 구역 첫 점에서 남 구역(타일)까지 가는 길이 있나. w 는 diameterTiles·tileAt·spawnZone 만 씀.
// 장애물을 (r + 전차 반경) 만큼 칠한 3 m 격자에서 8방향 BFS. 경사는 검사하지 않음(STEP 으로 면 경사 30° 이하 보장).
export function pathClear(w, obstacles = w.obstacles) {
  const R = Math.floor(w.diameterTiles / 2), CELL = 3, RW = (R + 1) * TILE_M, tank = TANK_LEN_M / 2;
  const N = Math.ceil((2 * RW) / CELL) + 1;
  const free = new Uint8Array(N * N), goal = new Uint8Array(N * N);
  const [lo, hi] = spawnRows(R);
  for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) {
    const t = w.tileAt(ix * CELL - RW, iz * CELL - RW);
    if (t) { free[iz * N + ix] = 1; if (t.r >= lo && t.r <= hi && Math.abs(t.x) <= SPAWN_HALF_W_M) goal[iz * N + ix] = 1; } // 남 구역(generateWorld 의 isSpawn)
  }
  for (const o of obstacles) {
    const rr = o.r + tank, x0 = Math.max(0, Math.floor((o.x - rr + RW) / CELL)), x1 = Math.min(N - 1, Math.ceil((o.x + rr + RW) / CELL));
    const z0 = Math.max(0, Math.floor((o.z - rr + RW) / CELL)), z1 = Math.min(N - 1, Math.ceil((o.z + rr + RW) / CELL));
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
      const dx = ix * CELL - RW - o.x, dz = iz * CELL - RW - o.z;
      if (dx * dx + dz * dz < rr * rr) free[iz * N + ix] = 0;
    }
  }
  const s = w.spawnZone('A')[0];
  const start = Math.round((s.z + RW) / CELL) * N + Math.round((s.x + RW) / CELL);
  if (!free[start]) return false;
  const queue = new Int32Array(N * N);
  let head = 0, tail = 0;
  free[start] = 0; queue[tail++] = start;
  while (head < tail) {
    const c = queue[head++];
    if (goal[c]) return true;
    const ix = c % N, iz = (c - ix) / N;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const nx = ix + dx, nz = iz + dz;
      if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
      const m = nz * N + nx;
      if (free[m]) { free[m] = 0; queue[tail++] = m; }
    }
  }
  return false;
}