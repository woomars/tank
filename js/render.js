import * as THREE from '../vendor/three.module.min.js';
import { TILE_M, SIGHT_NAKED_TILES, SIGHT_SCOPE_TILES, ZOOM_DEFAULT } from './config.js';
import { HEX_CIRCUMRADIUS } from './hex.js';
import { buildTankModel, poseTank, buildTeamMarker } from './models.js';

// 3D 장면. 지형은 덩어리(축 좌표 10x10 타일)별 BufferGeometry, 장애물은 종류별 InstancedMesh, 평면 색·그림자 없음.
export const CHUNK_TILES = 10;
export const BASE_FOV = 50;          // 세로 시야각(도)
export const MARKER_M = 140;         // 이보다 먼 전차 위에 팀 표시
export const scopeFov = (zoom) => BASE_FOV / zoom;
const EYE_UP = 2.9;                  // 1인칭 시점 = 포탑 위
const PIVOT_UP = 2.6, THIRD_BACK = 12, THIRD_UP = 2.2, CAM_CLEAR = 1.5;
const SKY = '#8db5d6';
const GROUND = { plain: [150, 180, 92], forest: [88, 128, 66], city: [132, 136, 142], hills: [160, 152, 92], open: [154, 178, 96] };
const ROAD = [96, 100, 106], HIGH = [150, 146, 138], EDGE = [104, 86, 60];
const HIGH_M = 3.6 * HEX_CIRCUMRADIUS; // 시안 단위(타일 외접반경) 3.6 이상 = 바위색
const SKIRT_Y = -14;
const TRAIL_S = 1.2;
// 맨눈 / 조준경: 카메라 끝, 안개, 장애물 그리는 거리
const VIEW = {
  naked: { far: 1600, fogNear: 600, fogFar: 1550, obst: SIGHT_NAKED_TILES * TILE_M + 300 },
  scope: { far: 2600, fogNear: 1300, fogFar: 2550, obst: SIGHT_SCOPE_TILES * TILE_M + 100 },
};

// terrain.js 와 같은 이웃 순서·꼭짓점(중심·이웃 k·이웃 k+1 의 무게중심)
const NB = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
const SQ3 = Math.sqrt(3);
const CO = NB.map((a, i) => {
  const b = NB[(i + 1) % 6];
  return { x: (TILE_M * (a[0] + a[1] / 2) + TILE_M * (b[0] + b[1] / 2)) / 3, z: ((TILE_M * SQ3) / 2) * (a[1] + b[1]) / 3 };
});
const srgb = (c) => new THREE.Color().setRGB(Math.min(255, c[0]) / 255, Math.min(255, c[1]) / 255, Math.min(255, c[2]) / 255, THREE.SRGBColorSpace);

// 삼각형 a,b,c 를 want 방향을 보도록 감아 넣음
function pushTri(pos, col, a, b, c, color, want) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  if (n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0) [b, c] = [c, b];
  pos.push(...a, ...b, ...c);
  for (let i = 0; i < 3; i++) col.push(color.r, color.g, color.b);
}

export function buildTerrainChunks(world) {
  const key = (q, r) => q + ',' + r;
  const byKey = new Map(world.tiles.map((t) => [key(t.q, t.r), t]));
  const nb = (t, k) => byKey.get(key(t.q + NB[k % 6][0], t.r + NB[k % 6][1]));
  const cornerH = (t, k) => {
    let s = t.h, m = 1;
    const a = nb(t, k), b = nb(t, k + 1);
    if (a) { s += a.h; m++; }
    if (b) { s += b.h; m++; }
    return s / m;
  };
  const groups = new Map();
  for (const t of world.tiles) {
    const k = key(Math.floor(t.q / CHUNK_TILES), Math.floor(t.r / CHUNK_TILES));
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  }
  const edge = srgb(EDGE), out = [];
  for (const [k, tiles] of groups) {
    const pos = [], col = [];
    let cx = 0, cz = 0;
    for (const t of tiles) {
      cx += t.x / tiles.length; cz += t.z / tiles.length;
      const base = t.road ? ROAD : GROUND[t.theme] || GROUND.open, ch = [0, 1, 2, 3, 4, 5].map((i) => cornerH(t, i));
      for (let i = 0; i < 6; i++) {
        const j = (i + 1) % 6, p0 = [t.x + CO[i].x, ch[i], t.z + CO[i].z], p1 = [t.x + CO[j].x, ch[j], t.z + CO[j].z];
        const hh = (t.h + ch[i] + ch[j]) / 3, lift = 1 + Math.min(0.5, (hh / HEX_CIRCUMRADIUS) * 0.06);
        const c = hh >= HIGH_M ? HIGH : base.map((v) => v * lift);
        pushTri(pos, col, [t.x, t.h, t.z], p0, p1, srgb(c), [0, 1, 0]);
        if (!nb(t, i + 1)) { // 월드 가장자리 벽
          const w = [(CO[i].x + CO[j].x) / 2, 0, (CO[i].z + CO[j].z) / 2], q0 = [p0[0], SKIRT_Y, p0[2]], q1 = [p1[0], SKIRT_Y, p1[2]];
          pushTri(pos, col, q0, q1, p1, edge, w);
          pushTri(pos, col, q0, p1, p0, edge, w);
        }
      }
    }
    let radius = 0;
    for (const t of tiles) radius = Math.max(radius, Math.hypot(t.x - cx, t.z - cz) + HEX_CIRCUMRADIUS);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    out.push({ key: k, tiles: tiles.length, cx, cz, radius, geometry: g });
  }
  return out;
}

// 장애물 색(시안 world.html). 위치로 정한 고정 난수로 밝기만 흔듦.
function obstacleColor(o) {
  let h = Math.imul(Math.round(o.x * 10) | 0, 374761393) ^ Math.imul(Math.round(o.z * 10) | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const rnd = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  const [c, a] = o.kind === 'tree' ? [[52, 104, 50], 0.35] : o.kind === 'rock' ? [[140, 138, 132], 0.25]
    : o.r >= 5 ? [[150, 158, 170], 0.3] : [[170, 150, 130], 0.3];
  const f = 1 + (rnd - 0.5) * a;
  return srgb(c.map((v) => v * f));
}

// 종류별 InstancedMesh 하나. refill(x,z,far) 로 그 거리 안 장애물만 채운다(먼 곳은 숨김).
export function createObstacleLayer(world) {
  const geo = new THREE.CylinderGeometry(1, 1, 1, 6).translate(0, 0.5, 0); // 시안처럼 뾰족 위 육각 기둥
  const mat = new THREE.MeshLambertMaterial({ flatShading: true });
  const kinds = new Map();
  for (const o of world.obstacles) {
    if (!kinds.has(o.kind)) kinds.set(o.kind, []);
    kinds.get(o.kind).push(o);
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3();
  const layers = [...kinds.values()].map((list) => {
    const mats = new Float32Array(list.length * 16), cols = new Float32Array(list.length * 3);
    list.forEach((o, i) => {
      m4.compose(v.set(o.x, o.baseY, o.z), q, s.set(o.r, o.h, o.r)).toArray(mats, i * 16);
      obstacleColor(o).toArray(cols, i * 3);
    });
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3);
    mesh.frustumCulled = false;
    mesh.count = 0;
    return { list, mats, cols, mesh };
  });
  return {
    meshes: layers.map((l) => l.mesh),
    refill(x, z, far) {
      for (const { list, mats, cols, mesh } of layers) {
        const M = mesh.instanceMatrix.array, C = mesh.instanceColor.array;
        let n = 0;
        list.forEach((o, i) => {
          const dx = o.x - x, dz = o.z - z;
          if (dx * dx + dz * dz > far * far) return;
          M.set(mats.subarray(i * 16, i * 16 + 16), n * 16);
          C.set(cols.subarray(i * 3, i * 3 + 3), n * 3);
          n++;
        });
        mesh.count = n;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
      }
    },
    dispose() { geo.dispose(); mat.dispose(); layers.forEach((l) => l.mesh.dispose()); },
  };
}

// 카메라 자세(R10). 'third' = 조준 방향 뒤·위, 'first' = 포탑 위. yaw·pitch 는 aim 그대로.
export function cameraPose(mode, you, aim, heightAt) {
  const yaw = aim.yaw, pitch = aim.pitch;
  if (mode === 'first') return { x: you.x, y: you.y + EYE_UP, z: you.z, yaw, pitch };
  const c = Math.cos(pitch), dx = Math.sin(yaw) * c, dy = Math.sin(pitch), dz = -Math.cos(yaw) * c;
  const x = you.x - dx * THIRD_BACK, z = you.z - dz * THIRD_BACK;
  const y = Math.max(you.y + PIVOT_UP + THIRD_UP - dy * THIRD_BACK, heightAt(x, z) + CAM_CLEAR);
  return { x, y, z, yaw, pitch };
}

// 월드 점 -> 화면 픽셀(HUD 용). visible = 카메라 앞이고 화면 안.
export function projectWith(camera, w, h, x, z, y) {
  const p = new THREE.Vector3(x, y, z), front = p.clone().applyMatrix4(camera.matrixWorldInverse).z < 0;
  p.project(camera);
  return { sx: ((p.x + 1) / 2) * w, sy: ((1 - p.y) / 2) * h, visible: front && Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 };
}

// 지면 기울기: 앞뒤 5 m, 좌우 2.4 m 높이 차
function tiltAt(world, x, z, yaw) {
  const fx = Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = Math.sin(yaw), H = world.heightAt;
  return {
    pitch: Math.atan2(H(x + fx * 2.5, z + fz * 2.5) - H(x - fx * 2.5, z - fz * 2.5), 5),
    roll: Math.atan2(H(x + rx * 1.2, z + rz * 1.2) - H(x - rx * 1.2, z - rz * 1.2), 2.4),
  };
}

export function createRenderer(canvas, world) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  gl.setPixelRatio(Math.min(2, globalThis.devicePixelRatio || 1));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, VIEW.naked.fogNear, VIEW.naked.fogFar);
  // 시안 음영 0.45 + 0.55 * max(0, n.L) 를 흉내(Lambert 는 1/PI 를 곱함)
  scene.add(new THREE.AmbientLight(0xffffff, 0.35 * Math.PI));
  const sun = new THREE.DirectionalLight(0xffffff, 0.55 * Math.PI);
  sun.position.set(-0.4, 0.75, -0.55);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.3, VIEW.naked.far);
  camera.rotation.order = 'YXZ';

  const terrainMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const chunks = buildTerrainChunks(world);
  for (const c of chunks) {
    const m = new THREE.Mesh(c.geometry, terrainMat);
    m.matrixAutoUpdate = false;
    scene.add(m);
  }
  const obstacles = createObstacleLayer(world);
  obstacles.meshes.forEach((m) => scene.add(m));

  const tanks = new Map(); // id -> { model, marker, team }
  const shellGeo = new THREE.BoxGeometry(0.3, 0.3, 8), shellMat = new THREE.MeshBasicMaterial({ color: '#ffe9a0', fog: false });
  const shellPool = [], trails = [];
  const size = { w: 1, h: 1 };
  let mode = 'third', scoped = false, zoom = ZOOM_DEFAULT, filled = null;
  const now = () => (globalThis.performance ? performance.now() : Date.now()) / 1000;

  function applyView() {
    const v = scoped ? VIEW.scope : VIEW.naked;
    camera.fov = scoped ? scopeFov(zoom) : BASE_FOV;
    camera.far = v.far;
    camera.near = scoped || mode === 'first' ? 0.3 : 0.5;
    scene.fog.near = v.fogNear;
    scene.fog.far = v.fogFar;
    camera.updateProjectionMatrix();
    filled = null;
  }

  function tankFor(id, team) {
    let e = tanks.get(id);
    if (e && e.team !== team) { scene.remove(e.model); disposeTree(e.model); e = null; }
    if (!e) {
      const model = buildTankModel(team === 'A' ? 'us' : 'de', { team }), marker = buildTeamMarker(team);
      model.add(marker);
      scene.add(model);
      e = { model, marker, team };
      tanks.set(id, e);
    }
    return e;
  }

  function disposeTree(o) {
    o.traverse((n) => { if (n.geometry) n.geometry.dispose(); if (n.material) n.material.dispose(); });
  }

  return {
    setCamera(m) { mode = m === 'first' ? 'first' : 'third'; applyView(); },
    setScope(on, z = zoom) { scoped = !!on; zoom = z || ZOOM_DEFAULT; applyView(); },
    resize() {
      size.w = canvas.clientWidth || globalThis.innerWidth || 1;
      size.h = canvas.clientHeight || globalThis.innerHeight || 1;
      gl.setSize(size.w, size.h, false);
      camera.aspect = size.w / size.h;
      camera.updateProjectionMatrix();
    },
    // 스냅샷(protocol.snapshotFor) 과 내 조준(aim) 으로 한 장 그림. 내 포탑·포신은 aim 을 따름.
    update(snap, aim) {
      const you = snap.you, other = you.team === 'A' ? 'B' : 'A', view = scoped ? 'first' : mode;
      const me = { ...you, y: world.heightAt(you.x, you.z) };
      const cam = cameraPose(view, me, aim, world.heightAt);
      camera.position.set(cam.x, cam.y, cam.z);
      camera.rotation.set(cam.pitch, -cam.yaw, 0);
      camera.updateMatrixWorld();

      const list = [{ ...you, team: you.team, self: true }, ...(snap.allies || []).map((t) => ({ ...t, team: you.team })),
        ...(snap.enemies || []).map((t) => ({ ...t, team: other, alive: true }))];
      const seen = new Set();
      for (const t of list) {
        if (!t.self && t.alive === false) continue;
        const e = tankFor(t.id, t.team);
        seen.add(t.id);
        poseTank(e.model, {
          x: t.x, y: world.heightAt(t.x, t.z), z: t.z, yaw: t.yaw,
          turretYaw: t.self ? aim.yaw : t.turretYaw ?? t.yaw, pitch: t.self ? aim.pitch : t.pitch || 0,
        }, tiltAt(world, t.x, t.z, t.yaw));
        e.model.visible = !(t.self && view === 'first');
        const dead = t.alive === false;
        if (e.dead !== dead) { // 부서진 내 전차는 어둡게
          e.dead = dead;
          e.model.traverse((n) => { if (n.material && !n.material.isMeshBasicMaterial) n.material.color.setScalar(dead ? 0.3 : 1); });
        }
        const d = Math.hypot(t.x - cam.x, t.z - cam.z);
        e.marker.visible = !t.self && d > MARKER_M;
        e.marker.scale.setScalar(Math.max(1, d / (MARKER_M * (scoped ? zoom : 1)))); // 화면에서 비슷한 크기
      }
      for (const [id, e] of tanks) if (!seen.has(id)) e.model.visible = false;

      const shells = snap.shells || [];
      while (shellPool.length < shells.length) { const m = new THREE.Mesh(shellGeo, shellMat); scene.add(m); shellPool.push(m); }
      shellPool.forEach((m, i) => {
        const s = shells[i];
        m.visible = !!s;
        if (!s) return;
        m.position.set(s.x, s.y, s.z);
        m.lookAt(s.x + s.vx, s.y + s.vy, s.z + s.vz);
      });

      const t = now();
      for (let i = trails.length - 1; i >= 0; i--) {
        const a = (t - trails[i].born) / TRAIL_S;
        if (a >= 1) { scene.remove(trails[i].line); disposeTree(trails[i].line); trails.splice(i, 1); } else trails[i].line.material.opacity = 1 - a;
      }

      const v = scoped ? VIEW.scope : VIEW.naked;
      if (!filled || Math.hypot(cam.x - filled.x, cam.z - filled.z) > TILE_M) {
        obstacles.refill(cam.x, cam.z, v.obst);
        filled = { x: cam.x, z: cam.z };
      }
      gl.render(scene, camera);
    },
    // 포탄 궤적 한 토막(from -> to, 각 {x,y,z}). TRAIL_S 초 동안 옅어짐.
    addShellTrail(from, to) {
      const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(from.x, from.y, from.z), new THREE.Vector3(to.x, to.y, to.z)]);
      const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#fff3c4', transparent: true, fog: false }));
      scene.add(line);
      trails.push({ line, born: now() });
    },
    project(x, z, y) { return projectWith(camera, size.w, size.h, x, z, y); },
    dispose() {
      for (const e of tanks.values()) disposeTree(e.model);
      for (const tr of trails) disposeTree(tr.line);
      for (const c of chunks) c.geometry.dispose();
      terrainMat.dispose(); obstacles.dispose(); shellGeo.dispose(); shellMat.dispose();
      gl.dispose();
    },
    camera, scene,
  };
}
