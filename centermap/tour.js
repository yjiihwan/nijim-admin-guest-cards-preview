// 손님 «센터 둘러보기» — 층 고르기·부위 강조(개수)·기구 카드(사진·부위·사용법 영상·운동, 스프링 판)
const lib = import('./tour3d.js?v=5'); lib.catch(() => {});   // 못 받으면 main 에서 안내 글로 — 맨 위 import 로 두면 화면 전체가 «불러오는 중»에서 멈춤
const CFG = Object.assign({ mode: 'local', center: 'preview', centerName: '', assets: '', base: '', back: '' }, window.TOUR_CONFIG || {});
const A = CFG.assets, $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const Q = new URLSearchParams(location.search);

// 부위 단추 → 근육 이름(기구사전 primary/secondary 값)
const GROUPS = [
  ['chest', '가슴', ['가슴']], ['back', '등', ['등']], ['shoulder', '어깨', ['어깨']],
  ['leg', '하체', ['대퇴사두', '햄스트링', '엉덩이', '종아리', '내전근', '외전근']],
  ['arm', '팔', ['이두', '삼두', '전완']], ['core', '복근', ['복근', '허리']], ['cardio', '유산소', ['심폐']],
];
const S = { map: null, types: {}, det: {}, names: {}, photos: {}, group: null, floor: 'all', view: '3d', sel: null, labelStat: null, source: '' };

const say = (msg) => Object.assign(new Error(msg), { say: msg });   // 손님에게 그대로 보여 줄 글이 있는 오류
async function loadData() {
  const types = await fetch(`${A}data/types.json`).then((r) => r.json());
  for (const t of types.types) S.types[t.c] = t;
  S.nt = new Set(types.nt || []);   // 맞는 3D 틀이 없는 사전 줄 → 상자
  if (CFG.mode === 'api') {
    const r = await fetch(`${CFG.base}/api/pub/centermap/${encodeURIComponent(CFG.center)}`);
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.map) throw say(j.error || '센터 맵이 아직 없어요.');
    S.map = j.map; S.names = j.names || {}; S.photos = j.photos || {}; S.det = j.detail || {}; CFG.centerName = j.center || CFG.centerName; S.source = 'api';
    return;
  }
  const det = await fetch(`${A}data/tour_dict.json`).then((r) => r.json());
  S.det = det.rows;
  let pub = null;
  if (!Q.has('sample')) { try { pub = JSON.parse(localStorage.getItem(`cm:${CFG.center}:pub`) || 'null'); } catch { pub = null; } }
  if (pub && pub.floors && pub.floors.some((f) => f.items.length)) { S.map = pub; S.source = 'editor'; }
  else { S.map = await fetch(`${A}data/tour_sample.json`).then((r) => r.json()); S.source = 'sample'; }
}

// 기구 한 대의 정보: 이름(센터가 붙인 이름 > 종류 이름), 부위(모델 > 종류), 운동, 영상
const short = (s) => String(s).replace(/\s*\([^)]*\)\s*/g, '').trim();
function info(it) {
  const t = S.types[it.t] || { n: it.t, p: [], s: [] }, d = S.det[it.ref];
  const pri = d && d[0].length ? d[0] : t.p || [], sec = d && d[0].length ? d[1] : t.s || [];
  const name = S.names[it.id] || t.n;
  return { name, label: short(S.names[it.id] || t.n), type: t.n, brand: it.b === '기타' ? '' : it.b, model: it.b === '기타' ? '' : String(it.m || '').startsWith(it.b + ' ') ? it.m.slice(it.b.length + 1) : it.m, pri, sec, ex: d ? d[2] : [], video: d ? d[3] : '', img: S.photos[it.id] || (t.tpl ? `${A}card/${it.t}.png` : ''), tpl: !!t.tpl };
}
const allItems = () => S.map.floors.flatMap((f) => f.items.map((it) => ({ it, floor: f })));
const visItems = () => allItems().filter((x) => S.floor === 'all' || x.floor.id === S.floor);
// 부위별 개수: 주 부위가 그 부위 = 주, 아니고 보조 부위가 그 부위 = 같이 쓰는 기구
function levelsFor(gk) {
  const g = GROUPS.find((x) => x[0] === gk); if (!g) return null;
  const m = new Map();
  for (const { it } of visItems()) { const i = info(it); if (i.pri.some((p) => g[2].includes(p))) m.set(it.id, 'main'); else if (i.sec.some((p) => g[2].includes(p))) m.set(it.id, 'sub'); }
  return m;
}
function countOf(gk) { const m = levelsFor(gk); let a = 0, b = 0; for (const v of m.values()) v === 'main' ? a++ : b++; return { main: a, sub: b }; }

let T;
function renderFloors() {
  const fs = S.map.floors.filter((f) => f.items.length || S.map.floors.length === 1);
  if (fs.length < 2) { $('floors').innerHTML = ''; return; }
  $('floors').innerHTML = [['all', '전체'], ...fs.map((f) => [f.id, f.name])].map(([k, n]) => `<button type="button" data-f="${esc(k)}" class="${S.floor === k ? 'on' : ''}" aria-pressed="${S.floor === k}">${esc(n)}</button>`).join('');
}
function renderParts() {
  $('parts').innerHTML = GROUPS.map(([k, n]) => { const c = countOf(k), tot = c.main + c.sub; return `<button type="button" role="tab" data-g="${k}" class="${S.group === k ? 'on' : ''}${tot ? '' : ' zero'}" aria-selected="${S.group === k}">${n}<small>${tot}</small></button>`; }).join('');
  const el = $('count');
  if (!S.group) { el.hidden = true; el.innerHTML = ''; return; }
  const g = GROUPS.find((x) => x[0] === S.group), c = countOf(S.group);
  el.hidden = false;
  const a = c.main ? `<i></i><span>${g[1]} 기구 <b data-n="main">${c.main}</b>대</span>` : '', bb = c.sub ? `<i class="s"></i><span>같이 쓰는 기구 <b data-n="sub">${c.sub}</b>대</span>` : '';
  el.innerHTML = a && bb ? `${a}<span>+</span>${bb}` : a || bb || `<span>이 층에는 ${g[1]} 기구가 없어요</span>`;
}
function applyHighlight() { T.highlight(S.group ? levelsFor(S.group) : null); }

// ---------- 층 이름표(전체 보기) ----------
let raf = 0;
const relabel = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; renderFloorNames(); renderLabels(); }); };
function renderFloorNames() {
  if (S.floor !== 'all' || S.map.floors.length < 2) { $('flab').innerHTML = ''; return; }
  $('flab').innerHTML = T.floorLabelPos().map((f) => { const above = f.bb[1] > 110; return `<span class="tr-fl${above ? '' : ' in'}" style="left:${(f.bb[0] + f.bb[2]) / 2}px;top:${above ? f.bb[1] : f.bb[1] + 4}px">${esc(f.name)}</span>`; }).join('');
}
// 위에서 보기도 3D 처럼 지도만 (형 12-20 «이름 띄우지 말고») — 기구는 눌러서 카드로 본다
function renderLabels() {
  $('labels').innerHTML = ''; $('lines').innerHTML = '';
  S.labelStat = S.view === 'top' ? { visible: visItems().length, n: 0, labels: [] } : null;
}
// 위에서 보기 누르기: 작은 기구도 손가락(44px)으로 눌리게 눌리는 범위를 넓히고, 겹치면 가장 가까운 기구
const TAP = 44;
function pickTop(hitId, pt) {
  if (!pt) return hitId;
  let best = null, bd = Infinity;
  for (const id of T.ids()) {
    const s = T.screenOf(id); if (!s) continue;
    const [x0, y0, x1, y1] = s.bb, px = Math.max(0, (TAP - (x1 - x0)) / 2), py = Math.max(0, (TAP - (y1 - y0)) / 2);
    if (pt.x < x0 - px || pt.x > x1 + px || pt.y < y0 - py || pt.y > y1 + py) continue;
    const edge = Math.hypot(Math.max(x0 - pt.x, 0, pt.x - x1), Math.max(y0 - pt.y, 0, pt.y - y1));
    const d = (id === hitId ? -1 : edge) * 1e4 + Math.hypot(pt.x - s.c[0], pt.y - s.c[1]);
    if (d < bd) { bd = d; best = id; }
  }
  return best || hitId;
}

// ---------- 기구 카드 ----------
const ICO_PLAY = '<svg width="18" height="18" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="rgba(255,255,255,.22)"/><path d="M10 8l6 4-6 4z" fill="#fff"/></svg>';
const ICO_X = '<svg width="14" height="14" viewBox="0 0 14 14"><path d="M2 2l10 10M12 2 2 12" stroke="#55555C" stroke-width="2" stroke-linecap="round"/></svg>';
// 카드 그림 미리 부르기: 3D 가 뜬 뒤 이 센터 기구 그림을 2장씩 받아 풀어 둠(decode) → 판을 열거나 열린 채 바꿀 때 그림 칸이 비지 않음
const IMG = new Map();   // src → { ok, p }
function loadImg(src) {
  let e = IMG.get(src); if (e) return e;
  const im = new Image(); e = { ok: false, im };
  e.p = new Promise((res) => { im.onload = () => (im.decode ? im.decode() : Promise.resolve()).catch(() => {}).then(() => { e.ok = true; res(); }); im.onerror = () => { e.ok = true; e.bad = true; res(); }; });
  im.src = src; IMG.set(src, e); return e;
}
async function preloadImgs() {
  const q = [...new Set(allItems().map((o) => info(o.it).img).filter(Boolean))];
  const work = async () => { while (q.length) { while (sheet.raf || sheet.drag) await new Promise((r) => setTimeout(r, 120)); await loadImg(q.shift()).p; } };   // 판이 움직이는 동안엔 쉼
  await Promise.all([work(), work()]);
}
let openTok = 0;
function openCard(id) {
  const x = allItems().find((o) => o.it.id === id); if (!x) return closeCard();
  const tok = ++openTok, img = info(x.it).img, e = img ? loadImg(img) : null, c = $('card');
  // 판이 떠 있는 채로 다른 기구: 그림이 아직 안 풀렸으면 3D 강조만 먼저 옮기고, 그림이 풀린 뒤(최대 0.3초) 내용을 바꿈 — 새 카드 첫 장면부터 그림이 보이게
  if (e && !e.ok && !c.hidden && sheet.target === 0) {
    S.sel = id; if (sheet.raf) sheet.selAfter = id; else T.select(id);
    Promise.race([e.p, new Promise((r) => setTimeout(r, 300))]).then(() => { if (tok === openTok && S.sel === id) fillCard(id, x); });
    return;
  }
  fillCard(id, x);
}
function fillCard(id, x) {
  if (S.sel !== id) { S.sel = id; if (sheet.raf) sheet.selAfter = id; else T.select(id); }   // 판이 움직이는 중(닫히다 다시 열기)이면 3D 강조는 판이 멈춘 뒤에 — 같은 프레임에 3D 다시 그리기가 겹치면 한 장 늦어짐
  const c = $('card'), top0 = !c.hidden && !sheet.drag && axis() === 'y' && !RM.matches ? c.getBoundingClientRect().top : null;
  const i = info(x.it), zone = (x.floor.zones || []).find((z) => x.it.x >= z.x && x.it.x <= z.x + z.w && x.it.y >= z.y && x.it.y <= z.y + z.h);
  const loc = [S.map.floors.length > 1 ? x.floor.name : '', zone ? zone.name : ''].filter(Boolean).join(' · ');
  const chips = (a, c) => (a.length ? a.map((p) => `<span class="chip ${c}">${esc(p)}</span>`).join('') : '<span class="chip n">없음</span>');
  $('card').innerHTML = `<div class="tr-grab"></div><button type="button" class="tr-x" data-close aria-label="닫기">${ICO_X}</button>
    <div class="tc-head"><div class="tc-img">${i.img ? `<img${(IMG.get(i.img) || {}).ok ? '' : ' decoding="async"'} src="${esc(i.img)}" alt="${esc(i.name)} 대표 그림">` : `<div class="noimg">${esc(i.type)}<br>그림 준비 중</div>`}</div>
      <div><div class="tc-name">${esc(i.name)}</div><div class="tc-model">${esc([i.brand, i.model].filter(Boolean).join(' · ') || '브랜드 없는 기구')}</div>${loc ? `<div class="tc-loc">${esc(loc)}</div>` : ''}</div></div>
    <dl class="tc-parts"><dt>주 부위</dt><dd>${chips(i.pri, 'm')}</dd><dt>보조 부위</dt><dd>${chips(i.sec, 's')}</dd></dl>
    ${i.video ? `<button type="button" class="tc-video" data-video="${esc(i.video)}">${ICO_PLAY}사용법 보기</button>` : '<div class="tc-novideo">사용법 영상은 준비 중이에요</div>'}
    <div class="tc-ex"><h4>이 기구로 할 수 있는 운동</h4>${i.ex.length ? `<ul>${i.ex.map((e, k) => `<li><span>${k + 1}</span>${esc(e)}</li>`).join('')}</ul>` : '<ul><li>운동 목록을 준비 중이에요</li></ul>'}</div>`;
  $('card').scrollTop = 0; $('tr').classList.add('cardon');
  // 판 높이가 달라지면(열린 채·닫히는 중·열리는 중 모두) 달라진 만큼 pos 에 더해 윗선을 그 자리에 둔 뒤 같은 스프링으로 새 자리로(transform 만, 휴대폰, 움직이던 속도 그대로)
  if (top0 !== null) { const d = top0 - c.getBoundingClientRect().top; if (Math.abs(d) > 1) { sheet.pos += d; paintSheet(); if (sheet.log.length < 4000) sheet.log.push(['h', +top0.toFixed(1), +c.getBoundingClientRect().top.toFixed(1), +d.toFixed(1)]); if (sheet.target === 0 && !sheet.raf) { sheet.v = 0; runSpring(0, SPRING.open); return; } } }
  sheetOpen();
}
// 닫기: 판만 내려가고 3D 시점·크기는 그대로. 강조 풀기(3D 다시 그리기)는 판이 다 내려간 뒤에 — 움직이는 동안 3D 를 안 그림
function closeCard(v) {
  if (!S.sel && sheet.target !== 0) return;
  S.sel = null; $('tr').classList.remove('cardon');
  const fling = typeof v === 'number' && v > 300;
  sheetClose(() => { if (!S.sel) { T.select(null); $('card').innerHTML = ''; } }, fling ? SPRING.fling : SPRING.close, typeof v === 'number' ? v : undefined);
}

// ---------- 기구 카드 판 움직임 (apple-design 스킬 §3 끊김 없이 되잡기·§4 스프링·§5 손 뗀 속도 넘기기·§6 던진 방향 예측·§9 끝에서 버팀·§11 transform 만·§14 동작 줄이기) ----------
// 판은 3D 위에 덮이는 층 — 3D 영역 크기·카메라는 건드리지 않는다. 움직이는 값은 transform 하나(휴대폰 translateY, PC translateX).
const RM = matchMedia('(prefers-reduced-motion: reduce)'), PC = matchMedia('(min-width:900px)');
const SPRING = { open: { damping: 1, response: 0.34 }, close: { damping: 1, response: 0.3 }, fling: { damping: 0.8, response: 0.3 } };
const sheet = { pos: 0, v: 0, target: null, sp: SPRING.open, raf: 0, last: 0, done: null, openedAt: 0, log: [], drag: null };
const axis = () => (PC.matches ? 'x' : 'y');
const dist = () => { const c = $('card'); return (axis() === 'x' ? c.offsetWidth + 16 : c.offsetHeight) + 32; };
function paintSheet() {
  const c = $('card');
  if (RM.matches) { c.style.transform = ''; c.style.opacity = String(Math.max(0, Math.min(1, 1 - sheet.pos))); return; }
  c.style.opacity = '';
  c.style.transform = sheet.pos === 0 && sheet.target === 0 && !sheet.raf ? '' : axis() === 'x' ? `translate3d(${sheet.pos.toFixed(2)}px,0,0)` : `translate3d(0,${sheet.pos.toFixed(2)}px,0)`;
}
function runSpring(target, sp, v0, done) {
  sheet.target = target; sheet.sp = sp; if (v0 !== undefined) sheet.v = v0; sheet.done = done || null;
  const c = $('card'); c.style.willChange = RM.matches ? 'opacity' : 'transform';
  if (!sheet.raf) { sheet.last = 0; sheet.raf = requestAnimationFrame(stepSpring); }
}
function stepSpring(t) {
  sheet.raf = 0;
  const dt = sheet.last ? Math.min(1 / 30, (t - sheet.last) / 1000) : 1 / 60; sheet.last = t;
  if (RM.matches) {   // 동작 줄이기: 0.18초 흐려짐 (pos 0=보임, 1=안 보임)
    const goal = sheet.target === 0 ? 0 : 1, d = dt / 0.18; sheet.pos = goal > sheet.pos ? Math.min(goal, sheet.pos + d) : Math.max(goal, sheet.pos - d); sheet.v = 0;
  } else {
    const { damping, response } = sheet.sp, k = (2 * Math.PI / response) ** 2, cc = (4 * Math.PI * damping) / response, n = Math.ceil(dt / (1 / 240)), h = dt / n;
    for (let i = 0; i < n; i++) { const a = -k * (sheet.pos - sheet.target) - cc * sheet.v; sheet.v += a * h; sheet.pos += sheet.v * h; }
  }
  const goal = RM.matches ? (sheet.target === 0 ? 0 : 1) : sheet.target, rest = Math.abs(sheet.pos - goal) < 0.4 && Math.abs(sheet.v) < 4;
  if (rest) { sheet.pos = goal; sheet.v = 0; }
  if (sheet.log.length < 4000) sheet.log.push([+t.toFixed(2), +sheet.pos.toFixed(2)]);
  paintSheet();
  if (!rest) { sheet.raf = requestAnimationFrame(stepSpring); return; }
  $('card').style.willChange = '';
  if (sheet.selAfter) { const p = sheet.selAfter; sheet.selAfter = null; if (S.sel === p) T.select(p); }
  const f = sheet.done; sheet.done = null; if (f) f();
}
function stopSpring() { if (sheet.raf) { cancelAnimationFrame(sheet.raf); sheet.raf = 0; } }
function sheetOpen() {
  const c = $('card'), wasHidden = c.hidden;
  if (!wasHidden && sheet.target === 0) { if (!sheet.raf) paintSheet(); return; }   // 이미 떠 있음 → 내용만 바뀜
  sheet.openedAt = performance.now(); sheet.done = null;
  if (!wasHidden) { runSpring(0, SPRING.open); return; }   // 닫히던 중에 다시 열기 → 그 자리·그 속도에서 다시 올라옴
  c.hidden = false; sheet.pos = RM.matches ? 1 : dist(); sheet.v = 0; sheet.target = 0; paintSheet();
  // 고른 기구 강조로 3D 를 그리는 프레임을 먼저 보내고 판을 움직인다(같은 프레임에 겹치면 첫 장면이 끊김)
  requestAnimationFrame(() => requestAnimationFrame(() => { if (sheet.target === 0 && !sheet.drag) runSpring(0, SPRING.open); }));
}
function sheetClose(after, sp = SPRING.close, v0) {
  const c = $('card'); if (c.hidden) { after && after(); return; }
  runSpring(RM.matches ? 1 : dist(), sp, v0, () => { c.hidden = true; c.style.transform = ''; c.style.opacity = ''; sheet.target = null; after && after(); });
}
// 휴대폰: 판을 손으로 끌어내려 닫기 — 내용이 맨 위일 때 아래로 끌면 판이 손가락을 1:1 로 따라옴, 움직이는 중에 잡아도 그 자리에서 이어짐
const rubber = (o, dim, k = 0.55) => (o * dim * k) / (dim + k * Math.abs(o));
const project = (v, r = 0.998) => ((v / 1000) * r) / (1 - r);
function dragStart(e) {
  if (axis() !== 'y' || RM.matches || e.touches.length > 1) return;
  const moving = !!sheet.raf; stopSpring();
  sheet.drag = { y0: e.touches[0].clientY, p0: sheet.pos, own: moving, top: $('card').scrollTop <= 0, hist: [[performance.now(), sheet.pos]], resume: moving };
}
function dragMove(e) {
  const d = sheet.drag; if (!d) return;
  const y = e.touches[0].clientY, dy = y - d.y0;
  if (!d.own) { if (d.top && dy > 0) { d.own = true; d.y0 = y; } else if (Math.abs(dy) > 6) { sheet.drag = null; if (d.resume) runSpring(sheet.target, sheet.sp); return; } else return; }
  e.preventDefault();
  let p = d.p0 + (y - d.y0); if (p < 0) p = rubber(p, $('card').offsetHeight);
  sheet.pos = p; d.hist.push([performance.now(), p]); if (d.hist.length > 6) d.hist.shift();
  $('card').style.transform = `translate3d(0,${p.toFixed(2)}px,0)`;
}
function dragEnd() {
  const d = sheet.drag; sheet.drag = null; if (!d) return;
  if (!d.own) { if (d.resume) runSpring(sheet.target, sheet.sp); return; }
  const h = d.hist, a = h[0], b = h[h.length - 1], v = b[0] - a[0] > 0 ? ((b[1] - a[1]) / (b[0] - a[0])) * 1000 : 0;
  const D = dist(), end = sheet.pos + project(v), close = Math.abs(v) > 500 ? v > 0 : end > D * 0.4;
  if (close) closeCard(v); else runSpring(0, SPRING.open, v);
}
{ const c = $('card'); c.addEventListener('touchstart', dragStart, { passive: true }); c.addEventListener('touchmove', dragMove, { passive: false }); c.addEventListener('touchend', dragEnd); c.addEventListener('touchcancel', dragEnd); }
// 기구를 누른 손가락이 막 올라오는 판의 단추(사용법 보기 등)까지 누르지 않게 — 열린 직후 0.45초 안의 판 안 클릭은 버림
window.addEventListener('click', (e) => { if (performance.now() - sheet.openedAt < 450 && $('card').contains(e.target)) { e.stopPropagation(); e.preventDefault(); } }, true);
const ytId = (u) => { const m = String(u).match(/(?:v=|youtu\.be\/)([A-Za-z0-9_-]{11})/); return m ? m[1] : ''; };
function openVideo(url) {
  const x = allItems().find((o) => o.it.id === S.sel), i = x ? info(x.it) : { name: '' }, id = ytId(url);
  $('video').innerHTML = `<div class="tv-box"><div class="tv-top"><b>${esc(i.name)} 사용법</b><button type="button" data-vclose>닫기</button></div>
    <div class="tv-frame"><iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0" title="${esc(i.name)} 사용법 영상" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe></div>
    <div class="tv-note">영상이 안 나오면 <a href="https://www.youtube.com/watch?v=${id}" target="_blank" rel="noopener">유튜브에서 보기</a></div></div>`;
  $('video').hidden = false; $('video').dataset.vid = id;
}
function closeVideo() { $('video').hidden = true; $('video').innerHTML = ''; }

function setView(v) {
  S.view = v; document.querySelectorAll('.tr-seg button').forEach((b) => { b.classList.toggle('on', b.dataset.v === v); b.setAttribute('aria-selected', b.dataset.v === v); });
  if (S.ready) { T.setView(v); relabel(); }   // 준비 중에 누르면 고른 것만 기억했다가 준비가 끝날 때 그 보기로 연다
}
function setFloor(f) { S.floor = f; renderFloors(); T.setFloor(f); if (S.sel && !visItems().some((x) => x.it.id === S.sel)) closeCard(); renderParts(); applyHighlight(); relabel(); }
function setGroup(g) { S.group = S.group === g ? null : g; renderParts(); applyHighlight(); relabel(); }

async function main() {
  if (Q.has('bare')) document.documentElement.classList.add('bare');
  if (CFG.back === 'history') $('back').addEventListener('click', (e) => { e.preventDefault(); if (history.length > 1) history.back(); });
  else $('back').href = CFG.back || 'center.html';
  if (Q.get('view') === 'top') setView('top');
  try { await prepare(); } catch (e) { console.warn('tour:', e); $('load').textContent = e.say || '센터 맵을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요.'; return; }
  await reveal();
  document.body.dataset.ready = '1';
  preloadImgs();
}
// 자료·모형 받기 → 층·보기 방식·시점 맞추기까지. 그동안 3D 와 단추는 .loading 으로 안 보임(크기는 그대로 잡힘)
async function prepare() {
  await loadData();
  $('cname').textContent = CFG.centerName || S.map.name || '';
  const { mount } = await lib;
  T = await mount($('gl'), { base: `${A}models/`, keep: Q.has('keep'), pad: { t: 52, b: 12, l: 10, r: 58 } }).catch((e) => { console.warn('tour:', e); throw say('이 브라우저에서는 3D 지도를 열 수 없어요. 다른 브라우저에서 열어 주세요.'); });
  T.on((k, id, pt) => {
    if (k === 'change') relabel(); if (k === 'start') hideHint();
    if (k === 'pick') {
      const pid = S.view === 'top' ? pickTop(id, pt) : id; if (pid) openCard(pid); else if (S.sel) closeCard();
    }
  });
  const r = await T.load(S.map, S.types, S.nt);
  if (r.want && !r.got) throw say('기구 그림을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요.');
  $('load').style.cssText = `bottom:auto;height:${$('load').offsetHeight}px`;   // 아래 부위 줄이 커져도 글자가 안 움직이게
  S.ready = true;
  S.floor = Q.get('floor') || 'all';
  renderFloors(); renderParts(); T.setFloor(S.floor);
  if (S.view === 'top') setView('top'); else relabel();
  if (Q.get('g')) setGroup(Q.get('g'));
  // 사용법 안내는 처음 한 번만 (레퍼런스 JFK·DFW)
  if (!Q.has('nohint') && !localStorage.getItem('tour:hint')) { showHint(); try { localStorage.setItem('tour:hint', '1'); } catch {} }
  window.__tour = { S, T, info, sheet, pickTop, levelsFor, countOf, GROUPS, openCard, closeCard, openVideo, setView, setFloor, setGroup, labelStat: () => S.labelStat, renderLabels };
  document.body.dataset.ready = '1';
  preloadImgs();
}
// 완성 장면을 가린 채로 먼저 그린 뒤(두 프레임) 글자를 흐리고 3D·단추를 투명도로만 나타낸다
const frame = () => new Promise(requestAnimationFrame);
async function reveal() {
  const c = $('tr').classList; await frame(); await frame();
  // 이름표·단추 글씨체가 늦으면 빈 흰 상자가 먼저 보인다 → 가려진 채로 기다림(최대 2.5초)
  if (document.fonts) await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 2500))]);
  await frame(); await frame();
  c.add('show'); c.remove('loading');
  if (!RM.matches) await new Promise((r) => setTimeout(r, 260));
  $('load').hidden = true; c.remove('show');
}
let hintT = 0;
function showHint() { const h = $('hint'); h.textContent = matchMedia('(pointer:coarse)').matches ? '한 손가락으로 돌리고, 두 손가락으로 확대해요 · 기구를 눌러 보세요' : '끌어서 돌리고, 휠로 확대해요 · 기구를 눌러 보세요'; h.hidden = false; hintT = setTimeout(hideHint, 4500); relabel(); }
function hideHint() { clearTimeout(hintT); if (!$('hint').hidden) { $('hint').hidden = true; relabel(); } }

document.addEventListener('click', (e) => {
  const t = e.target;
  let b;
  if ((b = t.closest('[data-v]'))) return setView(b.dataset.v);
  if ((b = t.closest('[data-f]'))) return setFloor(b.dataset.f);
  if ((b = t.closest('[data-g]'))) return setGroup(b.dataset.g);
  if ((b = t.closest('[data-z]'))) { hideHint(); return b.dataset.z === 'fit' ? T.fit() : T.zoomBy(+b.dataset.z); }
  if (t.closest('[data-close]')) return closeCard();
  if ((b = t.closest('[data-video]'))) return openVideo(b.dataset.video);
  if (t.closest('[data-vclose]') || t.id === 'video') return closeVideo();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!$('video').hidden) closeVideo(); else if (S.sel) closeCard(); } });
main();
