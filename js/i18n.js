// ko/en/ja 사전. 규칙: woomars-hub/CLAUDE.md "번역 규칙". 한국어가 원문.
export const DICT = {
  "start.settings": { ko: "설정", en: "Settings", ja: "設定" },
  "start.host": { ko: "방 만들기", en: "Create room", ja: "ルーム作成" },
  "start.join": { ko: "방 참가", en: "Join room", ja: "ルームに参加" },
  "start.solo": { ko: "혼자 하기", en: "Play solo", ja: "ひとりで遊ぶ" },
  "start.language": { ko: "언어", en: "Language", ja: "言語" },
  "start.title": { ko: "탱크", en: "Tank", ja: "タンク" },
  "mode.annihilation": { ko: "전멸전", en: "Elimination", ja: "殲滅戦" },
  "mode.endless": { ko: "무한 전투", en: "Endless battle", ja: "無限戦闘" },
  "mode.time": { ko: "제한 시간", en: "Time limit", ja: "制限時間" },
  "hud.reload": { ko: "장전", en: "Reload", ja: "装填" },
  "hud.scout": { ko: "정찰병", en: "Scout", ja: "偵察兵" },
  "hud.zoom": { ko: "조준경", en: "Scope", ja: "スコープ" },
  "hud.precise": { ko: "정밀", en: "Precise", ja: "精密" },
  "hud.fire": { ko: "발사", en: "Fire", ja: "発射" },
  "hud.score": { ko: "점수", en: "Score", ja: "スコア" },
  "hud.killcam": { ko: "격파당했습니다", en: "You were destroyed", ja: "撃破されました" },
  "hud.spectate": { ko: "아군 시점 관전", en: "Spectating ally", ja: "味方視点で観戦" },
  "hud.invuln": { ko: "무적", en: "Invulnerable", ja: "無敵" },
  "hud.camera": { ko: "시점", en: "View", ja: "視点" },
  "hud.recenter": { ko: "재정렬", en: "Recenter", ja: "リセンター" },
  "hud.enemyFire": { ko: "적 발포", en: "Enemy fire", ja: "敵の発砲" },
  "hud.kills.one": { ko: "{n}킬", en: "{n} kill", ja: "{n}キル" },
  "hud.kills.other": { ko: "{n}킬", en: "{n} kills", ja: "{n}キル" },
  "settings.ratioNormal": { ko: "일반 배율", en: "Normal ratio", ja: "通常倍率" },
  "settings.ratioPrecise": { ko: "정밀 배율", en: "Precise ratio", ja: "精密倍率" },
  "settings.camera": { ko: "기본 시점", en: "Default view", ja: "基本視点" },
  "settings.camera.third": { ko: "차체 위 뷰", en: "Over the hull", ja: "車体の上から" },
  "settings.camera.first": { ko: "1인칭", en: "First person", ja: "一人称" },
  "settings.turret": { ko: "포탑 방식", en: "Turret mode", ja: "砲塔方式" },
  "settings.turret.world": { ko: "월드 유지", en: "Hold world", ja: "ワールド固定" },
  "settings.turret.hull": { ko: "차체와 함께 돌기", en: "Turn with hull", ja: "車体と一緒に回る" },
  "settings.zoom": { ko: "조준경 줌", en: "Scope zoom", ja: "スコープ倍率" },
  "settings.sensorOn": { ko: "센서 켜기", en: "Enable sensor", ja: "センサーを有効にする" },
  "settings.sensorActive": { ko: "센서가 켜졌습니다", en: "Sensor is on", ja: "センサーが有効です" },
  "settings.sensorUnsupported": { ko: "이 기기는 방향 센서를 지원하지 않습니다", en: "This device has no motion sensor", ja: "この端末はモーションセンサーに非対応です" },
  "settings.sensorFake": { ko: "마우스·키보드로 조준", en: "Aim with mouse/keys", ja: "マウス・キーで照準" },
  "settings.hint": { ko: "폰을 돌려 조준하며 배율을 맞춰 보세요. 표적은 100·400·800 m", en: "Turn your phone to aim and tune the ratios. Targets at 100, 400 and 800 m", ja: "端末を動かして照準し、倍率を調整。標的は100・400・800 m" },
  "settings.close": { ko: "닫기", en: "Close", ja: "閉じる" },
  "lobby.room": { ko: "방 번호 {code}", en: "Room {code}", ja: "ルーム番号 {code}" },
  "lobby.team": { ko: "팀", en: "Team", ja: "チーム" },
  "lobby.start": { ko: "시작", en: "Start", ja: "開始" },
  "join.code": { ko: "방 번호 입력", en: "Enter room number", ja: "ルーム番号を入力" },
  "msg.sensorNeeded": { ko: "방향 센서를 켜 주세요", en: "Please enable the motion sensor", ja: "モーションセンサーを有効にしてください" },
  "msg.sensorDenied": { ko: "센서 권한이 거부되었습니다", en: "Sensor permission was denied", ja: "センサーの許可が拒否されました" },
  "msg.landscape": { ko: "가로로 돌려 주세요", en: "Please rotate to landscape", ja: "横向きにしてください" },
  "msg.roomInvalid": { ko: "방 번호가 올바르지 않습니다", en: "Invalid room number", ja: "ルーム番号が正しくありません" },
  "msg.roomNotFound": { ko: "방을 찾을 수 없습니다", en: "Room not found", ja: "ルームが見つかりません" },
  "msg.hostLeft": { ko: "방장이 나갔습니다", en: "The host has left", ja: "ホストが退出しました" },
  "msg.connectFail": { ko: "연결하지 못했습니다. 와이파이에서 다시 해 보세요", en: "Couldn't connect. Try again on Wi-Fi", ja: "接続できませんでした。Wi-Fiで再度お試しください" },
  "msg.roomFull": { ko: "방이 가득 찼습니다", en: "The room is full", ja: "ルームが満員です" },
  "msg.roomStarted": { ko: "이미 시작한 방입니다", en: "The game has already started", ja: "すでに始まっています" },
  "start.vsBots": { ko: "봇 대전", en: "Vs. bots", ja: "ボット対戦" },
  "start.online": { ko: "인터넷 대전", en: "Online play", ja: "オンライン対戦" },
  "setup.map": { ko: "맵", en: "Map", ja: "マップ" },
  "map.mountain": { ko: "산악", en: "Mountain", ja: "山岳" },
  "map.plain": { ko: "평탄", en: "Flat", ja: "平地" },
  "map.city": { ko: "도시", en: "City", ja: "市街" },
  "map.mixed": { ko: "혼합", en: "Mixed", ja: "混合" },
  "setup.mode": { ko: "모드", en: "Mode", ja: "モード" },
  "setup.minutes": { ko: "{n}분", en: "{n} min", ja: "{n}分" },
  "setup.teamSize": { ko: "팀 인원", en: "Team size", ja: "チーム人数" },
  "setup.myTeam": { ko: "내 팀", en: "My team", ja: "自分のチーム" },
  "setup.bots": { ko: "빈 자리는 봇이 채웁니다", en: "Empty seats are filled with bots", ja: "空いた枠はボットが入ります" },
  "setup.create": { ko: "만들기", en: "Create", ja: "作成" },
  "team.A": { ko: "북 팀", en: "North", ja: "北チーム" },
  "team.B": { ko: "남 팀", en: "South", ja: "南チーム" },
  "common.back": { ko: "뒤로", en: "Back", ja: "戻る" },
  "lobby.creating": { ko: "방을 만드는 중…", en: "Creating room…", ja: "ルーム作成中…" },
  "lobby.qrHint": { ko: "QR을 찍거나 방 번호를 넣으면 참가합니다", en: "Scan the QR or enter the room number to join", ja: "QRを読み取るかルーム番号を入力して参加" },
  "lobby.waiting": { ko: "방장이 시작하기를 기다리는 중", en: "Waiting for the host to start", ja: "ホストの開始を待っています" },
  "lobby.players.one": { ko: "{n}명", en: "{n} player", ja: "{n}人" },
  "lobby.players.other": { ko: "{n}명", en: "{n} players", ja: "{n}人" },
  "lobby.host": { ko: "방장", en: "Host", ja: "ホスト" },
  "lobby.you": { ko: "나", en: "You", ja: "自分" },
  "lobby.player": { ko: "참가자", en: "Player", ja: "プレイヤー" },
  "lobby.bot": { ko: "봇", en: "Bot", ja: "ボット" },
  "join.go": { ko: "참가", en: "Join", ja: "参加" },
  "join.connecting": { ko: "연결 중…", en: "Connecting…", ja: "接続中…" },
  "game.leave": { ko: "나가기", en: "Leave", ja: "退出" },
  "game.leaveConfirm": { ko: "게임에서 나갈까요?", en: "Leave the game?", ja: "ゲームを退出しますか？" },
  "game.stay": { ko: "계속하기", en: "Keep playing", ja: "続ける" },
  "game.mute": { ko: "소리 끄기", en: "Sound off", ja: "音を消す" },
  "game.unmute": { ko: "소리 켜기", en: "Sound on", ja: "音を出す" },
  "game.sensorRetry": { ko: "센서 다시 켜기", en: "Retry sensor", ja: "センサーを再試行" },
  "result.win": { ko: "승리", en: "Victory", ja: "勝利" },
  "result.lose": { ko: "패배", en: "Defeat", ja: "敗北" },
  "result.draw": { ko: "무승부", en: "Draw", ja: "引き分け" },
  "result.again": { ko: "다시 하기", en: "Play again", ja: "もう一度" },
  "result.home": { ko: "처음으로", en: "Main menu", ja: "タイトルへ" },
};

const LANGS = ['ko', 'en', 'ja'];
const KEY = 'woomars.lang';
let cur = 'en';

const safe = (fn, fb) => { try { return fn(); } catch { return fb; } };

function defaultEnv() {
  return {
    search: safe(() => globalThis.location.search, ''),
    storage: safe(() => globalThis.localStorage, null),
    language: safe(() => globalThis.navigator.language, ''),
  };
}

// 주소 ?lang= -> 저장값 -> 브라우저 언어 -> en
export function detectLang(env = defaultEnv()) {
  const q = safe(() => new URLSearchParams(env.search).get('lang'), null);
  if (LANGS.includes(q)) return q;
  const s = safe(() => env.storage.getItem(KEY), null);
  if (LANGS.includes(s)) return s;
  const b = String(safe(() => env.language, '') || '').toLowerCase();
  if (b.startsWith('ko')) return 'ko';
  if (b.startsWith('ja')) return 'ja';
  return 'en';
}

export function setLang(lang, storage = safe(() => globalThis.localStorage, null)) {
  if (!LANGS.includes(lang)) return cur;
  cur = lang;
  safe(() => storage.setItem(KEY, lang));
  return cur;
}

// 첫 화면 전에 호출. ?lang= 로 정해지면 저장도 한다.
export function initLang(env = defaultEnv()) {
  const lang = detectLang(env);
  const fromQuery = safe(() => new URLSearchParams(env.search).get('lang'), null) === lang;
  if (fromQuery) setLang(lang, env.storage);
  else cur = lang;
  return cur;
}

export const getLang = () => cur;

export function t(key, params) {
  const e = DICT[key];
  if (!e) return key;
  return String(e[cur] ?? e.en).replace(/\{(\w+)\}/g, (m, k) => (params && k in params ? params[k] : m));
}