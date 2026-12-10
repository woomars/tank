import { createRenderer as defaultRenderer } from './render.js';
import { createHud as defaultHud } from './hud.js';
import { createAim as defaultAim } from './aim.js';
import { startSensors as defaultStart, requestSensors as defaultRequest, createFakeSensors } from './sensors.js';
import { loadSettings, saveSettings } from './settings.js';
import { generateWorld } from './terrain.js';
import { ZOOM_LEVELS } from './config.js';
import { t, setLang, getLang } from './i18n.js';

// 설정 화면: 게임과 같은 렌더·HUD 위 연습장. 슬라이더는 바로 aim.setRatios 에 반영하고 닫을 때 저장한다.
const PANEL_W = 340;
const HULL_TURN = 0.5;   // rad/s, 차체가 제자리에서 도는 속도
const TURN_S = 2, PAUSE_S = 4; // 돌았다 쉬었다 하며 번갈아 방향을 바꿈
const SPIN = 0.8;        // rad/s, 제자리에서 도는 표적
const RANGES = [[100, -25], [400, 8], [800, -3]]; // 표적 거리(m), 방위(도, 북 기준 시계 방향)
const MOVER_RANGE = 250, MOVER_AMP = 130, MOVER_W = 0.4;
const RAD = Math.PI / 180;

const BTN = 'border:1px solid rgba(255,255,255,0.35);border-radius:6px;color:#e8edf2;font:bold 11px system-ui,sans-serif;padding:0 7px;min-height:26px;cursor:pointer;';
const ON = 'rgba(255,210,58,0.55)', OFF = 'rgba(14,18,22,0.6)';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function practiceWorld() {
  return generateWorld({ seed: 7, map: 'plain', diameterTiles: 71 });
}

// 가까운 빈 땅(장애물 밖)
function freeNear(world, x, z) {
  for (let d = 0; d < 300; d += 6) {
    for (let a = 0; a < 12; a++) {
      const px = x + d * Math.sin((a * Math.PI) / 6), pz = z + d * Math.cos((a * Math.PI) / 6);
      if (!world.blocked(px, pz, 6)) return { x: px, z: pz };
    }
  }
  return { x, z };
}

export function openSettings(root, deps = {}) {
  const doc = deps.doc || globalThis.document;
  const env = deps.env;
  const win = deps.win === undefined ? globalThis : deps.win;
  const raf = deps.raf || ((f) => globalThis.requestAnimationFrame(f));
  const caf = deps.caf || ((id) => globalThis.cancelAnimationFrame(id));
  const world = deps.world || practiceWorld();
  const requestSensors = deps.requestSensors || defaultRequest;
  const startSensors = deps.startSensors || defaultStart;
  const fakeSensors = deps.createFakeSensors || ((target) => createFakeSensors(target));
  const changeLang = deps.setLang || setLang;

  const s = loadSettings(env);
  const aim = (deps.createAim || defaultAim)({ normal: s.ratioNormal, precise: s.ratioPrecise });
  let precise = false, scopeOn = false, closed = false, stopSensor = null, elapsed = 0, rafId = null, last = null;

  // 연습장: 내 전차는 남쪽에서 북쪽을 봄. 표적 3대 + 가로질러 움직이는 1대. 둘째 표적은 제자리에서 돎.
  const base = freeNear(world, 0, 450);
  const you = { id: 'me', team: 'A', x: base.x, z: base.z, yaw: 0 };
  const targets = RANGES.map(([r, deg], i) => {
    const p = freeNear(world, you.x + r * Math.sin(deg * RAD), you.z - r * Math.cos(deg * RAD));
    return { id: 'target' + i, x: p.x, z: p.z, yaw: Math.PI, spin: i === 1 };
  });
  const mover = { id: 'mover', cx: you.x, z: you.z - MOVER_RANGE, x: you.x, yaw: Math.PI / 2 };
  const hullDir = () => (Math.floor(elapsed / (TURN_S + PAUSE_S)) % 2 ? -1 : 1);

  // ---- 화면 틀 ----
  const mk = (tag, id, css, text) => {
    const el = doc.createElement(tag);
    if (id) el.dataset.id = id;
    if (css) el.style.cssText = css;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const container = mk('div', 'settings', 'position:absolute;inset:0;display:flex;background:#10140f;color:#e8edf2;font:12px system-ui,sans-serif;');
  const stage = mk('div', 'stage', 'position:relative;flex:1;min-width:0;');
  const canvas = mk('canvas', 'scene', 'position:absolute;inset:0;width:100%;height:100%;display:block;');
  const hudCanvas = mk('canvas', 'hud', 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;');
  stage.appendChild(canvas); stage.appendChild(hudCanvas);
  container.appendChild(stage);
  root.appendChild(container);

  const renderer = (deps.createRenderer || defaultRenderer)(canvas, world);
  const levers = { l: 0, r: 0 };
  const hud = (deps.createHud || defaultHud)(hudCanvas, () => ({
    world, project: (x, z, y) => renderer.project(x, z, y), scoped: scopeOn, zoom: s.scopeZoom, precise, levers,
  }));
  renderer.setCamera(s.camera);
  renderer.setScope(false, s.scopeZoom);
  renderer.resize();

  // ---- 조작 ----
  function turnHull(d) {
    you.yaw += d;
    if (s.turretMode === 'hull') aim.nudgeYaw(d);
  }

  const onSensor = (dYaw, dPitch) => aim.feed(dYaw, dPitch, precise);
  function setSensorStop(stop) { if (stopSensor) stopSensor(); stopSensor = stop; }

  let panel = null;
  function buildPanel() {
    const p = mk('div', 'panel', 'width:' + PANEL_W + 'px;flex:none;height:100%;box-sizing:border-box;overflow-y:auto;padding:4px 10px;background:rgba(14,18,22,0.92);');
    const row = (label) => {
      const r = mk('div', null, 'display:flex;align-items:center;gap:4px;margin:3px 0;flex-wrap:wrap;');
      if (label) r.appendChild(mk('div', null, 'width:72px;flex:none;', label));
      p.appendChild(r);
      return r;
    };
    const button = (parent, id, label, onClick, css = '') => {
      const b = mk('button', id, BTN + 'background:' + OFF + ';' + css, label);
      b.addEventListener('click', onClick);
      parent.appendChild(b);
      return b;
    };
    const mark = (b, on) => { b.style.background = on ? ON : OFF; b.setAttribute('aria-pressed', String(on)); };
    // 여러 버튼 중 하나 고르기. 고르면 모두 다시 칠한다.
    const choice = (parent, items, current, pick) => {
      const bs = items.map(([value, id, label]) => button(parent, id, label, () => { pick(value); items.forEach(([v], i) => mark(bs[i], v === value)); }));
      items.forEach(([v], i) => mark(bs[i], v === current));
    };

    const head = row();
    head.style.justifyContent = 'space-between';
    head.appendChild(mk('div', null, 'font:bold 15px system-ui,sans-serif;', t('start.settings')));
    button(head, 'close', t('settings.close'), () => handle.close());

    const slider = (id, label, key) => {
      const r = row(label), input = mk('input', id, 'flex:1;min-width:90px;'), val = mk('div', null, 'width:30px;text-align:right;', s[key].toFixed(1));
      Object.assign(input, { type: 'range', min: '0.1', max: '8', step: '0.1', value: String(s[key]) });
      input.addEventListener('input', () => {
        const v = parseFloat(input.value);
        if (!Number.isFinite(v)) return;
        s[key] = clamp(v, 0.1, 8);
        val.textContent = s[key].toFixed(1);
        aim.setRatios(s.ratioNormal, s.ratioPrecise); // 같은 프레임에 반영, yaw 는 그대로
      });
      r.appendChild(input); r.appendChild(val);
      return r;
    };
    slider('ratio-normal', t('settings.ratioNormal'), 'ratioNormal');
    const rp = slider('ratio-precise', t('settings.ratioPrecise'), 'ratioPrecise');
    const preciseBtn = button(rp, 'precise', t('hud.precise'), () => { precise = !precise; mark(preciseBtn, precise); });
    mark(preciseBtn, precise);

    choice(row(t('settings.camera')), [['third', 'camera-third', t('settings.camera.third')], ['first', 'camera-first', t('settings.camera.first')]],
      s.camera, (v) => { s.camera = v; renderer.setCamera(v); });
    choice(row(t('settings.turret')), [['world', 'turret-world', t('settings.turret.world')], ['hull', 'turret-hull', t('settings.turret.hull')]],
      s.turretMode, (v) => { s.turretMode = v; });
    choice(row(t('settings.zoom')), ZOOM_LEVELS.map((z) => [z, 'zoom-' + z, '×' + z]),
      s.scopeZoom, (z) => { s.scopeZoom = z; scopeOn = true; renderer.setScope(true, z); });

    const r4 = row();
    const scopeBtn = button(r4, 'scope-toggle', t('hud.zoom'), () => {
      scopeOn = !scopeOn; mark(scopeBtn, scopeOn); renderer.setScope(scopeOn, s.scopeZoom);
    });
    mark(scopeBtn, scopeOn);
    button(r4, 'recenter', t('hud.recenter'), () => aim.recenter(you.yaw, 0));

    // 센서: 권한은 클릭 안에서 요청(iOS). 거부·미지원이면 안내와 마우스·키보드 대체 버튼.
    const r5 = row();
    const msg = mk('div', 'sensor-msg', 'flex:1;color:#ffd23a;font-size:11px;', stopSensor ? t('settings.sensorActive') : t('msg.sensorNeeded'));
    const fake = button(r5, 'fake-sensor', t('settings.sensorFake'), () => {
      setSensorStop(fakeSensors(deps.target || doc)(onSensor));
      msg.textContent = t('settings.sensorActive');
      fake.style.display = 'none';
    });
    fake.style.display = 'none';
    const on = button(r5, 'sensor-on', t('settings.sensorOn'), async () => {
      const status = await requestSensors();
      if (closed) return;
      if (status === 'granted') {
        setSensorStop(startSensors(onSensor));
        msg.textContent = t('settings.sensorActive');
        on.style.display = 'none';
      } else {
        msg.textContent = status === 'denied' ? t('msg.sensorDenied') : t('settings.sensorUnsupported');
        fake.style.display = 'inline-block';
      }
    });
    if (stopSensor) on.style.display = 'none';
    r5.appendChild(msg);

    const r6 = row(t('start.language'));
    choice(r6, [['ko', 'lang-ko', '한국어'], ['en', 'lang-en', 'English'], ['ja', 'lang-ja', '日本語']], getLang(), (l) => {
      changeLang(l);
      rebuild();
    });

    p.appendChild(mk('div', null, 'margin-top:4px;color:#aab4bd;font-size:11px;', t('settings.hint')));
    return p;
  }
  function rebuild() {
    const next = buildPanel();
    if (panel) container.removeChild(panel);
    container.appendChild(next);
    panel = next;
  }
  rebuild();

  // ---- 프레임 ----
  function snapshot() {
    const enemies = [...targets, mover].map((e) => ({ id: e.id, x: e.x, z: e.z, yaw: e.yaw, turretYaw: e.yaw, speed: 0, pitch: 0 }));
    return {
      t: elapsed,
      you: {
        id: you.id, team: you.team, x: you.x, y: world.heightAt(you.x, you.z), z: you.z, yaw: you.yaw, turretYaw: aim.yaw, pitch: aim.pitch,
        hp: 2, alive: true, reload: 0, invuln: 0, scoped: scopeOn, scoutCount: 2, respawnAt: null,
      },
      allies: [], enemies, shells: [], marks: [], scouts: [], score: { A: 0, B: 0 }, hitDirs: [], ended: false,
    };
  }
  function tick(dt) {
    if (closed) return;
    elapsed += dt;
    if (elapsed % (TURN_S + PAUSE_S) < TURN_S) turnHull(hullDir() * HULL_TURN * dt);
    for (const e of targets) if (e.spin) e.yaw += SPIN * dt;
    const dx = MOVER_AMP * MOVER_W * Math.cos(elapsed * MOVER_W);
    mover.x = mover.cx + MOVER_AMP * Math.sin(elapsed * MOVER_W);
    mover.yaw = dx >= 0 ? Math.PI / 2 : -Math.PI / 2;
    const snap = snapshot();
    renderer.update(snap, aim);
    hud.draw(snap, aim, elapsed);
  }
  function loop(ms) {
    if (closed) return;
    const dt = last === null ? 0 : Math.min(0.1, Math.max(0, (ms - last) / 1000));
    last = ms;
    tick(dt);
    rafId = raf(loop);
  }
  rafId = raf(loop);
  const onResize = () => renderer.resize();
  if (win && win.addEventListener) win.addEventListener('resize', onResize);

  const handle = {
    aim,
    tick,
    turnHull,
    hullYaw: () => you.yaw,
    close() {
      if (closed) return;
      closed = true;
      saveSettings(s, env);
      caf(rafId);
      if (win && win.removeEventListener) win.removeEventListener('resize', onResize);
      setSensorStop(null);
      if (renderer.dispose) renderer.dispose();
      root.removeChild(container);
      if (deps.onClose) deps.onClose();
    },
  };
  return handle;
}
