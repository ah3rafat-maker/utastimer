'use strict';
// رسالة الشاشة الرئيسية حسب الفصل المسجل في الإعدادات وفصل الجدول المرفوع:
// لم تبدأ (مع تاريخ أول يوم) / انتهت / جدول من فصل آخر أو غير مرفوع / بين أيام الاختبارات، بالعربية والإنجليزية.
const L = require('./lib.js');
const results = []; let failed = 0;
const ok = (name, cond, extra) => { results.push(cond); if (!cond) failed++; console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : '  → ' + extra)); };

const row = (date, period, hall, code) => ({ 'رمز المقرر': code || 'EDU101', 'اسم المقرر': 'مقرر تجريبي', 'الشعبة': '1', 'اليوم': '', 'التاريخ': date, 'الفترة': period, 'عدد الطلاب': 20, 'القاعة': hall || 'A1' });
const sched = dates => dates.map(d => row(d, '09:00 - 11:00'));
const docsFor = (rows, semester, ay) => ({
  'examData/main': { rowsJson: JSON.stringify(rows), rowCount: rows.length, updatedAt: 1, fileName: 'exams.xlsx' },
  'settings/config': Object.assign({ attendanceTime: '30' }, semester ? { semester, academicYear: ay } : {})
});
const at = iso => new Date(iso).getTime();

async function home(browser, docs, nowIso, lang) {
  const pg = await L.newPage(browser, docs, at(nowIso), {});
  if (lang === 'en') await pg.evaluateOnNewDocument(() => { try { localStorage.setItem('utas.lang', 'en'); } catch (e) { /* ignore */ } });
  await pg.goto(L.base + '/', { waitUntil: 'load' });
  await pg.waitForSelector('#emptyState:not(.hidden)', { timeout: 15000 }).catch(() => {});
  await L.sleep(500);
  const state = await pg.evaluate(() => {
    const e = document.getElementById('emptyState');
    return { hidden: e.classList.contains('hidden'), h2: (e.querySelector('h2') || {}).textContent || '', ps: [...e.querySelectorAll('p')].map(p => p.textContent.trim()) };
  });
  state.errors = pg.__errors.filter(m => !/Failed to load resource.*404/.test(m));   // favicon.ico غير موجود في الخادم التجريبي
  await pg.__ctx.close();
  return state;
}
const D = n => `2026-12-${String(n).padStart(2, '0')}`;

(async () => {
  const { server, base } = L.startServer(); L.base = base;
  const browser = await L.launch();

  console.log('— الفصل المسجل = فصل الجدول، ولم تبدأ الاختبارات');
  const fallDocs = docsFor(sched([D(21), D(22), D(24)]), 'خريف', '2026 - 2027');
  const a = await home(browser, fallDocs, '2026-12-19T15:00:00+04:00');
  ok('تظهر بطاقة الحالة', !a.hidden, JSON.stringify(a));
  ok('العنوان: لم تبدأ … (خريف 2026) بعد', a.h2 === 'لم تبدأ الامتحانات النهائية للفصل الدراسي (خريف 2026) بعد', a.h2);
  ok('السطر الثاني: العام الأكاديمي 2026 - 2027', a.ps[0] === 'للعام الأكاديمي 2026 - 2027', JSON.stringify(a.ps));
  ok('السطر الثالث: وتبدأ يوم الاثنين 21 / 12 / 2026 (أول يوم اختبارات)', a.ps[1] === 'وتبدأ يوم الاثنين 21 / 12 / 2026', JSON.stringify(a.ps));
  ok('لا أخطاء في الصفحة', a.errors.length === 0, a.errors.join(' | '));

  console.log('— قبل أول اختبار في نفس يومه');
  const a2 = await home(browser, fallDocs, '2026-12-21T07:00:00+04:00');
  ok('صباح أول يوم: ما زالت «لم تبدأ» وتبدأ يوم اليوم', /لم تبدأ/.test(a2.h2) && a2.ps[1] === 'وتبدأ يوم الاثنين 21 / 12 / 2026', JSON.stringify(a2));

  console.log('— بعد انتهاء الاختبارات');
  const b = await home(browser, fallDocs, '2026-12-25T10:00:00+04:00');
  ok('العنوان: انتهت الامتحانات … (خريف 2026)', b.h2 === 'انتهت الامتحانات النهائية للفصل الدراسي (خريف 2026)', b.h2);
  ok('السطر الثاني: العام الأكاديمي 2026 - 2027 ولا سطر ثالث', b.ps.length === 1 && b.ps[0] === 'للعام الأكاديمي 2026 - 2027', JSON.stringify(b.ps));

  console.log('— بين أيام الاختبارات (السلوك السابق كما هو)');
  const c = await home(browser, fallDocs, '2026-12-22T18:00:00+04:00');
  ok('لا يوجد امتحانات حاليًا + أقرب امتحان', /لا يوجد امتحانات حاليًا/.test(c.h2) && /أقرب امتحان سيكون بتاريخ/.test(c.ps[0] || ''), JSON.stringify(c));

  console.log('— جدول من فصل آخر (ربيع 2026) والفصل المسجل خريف 2026');
  const springRows = sched(['2026-05-20', '2026-05-21', '2026-06-03']);
  const d = await home(browser, docsFor(springRows, 'خريف', '2026 - 2027'), '2026-12-19T15:00:00+04:00');
  ok('لم يُرفع جدول … (خريف 2026) بعد — وليس «انتهت»', d.h2 === 'لم يُرفع جدول الامتحانات النهائية للفصل الدراسي (خريف 2026) بعد', d.h2);
  ok('السطر الثاني: العام الأكاديمي 2026 - 2027', d.ps[0] === 'للعام الأكاديمي 2026 - 2027', JSON.stringify(d.ps));

  console.log('— الفصل المسجل ربيع 2026 والجدول لربيع 2026 (كالصورة المرفقة)');
  const e = await home(browser, docsFor(springRows, 'ربيع', '2025 - 2026'), '2026-12-19T15:00:00+04:00');
  ok('انتهت الامتحانات النهائية للفصل الدراسي (ربيع 2026) / 2025 - 2026', e.h2 === 'انتهت الامتحانات النهائية للفصل الدراسي (ربيع 2026)' && e.ps[0] === 'للعام الأكاديمي 2025 - 2026', JSON.stringify(e));

  console.log('— لا يوجد جدول مرفوع');
  const f = await home(browser, docsFor([], 'خريف', '2026 - 2027'), '2026-12-19T15:00:00+04:00');
  ok('لم يُرفع جدول … (خريف 2026) بعد', f.h2 === 'لم يُرفع جدول الامتحانات النهائية للفصل الدراسي (خريف 2026) بعد', f.h2);

  console.log('— الفصل الصيفي (الخيار «صيفي» في الإعدادات)');
  const g = await home(browser, docsFor(sched(['2026-08-20', '2026-08-23']), 'صيفي', '2025 - 2026'), '2026-09-10T10:00:00+04:00');
  ok('انتهت … (صيفي 2026) — «صيفي» يطابق جدول أغسطس 2026', g.h2 === 'انتهت الامتحانات النهائية للفصل الدراسي (صيفي 2026)', g.h2);
  const g2 = await home(browser, docsFor(sched(['2026-08-20', '2026-08-23']), 'صيفي', '2025 - 2026'), '2026-08-10T10:00:00+04:00');
  ok('قبل الصيفي: لم تبدأ … وتبدأ يوم الخميس 20 / 08 / 2026', /لم تبدأ/.test(g2.h2) && g2.ps[1] === 'وتبدأ يوم الخميس 20 / 08 / 2026', JSON.stringify(g2));

  console.log('— جدول يناير يتبع خريف السنة السابقة');
  const h = await home(browser, docsFor(sched(['2027-01-04', '2027-01-06']), 'خريف', '2026 - 2027'), '2026-12-19T15:00:00+04:00');
  ok('جدول 2027-01 مع خريف 2026 ⇒ لم تبدأ (وليس «غير مرفوع»)', /لم تبدأ/.test(h.h2) && h.ps[1] === 'وتبدأ يوم الاثنين 04 / 01 / 2027', JSON.stringify(h));

  console.log('— الإنجليزية');
  const en1 = await home(browser, fallDocs, '2026-12-19T15:00:00+04:00', 'en');
  ok('English: لم تبدأ', /have not started yet/.test(en1.h2) && /Fall 2026/.test(en1.h2), en1.h2);
  ok('English: تبدأ يوم', /^Starting on Monday/.test(en1.ps[1] || '') && !/[؀-ۿ]/.test(en1.ps.join(' ') + en1.h2), JSON.stringify(en1));
  const en2 = await home(browser, docsFor(springRows, 'خريف', '2026 - 2027'), '2026-12-19T15:00:00+04:00', 'en');
  ok('English: جدول غير مرفوع', /schedule for Semester \(Fall 2026\) has not been uploaded yet/.test(en2.h2) && !/[؀-ۿ]/.test(en2.h2 + en2.ps.join(' ')), JSON.stringify(en2));
  const en3 = await home(browser, fallDocs, '2026-12-25T10:00:00+04:00', 'en');
  ok('English: انتهت', /have ended/.test(en3.h2), en3.h2);

  await browser.close(); server.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} اختبارًا ناجحًا`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(2); });
