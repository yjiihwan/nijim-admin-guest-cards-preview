// 기구 모형 늘이기 (앱에서 쓰는 코드) — three.js만 필요
//   import { fitMachine } from './fit.js'
//   const gltf = await loader.loadAsync('models/chest_press.glb');
//   fitMachine(gltf.scene, 1.45, 1.10, 1.50);   // W·D·H (m) — 실제 기구 치수
// 원리: glb extras.fit_zones = 축마다 [시작,끝,고정1/늘어남0] 구간. 고정 구간(좌석 높이·무게추 폭·패드)은 그대로, 늘어나는 구간(틀·레일)이 차이를 나눠 가짐.
//       둥근 부품(원판·롤러·바퀴)은 정점 속성 _FITC 로 중심만 옮겨 찌그러지지 않음.
import { applyZones } from './zones.js';

export function findBase(root) {
  let b = null; root.traverse(x => { if (!b && x.userData && x.userData.type_code && x.userData.fit_zones) b = x; }); return b;
}
export function fitMachine(root, W, D, H) {
  const base = findBase(root); if (!base) throw new Error('fit_zones 없음');
  const ud = base.userData;
  base.traverse(m => {
    if (!m.isMesh) return;
    const g = m.geometry, pos = g.attributes.position;
    const circA = g.attributes._fitc || g.attributes.fitc;
    if (!m.userData._pos0) m.userData._pos0 = pos.array.slice();
    // 둥근 부품이 겉에 있으면 겉상자가 목표보다 조금 커질 수 있어, 겉상자를 재서 목표 범위를 몇 번 다듬는다
    const tgt = [[-W / 2, W / 2], [0, H], [-D / 2, D / 2]], rng = tgt.map(r => r.slice());
    for (let it = 0; it < 6; it++) {
      applyZones(m.userData._pos0, circA ? circA.array : null, ud.fit_zones, ud, { W, D, H }, pos.array, rng);
      const a = pos.array, mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
      for (let i = 0; i < a.length; i += 3) for (let ax = 0; ax < 3; ax++) { const v = a[i + ax]; if (v < mn[ax]) mn[ax] = v; if (v > mx[ax]) mx[ax] = v; }
      let err = 0; for (let ax = 0; ax < 3; ax++) { const e0 = tgt[ax][0] - mn[ax], e1 = tgt[ax][1] - mx[ax]; err = Math.max(err, Math.abs(e0), Math.abs(e1)); rng[ax][0] += e0; rng[ax][1] += e1; }
      if (err < 0.0005) break;
    }
    pos.needsUpdate = true; g.computeBoundingBox(); g.computeBoundingSphere();
  });
  ud.fitted = { W, D, H };
  return base;
}
export const fitModel = fitMachine;
