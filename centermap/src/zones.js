// 구간 늘이기(9-slice를 3축으로) — 축마다 [시작, 끝, 고정?] 구간 목록.
// 고정 구간은 길이 그대로, 늘어나는 구간들이 바뀐 길이를 나눠 가진다. 연속 함수라 붙어 있던 부품은 떨어지지 않는다.
// 둥근 부품(원판·롤러·바퀴·도르래)은 단면이 찌그러지지 않게 중심만 옮기고, 축 방향으로만 따라 늘어난다.

// segs: [[a,b,fix(0|1)],...] (a<b, 이어져 있음) → 새 범위 [lo2,hi2]로 보내는 함수
export function segMap(segs, lo2, hi2) {
  const lo = segs[0][0], hi = segs[segs.length - 1][1], L = hi - lo;
  let F = 0; for (const [a, b, f] of segs) if (f) F += b - a;
  const S = L - F, T = hi2 - lo2;
  let s = S > 1e-9 ? (T - F) / S : 0, uni = false;
  if (S <= 1e-9 || s < 0.2) { uni = true; }            // 늘어날 곳이 없거나 너무 줄면 → 전체 비율
  const k = segs.map(([a, b, f]) => uni ? T / L : (f ? 1 : s));
  const start = []; let acc = lo2; for (let i = 0; i < segs.length; i++) { start.push(acc); acc += (segs[i][1] - segs[i][0]) * k[i]; }
  const fn = v => {
    let i = 0; while (i < segs.length - 1 && v > segs[i][1]) i++;
    if (v < segs[0][0]) i = 0;
    return start[i] + (v - segs[i][0]) * k[i];
  };
  fn.uniform = uni; fn.scale = k;
  return fn;
}

// 바뀐 W·D·H에 맞춰 정점 위치 다시 계산 (pos0 = 원래 위치 배열, circ = vec4 [cx,cy,cz,축(0없음 1x 2y 3z)])
export function applyZones(pos0, circ, zones, base, dims, out, rng = null) {
  const B = [[-base.W / 2, base.W / 2], [0, base.H], [-base.D / 2, base.D / 2]];
  const N = rng || [[-dims.W / 2, dims.W / 2], [0, dims.H], [-dims.D / 2, dims.D / 2]];
  const maps = ['x', 'y', 'z'].map((a, i) => segMap(zones[a], N[i][0], N[i][1]));
  const n = pos0.length / 3;
  for (let v = 0; v < n; v++) {
    const ca = circ ? circ[v * 4 + 3] : 0;
    for (let ax = 0; ax < 3; ax++) {
      const p = pos0[v * 3 + ax];
      if (ca > 0.5 && Math.round(ca) - 1 !== ax) { const c = circ[v * 4 + ax]; out[v * 3 + ax] = p + maps[ax](c) - c; }
      else out[v * 3 + ax] = maps[ax](p);
    }
  }
  return maps;
}
