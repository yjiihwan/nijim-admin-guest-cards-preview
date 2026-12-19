// 센터 상세의 «센터 둘러보기» 칸: 기구 수·층 수를 맵에서 세어 한 줄로
(async () => {
  const CFG = window.TOUR_CONFIG || {}, el = document.getElementById('ctMeta'); if (!el) return;
  let m = null;
  try { m = JSON.parse(localStorage.getItem(`cm:${CFG.center || 'preview'}:pub`) || 'null'); } catch { m = null; }
  if (!m || !m.floors || !m.floors.some((f) => f.items.length)) m = await fetch('data/tour_sample.json').then((r) => r.json()).catch(() => null);
  if (!m) return;
  const n = m.floors.reduce((a, f) => a + f.items.length, 0), fl = m.floors.filter((f) => f.items.length).length;
  el.textContent = `기구 ${n}대${fl > 1 ? ` · ${fl}개 층` : ''} · 부위별로 찾아보기`;
})();
