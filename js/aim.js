import { PITCH_MIN_DEG, PITCH_MAX_DEG } from './config.js';

const TAU = Math.PI * 2;
const PMIN = PITCH_MIN_DEG * Math.PI / 180;
const PMAX = PITCH_MAX_DEG * Math.PI / 180;
const wrap = (a) => ((a % TAU) + TAU) % TAU;

// next - prev 를 -PI..PI 로 래핑
export function angleDelta(prev, next) {
  let d = wrap(next - prev);
  if (d > Math.PI) d -= TAU;
  return d;
}

export function createAim({ normal, precise }) {
  let yaw = 0, pitch = 0;
  const ratio = { normal, precise };
  return {
    get yaw() { return yaw; },
    get pitch() { return pitch; },
    feed(dYaw, dPitch, isPrecise) {
      const k = isPrecise ? ratio.precise : ratio.normal;
      yaw = wrap(yaw + dYaw * k);
      pitch = Math.min(PMAX, Math.max(PMIN, pitch + dPitch * k));
    },
    setRatios(n, p) { ratio.normal = n; ratio.precise = p; },
    recenter(y, p) {
      yaw = wrap(y);
      pitch = Math.min(PMAX, Math.max(PMIN, p));
    },
    nudgeYaw(d) { yaw = wrap(yaw + d); },
  };
}
