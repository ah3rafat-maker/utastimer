'use strict';
// بيانات اختبار اصطناعية حتمية (seeded) بنفس بنية بيانات التطبيق
function prng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const NAMES = ['مدخل إلى التربية', 'علم النفس التربوي', 'مناهج البحث', 'تقنيات التعليم', 'طرق التدريس العامة', 'القياس والتقويم', 'الإدارة المدرسية', 'اللغة العربية 1', 'الرياضيات الأساسية', 'العلوم العامة', 'اللغة الإنجليزية 1', 'التربية الخاصة', 'تعليم القراءة والكتابة', 'التعلم النشط', 'مهارات التفكير', 'الصحة النفسية', 'المناهج وطرق تدريس الرياضيات', 'مهارات التواصل', 'الدراسات الإسلامية', 'تصميم التعليم'];
function makeData(seed) {
  const rnd = prng(seed || 7);
  const days = ['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-20'];
  const periods = [[9, 0, 11, 0], [11, 30, 13, 30], [14, 0, 16, 0]];
  const halls = ['A1', 'A2', 'A3', 'A4', 'A5', 'B1', 'B2', 'B3', 'C1', 'C2'];
  const fmt = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const exams = []; let cIdx = 0;
  days.forEach(d => periods.forEach(([sh, sm, eh, em]) => halls.forEach(h => {
    if (rnd() < 0.18) return;
    const n = 1 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      const ci = (cIdx++) % NAMES.length;
      const s = sh * 60 + sm, e = eh * 60 + em;
      exams.push({ courseCode: 'EDU' + (100 + ci * 7), courseName: NAMES[ci], section: String(1 + Math.floor(rnd() * 14)), date: d,
        periodRaw: `${fmt(s)} - ${fmt(e)}`, students: 12 + Math.floor(rnd() * 46), hall: h,
        period: { startMinutes: s, endMinutes: e, startText: fmt(s), endText: fmt(e) } });
    }
  })));
  const key = e => [e.date, e.periodRaw, e.hall, e.courseCode, e.courseName, e.section].join('|');
  const now = new Date(2026, 11, 16, 12, 0, 0);
  const reports = []; const byC = new Map();
  exams.forEach(e => { const k = e.date + '|' + e.periodRaw + '|' + e.hall; if (!byC.has(k)) byC.set(k, []); byC.get(k).push(e); });
  byC.forEach((rows, k) => {
    const start = new Date(+rows[0].date.slice(0, 4), +rows[0].date.slice(5, 7) - 1, +rows[0].date.slice(8, 10), 0, 0, 0); start.setMinutes(rows[0].period.startMinutes);
    if (start.getTime() + 30 * 60000 > now.getTime()) return;        // لم يحن بعد
    if (rnd() < 0.07) return;                                        // لجنة نسيت الإرسال
    const rate = 0.02 + rnd() * 0.14;
    reports.push({ hall: rows[0].hall, date: rows[0].date, periodText: rows[0].period.startText + ' - ' + rows[0].period.endText,
      submittedAtMs: start.getTime() + (35 + Math.floor(rnd() * 20)) * 60000, sessionId: 's', totalAbsence: 0,
      details: rows.map(e => ({ examKey: key(e), courseName: e.courseName, courseCode: e.courseCode, section: e.section, hall: e.hall, examDate: e.date,
        periodText: e.period.startText + ' - ' + e.period.endText, students: e.students, absenceCount: Math.min(e.students, Math.round(e.students * rate * (0.4 + rnd() * 1.4))) })) });
    reports[reports.length - 1].totalAbsence = reports[reports.length - 1].details.reduce((s, d) => s + d.absenceCount, 0);
  });
  const types = ['استدعاء مراقب', 'أوراق إجابة إضافية', 'مشكلة فنية', 'حالة طبية', 'استفسار عن الجدول'];
  const requests = [];
  for (let i = 0; i < 46; i++) {
    const day = days[Math.floor(rnd() * 4)]; const t0 = new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10), 9 + Math.floor(rnd() * 6), Math.floor(rnd() * 60)).getTime();
    const ack = rnd() < 0.9;
    requests.push({ id: 'c' + i, kind: 'call', type: types[Math.floor(rnd() * types.length)], hall: halls[Math.floor(rnd() * halls.length)], createdAtMs: t0, acknowledged: ack, acknowledgedAtMs: ack ? t0 + (15 + Math.floor(rnd() * 300)) * 1000 : 0, message: 'طلب', courseName: NAMES[i % NAMES.length] });
  }
  for (let i = 0; i < 6; i++) { const e = exams[i * 11]; requests.push({ id: 'e' + i, kind: 'earlyFinish', type: 'انتهاء اختبار', hall: e.hall, createdAtMs: new Date(+e.date.slice(0, 4), +e.date.slice(5, 7) - 1, +e.date.slice(8, 10), 10, 30).getTime(), courseCode: e.courseCode, courseName: e.courseName, section: e.section, periodText: e.period.startText + ' - ' + e.period.endText }); }
  return { exams, reports, requests, now, key };
}
module.exports = { makeData, prng };
