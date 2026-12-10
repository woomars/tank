// 정수 연산만 쓰는 시드 난수 (mulberry32). 모든 기기에서 같은 값.
export function createRng(seed) {
  let a = seed | 0;
  const nextU32 = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
  return {
    next: () => nextU32() / 4294967296,
    int: (n) => Math.floor((nextU32() / 4294967296) * n),
    pick: (arr) => arr[Math.floor((nextU32() / 4294967296) * arr.length)],
  };
}

const FP = 1024; // 고정소수점 분모 (2^10)

function hash(ix, iz, seed) {
  let h = Math.imul(ix, 0x27D4EB2D) ^ Math.imul(iz, 0x165667B1) ^ Math.imul(seed | 0, 0x9E3779B1);
  h = Math.imul(h ^ (h >>> 15), 0x85EBCA6B);
  h = Math.imul(h ^ (h >>> 13), 0xC2B2AE35);
  return (h ^ (h >>> 16)) >>> 0;
}

// 격자 값 0..FP (정수)
const lattice = (ix, iz, seed) => hash(ix, iz, seed) % (FP + 1);

// 정수 고정소수점 smoothstep: f 0..FP -> 0..FP
const smooth = (f) => Math.floor((f * f * (3 * FP - 2 * f)) / (FP * FP));

const lerp = (a, b, t) => a + Math.floor(((b - a) * t) / FP);

// 값 잡음 0..1. 격자 해시·보간은 정수.
export function valueNoise(x, z, seed) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = smooth(Math.floor((x - ix) * FP));
  const fz = smooth(Math.floor((z - iz) * FP));
  const top = lerp(lattice(ix, iz, seed), lattice(ix + 1, iz, seed), fx);
  const bot = lerp(lattice(ix, iz + 1, seed), lattice(ix + 1, iz + 1, seed), fx);
  return lerp(top, bot, fz) / FP;
}
