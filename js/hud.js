import {
  TILE_M, SIGHT_NAKED_TILES, SIGHT_SCOPE_TILES, RADAR_RANGE_TILES, RADAR_ARC_DEG, RELOAD_S, SCOUT_MAX,
  KILLCAM_S, FIRE_MARK_S, ZOOM_DEFAULT, MAP_RADIUS_M,
} from './config.js';
import { HEX_CIRCUMRADIUS } from './hex.js';
import { rangeTable } from './ballistics.js';
import { viewshedPolygon, eyeVisible, radarAngle, EYE_H, SCOUT_EYE_H, TARGET_H } from './vision.js';
import { scopeFov } from './render.js';
import { t as tr } from './i18n.js';

// 2D HUD. 방향 규칙(R10): yaw = 북 기준 시계 방향, x=동, z=남. 지도는 북쪽이 위.
const TWO_PI = Math.PI * 2;
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const wrapPi = (a) => ((((a + Math.PI) % TWO_PI) + TWO_PI) % TWO_PI) - Math.PI;
const bearing = (fx, fz, tx, tz) => Math.atan2(tx - fx, -(tz - fz));

// "N 012°" (8방위 + 반올림한 세 자리 도)
export function bearingLabel(yawRad) {
  const d = Math.round(((((yawRad * 180) / Math.PI) % 360) + 360) % 360) % 360;
  return DIRS[Math.round(d / 45) % 8] + ' ' + String(d).padStart(3, '0') + '°';
}

// 월드(중심 0,0) -> size x size 지도. 가장 바깥 타일 끝이 지도 가장자리.
export function mapTransform(world, size) {
  const halfM = Math.floor(world.diameterTiles / 2) * TILE_M + HEX_CIRCUMRADIUS, k = size / 2 / halfM;
  return { halfM, scale: k, toMap: (x, z) => ({ x: size / 2 + x * k, y: size / 2 + z * k }) };
}

// 나 중심 레이더 지도(size px, 반경 radiusM, 북쪽 위). clamp 는 반경 밖 점을 가장자리로 붙인다.
export function radarTransform(center, size, radiusM) {
  const half = size / 2, k = half / radiusM;
  const toMap = (x, z) => ({ x: half + (x - center.x) * k, y: half + (z - center.z) * k });
  return {
    scale: k, toMap,
    clamp(x, z) {
      const p = toMap(x, z), dx = p.x - half, dy = p.y - half, d = Math.hypot(dx, dy);
      return d <= half ? { ...p, edge: false } : { x: half + (dx * half) / d, y: half + (dy * half) / d, edge: true };
    },
  };
}

// 킬 화면: 처치 순간 처치자 위치(snapshot you.killer = {id,x,z})까지 방위·거리. 위치가 없으면 null.
export function killInfo(you) {
  const k = you && you.killer;
  if (!k || typeof k !== 'object' || k.x == null || k.z == null) return null;
  return { label: bearingLabel(bearing(you.x, you.z, k.x, k.z)), rangeM: Math.round(Math.hypot(k.x - you.x, k.z - you.z)) };
}

// 화면 배치(px): 방위 띠 아래 끝, 무적·관전 글자 윗변(위 버튼 줄 아래), 지도, 왼쪽 레버 막대 윗변
export const HUD_LAYOUT = { compassBottom: 40, labelTop: 88, mapTop: 8, mapSize: 156, leverTop: 172 };

// 조준경 거리 눈금: 거리 R 표적에 맞히려면 포를 pitch 만큼 들므로, 화면 중심 아래 f*tan(pitch) 에 둔다.
// h = 화면(캔버스) 세로 픽셀, 카메라 세로 시야각 = scopeFov(zoom).
let table = null;
export function reticleMarks(zoom, h = 390) {
  table ||= rangeTable();
  const f = h / 2 / Math.tan((scopeFov(zoom) * Math.PI) / 360);
  return table.map((r) => ({ rangeM: r.rangeM, dyPx: f * Math.tan(r.pitchRad) }));
}

// 지도에서 밝게 뚫을 다각형: [내 시야, ...정찰병 반경 40타일]
export function mapLit(world, me, scoped, scouts) {
  const r = (scoped ? SIGHT_SCOPE_TILES : SIGHT_NAKED_TILES) * TILE_M;
  return [viewshedPolygon(world, me, r, EYE_H),
    ...(scouts || []).map((s) => viewshedPolygon(world, s, RADAR_RANGE_TILES * TILE_M, SCOUT_EYE_H))];
}

// 화면(내가 보는 방향 selfYaw) 기준 공격자 방향(라디안, 정면 0, 오른쪽 +PI/2)
export function hitDirection(selfYaw, attackerX, attackerZ, selfX, selfZ) {
  return wrapPi(bearing(selfX, selfZ, attackerX, attackerZ) - selfYaw);
}

// 수평 거리와 표적 자신의 지면 속도(상대 속도 아님)
export function targetInfo(viewer, target) {
  return { rangeM: Math.hypot(target.x - viewer.x, target.z - viewer.z), speedMs: Math.abs(target.speed || 0) };
}

const COL = {
  ally: '#4f86f0', enemy: '#e0453a', me: '#ffd23a', text: '#e8edf2', dim: '#9fb0c0',
  panel: 'rgba(14,18,22,0.72)', dark: '#0b0f13', line: '#111',
};
const GROUND = { plain: [150, 180, 92], forest: [88, 128, 66], city: [132, 136, 142], hills: [160, 152, 92], open: [154, 178, 96] };
const ROAD = [96, 100, 106];
const LEAD_RAD = 0.01; // 리드 눈금 10 mil 간격
const SCOPE_R = 0.46;   // 조준경 원 반지름 = 화면 높이 x
const MAP_OVERSAMPLE = 2;
const FONT = '"Malgun Gothic","Hiragino Sans","Yu Gothic UI","Yu Gothic",Meiryo,"Noto Sans JP",system-ui,sans-serif';
const font = (px, bold) => (bold ? 'bold ' : '') + px + 'px ' + FONT;
const rgb = (c, k) => 'rgb(' + c.map((v) => Math.min(255, Math.round(v * k))).join(',') + ')';

// createHud(캔버스 또는 2D 문맥, getState)
//   getState() -> { world, project(x,z,y)->{sx,sy,visible}, scoped, zoom, precise, levers:{l,r}, t(key,params) }
//   draw(snapshot, aim:{yaw,pitch}, now): snapshot 의 t(시뮬 초)로 표식 나이·레이더 각을, now(로컬 초)로 킬 화면 시간을 잰다.
export function createHud(canvas2d, getState) {
  const ctx = canvas2d.getContext ? canvas2d.getContext('2d') : canvas2d, cv = ctx.canvas;
  let mapWorld = null, mapImg = null, mapHalf = 0, mine = null, mineKey = '', deathAt = null;
  const scoutLit = new Map(), alive = new Map(), skulls = [];

  function buildMap(world) {
    const half = mapTransform(world, 1).halfM;
    const n = Math.min(2048, Math.ceil(((2 * half) / MAP_RADIUS_M) * (HUD_LAYOUT.mapSize / 2) * MAP_OVERSAMPLE));
    const c = cv.ownerDocument ? cv.ownerDocument.createElement('canvas') : new OffscreenCanvas(n, n);
    c.width = c.height = n;
    const g = c.getContext('2d'), m = mapTransform(world, n), r = HEX_CIRCUMRADIUS * m.scale * 1.08;
    for (const t of world.tiles) {
      const p = m.toMap(t.x, t.z);
      g.fillStyle = rgb(t.road ? ROAD : GROUND[t.theme] || GROUND.open, 0.8 + Math.min(0.5, Math.max(0, t.h) / 160));
      g.beginPath();
      for (let i = 0; i < 6; i++) g.lineTo(p.x + r * Math.cos((i * Math.PI) / 3 + Math.PI / 6), p.y + r * Math.sin((i * Math.PI) / 3 + Math.PI / 6));
      g.fill();
    }
    return c;
  }

  function skull(x, y) {
    ctx.fillStyle = '#f1ece0';
    ctx.beginPath(); ctx.arc(x, y - 1, 4.2, 0, TWO_PI); ctx.fill();
    ctx.fillRect(x - 2.6, y + 1.5, 5.2, 3);
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.arc(x - 1.6, y - 1.2, 1.1, 0, TWO_PI); ctx.arc(x + 1.6, y - 1.2, 1.1, 0, TWO_PI); ctx.fill();
  }

  function text(s, x, y, px, color, align = 'left', bold = false) {
    ctx.font = font(px, bold);
    ctx.textAlign = align;
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.strokeText(s, x, y);
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
  }

  function track(snap, now) {
    const you = snap.you;
    for (const t of [you, ...(snap.allies || [])]) {
      const on = t.alive !== false;
      if (alive.get(t.id) === true && !on) skulls.push({ x: t.x, z: t.z });
      alive.set(t.id, on);
    }
    if (you.alive === false) { if (deathAt === null) deathAt = now; } else deathAt = null;
  }

  function reticle(W, H, scoped, zoom) {
    const cx = W / 2, cy = H / 2;
    if (!scoped) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 12, 0, TWO_PI);
      for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { ctx.moveTo(cx + a * 6, cy + b * 6); ctx.lineTo(cx + a * 20, cy + b * 20); }
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(cx, cy, 1.6, 0, TWO_PI); ctx.fill();
      return;
    }
    const R = H * SCOPE_R, f = H / 2 / Math.tan((scopeFov(zoom) * Math.PI) / 360);
    ctx.fillStyle = '#07090b';
    ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(cx, cy, R, 0, TWO_PI, true); ctx.fill();
    ctx.strokeStyle = '#07090b'; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(cx, cy, R + 4, 0, TWO_PI); ctx.stroke();
    ctx.strokeStyle = COL.line; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - R, cy); ctx.lineTo(cx - 22, cy); ctx.moveTo(cx + 22, cy); ctx.lineTo(cx + R, cy);
    ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy - 22); ctx.moveTo(cx, cy + 22); ctx.lineTo(cx, cy + R);
    ctx.stroke();
    // 거리 눈금(100 m 단위 숫자) - 2차대전식
    ctx.lineWidth = 1.6; ctx.font = font(11); ctx.textAlign = 'left'; ctx.fillStyle = COL.line;
    let lastY = -Infinity;
    for (const m of reticleMarks(zoom, H)) {
      const y = cy + m.dyPx, label = y - lastY >= 11; // 숫자가 겹치면 짧은 눈금만
      if (y > cy + R - 8) break;
      const w = label ? 14 : 6;
      ctx.beginPath(); ctx.moveTo(cx - w, y); ctx.lineTo(cx + w, y); ctx.stroke();
      if (label) { ctx.fillText(String(m.rangeM / 100), cx + 18, y + 4); lastY = y; }
    }
    // 좌우 리드 눈금
    const step = f * Math.tan(LEAD_RAD);
    ctx.beginPath();
    for (let i = 1; i <= 6 && step * i < R - 24; i++) {
      for (const s of [-1, 1]) { ctx.moveTo(cx + s * step * i, cy - 6); ctx.lineTo(cx + s * step * i, cy + 6); }
    }
    ctx.stroke();
    ctx.fillStyle = COL.line;
    ctx.beginPath(); ctx.arc(cx, cy, 2.5, 0, TWO_PI); ctx.fill();
  }

  function compass(W, yaw, snap) {
    const cx = W / 2, half = 130, span = 60, k = half / span, hd = (yaw * 180) / Math.PI;
    ctx.fillStyle = COL.panel;
    ctx.fillRect(cx - half - 6, 4, 2 * half + 12, 36);
    ctx.save();
    ctx.beginPath(); ctx.rect(cx - half, 4, 2 * half, 36); ctx.clip();
    ctx.strokeStyle = COL.dim; ctx.lineWidth = 1;
    for (let a = Math.ceil((hd - span) / 15) * 15; a <= hd + span; a += 15) {
      const x = cx + (a - hd) * k, n = ((a % 360) + 360) % 360, big = n % 45 === 0;
      ctx.beginPath(); ctx.moveTo(x, big ? 28 : 32); ctx.lineTo(x, 39); ctx.stroke();
      if (big) text(DIRS[n / 45], x, 27, 10, COL.dim, 'center');
    }
    // 적 발포 방향
    for (const m of snap.marks || []) {
      const age = snap.t - m.t;
      if (age > FIRE_MARK_S) continue;
      const rel = (wrapPi(bearing(snap.you.x, snap.you.z, m.x, m.z) - yaw) * 180) / Math.PI;
      if (Math.abs(rel) > span) continue;
      ctx.fillStyle = 'rgba(224,69,58,' + (1 - age / FIRE_MARK_S) + ')';
      const x = cx + rel * k;
      ctx.beginPath(); ctx.moveTo(x, 39); ctx.lineTo(x - 5, 30); ctx.lineTo(x + 5, 30); ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = COL.me; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx, 28); ctx.lineTo(cx, 40); ctx.stroke();
    text(bearingLabel(yaw), cx, 19, 14, COL.text, 'center', true);
  }

  function map(snap, aim, st, scoped) {
    const world = st.world, you = snap.you, S = HUD_LAYOUT.mapSize, ox = 8, oy = HUD_LAYOUT.mapTop, half = S / 2;
    if (mapWorld !== world) { mapImg = buildMap(world); mapWorld = world; mapHalf = mapTransform(world, 1).halfM; mineKey = ''; scoutLit.clear(); }
    const rt = radarTransform(you, S, MAP_RADIUS_M), k = rt.scale;
    const at = (x, z) => { const p = rt.toMap(x, z); return { x: ox + p.x, y: oy + p.y }; };
    const atEdge = (x, z) => { const p = rt.clamp(x, z); return { x: ox + p.x, y: oy + p.y, edge: p.edge }; };
    const scouts = (snap.scouts || []).filter((s) => snap.t < s.expiresAt);
    // 내 시야는 10 m 이상 움직이거나 줌이 바뀔 때만, 정찰병 시야는 정찰병마다 한 번만 계산
    const key = Math.round(you.x / 10) + '|' + Math.round(you.z / 10) + '|' + scoped;
    if (key !== mineKey) { mine = mapLit(world, you, scoped, [])[0]; mineKey = key; }
    const sk = (s) => s.x + ',' + s.z;
    for (const s of scouts) if (!scoutLit.has(sk(s))) scoutLit.set(sk(s), viewshedPolygon(world, s, RADAR_RANGE_TILES * TILE_M, SCOUT_EYE_H));
    for (const id of scoutLit.keys()) if (!scouts.some((s) => sk(s) === id)) scoutLit.delete(id);
    const lit = [mine, ...scouts.map((s) => scoutLit.get(sk(s)))];

    const tl = at(-mapHalf, -mapHalf), wpx = 2 * mapHalf * k;
    ctx.save();
    ctx.beginPath(); ctx.arc(ox + half, oy + half, half, 0, TWO_PI); ctx.clip();
    ctx.fillStyle = COL.dark; ctx.fillRect(ox, oy, S, S);
    ctx.globalAlpha = 0.16; ctx.drawImage(mapImg, tl.x, tl.y, wpx, wpx); ctx.globalAlpha = 1; // 어둡게 깔린 지형
    ctx.save();
    ctx.beginPath();
    for (const poly of lit) {
      poly.forEach((p, i) => { const q = at(p.x, p.z); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
      ctx.closePath();
    }
    ctx.clip();
    ctx.drawImage(mapImg, tl.x, tl.y, wpx, wpx);
    ctx.restore();
    // 지금 시야 거리 고리
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(ox + half, oy + half, (scoped ? SIGHT_SCOPE_TILES : SIGHT_NAKED_TILES) * TILE_M * k, 0, TWO_PI); ctx.stroke();
    // 정찰병: 120° 부채꼴과 회전 선
    const rr = RADAR_RANGE_TILES * TILE_M * k, arc = (RADAR_ARC_DEG * Math.PI) / 360;
    for (const s of scouts) {
      const p = at(s.x, s.z), a = radarAngle(s, snap.t) - Math.PI / 2;
      ctx.fillStyle = 'rgba(120,230,140,0.22)';
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.arc(p.x, p.y, rr, a - arc, a + arc); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#8ef0a0'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + rr * Math.cos(a), p.y + rr * Math.sin(a)); ctx.stroke();
      ctx.fillStyle = '#8ef0a0'; ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    }
    for (const m of snap.marks || []) {
      const age = snap.t - m.t;
      if (age > FIRE_MARK_S) continue;
      const p = atEdge(m.x, m.z);
      ctx.strokeStyle = 'rgba(255,90,70,' + (1 - age / FIRE_MARK_S) + ')'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, 3 + age * 6, 0, TWO_PI); ctx.stroke();
    }
    for (const s of skulls) { const p = at(s.x, s.z); skull(p.x, p.y); }
    // 아군은 항상(반경 밖이면 가장자리), 적은 스냅샷에 있는 것만
    for (const [list, color] of [[snap.allies || [], COL.ally], [snap.enemies || [], COL.enemy]]) {
      for (const t of list) {
        if (t.alive === false) continue;
        const p = atEdge(t.x, t.z);
        ctx.fillStyle = ctx.strokeStyle = color; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.edge ? 2.5 : 3.2, 0, TWO_PI);
        if (p.edge) ctx.stroke(); else ctx.fill();
      }
    }
    // 나: 가운데, 차체 방향 삼각형 + 조준 방향 선
    const me = { x: ox + half, y: oy + half };
    if (you.alive !== false) {
      ctx.strokeStyle = COL.me; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(me.x, me.y); ctx.lineTo(me.x + 16 * Math.sin(aim.yaw), me.y - 16 * Math.cos(aim.yaw)); ctx.stroke();
      ctx.save(); ctx.translate(me.x, me.y); ctx.rotate(you.yaw);
      ctx.fillStyle = COL.me; ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(-4, 4); ctx.lineTo(4, 4); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    // 피격 방향(2초): 내 둘레 붉은 호
    for (const h of snap.hitDirs || []) {
      const age = snap.t - h.t, a = h.yaw - Math.PI / 2;
      ctx.strokeStyle = 'rgba(255,60,50,' + Math.max(0, 1 - age / 2) + ')'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(me.x, me.y, 14, a - 0.45, a + 0.45); ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = '#4a5a68'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(ox + half, oy + half, half, 0, TWO_PI); ctx.stroke();
    text('N', ox + half, oy + 11, 10, COL.dim, 'center', true);
  }

  return {
    draw(snap, aim, now) {
      const st = getState() || {}, tt = st.t || tr;
      const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
      const W = cv.clientWidth || cv.width, H = cv.clientHeight || cv.height;
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      if (!snap || !st.world) return;
      const you = snap.you, world = st.world, scoped = !!(st.scoped ?? you.scoped), zoom = st.zoom || ZOOM_DEFAULT;
      const cx = W / 2, cy = H / 2;
      track(snap, now);

      if (you.alive !== false) {
        reticle(W, H, scoped, zoom);
        // 눈으로 보이는 적 위에 거리·속도
        const eye = { x: you.x, y: you.y ?? world.heightAt(you.x, you.z), z: you.z };
        for (const e of snap.enemies || []) {
          const tgt = { x: e.x, y: world.heightAt(e.x, e.z), z: e.z };
          if (!st.project || !eyeVisible(world, eye, tgt, scoped)) continue;
          const p = st.project(e.x, e.z, tgt.y + TARGET_H);
          if (!p.visible || (scoped && Math.hypot(p.sx - cx, p.sy - cy) > H * SCOPE_R)) continue; // 조준경 원 밖은 가려짐
          const info = targetInfo(you, e), b = Math.max(10, Math.min(40, (1200 * (scoped ? zoom : 1)) / Math.max(1, info.rangeM)));
          ctx.strokeStyle = COL.me; ctx.lineWidth = 2;
          for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
            ctx.beginPath();
            ctx.moveTo(p.sx + sx * b, p.sy + sy * b - sy * 7); ctx.lineTo(p.sx + sx * b, p.sy + sy * b); ctx.lineTo(p.sx + sx * b - sx * 7, p.sy + sy * b);
            ctx.stroke();
          }
          ctx.fillStyle = COL.panel; ctx.fillRect(p.sx + b + 6, p.sy - b, 82, 38);
          text(Math.round(info.rangeM) + ' m', p.sx + b + 11, p.sy - b + 16, 13, COL.me, 'left', true);
          text(info.speedMs.toFixed(1) + ' m/s', p.sx + b + 11, p.sy - b + 32, 13, COL.me, 'left', true);
        }
        // 적 발포(1초): 화면 안이면 그 자리, 밖이면 가장자리 화살표
        for (const m of snap.marks || []) {
          const age = snap.t - m.t;
          if (age > FIRE_MARK_S) continue;
          const al = 1 - age / FIRE_MARK_S, p = st.project ? st.project(m.x, m.z, world.heightAt(m.x, m.z) + 2.5) : { visible: false };
          ctx.strokeStyle = ctx.fillStyle = 'rgba(255,80,60,' + al + ')'; ctx.lineWidth = 2.5;
          if (p.visible && !(scoped && Math.hypot(p.sx - cx, p.sy - cy) > H * SCOPE_R)) { ctx.beginPath(); ctx.arc(p.sx, p.sy, 10 + age * 18, 0, TWO_PI); ctx.stroke(); continue; }
          const a = wrapPi(bearing(you.x, you.z, m.x, m.z) - aim.yaw) - Math.PI / 2, rx = W * 0.42, ry = H * 0.4;
          const x = cx + rx * Math.cos(a), y = cy + ry * Math.sin(a);
          ctx.save(); ctx.translate(x, y); ctx.rotate(a);
          ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-6, -8); ctx.lineTo(-6, 8); ctx.closePath(); ctx.fill();
          ctx.restore();
        }
        // 피격 방향(화면 기준)
        for (const h of snap.hitDirs || []) {
          const a = wrapPi(h.yaw - aim.yaw) - Math.PI / 2, rr = H * 0.42;
          ctx.strokeStyle = 'rgba(255,50,40,' + Math.max(0, 1 - (snap.t - h.t) / 2) + ')'; ctx.lineWidth = 6;
          ctx.beginPath(); ctx.arc(cx, cy, rr, a - 0.3, a + 0.3); ctx.stroke();
        }
      }

      compass(W, aim.yaw, snap);
      map(snap, aim, st, scoped);

      // 오른쪽 위 상태
      const rx = W - 10;
      const ready = 1 - Math.min(1, (you.reload || 0) / RELOAD_S);
      text(tt('hud.reload'), rx - 70, 20, 12, COL.text, 'right');
      ctx.fillStyle = '#3a4652'; ctx.fillRect(rx - 64, 11, 64, 9);
      ctx.fillStyle = ready >= 1 ? '#6fd36f' : COL.me; ctx.fillRect(rx - 64, 11, 64 * ready, 9);
      text(tt('hud.scout') + ' ' + (you.scoutCount ?? 0) + '/' + SCOUT_MAX, rx, 38, 12, COL.text, 'right');
      let y = 56;
      if (scoped) { text(tt('hud.zoom') + ' ×' + zoom, rx, y, 12, COL.text, 'right'); y += 18; }
      if (st.precise) text(tt('hud.precise'), rx, y, 12, COL.me, 'right', true);
      if ((you.invuln || 0) > 0 && you.alive !== false) text(tt('hud.invuln'), cx, HUD_LAYOUT.labelTop + 16, 13, '#8ef0a0', 'center', true);

      // 레버 막대(양 끝)
      if (st.levers && you.alive !== false) {
        for (const [side, x] of [['l', 4], ['r', W - 10]]) {
          const v = st.levers[side] || 0, top = HUD_LAYOUT.leverTop, mid = top + 60;
          ctx.fillStyle = 'rgba(14,18,22,0.5)'; ctx.fillRect(x, top, 6, 120);
          ctx.fillStyle = v >= 0 ? '#6fd36f' : '#e0a03a';
          ctx.fillRect(x, v >= 0 ? mid - 60 * v : mid, 6, 60 * Math.abs(v));
        }
      }

      // 킬 화면(5초) -> 관전
      if (you.alive === false) {
        if (now - deathAt < KILLCAM_S) {
          ctx.fillStyle = 'rgba(60,0,0,0.45)'; ctx.fillRect(0, 0, W, H);
          text(tt('hud.killcam'), cx, cy - 10, 26, '#fff', 'center', true);
          const k = killInfo(you);
          if (k) text(k.label + ' · ' + k.rangeM + ' m', cx, cy + 22, 16, COL.me, 'center', true);
        } else if (you.respawnAt === null || you.respawnAt === undefined) {
          ctx.fillStyle = COL.panel; ctx.fillRect(cx - 90, HUD_LAYOUT.labelTop, 180, 26);
          text(tt('hud.spectate'), cx, HUD_LAYOUT.labelTop + 18, 14, COL.text, 'center', true);
        }
      }
    },
  };
}