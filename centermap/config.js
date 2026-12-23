// 미리보기(GitHub Pages): 서버 없이 이 브라우저에 저장. 실제 관리자에서는 mode:'api' 로 바꾸고 base 에 API 주소.
window.CM_CONFIG = { mode: 'local', center: 'preview', centerName: '니짐 시범점 (미리보기)', back: '../member.html' };
// 휴대폰에서 안내 문장이 낱말 가운데서 갈리지 않게. cm.css 는 기구 QR 저장소와 같아야 해서 여기에 둔다(기구 QR 을 고칠 때 cm.css 로 옮기고 지우기).
document.head.insertAdjacentHTML('beforeend', '<style>p{word-break:keep-all}</style>');
