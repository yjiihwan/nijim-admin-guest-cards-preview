// 손님 «센터 둘러보기» 3D (three.js) — 편집기(3/4)가 저장한 맵을 그대로 그린다. 빌드: tour3d.js
// 지도 (x, y)m → 3D (x, 0, y). 회전 r → rotation.y = -r. 기구 정면 -Z. 모형은 색 없음, 강조 색 1개(주=진하게, 보조=옅게).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { fitMachine } from './fit.js';

const WALL_H = 1.2, WALL_T = 0.15, OUT_T = 0.2, GAP = 5;
const ACC = 0xd4004e;

export async function mount(el, opt = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: !!opt.keep });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xf1f1f4);
  const persp = new THREE.PerspectiveCamera(38, 1, 0.1, 800);
  const ortho = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 800);
  let cam = persp, view = '3d';
  const ctl = new OrbitControls(persp, renderer.domElement);
  ctl.enableDamping = true; ctl.dampingFactor = 0.12; ctl.maxPolarAngle = Math.PI * 0.46; ctl.minDistance = 3; ctl.maxDistance = 200; ctl.screenSpacePanning = false;
  ctl.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9a9aa0, 1.3));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); scene.add(sun); scene.add(sun.target);
  const root = new THREE.Group(); scene.add(root);
  const loader = new GLTFLoader(); const cache = {};
  const M = {
    floor: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }),
    zone: new THREE.MeshStandardMaterial({ color: 0xebebef, roughness: 1 }),
    wall: new THREE.MeshStandardMaterial({ color: 0xc9cad0, roughness: 1 }),
    pillar: new THREE.MeshStandardMaterial({ color: 0x8e8f96, roughness: 1 }),
    stair: new THREE.MeshStandardMaterial({ color: 0xdcdde1, roughness: 1 }),
    base: new THREE.MeshStandardMaterial({ color: 0xa9abb2, roughness: 0.9 }),
    dim: new THREE.MeshStandardMaterial({ color: 0xd9dadf, roughness: 1, transparent: true, opacity: 0.45 }),
    main: new THREE.MeshStandardMaterial({ color: ACC, roughness: 0.75 }),
    sub: new THREE.MeshStandardMaterial({ color: 0xf08fb2, roughness: 0.85 }),
    pick: new THREE.MeshStandardMaterial({ color: ACC, roughness: 0.6, emissive: 0x3a0016 }),
    edge: new THREE.LineBasicMaterial({ color: 0x6d6e75 }),
  };
  let W = 1, H = 1;
  const size = () => { W = el.clientWidth || 1; H = el.clientHeight || 1; renderer.setSize(W, H, false); persp.aspect = W / H; persp.updateProjectionMatrix(); orthoFrame(); };
  new ResizeObserver(() => { size(); dirty(); }).observe(el);

  // 그리기: 움직일 때만(배터리) — 손가락이 닿아 있거나 관성이 남은 동안은 매 프레임
  let need = 2, alive = true; const listeners = new Set();
  const dirty = () => { need = Math.max(need, 2); };
  const fps = { frames: 0, t0: 0, samples: [] };
  ctl.addEventListener('change', () => { dirty(); listeners.forEach((f) => f('change')); });
  ctl.addEventListener('start', () => listeners.forEach((f) => f('start')));
  ctl.addEventListener('end', () => listeners.forEach((f) => f('end')));
  // 느린 기기: 연속으로 그리는 동안 한 장이 평균 30ms(초당 33장)보다 오래 걸리면 그림자 끄기 → 화면 배율 1 로 낮춘다
  const Q = { level: 0, dts: [], last: 0 };
  function tick(t) {
    if (Q.last && t - Q.last < 250) { Q.dts.push(t - Q.last); if (Q.dts.length > 40) Q.dts.shift(); }
    Q.last = t;
    if (Q.dts.length >= 30 && Q.level < 2) {
      const avg = Q.dts.reduce((a, b) => a + b, 0) / Q.dts.length;
      if (avg > 30) { Q.level++; Q.dts = []; if (Q.level === 1) { renderer.shadowMap.enabled = false; scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); } else { renderer.setPixelRatio(1); size(); } }
    }
  }
  (function loop(t) {
    if (!alive) return; requestAnimationFrame(loop);
    const moved = ctl.update();
    if (moved) need = Math.max(need, 1);
    if (need > 0 || opt.always) { renderer.render(scene, cam); need--; fps.frames++; tick(t); } else Q.last = 0;
  })();

  const getModel = (c) => (cache[c] = cache[c] || loader.loadAsync(`${opt.base || 'models/'}${c}.glb`).then((g) => g.scene));
  const box = (w, h, d, mat, x, y, z, ry = 0, par = root) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; par.add(m); return m; };
  function inPoly([x, y], P) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; }
  function wallRun(par, a, b, t, doors, outN) {
    const vx = b[0] - a[0], vy = b[1] - a[1], L = Math.hypot(vx, vy); if (L < 1e-6) return;
    const ux = vx / L, uy = vy / L, cuts = [];
    for (const d of doors) { const px = d.x - a[0], py = d.y - a[1], al = px * ux + py * uy, off = Math.abs(px * -uy + py * ux); if (off < 0.05 && al > -0.01 && al < L + 0.01) cuts.push([al - d.w / 2, al + d.w / 2]); }
    cuts.sort((p, q) => p[0] - q[0]); let s = 0; const parts = [];
    for (const [c0, c1] of cuts) { if (c0 > s) parts.push([s, c0]); s = Math.max(s, c1); } if (s < L) parts.push([s, L]);
    const ang = Math.atan2(vy, vx);
    for (const [p0, p1] of parts) { const len = p1 - p0; if (len < 0.02) continue; const mid = (p0 + p1) / 2; let cx = a[0] + ux * mid, cy = a[1] + uy * mid; if (outN) { cx += outN[0] * t / 2; cy += outN[1] * t / 2; } box(len + (outN ? t : 0), WALL_H, t, M.wall, cx, WALL_H / 2, cy, -ang, par); }
  }

  let floors = [], items = [], bounds = null, seq = 0, curFloor = 'all', want = 0, got = 0;   // want·got = 모형이 있어야 할 기구 수·실제로 받은 수
  const byId = new Map();
  function clear() { root.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); root.clear(); items = []; byId.clear(); floors = []; }

  async function load(map, TYPES, NT = new Set()) {
    const my = ++seq; clear(); want = got = 0;
    let ox = 0;
    for (const f of map.floors) {
      const g = new THREE.Group(); root.add(g);
      const O = f.outline, xs = O.map((p) => p[0]), ys = O.map((p) => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const shape = new THREE.Shape(O.map(([x, y]) => new THREE.Vector2(x, -y)));
      const fl = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: false }), M.floor);
      fl.rotation.x = -Math.PI / 2; fl.position.y = -0.06; fl.receiveShadow = true; g.add(fl);
      for (const z of f.zones) { const m = new THREE.Mesh(new THREE.PlaneGeometry(z.w, z.h), M.zone); m.rotation.x = -Math.PI / 2; m.position.set(z.x + z.w / 2, 0.003, z.y + z.h / 2); m.receiveShadow = true; g.add(m); }
      O.forEach((p, i) => { const q = O[(i + 1) % O.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L; let n = [-uy, ux]; if (inPoly([(p[0] + q[0]) / 2 + n[0] * 0.1, (p[1] + q[1]) / 2 + n[1] * 0.1], O)) n = [uy, -ux]; wallRun(g, p, q, OUT_T, f.doors, n); });
      for (const w of f.walls) wallRun(g, [w.x1, w.y1], [w.x2, w.y2], WALL_T, f.doors, null);
      for (const p of f.pillars) box(p.w, WALL_H * 1.6, p.d, M.pillar, p.x, WALL_H * 0.8, p.y, 0, g);
      for (const s of f.stairs) {
        const n = Math.max(3, Math.round(s.d / 0.3)), a = (-s.r * Math.PI) / 180, sg = new THREE.Group();
        for (let i = 0; i < n; i++) { const h = ((i + 1) / n) * WALL_H, m = new THREE.Mesh(new THREE.BoxGeometry(s.w, h, s.d / n), M.stair); m.position.set(0, h / 2, s.d / 2 - (s.d / n) * (i + 0.5)); m.castShadow = m.receiveShadow = true; sg.add(m); }
        sg.position.set(s.x, 0, s.y); sg.rotation.y = a; g.add(sg);
      }
      const objs = await Promise.all(f.items.map(async (it) => {
        const Wm = it.W / 1000, Dm = it.D / 1000, Hm = it.H / 1000, t = TYPES[it.t], tpl = !!(t && t.tpl && !NT.has(it.ref)); let obj = null;
        if (tpl) { want++; try { obj = (await getModel(it.t)).clone(true); got++; obj.traverse((m) => { if (m.isMesh) { m.geometry = m.geometry.clone(); m.castShadow = true; m.receiveShadow = true; } }); fitMachine(obj, Wm, Dm, Hm); } catch (e) { obj = null; } }
        if (!obj) { obj = new THREE.Group(); const gg = new THREE.BoxGeometry(Wm, Hm, Dm), m = new THREE.Mesh(gg, M.base); m.position.y = Hm / 2; m.castShadow = true; obj.add(m); const e = new THREE.LineSegments(new THREE.EdgesGeometry(gg), M.edge); e.position.y = Hm / 2; obj.add(e); }
        obj.position.set(it.x, 0, it.y); obj.rotation.y = (-it.r * Math.PI) / 180;
        if (it.fl && tpl) obj.scale.x = -1;   // 무게추 덮개가 반대쪽인 기구: 좌우만 뒤집음
        obj.userData.itemId = it.id;
        const meshes = []; obj.traverse((m) => { if (m.isMesh) { m.material = M.base; m.userData.itemId = it.id; meshes.push(m); } });
        return { obj, meshes, it };
      }));
      if (my !== seq) return;
      for (const o of objs) { g.add(o.obj); const rec = { ...o, floor: f.id, group: g }; items.push(rec); byId.set(o.it.id, rec); }
      g.userData = { id: f.id, name: f.name, x0, x1, y0, y1, w: x1 - x0, d: y1 - y0, outline: O };
      floors.push(g);
    }
    setFloor(curFloor === 'all' || floors.some((g) => g.userData.id === curFloor) ? curFloor : 'all', true);
    return { items: items.length, want, got };
  }

  // 층: «전체»는 층을 옆으로 나란히 (위층이 아래층을 가리지 않게)
  function setFloor(id, refit = true) {
    curFloor = id; let acc = 0, neg = -GAP, first = true;
    // 3D 세로 화면: 층을 앞뒤로(위층이 화면 위쪽), 그 밖(가로 화면·위에서 보기): 옆으로 — 위층이 아래층을 가리지 않게
    const along = view !== 'top' && H > W * 1.05 ? 'z' : 'x';
    for (const g of floors) {
      const on = id === 'all' || g.userData.id === id, u = g.userData; g.visible = on;
      g.position.set(-u.x0, 0, -u.y0);
      if (on && id === 'all') {
        if (along === 'x') { g.position.x = acc - u.x0; acc += u.w + GAP; }
        else if (first) { first = false; }
        else { g.position.z = neg - u.d - u.y0; neg -= u.d + GAP; }
      }
    }
    root.updateMatrixWorld(true);
    const b = new THREE.Box3(); let any = false;
    for (const g of floors) if (g.visible) { const u = g.userData; b.expandByPoint(new THREE.Vector3(g.position.x + u.x0, 0, g.position.z + u.y0)); b.expandByPoint(new THREE.Vector3(g.position.x + u.x1, 1.3, g.position.z + u.y1)); any = true; }
    bounds = any ? b : null;
    if (bounds) {
      const c = bounds.getCenter(new THREE.Vector3()), S = Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z);
      sun.position.set(c.x - S * 0.4, S * 1.2, c.z + S * 0.6); sun.target.position.set(c.x, 0, c.z);
      const sc = sun.shadow.camera; sc.left = -S; sc.right = S; sc.top = S; sc.bottom = -S; sc.far = S * 4; sc.updateProjectionMatrix();
    }
    if (refit) fit();
    dirty();
  }

  // 위에서 보기: 세로 화면이면 긴 변이 세로로 오게 돌려서 크게
  let topRot = 0;
  function orthoFrame(zoomKeep) {
    if (!bounds) return;
    const bw = bounds.max.x - bounds.min.x, bd = bounds.max.z - bounds.min.z;
    const [sw, sh] = topRot ? [bd, bw] : [bw, bd];
    const pad = opt.pad || { t: 60, b: 120, l: 12, r: 12 };
    const aw = Math.max(50, W - pad.l - pad.r), ah = Math.max(50, H - pad.t - pad.b);
    const s = Math.min(aw / sw, ah / sh); // px per m
    ortho.left = -W / 2 / s; ortho.right = W / 2 / s; ortho.top = H / 2 / s; ortho.bottom = -H / 2 / s;
    ortho.userData.s = s; ortho.userData.off = [(pad.l - pad.r) / 2 / s, (pad.t - pad.b) / 2 / s];
    ortho.updateProjectionMatrix();
  }
  function fit() {
    if (!bounds) return; size();
    const c = bounds.getCenter(new THREE.Vector3()); c.y = 0;
    if (view === 'top') {
      topRot = H > W * 1.05 && (bounds.max.x - bounds.min.x) > (bounds.max.z - bounds.min.z) * 1.1 ? 1 : 0;
      orthoFrame(); ortho.zoom = 1; ortho.updateProjectionMatrix();
      const [ox, oy] = ortho.userData.off;
      ortho.up.set(topRot ? -1 : 0, 0, topRot ? 0 : -1);
      // 화면 아래 칩 자리만큼 지도를 위로 — 화면 좌표 이동을 월드로
      const right = topRot ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(1, 0, 0), upv = topRot ? new THREE.Vector3(-1, 0, 0) : new THREE.Vector3(0, 0, -1);
      const tgt = c.clone().addScaledVector(right, -ox).addScaledVector(upv, oy);
      ortho.position.set(tgt.x, 100, tgt.z); ortho.lookAt(tgt); ctl.target.copy(tgt); ortho.updateMatrixWorld();
    } else {
      // 세로 화면에서 가로로 긴 바닥은 옆에서 보아 긴 변이 화면 안쪽(깊이)으로 가게 → 더 크게 보임
      const bw = bounds.max.x - bounds.min.x, bd = bounds.max.z - bounds.min.z, side = H > W * 1.05 && bw > bd * 1.1;
      const dir = (side ? new THREE.Vector3(1, 0.9, 0.2) : new THREE.Vector3(-0.2, 0.9, 1)).normalize(), corners = [];
      for (const x of [bounds.min.x, bounds.max.x]) for (const z of [bounds.min.z, bounds.max.z]) for (const y of [0, 1.3]) corners.push(new THREE.Vector3(x, y, z));
      const S = Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z); let dist = S * 0.25;
      const lim = opt.fitLimit || [0.92, 0.7];
      for (let k = 0; k < 60; k++) { persp.position.copy(c).addScaledVector(dir, dist); persp.lookAt(c); persp.updateMatrixWorld(); if (corners.every((p) => { const v = p.clone().project(persp); return Math.abs(v.x) <= lim[0] && Math.abs(v.y) <= lim[1]; })) break; dist *= 1.04; }
      // 화면 가운데로 옮긴 뒤 다시 꽉 차게
      const fwd = new THREE.Vector3(-dir.x, 0, -dir.z).normalize();
      for (let k = 0; k < 4; k++) {
        persp.position.copy(c).addScaledVector(dir, dist); persp.lookAt(c); persp.updateMatrixWorld();
        let mn = 9, mx = -9; for (const p of corners) { const y = p.clone().project(persp).y; mn = Math.min(mn, y); mx = Math.max(mx, y); }
        c.addScaledVector(fwd, ((mn + mx) / 2) * dist * 0.45);
        for (let j = 0; j < 30; j++) { const d2 = dist * 0.97; persp.position.copy(c).addScaledVector(dir, d2); persp.lookAt(c); persp.updateMatrixWorld(); if (!corners.every((p) => { const q = p.clone().project(persp); return Math.abs(q.x) <= lim[0] && Math.abs(q.y) <= lim[1]; })) break; dist = d2; }
      }
      const fits = () => { persp.position.copy(c).addScaledVector(dir, dist); persp.lookAt(c); persp.updateMatrixWorld(); return corners.every((p) => { const q = p.clone().project(persp); return Math.abs(q.x) <= lim[0] && Math.abs(q.y) <= lim[1]; }); };
      for (let j = 0; j < 40 && !fits(); j++) dist *= 1.03;
      ctl.target.copy(c); ctl.maxDistance = Math.max(60, dist * 1.8);
    }
    ctl.update(); dirty();
  }
  function setView(v) {
    view = v;
    if (v === 'top') { cam = ortho; ctl.object = ortho; ctl.enableRotate = false; ctl.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN }; ctl.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }; ctl.screenSpacePanning = true; ctl.minZoom = 0.6; ctl.maxZoom = 8; sun.castShadow = false; }
    else { cam = persp; ctl.object = persp; ctl.enableRotate = true; ctl.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }; ctl.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }; ctl.screenSpacePanning = false; sun.castShadow = true; }
    setFloor(curFloor);
  }

  // 강조: levels = Map(itemId → 'main'|'sub'), null 이면 모두 기본색
  let levels = null, picked = null;
  function paint() {
    for (const r of items) {
      const lv = r.it.id === picked ? 'pick' : levels ? levels.get(r.it.id) || 'dim' : 'base';
      const mat = M[lv]; for (const m of r.meshes) { m.material = mat; m.castShadow = lv !== 'dim'; }
      r.state = lv;
    }
    dirty();
  }
  function highlight(lv) { levels = lv; paint(); }
  function select(id) { picked = id; paint(); }

  // 누르기 → 기구 고르기 (끌기와 구분)
  const ray = new THREE.Raycaster(), pt = new THREE.Vector2(); let down = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now(), n: (down && down.n || 0) + 1 }; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8 || performance.now() - down.t > 500) { down = null; return; }
    down = null;
    const r = renderer.domElement.getBoundingClientRect(); pt.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(pt, cam);
    const vis = items.filter((x) => x.group.visible).flatMap((x) => x.meshes);
    const hit = ray.intersectObjects(vis, false)[0];
    listeners.forEach((f) => f('pick', hit ? hit.object.userData.itemId : null, { x: e.clientX - r.left, y: e.clientY - r.top }));
  });

  // 화면 좌표: 기구 겉상자(바닥 기준) 네 귀퉁이 → 화면 상자
  const v = new THREE.Vector3();
  function screenOf(id) {
    const r = byId.get(id); if (!r || !r.group.visible) return null;
    const it = r.it, a = (it.r * Math.PI) / 180, w = it.W / 2000, d = it.D / 2000, gx = r.group.position.x, gz = r.group.position.z;
    const P = [[-w, -d], [w, -d], [w, d], [-w, d]].map(([px, py]) => { v.set(gx + it.x + px * Math.cos(a) - py * Math.sin(a), view === 'top' ? it.H / 1000 : 0, gz + it.y + px * Math.sin(a) + py * Math.cos(a)).project(cam); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; });
    const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
    v.set(gx + it.x, it.H / 1000, gz + it.y).project(cam);
    return { bb: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], c: [(xs[0] + xs[1] + xs[2] + xs[3]) / 4, (ys[0] + ys[1] + ys[2] + ys[3]) / 4], top: [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H] };
  }
  function floorLabelPos() {
    return floors.filter((g) => g.visible).map((g) => {
      const u = g.userData, P = [[u.x0, u.y0], [u.x1, u.y0], [u.x1, u.y1], [u.x0, u.y1]].map(([x, y]) => { v.set(g.position.x + x, 0, g.position.z + y).project(cam); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; });
      const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
      return { id: u.id, name: u.name, bb: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
    });
  }
  // 시험용: 지정한 시간 동안 자동으로 돌리며 프레임 수를 잰다
  async function bench(ms = 5000, kind = 'rotate') {
    const t0 = performance.now(); let n = 0, worst = 0, last = t0; const sph = new THREE.Spherical();
    await new Promise((res) => {
      (function step() {
        const t = performance.now(); worst = Math.max(worst, t - last); last = t; n++;
        if (kind === 'rotate') { const off = persp.position.clone().sub(ctl.target); sph.setFromVector3(off); sph.theta += 0.02; off.setFromSpherical(sph); persp.position.copy(ctl.target).add(off); persp.lookAt(ctl.target); }
        else { const k = Math.sin((t - t0) / 600) * 0.01; persp.position.lerp(ctl.target, k); }
        renderer.render(scene, cam); tick(t);
        if (t - t0 < ms) requestAnimationFrame(step); else res();
      })();
    });
    const dt = performance.now() - t0; return { fps: +(n / (dt / 1000)).toFixed(1), frames: n, worstMs: +worst.toFixed(1) };
  }
  // 고른 기구가 카드 판에 가려지면 지도를 옮겨 보이는 칸 가운데로 (free = 가려지지 않은 화면 상자 [x0,y0,x1,y1])
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), rc = new THREE.Raycaster();
  function groundAt(sx, sy) { rc.setFromCamera(new THREE.Vector2((sx / W) * 2 - 1, -(sy / H) * 2 + 1), cam); const p = new THREE.Vector3(); return rc.ray.intersectPlane(plane, p) ? p : null; }
  function keepVisible(id, free) {
    const s = screenOf(id); if (!s) return false;
    const [x0, y0, x1, y1] = free, m = 24;
    if (s.c[0] > x0 + m && s.c[0] < x1 - m && s.c[1] > y0 + m && s.c[1] < y1 - m) return false;
    const a = groundAt(s.c[0], s.c[1]), b = groundAt((x0 + x1) / 2, (y0 + y1) / 2); if (!a || !b) return false;
    const d = a.sub(b); d.y = 0; cam.position.add(d); ctl.target.add(d); cam.updateMatrixWorld(); ctl.update(); dirty(); listeners.forEach((f) => f('change'));
    return true;
  }
  function stats() { return { items: items.length, visible: items.filter((x) => x.group.visible).length, byState: items.reduce((a, x) => { if (x.group.visible) a[x.state || 'base'] = (a[x.state || 'base'] || 0) + 1; return a; }, {}), view, floor: curFloor, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, quality: Q.level, pixelRatio: renderer.getPixelRatio(), shadows: renderer.shadowMap.enabled }; }
  function zoomBy(k) { if (view === 'top') { ortho.zoom = Math.min(8, Math.max(0.6, ortho.zoom * k)); ortho.updateProjectionMatrix(); } else { const off = persp.position.clone().sub(ctl.target).multiplyScalar(1 / k); if (off.length() > ctl.minDistance && off.length() < ctl.maxDistance) persp.position.copy(ctl.target).add(off); } ctl.update(); dirty(); listeners.forEach((f) => f('change')); }
  size();
  const api = { keepVisible, load, setFloor, setView, highlight, select, screenOf, floorLabelPos, bench, stats, fit, zoomBy, on: (f) => listeners.add(f), redraw: dirty, ids: () => items.filter((x) => x.group.visible).map((x) => x.it.id), view: () => view, renderer, dispose() { alive = false; clear(); renderer.dispose(); el.innerHTML = ''; } };
  window.__tour3d = { api, scene, ctl, get cam() { return cam; }, renderer, items: () => items };
  return api;
}
