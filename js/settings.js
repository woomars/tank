import { RATIO_NORMAL, RATIO_PRECISE, ZOOM_LEVELS, ZOOM_DEFAULT } from './config.js';

const KEY = 'tank.settings';
const DEFAULTS = {
  ratioNormal: RATIO_NORMAL, ratioPrecise: RATIO_PRECISE,
  camera: 'third', turretMode: 'world', scopeZoom: ZOOM_DEFAULT, sound: 1,
};

function defaultEnv() {
  try { return { storage: globalThis.localStorage }; } catch { return {}; }
}

const num = (v, lo, hi, fb) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fb);
const pick = (v, ok, fb) => (ok.includes(v) ? v : fb);

export function loadSettings(env = defaultEnv()) {
  let raw = {};
  try {
    const p = JSON.parse(env.storage.getItem(KEY));
    if (p && typeof p === 'object') raw = p;
  } catch { /* 기본값 */ }
  const z = typeof raw.scopeZoom === 'number' && Number.isFinite(raw.scopeZoom)
    ? ZOOM_LEVELS.reduce((b, c) => (Math.abs(c - raw.scopeZoom) < Math.abs(b - raw.scopeZoom) ? c : b))
    : DEFAULTS.scopeZoom;
  return {
    ratioNormal: num(raw.ratioNormal, 0.1, 8, DEFAULTS.ratioNormal),
    ratioPrecise: num(raw.ratioPrecise, 0.1, 8, DEFAULTS.ratioPrecise),
    camera: pick(raw.camera, ['third', 'first'], DEFAULTS.camera),
    turretMode: pick(raw.turretMode, ['world', 'hull'], DEFAULTS.turretMode),
    scopeZoom: z,
    sound: num(raw.sound, 0, 1, DEFAULTS.sound),
  };
}

export function saveSettings(s, env = defaultEnv()) {
  try { env.storage.setItem(KEY, JSON.stringify(s)); } catch { /* 저장 불가 무시 */ }
}
