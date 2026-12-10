import { createRenderer } from './render.js';
import { createHud } from './hud.js';
import { createControls } from './controls.js';
import { createAim, angleDelta } from './aim.js';
import { requestSensors, startSensors, createFakeSensors } from './sensors.js';
import { loadSettings, saveSettings } from './settings.js';
import { createSound, cuesFor } from './sound.js';
import { openSettings } from './settings-screen.js';
import { generateWorld } from './terrain.js';
import { createSim } from './sim.js';
import { createHostSession } from './host.js';
import { createClientSession } from './client.js';
import { MSG, snapshotFor } from './protocol.js';
import { createLocalPair, createPeerHost, joinPeer, makeRoomCode } from './net.js';
import { ZOOM_LEVELS, KILLCAM_S } from './config.js';
import { initLang, setLang, t } from './i18n.js';
import { buildRoomConfig, MAPS, MINUTES, el, clear, applyLangMeta, renderStart, renderSetup, renderJoin, renderLobby, renderResult } from './ui.js';

// 방장 -> 참가자: 방 정보(맵·시드·모드·자리). protocol 에 없는 앱 메시지라 여기서만 쓴다.
const ROOM = 'room';
const SEND_MS = 50;     // 참가자 입력 전송 간격
const CODE_RE = /^\d{4}$/;
const PEER_TRIES = 3;   // 방 번호가 겹치면 다시 뽑기

// 방장이 보낸 room 메시지 검사. 틀리면 null(무시).
export function parseRoom(m) {
  if (!m || typeof m !== 'object' || m.type !== ROOM) return null;
  const { map, seed, mode, durationSec, seats } = m;
  if (!MAPS.includes(map) || !Number.isInteger(seed) || seed < 0 || seed > 0x7fffffff) return null;
  if (mode !== 'endless' && mode !== 'elim') return null;
  if (mode === 'endless' ? !MINUTES.some((n) => n * 60 === durationSec) : durationSec != null) return null;
  if (!Array.isArray(seats) || seats.length < 2 || seats.length > 6) return null;
  const clean = [];
  for (const s of seats) {
    if (!s || typeof s !== 'object' || !/^[AB][1-3]$/.test(s.id) || s.id[0] !== s.team || !['host', 'player', 'bot'].includes(s.who)) return null;
    clean.push({ id: s.id, team: s.team, who: s.who });
  }
  return { map, seed, mode, durationSec: mode === 'endless' ? durationSec : null, seats: clean };
}

const mmss = (s) => { const v = Math.max(0, Math.ceil(s)); return Math.floor(v / 60) + ':' + String(v % 60).padStart(2, '0'); };

export function startApp(root, deps = {}) {
  const g = globalThis;
  const doc = deps.doc || g.document;
  const env = deps.env;
  const win = deps.win === undefined ? g : deps.win;
  const loc = deps.location || g.location || { origin: '', pathname: '/', search: '' };
  const raf = deps.raf || ((f) => g.requestAnimationFrame(f));
  const caf = deps.caf || ((id) => g.cancelAnimationFrame(id));
  const timer = deps.timer || { setInterval: (f, ms) => g.setInterval(f, ms), clearInterval: (h) => g.clearInterval(h), setTimeout: (f, ms) => g.setTimeout(f, ms) };
  const random = deps.random || Math.random;
  // ios.js·qrcode.js 는 늦게 오거나 못 올 수 있어 쓸 때 읽는다
  const iosNow = () => (deps.ios !== undefined ? deps.ios : g.WoomarsIOS) || null;
  const qrNow = () => deps.qrcode || g.qrcode || null;
  const mkRenderer = deps.createRenderer || createRenderer;
  const mkHud = deps.createHud || createHud;
  const mkControls = deps.createControls || createControls;
  const settingsScreen = deps.openSettings || openSettings;
  const askSensors = deps.requestSensors || (() => requestSensors());
  const runSensors = deps.startSensors || ((cb) => startSensors(cb));
  const fakeSensors = deps.createFakeSensors || ((target) => createFakeSensors(target));
  const makeWorld = deps.generateWorld || generateWorld;
  const peerHost = deps.createPeerHost || createPeerHost;
  const peerJoin = deps.joinPeer || joinPeer;

  // 소리: 한 번만 만든다. 첫 터치에서 unlock(iOS 는 터치마다 resume), 끄기는 settings.sound 0/1 로 저장.
  const sound = (deps.createSound || createSound)();
  sound.mute(loadSettings(env).sound === 0);
  if (root.addEventListener) for (const ev of ['pointerdown', 'touchend', 'click']) root.addEventListener(ev, () => sound.unlock());

  initLang(deps.langEnv);
  applyLangMeta(doc);

  let screen = null, session = null, teardown = null;
  // 화면 바꾸기: 앞 화면 정리 -> root 비우기
  function go(name, fn) {
    const td = teardown;
    teardown = null;
    if (td) td();
    clear(root);
    screen = name;
    fn();
    // 세로로 든 폰이면 CSS 가 덮개로 보여 준다(데스크톱은 숨김)
    root.appendChild(el(doc, 'div', { id: 'rotate', cls: 'rotate', text: t('msg.landscape') }));
  }
  const newSeed = () => Math.floor(random() * 0x7fffffff);

  // ---- 시작 ----
  let startMsg;
  function showStart(msg) {
    startMsg = msg;
    go('start', () => renderStart(doc, root, {
      ios: iosNow(), msg,
      onSettings: () => go('settings', () => settingsScreen(root, { env, onClose: () => { applyLangMeta(doc); showStart(); } })),
      onSolo: () => showSetup(true),
      onHost: () => showSetup(false),
      onJoin: () => showJoin(''),
      onLang: (l) => { setLang(l, env && env.storage); applyLangMeta(doc); showStart(msg); },
    }));
  }

  function showSetup(solo, form) {
    go('setup', () => renderSetup(doc, root, {
      solo, form,
      onBack: () => showStart(),
      onDone: (f) => { if (solo) startSolo(f, askSensors()); else createRoom(f); },
    }));
  }

  // ---- 혼자 하기: 같은 방장 코드를 메모리 전송(createLocalPair)으로 ----
  async function startSolo(form, sensorP) {
    const sensor = await sensorP;
    const cfg = buildRoomConfig({ ...form, humans: 1 });
    const seed = newSeed(), world = makeWorld({ seed, map: cfg.map });
    const sim = createSim({ world, mode: cfg.mode, durationSec: cfg.durationSec, slots: cfg.slots, seed });
    const me = cfg.slots[0].playerId;
    const host = createHostSession({ transport: createLocalPair(0).host, sim, world, hostPlayerId: me, timer });
    session = { sim, host, world, playerId: me };
    host.start();
    play({ world, link: hostLink(sim, host, me), team: cfg.slots[0].team, mode: cfg.mode, durationSec: cfg.durationSec, sensor,
      again: () => { const p = askSensors(); startSolo(form, p); } });
  }

  function hostLink(sim, host, id) {
    let snap = null, at = -1; // 같은 sim 시각이면 다시 만들지 않음(rAF 가 tick 보다 잦다)
    return {
      snapshot: () => { if (sim.state.t !== at) { at = sim.state.t; snap = snapshotFor(sim, id); } return snap; },
      input: (i) => sim.input(id, i),
      command: (c) => sim.command(id, c),
      result: () => (sim.state.ended ? { winner: sim.state.winner, score: { ...sim.state.score } } : null),
      close: () => host.stop(),
    };
  }

  // ---- 방 만들기 -> 로비 ----
  async function createRoom(form) {
    let transport = null, code = null, cancelled = false, host = null;
    const lobby = (() => {
      let l = null;
      go('lobby', () => { l = renderLobby(doc, root, { isHost: true, onStart: () => begin(), onBack: () => showStart() }); });
      teardown = () => { cancelled = true; if (host) host.stop(); else if (transport) transport.close(); };
      return l;
    })();
    for (let k = 0; k < PEER_TRIES && !transport && !cancelled; k++) {
      code = makeRoomCode(random);
      try { transport = await peerHost(code); } catch { transport = null; }
    }
    if (cancelled) { if (transport) transport.close(); return; }
    if (!transport) { lobby.setMsg(t('msg.connectFail')); return; }

    const cfg = buildRoomConfig({ ...form, humans: 1 });
    const me = cfg.slots[0].playerId, seed = newSeed();
    const world = makeWorld({ seed, map: cfg.map });
    const sim = createSim({ world, mode: cfg.mode, durationSec: cfg.durationSec, slots: cfg.slots, seed });
    host = createHostSession({ transport, sim, world, hostPlayerId: me, timer });
    session = { sim, host, world, playerId: me, code };
    const seats = () => {
      const taken = new Set(host.players().values());
      return cfg.slots.map((s) => ({ id: s.playerId, team: s.team, who: s.playerId === me ? 'host' : taken.has(s.playerId) ? 'player' : 'bot' }));
    };
    // host.js 의 처리 뒤에 불림(먼저 등록됨) -> players() 가 이미 바뀌어 있다
    const refresh = () => {
      if (host.started || cancelled) return;
      lobby.update(seats(), me);
      transport.broadcast({ type: ROOM, map: cfg.map, seed, mode: cfg.mode, durationSec: cfg.durationSec ?? null, seats: seats() });
    };
    transport.onMessage((_p, m) => { if (m && (m.type === MSG.JOIN || m.type === MSG.LEAVE)) refresh(); });
    transport.onLeave(refresh);
    const url = loc.origin + loc.pathname + '?room=' + code;
    let svg = '';
    const qrcode = qrNow();
    try { if (qrcode) { const q = qrcode(0, 'M'); q.addData(url); q.make(); svg = q.createSvgTag({ cellSize: 3, margin: 2 }); } } catch { svg = ''; } // QR 없이 번호만
    lobby.setRoom(code, svg);
    refresh();

    function begin() {
      if (host.started) return;
      const sensorP = askSensors();
      host.start();
      sensorP.then((sensor) => {
        if (cancelled) return; // 권한 창 사이에 뒤로
        teardown = null;
        play({ world, link: hostLink(sim, host, me), team: cfg.slots[0].team, mode: cfg.mode, durationSec: cfg.durationSec, sensor,
          again: () => showSetup(false, form) });
      });
    }
  }

  // ---- 참가 ----
  function showJoin(code) {
    let view = null;
    go('join', () => { view = renderJoin(doc, root, { code, onBack: () => showStart(), onJoin: (c) => joinRoom(c, view) }); });
  }

  async function joinRoom(code, view) {
    if (!CODE_RE.test(code)) { view.setMsg(t('msg.roomInvalid')); return; }
    const sensorP = askSensors();
    view.setMsg(t('join.connecting'));
    view.setBusy(true);
    let transport;
    try { transport = await peerJoin(code); } catch (e) {
      if (screen !== 'join') return;
      view.setBusy(false);
      view.setMsg(/unavailable/.test(String(e && e.message)) ? t('msg.roomNotFound') : t('msg.connectFail'));
      return;
    }
    if (screen !== 'join') { transport.close(); return; }
    const sensor = await sensorP;
    if (screen !== 'join') { transport.close(); return; }
    let room = null, world = null, snap = null, res = null, playing = false, lobby = null, client = null, myId = null, rejected = false;
    // 방 정보는 JOINED 다음에 온다. createClientSession 이 바로 join 을 보내므로 먼저 등록.
    transport.onMessage((_f, raw) => {
      const m = parseRoom(raw);
      if (!m) return;
      if (!room || room.seed !== m.seed || room.map !== m.map) world = makeWorld({ seed: m.seed, map: m.map });
      room = m;
      if (lobby && !playing) lobby.update(m.seats, myId);
    });
    const link = {
      snapshot: () => snap,
      input: (i) => client.sendInput(i),
      command: (c) => client.sendCommand(c),
      result: () => res,
      close: () => { if (!res || !res.hostLeft) client.leave(); },
    };
    client = createClientSession({
      transport,
      onJoined: (id) => {
        myId = id;
        go('lobby', () => { lobby = renderLobby(doc, root, { isHost: false, onBack: () => showStart() }); });
        teardown = () => { if (!playing) client.leave(); };
        lobby.setRoom(code, '');
        lobby.setMsg(t('lobby.waiting'));
        if (room) lobby.update(room.seats, myId);
      },
      // PeerJS 는 close() 때 자기 onLeave 도 부르므로 rejected 로 '방장 나감' 을 막는다
      onRejected: (why) => { rejected = true; transport.close(); view.setBusy(false); view.setMsg(t(why === 'full' ? 'msg.roomFull' : 'msg.roomStarted')); },
      onSnapshot: (s) => {
        snap = s;
        if (playing || !world) return;
        playing = true;
        teardown = null;
        play({ world, link, team: s.you.team, mode: room.mode, durationSec: room.durationSec, sensor, again: () => showJoin('') });
      },
      onEnd: (r) => { res = r; },
      onHostLeft: () => {
        if (rejected) return;
        if (playing) res = res || { hostLeft: true };
        else if (myId === null) { view.setBusy(false); view.setMsg(t('msg.connectFail')); } // 자리 받기 전에 끊김
        else { teardown = null; showStart(t('msg.hostLeft')); }
      },
    });
  }

  // ---- 게임 ----
  // link: { snapshot(), input(i), command(c), result(), close() }
  function play({ world, link, team, mode, durationSec, sensor, again }) {
    const s = loadSettings(env);
    const aim = createAim({ normal: s.ratioNormal, precise: s.ratioPrecise });
    let cam = s.camera, scoped = false, zoom = s.scopeZoom, precise = false, last = null, rafId = null, over = false, lastSend = -Infinity, deadAt = null;
    const levers = { l: 0, r: 0 };
    const canvas = el(doc, 'canvas', { cls: 'layer' }), hudCanvas = el(doc, 'canvas', { cls: 'layer hud' });
    const ctl = el(doc, 'div', { cls: 'layer ctl' }), bar = el(doc, 'div', { id: 'bar', cls: 'bar' });
    const button = (id, text, click, cls = 'btn small') => el(doc, 'button', { id, cls, text, click, attrs: { type: 'button' } });
    // 센서 거부: 안내 + 다시 켜기(누를 때 권한 요청). 마우스·키보드는 방향 센서가 아예 없을 때(데스크톱)만.
    const sensorBox = el(doc, 'div', { id: 'sensor-box', cls: 'panel sensor-box' }, [
      el(doc, 'div', { id: 'sensor-msg', cls: 'msg', text: t('msg.sensorDenied') }),
      button('sensor-retry', t('game.sensorRetry'), () => askSensors().then((st) => { if (!over && !stopSensor) useSensor(st); }), 'btn small primary'),
    ]);
    // 나가기: 확인 뒤 시작 화면(teardown = stop 이 세션·루프·센서 정리)
    const confirm = el(doc, 'div', { id: 'leave-confirm', cls: 'panel confirm' }, [
      el(doc, 'div', { text: t('game.leaveConfirm') }),
      el(doc, 'div', { cls: 'row2' }, [
        button('leave-yes', t('game.leave'), () => showStart(), 'btn small primary'),
        button('leave-no', t('game.stay'), () => { confirm.style.display = 'none'; }),
      ]),
    ]);
    confirm.style.display = 'none';
    const muteLabel = () => t(sound.muted ? 'game.unmute' : 'game.mute');
    const mute = button('mute', muteLabel(), () => {
      sound.unlock();
      sound.mute(!sound.muted);
      mute.textContent = muteLabel();
      saveSettings({ ...loadSettings(env), sound: sound.muted ? 0 : 1 }, env);
    }, 'btn small mute');
    const leave = button('leave', t('game.leave'), () => { confirm.style.display = ''; }, 'btn small leave');
    go('game', () => root.appendChild(el(doc, 'div', { cls: 'screen game' }, [canvas, hudCanvas, ctl, bar, sensorBox, mute, leave, confirm])));
    sound.engine(true);
    const renderer = mkRenderer(canvas, world);
    renderer.setCamera(cam);
    renderer.setScope(false, zoom);
    renderer.resize();
    const hud = mkHud(hudCanvas, () => ({ world, project: (x, z, y) => renderer.project(x, z, y), scoped, zoom, precise, levers }));
    const sendInput = () => link.input({ l: levers.l, r: levers.r, yaw: aim.yaw, pitch: aim.pitch, scoped });
    mkControls(ctl, {
      lever(side, v) { levers[side] = v; },
      fire() { sendInput(); link.command('fire'); },
      scout() { link.command('scout'); },
      precise(on) { precise = on; },
      camera() { cam = cam === 'first' ? 'third' : 'first'; renderer.setCamera(cam); },
      scope(on) { scoped = !!on; renderer.setScope(scoped, zoom); },
      zoom(d) { const z = ZOOM_LEVELS[ZOOM_LEVELS.indexOf(zoom) + d]; if (z) { zoom = z; renderer.setScope(scoped, zoom); } },
      recenter() { if (last) aim.recenter(last.you.yaw, 0); },
    }, doc);
    const onSensor = (dy, dp) => aim.feed(dy, dp, precise);
    let stopSensor = null;
    function useSensor(st) {
      if (st === 'granted') stopSensor = runSensors(onSensor);
      else if (st === 'unsupported') stopSensor = fakeSensors(doc)(onSensor);
      sensorBox.style.display = stopSensor ? 'none' : '';
    }
    useSensor(sensor);
    const onResize = () => renderer.resize();
    if (win && win.addEventListener) win.addEventListener('resize', onResize);

    // 전멸전에서 죽고 킬 화면이 지나면 살아 있는 아군 시점
    function view(snap) {
      const you = snap.you;
      if (you.alive || you.respawnAt !== null || deadAt === null || snap.t - deadAt < KILLCAM_S) return [snap, aim];
      const ally = (snap.allies || []).find((a) => a.alive);
      if (!ally) return [snap, aim];
      return [{ ...snap, you: { ...you, ...ally, alive: true }, allies: snap.allies.filter((a) => a.id !== ally.id) }, { yaw: ally.turretYaw, pitch: 0 }];
    }

    function frame(ms) {
      if (over) return;
      const snap = link.snapshot();
      if (snap) {
        const you = snap.you;
        if (!last || (you.alive && !last.you.alive)) aim.recenter(you.yaw, 0); // 처음·부활: 포탑을 차체 방향으로
        else if (s.turretMode === 'hull' && you.alive) aim.nudgeYaw(angleDelta(last.you.yaw, you.yaw));
        if (!you.alive && deadAt === null) deadAt = snap.t;
        if (you.alive) deadAt = null;
        if (ms - lastSend >= SEND_MS) { lastSend = ms; sendInput(); }
        const [v, a] = view(snap);
        renderer.update(v, a);
        hud.draw(snap, aim, ms / 1000);
        const sc = snap.score || { A: 0, B: 0 };
        bar.textContent = t('team.A') + ' ' + sc.A + ' : ' + sc.B + ' ' + t('team.B') + (mode === 'endless' && durationSec ? ' · ' + mmss(durationSec - snap.t) : '');
        for (const c of cuesFor(last, snap, aim.yaw)) sound.play(c.name, c);
        sound.setEngine(you.alive ? Math.abs(you.speed) : 0);
        last = snap;
      }
      const res = link.result();
      if (res) { finish(res); return; }
      rafId = raf(frame);
    }
    function stop() {
      if (over) return;
      over = true;
      caf(rafId);
      sound.engine(false);
      if (stopSensor) stopSensor();
      if (win && win.removeEventListener) win.removeEventListener('resize', onResize);
      if (renderer.dispose) renderer.dispose();
      link.close();
    }
    function finish(res) {
      go('result', () => renderResult(doc, root, { res, team, onAgain: res.hostLeft ? null : again, onHome: () => showStart() }));
    }
    teardown = stop;
    rafId = raf(frame);
  }

  // ?room=1234 (QR) 이면 참가 화면에 번호를 넣어 둔다. 센서 권한 때문에 참가는 한 번 눌러야 한다.
  let q = null;
  try { q = new URLSearchParams(loc.search).get('room'); } catch { /* 없음 */ }
  if (q && CODE_RE.test(q)) showJoin(q); else showStart();

  return {
    get screen() { return screen; },
    get session() { return session; },
    refreshStart() { if (screen === 'start') showStart(startMsg); }, // ios.js 가 늦게 왔을 때 신고 버튼
  };
}