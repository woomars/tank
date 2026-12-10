import { angleDelta } from './aim.js';

const RAD = Math.PI / 180;

function defaultEnv() {
  const g = globalThis;
  return { target: g.window ?? g, screen: g.screen, DeviceOrientationEvent: g.DeviceOrientationEvent };
}

// iOS 는 requestPermission 을 사용자 클릭 핸들러 안에서 불러야 한다.
export async function requestSensors(env = defaultEnv()) {
  const DOE = env && env.DeviceOrientationEvent;
  if (!DOE) return 'unsupported';
  if (typeof DOE.requestPermission !== 'function') return 'granted';
  try {
    return (await DOE.requestPermission()) === 'granted' ? 'granted' : 'denied';
  } catch { return 'denied'; }
}

// 뒷면 카메라(기기 -z) 방향. W3C 회전행렬 R = Rz(alpha)·Rx(beta)·Ry(gamma) 의 셋째 열의 반대(동·북·위).
// 화면 회전(가로 90/270)은 카메라 축 둘레 회전이라 이 방향을 바꾸지 않는다 -> 세워 든 가로 자세의 gamma ±90 경계에서도 연속.
const FLAT_H = 0.25; // 수평 성분이 이보다 작으면(폰을 약 75° 넘게 눕힘) 방위가 불안정 -> 방위 변화 0
function cameraAngles(alpha, beta, gamma) {
  const a = alpha * RAD, b = beta * RAD, g = gamma * RAD;
  const sA = Math.sin(a), cA = Math.cos(a), sB = Math.sin(b), cB = Math.cos(b), sG = Math.sin(g), cG = Math.cos(g);
  const e = -(cA * sG + sA * sB * cG), n = -(sA * sG - cA * sB * cG), u = -(cB * cG);
  return { yaw: Math.hypot(e, n) < FLAT_H ? null : Math.atan2(e, n), pitch: Math.asin(Math.max(-1, Math.min(1, u))) };
}

// 화면 각도: screen.orientation.angle, 없으면(옛 iOS) window.orientation(-90 -> 270)
function screenAngle(env) {
  const a = env.screen?.orientation?.angle ?? env.target?.orientation ?? 0;
  return ((+a % 360) + 360) % 360;
}

// 카메라 방향의 변화량. yaw: 북 기준 시계 +, pitch: 위 +. 화면 각도가 바뀌면 기준을 새로 잡는다.
export function startSensors(cb, env = defaultEnv()) {
  const { target } = env;
  let prev = null;
  const onOri = (e) => {
    if (typeof e.alpha !== 'number' || typeof e.beta !== 'number' || typeof e.gamma !== 'number') return;
    const cur = { ...cameraAngles(e.alpha, e.beta, e.gamma), angle: screenAngle(env) };
    if (prev && prev.angle === cur.angle) {
      cb(prev.yaw === null || cur.yaw === null ? 0 : angleDelta(prev.yaw, cur.yaw), cur.pitch - prev.pitch);
    }
    prev = cur;
  };
  target.addEventListener('deviceorientation', onOri);
  return () => target.removeEventListener('deviceorientation', onOri);
}

// ?dev=1 개발용: 마우스 드래그, 방향키, WASD
export function createFakeSensors(target, { mouseGain = 0.005, keyStep = 0.05 } = {}) {
  return (cb) => {
    const onMove = (e) => {
      if (!e.buttons) return;
      cb(e.movementX * mouseGain, -e.movementY * mouseGain);
    };
    const keys = {
      ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
      ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1],
    };
    const onKey = (e) => {
      const k = keys[e.code];
      if (k) cb(k[0] * keyStep, k[1] * keyStep);
    };
    target.addEventListener('mousemove', onMove);
    target.addEventListener('keydown', onKey);
    return () => {
      target.removeEventListener('mousemove', onMove);
      target.removeEventListener('keydown', onKey);
    };
  };
}