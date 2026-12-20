// 센터 맵 3D 미리보기 (three.js) — 빌드: cm3d.js 로 묶음(외부 주소 없이 동작)
// 지도 좌표 (x, y)m → 3D (x, 0, y). 지도 회전 r(화면 시계 방향) → rotation.y = -r.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { fitMachine } from './fit.js';

const WALL_H = 1.2;   // 지도는 «축약»: 벽은 허리 높이로 잘라 안이 보이게
const WALL_T = 0.15;
const OUT_T = 0.2;

export async function mount(el, opt = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xededf0);
  const cam = new THREE.PerspectiveCamera(38, 1, 0.1, 600);
  const ctl = new OrbitControls(cam, renderer.domElement);
  ctl.enableDamping = true; ctl.maxPolarAngle = Math.PI * 0.47; ctl.minDistance = 2; ctl.maxDistance = 160; ctl.screenSpacePanning = true;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9a9aa0, 1.25));
  const sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.position.set(-8, 18, 10); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); scene.add(sun); scene.add(sun.target);
  const root = new THREE.Group(); scene.add(root);
  const loader = new GLTFLoader(); const cache = {};
  const M = {
    floor: new THREE.MeshStandardMaterial({ color: 0xf8f8f9, roughness: 1 }),
    zone: new THREE.MeshStandardMaterial({ color: 0xe6e6ea, roughness: 1 }),
    wall: new THREE.MeshStandardMaterial({ color: 0xc4c5cb, roughness: 1 }),
    pillar: new THREE.MeshStandardMaterial({ color: 0x8e8f96, roughness: 1 }),
    stair: new THREE.MeshStandardMaterial({ color: 0xd9dade, roughness: 1 }),
    box: new THREE.MeshStandardMaterial({ color: 0x9a9da2, roughness: 1 }),
    edge: new THREE.LineBasicMaterial({ color: 0x6d6e75 }),
  };
  const size = () => { const w = el.clientWidth || 1, h = el.clientHeight || 1; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
  new ResizeObserver(size).observe(el); size();
  let alive = true;
  (function loop() { if (!alive) return; requestAnimationFrame(loop); if (el.hidden) return; ctl.update(); renderer.render(scene, cam); })();

  const getModel = (c) => (cache[c] = cache[c] || loader.loadAsync(`${opt.base || 'models/'}${c}.glb`).then((g) => g.scene));
  function clear() {
    root.traverse((o) => { if (o.isMesh || o.isLineSegments) { if (o.userData.own) o.geometry.dispose(); } });
    root.clear();
  }
  const box = (w, h, d, mat, x, y, z, ry = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true; m.userData.own = true; root.add(m); return m;
  };
  // 문 자리를 비우고 벽 조각을 세운다
  function wallRun(a, b, t, doors, outwardN) {
    const vx = b[0] - a[0], vy = b[1] - a[1], L = Math.hypot(vx, vy); if (L < 1e-6) return;
    const ux = vx / L, uy = vy / L, cuts = [];
    for (const d of doors) {
      const px = d.x - a[0], py = d.y - a[1], along = px * ux + py * uy, off = Math.abs(px * -uy + py * ux);
      if (off < 0.05 && along > -0.01 && along < L + 0.01) cuts.push([along - d.w / 2, along + d.w / 2]);
    }
    cuts.sort((p, q) => p[0] - q[0]);
    let s = 0; const parts = [];
    for (const [c0, c1] of cuts) { if (c0 > s) parts.push([s, c0]); s = Math.max(s, c1); }
    if (s < L) parts.push([s, L]);
    const ang = Math.atan2(vy, vx);
    for (const [p0, p1] of parts) {
      const len = p1 - p0 + (outwardN ? 0 : 0); if (len < 0.02) continue;
      const mid = (p0 + p1) / 2; let cx = a[0] + ux * mid, cy = a[1] + uy * mid;
      if (outwardN) { cx += outwardN[0] * t / 2; cy += outwardN[1] * t / 2; }
      box(len + (outwardN ? t : 0), WALL_H, t, M.wall, cx, WALL_H / 2, cy, -ang);
    }
  }
  function inPoly([x, y], P) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; }

  let seq = 0;
  async function show(f, TYPES, NT = new Set()) {
    const my = ++seq; clear();
    const O = f.outline, xs = O.map((p) => p[0]), ys = O.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const shape = new THREE.Shape(O.map(([x, y]) => new THREE.Vector2(x, -y)));
    const fl = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: false }), M.floor);
    fl.rotation.x = -Math.PI / 2; fl.position.y = -0.06; fl.receiveShadow = true; fl.userData.own = true; root.add(fl);
    for (const z of f.zones) { const m = new THREE.Mesh(new THREE.PlaneGeometry(z.w, z.h), M.zone); m.rotation.x = -Math.PI / 2; m.position.set(z.x + z.w / 2, 0.002, z.y + z.h / 2); m.receiveShadow = true; m.userData.own = true; root.add(m); }
    O.forEach((p, i) => {
      const q = O[(i + 1) % O.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L;
      let n = [-uy, ux]; if (inPoly([(p[0] + q[0]) / 2 + n[0] * 0.1, (p[1] + q[1]) / 2 + n[1] * 0.1], O)) n = [uy, -ux];
      wallRun(p, q, OUT_T, f.doors, n);
    });
    for (const w of f.walls) wallRun([w.x1, w.y1], [w.x2, w.y2], WALL_T, f.doors, null);
    for (const p of f.pillars) box(p.w, WALL_H * 1.6, p.d, M.pillar, p.x, WALL_H * 0.8, p.y);
    for (const s of f.stairs) {
      const n = Math.max(3, Math.round(s.d / 0.3)), a = (-s.r * Math.PI) / 180, g = new THREE.Group();
      for (let i = 0; i < n; i++) { const h = ((i + 1) / n) * WALL_H, m = new THREE.Mesh(new THREE.BoxGeometry(s.w, h, s.d / n), M.stair); m.position.set(0, h / 2, s.d / 2 - (s.d / n) * (i + 0.5)); m.castShadow = m.receiveShadow = true; m.userData.own = true; g.add(m); }
      g.position.set(s.x, 0, s.y); g.rotation.y = a; root.add(g);
    }
    const jobs = f.items.map(async (it) => {
      const W = it.W / 1000, D = it.D / 1000, H = it.H / 1000, t = TYPES[it.t];
      let obj;
      if (t && t.tpl && !NT.has(it.ref)) {
        try {
          const src = await getModel(it.t);
          obj = src.clone(true);
          obj.traverse((m) => { if (m.isMesh) { m.geometry = m.geometry.clone(); m.userData = {}; m.userData.own = true; m.castShadow = true; m.receiveShadow = true; } });
          fitMachine(obj, W, D, H);
        } catch (e) { obj = null; }
      }
      if (!obj) {
        obj = new THREE.Group();
        const g = new THREE.BoxGeometry(W, H, D), m = new THREE.Mesh(g, M.box); m.position.y = H / 2; m.castShadow = true; m.userData.own = true; obj.add(m);
        const e = new THREE.LineSegments(new THREE.EdgesGeometry(g), M.edge); e.position.y = H / 2; e.userData.own = true; obj.add(e);
        obj.userData.box = true;
      }
      obj.position.set(it.x, 0, it.y); obj.rotation.y = (-it.r * Math.PI) / 180; obj.userData.itemId = it.id;
      if (it.fl && !obj.userData.box) obj.scale.x = -1;   // 무게추 덮개가 반대쪽인 기구: 좌우만 뒤집음
      return obj;
    });
    const objs = await Promise.all(jobs);
    if (my !== seq) return;
    for (const o of objs) root.add(o);
    const cx = (x0 + x1) / 2, cz = (y0 + y1) / 2, S = Math.max(x1 - x0, y1 - y0);
    sun.position.set(cx - S * 0.4, S * 1.2, cz + S * 0.6); sun.target.position.set(cx, 0, cz);
    const sc = sun.shadow.camera; sc.left = -S; sc.right = S; sc.top = S; sc.bottom = -S; sc.far = S * 4; sc.updateProjectionMatrix();
    size();
    // 세로로 긴 휴대폰 화면에서도 바닥 네 귀퉁이가 다 들어오도록 카메라를 뒤로 뺀다
    const dir = new THREE.Vector3(-0.25, 0.95, 0.95).normalize(), corners = [];
    for (const x of [x0, x1]) for (const z of [y0, y1]) for (const y of [0, 1.3]) corners.push(new THREE.Vector3(x, y, z));
    let dist = S * 1.37;
    ctl.target.set(cx, 0, cz);
    for (let k = 0; k < 40; k++) {
      cam.position.set(cx + dir.x * dist, dir.y * dist, cz + dir.z * dist); cam.lookAt(cx, 0, cz); cam.updateMatrixWorld();
      if (corners.every((c) => { const v = c.clone().project(cam); return Math.abs(v.x) <= 0.9 && Math.abs(v.y) <= 0.9; })) break;
      dist *= 1.08;
    }
    ctl.maxDistance = Math.max(160, dist * 1.6); ctl.update();
    return { items: objs.length, boxes: objs.filter((o) => o.userData.box).length };
  }
  // 시험용: 3D 기구 겉상자 치수(m) — 사전 치수와 맞는지 잰다
  function measure() {
    const out = [];
    root.children.forEach((o) => { if (!o.userData.itemId) return; const r = o.rotation.y; o.rotation.y = 0; o.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(o); o.rotation.y = r; o.updateMatrixWorld(true); out.push({ id: o.userData.itemId, W: b.max.x - b.min.x, H: b.max.y - b.min.y, D: b.max.z - b.min.z }); });
    return out;
  }
  function dispose() { alive = false; clear(); renderer.dispose(); el.innerHTML = ''; }
  window.__cm3d = { scene, cam, ctl, renderer, measure };
  return { show, dispose, measure };
}
