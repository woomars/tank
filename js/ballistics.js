import { MUZZLE_V, GRAVITY, DRAG_K } from './config.js';

const SUB_DT = 1 / 240; // 고정 하위 단계
// 방향 규칙(R10): yaw 는 북(-z) 기준 시계 방향 방위, x=동, z=남. (dx,dz)=(sin,-cos), y 가 위.

function sub(s, h) {
  const v = Math.hypot(s.vx, s.vy, s.vz);
  const ax = -DRAG_K * v * s.vx;
  const ay = -GRAVITY - DRAG_K * v * s.vy;
  const az = -DRAG_K * v * s.vz;
  const vx = s.vx + ax * h, vy = s.vy + ay * h, vz = s.vz + az * h;
  // 사다리꼴 위치 갱신(2차)
  return {
    x: s.x + (s.vx + vx) * 0.5 * h,
    y: s.y + (s.vy + vy) * 0.5 * h,
    z: s.z + (s.vz + vz) * 0.5 * h,
    vx, vy, vz,
  };
}

export function stepShell(s, dt) {
  const n = Math.max(1, Math.ceil(dt / SUB_DT - 1e-9));
  const h = dt / n;
  let c = s;
  for (let i = 0; i < n; i++) c = sub(c, h);
  return c;
}

export function fireShell(muzzle, yaw, pitch) {
  const c = Math.cos(pitch);
  return {
    x: muzzle.x, y: muzzle.y, z: muzzle.z,
    vx: MUZZLE_V * c * Math.sin(yaw),
    vy: MUZZLE_V * Math.sin(pitch),
    vz: -MUZZLE_V * c * Math.cos(yaw),
  };
}

// 평지(발사 높이)로 되돌아올 때까지 적분: {range, time}
function flat(pitch) {
  let s = fireShell({ x: 0, y: 0, z: 0 }, 0, pitch);
  let t = 0;
  for (let i = 0; i < 200000; i++) {
    const p = s;
    s = stepShell(s, SUB_DT);
    t += SUB_DT;
    if (s.y < 0) {
      const f = p.y / (p.y - s.y);
      return { range: -(p.z + (s.z - p.z) * f), time: t - SUB_DT * (1 - f) };
    }
  }
  return { range: Infinity, time: t };
}

export function pitchForRange(range) {
  let lo = 0, hi = 0.6;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (flat(mid).range < range) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

// 수평 거리 range 까지 가는 시간. pitch 로 쏜 포탄이 range 에 닿는 시각.
export function flightTime(range, pitch) {
  let s = fireShell({ x: 0, y: 0, z: 0 }, 0, pitch);
  let t = 0;
  for (let i = 0; i < 200000; i++) {
    const p = s;
    s = stepShell(s, SUB_DT);
    t += SUB_DT;
    if (-s.z >= range) return t - SUB_DT * ((-s.z - range) / (p.z - s.z));
    if (s.y < -1e4) break;
  }
  return Infinity;
}

export function rangeTable() {
  const out = [];
  for (let r = 200; r <= 1800; r += 200) out.push({ rangeM: r, pitchRad: pitchForRange(r) });
  return out;
}
