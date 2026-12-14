'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../stats-engine.js');

// --- بيانات اصطناعية بنفس شكل normalizeExam في app.js
function exam(date, startH, endH, hall, code, name, section, students) {
  const fmt = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const sMin = startH * 60, eMin = endH * 60;
  return { courseCode: code, courseName: name, section, date, periodRaw: `${startH}:00 - ${endH}:00`, students, hall,
    period: { startMinutes: sMin, endMinutes: eMin, startText: fmt(sMin), endText: fmt(eMin) } };
}
const key = e => [e.date, e.periodRaw, e.hall, e.courseCode, e.courseName, e.section].join('|');

const exams = [
  exam('2026-12-13', 9, 11, 'A1', 'MATH101', 'رياضيات', '1', 40),
  exam('2026-12-13', 9, 11, 'A1', 'ENG101', 'إنجليزي', '12', 30),     // SIS (خانتان)
  exam('2026-12-13', 9, 11, 'B2', 'MATH101', 'رياضيات', '2', 50),
  exam('2026-12-13', 13, 15, 'A1', 'PHY101', 'فيزياء', '1', 20),
  exam('2026-12-14', 9, 11, 'A1', 'CHEM101', 'كيمياء', '1', 60),
];
const rep = (hall, date, period, rows, t) => ({ hall, date, periodText: period, submittedAtMs: t, totalAbsence: rows.reduce((s, r) => s + r[1], 0),
  details: rows.map(([e, n]) => ({ examKey: key(e), courseCode: e.courseCode, courseName: e.courseName, section: e.section, students: e.students, absenceCount: n, hall: e.hall, examDate: e.date, periodText: period })) });

const now = new Date(2026, 11, 13, 12, 0, 0); // 13/12/2026 12:00 محلي
const reports = [
  rep('A1', '2026-12-13', '09:00 - 11:00', [[exams[0], 4], [exams[1], 3]], 1000),
  rep('B2', '2026-12-13', '09:00 - 11:00', [[exams[2], 5]], 1001),
  // تقرير مُعاد الإرسال لنفس اللجنة: الأحدث يغلب
  rep('B2', '2026-12-13', '09:00 - 11:00', [[exams[2], 6]], 2000),
];
const requests = [
  { id: 'r1', kind: 'call', type: 'استدعاء مراقب', hall: 'A1', createdAtMs: 1_000_000, acknowledged: true, acknowledgedAtMs: 1_090_000 },
  { id: 'r2', kind: 'call', type: 'استدعاء مراقب', hall: 'A1', createdAtMs: 2_000_000, acknowledged: true, acknowledgedAtMs: 2_030_000 },
  { id: 'r3', kind: 'call', type: 'أوراق إضافية', hall: 'B2', createdAtMs: 3_000_000, acknowledged: false, acknowledgedAtMs: 0 },
  { id: 'r4', kind: 'earlyFinish', type: 'انتهاء اختبار', hall: 'A1', createdAtMs: 4_000_000 },
  { id: 'r5', kind: 'absence', examKey: key(exams[3]), absenceCount: 2, createdAtMs: 5_000_000 }, // احتياطي قديم
];

const ds = S.buildDataset({ exams, reports, requests, attendanceMinutes: 30, now });
const out = S.compute(S.applyFilters(ds, {}));

test('المجاميع الأساسية', () => {
  assert.equal(out.summary.examRows, 5);
  assert.equal(out.summary.students, 200);
  assert.equal(out.summary.courses, 4); // MATH101 له شعبتان
  assert.equal(out.summary.halls, 2);
  assert.equal(out.summary.committees, 4);
  assert.equal(out.summary.sectionsCims, 4);
  assert.equal(out.summary.sectionsSis, 1);
  assert.equal(out.summary.studentsSis, 30);
});

test('الغياب: الأحدث يغلب، ونسبته على الصفوف المُبلَّغة فقط', () => {
  // A1: 4+3 ، B2: 6 (وليس 5) ، PHY101 من بلاغ قديم: 2
  assert.equal(out.summary.absent, 4 + 3 + 6 + 2);
  const rated = 40 + 30 + 50 + 20;
  assert.equal(out.summary.studentsReported, rated);
  assert.ok(Math.abs(out.summary.absentRate - (15 / rated) * 100) < 1e-9);
  assert.equal(out.summary.reportedRows, 4);
});

test('تغطية الإبلاغ: لجان حان موعدها فقط', () => {
  // 13/12 09:00 و13:00 حان موعدهما (الآن 12:00 → 13:00+30 لم يحن). 14/12 مستقبلية.
  assert.equal(out.summary.committeesEligible, 2);
  assert.equal(out.summary.committeesReported, 2);
  assert.equal(out.summary.reportCoverage, 100);
});

test('وقت الاستجابة والمهام', () => {
  assert.equal(out.summary.callsTotal, 3);
  assert.equal(out.summary.callsAcked, 2);
  assert.equal(out.summary.callsPending, 1);
  assert.equal(out.summary.avgResponseSec, (90 + 30) / 2);
  assert.equal(out.summary.medianResponseSec, 60);
  assert.equal(out.summary.maxResponseSec, 90);
  assert.equal(out.summary.earlyFinishCount, 1);
});

test('الفلترة بيوم واحد', () => {
  const o = S.compute(S.applyFilters(ds, { scope: 'day', day: '2026-12-13' }));
  assert.equal(o.summary.examRows, 4);
  assert.equal(o.summary.students, 140);
  assert.equal(o.summary.absent, 4 + 3 + 6 + 2);
});

test('الفلترة بالقاعة والفترة', () => {
  const o = S.compute(S.applyFilters(ds, { hall: 'A1', period: '09:00 - 11:00' }));
  assert.equal(o.summary.examRows, 3); // MATH101/1 + ENG101/12 + CHEM101/1 (نفس الفترة النصية في يومين)
  const o2 = S.compute(S.applyFilters(ds, { hall: 'B2' }));
  assert.equal(o2.summary.absent, 6);
});

test('نوع الشعبة', () => {
  const o = S.compute(S.applyFilters(ds, { sectionType: 'SIS' }));
  assert.equal(o.summary.examRows, 1);
  assert.equal(o.summary.absent, 3);
});

test('تجميع حسب اليوم يطابق المجموع', () => {
  assert.equal(out.byDay.reduce((s, d) => s + d.absent, 0), out.summary.absent);
  assert.equal(out.byDay.reduce((s, d) => s + d.students, 0), out.summary.students);
  assert.equal(out.byHall.reduce((s, d) => s + d.absent, 0), out.summary.absent);
  assert.equal(out.byCourse.reduce((s, d) => s + d.absent, 0), out.summary.absent);
  assert.equal(out.byDayPeriod.reduce((s, d) => s + d.students, 0), out.summary.students);
});

test('نسبة الغياب null عند عدم وجود تقارير (لا صفر مضلل)', () => {
  const d2 = S.buildDataset({ exams, reports: [], requests: [], attendanceMinutes: 30, now });
  const o = S.compute(S.applyFilters(d2, {}));
  assert.equal(o.summary.absentRate, null);
  assert.equal(S.fmtPct(o.summary.absentRate), '—');
});

test('ملاحظات الجودة: غياب أكبر من المسجلين', () => {
  const bad = [rep('A1', '2026-12-13', '09:00 - 11:00', [[exams[0], 99]], 3000)];
  const d = S.buildDataset({ exams, reports: bad, requests: [], attendanceMinutes: 30, now });
  const o = S.compute(S.applyFilters(d, {}));
  assert.ok(o.notes.some(n => n.level === 'error' && /يتجاوز/.test(n.text)));
});

test('absenceTotalForExams لا يجمع تقريرين لنفس الشعبة', () => {
  assert.equal(S.absenceTotalForExams([exams[2]], reports, [], key), 6);
  assert.equal(S.absenceTotalForExams([exams[3]], reports, requests, key), 2);
  assert.equal(S.absenceTotalForExams([], reports, requests, key), 0);
});

test('أدوات التنسيق', () => {
  assert.equal(S.fmtDate('2026-12-13'), '13/12/2026');
  assert.equal(S.dayName('2026-12-13'), 'الأحد');
  assert.equal(S.toWestern('٠١٢٣٤٥٦٧٨٩'), '0123456789');
  assert.equal(S.sectionLabel('12'), 'SIS(12)');
  assert.equal(S.sectionLabel('٣'), 'CIMS(3)');
  assert.equal(S.fmtDuration(125), '2 د 5 ث');
  assert.equal(S.fmtInt(1234567), '1,234,567');
});

test('مطابقة عكسية (brute force) للغياب والنسبة', () => {
  let abs = 0, stu = 0;
  const latest = new Map();
  reports.slice().sort((a, b) => a.submittedAtMs - b.submittedAtMs).forEach(r => r.details.forEach(d => latest.set(d.examKey, d)));
  exams.forEach(e => { const d = latest.get(key(e)); if (d) { abs += d.absenceCount; stu += e.students; } });
  const fallback = 2; stu += 20; abs += fallback; // PHY101 من بلاغ قديم
  assert.equal(out.summary.absent, abs);
  assert.equal(out.summary.studentsReported, stu);
});

test('العدد والمعدود بالعربية', () => {
  assert.equal(S.n('student', 1), 'طالب واحد');
  assert.equal(S.n('student', 2), 'طالبان');
  assert.equal(S.n('student', 6), '6 طلاب');
  assert.equal(S.n('student', 11), '11 طالبًا');
  assert.equal(S.n('student', 1200), '1,200 طالبًا');
  assert.equal(S.n('committee', 0), '0 لجان');
});

// ---------------------------------------------------------------- ملاحظات لجنة الدعم والمراقبة
const NOTES = [
  { id: 'n3', date: '2026-12-14', periodKey: '09:00 - 11:00', type: 'cheating', details: 'حالة غش', hall: 'A1', authorName: 'عضو ب', createdAtMs: 30 },
  { id: 'n1', date: '2026-12-13', periodKey: '13:00 - 15:00', type: 'reserve_call', details: 'استدعاء', hall: 'B2', authorName: 'عضو أ', createdAtMs: 20 },
  { id: 'n2', date: '2026-12-13', periodKey: '09:00 - 11:00', type: 'primary_absent', details: '  غياب مراقب ', authorEmail: 'x@y.z', createdAtMs: 10 },
  { id: 'bad', date: 'غير صالح', type: 'other', details: 'x' },
  null
];
test('ملاحظات اللجنة: الترتيب (اليوم ثم بداية الفترة ثم وقت الإدخال) وتنظيف النص وتجاهل غير الصالح', () => {
  const r = S.filterNotes(NOTES, S.applyFilters(ds, {}));
  assert.deepEqual(r.map(n => n.id), ['n2', 'n1', 'n3']);
  assert.equal(r[0].details, 'غياب مراقب');
  assert.equal(r[0].authorName, 'x@y.z', 'عند غياب الاسم يُستعمل البريد كاحتياط');
  assert.equal(r[0].typeLabel, 'غياب مراقب أساسي');
  assert.equal(r[0].day, S.dayName('2026-12-13'));
});
test('ملاحظات اللجنة: مرشّحات التاريخ والفترة والقاعة (الملاحظة العامة تبقى عند ترشيح قاعة)', () => {
  const byDay = S.filterNotes(NOTES, S.applyFilters(ds, { scope: 'day', day: '2026-12-13' }));
  assert.deepEqual(byDay.map(n => n.id), ['n2', 'n1']);
  const byHall = S.filterNotes(NOTES, S.applyFilters(ds, { hall: 'A1' }));
  assert.deepEqual(byHall.map(n => n.id), ['n2', 'n3'], 'n2 بلا قاعة فتخص الفترة كلها؛ n1 قاعة أخرى فتُستبعد');
  const byPeriod = S.filterNotes(NOTES, S.applyFilters(ds, { period: '09:00 - 11:00' }));
  assert.deepEqual(byPeriod.map(n => n.id), ['n2', 'n3']);
  assert.deepEqual(S.filterNotes(null, S.applyFilters(ds, {})), []);
});
test('ملخص الملاحظات حسب النوع يستبعد الأنواع الصفرية ويحفظ ترتيب الأنواع', () => {
  const r = S.notesByType(S.filterNotes(NOTES, S.applyFilters(ds, {})));
  assert.deepEqual(r, [{ type: 'غياب مراقب أساسي', count: 1 }, { type: 'استدعاء احتياطي', count: 1 }, { type: 'حالة غش', count: 1 }]);
});
test('نموذج التقرير: جداول الملاحظات لا تظهر إلا عند اختيار القسم، والمعدّ بالاسم، ونطاق التقرير بلا عدد صفوف', () => {
  global.UTASStats = S; const M = require('../report-model.js');
  const f = { scope: 'all' }, fds = S.applyFilters(ds, f), o = S.compute(fds, { highAbsenceRate: 10 });
  const meta = { term: 'ف', generatedAt: 'x', generatedBy: 'د. اسم', scopeText: M.describeScope(f, fds.range), lastUpdate: 'x', attendanceMinutes: 30, fingerprint: M.fingerprintOf(o, f) };
  const notes = S.filterNotes(NOTES, fds);
  const withSec = M.build(o, meta, { sections: { committeeNotes: 1 }, committeeNotes: notes, title: 'ت' });
  const t = withSec.tables.find(x => x.id === 'committeeNotes');
  assert.ok(t && t.rows.length === 3);
  assert.ok(withSec.tables.find(x => x.id === 'committeeNotesByType'));
  const without = M.build(o, meta, { sections: { summary: 1 }, committeeNotes: notes, title: 'ت' });
  assert.ok(!without.sectionsOn.committeeNotes, 'القسم غير مختار فلا يُعرض في التقرير');
  assert.ok(withSec.sectionsOn.committeeNotes);
  assert.ok(!/الصفوف|صف/.test(M.describeScope(f, fds.range)), 'لا عدد صفوف في نطاق التقرير');
  assert.equal(withSec.meta.generatedBy, 'د. اسم');
});

test('الموقّعون: الافتراضي (الإعداد بلا مسمّى، الاعتماد برئيس اللجنة بمسمّاه)، ولا صفة تحت اسم المعدّ', () => {
  global.UTASStats = S; const M = require('../report-model.js');
  const cfg = { supportChairName: 'د. رئيس', supportChairTitle: 'رئيس لجنة دعم ومراقبة الامتحانات' };
  const r = M.resolveSigners(k => cfg[k], 'د. أحمد');
  assert.deepEqual(r.signers.map(s => s.role), ['أعدّه', 'اعتمده']);
  assert.equal(r.signers[0].name, 'د. أحمد'); assert.equal(r.signers[0].title, '');
  assert.equal(r.signers[1].name, 'د. رئيس'); assert.ok(/رئيس لجنة/.test(r.signers[1].title));
  assert.equal(r.preparedBy, 'د. أحمد');
});
test('الموقّعون: نائب الرئيس مراجعًا ثم اعتماد الرئيس، والتحكم بإظهار المسمّى لكل خانة', () => {
  global.UTASStats = S; const M = require('../report-model.js');
  const cfg = { supportChairName: 'د. رئيس', supportChairTitle: 'الرئيس', supportDeputyName: 'د. نائب', supportDeputyTitle: 'نائب الرئيس',
    reportSignPrepare: 'issuer', reportSignReview: 'deputy', reportSignApprove: 'chair', reportShowTitleReview: '0', reportShowTitleApprove: '1', reportShowTitlePrepare: '1' };
  const r = M.resolveSigners(k => cfg[k], 'د. أحمد');
  assert.deepEqual(r.signers.map(s => [s.role, s.name, s.title]), [['أعدّه', 'د. أحمد', ''], ['راجعه', 'د. نائب', ''], ['اعتمده', 'د. رئيس', 'الرئيس']]);
  // اختيار شخص آخر للإعداد يجعله «أُعدّ بواسطة»، وقيمة غير معروفة تعود للافتراضي، و«بدون» تحذف الخانة
  const c2 = { reportSignPrepare: 'deputy', supportDeputyName: 'د. نائب', reportSignReview: 'xxx', reportSignApprove: 'none' };
  const r2 = M.resolveSigners(k => c2[k], 'د. أحمد');
  assert.equal(r2.preparedBy, 'د. نائب'); assert.deepEqual(r2.signers.map(s => s.role), ['أعدّه']);
  const none = { reportSignPrepare: 'none', reportSignReview: 'none', reportSignApprove: 'none' };
  const r3 = M.resolveSigners(k => none[k], 'د. أحمد'); assert.equal(r3.signers.length, 0); assert.equal(r3.preparedBy, 'د. أحمد');
});
test('التقرير لا يحوي عبارة «صدر هذا التقرير آليًا» ولا رموز البصمة في نص الشرح', () => {
  global.UTASStats = S; const M = require('../report-model.js'); const H = require('../report-html.js');
  const f = { scope: 'all' }, fds = S.applyFilters(ds, f), o = S.compute(fds, { highAbsenceRate: 10 });
  const meta = { term: 'ف', generatedAt: 'x', generatedBy: 'د. اسم', signers: [{ role: 'اعتمده', name: 'د. رئيس', title: 'الرئيس' }], scopeText: 'ن', lastUpdate: 'x', attendanceMinutes: 30, fingerprint: M.fingerprintOf(o, f) };
  const model = M.build(o, meta, { sections: M.PRESETS.executive.sections, title: 'ت' });
  const html = H.render(model);
  assert.ok(html.length > 1000, 'التقرير يُرسم فعلًا');
  assert.ok(!/صدر هذا التقرير آليًا|يتيح التحقق|تتيح التحقق/.test(html));
  assert.ok(/اعتمده/.test(html) && /د\. رئيس/.test(html) && /الرئيس/.test(html), 'كتلة التوقيع تُرسم من الموقّعين');
  const noSig = H.render(M.build(o, Object.assign({}, meta, { signers: [] }), { sections: M.PRESETS.executive.sections, title: 'ت' }));
  assert.ok(!/اعتمده/.test(noSig), 'بلا موقّعين لا تُرسم كتلة التوقيع');
});

// ---------------------------------------------------------------- حالة الاختبارات (مكتمل/جارٍ/متبقٍ)
test('الاختبار = مقرر في موعد واحد؛ العدّ حسب الحالة بالنسبة إلى الوقت الحالي', () => {
  // الآن 13/12 12:00: فترة 9–11 انتهت، 13–15 و14/12 لم تبدأ، ولا شيء جارٍ
  const s = out.summary;
  assert.equal(s.examsTotal, 4);                       // MATH101 (شعبتان وقاعتان في موعد واحد) + ENG101 + PHY101 + CHEM101
  assert.deepEqual(s.examsCompleted, { count: 2, sections: 3, students: 120 });
  assert.deepEqual(s.examsRunning, { count: 0, sections: 0, students: 0 });
  assert.deepEqual(s.examsUpcoming, { count: 2, sections: 2, students: 80 });
  const math = out.examsCompleted.find(e => e.courseCode === 'MATH101');
  assert.equal(math.sections, 2); assert.deepEqual(math.hallsList, ['A1', 'B2']); assert.equal(math.students, 90);
  assert.equal(out.exams.length, s.examsTotal);
  assert.equal(out.examsCompleted.length + out.examsRunning.length + out.examsUpcoming.length, out.exams.length, 'كل اختبار في حالة واحدة فقط');
});
test('اختبار يجري الآن يظهر في «الجارية» ويتحوّل إلى «مكتمل» بعد نهاية فترته', () => {
  const at = (h, m) => new Date(2026, 11, 13, h, m, 0);
  const calc = now => S.compute(S.applyFilters(S.buildDataset({ exams, reports: [], requests: [], attendanceMinutes: 30, now }), {}));
  const mid = calc(at(10, 0)).summary;
  assert.equal(mid.examsRunning.count, 2); assert.equal(mid.examsCompleted.count, 0); assert.equal(mid.examsUpcoming.count, 2);
  const after = calc(at(11, 1)).summary;
  assert.equal(after.examsRunning.count, 0); assert.equal(after.examsCompleted.count, 2);
  const end = calc(at(20, 0)).summary;
  assert.equal(end.examsUpcoming.count, 1); assert.equal(end.examsCompleted.count, 3);
});
test('عوامل التصفية تنعكس على أعداد الاختبارات', () => {
  const o2 = S.compute(S.applyFilters(ds, { scope: 'day', day: '2026-12-14' }));
  assert.equal(o2.summary.examsTotal, 1); assert.equal(o2.summary.examsUpcoming.count, 1); assert.equal(o2.exams[0].courseCode, 'CHEM101');
});

// ---------------------------------------------------------------- قسم «الغياب» في التقارير
const ABS = /غياب|الغياب/;
function reportParts(absence, sections) {
  global.UTASStats = S; const M = require('../report-model.js'); const H = require('../report-html.js');
  const meta = { term: 'ف', generatedAt: 'x', generatedBy: 'د. اسم', signers: [], scopeText: 'ن', lastUpdate: 'x', attendanceMinutes: 30, reportNo: 'R-1', fingerprint: 'F' };
  const model = M.build(out, meta, { sections: sections || M.PRESETS.full.sections, absence, title: 'ت' });
  return { M, model, html: H.render(model).replace(/<style[\s\S]*?<\/style>/g, '') };
}
test('بلا قسم «الغياب»: لا مؤشرات ولا رسوم ولا جمل ولا أعمدة ولا جداول ولا تعريفات ولا ملاحظات عن الغياب', () => {
  const { model, html } = reportParts(false);
  assert.ok(!model.kpis.some(k => ['absent', 'rate', 'coverage'].includes(k.id)), 'لا بطاقات غياب');
  assert.equal(model.charts.length, 0);
  assert.ok(!model.summaryText.some(t => ABS.test(t)));
  assert.ok(!model.tables.some(t => ['absenceDetails', 'missing'].includes(t.id)));
  assert.ok(!model.tables.some(t => t.columns.some(c => ABS.test(c.label) || c.key === 'absent' || c.ratio)), 'لا عمود غياب في أي جدول');
  assert.ok(!model.definitions.some(d => ABS.test(d[0] + d[1])));
  assert.ok(!model.notes.some(n => n.kind === 'absence'));
  assert.ok(!ABS.test(html), 'نص التقرير الكامل (PDF) خالٍ من كلمة الغياب: ' + (html.match(/.{0,30}(غياب|الغياب).{0,30}/) || [''])[0]);
  assert.equal(model.sectionsOn.absence, false); assert.ok(!model.sectionsOn.absenceDetails && !model.sectionsOn.missing);
  assert.ok(model.kpis.some(k => k.id === 'examsCompleted') && model.kpis.some(k => k.id === 'students'));
});
test('مع قسم «الغياب»: تظهر كل بنود الغياب كما كانت', () => {
  const { model, html } = reportParts(true);
  assert.ok(['absent', 'rate', 'coverage'].every(id => model.kpis.some(k => k.id === id)));
  assert.ok(model.charts.length >= 3 && model.tables.some(t => t.id === 'absenceDetails') && model.tables.find(t => t.id === 'byCourse').columns.some(c => c.key === 'absent'));
  assert.ok(ABS.test(html));
});
test('«الغياب» هو الافتراضي عند عدم تحديد الخيار (الشاشة تعرض الغياب دائمًا)', () => {
  global.UTASStats = S; const M = require('../report-model.js');
  const m = M.build(out, {}, { sections: {}, title: 'ت' });
  assert.ok(m.absenceOn && m.kpis.some(k => k.id === 'rate'));
});
test('الأنماط الجاهزة: الغياب مفعّل في التنفيذي والغياب والشامل فقط', () => {
  const M = require('../report-model.js');
  const on = Object.keys(M.PRESETS).filter(k => M.PRESETS[k].sections.absence);
  assert.deepEqual(on.sort(), ['absence', 'executive', 'full']);
  ['schedule', 'support', 'committee', 'examStatus'].forEach(k => assert.ok(!M.PRESETS[k].sections.absenceDetails && !M.PRESETS[k].sections.missing, k));
  assert.ok(M.ABSENCE_ONLY_SECTIONS.every(k => M.SECTION_LABELS[k]) && M.SECTION_LABELS.absence);
});
test('Excel: بلا «الغياب» لا يذكره أي ورقة ولا خلية، ومعه تظهر أوراقه', async () => {
  global.UTASStats = S; const X = require('../report-xlsx.js'); const ExcelJS = require('exceljs');
  const scan = async absence => {
    const { model } = reportParts(absence);
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await X.build(model, { ExcelJS }));
    const hits = []; wb.worksheets.forEach(w => { if (ABS.test(w.name)) hits.push('sheet ' + w.name); w.eachRow(r => r.eachCell(c => { const v = c.value && typeof c.value === 'object' && 'result' in c.value ? c.value.result : c.value; if (typeof v === 'string' && ABS.test(v)) hits.push(v); })); });
    return { hits, names: wb.worksheets.map(w => w.name) };
  };
  const off = await scan(false), on = await scan(true);
  assert.deepEqual(off.hits, []); assert.ok(off.names.includes('الاختبارات المكتملة') && off.names.includes('الاختبارات المتبقية'));
  assert.ok(on.hits.length > 0 && on.names.includes('تفاصيل الغياب'));
});
test('جدول واحد: يُصدَّر وحده (للتبويب) بلا بقية الأقسام', async () => {
  global.UTASStats = S; const M = require('../report-model.js'); const H = require('../report-html.js'); const X = require('../report-xlsx.js'); const ExcelJS = require('exceljs');
  const m = M.build(out, { signers: [] }, { sections: { examsUpcoming: 1 }, absence: false, title: 'الاختبارات المتبقية' });
  m.tables = m.tables.filter(t => t.id === 'examsUpcoming');
  const html = H.render(m); assert.ok(/PHY101/.test(html) && /CHEM101/.test(html) && !/MATH101/.test(html) && !/ENG101/.test(html));
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await X.build(m, { ExcelJS }));
  assert.deepEqual(wb.worksheets.map(w => w.name), ['الملخص', 'الاختبارات المتبقية']);
  const csv = X.toCSV(m.tables[0]); assert.ok(csv.charCodeAt(0) === 0xFEFF && /PHY101/.test(csv) && !/MATH101/.test(csv));
});
