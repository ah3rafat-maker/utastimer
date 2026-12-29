'use strict';
// v104: «لجنة خاصة» موقوفة، عنوان قسم بيانات التقرير حسب محتواه، وروابط المحتويات (Chrome وSafari)
const fs = require('fs'); const L = require('./lib.js'); const seed = require('./seed.js');
let n = 0, failed = 0; const ok = (t, c, x) => { n++; if (!c) failed++; console.log((c ? '  ✓ ' : '  ✗ ') + t + (c ? '' : '  → ' + JSON.stringify(x))); };
const SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
(async () => {
  const { server, base } = L.startServer(); const b = await L.launch(); const { docs, data } = seed(7);
  docs['committeeNotes/sp'] = { date: Object.values(docs).find(d => d.periodKey && d.date)?.date || '2026-12-27', periodKey: '08:15 - 10:15', type: 'special', details: '', enc: 'v1.00000000.AAAA.BBBB.CCCC', courseCode: 'MATH1101', courseName: 'جبر', place: 'مكتب', authorEmail: 'x@utas.test', authorName: 'عضو', createdAtMs: 1 };
  const open = async ua => {
    const p = await L.newPage(b, JSON.parse(JSON.stringify(docs)), data.now.getTime(), { captureDownloads: true }); if (ua) await p.setUserAgent(ua);
    await p.setViewport({ width: 1440, height: 900 }); await p.goto(base + '/#admin', { waitUntil: 'load' }); await p.waitForSelector('#loginBtn', { visible: true }); await p.click('#loginBtn');
    await p.waitForSelector('[data-settings-section-target="statistics"]', { visible: true, timeout: 15000 }); await L.sleep(600); return p;
  };
  const go = async (p, s) => { await p.evaluate(x => document.querySelector(`[data-settings-section-target="${x}"]`).click(), s); await L.sleep(500); };
  const rep = async (p, secs) => {
    await p.evaluate(want => document.querySelectorAll('#statsRoot [data-sec]').forEach(c => { if (!c.disabled && c.checked !== want.includes(c.dataset.sec)) c.click(); }), secs); await L.sleep(300);
    await p.evaluate(() => document.querySelector('[data-act="pdf"]').click()); await p.waitForFunction(() => { const x = document.querySelector('[data-ov="pdf"]'); return x && !x.disabled; }, { timeout: 60000 }); await L.sleep(300);
    return p.$eval('.st-frame', f => { const d = f.contentDocument; return { h2: [...d.querySelectorAll('#pages .sec h2')].map(e => e.textContent), h3: [...d.querySelectorAll('#pages h3')].map(e => e.textContent), toc: [...d.querySelectorAll('.toc a')].map(e => e.innerText.replace(/\s+/g, ' ')), href: d.querySelectorAll('a[href]').length, to: d.querySelectorAll('a[data-to]').length, bad: [...d.querySelectorAll('.toc a')].filter(a => !d.getElementById(a.dataset.to || a.getAttribute('href').slice(1))).length }; });
  };
  const close = p => p.click('[data-ov="close"]');
  let p = await open();
  console.log('— لجنة خاصة موقوفة');
  await go(p, 'committee-notes'); ok('ليست في أنواع البنود', !(await p.$$eval('#noteTypeSelect option', o => o.map(x => x.textContent))).includes('لجنة خاصة'));
  ok('بند محفوظ سابقًا يبقى ظاهرًا مقفلًا', /لجنة خاصة/.test(await p.$eval('#notesList', e => e.innerText)));
  await go(p, 'platform'); ok('بطاقة التشفير مخفية', await p.$eval('#studentKeyCard', e => e.offsetParent === null));
  ok('ليست في الصلاحيات', !/اللجان الخاصة/.test(await p.$eval('#permMatrix', e => e.textContent)) && await p.$$eval('#permMatrix tbody tr', r => r.length) === 6);
  console.log('— عنوان قسم بيانات التقرير');
  await go(p, 'statistics'); await p.waitForSelector('#statsRoot .st-kpis', { visible: true });
  let r = await rep(p, ['summary']); ok('وحدها: «بيانات التقرير» بلا تكرار', r.h2.at(-1) === 'بيانات التقرير' && !r.h3.includes('بيانات التقرير') && r.bad === 0 && /بيانات التقرير/.test(r.toc.at(-1)), r);
  const btn = await p.$eval('[data-ov="pdf"]', e => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); return { bg: c.backgroundColor, fg: c.color, w: r.width, top: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === e }; });
  ok('زر «تنزيل PDF» مرئي: أبيض على كحلي', btn.bg === 'rgb(41, 51, 142)' && btn.fg === 'rgb(255, 255, 255)' && btn.w > 60 && btn.top, btn);
  await (await p.$('.st-frame')).screenshot({ path: '/tmp/r14.png' }); await close(p);
  r = await rep(p, ['summary', 'method']); ok('مع المنهجية', r.h2.at(-1) === 'منهجية الحساب وبيانات التقرير' && r.h3.includes('بيانات التقرير'), r); await close(p);
  r = await rep(p, ['summary', 'notes']); ok('مع الملاحظات', r.h2.at(-1) === 'ملاحظات الجودة وبيانات التقرير', r); await close(p);
  r = await rep(p, ['summary', 'support']); ok('الاستدعاءات وحدها بلا «الإنهاء المبكر»', r.h2.includes('استدعاءات لجنة الدعم') && !r.h2.some(x => /المبكر/.test(x)), r); await close(p);
  r = await rep(p, ['summary', 'support', 'early', 'notes', 'method']); ok('الكل: العنوانان الكاملان', r.h2.includes('الاستدعاءات والإنهاء المبكر') && r.h2.at(-1) === 'جودة البيانات ومنهجية الحساب', r);
  ok('Chrome: الروابط باقية وكلها إلى أقسام موجودة', r.href === r.toc.length && r.to === 0 && r.bad === 0, r); await close(p);
  console.log('— Safari');
  const q = await open(SAFARI); await go(q, 'statistics'); await q.waitForSelector('#statsRoot .st-kpis', { visible: true });
  r = await rep(q, ['summary', 'support', 'early', 'notes', 'method']); ok('لا رابط يمكن أن يتحول إلى عنوان المنصة', r.href === 0 && r.to === r.toc.length && r.bad === 0, r);
  await q.$eval('.st-frame', f => { const a = f.contentDocument.querySelectorAll('.toc a'); a[a.length - 1].click(); }); await L.sleep(900);
  ok('الضغط داخل المعاينة ينقل', await q.$eval('.st-frame', f => { const d = f.contentDocument, a = [...d.querySelectorAll('.toc a')].at(-1), t = d.getElementById(a.dataset.to).getBoundingClientRect(); return t.top > -80 && t.top < f.clientHeight; }));
  await q.click('[data-ov="pdf"]'); await q.waitForFunction(() => window.__DL__.length >= 1, { timeout: 150000 }); const raw = Buffer.from(await q.evaluate(() => window.__DL__[0].b64), 'base64'); fs.writeFileSync('/tmp/r14.pdf', raw); const s = raw.toString('latin1');
  ok('«تنزيل PDF»: رابط داخلي لكل بند وبلا أي عنوان موقع', (s.match(/\/Subtype \/Link/g) || []).length === r.toc.length && (s.match(/\/Dest \[/g) || []).length === r.toc.length && !/\/URI/.test(s));
  const fx = await open('Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:140.0) Gecko/20100101 Firefox/140.0'); await go(fx, 'statistics'); await fx.waitForSelector('#statsRoot .st-kpis', { visible: true });
  r = await rep(fx, ['summary', 'method']); ok('Firefox: لا رابط يمكن أن يتحول إلى عنوان المنصة', r.href === 0 && r.to === r.toc.length && r.bad === 0, r);
  ok('لا أخطاء', [...p.__errors, ...q.__errors].filter(e => !/404/.test(e)).length === 0, [...p.__errors, ...q.__errors].slice(0, 3));
  await b.close(); server.close(); console.log(`${n - failed}/${n} اختبارًا ناجحًا`); process.exit(failed ? 1 : 0);
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(2); });
