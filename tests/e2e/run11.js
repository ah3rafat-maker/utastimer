'use strict';
// شاشة متابعة الاستدعاءات: لا تنام طوال يوم الامتحان (شاملًا الفواصل)، وتُترك لإعداد الجهاز خارجه.
const L = require('./lib.js');
const results = []; let failed = 0;
const ok = (name, cond, extra) => { results.push(!!cond); if (!cond) failed++; console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : '  → ' + extra)); };
const row = (n, period, hall, date) => ({ 'رمز المقرر': 'TEST10' + n, 'اسم المقرر': 'مقرر ' + n, 'الشعبة': '1', 'اليوم': '', 'التاريخ': date || '2026-12-28', 'الفترة': period, 'عدد الطلاب': 20, 'القاعة': hall });
const rows = [row(1, '8:00 - 10:00', 'C104'), row(2, '11:00 - 1:00', 'C104'), row(3, '2:00 - 4:00', 'C106'), row(4, '8:00 - 10:00', 'C106', '2026-12-30')];
const docs = () => ({ 'examData/main': { rowsJson: JSON.stringify(rows), rowCount: rows.length, updatedAt: 1, fileName: 't.xlsx' }, 'settings/config': { attendanceTime: '30' } });
const at = (t, d) => Date.parse((d || '2026-12-28') + 'T' + t + '+04:00');
// mode: ok | none (المتصفح لا يدعم) | deny (الجهاز يرفض)
const fake = mode => {
  const w = window.__wake = { held: 0, requests: 0, locks: [] };
  if (mode === 'none') { delete Navigator.prototype.wakeLock; return; }
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => {
    w.requests++;
    if (window.__wakeMode === 'deny' || (mode === 'deny' && window.__wakeMode !== 'ok')) throw new DOMException('no', 'NotAllowedError');
    const l = new EventTarget(); l.released = false; l.release = async () => { if (l.released) return; l.released = true; w.held--; l.dispatchEvent(new Event('release')); };
    w.held++; w.locks.push(l); return l;
  } } });
};
async function support(b, t, mode, d) {
  const p = await L.newPage(b, docs(), at(t, d), {});
  await p.evaluateOnNewDocument(fake, mode || 'ok');
  await p.goto(L.base + '/#support', { waitUntil: 'load' });
  await p.waitForSelector('#supportAccessCode', { visible: true, timeout: 15000 });
  await p.type('#supportAccessCode', 'any-code-1'); await p.keyboard.press('Enter');
  await p.waitForSelector('#supportNotifications', { visible: true, timeout: 15000 }); await L.sleep(1500);
  return p;
}
const held = p => p.evaluate(() => window.__wake.held);
const warn = p => p.$eval('#supportWakeWarning', e => e.offsetParent !== null);
(async () => {
  const { server, base } = L.startServer(); L.base = base; const b = await L.launch();
  console.log('— متى تبقى الشاشة يقظة');
  for (const [t, want, label, d] of [
    ['05:30:00', 0, 'قبل أول فترة بساعتين ونصف: إعداد الجهاز'], ['07:00:00', 1, 'قبل أول فترة بساعة'], ['09:00:00', 1, 'أثناء الفترة الأولى'],
    ['10:30:00', 1, 'الفاصل بين الأولى والثانية'], ['13:30:00', 1, 'الفاصل بين الثانية والثالثة'], ['15:59:00', 1, 'آخر الفترة الأخيرة'],
    ['16:20:00', 1, 'بعد آخر فترة بثلث ساعة'], ['16:45:00', 0, 'بعد آخر فترة بأكثر من نصف ساعة'], ['10:30:00', 0, 'يوم بلا امتحانات', '2026-12-29'] ]) {
    const p = await support(b, t, 'ok', d); const h = await held(p);
    ok(label, h === want && !(await warn(p)), 'held=' + h); await p.__ctx.close();
  }
  console.log('— الانتقال الحي بين الأوقات والصفحات');
  let p = await support(b, '09:59:52'); await L.sleep(22000);
  ok('انتهاء الفترة الأولى والشاشة مفتوحة: لا يُحرَّر القفل', (await held(p)) === 1 && await p.evaluate(() => window.__wake.locks.length === 1));
  await p.evaluate(() => window.__wake.locks[0].release()); ok('النظام أسقط القفل', (await held(p)) === 0);
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await L.sleep(300);
  ok('العودة إلى الصفحة تعيده فورًا', (await held(p)) === 1);
  await p.evaluate(() => window.__wake.locks[1].release()); await L.sleep(11500);
  ok('ويعود تلقائيًا بالفحص الدوري دون لمس', (await held(p)) === 1);
  await p.evaluate(() => { location.hash = 'admin'; }); await L.sleep(500);
  ok('مغادرة شاشة المتابعة تحرّره', (await held(p)) === 0);
  await p.evaluate(() => { location.hash = 'support'; }); await L.sleep(800);
  ok('العودة إليها تعيده', (await held(p)) === 1);
  await p.click('#supportLogoutBtn'); await L.sleep(800);
  ok('تسجيل الخروج يحرّره', (await held(p)) === 0);
  ok('لا أخطاء', p.__errors.filter(e => !/404/.test(e)).length === 0, p.__errors.join('|')); await p.__ctx.close();
  p = await support(b, '16:29:52'); ok('قبيل نهاية المهلة الأخيرة: يقظة', (await held(p)) === 1);
  await L.sleep(18000); ok('بعد انقضاء المهلة: يُحرَّر تلقائيًا', (await held(p)) === 0); await p.__ctx.close();

  console.log('— جهاز لا يسمح');
  p = await support(b, '10:30:00', 'deny'); ok('الرفض يظهر في تنبيه قصير', await warn(p));
  await p.evaluate(() => { window.__wakeMode = 'ok'; }); await p.mouse.click(700, 700); await L.sleep(400);
  ok('أول لمسة بعد زوال المانع تفعّله وتخفي التنبيه', (await held(p)) === 1 && !(await warn(p))); await p.__ctx.close();
  p = await support(b, '10:30:00', 'none'); ok('متصفح لا يدعم الخاصية: يظهر التنبيه', await warn(p));
  await p.screenshot({ path: '/tmp/wake_warn.png' }); await p.__ctx.close();

  console.log('— التمرير داخل القائمتين فقط، والإحصاءات ثابتة');
  const many = Array.from({ length: 40 }, (_, i) => Object.assign(row(1, i < 30 ? '8:00 - 10:00' : '11:00 - 1:00', 'C1' + (10 + i)), { 'رمز المقرر': 'TEST' + (100 + i) }));
  const now = at('08:40:00'), big = { 'examData/main': { rowsJson: JSON.stringify(many), rowCount: 40, updatedAt: 1, fileName: 't.xlsx' }, 'settings/config': { attendanceTime: '30' } };
  for (let i = 0; i < 20; i++) big['supportRequests/r' + i] = { hall: 'C1' + (10 + i), type: 'chair', createdAtMs: now - (i + 1) * 60000, examEndMs: now + 36e5, acknowledged: false };
  for (const [w, h, minHall] of [[1920, 1080, 350], [1440, 860, 240], [1366, 650, 160], [1280, 580, 110], [1024, 768, 200], [768, 1024, 150]]) {
    p = await L.newPage(b, big, now, {}); await p.setViewport({ width: w, height: h });
    await p.goto(L.base + '/#support', { waitUntil: 'load' }); await p.waitForSelector('#supportAccessCode', { visible: true });
    await p.type('#supportAccessCode', 'any-code-1'); await p.keyboard.press('Enter'); await p.waitForSelector('#supportNotifications', { visible: true }); await L.sleep(1200);
    const box = s => p.$eval(s, e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, top: r.top, bottom: r.bottom, h: e.clientHeight, sh: e.scrollHeight, st: e.scrollTop }; });
    const fixed = () => p.evaluate(() => ['#supportPage header', '#supportTodayCourses', '#supportPeriodStats', '#supportPeriodSelect'].map(s => Math.round(document.querySelector(s).getBoundingClientRect().top)).join());
    const before = await fixed(), H = await box('#supportHallStats');
    await p.mouse.move(H.x, H.y); await p.mouse.wheel({ deltaY: 400 }); await L.sleep(350);
    const H2 = await box('#supportHallStats'), N1 = await box('#supportNotifications');
    await p.mouse.move(N1.x, N1.y); await p.mouse.wheel({ deltaY: 400 }); await L.sleep(350);
    const N2 = await box('#supportNotifications'), H3 = await box('#supportHallStats');
    await p.mouse.wheel({ deltaY: 9000 }); await L.sleep(400); await p.mouse.wheel({ deltaY: 900 }); await L.sleep(300);
    const o = await p.evaluate(() => ({ scr: document.body.scrollTop + document.documentElement.scrollTop, over: document.body.scrollHeight - innerHeight, wide: document.documentElement.scrollWidth - innerWidth, head: Math.round(document.querySelector('#supportHallStats thead th').getBoundingClientRect().top - document.querySelector('#supportHallStats').getBoundingClientRect().top) }));
    ok(`${w}×${h}: كل قائمة تتمرّر وحدها والإحصاءات ثابتة`, H2.st > 0 && N1.st === 0 && N2.st > 0 && H3.st === H2.st && (await fixed()) === before, JSON.stringify({ H2, N2 }));
    ok(`${w}×${h}: الصفحة نفسها لا تتمرّر، ورأس الجدول ثابت، والقائمتان فوق شريط الحقوق`, o.scr === 0 && o.over <= 1 && o.wide <= 0 && Math.abs(o.head) <= 2 && H.bottom <= h - 40 && N1.bottom <= h - 40, JSON.stringify(o));
    ok(`${w}×${h}: مساحة كافية لجدول القاعات`, H.h >= minHall, H.h);
    if (w === 1440) {
      await p.evaluate(t => window.__dbSet('supportRequests/new1', { hall: 'NEW1', type: 'chair', createdAtMs: t, examEndMs: t + 36e5, acknowledged: false }), now); await L.sleep(600);
      ok('استدعاء جديد أثناء التمرير لأسفل: تعود القائمة لأعلى ويظهر أولًا', await p.evaluate(() => document.querySelector('#supportNotifications').scrollTop === 0 && /NEW1/.test(document.querySelector('#supportNotifications article').textContent)));
      ok('جدول القاعات يحتفظ بموضعه عند التحديث', (await box('#supportHallStats')).st === H2.st);
      await p.select('#supportPeriodSelect', '1'); await L.sleep(200);
      ok('تغيير الفترة يبدأ الجدول من أوله', (await box('#supportHallStats')).st === 0);
    }
    await p.__ctx.close();
  }
  await b.close(); server.close();
  console.log(`${results.length - failed}/${results.length} اختبارًا ناجحًا`); process.exit(failed ? 1 : 0);
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(2); });
