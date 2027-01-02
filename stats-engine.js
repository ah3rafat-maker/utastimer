/* =============================================================================
 *  stats-engine.js — محرك الإحصائيات (طبقة البيانات فقط، بلا أي واجهة)
 *
 *  هذا الملف هو "مصدر الحقيقة" الوحيد لكل أرقام التقارير والإحصائيات:
 *    - لا يقرأ من DOM ولا من Firestore؛ يستقبل بيانات جاهزة ويعيد أرقامًا.
 *    - يعمل في المتصفح (window.UTASStats) وفي Node للاختبارات (module.exports).
 *
 *  تعريفات الحساب (تُطبع أيضًا في ذيل كل تقرير):
 *    اللجنة            = (التاريخ + الفترة + القاعة).
 *    الشعبة            = (رمز المقرر + رقم الشعبة) — الشعبة المقسّمة على قاعتين تُحسب مرة واحدة.
 *    الطلبة المسجلون   = مجموع «عدد الطلاب» في صفوف الجدول (كما هو معتمد في النظام).
 *    صف مُبلَّغ        = صف له سجل غياب مُرسَل من شاشة القاعة (حتى لو كان الغياب صفرًا).
 *    نسبة الغياب       = مجموع الغياب ÷ طلبة الصفوف المُبلَّغة فقط (لا تُخفَّض بسبب لجان لم تُرسل بعد).
 *    تغطية الإبلاغ     = لجان أرسلت الغياب ÷ لجان حان موعد تسجيل الغياب فيها.
 *    الاختبار          = مقرر في موعد واحد (التاريخ + الفترة)، يضم كل شعب المقرر وقاعاته في ذلك الموعد.
 *                        مكتمل = انتهت فترته، جارٍ = الآن ضمن فترته، متبقٍ = لم تبدأ فترته بعد.
 * ========================================================================== */
(function (root) {
  'use strict';

  const E = {};

  E.DEFAULTS = { highAbsenceRate: 10 };
  const DAY_NAMES = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  E.DAY_NAMES = DAY_NAMES;

  // ------------------------------------------------------------------ helpers
  const clean = v => String(v == null ? '' : v).trim();
  const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const cmp = (a, b) => String(a).localeCompare(String(b), 'ar', { numeric: true });
  const uniq = arr => [...new Set(arr)];

  E.toWestern = function (value) {
    return String(value == null ? '' : value)
      .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
      .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
  };

  /** نسبة مئوية دقيقة أو null عند صفر المقام (حتى لا تظهر نسب مضللة). */
  E.pct = function (a, b) { return b > 0 ? (a / b) * 100 : null; };
  E.round = function (x, dp) { const k = Math.pow(10, dp == null ? 2 : dp); return Math.round((x + Number.EPSILON) * k) / k; };

  E.fmtInt = n => (n == null || !Number.isFinite(n)) ? '—' : Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  E.fmtPct = (x, dp) => (x == null || !Number.isFinite(x)) ? '—' : E.round(x, dp == null ? 2 : dp).toFixed(dp == null ? 2 : dp) + '%';
  /** العدد + المعدود بقواعد العربية (1: واحد، 2: مثنى، 3–10: جمع، 11+: مفرد منصوب). */
  const NOUNS = {
    student: ['طالب واحد', 'طالبان', 'طلاب', 'طالبًا', 'طالبين'], course: ['مقرر واحد', 'مقرران', 'مقررات', 'مقررًا', 'مقررين'],
    section: ['شعبة واحدة', 'شعبتان', 'شعب', 'شعبة', 'شعبتين'], hall: ['قاعة واحدة', 'قاعتان', 'قاعات', 'قاعة', 'قاعتين'],
    committee: ['لجنة واحدة', 'لجنتان', 'لجان', 'لجنة', 'لجنتين'], day: ['يوم واحد', 'يومان', 'أيام', 'يومًا', 'يومين'],
    exam: ['اختبار واحد', 'اختباران', 'اختبارات', 'اختبارًا', 'اختبارين'], row: ['صف واحد', 'صفان', 'صفوف', 'صفًّا', 'صفين'], caseN: ['حالة واحدة', 'حالتان', 'حالات', 'حالة', 'حالتين'], call: ['استدعاء واحد', 'استدعاءان', 'استدعاءات', 'استدعاءً', 'استدعاءين']
  };
  /** oblique=true في حالتي النصب والجر (المثنى: ـين)؛ الافتراضي الرفع (ـان). */
  const isEn = () => !!(root.UTASI18N && root.UTASI18N.lang() === 'en');
  const EN_NOUNS = { student: ['student', 'students'], course: ['course', 'courses'], section: ['section', 'sections'], hall: ['hall', 'halls'], committee: ['committee', 'committees'], day: ['day', 'days'], exam: ['exam', 'exams'], row: ['row', 'rows'], caseN: ['case', 'cases'], call: ['call', 'calls'] };
  E.n = function (noun, count, oblique) {
    const f = NOUNS[noun]; const n = Math.round(Number(count) || 0);
    if (isEn() && EN_NOUNS[noun]) return `${E.fmtInt(n)} ${n === 1 ? EN_NOUNS[noun][0] : EN_NOUNS[noun][1]}`;
    if (n === 1) return f[0];
    if (n === 2) return oblique ? f[4] : f[1];
    const num = E.fmtInt(n);
    return (n >= 3 && n <= 10) ? `${num} ${f[2]}` : (n === 0 ? `0 ${f[2]}` : `${num} ${f[3]}`);
  };
  E.fmtDate = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(s || ''); };
  E.dayName = function (dateStr) {
    const m = String(dateStr || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!m) return '';
    return DAY_NAMES[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()];
  };
  E.fmtDateLong = s => s ? `${E.dayName(s)} ${E.fmtDate(s)}` : '';
  E.fmtDuration = function (sec) {
    if (sec == null || !Number.isFinite(sec)) return '—';
    sec = Math.max(0, Math.round(sec));
    if (isEn()) {
      if (sec < 60) return `${sec} s`;
      const m0 = Math.floor(sec / 60), s0 = sec % 60;
      if (m0 < 60) return s0 ? `${m0} min ${s0} s` : `${m0} min`;
      return `${Math.floor(m0 / 60)} h ${m0 % 60} min`;
    }
    if (sec < 60) return `${sec} ث`;
    const m = Math.floor(sec / 60), s = sec % 60;
    if (m < 60) return s ? `${m} د ${s} ث` : `${m} د`;
    const h = Math.floor(m / 60);
    return `${h} س ${m % 60} د`;
  };
  E.localDateStr = function (ms) {
    const d = new Date(Number(ms));
    if (isNaN(d)) return '';
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };
  E.fmtTime = function (ms) {
    const d = new Date(Number(ms));
    if (isNaN(d) || !ms) return '';
    const p = n => String(n).padStart(2, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}`;
  };

  /** رقم الشعبة: خانة واحدة = CIMS، أكثر من خانة = SIS (نفس منطق النظام الحالي). */
  E.sectionType = function (section) {
    const digits = E.toWestern(section).replace(/\D/g, '');
    if (!digits) return '';
    return digits.length > 1 ? 'SIS' : 'CIMS';
  };
  E.sectionLabel = function (section) {
    const digits = E.toWestern(section).replace(/\D/g, '');
    return digits ? `${digits.length > 1 ? 'SIS' : 'CIMS'}(${digits})` : String(section || '');
  };

  E.examKey = e => [e.date, e.periodRaw, e.hall, e.courseCode, e.courseName, e.section].map(x => String(x == null ? '' : x).trim()).join('|');
  E.periodKey = e => (e && e.period) ? `${e.period.startText} - ${e.period.endText}` : 'غير محدد';
  E.normalizePeriodText = function (value) {
    return E.toWestern(value)
      .replace(/من\s*/g, '')
      .replace(/إلى|الى|–|—|−/g, '-')
      .replace(/\s*-\s*/g, ' - ')
      .replace(/\s+/g, ' ')
      .trim();
  };

  /** بصمة قصيرة (FNV-1a) لتوثيق نسخة البيانات المستخدمة في التقرير. */
  E.fingerprint = function (text) {
    let h = 0x811c9dc5;
    const s = String(text);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, '0').toUpperCase();
  };

  // ------------------------------------------------------------------ dataset
  /**
   * @param {{exams:Array, reports:Array, requests:Array, attendanceMinutes:number, now:Date}} input
   *   exams    : صفوف الجدول بعد normalizeExam (date بصيغة YYYY-MM-DD، period.{startMinutes,endMinutes,startText,endText})
   *   reports  : مستندات attendanceReports
   *   requests : مستندات supportRequests
   */
  E.buildDataset = function (input) {
    const now = input.now instanceof Date ? input.now : new Date();
    const attMin = num(input.attendanceMinutes) > 0 ? num(input.attendanceMinutes) : 30;
    const exams = Array.isArray(input.exams) ? input.exams : [];
    const reports = Array.isArray(input.reports) ? input.reports : [];
    const requests = Array.isArray(input.requests) ? input.requests : [];

    // --- أحدث تقرير غياب لكل لجنة + فهرس التفاصيل بالمفتاح
    const detailByKey = new Map();           // examKey -> {absenceCount, students, at}
    const reportByCommittee = new Map();     // date|period|hall -> report
    const legacyTotals = new Map();          // تقارير قديمة بلا details
    const sortedReports = reports.slice().sort((a, b) => num(a.submittedAtMs) - num(b.submittedAtMs));
    sortedReports.forEach(rep => {
      const date = clean(rep.date) || (rep.submittedAtMs ? E.localDateStr(rep.submittedAtMs) : '');
      const details = Array.isArray(rep.details) ? rep.details : [];
      if (details.length) {
        details.forEach(d => {
          const key = d.examKey || [d.examDate || date, d.periodText || rep.periodText, d.hall || rep.hall, d.courseCode, d.courseName, d.section].join('|');
          detailByKey.set(key, { absenceCount: Math.max(0, num(d.absenceCount)), students: num(d.students), at: num(rep.submittedAtMs) });
        });
      } else if (rep.hall) {
        legacyTotals.set([date, E.normalizePeriodText(rep.periodText), clean(rep.hall)].join('|'), Math.max(0, num(rep.totalAbsence)));
      }
      reportByCommittee.set([date, E.normalizePeriodText(rep.periodText), clean(rep.hall)].join('|'), rep);
    });
    // بلاغات الغياب القديمة (supportRequests) كاحتياط فقط إذا لم يوجد تقرير
    const requestAbsenceByKey = new Map();
    requests.forEach(r => {
      if (r.kind === 'absence' && !r.cancelled && r.examKey && !detailByKey.has(r.examKey)) {
        requestAbsenceByKey.set(r.examKey, (requestAbsenceByKey.get(r.examKey) || 0) + Math.max(0, num(r.absenceCount)));
      }
    });

    // --- صفوف الجدول
    const rows = exams.filter(e => e && e.date && e.period && e.hall).map(e => {
      const key = E.examKey(e);
      const pk = E.periodKey(e);
      const start = new Date(+e.date.slice(0, 4), +e.date.slice(5, 7) - 1, +e.date.slice(8, 10), 0, 0, 0, 0); start.setMinutes(e.period.startMinutes);
      const end = new Date(+e.date.slice(0, 4), +e.date.slice(5, 7) - 1, +e.date.slice(8, 10), 0, 0, 0, 0); end.setMinutes(e.period.endMinutes);
      const detail = detailByKey.get(key);
      let absent = null, reported = false, reportAt = 0;
      if (detail) { absent = detail.absenceCount; reported = true; reportAt = detail.at; }
      else if (requestAbsenceByKey.has(key)) { absent = requestAbsenceByKey.get(key); reported = true; }
      const sec = clean(e.section);
      return {
        key, date: e.date, day: E.dayName(e.date), periodKey: pk, periodNorm: E.normalizePeriodText(pk),
        startMs: start.getTime(), endMs: end.getTime(), startMinutes: e.period.startMinutes,
        hall: clean(e.hall), courseCode: clean(e.courseCode), courseName: clean(e.courseName),
        section: sec, sectionLabel: E.sectionLabel(sec), sectionType: E.sectionType(sec),
        students: Math.max(0, num(e.students)),
        absent, reported, reportAt,
        committeeKey: [e.date, E.normalizePeriodText(pk), clean(e.hall)].join('|'),
        status: now > end ? 'completed' : (now >= start ? 'running' : 'upcoming')
      };
    });

    // --- اللجان
    const cmap = new Map();
    rows.forEach(r => {
      let c = cmap.get(r.committeeKey);
      if (!c) {
        c = { key: r.committeeKey, date: r.date, day: r.day, periodKey: r.periodKey, periodNorm: r.periodNorm, hall: r.hall,
              startMs: r.startMs, endMs: r.endMs, startMinutes: r.startMinutes, rows: [], students: 0 };
        cmap.set(r.committeeKey, c);
      }
      c.rows.push(r); c.students += r.students;
    });
    const committees = [...cmap.values()].map(c => {
      const rep = reportByCommittee.get(c.key);
      const rowReported = c.rows.some(r => r.reported);
      const reported = !!rep || rowReported;
      const absent = c.rows.reduce((s, r) => s + (r.absent || 0), 0);
      const legacy = legacyTotals.get(c.key);
      c.reported = reported;
      c.reportAt = rep ? num(rep.submittedAtMs) : 0;
      c.absent = (legacy != null && !c.rows.some(r => r.absent != null)) ? legacy : absent;
      c.eligible = now.getTime() >= c.startMs + attMin * 60000;
      c.status = now > new Date(c.endMs) ? 'completed' : (now >= new Date(c.startMs) ? 'running' : 'upcoming');
      return c;
    }).sort((a, b) => a.startMs - b.startMs || cmp(a.hall, b.hall));

    // --- الاستدعاءات وإنهاء الاختبار
    const calls = [], early = [];
    requests.forEach(r => {
      if (!r || r.kind === 'absence' || r.cancelled) return;   // الملغى من اللجنة لا يُحسب
      const created = num(r.createdAtMs);
      const ack = r.acknowledged ? num(r.acknowledgedAtMs) : 0;
      const item = {
        id: r.id || '', createdAtMs: created, date: created ? E.localDateStr(created) : '', time: E.fmtTime(created),
        hall: clean(r.hall), type: clean(r.type) || 'استدعاء', kind: r.kind || 'call',
        gender: clean(r.gender), courseCode: clean(r.courseCode), courseName: clean(r.courseName), section: clean(r.section),
        teacherReason: clean(r.teacherReason), message: clean(r.message),
        periodText: clean(r.periodText), periodNorm: E.normalizePeriodText(r.periodText),
        acknowledged: !!r.acknowledged, ackMs: ack,
        responseSec: (r.acknowledged && ack > created && created > 0) ? (ack - created) / 1000 : null
      };
      (r.kind === 'earlyFinish' ? early : calls).push(item);
    });
    calls.sort((a, b) => a.createdAtMs - b.createdAtMs);
    early.sort((a, b) => a.createdAtMs - b.createdAtMs);

    return { courseDepts: (input && input.courseDepts) || {}, now, attendanceMinutes: attMin, rows, committees, calls, early };
  };

  // ------------------------------------------------------------------ filters
  /** أسابيع الامتحانات (أسبوع يبدأ يوم السبت — كما في الإصدار السابق). */
  E.weekOptions = function (rows) {
    const dates = uniq(rows.map(r => r.date)).sort();
    if (!dates.length) return [];
    const parse = s => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
    const first = parse(dates[0]), last = parse(dates[dates.length - 1]);
    const start = new Date(first);
    const dow = start.getDay();
    start.setDate(start.getDate() - (dow === 6 ? 0 : dow + 1));
    const out = [];
    let idx = 1;
    for (const cur = new Date(start); cur <= last; cur.setDate(cur.getDate() + 7), idx++) {
      const end = new Date(cur); end.setDate(cur.getDate() + 6);
      out.push({ value: String(idx), from: E.localDateStr(cur.getTime()), to: E.localDateStr(end.getTime()) });
    }
    return out;
  };

  /**
   * filters: { scope:'all'|'day'|'week'|'range', day, week, from, to, period, hall, course, sectionType, dept }
   * يعيد نسخة مصفّاة من المجموعة (الصفوف، اللجان، الاستدعاءات، إنهاء الاختبار).
   */
  E.applyFilters = function (ds, filters) {
    const f = Object.assign({ scope: 'all', day: '', week: '', from: '', to: '', period: '', hall: '', course: '', sectionType: '', dept: '' }, filters || {});
    let from = '', to = '';
    if (f.scope === 'day' && f.day) { from = to = f.day; }
    else if (f.scope === 'week' && f.week) {
      const w = E.weekOptions(ds.rows).find(x => x.value === String(f.week));
      if (w) { from = w.from; to = w.to; }
    } else if (f.scope === 'range') { from = f.from || ''; to = f.to || ''; }
    const inRange = d => d && (!from || d >= from) && (!to || d <= to);
    const periodNorm = f.period ? E.normalizePeriodText(f.period) : '';
    const course = E.toWestern(clean(f.course)).toLowerCase();

    const deptOk = code => !f.dept || E.deptMatches(E.courseDeptKeys(ds.courseDepts, code), f.dept);
    const rowOk = r => inRange(r.date)
      && deptOk(r.courseCode)
      && (!periodNorm || r.periodNorm === periodNorm)
      && (!f.hall || r.hall === f.hall)
      && (!f.sectionType || r.sectionType === f.sectionType)
      && (!course || E.toWestern(r.courseCode).toLowerCase().includes(course) || r.courseName.toLowerCase().includes(course));
    const rows = ds.rows.filter(rowOk);
    const keep = new Set(rows.map(r => r.committeeKey));
    const committees = ds.committees.map(c => {
      if (!keep.has(c.key)) return null;
      const rs = c.rows.filter(rowOk);
      if (rs.length === c.rows.length) return c;
      // لجنة مصفّاة جزئيًا (بسبب المقرر/نوع الشعبة): أعد حساب مجاميعها من الصفوف المتبقية
      return Object.assign({}, c, { rows: rs, students: rs.reduce((s, r) => s + r.students, 0), absent: rs.reduce((s, r) => s + (r.absent || 0), 0) });
    }).filter(Boolean);
    const reqOk = x => (!from && !to ? true : (x.date && inRange(x.date)))
      && (!periodNorm || !x.periodNorm || x.periodNorm === periodNorm)
      && (!f.hall || x.hall === f.hall);
    // الاستدعاء يخص القاعة: يُنسب إلى القسم بمقرره إن ذُكر، وإلا فإن كان للقسم امتحان في القاعة نفسها والفترة نفسها
    const slots = new Set(); if (f.dept) ds.rows.forEach(r => { if (deptOk(r.courseCode)) { slots.add([r.date, r.periodNorm, r.hall].join('|')); slots.add([r.date, '', r.hall].join('|')); } });
    const callOk = x => reqOk(x) && (!f.dept || (x.courseCode ? deptOk(x.courseCode) : slots.has([x.date, x.periodNorm || '', x.hall].join('|'))));
    const noDept = f.dept ? uniq(ds.rows.filter(r => inRange(r.date) && !E.courseDeptKeys(ds.courseDepts, r.courseCode).length).map(r => r.courseCode)).sort() : [];
    return { noDept, now: ds.now, attendanceMinutes: ds.attendanceMinutes, filters: f, range: { from, to }, rows, committees, calls: ds.calls.filter(callOk), early: ds.early.filter(callOk) };
  };

  // ------------------------------------------------------------------ ملاحظات لجنة دعم ومراقبة الامتحانات
  E.NOTE_TYPES = { primary_absent: 'غياب مراقب أساسي', reserve_absent: 'غياب مراقب احتياطي', reserve_call: 'استدعاء احتياطي', cheating: 'حالة غش', special: 'لجنة خاصة', other: 'أخرى' };
  // ---- الأقسام: مفتاح واحد لكل قسم أو وحدة، مشترك بين مقررات الأقسام والجهات المعنية بالملاحظات
  E.DEPTS = { math: 'الرياضيات', physics: 'العلوم - الفيزياء', chemistry: 'العلوم - الكيمياء', biology: 'العلوم - الأحياء', english: 'اللغة الإنجليزية', education: 'الدراسات التربوية', prep: 'الدراسات التحضيرية', support: 'المتطلبات المساندة' };
  E.SCIENCE_UNITS = { physics: 'الفيزياء', chemistry: 'الكيمياء', biology: 'الأحياء' };
  E.DEPT_FILTERS = { math: 'الرياضيات', science: 'العلوم', physics: 'العلوم - الفيزياء', chemistry: 'العلوم - الكيمياء', biology: 'العلوم - الأحياء', english: 'اللغة الإنجليزية', education: 'الدراسات التربوية', prep: 'الدراسات التحضيرية', support: 'المتطلبات المساندة' };
  E.deptMatches = function (keys, f) {
    const k = keys || [];
    if (f === 'science') return k.some(x => x === 'science' || E.SCIENCE_UNITS[x]);
    return k.includes(f) || (!!E.SCIENCE_UNITS[f] && k.includes('science'));
  };
  E.courseKey = c => E.toWestern(clean(c)).replace(/[\s\-_.]/g, '').toUpperCase();
  E.courseDeptKeys = (map, code) => { const e = map && map[E.courseKey(code)]; return e && Array.isArray(e.d) ? e.d : []; };

  // ---- الجهات المعنية بالملاحظة (جهة أو أكثر)
  E.NOTE_ENTITIES = { academic: 'الأقسام الأكاديمية', admin: 'الشئون الإدارية', admission: 'مركز القبول والتسجيل', other: 'أخرى' };
  E.NOTE_DEPTS = { math: 'الرياضيات', science: 'العلوم', english: 'اللغة الإنجليزية', education: 'الدراسات التربوية', prep: 'الدراسات التحضيرية', support: 'المتطلبات المساندة' };
  const NOTE_KEY_LABELS = { academic: 'الأقسام الأكاديمية', math: 'قسم الرياضيات', science: 'قسم العلوم', physics: 'قسم العلوم - الفيزياء', chemistry: 'قسم العلوم - الكيمياء', biology: 'قسم العلوم - الأحياء', english: 'قسم اللغة الإنجليزية', education: 'قسم الدراسات التربوية', prep: 'الدراسات التحضيرية', support: 'المتطلبات المساندة', admin: 'الشئون الإدارية', admission: 'مركز القبول والتسجيل', other: 'أخرى' };
  /** مفاتيح الجهات: الصيغة الحالية entities[]، أو حقول الإصدار 94 (entity/dept/unit). */
  E.noteKeys = function (n) {
    if (!n) return [];
    if (Array.isArray(n.entities)) return Object.keys(NOTE_KEY_LABELS).filter(k => n.entities.includes(k));
    if (n.entity === 'academic') { const k = n.dept === 'science' ? (E.SCIENCE_UNITS[n.unit] ? n.unit : 'science') : n.dept; return NOTE_KEY_LABELS[k] ? [k] : []; }
    return ['admin', 'admission', 'other'].includes(n.entity) ? [n.entity] : [];
  };
  E.noteEntityLabel = function (n) {
    const I = root.UTASI18N, t = x => (I ? I.t(x) : x), units = Object.keys(E.SCIENCE_UNITS);
    let keys = E.noteKeys(n);
    if (units.every(u => keys.includes(u))) keys = keys.map(k => (k === units[0] ? 'science' : k)).filter(k => !units.includes(k));
    return keys.map(k => (k === 'other' && clean(n.entityOther)) || t(NOTE_KEY_LABELS[k])).join(I && I.lang() === 'en' ? ', ' : '، ');
  };
  function periodStartOf(pk) { const m = String(pk || '').match(/(\d{1,2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : 0; }
  /**
   * يصفّي ملاحظات اللجنة بنفس نطاق التقرير (التاريخ والفترة)، أما القاعة فتُطبَّق على الملاحظات المرتبطة بقاعة فقط؛
   * الملاحظة العامة للفترة (بلا قاعة) تبقى ضمن أي تصفية بقاعة لأنها تخص الفترة كلها.
   * المقرر ونوع الشعبة لا ينطبقان على الملاحظات.
   */
  E.filterNotes = function (notes, fds) {
    const f = (fds && fds.filters) || {};
    const from = (fds && fds.range && fds.range.from) || '', to = (fds && fds.range && fds.range.to) || '';
    const periodNorm = f.period ? E.normalizePeriodText(f.period) : '';
    return (Array.isArray(notes) ? notes : [])
      .filter(n => n && typeof n.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(n.date)
        && (!from || n.date >= from) && (!to || n.date <= to)
        && (!periodNorm || E.normalizePeriodText(n.periodKey) === periodNorm)
        && (!f.hall || !n.hall || n.hall === f.hall)
        && (!f.dept || E.noteKeys(n).includes('academic') || E.deptMatches(E.noteKeys(n), f.dept)))   // «الأقسام الأكاديمية» بلا تحديد تخص كل الأقسام
      .map(n => ({
        id: n.id || '', date: n.date, day: E.dayName(n.date), periodKey: clean(n.periodKey), hall: clean(n.hall),
        type: n.type, typeLabel: E.NOTE_TYPES[n.type] || clean(n.type), details: clean(n.details), entityKeys: E.noteKeys(n), entityLabel: E.noteEntityLabel(n),
        studentName: clean(n.studentName), studentId: clean(n.studentId), courseCode: clean(n.courseCode), courseName: clean(n.courseName), place: clean(n.place),
        authorName: clean(n.authorName) || clean(n.authorEmail), createdAtMs: Number(n.createdAtMs) || 0
      }))
      .sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (periodStartOf(a.periodKey) - periodStartOf(b.periodKey)) || (a.createdAtMs - b.createdAtMs));
  };
  E.notesByType = function (notes) {
    return Object.keys(E.NOTE_TYPES).map(k => ({ type: E.NOTE_TYPES[k], count: notes.filter(n => n.type === k).length })).filter(x => x.count > 0);
  };

  // ------------------------------------------------------------------ aggregation
  function aggregateRows(rows) {
    const reportedRows = rows.filter(r => r.reported);
    const students = rows.reduce((s, r) => s + r.students, 0);
    const studentsReported = reportedRows.reduce((s, r) => s + r.students, 0);
    const absent = reportedRows.reduce((s, r) => s + (r.absent || 0), 0);
    return {
      examRows: rows.length,
      courses: uniq(rows.map(r => r.courseCode || r.courseName)).length,
      sections: uniq(rows.map(r => r.courseCode + '|' + r.section)).length,
      halls: uniq(rows.map(r => r.hall)).length,
      committees: uniq(rows.map(r => r.committeeKey)).length,
      students, studentsReported, absent,
      absentRate: E.pct(absent, studentsReported),
      attendRate: studentsReported > 0 ? 100 - E.pct(absent, studentsReported) : null,
      reportedRows: reportedRows.length
    };
  }
  E.aggregateRows = aggregateRows;

  function groupBy(rows, keyFn) {
    const m = new Map();
    rows.forEach(r => { const k = keyFn(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
    return m;
  }

  /** كل الجداول والمؤشرات لمجموعة مصفّاة. */
  E.compute = function (fds, opts) {
    const threshold = num((opts && opts.highAbsenceRate) != null ? opts.highAbsenceRate : E.DEFAULTS.highAbsenceRate);
    const rows = fds.rows, committees = fds.committees, calls = fds.calls, early = fds.early;
    const base = aggregateRows(rows);
    const cimsRows = rows.filter(r => r.sectionType === 'CIMS'), sisRows = rows.filter(r => r.sectionType === 'SIS');
    const eligible = committees.filter(c => c.eligible);
    const eligibleReported = eligible.filter(c => c.reported);
    const dates = uniq(rows.map(r => r.date)).sort();

    const respTimes = calls.map(c => c.responseSec).filter(x => x != null).sort((a, b) => a - b);
    const median = respTimes.length ? (respTimes.length % 2 ? respTimes[(respTimes.length - 1) / 2] : (respTimes[respTimes.length / 2 - 1] + respTimes[respTimes.length / 2]) / 2) : null;

    const summary = Object.assign({}, base, {
      sectionsCims: uniq(cimsRows.map(r => r.courseCode + '|' + r.section)).length,
      sectionsSis: uniq(sisRows.map(r => r.courseCode + '|' + r.section)).length,
      studentsCims: cimsRows.reduce((s, r) => s + r.students, 0),
      studentsSis: sisRows.reduce((s, r) => s + r.students, 0),
      examDays: dates.length, firstDate: dates[0] || '', lastDate: dates[dates.length - 1] || '',
      periodSlots: uniq(committees.map(c => c.date + '|' + c.periodNorm)).length,
      committeesEligible: eligible.length, committeesReported: eligibleReported.length,
      committeesMissing: eligible.length - eligibleReported.length,
      reportCoverage: E.pct(eligibleReported.length, eligible.length),
      callsTotal: calls.length, callsAcked: calls.filter(c => c.acknowledged).length,
      callsPending: calls.filter(c => !c.acknowledged).length,
      avgResponseSec: respTimes.length ? respTimes.reduce((s, x) => s + x, 0) / respTimes.length : null,
      medianResponseSec: median, maxResponseSec: respTimes.length ? respTimes[respTimes.length - 1] : null,
      earlyFinishCount: early.length,
      coursesCompleted: uniq(rows.filter(r => r.status === 'completed').map(r => r.courseCode || r.courseName)).length,
      coursesRunning: uniq(rows.filter(r => r.status === 'running').map(r => r.courseCode || r.courseName)).length,
      coursesUpcoming: uniq(rows.filter(r => r.status === 'upcoming').map(r => r.courseCode || r.courseName)).length,
      highAbsenceThreshold: threshold
    });
    const last = rows.length ? Math.max(...rows.map(r => r.endMs)) : 0;
    summary.daysRemaining = last > fds.now.getTime() ? Math.ceil((last - fds.now.getTime()) / 86400000) : 0;

    // --- حسب اليوم
    const byDay = [...groupBy(rows, r => r.date).entries()].sort((a, b) => cmp(a[0], b[0])).map(([date, rs]) => {
      const a = aggregateRows(rs);
      return Object.assign({ date, day: E.dayName(date) }, a, {
        calls: calls.filter(c => c.date === date).length,
        early: early.filter(c => c.date === date).length
      });
    });
    // --- حسب الفترة (تجميع عبر الأيام) + حسب اليوم×الفترة
    const byPeriod = [...groupBy(rows, r => r.periodNorm).entries()].sort((a, b) => (a[1][0].startMinutes - b[1][0].startMinutes) || cmp(a[0], b[0])).map(([periodNorm, rs]) => {
      return Object.assign({ period: rs[0].periodKey, periodNorm, slots: uniq(rs.map(r => r.date)).length }, aggregateRows(rs));
    });
    const byDayPeriod = [...groupBy(rows, r => r.date + '|' + r.periodNorm).entries()].sort((a, b) => cmp(a[1][0].date, b[1][0].date) || (a[1][0].startMinutes - b[1][0].startMinutes)).map(([, rs]) => {
      return Object.assign({ date: rs[0].date, day: rs[0].day, period: rs[0].periodKey }, aggregateRows(rs));
    });
    // --- حسب القاعة
    const byHall = [...groupBy(rows, r => r.hall).entries()].sort((a, b) => cmp(a[0], b[0])).map(([hall, rs]) => {
      const cs = committees.filter(c => c.hall === hall);
      return Object.assign({ hall, sittings: cs.length, maxSitting: cs.length ? Math.max(...cs.map(c => c.students)) : 0 }, aggregateRows(rs));
    });
    // --- حسب المقرر
    const byCourse = [...groupBy(rows, r => r.courseCode || r.courseName).entries()].map(([code, rs]) => {
      const a = aggregateRows(rs);
      return Object.assign({ courseCode: rs[0].courseCode, courseName: rs[0].courseName, dates: uniq(rs.map(r => r.date)).sort(), hallsList: uniq(rs.map(r => r.hall)).sort(cmp) }, a, {
        flagged: a.absentRate != null && a.absentRate >= threshold
      });
    }).sort((a, b) => cmp(a.courseCode, b.courseCode));
    // --- حسب نوع الشعبة
    const bySectionType = ['CIMS', 'SIS'].map(t => Object.assign({ type: t }, aggregateRows(rows.filter(r => r.sectionType === t))));

    // --- الاختبارات (مقرر في موعد واحد): مكتملة / جارية / متبقية
    const examList = [...groupBy(rows, r => r.date + '|' + r.periodNorm + '|' + (r.courseCode || r.courseName)).values()].map(rs => {
      const f = rs[0];
      const status = rs.every(r => r.status === 'completed') ? 'completed' : (rs.every(r => r.status === 'upcoming') ? 'upcoming' : 'running');
      return {
        date: f.date, day: f.day, periodKey: f.periodKey, periodNorm: f.periodNorm, startMs: f.startMs, endMs: f.endMs, startMinutes: f.startMinutes,
        courseCode: f.courseCode, courseName: f.courseName, status,
        sectionsList: uniq(rs.map(r => r.sectionLabel)).sort(cmp), secKeys: uniq(rs.map(r => r.courseCode + '|' + r.section)),
        hallsList: uniq(rs.map(r => r.hall)).sort(cmp), students: rs.reduce((x, r) => x + r.students, 0)
      };
    }).sort((a, b) => a.startMs - b.startMs || cmp(a.courseCode, b.courseCode)).map(x => Object.assign(x, { sections: x.sectionsList.length, halls: x.hallsList.length }));
    const examsBy = st => examList.filter(x => x.status === st);
    const examStat = list => ({ count: list.length, sections: uniq([].concat(...list.map(x => x.secKeys))).length, students: list.reduce((x, e) => x + e.students, 0) });
    summary.examsTotal = examList.length;
    summary.examsCompleted = examStat(examsBy('completed'));
    summary.examsRunning = examStat(examsBy('running'));
    summary.examsUpcoming = examStat(examsBy('upcoming'));

    // --- الجدول التفصيلي
    const schedule = rows.slice().sort((a, b) => cmp(a.date, b.date) || (a.startMinutes - b.startMinutes) || cmp(a.hall, b.hall) || cmp(a.courseCode, b.courseCode) || cmp(a.section, b.section));
    const absenceDetails = rows.filter(r => r.reported).slice().sort((a, b) => (b.absent || 0) - (a.absent || 0) || cmp(a.date, b.date) || cmp(a.hall, b.hall));

    // --- الدعم
    const typeMap = groupBy(calls, c => c.type);
    const callsByType = [...typeMap.entries()].map(([type, cs]) => {
      const rt = cs.map(c => c.responseSec).filter(x => x != null);
      return { type, count: cs.length, acked: cs.filter(c => c.acknowledged).length, avgResponseSec: rt.length ? rt.reduce((s, x) => s + x, 0) / rt.length : null };
    }).sort((a, b) => b.count - a.count || cmp(a.type, b.type));
    const callsByHall = [...groupBy(calls, c => c.hall).entries()].map(([hall, cs]) => ({ hall, count: cs.length })).sort((a, b) => b.count - a.count || cmp(a.hall, b.hall));

    // --- ملاحظات جودة البيانات
    const notes = [];
    const overrun = rows.filter(r => r.reported && r.absent > r.students);
    if (overrun.length) notes.push({ kind: 'absence', level: 'error', text: `${overrun.length} صفًا يتجاوز فيه الغياب عدد الطلبة المسجلين (راجع أعداد الطلبة أو سجل الغياب).`, rows: overrun.map(r => r.key) });
    const zeroStudents = rows.filter(r => r.students === 0);
    if (zeroStudents.length) notes.push({ level: 'warn', text: `${zeroStudents.length} صفًا في الجدول بعدد طلاب = 0.` });
    const missing = eligible.filter(c => !c.reported);
    if (missing.length) notes.push({ kind: 'absence', level: 'warn', text: `${missing.length} لجنة حان موعد تسجيل الغياب فيها دون إرسال تقرير غياب؛ نسب الغياب لا تشملها.` });
    const dupKeys = rows.length - uniq(rows.map(r => r.key)).length;
    if (dupKeys > 0) notes.push({ level: 'warn', text: `${dupKeys} صفًا مكررًا (نفس التاريخ والفترة والقاعة والمقرر والشعبة).` });
    const clash = [];
    groupBy(rows, r => r.hall + '|' + r.date).forEach(rs => {
      const ps = uniq(rs.map(r => r.periodNorm));
      if (ps.length > 1) {
        const items = uniq(rs.map(r => r.startMs + '-' + r.endMs)).map(s => s.split('-').map(Number)).sort((a, b) => a[0] - b[0]);
        for (let i = 1; i < items.length; i++) if (items[i][0] < items[i - 1][1]) { clash.push(rs[0].hall + ' ' + rs[0].date); break; }
      }
    });
    if (clash.length) notes.push({ level: 'error', text: `تعارض في جدولة القاعات (فترتان متداخلتان في نفس القاعة): ${clash.slice(0, 5).join('، ')}${clash.length > 5 ? '…' : ''}` });

    if (fds.noDept && fds.noDept.length) notes.push({ level: 'warn', text: `مقررات في الجدول غير مدرجة في أي قسم (${fds.noDept.length}): ${fds.noDept.slice(0, 12).join('، ')}${fds.noDept.length > 12 ? '…' : ''}` });
    return { dept: (fds.filters && fds.filters.dept) || '', summary, byDay, byPeriod, byDayPeriod, byHall, byCourse, bySectionType, schedule, absenceDetails, committees, calls, early, callsByType, callsByHall, notes,
      exams: examList, examsCompleted: examsBy('completed'), examsRunning: examsBy('running'), examsUpcoming: examsBy('upcoming') };
  };

  // ---------------------------------------------- مجموع الغياب لمجموعة صفوف (صفحة لجنة الدعم)
  E.absenceTotalForExams = function (exams, reports, requests, keyFn) {
    const list = Array.isArray(exams) ? exams : [];
    if (!list.length) return 0;
    const keys = new Set(list.map(keyFn || E.examKey));
    const seen = new Set();
    let total = 0;
    (reports || []).slice().sort((a, b) => num(a.submittedAtMs) - num(b.submittedAtMs)).forEach(rep => {
      (Array.isArray(rep.details) ? rep.details : []).forEach(d => { if (d.examKey && keys.has(d.examKey)) { seen.add(d.examKey); } });
    });
    // آخر تقرير لكل مفتاح (لا نجمع تقريرين لنفس الشعبة)
    const latest = new Map();
    (reports || []).slice().sort((a, b) => num(a.submittedAtMs) - num(b.submittedAtMs)).forEach(rep => {
      (Array.isArray(rep.details) ? rep.details : []).forEach(d => { if (d.examKey && keys.has(d.examKey)) latest.set(d.examKey, Math.max(0, num(d.absenceCount))); });
    });
    latest.forEach(v => { total += v; });
    if (total > 0) return total;
    let fb = 0;
    (requests || []).forEach(r => { if (r && r.kind === 'absence' && !r.cancelled && keys.has(r.examKey)) fb += Math.max(0, num(r.absenceCount)); });
    return fb;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = E;
  else root.UTASStats = E;
})(typeof window !== 'undefined' ? window : globalThis);
