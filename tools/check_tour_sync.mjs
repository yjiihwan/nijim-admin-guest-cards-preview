// «센터 둘러보기»(centermap/)가 기구 QR 저장소와 같은 판인지, 공개 주소가 지금 커밋과 같은지 확인. 읽기만 함.
// 쓰는 법: node tools/check_tour_sync.mjs [기구QR저장소 폴더] [--public] [--qr-url=<기구 QR 테스트서버 주소>] [--fix-videos] [--json=<파일>]
//   --public : 공개 주소의 파일을 내려받아 이 폴더와 해시 비교   --qr-url : 테스트서버가 내려 주는 파일도 비교   --fix-videos : 사용법 영상 주소를 기구 QR 쪽 값으로 맞춤
// 끝 코드: 0 = «원래 다른 것»만 남음, 1 = 어긋남
import fs from 'fs'; import path from 'path'; import crypto from 'crypto'; import { fileURLToPath, pathToFileURL } from 'url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), A = path.join(ROOT, 'centermap'), args = process.argv.slice(2);
const QR = path.resolve(args.find((a) => !a.startsWith('--')) || path.join(ROOT, '..', 'projects', 'machine_qr_20261217')), B = path.join(QR, 'public', 'centermap');
const opt = (k) => (args.find((a) => a.startsWith(k + '=')) || '').slice(k.length + 1), PUB = 'https://yjiihwan.github.io/nijim-admin-guest-cards-preview/centermap/';
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex'), walk = (d, p = '') => fs.readdirSync(path.join(d, p), { withFileTypes: true }).flatMap((e) => (e.name.startsWith('.') ? [] : e.isDirectory() ? walk(d, path.join(p, e.name)) : [path.join(p, e.name)]));
if (!fs.existsSync(B)) { console.error('기구 QR 저장소를 못 찾음:', B); process.exit(1); }

// 원래 다른 것 ① 미리보기에만 있는 파일
const ONLY_PREVIEW = [[/^center(\.html|\.js|_app\.css|_base\.css|_tour\.css)$/, '판매페이지(센터 상세) 미리보기'], [/^img\//, '판매페이지 그림'], [/^src\//, '3D 묶음을 만드는 원본'], [/^data\/(dict|tour_dict|center_machines|tour_sample)\.json$/, '서버가 없어 파일로 둔 사전·시험 센터(기구 QR 은 API)']];
// 원래 다른 것 ② 설정 파일: 내용은 달라도 되지만 mode 가 뒤바뀌면 안 됨
const CONFIG = { 'tour_config.js': '맵을 읽는 곳(미리보기 local / 기구 QR api)', 'config.js': '편집기 저장하는 곳(미리보기 local / 기구 QR api)' };
// 원래 다른 것 ③ html: 글꼴·아이콘 불러오기와 파일 경로만 다름 → 그 부분을 지우고 비교(?v= 숫자는 같아야 함)
const HTML = { 'tour.html': '글꼴·아이콘 불러오기, 파일 경로', 'index.html': '글꼴·아이콘 불러오기, 파일 경로, 뒤로 가기 주소' };
const norm = (t) => t.split('\n').filter((l) => !/rel="preconnect"|^<link rel="icon"|pretendard@|@font-face|^\s*$/.test(l)).map((l) => l.replace(/(href|src)="\/centermap\//g, '$1="').replace(/(id="backLink" href=")[^"]*"/, '$1"').trimEnd()).join('\n');

const bad = [], known = [], same = [], a = walk(A), b = new Set(walk(B));
for (const f of a) {
  if (!b.has(f)) { const w = ONLY_PREVIEW.find(([r]) => r.test(f)); (w ? known : bad).push([f, w ? `미리보기에만: ${w[1]}` : '기구 QR 에 없음']); continue; }
  const x = fs.readFileSync(path.join(A, f)), y = fs.readFileSync(path.join(B, f));
  if (CONFIG[f]) { const ok = /mode:\s*'local'/.test(x) && /mode:\s*'api'/.test(y); (ok ? known : bad).push([f, ok ? CONFIG[f] : 'mode 설정이 뒤바뀜']); } else if (HTML[f]) { const ok = norm(x.toString()) === norm(y.toString()); (ok ? known : bad).push([f, ok ? HTML[f] : '글꼴·경로 말고도 다름(?v= 숫자 포함)']); } else if (sha(x) === sha(y)) same.push(f); else bad.push([f, '내용이 다름']);
}
for (const f of b) if (!a.includes(f)) bad.push([f, '미리보기에 없음']);

// 사용법 영상: 기구 QR 이 사전을 고친 값(src/real_machines.mjs·lineup.mjs) ↔ 미리보기 tour_dict.json
const TD = path.join(A, 'data', 'tour_dict.json'), dict = JSON.parse(fs.readFileSync(TD, 'utf8')), src = async (f) => import(pathToFileURL(path.join(QR, 'src', f)));
const want = [...Object.values((await src('real_machines.mjs')).REAL).filter((r) => r.dictVideo).map((r) => [r.ext, r.dictVideo.video_url]), ...(await src('lineup.mjs')).LINEUP.map((r) => [r.ext, r.video_url])];
let fixed = 0; for (const [id, v] of want) { const o = dict.rows[id]; if (o && o[3] === (v || '')) continue; if (o && args.includes('--fix-videos')) { o[3] = v || ''; fixed++; } else bad.push(['data/tour_dict.json', `${id} 영상 주소가 옛것`]); }
if (fixed) fs.writeFileSync(TD, JSON.stringify(dict));

const get = async (u) => { const r = await fetch(u, { cache: 'no-store' }); return r.ok ? Buffer.from(await r.arrayBuffer()) : null; };
async function remote(label, list, base, dir, map = (f) => f) {
  const rows = [], q = [...list]; await Promise.all(Array.from({ length: 6 }, async () => { while (q.length) { const f = q.shift(), g = await get(base + map(f)).catch(() => null), l = sha(fs.readFileSync(path.join(dir, f))), r = g ? sha(g) : '못 받음'; rows.push([f, l, r]); if (l !== r) bad.push([f, `${label} 파일이 저장소와 다름`]); } }));
  console.log(`${label}: ${rows.length}개 중 같음 ${rows.filter((r) => r[1] === r[2]).length}`); return rows.sort((x, y) => (x[0] < y[0] ? -1 : 1));
}
const out = { known, bad, same: same.length };
if (args.includes('--public')) out.public = await remote('공개 주소', a, PUB, A);
if (opt('--qr-url')) out.qr = await remote('기구 QR 테스트서버', [...b].filter((f) => f !== 'index.html'), opt('--qr-url').replace(/\/$/, '') + '/centermap/', B, (f) => (f === 'tour.html' ? 'tour' : f));
console.log(`같은 파일 ${same.length}개 · 영상 주소 확인 ${want.length}개${fixed ? ` (고침 ${fixed})` : ''}\n원래 다른 것 ${known.length}개`); for (const [f, w] of known) console.log(`  - ${f} — ${w}`);
console.log(bad.length ? `❌ 어긋남 ${bad.length}개` : '✅ 어긋남 0개'); for (const [f, w] of bad) console.log(`  - ${f} — ${w}`);
if (opt('--json')) fs.writeFileSync(opt('--json'), JSON.stringify(out, null, 1));
process.exit(bad.length ? 1 : 0);
