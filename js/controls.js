import { t } from './i18n.js';

// 터치 레버·버튼. 왼쪽 반 = 왼 궤도, 오른쪽 반 = 오른 궤도. 손가락마다(pointerId) 따로 따라간다.
export const LEVER_BASE = 0.5; // 누르기만 하면 반 속도 전진
export const LEVER_PX = 90;    // 이만큼 밀면 한 단계(위: 0.5 -> 1, 아래: 0.5 -> 0 -> 후진)
export const BUTTON_ROW = { top: 46, h: 34 }; // 위 버튼 줄(px). hud.js HUD_LAYOUT 과 겹치지 않게

// dy = 지금 y - 누른 y (아래가 +). 위로 밀면 가속, 아래로 밀면 감속 후 후진.
export function leverValue(dy) {
  return Math.max(-1, Math.min(1, LEVER_BASE - dy / LEVER_PX));
}

const BTN = 'pointer-events:auto;touch-action:none;user-select:none;-webkit-user-select:none;border:1px solid rgba(255,255,255,0.35);'
  + 'border-radius:8px;background:rgba(14,18,22,0.6);color:#e8edf2;font:bold 13px system-ui,sans-serif;padding:0 10px;height:' + BUTTON_ROW.h + 'px;min-width:40px;';
const ON = 'rgba(255,210,58,0.55)', OFF = 'rgba(14,18,22,0.6)';

// handlers: { lever(side, v), fire(), scout(), precise(on), camera(), scope(on), zoom(delta), recenter() }
export function createControls(el, handlers, doc = globalThis.document) {
  el.style.touchAction = 'none';
  const ptr = new Map(), owner = { l: null, r: null };
  const row = (css) => { const d = doc.createElement('div'); d.style.cssText = 'position:absolute;left:50%;transform:translateX(-50%);display:flex;gap:6px;pointer-events:none;' + css; el.appendChild(d); return d; };
  const btn = (parent, label, onDown, css = '') => {
    const b = doc.createElement('button');
    b.textContent = label;
    b.style.cssText = BTN + css;
    b.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); onDown(b); });
    parent.appendChild(b);
    return b;
  };
  const toggle = (b, on) => { b.style.background = on ? ON : OFF; b.setAttribute('aria-pressed', String(on)); };

  // 위 가운데: 시점·정밀·조준경·줌·재정렬, 아래 가운데: 정찰병·발사 (양쪽 엄지 영역 밖)
  let precise = false, scoped = false, scopeBtn = null;
  const top = row('top:' + BUTTON_ROW.top + 'px;'), bottom = row('bottom:10px;align-items:flex-end;');
  btn(top, t('hud.camera'), () => handlers.camera());
  btn(top, t('hud.precise'), (b) => { precise = !precise; toggle(b, precise); handlers.precise(precise); });
  scopeBtn = btn(top, t('hud.zoom'), (b) => { scoped = !scoped; toggle(b, scoped); handlers.scope(scoped); });
  btn(top, '−', () => handlers.zoom(-1));
  btn(top, '+', () => handlers.zoom(1));
  btn(top, t('hud.recenter'), () => handlers.recenter());
  btn(bottom, t('hud.scout'), () => handlers.scout());
  btn(bottom, t('hud.fire'), () => handlers.fire(), 'height:52px;min-width:96px;font-size:16px;background:rgba(150,30,24,0.7);');

  const end = (e) => {
    const p = ptr.get(e.pointerId);
    if (!p) return;
    ptr.delete(e.pointerId);
    if (owner[p.side] === e.pointerId) { owner[p.side] = null; handlers.lever(p.side, 0); }
  };
  el.addEventListener('pointerdown', (e) => {
    if (e.target !== el && e.target.closest && e.target.closest('button')) return;
    const r = el.getBoundingClientRect(), side = e.clientX - r.left < r.width / 2 ? 'l' : 'r';
    if (owner[side] !== null) return; // 같은 쪽 두 번째 손가락은 무시
    owner[side] = e.pointerId;
    ptr.set(e.pointerId, { side, y0: e.clientY });
    try { el.setPointerCapture(e.pointerId); } catch { /* 이미 끝난 포인터 */ }
    e.preventDefault();
    handlers.lever(side, leverValue(0));
  });
  el.addEventListener('pointermove', (e) => {
    const p = ptr.get(e.pointerId);
    if (p) handlers.lever(p.side, leverValue(e.clientY - p.y0));
  });
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('lostpointercapture', end); // 캡처를 잃으면 레버가 남지 않게
  return { setScoped(on) { scoped = !!on; toggle(scopeBtn, scoped); } }; // 밖에서 조준경을 바꿨을 때 버튼 맞춤
}
