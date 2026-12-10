import { TILE_M } from './config.js';

// 뾰족 위(pointy-top) 축 좌표. 이웃 중심 간 거리 = TILE_M.
const SQRT3 = Math.sqrt(3);
export const HEX_CIRCUMRADIUS = TILE_M / SQRT3;

export function hexToWorld(q, r) {
  return { x: TILE_M * (q + r / 2), z: TILE_M * (SQRT3 / 2) * r };
}

export function worldToHex(x, z) {
  const rf = z / (TILE_M * SQRT3 / 2);
  const qf = x / TILE_M - rf / 2;
  const sf = -qf - rf;
  let q = Math.round(qf), r = Math.round(rf), s = Math.round(sf);
  const dq = Math.abs(q - qf), dr = Math.abs(r - rf), ds = Math.abs(s - sf);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return { q: q + 0, r: r + 0 }; // +0: -0 방지
}

export function hexDist(a, b) {
  const dq = a.q - b.q, dr = a.r - b.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
export function hexNeighbors(q, r) {
  return DIRS.map(([dq, dr]) => ({ q: q + dq, r: r + dr }));
}

export function hexesInRadius(R) {
  const out = [];
  for (let q = -R; q <= R; q++) {
    for (let r = Math.max(-R, -q - R); r <= Math.min(R, -q + R); r++) out.push({ q, r });
  }
  return out;
}
