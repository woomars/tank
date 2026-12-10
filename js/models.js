import * as THREE from '../vendor/three.module.min.js';

// 전차 모델(미국 셔먼 / 독일 4호). 시안 mockups/tanks.js 의 면을 그대로 옮김.
// 모델 로컬 좌표는 시안과 같다: +x 앞, +y 위, +z 오른쪽. 월드 자세는 poseTank 로 준다(R10).
export const TEAM_COLOR = { A: '#3a6fd6', B: '#c93b32' };

function poly(cx, cz, r, n, rot) {
  const a = [];
  for (let i = 0; i < n; i++) a.push([cx + r * Math.cos(rot + (i * 2 * Math.PI) / n), cz + r * Math.sin(rot + (i * 2 * Math.PI) / n)]);
  return a;
}
function starPoly(cx, cz, R, r) {
  const a = [];
  for (let i = 0; i < 10; i++) { const rr = i % 2 ? r : R, ang = -Math.PI / 2 + (i * Math.PI) / 5; a.push([cx + rr * Math.cos(ang), cz + rr * Math.sin(ang)]); }
  return a;
}
function crossPoly(cx, cy, L, w) {
  return [[-w, -L], [w, -L], [w, -w], [L, -w], [L, w], [w, w], [w, L], [-w, L], [-w, w], [-L, w], [-L, -w], [-w, -w]].map((q) => [cx + q[0], cy + q[1]]);
}
const barrelPoly = (r) => poly(0, 0, r, 6, 0);

// 면 모음 -> 평면 삼각형(정점마다 면 법선·색)
function part() { return { pos: [], nrm: [], col: [] }; }
function face(m, verts, n, color) {
  const l = Math.hypot(n[0], n[1], n[2]), N = [n[0] / l, n[1] / l, n[2] / l], c = new THREE.Color(color);
  const ax = Math.abs(N[0]) >= Math.abs(N[1]) && Math.abs(N[0]) >= Math.abs(N[2]) ? 0 : Math.abs(N[1]) >= Math.abs(N[2]) ? 1 : 2;
  const [i, j] = [[1, 2], [0, 2], [0, 1]][ax];
  const tris = verts.length === 4 ? [[0, 1, 2], [0, 2, 3]]
    : THREE.ShapeUtils.triangulateShape(verts.map((v) => new THREE.Vector2(v[i], v[j])), []);
  for (const [a, b, d] of tris) {
    let A = verts[a], B = verts[b], C = verts[d];
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (cr[0] * N[0] + cr[1] * N[1] + cr[2] * N[2] < 0) [B, C] = [C, B];
    for (const p of [A, B, C]) { m.pos.push(...p); m.nrm.push(...N); m.col.push(c.r, c.g, c.b); }
  }
}
// 시안 prism: 다각형을 axis 방향으로 lo..hi 만큼 밀어낸 기둥
function prism(m, pg, axis, lo, hi, color) {
  const P = (pt, t) => (axis === 'y' ? [pt[0], t, pt[1]] : axis === 'z' ? [pt[0], pt[1], t] : [t, pt[0], pt[1]]);
  const Nn = (a, b) => (axis === 'y' ? [a, 0, b] : axis === 'z' ? [a, b, 0] : [0, a, b]);
  const CN = (s) => (axis === 'y' ? [0, s, 0] : axis === 'z' ? [0, 0, s] : [s, 0, 0]);
  let area = 0;
  pg.forEach((p, i) => { const q = pg[(i + 1) % pg.length]; area += p[0] * q[1] - q[0] * p[1]; });
  const sg = area >= 0 ? 1 : -1;
  face(m, pg.map((p) => P(p, hi)), CN(1), color);
  face(m, pg.map((p) => P(p, lo)), CN(-1), color);
  pg.forEach((a, i) => {
    const b = pg[(i + 1) % pg.length], dx = b[0] - a[0], dy = b[1] - a[1];
    face(m, [P(a, lo), P(b, lo), P(b, hi), P(a, hi)], Nn(sg * dy, -sg * dx), color);
  });
}
// 시안 decal: 면 위에 얹는 납작한 무늬(깜빡임 방지로 별도 재질 polygonOffset)
function decal(m, pg, plane, val, color, sg) {
  face(m, pg.map((p) => (plane === 'y' ? [p[0], val, p[1]] : [p[0], p[1], val])), plane === 'y' ? [0, sg, 0] : [0, 0, sg], color);
}

function sherman(team) {
  const C = { body: '#5f6e3c', dark: '#4a5830', track: '#2b2c29', white: '#f2f2ea', team: TEAM_COLOR[team], gun: '#556238' };
  const hull = part(), hullD = part(), tur = part(), turD = part(), gun = part();
  const trk = [[-2.75, 0.35], [-2.35, 0], [2.35, 0], [2.85, 0.55], [2.85, 0.95], [2.4, 1.1], [-2.4, 1.1], [-2.85, 0.85]];
  prism(hull, trk, 'z', 0.95, 1.31, C.track); prism(hull, trk, 'z', -1.31, -0.95, C.track);
  prism(hull, [[-2.9, 0.45], [-2.9, 1.45], [-2.4, 1.6], [0.3, 1.6], [0.3, 0.45]], 'z', -1.15, 1.15, C.body);
  prism(hull, [[0.3, 0.45], [0.3, 1.6], [1.7, 1.6], [2.65, 1.1], [2.65, 0.45]], 'z', -1.15, 1.15, C.body);
  prism(hull, [[2.3, -0.7], [2.95, -0.5], [2.95, 0.5], [2.3, 0.7]], 'y', 0.55, 1.2, C.dark);
  decal(hullD, starPoly(-1.95, 0, 0.34, 0.14), 'y', 1.605, C.white, 1);
  const tl = [[-1.0, -0.7], [-1.1, 0], [-1.0, 0.7], [0.0, 1.05], [0.7, 0.7], [0.8, 0], [0.7, -0.7], [0.0, -1.05]];
  const tu = tl.map((p) => [-0.1 + (p[0] + 0.1) * 0.8, p[1] * 0.8]);
  prism(tur, tl, 'y', 1.6, 2.05, C.body); prism(tur, tu, 'y', 2.05, 2.35, C.body);
  prism(tur, [[0.7, 1.75], [0.7, 2.3], [1.05, 2.25], [1.05, 1.8]], 'z', -0.38, 0.38, C.dark);
  prism(tur, poly(0.05, -0.3, 0.2, 8, Math.PI / 8), 'y', 2.35, 2.55, C.dark);
  prism(tur, [[-0.2, 0.2], [-0.2, 0.55], [0.15, 0.55], [0.15, 0.2]], 'y', 2.35, 2.42, C.dark);
  prism(turD, [[-0.85, -0.5], [-0.85, 0.5], [-0.6, 0.5], [-0.6, -0.5]], 'y', 2.35, 2.4, C.team);
  // 포신: 피봇(1.0, 2.02) 기준, 길이 2.9 (sim muzzleOf·hit.js 와 같음)
  prism(gun, barrelPoly(0.1), 'x', 0, 2.9, C.gun);
  return { hull, hullD, tur, turD, gun, pivot: [1.0, 2.02], len: 2.9 };
}

function panzer(team) {
  const C = { body: '#6c7073', dark: '#53575a', track: '#2a2a28', white: '#efefe8', black: '#1b1b1b', team: TEAM_COLOR[team], gun: '#5a5e61' };
  const hull = part(), hullD = part(), tur = part(), turD = part(), gun = part();
  const trk = [[-2.9, 0.4], [-2.5, 0], [2.5, 0], [2.95, 0.5], [2.95, 0.95], [2.5, 1.1], [-2.5, 1.1], [-2.95, 0.8]];
  prism(hull, trk, 'z', 1.05, 1.45, C.track); prism(hull, trk, 'z', -1.45, -1.05, C.track);
  prism(hull, [[-3.0, 0.45], [-3.0, 1.4], [0.4, 1.4], [0.4, 0.45]], 'z', -1.2, 1.2, C.body);
  prism(hull, [[0.4, 0.45], [0.4, 1.4], [2.4, 1.4], [3.0, 1.0], [3.0, 0.45]], 'z', -1.2, 1.2, C.body);
  prism(hull, [[0.4, 1.4], [0.4, 1.58], [2.1, 1.58], [2.4, 1.4]], 'z', -1.3, 1.3, C.body);
  for (let i = 0; i < 4; i++) {
    const xa = -2.3 + i * 1.2, xb = xa + 1.1, sk = [[xa, 0.55], [xa, 1.55], [xb, 1.55], [xb, 0.5]];
    prism(hull, sk, 'z', 1.5, 1.56, C.dark); prism(hull, sk, 'z', -1.56, -1.5, C.dark);
  }
  for (const s of [1, -1]) {
    decal(hullD, crossPoly(-0.6, 1.05, 0.34, 0.1), 'z', 1.565 * s, C.white, s);
    decal(hullD, crossPoly(-0.6, 1.05, 0.2, 0.05), 'z', 1.575 * s, C.black, s);
  }
  const tp = [[-1.25, -0.95], [-1.25, 0.95], [0.45, 0.95], [0.75, 0.65], [0.75, -0.65], [0.45, -0.95]];
  prism(tur, tp, 'y', 1.4, 2.15, C.body);
  prism(tur, [[-1.0, -1.03], [-1.0, -0.95], [0.4, -0.95], [0.4, -1.03]], 'y', 1.7, 2.05, C.dark);
  prism(tur, [[-1.0, 0.95], [-1.0, 1.03], [0.4, 1.03], [0.4, 0.95]], 'y', 1.7, 2.05, C.dark);
  prism(tur, poly(-0.75, 0, 0.32, 8, Math.PI / 8), 'y', 2.15, 2.45, C.dark);
  prism(turD, [[-1.25, -0.5], [-1.25, 0.5], [-1.0, 0.5], [-1.0, -0.5]], 'y', 2.15, 2.2, C.team);
  prism(tur, [[0.75, 1.75], [0.75, 2.1], [0.95, 2.1], [0.95, 1.75]], 'z', -0.3, 0.3, C.dark);
  for (const s of [1, -1]) {
    decal(turD, crossPoly(-0.4, 1.87, 0.2, 0.06), 'z', 1.04 * s, C.white, s);
    decal(turD, crossPoly(-0.4, 1.87, 0.12, 0.03), 'z', 1.05 * s, C.black, s);
  }
  prism(gun, barrelPoly(0.075), 'x', 0, 3.65, C.gun);
  return { hull, hullD, tur, turD, gun, pivot: [0.95, 1.95], len: 3.65 };
}

function toMesh(m, mat) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(m.nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(m.col, 3));
  g.computeBoundingSphere();
  return new THREE.Mesh(g, mat);
}

export function buildTankModel(kind, opts = {}) {
  const team = opts.team === 'B' ? 'B' : 'A';
  const p = kind === 'de' ? panzer(team) : sherman(team);
  const body = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const deco = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const root = new THREE.Group();
  root.name = 'tank';
  root.rotation.order = 'YZX'; // 방향 -> 앞뒤 기울기 -> 좌우 기울기
  root.userData = { kind: kind === 'de' ? 'de' : 'us', team, barrelLen: p.len };
  root.add(toMesh(p.hull, body), toMesh(p.hullD, deco));
  const turret = new THREE.Group();
  turret.name = 'turret';
  turret.add(toMesh(p.tur, body), toMesh(p.turD, deco));
  const barrel = new THREE.Group();
  barrel.name = 'barrel';
  barrel.position.set(p.pivot[0], p.pivot[1], 0);
  barrel.add(toMesh(p.gun, body));
  turret.add(barrel);
  root.add(turret);
  return root;
}

// R10 자세: yaw·turretYaw 는 북 기준 시계 방향, pitch 위(+). tilt = 지면 기울기 {pitch: 앞 들림(+), roll: 오른쪽 들림(+)}
// 포신 월드 방향은 기울기와 무관하게 (turretYaw, pitch) 그대로(sim 탄도와 같게): 차체 기울기를 되돌려 포탑·포신 각을 구함.
const _q = new THREE.Quaternion(), _d = new THREE.Vector3();
export function poseTank(model, t, tilt) {
  const ty = t.turretYaw ?? t.yaw, p = t.pitch || 0;
  model.position.set(t.x, t.y, t.z);
  model.rotation.set(-(tilt?.roll || 0), Math.PI / 2 - t.yaw, tilt?.pitch || 0);
  _q.setFromEuler(model.rotation).invert();
  _d.set(Math.sin(ty) * Math.cos(p), Math.sin(p), -Math.cos(ty) * Math.cos(p)).applyQuaternion(_q);
  model.getObjectByName('turret').rotation.y = Math.atan2(-_d.z, _d.x);
  model.getObjectByName('barrel').rotation.z = Math.asin(Math.max(-1, Math.min(1, _d.y)));
}

// 먼 전차 위 팀 표시(깃대 + 깃발). 조명·안개 없음.
export function buildTeamMarker(team) {
  const mat = new THREE.MeshBasicMaterial({ color: TEAM_COLOR[team === 'B' ? 'B' : 'A'], fog: false });
  const g = new THREE.Group();
  g.name = 'marker';
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 6, 6), mat);
  pole.position.y = 6;
  const flag = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.5, 0.1), mat);
  flag.position.set(1.2, 8.25, 0);
  g.add(pole, flag);
  return g;
}
