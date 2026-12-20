// 손님 «센터 둘러보기» — 층 고르기·부위 강조(개수)·기구 카드(사진·부위·사용법 영상·운동)·위에서 보기 이름표
import { mount } from './tour3d.js';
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

async function loadData() {
  const types = await fetch(`${A}data/types.json`).then((r) => r.json());
  for (const t of types.types) S.types[t.c] = t;
  S.nt = new Set(types.nt || []);   // 맞는 3D 틀이 없는 사전 줄 → 상자
  if (CFG.mode === 'api') {
    const r = await fetch(`${CFG.base}/api/pub/centermap/${encodeURIComponent(CFG.center)}`);
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.map) throw new Error(j.error || '센터 맵이 아직 없어요.');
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

// ---------- 위에서 보기 이름표: 서로 겹치지 않게, 화면 밖으로 잘리지 않게 ----------
const mctx = document.createElement('canvas').getContext('2d');
const FONT = getComputedStyle(document.body).fontFamily;
const tw = (t, fz) => { mctx.font = `700 ${fz}px ${FONT}`; return mctx.measureText(t).width; };
let raf = 0;
const relabel = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; renderFloorNames(); renderLabels(); }); };
function renderFloorNames() {
  if (S.floor !== 'all' || S.map.floors.length < 2) { $('flab').innerHTML = ''; return; }
  $('flab').innerHTML = T.floorLabelPos().map((f) => { const above = f.bb[1] > 110; return `<span class="tr-fl${above ? '' : ' in'}" style="left:${(f.bb[0] + f.bb[2]) / 2}px;top:${above ? f.bb[1] : f.bb[1] + 4}px">${esc(f.name)}</span>`; }).join('');
}
function renderLabels() {
  const L = $('labels'), ln = $('lines'), st = $('stage');
  if (S.view !== 'top') { L.innerHTML = ''; ln.innerHTML = ''; S.labelStat = null; return; }
  const W = st.clientWidth, H = st.clientHeight, sr = st.getBoundingClientRect();
  const lv = S.group ? levelsFor(S.group) : null;
  const vis = visItems().map(({ it }) => ({ it, s: T.screenOf(it.id), i: info(it) })).filter((o) => o.s && o.s.bb[2] > 0 && o.s.bb[0] < W && o.s.bb[3] > 0 && o.s.bb[1] < H);
  vis.sort((a, b) => a.s.c[1] - b.s.c[1] || a.s.c[0] - b.s.c[0]);
  const ov = (a, b, g = 2) => a[0] < b[2] + g && b[0] < a[2] + g && a[1] < b[3] + g && b[1] < a[3] + g;
  const inView = (r) => r[0] >= 2 && r[1] >= 2 && r[2] <= W - 2 && r[3] <= H - 2;
  const blockers = ['.tr-zoom', '#floors', '#hint', '#card', ...document.querySelectorAll('.tr-fl')].map((q) => (typeof q === 'string' ? document.querySelector(q) : q)).filter((el) => el && !el.hidden && el.offsetParent && (el.children.length || el.classList.contains('tr-fl')))
    .map((el) => { const r = el.getBoundingClientRect(); return [r.left - sr.left - 3, r.top - sr.top - 3, r.right - sr.left + 3, r.bottom - sr.top + 3]; }).filter((r) => r[2] > 0 && r[0] < W && r[3] > 0 && r[1] < H);
  let best = null;
  for (const fz of [12, 11, 10]) {
    const placed = [...blockers], out = []; let fail = 0, cost = 0;
    for (const o of vis) {
      const txt = o.i.label, w = Math.ceil(tw(txt, fz)) + 14, h = 20;
      const [cx, cy] = o.s.c, bb = o.s.bb, cands = [[cx, cy], [cx, bb[1] - h / 2 - 2], [cx, bb[3] + h / 2 + 2], [bb[0] - w / 2 - 2, cy], [bb[2] + w / 2 + 2, cy]];
      for (let k = 1; k <= 10; k++) for (let j = 0; j < 20; j++) { const an = (j / 20) * Math.PI * 2; cands.push([cx + Math.cos(an) * k * (w * 0.3 + 6), cy + Math.sin(an) * k * (h * 0.7 + 4)]); }
      let pick = null, pc = 1e9;
      for (const [x, y] of cands) {
        const r = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
        if (!inView(r) || placed.some((q) => ov(q, r))) continue;
        const d = Math.hypot(x - cx, y - cy), hits = vis.reduce((a, q) => a + (q !== o && ov(q.s.bb, r, -2) ? 1 : 0), 0);
        const c = d + hits * 22; if (c < pc) { pc = c; pick = r; }
      }
      if (!pick) { fail++; continue; }
      cost += pc; placed.push(pick); out.push({ id: o.it.id, txt, r: pick, fz, c: o.s.c, bb, lv: lv ? lv.get(o.it.id) || 'dim' : '' });
    }
    const score = fail * 1e6 + cost + (12 - fz) * vis.length * 5;
    if (!best || score < best.score) best = { out, fail, fz, score };
    if (!fail && fz === 12) break;
  }
  let h = '', g = '';
  for (const l of best.out) {
    const [x0, y0, x1, y1] = l.r, mx = (x0 + x1) / 2, my = (y0 + y1) / 2, inside = mx > l.bb[0] && mx < l.bb[2] && my > l.bb[1] && my < l.bb[3];
    if (!inside) g += `<line x1="${l.c[0].toFixed(1)}" y1="${l.c[1].toFixed(1)}" x2="${mx.toFixed(1)}" y2="${my.toFixed(1)}"/>`;
    h += `<span class="tr-lb ${l.lv}${S.sel === l.id ? ' sel' : ''}" data-id="${esc(l.id)}" style="left:${x0.toFixed(1)}px;top:${y0.toFixed(1)}px;width:${(x1 - x0).toFixed(1)}px;font-size:${l.fz}px">${esc(l.txt)}</span>`;
  }
  ln.innerHTML = g; L.innerHTML = h;
  let overlap = 0; for (let i = 0; i < best.out.length; i++) for (let j = i + 1; j < best.out.length; j++) if (ov(best.out[i].r, best.out[j].r, 0)) overlap++;
  S.labelStat = { visible: vis.length, n: best.out.length, hidden: best.fail, overlap, clipped: best.out.filter((l) => !inView(l.r)).length, covered: best.out.filter((l) => blockers.some((b) => ov(b, l.r, 0))).length, fz: best.fz, labels: best.out.map((l) => ({ id: l.id, txt: l.txt, r: l.r })) };
}

// ---------- 기구 카드 ----------
const ICO_PLAY = '<svg width="18" height="18" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="rgba(255,255,255,.22)"/><path d="M10 8l6 4-6 4z" fill="#fff"/></svg>';
const ICO_X = '<svg width="14" height="14" viewBox="0 0 14 14"><path d="M2 2l10 10M12 2 2 12" stroke="#55555C" stroke-width="2" stroke-linecap="round"/></svg>';
function openCard(id) {
  const x = allItems().find((o) => o.it.id === id); if (!x) return closeCard();
  S.sel = id; T.select(id);
  const i = info(x.it), zone = (x.floor.zones || []).find((z) => x.it.x >= z.x && x.it.x <= z.x + z.w && x.it.y >= z.y && x.it.y <= z.y + z.h);
  const loc = [S.map.floors.length > 1 ? x.floor.name : '', zone ? zone.name : ''].filter(Boolean).join(' · ');
  const chips = (a, c) => (a.length ? a.map((p) => `<span class="chip ${c}">${esc(p)}</span>`).join('') : '<span class="chip n">없음</span>');
  $('card').innerHTML = `<div class="tr-grab"></div><button type="button" class="tr-x" data-close aria-label="닫기">${ICO_X}</button>
    <div class="tc-head"><div class="tc-img">${i.img ? `<img src="${esc(i.img)}" alt="${esc(i.name)} 대표 그림">` : `<div class="noimg">${esc(i.type)}<br>그림 준비 중</div>`}</div>
      <div><div class="tc-name">${esc(i.name)}</div><div class="tc-model">${esc([i.brand, i.model].filter(Boolean).join(' · ') || '브랜드 없는 기구')}</div>${loc ? `<div class="tc-loc">${esc(loc)}</div>` : ''}</div></div>
    <dl class="tc-parts"><dt>주 부위</dt><dd>${chips(i.pri, 'm')}</dd><dt>보조 부위</dt><dd>${chips(i.sec, 's')}</dd></dl>
    ${i.video ? `<button type="button" class="tc-video" data-video="${esc(i.video)}">${ICO_PLAY}사용법 보기</button>` : '<div class="tc-novideo">사용법 영상은 준비 중이에요</div>'}
    <div class="tc-ex"><h4>이 기구로 할 수 있는 운동</h4>${i.ex.length ? `<ul>${i.ex.map((e, k) => `<li><span>${k + 1}</span>${esc(e)}</li>`).join('')}</ul>` : '<ul><li>운동 목록을 준비 중이에요</li></ul>'}</div>`;
  $('card').hidden = false; $('tr').classList.add('cardon'); $('card').scrollTop = 0;
  requestAnimationFrame(() => { const st = $('stage').getBoundingClientRect(), c = $('card').getBoundingClientRect(), W = st.width, H = st.height;
    const free = c.left > st.left + W * 0.4 ? [0, 50, c.left - st.left - 8, H] : [0, 50, W - 60, c.top - st.top - 8];
    T.keepVisible(id, free); relabel(); });
}
function closeCard() { S.sel = null; T.select(null); $('card').hidden = true; $('card').innerHTML = ''; $('tr').classList.remove('cardon'); relabel(); }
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
  T.setView(v); relabel();
}
function setFloor(f) { S.floor = f; renderFloors(); T.setFloor(f); if (S.sel && !visItems().some((x) => x.it.id === S.sel)) closeCard(); renderParts(); applyHighlight(); relabel(); }
function setGroup(g) { S.group = S.group === g ? null : g; renderParts(); applyHighlight(); relabel(); }

async function main() {
  if (Q.has('bare')) document.documentElement.classList.add('bare');
  if (CFG.back === 'history') $('back').addEventListener('click', (e) => { e.preventDefault(); if (history.length > 1) history.back(); });
  else $('back').href = CFG.back || 'center.html';
  try { await loadData(); } catch (e) { $('load').textContent = e.message || '센터 맵을 불러오지 못했어요.'; return; }
  $('cname').textContent = CFG.centerName || S.map.name || '';
  const st = $('stage');
  T = await mount($('gl'), { base: `${A}models/`, keep: Q.has('keep'), pad: { t: 52, b: 12, l: 10, r: 58 } });
  // 이름표는 손가락을 막지 않는다(끌기·확대가 이름표 위에서 시작해도 지도가 움직임) — 짧게 누른 자리에 이름표가 있으면 그 기구
  T.on((k, id, pt) => {
    if (k === 'change') relabel(); if (k === 'start') hideHint();
    if (k === 'pick') {
      const lb = S.view === 'top' && S.labelStat && pt ? S.labelStat.labels.find((l) => pt.x >= l.r[0] - 2 && pt.x <= l.r[2] + 2 && pt.y >= l.r[1] - 2 && pt.y <= l.r[3] + 2) : null;
      const pid = lb ? lb.id : id; if (pid) openCard(pid); else if (S.sel) closeCard();
    }
  });
  await T.load(S.map, S.types, S.nt);
  $('load').hidden = true;
  S.floor = Q.get('floor') || 'all';
  renderFloors(); renderParts(); T.setFloor(S.floor);
  if (Q.get('view') === 'top') setView('top'); else relabel();
  if (Q.get('g')) setGroup(Q.get('g'));
  // 사용법 안내는 처음 한 번만 (레퍼런스 JFK·DFW)
  if (!Q.has('nohint') && !localStorage.getItem('tour:hint')) { showHint(); try { localStorage.setItem('tour:hint', '1'); } catch {} }
  window.__tour = { S, T, info, levelsFor, countOf, GROUPS, openCard, closeCard, openVideo, setView, setFloor, setGroup, labelStat: () => S.labelStat, renderLabels };
  document.body.dataset.ready = '1';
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
