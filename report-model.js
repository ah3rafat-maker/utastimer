/* =============================================================================
 *  report-model.js — نموذج التقرير المحايد (مصدر واحد لـ PDF و Excel)
 *
 *  يأخذ مخرجات stats-engine ويبني وصفًا بلا تنسيق: مؤشرات، رسوم، جداول (بأعمدة ونوع كل عمود)،
 *  ملاحظات جودة وتعريفات. بعدها يرسمه report-html.js (PDF) و report-xlsx.js (Excel) بنفس الأرقام تمامًا.
 * ========================================================================== */
(function (root) {
  'use strict';
  const S = root.UTASStats || (typeof require !== 'undefined' ? require('./stats-engine.js') : null);
  const M = {};
  // قالب بـ {} يُترجم حسب لغة الواجهة (الجمل المركّبة من أجزاء)؛ بلا طبقة اللغة يعيد العربية كما هي
  const Lf = (k, ...v) => (root.UTASI18N ? root.UTASI18N.f(k, ...v) : (() => { let i = 0; return String(k).replace(/\{\}/g, () => (i < v.length ? v[i++] : '')); })());

  /** حدّ أدنى لحجم العيّنة عند الحديث عن «الأعلى/الأدنى» حتى لا تُضلّل نسب صغيرة المقام. */
  M.MIN_BASE = 30;

  M.PRESETS = {
    executive: { label: 'تقرير تنفيذي موجز', hint: 'صفحة أو صفحتان: المؤشرات والرسوم والملاحظات', orientation: 'portrait',
      sections: { summary: 1, absence: 1, charts: 1, notes: 1, method: 1 } },
    absence: { label: 'تقرير الغياب التفصيلي', hint: 'الغياب حسب اليوم والفترة والقاعة والمقرر مع تفاصيل الشعب', orientation: 'portrait',
      sections: { summary: 1, absence: 1, charts: 1, byDay: 1, byDayPeriod: 1, byHall: 1, byCourse: 1, absenceDetails: 1, missing: 1, notes: 1, method: 1 } },
    schedule: { label: 'جدول الامتحانات وإشغال القاعات', hint: 'الجدول الكامل وعدد الجلسات وأقصى إشغال لكل قاعة', orientation: 'landscape',
      sections: { summary: 1, byDay: 1, byHall: 1, schedule: 1, notes: 1, method: 1 } },
    support: { label: 'تقرير لجنة الدعم', hint: 'الاستدعاءات وأزمنة الاستجابة وحالات إنهاء الاختبار', orientation: 'portrait',
      sections: { summary: 1, support: 1, early: 1, committeeNotes: 1, notes: 1, method: 1 } },
    examStatus: { label: 'تقرير حالة الاختبارات', hint: 'الاختبارات المكتملة والجارية والمتبقية بمقرراتها وقاعاتها', orientation: 'portrait',
      sections: { summary: 1, examsCompleted: 1, examsRunning: 1, examsUpcoming: 1, method: 1 } },
    committee: { label: 'تقرير ملاحظات لجنة دعم ومراقبة الامتحانات', hint: 'بنود الملاحظات حسب اليوم والفترة مع الجهة المعنية', orientation: 'portrait',
      sections: { committeeNotes: 1, method: 1 } },
    full: { label: 'التقرير الشامل', title: 'التقرير الختامي', hint: 'كل الأقسام', orientation: 'landscape',
      sections: { summary: 1, absence: 1, charts: 1, byDay: 1, byDayPeriod: 1, byPeriod: 1, byHall: 1, byCourse: 1, examsCompleted: 1, examsRunning: 1, examsUpcoming: 1, schedule: 1, absenceDetails: 1, missing: 1, support: 1, early: 1, committeeNotes: 1, notes: 1, method: 1 } }
  };
  M.SECTION_LABELS = {
    summary: 'الملخص والمؤشرات', absence: 'الغياب', charts: 'الرسوم البيانية', byDay: 'حسب اليوم', byDayPeriod: 'حسب اليوم والفترة', byPeriod: 'حسب الفترة (تجميع)',
    byHall: 'حسب القاعة', byCourse: 'حسب المقرر', examsCompleted: 'الاختبارات المكتملة', examsRunning: 'الاختبارات الجارية', examsUpcoming: 'الاختبارات المتبقية', schedule: 'جدول الامتحانات', absenceDetails: 'تفاصيل الغياب بالشعب', missing: 'لجان لم تُرسل تقرير الغياب',
    support: 'استدعاءات لجنة الدعم', early: 'إنهاء الاختبار المبكر', committeeNotes: 'ملاحظات لجنة دعم ومراقبة الامتحانات', notes: 'ملاحظات جودة البيانات', method: 'منهجية الحساب'
  };

  /** أقسام تعتمد على الغياب: لا تُعرض (ولا يمكن اختيارها) ما لم يُفعَّل قسم «الغياب» */
  M.ABSENCE_ONLY_SECTIONS = ['absenceDetails', 'missing'];
  /** تعريفات خاصة بالغياب: تُحذف من «منهجية الحساب» حين لا يكون الغياب ضمن التقرير */
  const ABSENCE_DEFS = ['الطلبة المُبلَّغ عنهم', 'نسبة الغياب', 'تغطية الإبلاغ', 'مصدر الغياب', 'الحد التنبيهي', 'عبارة «الأعلى/الأدنى»'];

  M.DEFINITIONS = [
    ['اللجنة', 'اجتماع (التاريخ + الفترة + القاعة) واحد؛ تُحتسب مرة واحدة مهما تعدّدت المقررات داخلها.'],
    ['الشعبة', 'مقرر + رقم شعبة. الشعبة الموزّعة على أكثر من قاعة تُحتسب مرة واحدة في عدّاد الشعب.'],
    ['الطلبة المسجلون', 'مجموع «عدد الطلاب» في صفوف جدول الامتحانات المعتمد في النظام.'],
    ['الطلبة المُبلَّغ عنهم', 'طلبة الشعب التي وصل لها تقرير غياب من شاشة القاعة (ولو كان الغياب صفرًا). هي المقام في نسبة الغياب.'],
    ['نسبة الغياب', 'إجمالي الغياب ÷ الطلبة المُبلَّغ عنهم × 100. لا تتأثر باللجان التي لم تُرسل تقريرها بعد، وتظهر (—) عند غياب البلاغات بدل صفر مضلل.'],
    ['تغطية الإبلاغ', 'عدد اللجان التي أرسلت تقرير الغياب ÷ عدد اللجان التي حان موعد تسجيل الغياب فيها (بداية الاختبار + مهلة تسجيل الغياب).'],
    ['الاختبار', 'مقرر في موعد واحد (التاريخ + الفترة)، يضم كل شعب المقرر وقاعاته. مكتمل: انتهت فترته. جارٍ: الآن ضمن فترته. متبقٍ: لم تبدأ فترته بعد.'],
    ['زمن الاستجابة', 'الفرق بين لحظة إرسال الاستدعاء ولحظة «تم الاطلاع» من لجنة الدعم؛ يُحسب للاستدعاءات التي تم الرد عليها فقط.'],
    ['مصدر الغياب', 'تقارير الغياب المُرسلة من شاشات القاعات (الأحدث لكل شعبة)، وبلاغات الغياب القديمة كاحتياط فقط عند غياب التقرير.'],
    ['الحد التنبيهي', 'نسبة غياب تُميَّز عندها الشعبة أو المقرر في التقرير للمتابعة؛ قابلة للتعديل من إعدادات التقرير.'],
    ['عبارة «الأعلى/الأدنى»', 'لا تُذكر في الملخص إلا للمجموعات التي لا يقل المقام فيها عن ' + M.MIN_BASE + ' طالبًا، حتى لا تُضلّل النسب صغيرة العيّنة.']
  ];

  // ---------------------------------------------------------------- وصف الفلتر
  // ------------------------------------------------------------------ الموقّعون على التقرير
  // ثلاث خانات (أعدّه / راجعه / اعتمده)، لكل خانة شخص يختاره مدير النظام من: حساب من يُصدر التقرير، رئيس اللجنة،
  // نائب الرئيس، شخص آخر، أو بدون. ويتحكم لكل خانة بإظهار المسمّى الوظيفي تحت الاسم.
  M.SIGN_SLOTS = [
    { key: 'Prepare', label: 'أعدّه', dflt: 'issuer', title: false },
    { key: 'Review', label: 'راجعه', dflt: 'none', title: true },
    { key: 'Approve', label: 'اعتمده', dflt: 'chair', title: true }
  ];
  M.SIGN_PEOPLE = [
    ['issuer', 'حساب من يُصدر التقرير'], ['chair', 'رئيس لجنة دعم ومراقبة الامتحانات'],
    ['deputy', 'نائب رئيس لجنة دعم ومراقبة الامتحانات'], ['other', 'شخص آخر'], ['none', 'بدون']
  ];
  /** cfg(key) ← قيمة الإعداد (نص). يرجع { signers: [{role,name,title}], preparedBy } */
  M.resolveSigners = function (cfg, issuerName) {
    const g = k => String((cfg && cfg(k)) || '').trim();
    const people = {
      issuer: { name: String(issuerName || '').trim(), title: '' },
      chair: { name: g('supportChairName'), title: g('supportChairTitle') },
      deputy: { name: g('supportDeputyName'), title: g('supportDeputyTitle') },
      other: { name: g('reportApprover2Name'), title: g('reportApprover2Title') }
    };
    const valid = M.SIGN_PEOPLE.map(x => x[0]);
    const signers = []; let preparedBy = '';
    M.SIGN_SLOTS.forEach(sl => {
      let who = g('reportSign' + sl.key); if (!valid.includes(who)) who = sl.dflt;
      if (who === 'none') return;
      const raw = g('reportShowTitle' + sl.key);
      const showTitle = raw === '1' ? true : raw === '0' ? false : sl.title;
      const p = people[who];
      if (sl.key === 'Prepare' && p.name) preparedBy = p.name;
      signers.push({ role: sl.label, name: p.name, title: showTitle ? p.title : '' });
    });
    return { signers, preparedBy: preparedBy || people.issuer.name };
  };

  /** اسم الفصل كما يُكتب على الغلاف: الخريف بسنة بداية العام الأكاديمي، وغيره بسنة نهايته. */
  M.termCover = function (term) {
    const sem = String((term && term.semester) || '').trim(), years = String((term && term.academicYear) || '').match(/\d{4}/g) || [];
    if (!sem) return '';
    const fall = /خريف/.test(sem), y = years.length ? (fall ? years[0] : years[years.length - 1]) : '';
    const nm = fall ? 'فصل الخريف' : /ربيع/.test(sem) ? 'فصل الربيع' : /صيف/.test(sem) ? 'فصل الصيف' : `الفصل الدراسي (${sem})`;
    return (nm + ' ' + y).trim();
  };

  /** اسم الملف (PDF وExcel والطباعة): عنوان التقرير - الفصل [- النطاق إن كان مصفّى]، بلا رموز ممنوعة في أسماء الملفات. */
  M.fileName = function (model) {
    const m = model.meta || {}, U = root.UTASI18N, tt = x => (U && model.lang === 'en' ? U.t(x) : x);
    return [model.title, tt(m.termCover || ''), m.scopePartial ? m.scopeText : ''].filter(Boolean).join(' - ')
      .replace(/<[^>]*>/g, '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[\/\\]/g, '-').replace(/:/g, '.').replace(/[*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120).trim();
  };

  M.describeScope = function (f, range, ds) {
    f = f || {};
    const parts = [];
    const en = root.UTASI18N && root.UTASI18N.lang() === 'en';
    const tt = x => (root.UTASI18N ? root.UTASI18N.t(x) : x);
    if (f.scope === 'day' && f.day) parts.push(S.fmtDateLong(f.day));
    else if (f.scope === 'week' && f.week) parts.push(Lf('الأسبوع {}', f.week) + (range && range.from ? ' ' + Lf('(من {} إلى {})', S.fmtDate(range.from), S.fmtDate(range.to)) : ''));
    else if (f.scope === 'range' && (f.from || f.to)) parts.push(Lf('الفترة من {} إلى {}', f.from ? S.fmtDate(f.from) : tt('بداية الامتحانات'), f.to ? S.fmtDate(f.to) : tt('نهايتها')));
    else parts.push(tt('جميع أيام الامتحانات'));
    if (f.dept && S.DEPT_FILTERS[f.dept]) parts.push(Lf('القسم: {}', tt(S.DEPT_FILTERS[f.dept])));
    if (f.period) parts.push(Lf('الفترة {}', f.period));
    if (f.hall) parts.push(Lf('القاعة {}', f.hall));
    if (f.course) parts.push(en ? `Course “${f.course}”` : `المقرر «${f.course}»`);
    if (f.sectionType) parts.push(en ? `${f.sectionType} sections` : `شُعب ${f.sectionType}`);
    return parts.join(' — ');
  };

  // ---------------------------------------------------------------- جداول
  const col = (key, label, type, extra) => Object.assign({ key, label, type: type || 'text', align: (type === 'int' || type === 'pct' || type === 'dur' || type === 'time' || type === 'date') ? 'center' : 'right' }, extra || {});
  const statusText = r => r.status === 'completed' ? 'منتهٍ' : (r.status === 'running' ? 'جارٍ' : 'قادم');

  function table(id, title, note, columns, rows, opts) {
    return Object.assign({ id, title, note: note || '', columns, rows, totals: null }, opts || {});
  }

  function absenceCols(extra, absenceOn) {
    if (absenceOn === false) return [col('students', 'الطلبة المسجلون', 'int', { total: 'sum' })];   // الغياب خارج التقرير: عدد الطلبة فقط
    return [
      col('students', 'الطلبة المسجلون', 'int', { total: 'sum' }),
      col('studentsReported', 'المُبلَّغ عنهم', 'int', { total: 'sum' }),
      col('absent', 'الغياب', 'int', { total: 'sum' }),
      col('absentRate', 'نسبة الغياب', 'pct', { ratio: ['absent', 'studentsReported'], flagRate: true })
    ].concat(extra || []);
  }

  M.build = function (computed, meta, options) {
    options = options || {};
    const A = options.absence !== false;   // هل يشمل التقرير الغياب؟ (الشاشة تعرضه دائمًا؛ التقارير حسب قسم «الغياب»)
    const sum = computed.summary;
    const thr = sum.highAbsenceThreshold;
    const model = { meta: meta || {}, absenceOn: A, kpis: [], summaryText: [], charts: [], tables: [], notes: (computed.notes || []).filter(n => A || n.kind !== 'absence'), definitions: M.DEFINITIONS.filter(d => A || !ABSENCE_DEFS.includes(d[0])), threshold: thr, summary: sum };

    // ---- KPI
    const rate = sum.absentRate;
    const stuSub = st => Lf('{} شعبة · {} طالب', S.fmtInt(st.sections), S.fmtInt(st.students));
    const kAbsent = { id: 'absent', label: 'إجمالي الغياب', value: S.fmtInt(sum.absent), sub: `من ${S.fmtInt(sum.studentsReported)} طالب مُبلَّغ عنهم`, num: sum.absent };
    const kRate = { id: 'rate', label: 'نسبة الغياب', value: S.fmtPct(rate, 2), sub: rate == null ? 'لا توجد بلاغات بعد' : `الحد التنبيهي ${thr}%`, num: rate, flag: rate != null && rate >= thr, hero: true };
    const kCover = { id: 'coverage', label: 'تغطية الإبلاغ', value: S.fmtPct(sum.reportCoverage, 1), sub: `${S.fmtInt(sum.committeesReported)} من ${S.fmtInt(sum.committeesEligible)} لجنة`, num: sum.reportCoverage };
    model.kpis = [
      { id: 'students', label: 'الطلبة المسجلون', value: S.fmtInt(sum.students), sub: `${S.fmtInt(sum.sections)} شعبة · ${S.fmtInt(sum.courses)} مقرر`, num: sum.students }
    ].concat(A ? [kAbsent, kRate, kCover] : []).concat([
      { id: 'calls', label: 'استدعاءات الدعم', value: S.fmtInt(sum.callsTotal), sub: sum.callsAcked ? `متوسط الاستجابة ${S.fmtDuration(sum.avgResponseSec)}` : 'لا ردود بعد', num: sum.callsTotal },
      { id: 'early', label: 'إنهاء الاختبار المبكر', value: S.fmtInt(sum.earlyFinishCount), sub: 'حالة مسجلة', num: sum.earlyFinishCount },
      { id: 'examsCompleted', label: 'الاختبارات المكتملة', value: S.fmtInt(sum.examsCompleted.count), sub: stuSub(sum.examsCompleted), num: sum.examsCompleted.count, tab: 'examsCompleted' },
      { id: 'examsRunning', label: 'الاختبارات الجارية', value: S.fmtInt(sum.examsRunning.count), sub: stuSub(sum.examsRunning), num: sum.examsRunning.count, tab: 'examsRunning' },
      { id: 'examsUpcoming', label: 'الاختبارات المتبقية', value: S.fmtInt(sum.examsUpcoming.count), sub: stuSub(sum.examsUpcoming), num: sum.examsUpcoming.count, tab: 'examsUpcoming' }
    ]);

    // ---- ملخص نصي (جمل مولّدة من الأرقام نفسها فقط)
    const T = model.summaryText;
    if (sum.examRows) {
      T.push(`نطاق التقرير: المقررات ${S.fmtInt(sum.courses)}، الشعب ${S.fmtInt(sum.sections)}، القاعات ${S.fmtInt(sum.halls)}، الأيام الامتحانية ${S.fmtInt(sum.examDays)}، وإجمالي الطلبة المسجلين ${S.fmtInt(sum.students)} (منهم ${S.fmtInt(sum.studentsCims)} في شعب CIMS و${S.fmtInt(sum.studentsSis)} في شعب SIS).`);
    } else T.push('لا توجد بيانات امتحانات ضمن نطاق التقرير المحدد.');
    if (A && sum.reportedRows) {
      T.push((sum.absent === 0 ? Lf('لم يُسجَّل أي غياب بين {} وصلت تقارير غيابهم', S.n('student', sum.studentsReported, true)) : Lf('سُجّل غياب {} من الطلبة من أصل {} وصلت تقارير غيابهم', S.fmtInt(sum.absent), S.n('student', sum.studentsReported, true))) + Lf('، أي بنسبة غياب {}.', S.fmtPct(rate, 2)) + (rate != null && rate >= thr ? ' ' + Lf('وهي أعلى من الحد التنبيهي ({}%).', thr) : ''));
    } else if (A && sum.examRows) T.push('لم تصل تقارير غياب بعد ضمن هذا النطاق، لذلك لا تُحسب نسبة الغياب.');
    if (sum.examsTotal) T.push(Lf('حالة الاختبارات: {} مكتملة، و{} جارية، و{} متبقية من أصل {}.', S.fmtInt(sum.examsCompleted.count), S.fmtInt(sum.examsRunning.count), S.fmtInt(sum.examsUpcoming.count), S.n('exam', sum.examsTotal, true)));
    if (A && sum.committeesEligible) {
      T.push(Lf('بلغت تغطية الإبلاغ {}؛ إذ أرسلت {} من أصل {} حان موعد تسجيل الغياب فيها', S.fmtPct(sum.reportCoverage, 1), S.fmtInt(sum.committeesReported), S.n('committee', sum.committeesEligible, true)) + (sum.committeesMissing ? Lf('، وتبقّت {} دون تقرير.', S.n('committee', sum.committeesMissing)) : '.'));
    }
    const pick = (arr) => {
      const ok = arr.filter(x => x.studentsReported >= M.MIN_BASE && x.absentRate != null);
      if (ok.length < 2) return null;
      return ok.slice().sort((a, b) => b.absentRate - a.absentRate)[0];
    };
    const topDay = pick(computed.byDay), topHall = pick(computed.byHall);
    if (A && topDay) T.push(Lf('أعلى نسبة غياب يومية كانت في {} بنسبة {} ({} من {}).', S.fmtDateLong(topDay.date), S.fmtPct(topDay.absentRate, 2), S.fmtInt(topDay.absent), S.fmtInt(topDay.studentsReported)));
    if (A && topHall) T.push(Lf('وأعلى القاعات نسبة غياب القاعة {} بنسبة {} ({} من {}).', topHall.hall, S.fmtPct(topHall.absentRate, 2), S.fmtInt(topHall.absent), S.fmtInt(topHall.studentsReported)));
    const flagged = computed.byCourse.filter(c => c.flagged && c.studentsReported >= 1);
    if (A && flagged.length) T.push(Lf('عدد المقررات التي تجاوزت نسبة الغياب فيها الحد التنبيهي ({}%) هو {}؛ وتُفصَّل في جدول المقررات.', thr, S.fmtInt(flagged.length)));
    if (sum.callsTotal) T.push(Lf('بلغ عدد استدعاءات لجنة الدعم {}؛ تم الاطلاع على {} منها', S.fmtInt(sum.callsTotal), S.fmtInt(sum.callsAcked)) + (sum.callsAcked ? ' ' + Lf('بمتوسط زمن استجابة {} (الوسيط {}).', S.fmtDuration(sum.avgResponseSec), S.fmtDuration(sum.medianResponseSec)) : '.'));
    if (sum.earlyFinishCount) T.push(Lf('سُجّلت {} لإنهاء اختبار مبكر.', S.n('caseN', sum.earlyFinishCount)));
    const cNotes = Array.isArray(options.committeeNotes) ? options.committeeNotes : [];
    if (cNotes.length && options.sections && options.sections.committeeNotes) {
      const bt = S.notesByType(cNotes).map(x => `${root.UTASI18N ? root.UTASI18N.t(x.type) : x.type} (${S.fmtInt(x.count)})`).join(root.UTASI18N && root.UTASI18N.lang() === 'en' ? ', ' : '، ');
      T.push(Lf('سجّلت لجنة دعم ومراقبة الامتحانات {} بندًا في ملاحظاتها ضمن نطاق التقرير: {}.', S.fmtInt(cNotes.length), bt));
    }

    // ---- الرسوم
    const rateRow = (label, x) => ({ label, value: x.absentRate, valueText: x.absentRate == null ? '—' : S.fmtPct(x.absentRate, 2), flagged: x.absentRate != null && x.absentRate >= thr, tip: `${S.fmtInt(x.absent)} من ${S.fmtInt(x.studentsReported)} طالبًا` });
    if (A) {
    model.charts.push({ id: 'dayRate', kind: 'hbar', title: 'نسبة الغياب حسب اليوم', subtitle: 'الغياب ÷ الطلبة المُبلَّغ عنهم', rows: computed.byDay.map(d => rateRow(`${d.day} ${S.fmtDate(d.date)}`, d)), ref: { value: thr, label: `الحد التنبيهي ${thr}%` } });
    model.charts.push({ id: 'periodRate', kind: 'hbar', title: 'نسبة الغياب حسب الفترة', subtitle: 'تجميع كل الأيام ضمن النطاق', rows: computed.byPeriod.map(p => Object.assign(rateRow(p.period, p), { ltr: true })), ref: { value: thr, label: `الحد التنبيهي ${thr}%` } });
    const hallsRanked = computed.byHall.filter(h => h.studentsReported > 0).slice().sort((a, b) => (b.absentRate || 0) - (a.absentRate || 0));
    model.charts.push({ id: 'hallRate', kind: 'hbar', title: 'نسبة الغياب حسب القاعة', subtitle: hallsRanked.length > 12 ? `أعلى 12 قاعة من أصل ${hallsRanked.length}` : 'مرتبة تنازليًا', rows: hallsRanked.slice(0, 12).map(h => rateRow(h.hall, h)), ref: { value: thr, label: `الحد التنبيهي ${thr}%` } });
    const stRows = computed.bySectionType.filter(x => x.studentsReported > 0);
    if (stRows.length) model.charts.push({ id: 'typeRate', kind: 'hbar', title: 'نسبة الغياب حسب نوع الشعبة', subtitle: 'CIMS: شعبة بخانة واحدة · SIS: شعبة بأكثر من خانة', rows: stRows.map(x => rateRow(x.type, x)), ref: { value: thr, label: `الحد التنبيهي ${thr}%` } });
    if (sum.studentsReported > 0) {
      model.charts.push({ id: 'split', kind: 'split', title: 'الحضور والغياب', subtitle: `من ${S.fmtInt(sum.studentsReported)} طالبًا مُبلَّغًا عنهم`,
        parts: [{ label: 'حاضرون', value: sum.studentsReported - sum.absent, tone: 'blue' }, { label: 'غائبون', value: sum.absent, tone: 'orange' }] });
    }
    }

    // ---- جداول
    const T_ = model.tables;
    T_.push(table('byDay', A ? 'الغياب حسب اليوم' : 'حسب اليوم', '', [
      col('date', 'التاريخ', 'date'), col('day', 'اليوم'), col('committees', 'اللجان', 'int', { total: 'sum' }), col('sections', 'الشعب', 'int', { total: 'sum' })
    ].concat(absenceCols([col('calls', 'الاستدعاءات', 'int', { total: 'sum' }), col('early', 'إنهاء مبكر', 'int', { total: 'sum' })], A)), computed.byDay));
    T_.push(table('byDayPeriod', A ? 'الغياب حسب اليوم والفترة' : 'حسب اليوم والفترة', '', [
      col('date', 'التاريخ', 'date'), col('day', 'اليوم'), col('period', 'الفترة', 'text', { ltr: true }), col('halls', 'القاعات', 'int'), col('committees', 'اللجان', 'int', { total: 'sum' })
    ].concat(absenceCols(null, A)), computed.byDayPeriod));
    T_.push(table('byPeriod', A ? 'الغياب حسب الفترة (تجميع)' : 'حسب الفترة (تجميع)', 'تجميع نفس الفترة عبر كل الأيام ضمن النطاق.', [
      col('period', 'الفترة', 'text', { ltr: true }), col('slots', 'عدد الأيام', 'int'), col('committees', 'اللجان', 'int', { total: 'sum' })
    ].concat(absenceCols(null, A)), computed.byPeriod));
    T_.push(table('byHall', A ? 'القاعات: الإشغال والغياب' : 'القاعات: الإشغال', 'الجلسة = لجنة (تاريخ + فترة) في القاعة. أقصى إشغال = أكبر عدد طلبة في جلسة واحدة.', [
      col('hall', 'القاعة'), col('sittings', 'عدد الجلسات', 'int', { total: 'sum' }), col('maxSitting', 'أقصى إشغال', 'int')
    ].concat(absenceCols(null, A)), computed.byHall));
    T_.push(table('byCourse', A ? 'الغياب حسب المقرر' : 'حسب المقرر', A ? `المقررات المظلّلة تجاوزت الحد التنبيهي (${thr}%).` : '', [
      col('courseCode', 'الرمز', 'text', { ltr: true }), col('courseName', 'اسم المقرر', 'text', { wide: true }), col('sections', 'الشعب', 'int', { total: 'sum' })
    ].concat(absenceCols([col('flag', 'تنبيه', 'text', { align: 'center' })], A)), computed.byCourse.map(c => Object.assign({}, c, { flag: c.flagged ? 'مرتفع' : '' })), { rowFlag: A ? (r => r.flagged) : undefined }));
    const examCols = (kind) => [
      col('date', 'التاريخ', 'date'), col('day', 'اليوم'), col('periodKey', 'الفترة', 'text', { ltr: true }),
      col('courseCode', 'الرمز', 'text', { ltr: true }), col('courseName', 'اسم المقرر', 'text', { wide: true }),
      col('sections', 'الشعب', 'int', { total: 'sum' }), col('hallsText', 'القاعات', 'text', { wide: true }), col('students', 'الطلبة', 'int', { total: 'sum' })
    ];
    const examRowsOf = list => list.map(x => Object.assign({}, x, { hallsText: x.hallsList.join(root.UTASI18N && root.UTASI18N.lang() === 'en' ? ', ' : '، ') }));
    T_.push(table('examsCompleted', 'الاختبارات المكتملة', 'اختبارات انتهت فترتها: مقرر + موعد (التاريخ والفترة).', examCols(), examRowsOf(computed.examsCompleted || []), { section: 'examsCompleted' }));
    T_.push(table('examsRunning', 'الاختبارات الجارية', 'اختبارات فترتها قائمة الآن.', examCols(), examRowsOf(computed.examsRunning || []), { section: 'examsRunning' }));
    T_.push(table('examsUpcoming', 'الاختبارات المتبقية', 'اختبارات لم تبدأ فترتها بعد.', examCols(), examRowsOf(computed.examsUpcoming || []), { section: 'examsUpcoming' }));
    T_.push(table('schedule', 'جدول الامتحانات', '', [
      col('date', 'التاريخ', 'date'), col('day', 'اليوم'), col('periodKey', 'الفترة', 'text', { ltr: true }), col('hall', 'القاعة'),
      col('courseCode', 'الرمز', 'text', { ltr: true }), col('courseName', 'اسم المقرر', 'text', { wide: true }), col('sectionLabel', 'الشعبة', 'text', { ltr: true }),
      col('students', 'الطلبة', 'int', { total: 'sum' }), col('statusText', 'الحالة', 'text', { align: 'center' })
    ], computed.schedule.map(r => Object.assign({}, r, { statusText: statusText(r) }))));
    T_.push(table('absenceDetails', 'تفاصيل الغياب بالشعب', 'الشعب التي وصل تقرير غيابها، مرتبة من الأعلى غيابًا.', [
      col('date', 'التاريخ', 'date'), col('periodKey', 'الفترة', 'text', { ltr: true }), col('hall', 'القاعة'),
      col('courseCode', 'الرمز', 'text', { ltr: true }), col('courseName', 'اسم المقرر', 'text', { wide: true }), col('sectionLabel', 'الشعبة', 'text', { ltr: true }),
      col('students', 'المسجلون', 'int', { total: 'sum' }), col('absent', 'الغياب', 'int', { total: 'sum' }),
      col('absentRate', 'النسبة', 'pct', { ratio: ['absent', 'students'], flagRate: true }), col('reportTime', 'وقت الإرسال', 'text', { align: 'center', ltr: true })
    ], computed.absenceDetails.map(r => Object.assign({}, r, { studentsReported: r.students, absentRate: S.pct(r.absent || 0, r.students), reportTime: r.reportAt ? S.fmtDate(S.localDateStr(r.reportAt)) + ' ' + S.fmtTime(r.reportAt) : '' })), { rowFlag: r => r.absentRate != null && r.absentRate >= thr }));
    const missing = computed.committees.filter(c => c.eligible && !c.reported);
    T_.push(table('missing', 'لجان حان موعد تسجيل الغياب فيها ولم تُرسل تقريرًا', 'تُستثنى من نسب الغياب حتى يصل تقريرها.', [
      col('date', 'التاريخ', 'date'), col('day', 'اليوم'), col('periodKey', 'الفترة', 'text', { ltr: true }), col('hall', 'القاعة'),
      col('courses', 'المقررات', 'text', { wide: true }), col('students', 'الطلبة', 'int', { total: 'sum' })
    ], missing.map(c => ({ date: c.date, day: c.day, periodKey: c.periodKey, hall: c.hall, students: c.students, courses: [...new Set(c.rows.map(r => r.courseCode))].join(root.UTASI18N && root.UTASI18N.lang() === 'en' ? ', ' : '، ') }))));
    T_.push(table('supportByType', 'الاستدعاءات حسب النوع', '', [
      col('type', 'نوع الاستدعاء'), col('count', 'العدد', 'int', { total: 'sum' }), col('acked', 'تم الاطلاع', 'int', { total: 'sum' }), col('avgResponseSec', 'متوسط الاستجابة', 'dur')
    ], computed.callsByType, { section: 'support' }));
    T_.push(table('supportCalls', 'سجل الاستدعاءات', computed.dept ? 'استدعاءات القاعات التي بها امتحان للقسم.' : '', [
      col('date', 'التاريخ', 'date'), col('time', 'الوقت', 'time', { ltr: true }), col('hall', 'القاعة'), col('type', 'النوع'),
      col('detail', 'التفاصيل', 'text', { wide: true }), col('ackText', 'الحالة', 'text', { align: 'center' }), col('responseSec', 'زمن الاستجابة', 'dur')
    ], computed.calls.map(c => Object.assign({}, c, { detail: [c.courseName, c.teacherReason || c.message].filter(Boolean).join(' — '), ackText: c.acknowledged ? 'تم الاطلاع' : 'بانتظار الاطلاع' })), { section: 'support' }));
    T_.push(table('early', 'حالات إنهاء الاختبار المبكر', '', [
      col('date', 'التاريخ', 'date'), col('time', 'الوقت', 'time', { ltr: true }), col('hall', 'القاعة'), col('courseCode', 'الرمز', 'text', { ltr: true }), col('courseName', 'اسم المقرر', 'text', { wide: true }), col('sectionLabel', 'الشعبة', 'text', { ltr: true })
    ], computed.early.map(c => Object.assign({}, c, { sectionLabel: S.sectionLabel(c.section) })), { section: 'early' }));

    T_.push(table('committeeNotesByType', 'ملخص ملاحظات اللجنة حسب النوع', '', [
      col('type', 'نوع البند'), col('count', 'العدد', 'int', { total: 'sum' })
    ], S.notesByType(cNotes), { section: 'committeeNotes' }));
    T_.push(table('committeeNotes', 'ملاحظات لجنة دعم ومراقبة الامتحانات', 'مرتبة حسب اليوم ثم الفترة، مع الجهة المعنية بكل بند.', [
      col('date', 'التاريخ', 'date'), col('day', 'اليوم'), col('periodKey', 'الفترة', 'text', { ltr: true }), col('hall', 'القاعة'),
      col('typeLabel', 'نوع البند'), col('details', 'التفاصيل', 'text', { wide: true }), col('entityLabel', 'الجهة المعنية')
    ], cNotes.filter(n => n.type !== 'special').map(n => Object.assign({}, n, { hall: n.hall || 'الفترة كلها', details: n.details || '—', entityLabel: n.entityLabel || '—' })), { section: 'committeeNotes' }));
    T_.push(table('specialCommittees', 'اللجان الخاصة', '', [
      col('date', 'التاريخ', 'date'), col('periodKey', 'الفترة', 'text', { ltr: true }), col('studentName', 'اسم الطالب'), col('studentId', 'الرقم الجامعي', 'text', { ltr: true }),
      col('courseCode', 'الرمز', 'text', { ltr: true }), col('courseName', 'اسم المقرر'), col('place', 'المقر'), col('details', 'الملاحظات'), col('entityLabel', 'الجهة المعنية')
    ], cNotes.filter(n => n.type === 'special').map(n => Object.assign({}, n, { entityLabel: n.entityLabel || '—' })), { section: 'committeeNotes' }));

    if (!A) for (let i = T_.length - 1; i >= 0; i--) if (M.ABSENCE_ONLY_SECTIONS.includes(T_[i].id)) T_.splice(i, 1);
    T_.forEach(t => { if (!t.section) t.section = t.id; });
    // مجاميع
    T_.forEach(t => {
      const needs = t.columns.some(c => c.total);
      if (!needs || !t.rows.length) return;
      const tot = {};
      t.columns.forEach(c => { if (c.total === 'sum') tot[c.key] = t.rows.reduce((s, r) => s + (Number(r[c.key]) || 0), 0); });
      t.columns.forEach(c => { if (c.ratio) tot[c.key] = S.pct(tot[c.ratio[0]] || 0, tot[c.ratio[1]] || 0); });
      // الجداول التي تجمع الشعب/اللجان عبر مجموعات متداخلة: لا نعرض مجموعًا مضلّلًا للشعب
      if (t.id === 'byCourse' || t.id === 'byHall' || t.id === 'byDay') { /* المجاميع تُجمع صفوفًا كما هي */ }
      t.totals = tot;
    });
    // الشعب في جداول (يوم/قاعة) قد تتكرر عبر الأيام؛ نستبدل مجموع عمود الشعب بالعدد الفريد من الملخص حيث يلزم
    const byDayT = T_.find(t => t.id === 'byDay'); if (byDayT && byDayT.totals) { byDayT.totals.sections = sum.sections; byDayT.totals.committees = sum.committees; }
    const byCourseT = T_.find(t => t.id === 'byCourse'); if (byCourseT && byCourseT.totals) byCourseT.totals.sections = sum.sections;
    const byHallT = T_.find(t => t.id === 'byHall'); if (byHallT && byHallT.totals) byHallT.totals.sittings = sum.committees;
    const byDPT = T_.find(t => t.id === 'byDayPeriod'); if (byDPT && byDPT.totals) byDPT.totals.committees = sum.committees;
    const byPT = T_.find(t => t.id === 'byPeriod'); if (byPT && byPT.totals) byPT.totals.committees = sum.committees;

    // ---- أقسام مفعّلة
    model.sectionsOn = Object.assign({}, options.sections || {});
    if (!A) M.ABSENCE_ONLY_SECTIONS.forEach(k => { model.sectionsOn[k] = false; });
    model.sectionsOn.absence = A;
    model.orientation = options.orientation || 'portrait';
    model.title = options.title || 'تقرير الامتحانات النهائية';
    return root.UTASI18N ? Object.assign(root.UTASI18N.deep(model), { lang: root.UTASI18N.lang(), dir: root.UTASI18N.dir() }) : Object.assign(model, { lang: 'ar', dir: 'rtl' });
  };

  /** أي الجداول يُعرض لقسم معيّن */
  M.tablesFor = function (model, sectionKey) {
    return model.tables.filter(t => t.section === sectionKey && t.rows.length);
  };

  M.fingerprintOf = function (computed, filters) {
    const s = computed.summary;
    return S.fingerprint(JSON.stringify([s.examRows, s.students, s.studentsReported, s.absent, s.committeesEligible, s.committeesReported, s.callsTotal, s.callsAcked, s.earlyFinishCount, filters || {},
      computed.schedule.map(r => r.key + ':' + (r.absent == null ? '-' : r.absent)).join(';')]));
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = M;
  else root.UTASReportModel = M;
})(typeof window !== 'undefined' ? window : globalThis);
