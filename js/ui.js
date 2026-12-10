import { t, getLang } from './i18n.js';

// 화면 틀(시작·방 만들기·참가·로비·결과). 화면 그리기만 하고 흐름은 app.js 가 정한다.
export const MAPS = ['mountain', 'plain', 'city', 'mixed'];
export const MINUTES = [5, 10];
export const TEAM_SIZES = [1, 2, 3];

// woomars-hub/flags.js 그대로(번역 규칙)
export const LANG_FLAGS = {
  ko: '<svg viewBox="-36 -24 72 48" aria-hidden="true"><rect x="-36" y="-24" width="72" height="48" fill="#fff"/>'
    + '<g transform="rotate(-56.31)"><path d="M-6-25H6M-6-22H6M-6-19H6M-6 19H6M-6 22H6M-6 25H6" stroke="#000" stroke-width="2"/>'
    + '<path d="M0 17v10" stroke="#fff"/><circle r="12" fill="#cd2e3a"/>'
    + '<path d="M0-12A6 6 0 0 0 0 0A6 6 0 0 1 0 12A12 12 0 0 1 0-12Z" fill="#0047a0"/></g>'
    + '<g transform="rotate(-123.69)"><path d="M-6-25H6M-6-22H6M-6-19H6M-6 19H6M-6 22H6M-6 25H6" stroke="#000" stroke-width="2"/>'
    + '<path d="M0-23.5v3M0 17v3.5M0 23.5v3" stroke="#fff"/></g></svg>',
  en: '<svg viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" fill="#b22234"/>'
    + '<path d="M0 2.31H30M0 5.38H30M0 8.46H30M0 11.54H30M0 14.62H30M0 17.69H30" stroke="#fff" stroke-width="1.54"/>'
    + '<rect width="12" height="10.77" fill="#3c3b6e"/>'
    + '<g fill="#fff"><circle cx="2" cy="1.8" r=".55"/><circle cx="6" cy="1.8" r=".55"/><circle cx="10" cy="1.8" r=".55"/>'
    + '<circle cx="4" cy="4.1" r=".55"/><circle cx="8" cy="4.1" r=".55"/>'
    + '<circle cx="2" cy="6.4" r=".55"/><circle cx="6" cy="6.4" r=".55"/><circle cx="10" cy="6.4" r=".55"/>'
    + '<circle cx="4" cy="8.7" r=".55"/><circle cx="8" cy="8.7" r=".55"/></g></svg>',
  ja: '<svg viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" fill="#fff"/><circle cx="15" cy="10" r="6" fill="#bc002d"/></svg>',
};
export const LANG_NAMES = { ko: '한국어', en: 'English', ja: '日本語' };

const other = (team) => (team === 'A' ? 'B' : 'A');

// 방 설정 -> sim 설정. 첫 자리는 방장(혼자 하기면 나), 그다음은 상대 팀·우리 팀을 번갈아 둔다.
// host.js 는 참가자에게 앞에서부터 빈 봇 자리를 주므로 참가자가 두 팀에 고르게 들어간다. 사람이 모자란 자리는 봇.
export function buildRoomConfig(form = {}) {
  const size = TEAM_SIZES.includes(+form.teamSize) ? +form.teamSize : 1;
  const mine = form.team === 'B' ? 'B' : 'A', theirs = other(mine);
  const humans = Math.max(0, Math.min(size * 2, Math.floor(+(form.humans ?? 1)) || 0));
  const slots = [];
  for (let i = 1; i <= size; i++) slots.push({ playerId: mine + i, team: mine }, { playerId: theirs + i, team: theirs });
  slots.forEach((s, i) => { s.bot = i >= humans; });
  const cfg = { map: MAPS.includes(form.map) ? form.map : 'mixed', mode: form.mode === 'endless' ? 'endless' : 'elim', slots };
  if (cfg.mode === 'endless') cfg.durationSec = (MINUTES.includes(+form.minutes) ? +form.minutes : 5) * 60;
  return cfg;
}

// ---- DOM 도우미 ----
export function el(doc, tag, o = {}, kids = []) {
  const e = doc.createElement(tag);
  if (o.id) e.dataset.id = o.id;
  if (o.cls) e.className = o.cls;
  if (o.text !== undefined) e.textContent = o.text;
  if (o.html !== undefined) e.innerHTML = o.html;
  if (o.css) e.style.cssText = o.css;
  for (const [k, v] of Object.entries(o.attrs || {})) e.setAttribute(k, v);
  if (o.click) e.addEventListener('click', o.click);
  for (const k of kids) if (k) e.appendChild(k);
  return e;
}
export function clear(root) { while (root.firstChild) root.removeChild(root.firstChild); }
const btn = (doc, id, text, click, cls = 'btn') => el(doc, 'button', { id, cls, text, click, attrs: { type: 'button' } });
const press = (b, on) => b.setAttribute('aria-pressed', String(on));

const MANIFESTS = { ko: 'manifest.webmanifest', en: 'manifest.en.webmanifest', ja: 'manifest.ja.webmanifest' };
// <html lang>, <title>, 홈 화면 앱 이름·manifest 를 지금 언어로
export function applyLangMeta(doc) {
  if (doc.documentElement) doc.documentElement.lang = getLang();
  doc.title = t('start.title');
  for (const n of ['apple-mobile-web-app-title', 'application-name']) {
    const m = doc.querySelector ? doc.querySelector('meta[name="' + n + '"]') : null;
    if (m) m.setAttribute('content', t('start.title'));
  }
  const man = doc.querySelector ? doc.querySelector('link[rel="manifest"]') : null;
  if (man) man.setAttribute('href', MANIFESTS[getLang()] || MANIFESTS.ko);
}

// 시작: 첫 버튼 = 설정. 국기·문제 신고는 DOM 에서 뒤에 둔다.
export function renderStart(doc, root, { ios, msg, onSettings, onSolo, onHost, onJoin, onLang }) {
  const flags = el(doc, 'div', { cls: 'flags' }, ['ko', 'en', 'ja'].map((l) => {
    const b = el(doc, 'button', { id: 'flag-' + l, cls: 'flag', html: LANG_FLAGS[l], attrs: { type: 'button', 'aria-label': LANG_NAMES[l], title: LANG_NAMES[l] }, click: () => onLang(l) });
    press(b, l === getLang());
    return b;
  }));
  const screen = el(doc, 'div', { cls: 'screen start' }, [
    el(doc, 'div', { cls: 'menu' }, [
      btn(doc, 'settings', t('start.settings'), onSettings, 'btn'),
      btn(doc, 'solo', t('start.solo'), onSolo, 'btn primary'),
      btn(doc, 'host', t('start.host'), onHost, 'btn primary'),
      btn(doc, 'join', t('start.join'), onJoin, 'btn primary'),
    ]),
    el(doc, 'div', { cls: 'brand' }, [
      el(doc, 'h1', { cls: 'title', text: t('start.title') }),
      el(doc, 'div', { cls: 'sub', text: t('start.vsBots') + ' · ' + t('start.online') }),
      msg ? el(doc, 'div', { id: 'start-msg', cls: 'msg', text: msg }) : null,
    ]),
    flags,
    ios && ios.isIOS ? btn(doc, 'report', ios.reportLabel(), () => ios.report(), 'report') : null,
  ]);
  root.appendChild(screen);
}

// 여러 버튼 중 하나
function choice(doc, row, items, cur, pick) {
  const bs = items.map(([v, id, label]) => btn(doc, id, label, () => { pick(v); bs.forEach((b, i) => press(b, items[i][0] === v)); }, 'chip'));
  bs.forEach((b, i) => { press(b, items[i][0] === cur); row.appendChild(b); });
}

// 방 만들기·혼자 하기 설정. onDone(form) 은 클릭 안에서 불린다(센서 권한).
export function renderSetup(doc, root, { solo, form: init = {}, onDone, onBack }) {
  const form = { map: 'mixed', mode: 'endless', minutes: 5, teamSize: 1, team: 'A', ...init };
  const box = el(doc, 'div', { cls: 'screen setup' });
  const head = el(doc, 'div', { cls: 'head' }, [btn(doc, 'back', t('common.back'), onBack, 'btn small'), el(doc, 'h2', { text: t(solo ? 'start.solo' : 'start.host') })]);
  box.appendChild(head);
  const row = (label, id) => {
    const items = el(doc, 'div', { cls: 'items' });
    const r = el(doc, 'div', { id, cls: 'row' }, [el(doc, 'div', { cls: 'label', text: label }), items]);
    box.appendChild(r);
    return [r, items];
  };
  choice(doc, row(t('setup.map'))[1], MAPS.map((m) => [m, 'map-' + m, t('map.' + m)]), form.map, (v) => { form.map = v; });
  const modeItems = row(t('setup.mode'))[1];
  const [minRow, minItems] = row(t('mode.time'), 'min-row');
  const showMin = () => { minRow.style.display = form.mode === 'endless' ? '' : 'none'; };
  choice(doc, modeItems, [['endless', 'mode-endless', t('mode.endless')], ['elim', 'mode-elim', t('mode.annihilation')]], form.mode, (v) => { form.mode = v; showMin(); });
  choice(doc, minItems, MINUTES.map((n) => [n, 'min-' + n, t('setup.minutes', { n })]), form.minutes, (v) => { form.minutes = v; });
  showMin();
  choice(doc, row(t('setup.teamSize'))[1], TEAM_SIZES.map((n) => [n, 'size-' + n, n + ':' + n]), form.teamSize, (v) => { form.teamSize = v; });
  choice(doc, row(t('setup.myTeam'))[1], [['A', 'team-A', t('team.A')], ['B', 'team-B', t('team.B')]], form.team, (v) => { form.team = v; });
  box.appendChild(el(doc, 'div', { cls: 'foot' }, [
    el(doc, 'div', { cls: 'note', text: t('setup.bots') }),
    btn(doc, 'go', t(solo ? 'lobby.start' : 'setup.create'), () => onDone({ ...form }), 'btn primary'),
  ]));
  root.appendChild(box);
}

// 방 번호 입력
export function renderJoin(doc, root, { code = '', onJoin, onBack }) {
  const input = el(doc, 'input', { id: 'code', cls: 'code', attrs: { inputmode: 'numeric', maxlength: '4', autocomplete: 'off', placeholder: t('join.code'), 'aria-label': t('join.code') } });
  input.value = code;
  const msg = el(doc, 'div', { id: 'join-msg', cls: 'msg' });
  const go = btn(doc, 'join-go', t('join.go'), () => onJoin(String(input.value || '').trim()), 'btn primary');
  root.appendChild(el(doc, 'div', { cls: 'screen join' }, [
    el(doc, 'div', { cls: 'head' }, [btn(doc, 'back', t('common.back'), onBack, 'btn small'), el(doc, 'h2', { text: t('start.join') })]),
    el(doc, 'div', { cls: 'joinrow' }, [input, go]),
    msg,
  ]));
  return { setMsg(s) { msg.textContent = s; }, setBusy(b) { go.disabled = !!b; } };
}

// 로비. 방장은 QR·시작 버튼, 참가자는 기다림 문구.
export function renderLobby(doc, root, { isHost, onStart, onBack }) {
  const title = el(doc, 'div', { id: 'room', cls: 'room' });
  const qr = el(doc, 'div', { id: 'qr', cls: 'qr' });
  const msg = el(doc, 'div', { id: 'lobby-msg', cls: 'msg', text: isHost ? t('lobby.creating') : t('lobby.waiting') });
  const count = el(doc, 'div', { cls: 'label' });
  const list = el(doc, 'div', { id: 'seats', cls: 'seats' });
  const side = el(doc, 'div', { cls: 'side' }, [title, isHost ? qr : null, msg]);
  const main = el(doc, 'div', { cls: 'main' }, [count, list]);
  const start = isHost ? btn(doc, 'start', t('lobby.start'), onStart, 'btn primary') : null;
  if (start) start.disabled = true;
  root.appendChild(el(doc, 'div', { cls: 'screen lobby' }, [
    el(doc, 'div', { cls: 'head' }, [btn(doc, 'back', t('common.back'), onBack, 'btn small'), el(doc, 'h2', { text: t(isHost ? 'start.host' : 'start.join') })]),
    el(doc, 'div', { cls: 'body' }, [side, main]),
    start ? el(doc, 'div', { cls: 'foot' }, [start]) : null,
  ]));
  return {
    setRoom(code, qrSvg) {
      title.textContent = t('lobby.room', { code });
      if (qrSvg) qr.innerHTML = qrSvg;
      if (isHost) msg.textContent = t('lobby.qrHint');
      if (start) start.disabled = false;
    },
    setMsg(s) { msg.textContent = s; },
    // seats: [{ id, team, who: 'host'|'player'|'bot' }], me: 내 playerId
    update(seats, me) {
      clear(list);
      const people = seats.filter((s) => s.who !== 'bot').length;
      count.textContent = t(people === 1 ? 'lobby.players.one' : 'lobby.players.other', { n: people });
      for (const team of ['A', 'B']) {
        const col = el(doc, 'div', { cls: 'team team-' + team }, [el(doc, 'div', { cls: 'label', text: t('team.' + team) })]);
        for (const s of seats.filter((x) => x.team === team)) {
          const who = s.id === me ? 'you' : s.who;
          const label = who !== 'you' ? t('lobby.' + who) : s.who === 'host' ? t('lobby.host') + ' · ' + t('lobby.you') : t('lobby.you');
          const item = el(doc, 'div', { id: 'seat-' + s.id, cls: 'seat ' + who, text: label });
          item.dataset.who = who;
          col.appendChild(item);
        }
        list.appendChild(col);
      }
    },
  };
}

// 결과: res = { winner: 'A'|'B'|'draw', score: {A,B} } 또는 { hostLeft: true }
export function renderResult(doc, root, { res, team, onAgain, onHome }) {
  const word = res.hostLeft ? t('msg.hostLeft') : res.winner === 'draw' ? t('result.draw') : res.winner === team ? t('result.win') : t('result.lose');
  const cls = res.hostLeft || res.winner === 'draw' ? 'draw' : res.winner === team ? 'win' : 'lose';
  const s = res.score || { A: 0, B: 0 };
  root.appendChild(el(doc, 'div', { cls: 'screen result' }, [
    el(doc, 'h1', { id: 'outcome', cls: 'outcome ' + cls, text: word }),
    res.hostLeft ? null : el(doc, 'div', { id: 'score', cls: 'score', text: t('team.A') + ' ' + s.A + ' : ' + s.B + ' ' + t('team.B') }),
    el(doc, 'div', { cls: 'menu row2' }, [
      onAgain ? btn(doc, 'again', t('result.again'), onAgain, 'btn primary') : null,
      btn(doc, 'home', t('result.home'), onHome, 'btn'),
    ]),
  ]));
}
