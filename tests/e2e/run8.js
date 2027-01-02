'use strict';
// شاشة القاعة: زرّا الزيادة والنقصان في نافذة الغياب، وملء الشاشة تلقائيًا عند فتح القاعة.
const L = require('./lib.js');
const results = []; let failed = 0;
const ok = (name, cond, extra) => { results.push(!!cond); if (!cond) failed++; console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : '  → ' + extra)); };
const row = (n, hall, students) => ({ 'رمز المقرر': 'TEST10' + n, 'اسم المقرر': 'مقرر ' + n, 'الشعبة': '1', 'اليوم': 'الخميس', 'التاريخ': '2026-12-24', 'الفترة': '10:00 - 11:00', 'عدد الطلاب': students, 'القاعة': hall });
const rows = [row(1, 'C104', 3), row(2, 'C104', 49), row(3, 'C106', 20)];
const docs = (extra) => Object.assign({ 'examData/main': { rowsJson: JSON.stringify(rows), rowCount: rows.length, updatedAt: 1, fileName: 't.xlsx' }, 'settings/config': { attendanceTime: '30', semester: 'خريف', academicYear: '2026 - 2027' } }, extra);
const at = t => Date.parse('2026-12-24T' + t + '+04:00');
const full = p => p.evaluate(() => !!document.fullscreenElement);
const hallShown = p => p.$eval('#examView', e => !e.classList.contains('hidden'));
async function open(browser, t, d, vp) {
  const p = await L.newPage(browser, d || docs(), at(t), {});
  await p.setViewport(vp || { width: 1920, height: 1080 });
  await p.goto(L.base + '/', { waitUntil: 'load' });
  await p.waitForFunction(() => document.querySelectorAll('#hallSelect option').length > 1, { timeout: 15000 });
  return p;
}
(async () => {
  const { server, base } = L.startServer(); L.base = base;
  const browser = await L.launch();

  console.log('— ملء الشاشة مع لمسة المستخدم');
  let p = await open(browser, '10:05:00');
  await p.mouse.click(5, 900);                    // لمسة تمنح الإذن للمتصفح كما في الاستخدام الفعلي
  await p.select('#hallSelect', 'C104'); await L.sleep(1500);
  ok('القاعة فُتحت', await hallShown(p)); ok('الشاشة امتلأت تلقائيًا', await full(p));
  await p.click('#examView #timer').catch(() => {}); ok('أثناء الاختبار: لا زر تصغير', await p.$eval('#fullScreenBtn', e => e.getClientRects().length === 0));
  await p.evaluate(() => document.exitFullscreen()); await L.sleep(1300); await p.mouse.click(400, 500); await L.sleep(500);
  ok('إن خرجت بأي وسيلة تعود مع أول لمسة', await full(p));
  await p.__ctx.close();

  console.log('— المتصفح رفض الطلب (بلا لمسة): أول لمسة تالية تملأ الشاشة');
  p = await open(browser, '10:05:00');
  await p.evaluate(() => { const o = Element.prototype.requestFullscreen; let n = 0; Element.prototype.requestFullscreen = function () { return n++ ? o.call(this) : Promise.reject(new TypeError('denied')); }; });
  await p.select('#hallSelect', 'C104'); await L.sleep(1200);
  ok('القاعة تُفتح طبيعيًا رغم الرفض', await hallShown(p));
  await p.mouse.click(400, 500); await L.sleep(600);
  ok('أول لمسة تملأ الشاشة', await full(p)); await p.__ctx.close();

  p = await open(browser, '10:05:00');
  await p.evaluate(() => { const o = Element.prototype.requestFullscreen; let n = 0; Element.prototype.requestFullscreen = function () { return n++ ? o.call(this) : Promise.reject(new TypeError('denied')); }; });
  await p.select('#hallSelect', 'C104'); await L.sleep(1200);
  await p.evaluate(() => { if (!document.fullscreenElement) document.getElementById('fullScreenBtn').click(); }); await L.sleep(600);
  ok('زر الملء والملء التلقائي لا يتعارضان', await full(p));
  await p.__ctx.close();

  console.log('— إعادة تحميل الصفحة والقاعة مفتوحة');
  p = await open(browser, '10:05:00');
  await p.select('#hallSelect', 'C104'); await L.sleep(1000);
  await p.reload({ waitUntil: 'load' }); await L.sleep(1800);
  if (await hallShown(p)) { await p.mouse.click(400, 500); await L.sleep(600); ok('بعد التحديث: أول لمسة تملأ الشاشة', await full(p)); }
  else ok('بعد التحديث: القاعة مستعادة', false, 'لم تُستعد القاعة');
  await p.__ctx.close();

  console.log('— نافذة الغياب');
  p = await open(browser, '10:30:05');
  await p.mouse.click(5, 900); await p.select('#hallSelect', 'C104');
  await p.waitForSelector('#attendanceModal:not(.hidden)', { timeout: 15000 });
  const st = i => p.evaluate(k => { const s = document.querySelectorAll('.absence-stepper')[k]; const b = s.querySelectorAll('button'); return { v: s.querySelector('input').value, minus: b[0].disabled, plus: b[1].disabled }; }, i);
  const btn = async (i, w) => (await p.$$('.absence-stepper'))[i].$(`[data-absence-step="${w}"]`);
  ok('زرّان لكل شعبة', (await p.$$('[data-absence-step]')).length === 4);
  let s = await st(0); ok('البداية: صفر والنقصان معطّل', s.v === '0' && s.minus && !s.plus, JSON.stringify(s));
  const plus = await btn(0, 1), minus = await btn(0, -1);
  for (let i = 0; i < 5; i++) await plus.click().catch(() => {});
  s = await st(0); ok('الزيادة تتوقف عند عدد طلبة الشعبة (3)', s.v === '3' && s.plus, JSON.stringify(s));
  await minus.click(); s = await st(0); ok('النقصان يعمل', s.v === '2' && !s.plus, JSON.stringify(s));
  const input2 = (await p.$$('[data-absence-input]'))[1];
  await input2.click(); await p.keyboard.type('4'); s = await st(1);
  ok('لمس الخانة والكتابة يستبدلان الصفر', s.v === '4' && !s.minus, JSON.stringify(s));
  const size = await plus.boundingBox(); ok('حجم الزر مناسب للمس (48 فأكثر)', size.width >= 48 && size.height >= 48, JSON.stringify(size));
  await p.screenshot({ path: '/tmp/vid/abs.png' });
  await p.click('#attendanceSubmitBtn'); await L.sleep(1000);
  const rep = (await L.writes(p)).find(x => x[1].startsWith('attendanceReports/'));
  ok('التقرير المرسل: المجموع 6 (2 + 4)', rep && rep[2].totalAbsence === 6, JSON.stringify(rep && rep[2].totalAbsence));
  ok('تبقى الشاشة ممتلئة بعد الإرسال', await full(p)); ok('لا أخطاء', p.__errors.filter(m => !/404/.test(m)).length === 0, p.__errors.join('|'));
  await p.__ctx.close();

  console.log('— على الهاتف');
  p = await open(browser, '10:30:05', null, { width: 375, height: 760 });
  await p.select('#hallSelect', 'C104'); await p.waitForSelector('#attendanceModal:not(.hidden)', { timeout: 15000 });
  const over = await p.evaluate(() => { const c = document.querySelector('.attendance-modal-card').getBoundingClientRect(); return [...document.querySelectorAll('.absence-step')].every(b => { const r = b.getBoundingClientRect(); return r.left >= c.left && r.right <= c.right; }); });
  ok('الأزرار داخل النافذة', over); await p.screenshot({ path: '/tmp/vid/abs_m.png' }); await p.__ctx.close();

  await browser.close(); server.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} اختبارًا ناجحًا`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(2); });
