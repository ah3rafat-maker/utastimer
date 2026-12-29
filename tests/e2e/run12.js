'use strict';
// قالب التقارير (v101): غلاف، محتويات بروابط، صفحة أخيرة، تقرير الجدول الواحد، والتنزيل بروابط داخلية — من داخل المنصة
const fs = require('fs'), path = require('path');
const L = require('./lib.js'); const seed = require('./seed.js');
let n = 0, failed = 0; const ok = (name, c, x) => { n++; if (!c) failed++; console.log((c ? '  ✓ ' : '  ✗ ') + name + (c ? '' : '  → ' + x)); };
const OUT = process.env.OUT12 || '/tmp/rep12'; fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const { server, base } = L.startServer(); const b = await L.launch(); const { docs, data } = seed(7);
  docs['settings/config'].semester = 'خريف'; docs['settings/config'].academicYear = '2026 - 2027';
  docs['attendanceReports/x'] = docs['attendanceReports/rep0'];
  const p = await L.newPage(b, docs, data.now.getTime(), { captureDownloads: true });
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(base + '/#admin', { waitUntil: 'load' }); await p.waitForSelector('#loginBtn', { visible: true }); await p.click('#loginBtn');
  await p.waitForSelector('[data-settings-section-target="statistics"]', { visible: true, timeout: 15000 }); await L.sleep(500);
  await p.click('[data-settings-section-target="statistics"]'); await p.waitForSelector('#statsRoot .st-kpis', { visible: true, timeout: 15000 });
  const openRep = async (preset, click) => {
    if (preset) { await p.evaluate(v => document.querySelector(`input[name="stPreset"][value="${v}"]`).click(), preset); await L.sleep(300); }
    const t0 = Date.now(); await p.evaluate(s => document.querySelector(s).click(), click || '[data-act="pdf"]');
    await p.waitForFunction(() => { const x = document.querySelector('[data-ov="pdf"]'); return x && !x.disabled; }, { timeout: 60000 }); await L.sleep(400); return Date.now() - t0;
  };
  const info = () => p.$eval('.st-frame', f => { const d = f.contentDocument, pg = [...d.querySelectorAll('.page')]; return { n: pg.length, h1: d.querySelector('.cover h1').textContent, org: d.querySelector('.cover .org')?.textContent || '', term: d.querySelector('.cover .term').textContent, scope: d.querySelector('.cover .scope')?.textContent || '', foot: d.querySelector('.run-foot').innerText.replace(/\s+/g, ' '), toc: d.querySelectorAll('.toc a').length, back: !!d.querySelector('.back'), land: pg[0].offsetWidth > pg[0].offsetHeight, imgs: [...d.images].every(i => i.naturalWidth > 0), secs: d.querySelectorAll('.sec .no').length, over: pg.filter(x => { const q = x.querySelector('.page-body') || x; return q.scrollHeight > q.clientHeight + 1 || q.scrollWidth > q.clientWidth + 1; }).length, text: d.body.innerText }; });
  const dl = async (name, count) => { const t = Date.now(); await p.click('[data-ov="pdf"]'); await p.waitForFunction(c => window.__DL__.length >= c, { timeout: 150000 }, count); const x = await p.evaluate(() => window.__DL__[window.__DL__.length - 1]); const f = path.join(OUT, name + '.pdf'); fs.writeFileSync(f, Buffer.from(x.b64, 'base64')); return { f, raw: fs.readFileSync(f, 'latin1'), ms: Date.now() - t, kb: Math.round(x.b64.length * .75 / 1024) }; };

  console.log('— التقرير التنفيذي (طولي)');
  let ms = await openRep('executive'); let r = await info();
  ok('الغلاف: الاسم والفصل بلا نطاق جزئي', r.h1.length > 3 && r.term === 'فصل الخريف 2026' && r.scope === '' && r.imgs, JSON.stringify([r.h1, r.term, r.scope, r.imgs]));
  ok('التذييل: اللجنة - الفصل، ثم صفحة س من ص', new RegExp(`^لجنة دعم ومراقبة الامتحانات - فصل الخريف 2026 صفحة 2 من ${r.n}$`).test(r.foot), r.foot);
  ok('محتويات وصفحة أخيرة وبلا فيض', r.toc >= 3 && r.back && r.over === 0, JSON.stringify([r.toc, r.back, r.over]));
  await p.$eval('.st-frame', f => { f.contentDocument.querySelectorAll('.toc a')[2].click(); }); await L.sleep(900);
  ok('الضغط على بند في المحتويات ينقل إليه داخل المعاينة ولا يغادرها', await p.$eval('.st-frame', f => { const d = f.contentDocument, a = d.querySelectorAll('.toc a')[2], t = d.getElementById(a.getAttribute('href').slice(1)).getBoundingClientRect(); return t.top > -80 && t.top < f.clientHeight && !!d.querySelector('.cover'); }));
  let x = await dl('executive', 1);
  ok('التنزيل: عدد الصفحات مطابق', (x.raw.match(/\/Type \/Page /g) || []).length === r.n, x.kb + 'KB');
  ok('التنزيل: رابط لكل بند في المحتويات', (x.raw.match(/\/Subtype \/Link/g) || []).length === r.toc, (x.raw.match(/\/Subtype \/Link/g) || []).length + '/' + r.toc);
  console.log(`   تجهيز ${ms}ms، تنزيل ${x.ms}ms، ${x.kb}KB، ${r.n} صفحة`); await p.click('[data-ov="close"]');

  console.log('— التقرير الشامل (عرضي)');
  ms = await openRep('full'); r = await info();
  ok('عنوانه «التقرير الختامي» ثم «للجنة…»، عرضي', r.h1 === 'التقرير الختامي' && r.org === 'للجنة دعم ومراقبة الامتحانات' && r.land && r.over === 0, JSON.stringify([r.h1, r.org, r.land, r.over]));
  ok('تسعة أقسام مرقّمة في المحتويات', r.secs === 9, r.secs); console.log(`   تجهيز ${ms}ms، ${r.n} صفحة`);
  if (process.env.BIG) { x = await dl('full', 2); console.log(`   تنزيل ${x.ms}ms، ${x.kb}KB`); }
  await p.click('[data-ov="close"]');

  console.log('— جدول واحد مع تصفية');
  const day = await p.$eval('[data-f="scope"]', e => { e.value = 'day'; e.dispatchEvent(new Event('change', { bubbles: true })); return e.value; }).catch(e => 'ERR ' + e.message); await L.sleep(500);
  await p.$eval('[data-f="day"]', e => { e.value = [...e.options].map(o => o.value).filter(Boolean)[0]; e.dispatchEvent(new Event('change', { bubbles: true })); }); await L.sleep(500);
  await p.evaluate(() => document.querySelector('[data-tab="courses"]').click()); await L.sleep(400);
  const c0 = await p.evaluate(() => window.__DL__.length); await openRep(null, '.st-panel [data-act="tp"]'); r = await info();
  ok('غلاف ثم الجدول مباشرة: بلا محتويات ولا صفحة أخيرة', r.toc === 0 && !r.back && r.secs === 0 && r.n >= 2 && r.over === 0, JSON.stringify([r.toc, r.back, r.secs, r.n, r.over]));
  ok('النطاق الجزئي مكتوب على الغلاف', r.scope.length > 5, day + ' / ' + r.scope);
  x = await dl('single', c0 + 1); ok('تنزيل تقرير الجدول الواحد', x.raw.startsWith('%PDF-1.4') && !/Subtype \/Link/.test(x.raw)); await p.click('[data-ov="close"]');

  console.log('— الإنجليزية');
  await p.evaluate(() => document.querySelector('#adminPage [data-lang-toggle]').click()); await L.sleep(600);
  await p.evaluate(() => { const t = document.querySelector('[data-tab="overview"]'); t && t.click(); }); await L.sleep(300);
  const c1 = await p.evaluate(() => window.__DL__.length); await openRep('support'); r = await info();
  ok('الغلاف والتذييل بالإنجليزية', r.term === 'Fall Semester 2026' && /^Exam Support and Proctoring Committee - Fall Semester 2026 Page 2 of \d+$/.test(r.foot) && r.over === 0, JSON.stringify([r.h1, r.org, r.term, r.foot]));
  x = await dl('en-support', c1 + 1); ok('التنزيل بالإنجليزية بروابط', /Subtype \/Link/.test(x.raw));
  ok('لا أخطاء', p.__errors.filter(e => !/404/.test(e)).length === 0, p.__errors.slice(0, 3).join(' | '));
  await b.close(); server.close(); console.log(`${n - failed}/${n} اختبارًا ناجحًا`); process.exit(failed ? 1 : 0);
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(2); });
