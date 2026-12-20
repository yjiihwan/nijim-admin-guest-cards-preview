// 니짐내짐 센터 맵 편집기 — 의존성 없음(3D 미리보기만 cm3d.js 를 필요할 때 불러옴)
// 단위: 지도 좌표는 m(소수 3자리), 기구 치수는 사전 그대로 mm. 지도 x→오른쪽, y→아래. 기구 회전 r(도)은 화면 시계 방향.
// 기구 정면(-Z)은 r=0 일 때 화면 위쪽.
const CFG = Object.assign({ mode: 'local', center: 'preview', centerName: '', back: '', base: '', assets: '' }, window.CM_CONFIG || {});
const A = CFG.assets || '';
const $ = (id) => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const PY = 3.305785;          // 1평 = 3.305785㎡
const GRID = 0.5;             // 벽·바닥 모양이 붙는 칸(m)
const ISNAP = 0.05;           // 기구 위치 단위(m)
const WALL_T = 0.15;          // 안쪽 벽 두께(m)
const EPS = 0.002;            // 맞닿음은 겹침 아님(2mm)
const r3 = (v) => Math.round(v * 1000) / 1000;
const snapTo = (v, g) => r3(Math.round(v / g) * g);
const uid = (p) => p + Math.random().toString(36).slice(2, 9);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtM = (mm) => (mm / 1000).toFixed(2).replace(/0$/, '').replace(/\.0$/, '');

// ---------- 사전 ----------
let TYPES = {}, TYPE_LIST = [], DICT = [], DICT_BY = {}, NT = new Set(), OK = new Set();
function rowObj(r) { return { id: r[0], b: r[1], l: r[2], m: r[3], t: r[4], W: r[5], D: r[6], H: r[7], est: r[8], old: r[9] }; }
async function loadDict() {
  const [t, d] = await Promise.all([store.types(), store.dict()]);
  TYPE_LIST = t.types; TYPES = Object.fromEntries(TYPE_LIST.map((x) => [x.c, x]));
  // 사전 줄 단위: nt = 맞는 3D 틀이 없어 상자로 그림 / ok = 출처로 확인된 치수(기본 틀과 크기 차이가 커도 «종류 확인» 알림 안 띄움)
  NT = new Set(t.nt || []); OK = new Set(t.ok || []);
  DICT = d.rows.map(rowObj); DICT_BY = Object.fromEntries(DICT.map((x) => [x.id, x]));
  for (const x of DICT) { const ty = TYPES[x.t]; if (ty) ty.cnt = (ty.cnt || 0) + (x.b === '기타' ? 0 : 1); }
}
const typeName = (c) => (TYPES[c] ? TYPES[c].n : c);
const thumbOf = (c) => (TYPES[c] && TYPES[c].tpl ? `${A}thumbs/${c}.png` : '');
const topOf = (c, ref) => (TYPES[c] && TYPES[c].tpl && !NT.has(ref) ? `${A}top/${c}.png` : '');
const canFlip = (c, ref) => !!(TYPES[c] && TYPES[c].tpl && TYPES[c].mir && !NT.has(ref));
// 3D 모형은 기본 치수의 0.85~1.2배에서 모양이 맞게 늘어남(FIT_RULES). 밖이면 안내 — 0.6~1.6배도 넘으면 «종류 확인»
function sizeGap(x) {
  const t = TYPES[x.t], ref = x.ref || x.id; if (!t || !t.tpl || !t.bW || NT.has(ref)) return null;
  const ax = [['가로', x.W / t.bW], ['세로', x.D / t.bD], ['높이', x.H / t.bH]];
  const out = ax.filter(([, k]) => k < 0.85 || k > 1.2); if (!out.length) return null;
  const [n, k] = out.reduce((a, b) => (Math.abs(Math.log(b[1])) > Math.abs(Math.log(a[1])) ? b : a));
  return { far: !OK.has(ref) && ax.some(([, v]) => v < 0.6 || v > 1.6), txt: `${n}\u00a0${k.toFixed(1).replace(/\.0$/, '')}배` };
}
function gapToast(x) { const g = sizeGap(x); if (g && g.far) toast(`기본 3D 모형보다 ${g.txt}예요. 다른 종류가 아닌지 확인해 주세요.`); }
function specOf(row) { return { ref: row.id, t: row.t, b: row.b, m: row.b === '기타' ? '' : row.m, W: row.W, D: row.D, H: row.H }; }
function otherSpec(c) { return DICT_BY['X-' + c] ? specOf(DICT_BY['X-' + c]) : null; }

// ---------- 저장소 ----------
const LS = (k) => `cm:${CFG.center}:${k}`;
const store = CFG.mode === 'api' ? {
  async req(path, opt = {}) {
    const r = await fetch(CFG.base + path, { ...opt, headers: { 'x-req': '1', ...(opt.body ? { 'content-type': 'application/json' } : {}) }, credentials: 'same-origin' });
    if (r.status === 401) { location.href = CFG.login || '/admin'; throw new Error('로그인 필요'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || '저장 실패');
    return j;
  },
  types() { return this.req('/api/c/centermap/types'); },
  dict() { return this.req('/api/c/centermap/dict'); },
  async load() { const j = await this.req('/api/c/centermap'); return { draft: j.draft, pub: j.published, name: j.center }; },
  save(map) { return this.req('/api/c/centermap', { method: 'PUT', body: JSON.stringify({ draft: map }) }); },
  publish(map) { return this.req('/api/c/centermap/publish', { method: 'POST', body: JSON.stringify({ draft: map }) }); },
  async machines() { return (await this.req('/api/c/centermap/machines')).items; },
} : {
  types() { return fetch(`${A}data/types.json`).then((r) => r.json()); },
  dict() { return fetch(`${A}data/dict.json`).then((r) => r.json()); },
  async load() {
    const g = (k) => { try { return JSON.parse(localStorage.getItem(LS(k)) || 'null'); } catch { return null; } };
    return { draft: g('draft'), pub: g('pub'), name: CFG.centerName };
  },
  async save(map) { localStorage.setItem(LS('draft'), JSON.stringify(map)); return { ok: true }; },
  async publish(map) { localStorage.setItem(LS('draft'), JSON.stringify(map)); localStorage.setItem(LS('pub'), JSON.stringify(map)); return { ok: true }; },
  async machines() { return (await fetch(`${A}data/center_machines.json`).then((r) => r.json())).items; },
};

// ---------- 상태 ----------
const S = { map: null, fid: null, tool: 'select', sel: null, view: { s: 30, tx: 40, ty: 40 }, hist: [], fut: [], armed: null, v3: false,
  pub: null, save: 'ok', ruler: null, draw: null, tab: 'all', q: '', bad: new Set(), labels: [], labelStat: {}, taps: 0 };
const floor = () => S.map.floors.find((f) => f.id === S.fid) || S.map.floors[0];

// ---------- 도형 계산 ----------
function rectPoly(cx, cy, w, d, deg) {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), hw = w / 2, hd = d / 2;
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]);
}
function sat(A1, B1) {
  for (const P of [A1, B1]) for (let i = 0; i < P.length; i++) {
    const p = P[i], q = P[(i + 1) % P.length], nx = q[1] - p[1], ny = p[0] - q[0], L = Math.hypot(nx, ny) || 1;
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (const v of A1) { const t = (v[0] * nx + v[1] * ny) / L; a0 = Math.min(a0, t); a1 = Math.max(a1, t); }
    for (const v of B1) { const t = (v[0] * nx + v[1] * ny) / L; b0 = Math.min(b0, t); b1 = Math.max(b1, t); }
    if (a1 <= b0 + EPS || b1 <= a0 + EPS) return false;
  }
  return true;
}
function inPoly([x, y], P) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, yi] = P[i], [xj, yj] = P[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function inConvexStrict(pt, P) {
  let sign = 0;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    const cr = (b[0] - a[0]) * (pt[1] - a[1]) - (b[1] - a[1]) * (pt[0] - a[0]);
    if (Math.abs(cr) < 1e-9) return false;
    const sg = Math.sign(cr); if (!sign) sign = sg; else if (sg !== sign) return false;
  }
  return true;
}
function segCross(p1, p2, q1, q2) {
  const o = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const d1 = o(q1, q2, p1), d2 = o(q1, q2, p2), d3 = o(p1, p2, q1), d4 = o(p1, p2, q2);
  return ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9));
}
const itemPoly = (it, shrink = 0) => rectPoly(it.x, it.y, it.W / 1000 - shrink, it.D / 1000 - shrink, it.r);
const wallPoly = (w) => { const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1); return rectPoly((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2, L + WALL_T, WALL_T, (Math.atan2(w.y2 - w.y1, w.x2 - w.x1) * 180) / Math.PI); };
function insideOutline(P, O) {
  if (!P.every((v) => inPoly(v, O))) return false;
  if (O.some((v) => inConvexStrict(v, P))) return false;
  for (let i = 0; i < P.length; i++) for (let j = 0; j < O.length; j++) if (segCross(P[i], P[(i + 1) % P.length], O[j], O[(j + 1) % O.length])) return false;
  return true;
}
function obstacles(f, skipId) {
  const out = [];
  for (const it of f.items) if (it.id !== skipId) out.push({ id: it.id, P: itemPoly(it), x: it.x, y: it.y, R: Math.hypot(it.W, it.D) / 2000 });
  for (const p of f.pillars) out.push({ P: rectPoly(p.x, p.y, p.w, p.d, 0), x: p.x, y: p.y, R: Math.hypot(p.w, p.d) / 2 });
  for (const s of f.stairs) out.push({ P: rectPoly(s.x, s.y, s.w, s.d, s.r), x: s.x, y: s.y, R: Math.hypot(s.w, s.d) / 2 });
  for (const w of f.walls) { const P = wallPoly(w); out.push({ P, x: (w.x1 + w.x2) / 2, y: (w.y1 + w.y2) / 2, R: Math.hypot(w.x2 - w.x1, w.y2 - w.y1) / 2 + WALL_T }); }
  return out;
}
function fits(it, f, obs) {
  const P = itemPoly(it, EPS);
  if (!insideOutline(P, f.outline)) return false;
  const R = Math.hypot(it.W, it.D) / 2000;
  for (const o of obs) { if (Math.hypot(o.x - it.x, o.y - it.y) > R + o.R + 0.01) continue; if (sat(P, o.P)) return false; }
  return true;
}
function badSet(f) {
  const bad = new Set();
  for (const it of f.items) if (!fits(it, f, obstacles(f, it.id))) bad.add(it.id);
  return bad;
}
function nearestFree(it, f, x0, y0) {
  const obs = obstacles(f, it.id), step = 0.05, t = { ...it };
  const ok = (x, y) => { t.x = r3(x); t.y = r3(y); return fits(t, f, obs); };
  x0 = snapTo(x0, step); y0 = snapTo(y0, step);
  if (ok(x0, y0)) return [x0, y0];
  let best = null, bd = 1e9;
  for (let k = 1; k <= 200; k++) {
    const r = k * step; if (best && r > bd) break;
    for (let i = -k; i <= k; i++) for (const [dx, dy] of [[i, -k], [i, k], [-k, i], [k, i]]) {
      const d = Math.hypot(dx, dy) * step; if (d >= bd) continue;
      if (ok(x0 + dx * step, y0 + dy * step)) { bd = d; best = [r3(x0 + dx * step), r3(y0 + dy * step)]; }
    }
  }
  return best;
}
function outlineBounds(O) { const xs = O.map((p) => p[0]), ys = O.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; }
function polyArea(O) { let a = 0; for (let i = 0; i < O.length; i++) { const p = O[i], q = O[(i + 1) % O.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; }
function nearestEdge(pt, f, maxD) {
  let best = null;
  const segs = [];
  f.outline.forEach((p, i) => segs.push({ a: p, b: f.outline[(i + 1) % f.outline.length], outer: true }));
  for (const w of f.walls) segs.push({ a: [w.x1, w.y1], b: [w.x2, w.y2], outer: false });
  for (const s of segs) {
    const vx = s.b[0] - s.a[0], vy = s.b[1] - s.a[1], L2 = vx * vx + vy * vy; if (!L2) continue;
    let t = ((pt[0] - s.a[0]) * vx + (pt[1] - s.a[1]) * vy) / L2; t = Math.max(0, Math.min(1, t));
    const px = s.a[0] + t * vx, py = s.a[1] + t * vy, d = Math.hypot(pt[0] - px, pt[1] - py);
    if (d <= maxD && (!best || d < best.d)) best = { d, x: px, y: py, s, L: Math.sqrt(L2), t };
  }
  return best;
}

// ---------- 처음 바닥 ----------
const rectO = (w, d) => [[0, 0], [w, 0], [w, d], [0, d]];
function cutO(w, d, cw, cd, corner) {
  if (!cw || !cd) return rectO(w, d);
  const m = { tr: [[0, 0], [w - cw, 0], [w - cw, cd], [w, cd], [w, d], [0, d]], tl: [[cw, 0], [w, 0], [w, d], [0, d], [0, cd], [cw, cd]],
    br: [[0, 0], [w, 0], [w, d - cd], [w - cw, d - cd], [w - cw, d], [0, d]], bl: [[0, 0], [w, 0], [w, d], [cw, d], [cw, d - cd], [0, d - cd]] };
  return m[corner] || rectO(w, d);
}
function newFloor(name, O) {
  const [x0, , x1, y1] = outlineBounds(O);
  return { id: uid('f'), name, outline: O, walls: [], pillars: [], stairs: [], zones: [], items: [],
    doors: [{ id: uid('d'), x: r3((x0 + x1) / 2), y: y1, a: 0, n: -1, w: 1.2, flip: false }] };
}
const PRESETS = [
  { k: '30', t: '30평', sub: '약 99㎡ · 11 × 9m', make: () => [newFloor('1층', rectO(11, 9))] },
  { k: '50', t: '50평', sub: '약 165㎡ · 15 × 11m', make: () => [newFloor('1층', rectO(15, 11))] },
  { k: '100', t: '100평', sub: '약 330㎡ · 22 × 15m', make: () => [newFloor('1층', rectO(22, 15))] },
  { k: '2f', t: '2층 센터', sub: '층마다 50평 · 15 × 11m', make: () => [newFloor('1층', rectO(15, 11)), Object.assign(newFloor('2층', rectO(15, 11)), { doors: [] })] },
];

// ---------- 화면 좌표 ----------
const svg = $('svg'), world = $('world'), overlay = $('overlay'), labelsG = $('labels'), stage = $('stage');
const toS = (x, y) => [x * S.view.s + S.view.tx, y * S.view.s + S.view.ty];
function toW(cx, cy) { const r = svg.getBoundingClientRect(); return [(cx - r.left - S.view.tx) / S.view.s, (cy - r.top - S.view.ty) / S.view.s]; }
function fit() {
  const f = floor(); if (!f) return;
  const [x0, y0, x1, y1] = outlineBounds(f.outline), W = stage.clientWidth, H = stage.clientHeight, pad = W < 600 ? 28 : 56;
  const s = Math.max(4, Math.min((W - pad * 2) / (x1 - x0), (H - pad * 2) / (y1 - y0), 160));
  S.view = { s, tx: (W - (x1 - x0) * s) / 2 - x0 * s, ty: (H - (y1 - y0) * s) / 2 - y0 * s };
  render();
}
// 바닥을 넓혀 화면 밖으로 나가면 바닥 전체가 보이게 다시 맞춤
function fitIfOut() {
  const f = floor(); if (!f) return;
  const [x0, y0, x1, y1] = outlineBounds(f.outline), a = toS(x0, y0), b = toS(x1, y1);
  if (a[0] < 0 || a[1] < 0 || b[0] > stage.clientWidth || b[1] > stage.clientHeight) fit();
}
function zoomAt(f, cx, cy) {
  const s2 = Math.max(4, Math.min(220, S.view.s * f)), k = s2 / S.view.s;
  S.view = { s: s2, tx: cx - (cx - S.view.tx) * k, ty: cy - (cy - S.view.ty) * k };
  render();
}

// ---------- 그리기 ----------
const ICON = {
  select: '<path d="M6 3l12 7-5.5 1.5L10 17z"/><path d="M13 12l5 6"/>',
  wall: '<path d="M4 18L20 6"/><circle cx="4" cy="18" r="1.8"/><circle cx="20" cy="6" r="1.8"/>',
  pillar: '<rect x="7" y="7" width="10" height="10" rx="1"/><path d="M7 7l10 10M17 7L7 17"/>',
  door: '<path d="M4 20h16"/><path d="M6 20V8a12 12 0 0 1 12 12"/><path d="M6 8v12"/>',
  stairs: '<path d="M4 20h4v-4h4v-4h4V8h4V4"/>',
  zone: '<rect x="4" y="5" width="16" height="14" rx="2" stroke-dasharray="3 2.5"/><path d="M8 10h8M8 14h5"/>',
  ruler: '<path d="M3 16L16 3l5 5L8 21z"/><path d="M7 12l2 2M10 9l2 2M13 6l2 2"/>',
  shape: '<path d="M4 4h10v6h6v10H4z"/><circle cx="14" cy="4" r="1.6"/><circle cx="20" cy="10" r="1.6"/>',
  rot: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  del: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
  swap: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  name: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  width: '<path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"/>',
  flip: '<path d="M12 3v18M8 7l-4 5 4 5M16 7l4 5-4 5"/>',
  box: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
  import: '<path d="M12 4v11M7 10l5 5 5-5"/><path d="M4 19h16"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5V14"/><path d="M12 17.5h.01"/>',
  reset: '<path d="M4 12a8 8 0 1 0 2.3-5.7"/><path d="M4 4v5h5"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
};
const ico = (k) => `<svg viewBox="0 0 24 24">${ICON[k]}</svg>`;
const TOOLS = [['select', '고르기'], ['wall', '벽'], ['pillar', '기둥'], ['door', '문'], ['stairs', '계단'], ['zone', '구역'], ['ruler', '자'], ['shape', '바닥 모양']];
const HINT = { wall: '바닥에서 끌면 벽이 그려져요. 칸에 자동으로 붙어요.', pillar: '바닥을 누르면 기둥이 놓여요.', door: '바깥 벽이나 안쪽 벽을 누르면 문이 생겨요.',
  stairs: '바닥을 누르면 계단이 놓여요.', zone: '바닥에서 끌어 구역을 만들어요.', ruler: '두 점 사이를 끌면 길이를 재요.', shape: '분홍 테두리를 끌어 바닥을 늘이고 줄여요.' };

function renderTools() {
  $('tools').innerHTML = TOOLS.map(([k, t]) => `<button class="cm-tool${S.tool === k ? ' on' : ''}" data-tool="${k}" aria-pressed="${S.tool === k}">${ico(k === 'shape' ? 'shape' : k)}<span>${t}</span></button>`).join('');
}
function setTool(k) {
  S.tool = k; S.sel = null; S.draw = null; if (k !== 'ruler') S.ruler = null; if (k !== 'select') disarm(true);
  renderTools(); render();
  if (k === 'shape') { openShapeSheet(); }
}

function render() {
  if (!S.map) return;
  const f = floor(), s = S.view.s;
  S.bad = badSet(f);
  world.setAttribute('transform', `matrix(${s} 0 0 ${s} ${S.view.tx} ${S.view.ty})`);
  overlay.setAttribute('transform', `matrix(${s} 0 0 ${s} ${S.view.tx} ${S.view.ty})`);
  const gp = svg.querySelector('#gridS path'); gp.setAttribute('d', `M${GRID} 0H0V${GRID}`);
  const gpat = svg.querySelector('#gridS'); gpat.setAttribute('width', GRID); gpat.setAttribute('height', GRID);
  gp.style.strokeWidth = String(1 / s);
  const od = 'M' + f.outline.map((p) => p.join(' ')).join('L') + 'Z';
  const sel = S.sel || {};
  let h = `<path class="fl-out" d="${od}" data-k="floor"/><path class="fl-grid" d="${od}"/>`;
  const fz = 13 / s;
  for (const z of f.zones) {
    h += `<g class="zn${sel.k === 'zone' && sel.id === z.id ? ' sel' : ''}" data-k="zone" data-id="${z.id}"><rect x="${z.x}" y="${z.y}" width="${z.w}" height="${z.h}" rx="${6 / s}"/>`
      + `<text x="${z.x + 8 / s}" y="${z.y + 8 / s + fz}" font-size="${fz}">${esc(z.name)}</text></g>`;
  }
  for (const w of f.walls) {
    h += `<g data-k="wall" data-id="${w.id}"><line class="wl-hit" x1="${w.x1}" y1="${w.y1}" x2="${w.x2}" y2="${w.y2}" stroke-width="${Math.max(WALL_T, 18 / s)}"/>`
      + `<line class="wl${sel.k === 'wall' && sel.id === w.id ? ' sel' : ''}" x1="${w.x1}" y1="${w.y1}" x2="${w.x2}" y2="${w.y2}" stroke-width="${WALL_T}"/></g>`;
  }
  for (const d of f.doors) h += doorSvg(d, sel.k === 'door' && sel.id === d.id, s);
  for (const s2 of f.stairs) {
    const n = Math.max(3, Math.round(s2.d / 0.3)); let ln = '';
    for (let i = 1; i < n; i++) { const y = -s2.d / 2 + (s2.d * i) / n; ln += `<line x1="${-s2.w / 2}" y1="${y}" x2="${s2.w / 2}" y2="${y}"/>`; }
    h += `<g class="sr${sel.k === 'stairs' && sel.id === s2.id ? ' sel' : ''}" data-k="stairs" data-id="${s2.id}" transform="translate(${s2.x} ${s2.y}) rotate(${s2.r})"><rect class="box" x="${-s2.w / 2}" y="${-s2.d / 2}" width="${s2.w}" height="${s2.d}"/>${ln}`
      + `<path d="M0 ${s2.d / 2 - 0.25}V${-s2.d / 2 + 0.3}M${-0.18} ${-s2.d / 2 + 0.5}L0 ${-s2.d / 2 + 0.3}L0.18 ${-s2.d / 2 + 0.5}"/></g>`;
  }
  for (const p of f.pillars) h += `<g class="pl${sel.k === 'pillar' && sel.id === p.id ? ' sel' : ''}" data-k="pillar" data-id="${p.id}"><rect x="${p.x - p.w / 2}" y="${p.y - p.d / 2}" width="${p.w}" height="${p.d}"/></g>`;
  for (const it of f.items) {
    const W = it.W / 1000, D = it.D / 1000, top = topOf(it.t, it.ref), on = sel.k === 'item' && sel.id === it.id;
    const fh = Math.min(0.12, D * 0.12), fw = Math.min(0.3, W * 0.35);
    h += `<g class="it${on ? ' sel' : ''}${S.bad.has(it.id) ? ' bad' : ''}" data-k="item" data-id="${it.id}" transform="translate(${it.x} ${it.y}) rotate(${it.r})">`
      + `<rect class="box" x="${-W / 2}" y="${-D / 2}" width="${W}" height="${D}" rx="${Math.min(0.04, W / 20)}"/>`
      + (top ? `<image href="${top}" x="${-W / 2}" y="${-D / 2}" width="${W}" height="${D}" preserveAspectRatio="none"${it.fl && canFlip(it.t, it.ref) ? ' transform="scale(-1 1)"' : ''}/>` : `<rect x="${-W / 2 + 0.06}" y="${-D / 2 + 0.06}" width="${Math.max(0, W - 0.12)}" height="${Math.max(0, D - 0.12)}" fill="none" stroke="#B5B5BD" stroke-width="${1 / s}" stroke-dasharray="${4 / s} ${3 / s}"/>`)
      + `<path class="front" d="M${-fw / 2} ${-D / 2 - fh * 0.15}L0 ${-D / 2 - fh * 1.1}L${fw / 2} ${-D / 2 - fh * 0.15}Z"/></g>`;
  }
  world.innerHTML = h;
  renderOverlay(); renderSelbar(); renderLabels(); renderScale(); renderFloors(); renderTrayCounts(); updateBtns();
  window.__cm.renders++;
}
function doorSvg(d, on, s) {
  const a = (d.a * Math.PI) / 180, ux = Math.cos(a), uy = Math.sin(a), side = d.flip ? -1 : 1;
  // 문 열리는 쪽: 바깥 벽이면 안쪽(바닥 쪽), 아니면 flip
  const nx = -uy * side * d.n, ny = ux * side * d.n;
  const hx = d.x - (ux * d.w) / 2, hy = d.y - (uy * d.w) / 2, ex = d.x + (ux * d.w) / 2, ey = d.y + (uy * d.w) / 2;
  const lx = hx + nx * d.w, ly = hy + ny * d.w;
  const sweep = (ux * ny - uy * nx) > 0 ? 0 : 1;
  return `<g class="dr${on ? ' sel' : ''}" data-k="door" data-id="${d.id}"><line class="dr-gap" x1="${hx}" y1="${hy}" x2="${ex}" y2="${ey}" stroke-width="${Math.max(WALL_T + 0.04, 7 / s)}"/>`
    + `<line class="dr-leaf" x1="${hx}" y1="${hy}" x2="${lx}" y2="${ly}"/><path class="dr-arc" d="M${lx} ${ly}A${d.w} ${d.w} 0 0 ${sweep} ${ex} ${ey}"/>`
    + `<path class="dr-hit" d="M${hx} ${hy}L${ex} ${ey}L${ex + nx * d.w} ${ey + ny * d.w}L${lx} ${ly}Z"/></g>`;
}
function renderOverlay() {
  const f = floor(), s = S.view.s, sel = S.sel; let h = '';
  const R = 9 / s;
  if (sel && sel.k === 'item') {
    const it = f.items.find((x) => x.id === sel.id);
    if (it && !S.drag) {
      const a = (it.r * Math.PI) / 180, off = it.D / 2000 + 30 / s, hx = it.x + Math.sin(a) * off, hy = it.y - Math.cos(a) * off;
      const ex = it.x + Math.sin(a) * (it.D / 2000), ey = it.y - Math.cos(a) * (it.D / 2000);
      h += `<line class="hd-line" x1="${ex}" y1="${ey}" x2="${hx}" y2="${hy}"/><g data-k="h-rot"><circle class="hd" cx="${hx}" cy="${hy}" r="${R * 1.25}"/>`
        + `<path transform="translate(${hx} ${hy}) scale(${(R * 1.25) / 12})" d="M6 0a6 6 0 1 1-1.8-4.3M6-6v4H2" fill="none" stroke="#FC2066" stroke-width="${2 / ((R * 1.25) / 12) / s}" stroke-linecap="round"/></g>`;
      h += `<circle cx="${hx}" cy="${hy}" r="${R * 2.6}" fill="transparent" data-k="h-rot"/>`;
    }
  }
  if (sel && sel.k === 'wall') {
    const w = f.walls.find((x) => x.id === sel.id);
    if (w) h += `<circle class="hd" data-k="h-w1" cx="${w.x1}" cy="${w.y1}" r="${R}"/><circle class="hd" data-k="h-w2" cx="${w.x2}" cy="${w.y2}" r="${R}"/>` + dimText((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2 - 16 / s, Math.hypot(w.x2 - w.x1, w.y2 - w.y1));
  }
  if (sel && sel.k === 'zone') {
    const z = f.zones.find((x) => x.id === sel.id);
    if (z) h += `<circle class="hd" data-k="h-zone" cx="${z.x + z.w}" cy="${z.y + z.h}" r="${R}"/>`;
  }
  if (S.tool === 'shape') {
    const O = f.outline;
    O.forEach((p, i) => { const q = O[(i + 1) % O.length]; h += `<line class="edge-h" data-k="h-edge" data-i="${i}" x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}"/>`; });
    O.forEach((p, i) => { const q = O[(i + 1) % O.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), vert = p[0] === q[0];
      const ox = vert ? (inPoly([p[0] + 0.3, (p[1] + q[1]) / 2], O) ? -1 : 1) * 22 / s : 0, oy = vert ? 0 : (inPoly([(p[0] + q[0]) / 2, p[1] + 0.3], O) ? -1 : 1) * 16 / s;
      h += dimText((p[0] + q[0]) / 2 + ox, (p[1] + q[1]) / 2 + oy, L); });
  }
  if (S.draw) {
    const d = S.draw;
    if (d.k === 'wall') h += `<line class="draw" x1="${d.a[0]}" y1="${d.a[1]}" x2="${d.b[0]}" y2="${d.b[1]}"/>` + dimText((d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2 - 16 / s, Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]));
    if (d.k === 'zone') { const x = Math.min(d.a[0], d.b[0]), y = Math.min(d.a[1], d.b[1]), w = Math.abs(d.b[0] - d.a[0]), hh = Math.abs(d.b[1] - d.a[1]);
      h += `<rect class="draw-fill" x="${x}" y="${y}" width="${w}" height="${hh}"/>` + dimText(x + w / 2, y + hh / 2, null, `${w.toFixed(1)} × ${hh.toFixed(1)}m`); }
  }
  if (S.ruler) {
    const { a, b } = S.ruler, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    h += `<line class="ruler" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/><circle class="ruler-end" cx="${a[0]}" cy="${a[1]}" r="${4 / s}"/><circle class="ruler-end" cx="${b[0]}" cy="${b[1]}" r="${4 / s}"/>`
      + dimText((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 14 / s, null, `${L.toFixed(2)} m`);
  }
  overlay.innerHTML = h;
}
function dimText(x, y, L, txt) {
  const fz = 12.5 / S.view.s;
  return `<text class="dim-t" x="${x}" y="${y}" font-size="${fz}" text-anchor="middle" dominant-baseline="middle" style="stroke-width:${4 / S.view.s}px">${esc(txt || (L.toFixed(1) + 'm'))}</text>`;
}

// 이름표: 화면 좌표에서 서로 겹치지 않게, 화면 밖으로 잘리지 않게 놓는다
const mctx = document.createElement('canvas').getContext('2d');
const FONT = getComputedStyle(document.body).fontFamily;
function measure(t, fz) { mctx.font = `700 ${fz}px ${FONT}`; return mctx.measureText(t).width; }
function renderLabels() {
  const f = floor(), W = stage.clientWidth, H = stage.clientHeight;
  if (S.v3 || !f.items.length) { labelsG.innerHTML = ''; S.labels = []; S.labelStat = { n: 0, overlap: 0, clipped: 0, hidden: 0 }; return; }
  const items = f.items.map((it) => {
    const P = itemPoly(it).map(([x, y]) => toS(x, y)), xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
    return { it, bb: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], c: toS(it.x, it.y) };
  });
  const vis = items.filter((o) => o.bb[2] > 0 && o.bb[0] < W && o.bb[3] > 0 && o.bb[1] < H);
  vis.sort((a, b) => a.c[1] - b.c[1] || a.c[0] - b.c[0]);
  const ov = (a, b, g = 2) => a[0] < b[2] + g && b[0] < a[2] + g && a[1] < b[3] + g && b[1] < a[3] + g;
  const inView = (r) => r[0] >= 2 && r[1] >= 2 && r[2] <= W - 2 && r[3] <= H - 2;
  // 화면 위에 떠 있는 단추(확대·축척·안내 띠) 자리는 이름표를 피한다
  const sr = stage.getBoundingClientRect(), blockers = ['.cm-zoom', '#scaleBar', '#banner', '#selbar'].map((q) => document.querySelector(q)).filter((el) => el && !el.hidden && el.offsetParent)
    .map((el) => { const r = el.getBoundingClientRect(); return [r.left - sr.left, r.top - sr.top, r.right - sr.left, r.bottom - sr.top]; });
  let best = null;
  for (const fz of [12, 11, 10]) {
    const placed = [...blockers], out = []; let fail = 0, cost = 0;
    for (const o of vis) {
      const txt = typeName(o.it.t), w = Math.ceil(measure(txt, fz)) + 12, h = fz + 9;
      const [cx, cy] = o.c, bb = o.bb, cands = [[cx, cy], [cx, bb[1] - h / 2 - 2], [cx, bb[3] + h / 2 + 2], [bb[0] - w / 2 - 2, cy], [bb[2] + w / 2 + 2, cy]];
      for (let k = 1; k <= 8; k++) for (let j = 0; j < 16; j++) { const an = (j / 16) * Math.PI * 2; cands.push([cx + Math.cos(an) * k * (w * 0.35 + 6), cy + Math.sin(an) * k * (h * 0.75 + 4)]); }
      // 점수 = 기구에서 떨어진 거리 + 다른 기구를 가리면 벌점 → 가까운 자리를 먼저
      let pick = null, pc = 1e9;
      for (const [x, y] of cands) {
        const r = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
        if (!inView(r) || placed.some((q) => ov(q, r))) continue;
        const d = Math.hypot(x - cx, y - cy), hits = vis.reduce((a, q) => a + (q !== o && ov(q.bb, r, -2) ? 1 : 0), 0);
        const c = d + hits * 26; if (c < pc) { pc = c; pick = r; }
      }
      if (!pick) { fail++; continue; }
      cost += pc; placed.push(pick); out.push({ id: o.it.id, txt, r: pick, fz, c: o.c, bb });
    }
    const score = fail * 1e6 + cost + (12 - fz) * vis.length * 6;
    if (!best || score < best.score) best = { out, fail, fz, score };
  }
  S.labels = best.out;
  let h = '';
  for (const L of best.out) {
    const [x0, y0, x1, y1] = L.r, mx = (x0 + x1) / 2, my = (y0 + y1) / 2, inside = mx > L.bb[0] && mx < L.bb[2] && my > L.bb[1] && my < L.bb[3];
    const cls = (S.bad.has(L.id) ? ' bad' : '') + (S.sel && S.sel.id === L.id ? ' sel' : '');
    h += `<g class="lb${cls}" data-k="item" data-id="${L.id}">` + (inside ? '' : `<line x1="${L.c[0]}" y1="${L.c[1]}" x2="${mx}" y2="${my}"/>`)
      + `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="${(y1 - y0) / 2}"/><text x="${mx}" y="${my + 0.5}" font-size="${L.fz}" text-anchor="middle" dominant-baseline="middle">${esc(L.txt)}</text></g>`;
  }
  labelsG.innerHTML = h;
  let overlap = 0; for (let i = 0; i < best.out.length; i++) for (let j = i + 1; j < best.out.length; j++) if (ov(best.out[i].r, best.out[j].r, 0)) overlap++;
  const covered = best.out.filter((l) => blockers.some((bk) => ov(bk, l.r, 0))).length;
  S.labelStat = { covered, n: best.out.length, visible: vis.length, hidden: best.fail, overlap, clipped: best.out.filter((l) => !inView(l.r)).length, fz: best.fz };
}
function renderScale() {
  const s = S.view.s; let m = 1;
  for (const c of [0.5, 1, 2, 5, 10, 20]) { m = c; if (c * s >= 60) break; }
  const el = $('scaleBar'); el.querySelector('i').style.width = `${m * s}px`; el.querySelector('span').textContent = `${m}m`;
  el.hidden = S.v3;
}
function renderFloors() {
  $('floors').innerHTML = S.map.floors.map((f) => `<button class="cm-fl${f.id === S.fid ? ' on' : ''}" data-fl="${f.id}">${esc(f.name)}${f.id === S.fid ? '<svg viewBox="0 0 12 12"><path d="M3 4.5l3 3 3-3"/></svg>' : ''}</button>`).join('')
    + `<button class="cm-fl add" data-fl="+"><svg viewBox="0 0 12 12"><path d="M6 2v8M2 6h8"/></svg>층 추가</button>`;
}
function updateBtns() {
  $('undoBtn').disabled = !S.hist.length; $('redoBtn').disabled = !S.fut.length;
  const same = S.pub && JSON.stringify(S.pub) === JSON.stringify(S.map);
  const pb = $('pubBtn'); pb.disabled = !!same; pb.querySelector('span').textContent = same ? '공개 중' : '고객에게 공개';
  const c = $('saveChip');
  c.className = 'cm-save' + (S.save === 'ing' ? ' ing' : S.save === 'err' ? ' err' : '');
  c.innerHTML = S.save === 'ing' ? '<i></i><b>저장 중…</b>' : S.save === 'err' ? '<i></i><b>저장 못 했어요 · 누르면 다시</b>' : '<i></i><b>자동 저장됨</b>';
  const vb = $('viewBtn'); vb.setAttribute('aria-pressed', String(S.v3)); vb.querySelector('span').textContent = S.v3 ? '위에서 보기' : '3D로 보기';
}

// 고른 것 위에 뜨는 단추
function selBox() {
  const f = floor(), sel = S.sel; if (!sel) return null;
  const pick = (P) => { const Q = P.map(([x, y]) => toS(x, y)); return [Math.min(...Q.map((p) => p[0])), Math.min(...Q.map((p) => p[1])), Math.max(...Q.map((p) => p[0])), Math.max(...Q.map((p) => p[1]))]; };
  const o = findSel(); if (!o) return null;
  if (sel.k === 'item') { const b = pick(itemPoly(o)); const a = (o.r * Math.PI) / 180, off = o.D / 2000 + 30 / S.view.s; const [hx, hy] = toS(o.x + Math.sin(a) * off, o.y - Math.cos(a) * off); return [Math.min(b[0], hx - 14), Math.min(b[1], hy - 14), Math.max(b[2], hx + 14), Math.max(b[3], hy + 14)]; }
  if (sel.k === 'wall') return pick([[o.x1, o.y1], [o.x2, o.y2]]);
  if (sel.k === 'pillar') return pick(rectPoly(o.x, o.y, o.w, o.d, 0));
  if (sel.k === 'stairs') return pick(rectPoly(o.x, o.y, o.w, o.d, o.r));
  if (sel.k === 'zone') return pick([[o.x, o.y], [o.x + o.w, o.y + o.h]]);
  if (sel.k === 'door') return pick([[o.x - o.w / 2, o.y - o.w / 2], [o.x + o.w / 2, o.y + o.w / 2]]);
  return null;
}
function findSel() {
  const f = floor(), sel = S.sel; if (!sel) return null;
  const list = { item: f.items, wall: f.walls, pillar: f.pillars, stairs: f.stairs, zone: f.zones, door: f.doors }[sel.k];
  return list ? list.find((x) => x.id === sel.id) : null;
}
function renderSelbar() {
  const bar = $('selbar'), o = findSel();
  if (!o || S.drag || S.v3) { bar.hidden = true; return; }
  const k = S.sel.k, b = (a, ic, t, cls = '') => `<button data-act="${a}" class="${cls}">${ico(ic)}<span>${t}</span></button>`;
  let h = '';
  if (k === 'item') {
    const brand = o.b && o.b !== '기타' ? `${o.b} ${o.m}`.trim() : '기타 브랜드';
    const g = sizeGap(o);
    h = `<div class="info"><b>${esc(typeName(o.t))}</b><span>${esc(brand)}</span><span>${fmtM(o.W)} × ${fmtM(o.D)}m<em> · 높이 ${fmtM(o.H)}m</em></span>${g ? `<span class="gap${g.far ? ' far' : ''}">${g.far ? `종류 확인 · 3D 모형 ${g.txt}` : `3D 모양 비슷하게 · ${g.txt}`}</span>` : ''}</div>`
      + b('rot', 'rot', '돌리기') + (canFlip(o.t, o.ref) ? b('mirror', 'flip', '좌우') : '') + b('copy', 'copy', '복사') + b('model', 'swap', '모델') + b('del', 'del', '지우기', 'del');
  } else if (k === 'wall') h = b('del', 'del', '지우기', 'del');
  else if (k === 'pillar') h = b('copy', 'copy', '복사') + b('del', 'del', '지우기', 'del');
  else if (k === 'stairs') h = b('rot', 'rot', '돌리기') + b('copy', 'copy', '복사') + b('del', 'del', '지우기', 'del');
  else if (k === 'zone') h = b('name', 'name', '이름') + b('del', 'del', '지우기', 'del');
  else if (k === 'door') h = `<div class="info"><b>문</b><span>폭 ${o.w}m</span></div>` + b('width', 'width', '폭') + b('flip', 'flip', '방향') + b('del', 'del', '지우기', 'del');
  bar.innerHTML = h; bar.hidden = false;
  const bx = selBox(), W = stage.clientWidth, bw = bar.offsetWidth, bh = bar.offsetHeight;
  let x = (bx[0] + bx[2]) / 2, y = bx[1] - 10, below = false;
  if (y - bh < 6) { y = bx[3] + 10; below = true; }
  if (below && y + bh > stage.clientHeight - 6) { y = Math.max(bh + 6, bx[1] - 10); below = false; }
  x = Math.max(bw / 2 + 6, Math.min(W - bw / 2 - 6, x));
  bar.style.left = x + 'px'; bar.style.top = y + 'px'; bar.style.transform = below ? 'translate(-50%,0)' : 'translate(-50%,-100%)';
}

// ---------- 바꾸기 + 기록 ----------
function snap() { S.hist.push(JSON.stringify(S.map)); if (S.hist.length > 200) S.hist.shift(); S.fut = []; }
let saveT = 0;
function changed() { S.map.cur = S.fid; render(); clearTimeout(saveT); S.save = 'ing'; updateBtns(); saveT = setTimeout(doSave, 450); }
async function doSave() {
  try { await store.save(S.map); S.save = 'ok'; } catch (e) { S.save = 'err'; }
  updateBtns(); window.__cm.saves++;
}
function undo() { if (!S.hist.length) return; S.fut.push(JSON.stringify(S.map)); S.map = JSON.parse(S.hist.pop()); fixFid(); S.sel = null; changed(); toast('되돌렸어요'); }
function redo() { if (!S.fut.length) return; S.hist.push(JSON.stringify(S.map)); S.map = JSON.parse(S.fut.pop()); fixFid(); S.sel = null; changed(); toast('다시 했어요'); }
function fixFid() { if (!S.map.floors.some((f) => f.id === S.fid)) S.fid = S.map.floors[0].id; }

function addItem(spec, x, y, opt = {}) {
  const f = floor();
  const it = { id: uid('i'), ref: spec.ref, t: spec.t, b: spec.b, m: spec.m, W: spec.W, D: spec.D, H: spec.H, x: snapTo(x, ISNAP), y: snapTo(y, ISNAP), r: opt.r || 0 };
  if (spec.qr) it.qr = spec.qr;
  if (spec.fl && canFlip(spec.t, spec.ref)) it.fl = 1;
  const p = nearestFree(it, f, it.x, it.y);
  if (!p) { toast('놓을 빈자리가 없어요. 바닥을 넓히거나 다른 기구를 옮겨 주세요.'); return null; }
  const moved = Math.hypot(p[0] - it.x, p[1] - it.y) > 0.06;
  it.x = p[0]; it.y = p[1];
  if (!opt.nosnap) snap();
  f.items.push(it);
  if (moved && !opt.quiet) toast('겹치지 않게 가까운 빈자리에 놓았어요');
  else if (!opt.quiet) gapToast(it);
  return it;
}
function act(a) {
  const f = floor(), o = findSel(); if (!o) return;
  const k = S.sel.k;
  if (a === 'del') {
    snap(); const key = { item: 'items', wall: 'walls', pillar: 'pillars', stairs: 'stairs', zone: 'zones', door: 'doors' }[k];
    f[key] = f[key].filter((x) => x.id !== o.id); S.sel = null; changed(); toast('지웠어요', true); return;
  }
  if (a === 'rot') {
    snap(); o.r = ((Math.round(o.r / 90) * 90 + 90) % 360 + 360) % 360;
    if (k === 'item') settle(o, '돌렸더니 겹쳐서 가까운 빈자리로 옮겼어요');
    changed(); return;
  }
  if (a === 'copy') {
    if (k === 'item') { const c = addItem({ ...o, qr: undefined }, o.x + o.W / 1000 + 0.1, o.y, { r: o.r, quiet: true }); if (c) { S.sel = { k: 'item', id: c.id }; changed(); } return; }
    snap(); const c = { ...o, id: uid(k[0]), x: r3(o.x + (o.w || 1) + 0.3) };
    (k === 'pillar' ? f.pillars : f.stairs).push(c); S.sel = { k, id: c.id }; changed(); return;
  }
  if (a === 'model') return openModelSheet(o);
  if (a === 'name') return openZoneSheet(o);
  if (a === 'width') { snap(); o.w = o.w === 0.9 ? 1.2 : o.w === 1.2 ? 1.8 : 0.9; changed(); return; }
  if (a === 'flip') { snap(); o.flip = !o.flip; changed(); return; }
  // 무게추 덮개가 반대쪽인 기구: 좌우만 뒤집음(정면·자리·크기 그대로) → 3D scale.x = -1
  if (a === 'mirror') { snap(); if (o.fl) delete o.fl; else o.fl = 1; changed(); toast(o.fl ? '좌우를 뒤집었어요' : '원래 방향으로 돌렸어요'); return; }
}
// 겹치면 가까운 빈자리로
function settle(it, msg) {
  const f = floor(); if (fits(it, f, obstacles(f, it.id))) return true;
  const p = nearestFree(it, f, it.x, it.y);
  if (p) { it.x = p[0]; it.y = p[1]; if (msg) toast(msg); return true; }
  toast('주변에 빈자리가 없어 빨간색으로 남겨 뒀어요'); return false;
}

// ---------- 손가락·마우스 ----------
const ptrs = new Map(); let G = null;
const TAP = 7;
svg.addEventListener('pointerdown', (e) => {
  if (S.v3) return;
  svg.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptrs.size === 2) { endGesture(true); const [a, b] = [...ptrs.values()]; G = { k: 'pinch', d0: Math.hypot(a[0] - b[0], a[1] - b[1]), m0: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], v0: { ...S.view } }; return; }
  if (ptrs.size > 2) return;
  startOne(e);
});
svg.addEventListener('pointermove', (e) => {
  if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (G && G.k === 'pinch' && ptrs.size >= 2) {
    const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], r = svg.getBoundingClientRect();
    const s = Math.max(4, Math.min(220, G.v0.s * (d / G.d0)));
    const wx = (G.m0[0] - r.left - G.v0.tx) / G.v0.s, wy = (G.m0[1] - r.top - G.v0.ty) / G.v0.s;
    S.view = { s, tx: m[0] - r.left - wx * s, ty: m[1] - r.top - wy * s }; schedule(); return;
  }
  if (G) moveOne(e);
});
const upH = (e) => {
  if (!ptrs.has(e.pointerId)) return; ptrs.delete(e.pointerId);
  if (G && G.k === 'pinch') { if (ptrs.size < 2) G = { k: 'none' }; return; }
  if (G && G.k === 'none') { if (!ptrs.size) G = null; return; }
  if (G) endOne(e, e.type === 'pointercancel');
};
svg.addEventListener('pointerup', upH); svg.addEventListener('pointercancel', upH);
svg.addEventListener('wheel', (e) => { e.preventDefault(); const r = svg.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
let raf = 0; function schedule() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); }); }

function hitOf(e) { const t = e.target.closest && e.target.closest('[data-k]'); return t ? { k: t.dataset.k, id: t.dataset.id, i: t.dataset.i } : null; }
function startOne(e) {
  const w = toW(e.clientX, e.clientY), hit = hitOf(e), f = floor();
  const base = { x0: e.clientX, y0: e.clientY, w0: w, moved: false };
  if (hit && hit.k === 'h-rot') { const it = findSel(); G = { ...base, k: 'rot', it, r0: it.r }; return; }
  if (hit && (hit.k === 'h-w1' || hit.k === 'h-w2')) { G = { ...base, k: 'wend', w: findSel(), end: hit.k === 'h-w1' ? 1 : 2 }; return; }
  if (hit && hit.k === 'h-zone') { G = { ...base, k: 'zsize', z: findSel() }; return; }
  if (hit && hit.k === 'h-edge') { G = { ...base, k: 'edge', i: +hit.i, O0: JSON.parse(JSON.stringify(f.outline)) }; return; }
  const t = S.tool;
  if (t === 'wall') { const a = [snapTo(w[0], GRID), snapTo(w[1], GRID)]; G = { ...base, k: 'wall' }; S.draw = { k: 'wall', a, b: a }; return; }
  if (t === 'zone') { const a = [snapTo(w[0], GRID), snapTo(w[1], GRID)]; G = { ...base, k: 'zone' }; S.draw = { k: 'zone', a, b: a }; return; }
  if (t === 'ruler') { G = { ...base, k: 'ruler' }; S.ruler = { a: w, b: w }; return; }
  if (t === 'select' && hit && ['item', 'wall', 'pillar', 'stairs', 'zone', 'door'].includes(hit.k) && !S.armed) {
    const prev = S.sel; S.sel = { k: hit.k, id: hit.id }; const o = findSel();
    G = { ...base, k: 'move', o, kind: hit.k, orig: JSON.parse(JSON.stringify(o)), wasSel: prev && prev.id === hit.id };
    render(); return;
  }
  G = { ...base, k: 'pan', v0: { ...S.view } };
}
function moveOne(e) {
  const dx = e.clientX - G.x0, dy = e.clientY - G.y0;
  if (!G.moved && Math.hypot(dx, dy) < TAP) return;
  if (!G.moved) { G.moved = true; if (['move', 'rot', 'wend', 'zsize', 'edge'].includes(G.k)) { snap(); S.drag = true; } }
  const w = toW(e.clientX, e.clientY), f = floor();
  if (G.k === 'pan') { S.view = { ...G.v0, tx: G.v0.tx + dx, ty: G.v0.ty + dy }; schedule(); return; }
  if (G.k === 'move') {
    const o = G.o, ox = w[0] - G.w0[0], oy = w[1] - G.w0[1], g0 = G.orig;
    if (G.kind === 'item' || G.kind === 'pillar' || G.kind === 'stairs' || G.kind === 'door') { o.x = snapTo(g0.x + ox, ISNAP); o.y = snapTo(g0.y + oy, ISNAP); }
    if (G.kind === 'door') { const ne = nearestEdge([g0.x + ox, g0.y + oy], f, 1.5); if (ne) Object.assign(o, doorOn(ne, o.w)); }
    if (G.kind === 'zone') { o.x = snapTo(g0.x + ox, GRID); o.y = snapTo(g0.y + oy, GRID); }
    if (G.kind === 'wall') { const sx = snapTo(ox, GRID), sy = snapTo(oy, GRID); o.x1 = g0.x1 + sx; o.y1 = g0.y1 + sy; o.x2 = g0.x2 + sx; o.y2 = g0.y2 + sy; }
    schedule(); return;
  }
  if (G.k === 'rot') {
    const it = G.it; let a = (Math.atan2(w[0] - it.x, -(w[1] - it.y)) * 180) / Math.PI;
    a = ((a % 360) + 360) % 360; const n90 = Math.round(a / 90) * 90;
    it.r = Math.abs(a - n90) < 6 ? n90 % 360 : Math.round(a / 5) * 5 % 360; schedule(); return;
  }
  if (G.k === 'wend') { const p = orthoSnap(G.end === 1 ? [G.w.x2, G.w.y2] : [G.w.x1, G.w.y1], w); if (G.end === 1) { G.w.x1 = p[0]; G.w.y1 = p[1]; } else { G.w.x2 = p[0]; G.w.y2 = p[1]; } schedule(); return; }
  if (G.k === 'zsize') { const z = G.z; z.w = Math.max(1, snapTo(w[0] - z.x, GRID)); z.h = Math.max(1, snapTo(w[1] - z.y, GRID)); schedule(); return; }
  if (G.k === 'edge') { moveEdge(G.O0, G.i, w); schedule(); return; }
  if (G.k === 'wall') { S.draw.b = orthoSnap(S.draw.a, w); schedule(); return; }
  if (G.k === 'zone') { S.draw.b = [snapTo(w[0], GRID), snapTo(w[1], GRID)]; schedule(); return; }
  if (G.k === 'ruler') { S.ruler.b = w; schedule(); return; }
}
function orthoSnap(a, w) {
  let b = [snapTo(w[0], GRID), snapTo(w[1], GRID)];
  const dx = Math.abs(w[0] - a[0]), dy = Math.abs(w[1] - a[1]), ang = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (ang < 10) b = [b[0], a[1]]; else if (ang > 80) b = [a[0], b[1]];
  return b;
}
function moveEdge(O0, i, w) {
  const f = floor(), O = JSON.parse(JSON.stringify(O0)), j = (i + 1) % O.length, p = O[i], q = O[j];
  if (p[0] === q[0]) { const x = snapTo(w[0], GRID); p[0] = x; q[0] = x; } else { const y = snapTo(w[1], GRID); p[1] = y; q[1] = y; }
  const [x0, y0, x1, y1] = outlineBounds(O);
  if (x1 - x0 < 2 || y1 - y0 < 2 || polyArea(O) < 4) return;
  for (let k = 0; k < O.length; k++) { const a = O[k], b = O[(k + 1) % O.length]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.49) return; }
  f.outline = O;
}
function doorOn(ne, w, O = floor().outline) {
  const vx = ne.s.b[0] - ne.s.a[0], vy = ne.s.b[1] - ne.s.a[1], a = (Math.atan2(vy, vx) * 180) / Math.PI;
  const half = w / 2 / ne.L, t = Math.max(half, Math.min(1 - half, ne.t));
  const x = r3(ne.s.a[0] + vx * t), y = r3(ne.s.a[1] + vy * t);
  let n = 1;
  if (ne.s.outer) { const ux = Math.cos((a * Math.PI) / 180), uy = Math.sin((a * Math.PI) / 180); n = inPoly([x - uy * 0.2, y + ux * 0.2], O) ? 1 : -1; }
  return { x, y, a: r3(a), n };
}
function endOne(e, cancel) {
  const g = G; G = null; const f = floor(); const wasDrag = S.drag; S.drag = false;
  if (cancel) { if (wasDrag) undoSilent(); S.draw = null; render(); return; }
  const w = toW(e.clientX, e.clientY);
  if (!g.moved) {
    S.taps++;
    if (g.k === 'pan') {
      if (S.armed) { const it = addItem(S.armed, w[0], w[1]); if (it) { S.armed.n++; renderBanner(); changed(); } return; }
      const t = S.tool;
      if (t === 'pillar') { snap(); f.pillars.push({ id: uid('p'), x: snapTo(w[0], 0.1), y: snapTo(w[1], 0.1), w: 0.6, d: 0.6 }); changed(); return; }
      if (t === 'stairs') { snap(); f.stairs.push({ id: uid('s'), x: snapTo(w[0], 0.1), y: snapTo(w[1], 0.1), w: 1.2, d: 3, r: 0 }); changed(); return; }
      if (t === 'door') { const ne = nearestEdge(w, f, 28 / S.view.s + 0.3); if (!ne) { toast('벽 가까이를 눌러 주세요'); return; } snap(); f.doors.push({ id: uid('d'), w: 0.9, flip: false, ...doorOn(ne, 0.9) }); changed(); return; }
      if (S.sel) { S.sel = null; render(); }
      return;
    }
    if (g.k === 'move') { render(); return; }
    if (g.k === 'wall' || g.k === 'zone') { S.draw = null; render(); toast(g.k === 'wall' ? '끌어서 벽을 그려요' : '끌어서 구역을 만들어요'); return; }
    if (g.k === 'ruler') { S.ruler = null; render(); return; }
    render(); return;
  }
  if (g.k === 'move' && g.kind === 'item') { settle(g.o, '겹쳐서 가까운 빈자리로 옮겼어요'); changed(); return; }
  if (g.k === 'rot') { settle(g.it, '돌렸더니 겹쳐서 가까운 빈자리로 옮겼어요'); changed(); return; }
  if (g.k === 'move' || g.k === 'wend' || g.k === 'zsize' || g.k === 'edge') {
    if (g.k === 'wend' && Math.hypot(g.w.x2 - g.w.x1, g.w.y2 - g.w.y1) < 0.5) { undoSilent(); toast('벽이 너무 짧아요'); }
    if (g.k === 'edge') fitIfOut();
    changed(); return;
  }
  if (g.k === 'wall') {
    const { a, b } = S.draw; S.draw = null;
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.5) { render(); return; }
    snap(); f.walls.push({ id: uid('w'), x1: a[0], y1: a[1], x2: b[0], y2: b[1] }); changed(); return;
  }
  if (g.k === 'zone') {
    const { a, b } = S.draw; S.draw = null;
    const z = { id: uid('z'), name: '', x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) };
    if (z.w < 1 || z.h < 1) { render(); toast('구역은 1m 이상으로 끌어 주세요'); return; }
    snap(); f.zones.push(z); S.sel = { k: 'zone', id: z.id }; changed(); openZoneSheet(z, true); return;
  }
  if (g.k === 'pan' || g.k === 'ruler') { render(); return; }
}
function endGesture() { if (!G) return; if (S.drag) { undoSilent(); S.drag = false; } S.draw = null; G = null; }
function undoSilent() { if (S.hist.length) S.map = JSON.parse(S.hist.pop()); }

// ---------- 아래 기구 칸 ----------
const TABS = [['all', '전체'], ['chest', '가슴'], ['back', '등'], ['shoulder', '어깨'], ['arm', '팔'], ['leg', '하체'], ['core', '복근·허리'], ['cardio', '유산소'], ['free', '랙·벤치'], ['etc', '그 밖']];
function renderTabs() { $('tabs').innerHTML = TABS.map(([k, t]) => `<button class="cm-tab${S.tab === k ? ' on' : ''}" data-tab="${k}" role="tab" aria-selected="${S.tab === k}">${t}</button>`).join(''); }
const NOIMG = '<div class="noimg"><svg viewBox="0 0 48 48"><path d="M24 6l16 9v18l-16 9-16-9V15z"/><path d="M24 24l16-9M24 24v18M24 24L8 15"/></svg></div>';
function cardHtml(spec, title, sub) {
  const th = thumbOf(spec.t);
  return `<div class="cm-card${S.armed && S.armed.ref === spec.ref ? ' armed' : ''}" data-ref="${esc(spec.ref)}" data-t="${spec.t}">${th ? `<img src="${th}" alt="" loading="lazy" draggable="false">` : NOIMG}`
    + `<b>${esc(title)}</b><small>${esc(sub)}</small><span class="cnt" hidden></span></div>`;
}
let CARD_SPECS = {};
function renderCards() {
  const q = S.q.trim().toLowerCase(); let list = [];
  CARD_SPECS = {};
  if (!q) {
    const ts = TYPE_LIST.filter((t) => S.tab === 'all' || t.tab === S.tab).sort((a, b) => (b.tpl - a.tpl) || ((b.cnt || 0) - (a.cnt || 0)));
    for (const t of ts) { const sp = otherSpec(t.c); if (!sp) continue; CARD_SPECS[sp.ref] = sp; list.push(cardHtml(sp, t.n, `${fmtM(sp.W)}×${fmtM(sp.D)}m`)); }
  } else {
    const ts = TYPE_LIST.filter((t) => t.n.toLowerCase().includes(q) || t.c.includes(q));
    for (const t of ts) { const sp = otherSpec(t.c); if (!sp) continue; CARD_SPECS[sp.ref] = sp; list.push(cardHtml(sp, t.n, `${fmtM(sp.W)}×${fmtM(sp.D)}m`)); }
    const ms = DICT.filter((x) => x.b !== '기타' && `${x.b} ${x.l} ${x.m} ${typeName(x.t)}`.toLowerCase().includes(q)).slice(0, 80);
    for (const x of ms) { const sp = specOf(x); CARD_SPECS[sp.ref] = sp; list.push(cardHtml(sp, x.m, `${x.b} · ${fmtM(x.W)}×${fmtM(x.D)}m`)); }
  }
  $('cards').innerHTML = list.join('') || '<div class="cm-empty">찾는 기구가 없어요. «브랜드로 찾기»나 다른 낱말로 찾아 보세요.</div>';
  renderTrayCounts();
}
function renderTrayCounts() {
  if (!S.map) return;
  const f = floor(), cnt = {};
  for (const it of f.items) cnt[it.t] = (cnt[it.t] || 0) + 1;
  for (const el of $('cards').querySelectorAll('.cm-card')) {
    const n = el.dataset.ref.startsWith('X-') ? cnt[el.dataset.t] || 0 : f.items.filter((it) => it.ref === el.dataset.ref).length;
    const c = el.querySelector('.cnt'); c.hidden = !n; c.textContent = n;
    el.classList.toggle('armed', !!(S.armed && S.armed.ref === el.dataset.ref));
  }
}
function arm(spec) {
  if (S.v3) toggle3D(false);
  if (S.tool !== 'select') { S.tool = 'select'; renderTools(); }
  S.armed = { ...spec, n: 0 }; S.sel = null; renderBanner(); render();
}
function disarm(silent) { if (!S.armed) return; S.armed = null; renderBanner(); if (!silent) render(); }
function renderBanner() {
  const b = $('banner');
  if (S.armed) {
    const th = thumbOf(S.armed.t);
    b.innerHTML = `${th ? `<img class="mini" src="${th}" alt="">` : ''}<span><b>${esc(typeName(S.armed.t))}</b> · 바닥을 누르면 놓여요${S.armed.n ? ` (${S.armed.n}개 놓음)` : ''}</span><button data-b="done">다 했어요</button>`;
    b.hidden = false; return;
  }
  if (HINT[S.tool]) { b.innerHTML = `<span>${HINT[S.tool]}</span><button data-b="tool">다 했어요</button>`; b.hidden = false; return; }
  b.hidden = true;
}
// 카드 끌어서 놓기 (터치: 위로 끌면 시작 · 옆으로는 목록 넘기기 / 마우스: 어느 쪽이든)
let CD = null;
$('cards').addEventListener('pointerdown', (e) => {
  const card = e.target.closest('.cm-card'); if (!card) return;
  CD = { card, x0: e.clientX, y0: e.clientY, id: e.pointerId, drag: false, mouse: e.pointerType === 'mouse' };
});
window.addEventListener('pointermove', (e) => {
  if (!CD || e.pointerId !== CD.id) return;
  const dx = e.clientX - CD.x0, dy = e.clientY - CD.y0;
  if (!CD.drag) {
    if (CD.mouse ? Math.hypot(dx, dy) > 6 : (dy < -10 && Math.abs(dy) > Math.abs(dx))) {
      CD.drag = true; const g = $('dragGhost'), th = thumbOf(CD.card.dataset.t);
      g.innerHTML = th ? `<img src="${th}" alt="">` : NOIMG; g.hidden = false;
      try { CD.card.setPointerCapture(e.pointerId); } catch {}
    } else return;
  }
  const g = $('dragGhost'); g.style.left = e.clientX + 'px'; g.style.top = e.clientY + 'px';
  e.preventDefault();
});
window.addEventListener('pointerup', (e) => {
  if (!CD || e.pointerId !== CD.id) return;
  const c = CD; CD = null; $('dragGhost').hidden = true;
  const spec = CARD_SPECS[c.card.dataset.ref]; if (!spec) return;
  if (!c.drag) { S.taps++; if (S.armed && S.armed.ref === spec.ref) disarm(); else arm(spec); return; }
  const r = stage.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom || S.v3) return;
  S.taps++;
  const w = toW(e.clientX, e.clientY), it = addItem(spec, w[0], w[1]);
  if (it) { S.sel = { k: 'item', id: it.id }; disarm(true); changed(); }
});
window.addEventListener('pointercancel', (e) => { if (CD && e.pointerId === CD.id) { CD = null; $('dragGhost').hidden = true; } });

// ---------- 창(시트) ----------
function sheet(html, onClick, opt = {}) {
  const bg = $('sheetBg'), sh = $('sheet');
  sh.innerHTML = html; bg.hidden = false; bg.dataset.lock = opt.lock ? '1' : '';
  sh.onclick = (e) => { const b = e.target.closest('[data-s]'); if (b) onClick(b.dataset.s, b, e); };
  sh.oninput = opt.onInput || null;
  const first = sh.querySelector('[autofocus]'); if (first && matchMedia('(min-width:761px)').matches) first.focus();
}
function closeSheet() { $('sheetBg').hidden = true; $('sheet').innerHTML = ''; }
$('sheetBg').addEventListener('click', (e) => { if (e.target === $('sheetBg') && !$('sheetBg').dataset.lock) closeSheet(); });
const stepper = (id, v, lab, unit = 'm') => `<div class="cm-num"><label for="${id}">${lab}</label><div class="cm-step"><button type="button" data-s="dec:${id}" aria-label="${lab} 줄이기">−</button><input id="${id}" type="text" inputmode="decimal" value="${v}"><button type="button" data-s="inc:${id}" aria-label="${lab} 늘이기">+</button></div><span class="eq">${unit}</span></div>`;
function stepIn(cmd, step = 0.5, min = 2, max = 200) {
  const [op, id] = cmd.split(':'); const el = $(id); let v = parseFloat(el.value) || 0;
  v = op === 'inc' ? v + step : v - step; el.value = String(Math.max(min, Math.min(max, Math.round(v * 10) / 10))); el.dispatchEvent(new Event('input', { bubbles: true }));
}
const shapeSvg = (O) => { const [x0, y0, x1, y1] = outlineBounds(O), k = Math.min(140 / (x1 - x0), 60 / (y1 - y0)); return `<svg viewBox="-4 -4 ${(x1 - x0) * k + 8} ${(y1 - y0) * k + 8}" preserveAspectRatio="xMinYMid meet"><path d="M${O.map((p) => `${(p[0] - x0) * k} ${(p[1] - y0) * k}`).join('L')}Z"/></svg>`; };

function openStart() {
  const cards = PRESETS.map((p) => `<button class="cm-start" data-s="p:${p.k}">${shapeSvg(p.make()[0].outline)}<b>${p.t}</b><small>${p.sub}</small></button>`).join('');
  sheet(`<h3>센터 바닥부터 만들어요</h3><p class="sub">비슷한 넓이를 고르면 바닥이 바로 생겨요. 나중에 테두리를 끌어서 바꿀 수 있어요.</p>
    <div class="cm-starts">${cards}<div class="cm-start custom"><b>직접 넣기</b><small>가로·세로를 m로 넣어요</small>${stepper('sw', 20, '가로')}${stepper('sd', 15, '세로')}<small id="spy"></small>
    <div class="btns" style="margin-top:6px"><button class="go" data-s="custom">이 크기로 만들기</button></div></div></div>`, (k) => {
    if (k.startsWith('p:')) { const p = PRESETS.find((x) => x.k === k.slice(2)); startWith(p.make()); return; }
    if (k.startsWith('inc:') || k.startsWith('dec:')) return stepIn(k);
    if (k === 'custom') { const w = parseFloat($('sw').value), d = parseFloat($('sd').value); if (!(w >= 3 && d >= 3)) return toast('가로·세로는 3m 이상으로 넣어 주세요'); startWith([newFloor('1층', rectO(r3(w), r3(d)))]); }
  }, { lock: true, onInput: () => { const w = parseFloat($('sw').value) || 0, d = parseFloat($('sd').value) || 0; $('spy').textContent = `= ${(w * d).toFixed(0)}㎡ · 약 ${((w * d) / PY).toFixed(0)}평`; } });
  $('sheet').oninput();
}
function startWith(floors) {
  closeSheet(); S.map = { v: 1, floors, cur: floors[0].id }; S.fid = floors[0].id; S.hist = []; S.fut = [];
  fit(); changed();
  if (!localStorage.getItem('cm:coach')) setTimeout(() => coach(0), 300);
}
function openShapeSheet() {
  const f = floor(), [x0, y0, x1, y1] = outlineBounds(f.outline), W0 = r3(x1 - x0), D0 = r3(y1 - y0);
  let corner = '', cw = 4, cd = 4;
  if (f.outline.length === 6) { corner = 'tr'; }
  const draw = () => {
    sheet(`<h3>바닥 모양·크기</h3><p class="sub">지금 ${W0} × ${D0}m · ${polyArea(f.outline).toFixed(0)}㎡(약 ${(polyArea(f.outline) / PY).toFixed(0)}평). 바닥 테두리를 손으로 끌어도 돼요.</p>
      ${stepper('hw', W0, '가로')}${stepper('hd', D0, '세로')}
      <div class="cm-chips">${[['', '네모'], ['tr', 'ㄱ자 (오른쪽 위 비움)'], ['tl', '왼쪽 위 비움'], ['br', '오른쪽 아래 비움'], ['bl', '왼쪽 아래 비움']].map(([k, t]) => `<button class="cm-chip${corner === k ? ' on' : ''}" data-s="c:${k}">${t}</button>`).join('')}</div>
      ${corner ? stepper('cw', cw, '비울 가로') + stepper('cd', cd, '비울 세로') : ''}
      <div class="btns"><button class="sub" data-s="close">닫기</button><button class="go" data-s="apply">바꾸기</button></div>`, (k) => {
      if (k.startsWith('inc:') || k.startsWith('dec:')) return stepIn(k, 0.5, 1);
      if (k.startsWith('c:')) { corner = k.slice(2); if ($('cw')) { cw = +$('cw').value; cd = +$('cd').value; } const w = $('hw').value, d = $('hd').value; draw(); $('hw').value = w; $('hd').value = d; return; }
      if (k === 'close') { closeSheet(); return; }
      if (k === 'apply') {
        const w = parseFloat($('hw').value), d = parseFloat($('hd').value), c1 = corner ? parseFloat($('cw').value) : 0, c2 = corner ? parseFloat($('cd').value) : 0;
        if (!(w >= 2 && d >= 2) || (corner && !(c1 > 0 && c2 > 0 && c1 < w - 1 && c2 < d - 1))) return toast('숫자를 다시 확인해 주세요');
        snap(); f.outline = cutO(r3(w), r3(d), r3(c1), r3(c2), corner);
        for (const dd of f.doors) { const ne = nearestEdge([dd.x, dd.y], f, 3); if (ne) Object.assign(dd, doorOn(ne, dd.w)); }
        closeSheet(); fit(); changed(); const nb = S.bad.size; if (nb) toast(`바닥 밖으로 나간 기구 ${nb}개가 빨간색이에요. 옮겨 주세요.`);
      }
    });
  };
  draw();
}
function openZoneSheet(z, isNew) {
  const presets = ['프리웨이트존', '머신존', '유산소존', '하체존', '상체존', '스트레칭존', 'PT존', '카운터', '탈의실', '샤워실'];
  sheet(`<h3>구역 이름</h3><p class="sub">고르거나 직접 써 주세요.</p><div class="cm-chips">${presets.map((p) => `<button class="cm-chip${z.name === p ? ' on' : ''}" data-s="n:${p}">${p}</button>`).join('')}</div>
    <input class="cm-text" id="zn" type="text" maxlength="20" placeholder="예: 여성 전용존" value="${esc(z.name)}" autofocus>
    <div class="btns"><button class="sub" data-s="cancel">${isNew ? '이름 없이 두기' : '닫기'}</button><button class="go" data-s="ok">정하기</button></div>`, (k) => {
    if (k.startsWith('n:')) { $('zn').value = k.slice(2); return; }
    if (k === 'cancel') { closeSheet(); return; }
    if (k === 'ok') { const v = $('zn').value.trim().slice(0, 20); if (v !== z.name) { if (!isNew) snap(); z.name = v; changed(); } closeSheet(); }
  });
}
function openFloorSheet(fl) {
  const names = ['1층', '2층', '3층', '중층', 'B1', 'B2', '옥상'];
  sheet(`<h3>층 이름</h3><div class="cm-chips">${names.map((n) => `<button class="cm-chip${fl.name === n ? ' on' : ''}" data-s="n:${n}">${n}</button>`).join('')}</div>
    <input class="cm-text" id="fn" type="text" maxlength="12" value="${esc(fl.name)}">
    <div class="btns"><button class="go" data-s="ok">정하기</button></div>
    <div class="cm-menu"><button data-s="shape">${ico('shape')}바닥 모양·크기 바꾸기</button>${S.map.floors.length > 1 ? `<button class="danger" data-s="del">${ico('del')}이 층 지우기</button>` : ''}</div>`, (k) => {
    if (k.startsWith('n:')) { $('fn').value = k.slice(2); return; }
    if (k === 'ok') { const v = $('fn').value.trim().slice(0, 12) || fl.name; if (v !== fl.name) { snap(); fl.name = v; changed(); } closeSheet(); return; }
    if (k === 'shape') { closeSheet(); setTool('shape'); return; }
    if (k === 'del') {
      sheet(`<h3>${esc(fl.name)}을 지울까요?</h3><p class="sub">이 층의 기구 ${fl.items.length}개도 함께 지워져요. 위의 «되돌리기»로 다시 살릴 수 있어요.</p><div class="btns"><button class="sub" data-s="no">아니요</button><button class="danger" data-s="yes">지우기</button></div>`, (k2) => {
        if (k2 === 'yes') { snap(); S.map.floors = S.map.floors.filter((x) => x.id !== fl.id); S.fid = S.map.floors[0].id; S.sel = null; closeSheet(); fit(); changed(); toast('층을 지웠어요', true); } else closeSheet();
      });
    }
  });
}
function openMore() {
  sheet(`<h3>더보기</h3><div class="cm-menu">
    <button data-s="import">${ico('import')}우리 센터 기구 한 번에 불러오기</button>
    <button data-s="shape">${ico('shape')}바닥 모양·크기</button>
    <button data-s="pub">${ico('eye')}고객에게 공개</button>
    <button data-s="help">${ico('help')}따라 하기 안내 다시 보기</button>
    <button class="danger" data-s="reset">${ico('reset')}처음부터 다시 만들기</button></div>`, (k) => {
    closeSheet();
    if (k === 'import') openImport();
    if (k === 'shape') setTool('shape');
    if (k === 'pub') publish();
    if (k === 'help') coach(0);
    if (k === 'reset') sheet(`<h3>처음부터 다시 만들까요?</h3><p class="sub">지금 맵은 «되돌리기»로 다시 살릴 수 있어요. 고객에게 공개한 맵은 바뀌지 않아요.</p><div class="btns"><button class="sub" data-s="no">아니요</button><button class="danger" data-s="yes">다시 만들기</button></div>`, (k2) => { if (k2 === 'yes') { snap(); const h = S.hist; openStart(); S.hist = h; } else closeSheet(); });
  });
}
function brandTree(onlyType) {
  const t = {};
  for (const x of DICT) { if (x.b === '기타' || (onlyType && x.t !== onlyType)) continue; ((t[x.b] = t[x.b] || {})[x.l || '기타 라인'] = t[x.b][x.l || '기타 라인'] || []).push(x); }
  return t;
}
function modelRow(x) { const th = thumbOf(x.t); return `<button class="cm-row" data-s="m:${esc(x.id)}">${th ? `<img src="${th}" alt="">` : NOIMG}<span class="tx"><b>${esc(x.b === '기타' ? typeName(x.t) : x.m)}</b><small>${esc(typeName(x.t))} · ${fmtM(x.W)}×${fmtM(x.D)}×${fmtM(x.H)}m${x.est ? ' · 치수 추정' : ''}${x.old ? ' · 단종' : ''}${(sizeGap(x) || {}).far ? ' · 3D 모형과 크기 차이 큼' : ''}</small></span><span class="go">고르기</span></button>`; }
function openBrandSheet(onPick, onlyType) {
  const tree = brandTree(onlyType); let b = null, l = null;
  const draw = () => {
    let body = '';
    if (!b) {
      const brands = Object.keys(tree).sort((x, y) => x.localeCompare(y));
      body = `<div class="cm-list">${onlyType ? `<button class="cm-row" data-s="m:X-${onlyType}"><span class="tx"><b>기타 브랜드 (브랜드 모름)</b><small>${esc(typeName(onlyType))} 보통 크기</small></span><span class="go">고르기</span></button>` : `<button class="cm-row" data-s="other"><span class="tx"><b>기타 브랜드</b><small>브랜드 없는 기구 · 종류로 고르기</small></span><span class="go">›</span></button>`}`
        + brands.map((x) => `<button class="cm-row" data-s="b:${esc(x)}"><span class="tx"><b>${esc(x)}</b><small>${Object.values(tree[x]).reduce((a, v) => a + v.length, 0)}개 모델</small></span><span class="go">›</span></button>`).join('') + '</div>';
    } else if (b === '기타') {
      body = `<div class="cm-crumb"><button data-s="home">브랜드</button>›<span>기타 브랜드</span></div><div class="cm-list">${TYPE_LIST.map((t) => DICT_BY['X-' + t.c]).filter(Boolean).map(modelRow).join('')}</div>`;
    } else if (!l) {
      const lines = Object.keys(tree[b]);
      if (lines.length === 1) { l = lines[0]; return draw(); }
      body = `<div class="cm-crumb"><button data-s="home">브랜드</button>›<span>${esc(b)}</span></div><div class="cm-list">${lines.map((x) => `<button class="cm-row" data-s="l:${esc(x)}"><span class="tx"><b>${esc(x)}</b><small>${tree[b][x].length}개 모델</small></span><span class="go">›</span></button>`).join('')}</div>`;
    } else {
      body = `<div class="cm-crumb"><button data-s="home">브랜드</button>›<button data-s="b:${esc(b)}">${esc(b)}</button>›<span>${esc(l)}</span></div><div class="cm-list">${tree[b][l].map(modelRow).join('')}</div>`;
    }
    sheet(`<h3>${onlyType ? `${esc(typeName(onlyType))} 모델 고르기` : '브랜드로 찾기'}</h3><p class="sub">실제 치수대로 맵에 들어가요.</p>${body}<div class="btns"><button class="sub" data-s="close">닫기</button></div>`, (k) => {
      if (k === 'close') return closeSheet();
      if (k === 'home') { b = null; l = null; return draw(); }
      if (k === 'other') { b = '기타'; return draw(); }
      if (k.startsWith('b:')) { b = k.slice(2); l = null; return draw(); }
      if (k.startsWith('l:')) { l = k.slice(2); return draw(); }
      if (k.startsWith('m:')) { const x = DICT_BY[k.slice(2)]; if (x) { closeSheet(); onPick(specOf(x)); } }
    });
    $('sheet').scrollTop = 0;
  };
  draw();
}
function openModelSheet(it) {
  openBrandSheet((sp) => {
    snap(); Object.assign(it, { ref: sp.ref, t: sp.t, b: sp.b, m: sp.m, W: sp.W, D: sp.D, H: sp.H }); if (!canFlip(it.t, it.ref)) delete it.fl;
    settle(it, '크기가 바뀌어 가까운 빈자리로 옮겼어요'); changed(); const g = sizeGap(it);
    toast(`${sp.b === '기타' ? '기타 브랜드' : sp.m}(으)로 바꿨어요${g && g.far ? ` · 기본 3D 모형보다 ${g.txt}예요. 다른 종류가 아닌지 확인해 주세요.` : ''}`);
  }, it.t);
}
async function openImport() {
  let ms;
  try { ms = await store.machines(); } catch (e) { return toast('기구 목록을 못 불러왔어요. 잠시 뒤 다시 눌러 주세요.'); }
  const onMap = new Set(S.map.floors.flatMap((f) => f.items.map((i) => i.qr)).filter(Boolean));
  const rows = ms.map((m) => ({ ...m, done: onMap.has(m.code), on: !onMap.has(m.code) && !!DICT_BY[m.ref] }));
  const draw = () => {
    const n = rows.filter((r) => r.on).length;
    sheet(`<h3>우리 센터 기구 불러오기</h3><p class="sub">기구 QR에 등록한 ${rows.length}대예요. 고른 기구를 지금 층(${esc(floor().name)})의 빈자리에 차례로 놓아요.</p>
      <div class="cm-chips"><button class="cm-chip" data-s="all">모두 고르기</button><button class="cm-chip" data-s="none">모두 빼기</button></div>
      <div class="cm-list">${rows.map((r, i) => { const x = DICT_BY[r.ref], th = x ? thumbOf(x.t) : '';
        return `<button class="cm-row${r.on ? ' on' : ''}" data-s="t:${i}" ${r.done || !x ? 'disabled style="opacity:.5"' : ''}><span class="chk"><svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7"/></svg></span>${th ? `<img src="${th}" alt="">` : ''}<span class="tx"><b>${r.num ? r.num + '번 · ' : ''}${esc(r.name)}</b><small>${r.done ? '이미 맵에 있어요' : x ? `${esc(x.b === '기타' ? '기타 브랜드' : x.b)} · ${fmtM(x.W)}×${fmtM(x.D)}m${r.zone ? ' · ' + esc(r.zone) : ''}` : '사전에 없는 기구'}</small></span></button>`; }).join('')}</div>
      <div class="btns"><button class="sub" data-s="close">닫기</button><button class="go" data-s="go" ${n ? '' : 'disabled'}>${n}대 맵에 놓기</button></div>`, (k) => {
      if (k === 'close') return closeSheet();
      if (k === 'all') { rows.forEach((r) => { r.on = !r.done && !!DICT_BY[r.ref]; }); return draw(); }
      if (k === 'none') { rows.forEach((r) => { r.on = false; }); return draw(); }
      if (k.startsWith('t:')) { const r = rows[+k.slice(2)]; if (!r.done && DICT_BY[r.ref]) r.on = !r.on; const st = $('sheet').scrollTop; draw(); $('sheet').scrollTop = st; return; }
      if (k === 'go') { closeSheet(); placeMany(rows.filter((r) => r.on)); }
    });
  };
  draw();
}
function placeMany(rows) {
  const f = floor(); snap();
  const [x0, y0, x1, y1] = outlineBounds(f.outline); let ok = 0, fail = 0, far = 0;
  rows.sort((a, b) => String(a.zone || '').localeCompare(String(b.zone || '')) || (a.num || 0) - (b.num || 0));
  for (const r of rows) {
    const sp = { ...specOf(DICT_BY[r.ref]), qr: r.code };
    const it = { id: uid('i'), ref: sp.ref, t: sp.t, b: sp.b, m: sp.m, W: sp.W, D: sp.D, H: sp.H, r: 0, x: 0, y: 0, qr: r.code };
    let placed = false; const obs = obstacles(f, null);
    for (let y = y0 + it.D / 2000 + 0.3; y < y1 && !placed; y += 0.25) for (let x = x0 + it.W / 2000 + 0.3; x < x1 && !placed; x += 0.25) {
      it.x = r3(x); it.y = r3(y);
      // 기구끼리 30cm 띄우기: 조금 넓힌 상자로 먼저 본다
      const wide = { ...it, W: it.W + 600, D: it.D + 600 };
      if (fits(it, f, obs) && !obs.some((o) => sat(itemPoly(wide, EPS), o.P))) placed = true;
    }
    if (!placed) { const p = nearestFree(it, f, (x0 + x1) / 2, (y0 + y1) / 2); if (p) { it.x = p[0]; it.y = p[1]; placed = true; } }
    if (placed) { f.items.push(it); ok++; if ((sizeGap(it) || {}).far) far++; } else fail++;
  }
  changed(); toast((fail ? `${ok}대를 놓았어요. ${fail}대는 빈자리가 없어 못 놓았어요.` : `${ok}대를 빈자리에 놓았어요. 끌어서 자리를 맞춰 주세요.`) + (far ? ` ${far}대는 기본 3D 모형과 크기 차이가 커요(눌러서 종류 확인).` : ''));
}
async function publish() {
  try { await store.publish(S.map); S.pub = JSON.parse(JSON.stringify(S.map)); S.save = 'ok'; updateBtns(); toast('고객 화면에 공개했어요'); }
  catch (e) { toast('공개하지 못했어요. 잠시 뒤 다시 눌러 주세요.'); }
}

// ---------- 3D ----------
let V3 = null;
async function toggle3D(on = !S.v3) {
  S.v3 = on; S.sel = null; disarm(true);
  $('v3').hidden = !on; svg.style.visibility = on ? 'hidden' : ''; $('tools').style.display = on ? 'none' : ''; $('tray').style.display = on ? 'none' : '';
  $('banner').hidden = true; document.querySelector('.cm-zoom').hidden = on;
  if (on) {
    try {
      if (!V3) { const mod = await import(`./cm3d.js`); V3 = await mod.mount($('v3'), { base: `${A}models/` }); }
      await V3.show(floor(), TYPES, NT);
    } catch (e) { console.error(e); toast('3D를 열지 못했어요'); }
  }
  render(); renderBanner();
}

// ---------- 처음 안내(3단계) ----------
const COACH = [
  { el: 'tray', t: '아래에서 기구를 골라 바닥으로 끌어다 놓아요. 눌러서 고른 뒤 바닥을 눌러도 돼요.' },
  { el: 'stage', t: '놓은 기구를 누르면 돌리기·복사·지우기가 나와요. 겹치면 빨갛게 보이고 빈자리로 옮겨져요.' },
  { el: 'viewBtn', t: '저장은 저절로 돼요. «3D로 보기»를 누르면 입체로 봐요.' },
];
function coach(i) {
  const c = $('coach');
  if (i >= COACH.length) { c.hidden = true; c.innerHTML = ''; localStorage.setItem('cm:coach', '1'); return; }
  const st = COACH[i], el = $(st.el), r = el.getBoundingClientRect(), pad = 6;
  const hole = { l: r.left - pad, t: r.top - pad, w: r.width + pad * 2, h: r.height + pad * 2 };
  c.hidden = false;
  c.innerHTML = `<div class="hole" style="left:${hole.l}px;top:${hole.t}px;width:${hole.w}px;height:${hole.h}px"></div><div class="tip" id="tip"><div class="n">${i + 1} / ${COACH.length}</div><p>${st.t}</p><div class="b"><button data-c="skip">건너뛰기</button><button class="go" data-c="next">${i === COACH.length - 1 ? '시작하기' : '다음'}</button></div></div>`;
  const tip = $('tip'), tw = tip.offsetWidth, th = tip.offsetHeight, vw = innerWidth, vh = innerHeight;
  let top = hole.t + hole.h + 10; if (top + th > vh - 8) top = hole.t - th - 10; if (top < 8) top = Math.min(vh - th - 8, hole.t + 16);
  tip.style.top = top + 'px'; tip.style.left = Math.max(12, Math.min(vw - tw - 12, hole.l + hole.w / 2 - tw / 2)) + 'px';
  c.onclick = (e) => { const b = e.target.closest('[data-c]'); if (!b) return; S.taps++; if (b.dataset.c === 'skip') coach(99); else coach(i + 1); };
}

// ---------- 알림 ----------
let toastT = 0;
function toast(msg, withUndo) {
  const t = $('toast'); t.innerHTML = esc(msg) + (withUndo ? '<button data-t="undo">되돌리기</button>' : ''); t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, withUndo ? 4000 : 2400);
}
$('toast').addEventListener('click', (e) => { if (e.target.closest('[data-t=undo]')) { $('toast').hidden = true; undo(); } });

// ---------- 단추 연결 ----------
$('tools').addEventListener('click', (e) => { const b = e.target.closest('[data-tool]'); if (b) { S.taps++; setTool(S.tool === b.dataset.tool && b.dataset.tool !== 'select' ? 'select' : b.dataset.tool); } });
$('selbar').addEventListener('pointerdown', (e) => e.stopPropagation());
$('selbar').addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) { S.taps++; act(b.dataset.act); } });
$('banner').addEventListener('click', (e) => { const b = e.target.closest('[data-b]'); if (!b) return; S.taps++; if (b.dataset.b === 'done') disarm(); else setTool('select'); renderBanner(); });
$('undoBtn').onclick = () => { S.taps++; undo(); };
$('redoBtn').onclick = () => { S.taps++; redo(); };
$('viewBtn').onclick = () => { S.taps++; toggle3D(); };
$('pubBtn').onclick = () => { S.taps++; publish(); };
$('moreBtn').onclick = () => { S.taps++; openMore(); };
$('saveChip').onclick = () => { if (S.save === 'err') doSave(); };
$('zIn').onclick = () => zoomAt(1.3, stage.clientWidth / 2, stage.clientHeight / 2);
$('zOut').onclick = () => zoomAt(1 / 1.3, stage.clientWidth / 2, stage.clientHeight / 2);
$('zFit').onclick = () => fit();
$('brandBtn').onclick = () => { S.taps++; openBrandSheet((sp) => arm(sp)); };
$('tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (!b) return; S.taps++; S.tab = b.dataset.tab; S.q = ''; $('q').value = ''; renderTabs(); renderCards(); $('cards').scrollLeft = 0; });
$('q').addEventListener('input', () => { S.q = $('q').value; renderCards(); $('cards').scrollLeft = 0; });
$('floors').addEventListener('click', (e) => {
  const b = e.target.closest('[data-fl]'); if (!b) return; S.taps++;
  if (b.dataset.fl === '+') {
    snap(); const cur = floor(), n = S.map.floors.length + 1, f = newFloor(`${n}층`, JSON.parse(JSON.stringify(cur.outline))); f.doors = [];
    S.map.floors.push(f); S.fid = f.id; S.sel = null; fit(); changed(); toast(`${f.name}을 만들었어요. 층 이름을 누르면 바꿀 수 있어요.`); return;
  }
  if (b.dataset.fl === S.fid) return openFloorSheet(floor());
  S.fid = b.dataset.fl; S.sel = null; S.map.cur = S.fid; fit(); if (S.v3 && V3) V3.show(floor(), TYPES, NT); changed();
});
window.addEventListener('keydown', (e) => {
  if (e.target.closest && e.target.closest('input,textarea')) return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  if (mod && e.key.toLowerCase() === 'd' && S.sel) { e.preventDefault(); act('copy'); return; }
  if ((e.key === 'Delete' || e.key === 'Backspace') && S.sel) { e.preventDefault(); act('del'); return; }
  if (e.key.toLowerCase() === 'r' && S.sel) { act('rot'); return; }
  if (e.key === 'Escape') { if (!$('sheetBg').hidden && !$('sheetBg').dataset.lock) closeSheet(); else if (S.armed) disarm(); else if (S.tool !== 'select') setTool('select'); else { S.sel = null; render(); } }
});
let rzT = 0; new ResizeObserver(() => { clearTimeout(rzT); rzT = setTimeout(() => { if (S.map) render(); }, 60); }).observe(stage);

// 시험용 창구(자동 확인에서 상태를 읽는다)
window.__cm = { S, renders: 0, saves: 0, toS, toW, fits, floor: () => floor(), itemPoly, typeName, labels: () => S.labels, labelStat: () => S.labelStat, fit, render, undo, redo, setTool, act, addItem, changed, otherSpec, DICT: () => DICT_BY };

// ---------- 시작 ----------
(async function init() {
  if (CFG.back) $('backLink').href = CFG.back; else $('backLink').style.display = 'none';
  renderTools(); renderTabs();
  try { await loadDict(); } catch (e) { toast('기구 사전을 못 불러왔어요. 새로 고침해 주세요.'); return; }
  renderCards();
  let got = {}; try { got = await store.load(); } catch (e) { toast('저장된 맵을 못 불러왔어요.'); }
  $('centerName').textContent = got.name || CFG.centerName || '';
  S.pub = got.pub || null;
  if (got.draft && got.draft.floors && got.draft.floors.length) { S.map = got.draft; S.fid = S.map.cur && S.map.floors.some((f) => f.id === S.map.cur) ? S.map.cur : S.map.floors[0].id; fit(); updateBtns(); }
  else openStart();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => S.map && render());
  window.__cm.ready = true;
})();
