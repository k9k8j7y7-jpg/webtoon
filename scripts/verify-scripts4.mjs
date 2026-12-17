// 대본 회귀 4트랙(한 컷·인스타툰·연재·상세, 0패킷). script/·storyboard/·workflow/ 변경 배포 뒤 1회. env: T1(testuser1)
// 임시 작품은 끝나면 지운다.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const B = 'https://ssagda.com/WEBTOON', OUT = 'scripts/audit-screenshots', T = process.env.T1;
const call = async (m, p, body, form) => {
  const r = await fetch(`${B}/api/v1${p}`, { method: m, headers: { Authorization: `Bearer ${T}`, ...(form ? {} : { 'Content-Type': 'application/json' }) }, body: form || (body && JSON.stringify(body)) });
  return { s: r.status, d: await r.json().catch(() => null) };
};
const bal = async () => (await call('GET', '/me/packets')).d.balance;
const start = await bal(); const temps = []; const series = [];
const b = await chromium.launch();
const page = async (W) => { const c = await b.newContext({ viewport: { width: W, height: W < 500 ? 812 : 900 } }); await c.addInitScript((t) => localStorage.setItem('token', t), T); const p = await c.newPage(); p.on('pageerror', (e) => console.log('PAGEERROR', e.message)); p.on('dialog', (d) => { console.log('DIALOG!', d.message()); d.dismiss(); }); return p; };
const shot = async (p, n) => { await p.screenshot({ path: `${OUT}/c-${n}.png` }); console.log('  shot', `${OUT}/c-${n}.png`, 'overflowX', await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)); };
let insta;
try {
  // 1. 대본 회귀
  for (const type of ['onecut_ad', 'instatoon_ad', 'brand_series']) {
    const w = (await call('POST', `/my/works?type=${type}&cut_count=4&title=${encodeURIComponent('회귀 ' + type)}`)).d; const P = w.project_id, E = w.episode_id;
    (type === 'brand_series' ? series : temps).push([P, E]); if (type === 'instatoon_ad') insta = [P, E];
    const base = `/projects/${P}/episodes/${E}`;
    const br = await call('POST', `${base}/ad-brief`, { ad_purpose: 'product_ad', key_message: '아침마다 간편하게 마시는 두유', mood: 'ai_pick', target_audience: '바쁜 직장인' });
    const gs = (await call('GET', base)).d.gate_status;
    const sel = await call('PUT', `${base}/idea-brief/selection`, { ...(gs.idea_brief || {}), copy_selected: br.d.copy_candidates?.[0], scene_selected: br.d.scene_ideas?.[0], product_name: '고소한 두유', product_info: '국산 콩으로 만든 두유', target_cuts: 4 });
    const ap = await call('POST', `${base}/planning/approve`, {});
    const sc = await call('POST', `${base}/script`, {});
    const scenes = sc.d?.scenes || sc.d?.script?.scenes || []; const cuts = scenes.flatMap((x) => x.cuts || []);
    console.log(`대본 ${type} ep${E}: 기획안 ${br.s} · 선택 ${sel.s} · 승인 ${ap.s} · 대본 ${sc.s} 컷 ${cuts.length}`, sc.s === 200 ? '' : JSON.stringify(sc.d));
  }
  const dw = (await call('POST', '/my/works?type=detail_page')).d; temps.push([dw.project_id, dw.episode_id]);
  const pl = await call('POST', `/projects/${dw.project_id}/episodes/${dw.episode_id}/detail/plan`, { product_name: '고소한 두유', features: '국산 콩, 설탕 무첨가', usage: '아침에 한 팩' });
  console.log(`대본 detail_page ep${dw.episode_id}: ${pl.s} 섹션 ${pl.d?.sections?.length}`);
  writeFileSync(`${OUT}/c-detail-ep.json`, JSON.stringify({ E: dw.episode_id }));

} finally {
  for (const [P, E] of temps) console.log('임시 작품 삭제', E, (await call('DELETE', `/projects/${P}/episodes/${E}`)).s);
  for (const [P] of series) console.log('임시 연재 삭제', P, (await call('DELETE', `/projects/${P}`)).s);
  console.log('패킷 최종', start, '→', await bal()); await b.close();
}
