/* =============================================================================
 *  stats-ui.js — لوحة «الإحصائيات والتقارير» داخل إعدادات الأدمن
 *
 *  تتصل بالتطبيق عبر واجهة محدودة window.UTASApp (لا متغيرات عامة):
 *    init(app) · onShow() · onAdminReady() · onDataChanged() · onLogout()
 *  تحمّل البيانات عند الطلب فقط (تقارير الغياب + الاستدعاءات) وتبني منها لوحة تصفية ومؤشرات
 *  وجداولًا ورسومًا، ومنشئ تقارير يصدّر PDF (تنزيل مباشر بصفحات A4 أو طباعة) أو Excel أو CSV من نفس النموذج.
 * ========================================================================== */
(function (root) {
  'use strict';
  const S = root.UTASStats, M = root.UTASReportModel, H = root.UTASReportHTML, X = root.UTASReportXLSX, Pg = root.UTASReportPaginate, PW = root.UTASPdfWriter;
  const U = {};
  const I = root.UTASI18N || null;
  let app = null, host = null;
  const esc = v => String(v == null ? '' : v).replace(/[&<>"'`]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));

  const THR_KEY = 'finalExamTimer.report.highAbsenceRate';
  const STALE_MS = 60 * 1000;
  const state = {
    loaded: false, loading: false, error: '', loadedAt: 0, reports: [], requests: [], notes: [], notesF: [],
    filters: { scope: 'all', day: '', week: '', from: '', to: '', period: '', hall: '', course: '', sectionType: '', dept: '' },
    threshold: 10, tab: 'overview', limits: {},
    rep: { preset: 'executive', sections: Object.assign({}, M.PRESETS.executive.sections), orientation: M.PRESETS.executive.orientation, title: M.PRESETS.executive.label },
    ds: null, fds: null, out: null, logoBuf: null, overlay: null
  };

  const TABS = [['overview', 'نظرة عامة'], ['days', 'الأيام والفترات'], ['halls', 'القاعات'], ['courses', 'المقررات'], ['examsCompleted', 'الاختبارات المكتملة'], ['examsRunning', 'الاختبارات الجارية'], ['examsUpcoming', 'الاختبارات المتبقية'], ['absence', 'تفاصيل الغياب'], ['support', 'الدعم'], ['notes', 'ملاحظات اللجنة'], ['schedule', 'الجدول']];

  // ------------------------------------------------------------------ بيانات
  function loadThreshold() {
    const v = Number(localStorage.getItem(THR_KEY)); state.threshold = (v > 0 && v <= 100) ? v : 10;
  }
  async function load(force) {
    if (!app || !app.isAdmin()) return;
    if (state.loading) return;
    if (!force && state.loaded && Date.now() - state.loadedAt < STALE_MS) { recompute(); render(); return; }
    state.loading = true; state.error = ''; render();
    try {
      const [reports, requests, notes] = await Promise.all([app.getAttendanceReports(), app.getSupportRequests(), app.getCommitteeNotes ? app.getCommitteeNotes().catch(() => []) : []]);
      state.reports = reports; state.requests = requests; state.notes = notes; state.loaded = true; state.loadedAt = Date.now();
    } catch (err) {
      console.error(err);
      state.error = /permission|insufficient/i.test(String(err && (err.code || err.message))) ? 'لا تملك صلاحية قراءة بيانات التقارير. تأكد من نشر قواعد Firestore ومن أن حسابك مصرّح له بالاطلاع على الإحصائيات.' : 'تعذّر تحميل البيانات. تحقق من الاتصال ثم اضغط «تحديث».';
    }
    state.loading = false; recompute(); render();
  }
  function recompute() {
    if (!app) return;
    state.ds = S.buildDataset({ exams: app.getExams(), reports: state.reports, requests: state.requests, attendanceMinutes: app.getAttendanceMinutes(), courseDepts: app.getCourseDepts ? app.getCourseDepts() : {}, now: new Date() });
    state.fds = S.applyFilters(state.ds, state.filters);
    state.out = S.compute(state.fds, { highAbsenceRate: state.threshold });
    state.notesF = S.filterNotes(state.notes, state.fds);
  }
  /** نموذج العرض/التصدير: يشمل ملاحظات اللجنة المصفّاة بنفس نطاق التقرير */
  // صلاحيات الجلسة الحالية (تحدّدها مصفوفة الصلاحيات في إدارة المنصة)
  const can = k => !!(app && app.can && app.can(k));
  function repSections() {
    const sec = Object.assign({}, state.rep.sections); if (!can('notesRead')) sec.committeeNotes = 0;
    if (!sec.absence) M.ABSENCE_ONLY_SECTIONS.forEach(k => { sec[k] = 0; });   // أقسام الغياب لا تُعرض بلا قسم «الغياب»
    return sec;
  }
  function visibleTabs() { return TABS.filter(([k]) => k !== 'notes' || can('notesRead')); }
  function modelFor(meta, options) { return M.build(state.out, meta || {}, Object.assign({ committeeNotes: state.notesF }, options || {})); }

  // ------------------------------------------------------------------ عرض
  const opt = (v, t, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(t)}</option>`;
  function filtersHtml() {
    const ds = state.ds, f = state.filters;
    const dates = [...new Set(ds.rows.map(r => r.date))].sort();
    const weeks = S.weekOptions(ds.rows);
    const periods = [...new Map(ds.rows.slice().sort((a, b) => a.startMinutes - b.startMinutes).map(r => [r.periodNorm, r.periodKey])).values()];
    const halls = [...new Set(ds.rows.map(r => r.hall))].sort((a, b) => a.localeCompare(b, 'ar', { numeric: true }));
    return `<div class="st-filters" role="group" aria-label="عوامل التصفية">
      <label>النطاق<select data-f="scope">${[['all', 'كل أيام الامتحانات'], ['day', 'يوم محدد'], ['week', 'أسبوع'], ['range', 'من تاريخ إلى تاريخ']].map(([v, t]) => opt(v, t, f.scope === v)).join('')}</select></label>
      ${f.scope === 'day' ? `<label>اليوم<select data-f="day">${opt('', 'اختر اليوم', !f.day)}${dates.map(d => opt(d, S.fmtDateLong(d), f.day === d)).join('')}</select></label>` : ''}
      ${f.scope === 'week' ? `<label>الأسبوع<select data-f="week">${opt('', 'اختر الأسبوع', !f.week)}${weeks.map(w => opt(w.value, `الأسبوع ${w.value} (${S.fmtDate(w.from)} – ${S.fmtDate(w.to)})`, String(f.week) === w.value)).join('')}</select></label>` : ''}
      ${f.scope === 'range' ? `<label>من<input type="date" data-f="from" value="${esc(f.from)}"></label><label>إلى<input type="date" data-f="to" value="${esc(f.to)}"></label>` : ''}
      <label>الفترة<select data-f="period">${opt('', 'كل الفترات', !f.period)}${periods.map(p => opt(p, p, f.period === p)).join('')}</select></label>
      <label>القاعة<select data-f="hall">${opt('', 'كل القاعات', !f.hall)}${halls.map(h => opt(h, h, f.hall === h)).join('')}</select></label>
      <label>القسم<select data-f="dept">${opt('', 'كل الأقسام', !f.dept)}${Object.entries(S.DEPT_FILTERS).map(([k, v]) => opt(k, v, f.dept === k)).join('')}</select></label>
      <label>المقرر (رمز أو اسم)<input type="search" data-f="course" value="${esc(f.course)}" placeholder="بحث…" autocomplete="off"></label>
      <label>نوع الشعبة<select data-f="sectionType">${opt('', 'الكل', !f.sectionType)}${opt('CIMS', 'CIMS (خانة واحدة)', f.sectionType === 'CIMS')}${opt('SIS', 'SIS (أكثر من خانة)', f.sectionType === 'SIS')}</select></label>
      <label>الحد التنبيهي للغياب %<input type="number" data-t="threshold" min="1" max="100" step="0.5" value="${esc(state.threshold)}"></label>
      <button type="button" class="st-btn ghost" data-act="reset">إعادة ضبط</button>
    </div>`;
  }
  function kpisHtml(out) {
    return `<div class="st-kpis">${modelFor().kpis.map(k => {
      const inner = `<span class="l">${esc(k.label)}</span><strong>${esc(k.value)}</strong><span class="s">${esc(k.sub)}</span>`;
      return k.tab && visibleTabs().some(([id]) => id === k.tab) ? `<button type="button" class="st-kpi link${state.tab === k.tab ? ' on' : ''}" data-tab="${esc(k.tab)}">${inner}</button>` : `<div class="st-kpi${k.hero ? ' hero' : ''}${k.flag ? ' flag' : ''}">${inner}</div>`;
    }).join('')}</div>`;
  }
  function tableBlock(t) {
    if (!t.rows.length) return `<div class="st-card"><h3>${esc(t.title)}</h3><p class="st-empty">لا توجد بيانات ضمن عوامل التصفية الحالية.</p></div>`;
    const limit = state.limits[t.id] || 150;
    const shown = Object.assign({}, t, { rows: t.rows.slice(0, limit) });
    if (t.rows.length > limit) shown.totals = null;
    const more = t.rows.length > limit ? `<div class="st-more"><span>يُعرض ${S.fmtInt(limit)} من ${S.fmtInt(t.rows.length)} صفًا</span><button type="button" class="st-btn ghost" data-act="more" data-id="${esc(t.id)}">عرض المزيد</button><span class="st-hint">الإجمالي والتصدير يشملان كل الصفوف.</span></div>` : '';
    return `<div class="st-card"><div class="st-card-h"><h3>${esc(t.title)} <small>(${S.fmtInt(t.rows.length)})</small></h3><span class="st-card-btns">${can('exportXlsx') ? `<button type="button" class="st-btn ghost" data-act="tx" data-id="${esc(t.id)}">تنزيل Excel</button>` : ''}${can('exportPdf') ? `<button type="button" class="st-btn ghost" data-act="tp" data-id="${esc(t.id)}">معاينة PDF</button>` : ''}${can('exportXlsx') ? `<button type="button" class="st-btn ghost" data-act="csv" data-id="${esc(t.id)}">تنزيل CSV</button>` : ''}</span></div>${t.note ? `<p class="st-note">${esc(t.note)}</p>` : ''}<div class="st-scroll">${H.renderTable(shown)}</div>${more}</div>`;
  }
  function chartsHtml(model, ids) {
    const cs = ids.map(id => model.charts.find(c => c.id === id)).filter(Boolean).map(c => `<div class="st-chart">${H.renderChart(c)}</div>`);
    return cs.length ? `<div class="st-charts">${cs.join('')}</div>` : '';
  }
  function studentLockHtml() {
    const l = app.studentLock ? app.studentLock() : null;
    return l && l.can ? `<div class="st-lock"><button type="button" class="st-btn" data-act="student-lock">${l.open ? 'إخفاء بيانات الطلبة' : 'إظهار بيانات الطلبة'}</button></div>` : '';
  }
  function panelHtml(model) {
    const T = id => model.tables.find(t => t.id === id);
    switch (state.tab) {
      case 'overview':
        return `<div class="st-card"><h3>الملخص</h3><ul class="st-bul">${model.summaryText.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>` + chartsHtml(model, ['dayRate', 'periodRate', 'hallRate', 'typeRate', 'split']) + notesHtml();
      case 'days': return chartsHtml(model, ['dayRate', 'periodRate']) + tableBlock(T('byDay')) + tableBlock(T('byDayPeriod')) + tableBlock(T('byPeriod'));
      case 'halls': return chartsHtml(model, ['hallRate']) + tableBlock(T('byHall'));
      case 'courses': return tableBlock(T('byCourse'));
      case 'examsCompleted': return tableBlock(T('examsCompleted'));
      case 'examsRunning': return tableBlock(T('examsRunning'));
      case 'examsUpcoming': return tableBlock(T('examsUpcoming'));
      case 'absence': return tableBlock(T('absenceDetails')) + tableBlock(T('missing'));
      case 'support': return tableBlock(T('supportByType')) + tableBlock(T('supportCalls')) + tableBlock(T('early'));
      case 'notes': return tableBlock(T('committeeNotesByType')) + tableBlock(T('committeeNotes')) + (T('specialCommittees').rows.length ? studentLockHtml() + tableBlock(T('specialCommittees')) : '');
      case 'schedule': return tableBlock(T('schedule'));
    }
    return '';
  }
  function notesHtml() {
    const n = state.out.notes;
    return `<div class="st-card"><h3>ملاحظات جودة البيانات</h3>${n.length ? `<ul class="st-notes">${n.map(x => `<li class="${esc(x.level)}"><b>${x.level === 'error' ? '✖ تعارض' : '▲ تنبيه'}</b> ${esc(x.text)}</li>`).join('')}</ul>` : '<p class="st-empty">لم تُرصد ملاحظات: الأعداد متسقة ولا توجد تعارضات في الجدولة.</p>'}</div>`;
  }
  function builderHtml() {
    const r = state.rep;
    if (!can('exportPdf') && !can('exportXlsx')) return '';
    const presets = Object.entries(M.PRESETS).filter(([k]) => k !== 'committee' || can('notesRead'));
    const secKeys = Object.keys(M.SECTION_LABELS).filter(k => k !== 'committeeNotes' || can('notesRead'));
    return `<section class="st-card st-builder" aria-labelledby="stBuilderT">
      <h3 id="stBuilderT">منشئ التقارير</h3>
      <p class="st-note">يعتمد التقرير على عوامل التصفية أعلاه. اختر نوع التقرير ثم عدّل الأقسام إن لزم.</p>
      <div class="st-presets" role="radiogroup" aria-label="نوع التقرير">${presets.map(([k, p]) => `<label class="st-preset${r.preset === k ? ' on' : ''}"><input type="radio" name="stPreset" value="${k}" ${r.preset === k ? 'checked' : ''}><b>${esc(p.label)}</b><span>${esc(p.hint)}</span></label>`).join('')}</div>
      <fieldset class="st-sections"><legend>أقسام التقرير</legend>${secKeys.map(k => `<label><input type="checkbox" data-sec="${k}" ${r.sections[k] ? 'checked' : ''}${M.ABSENCE_ONLY_SECTIONS.includes(k) && !r.sections.absence ? ' disabled' : ''}> ${esc(M.SECTION_LABELS[k])}</label>`).join('')}</fieldset>
      <div class="st-row"><label>عنوان التقرير<input type="text" data-r="title" maxlength="120" value="${esc(titleShown(r.title))}"></label>
        <label>اتجاه الصفحة<select data-r="orientation">${opt('portrait', 'طولي', r.orientation === 'portrait')}${opt('landscape', 'عرضي', r.orientation === 'landscape')}</select></label></div>
      <div class="st-actions">${can('exportPdf') ? '<button type="button" class="st-btn primary" data-act="pdf">معاينة التقرير (PDF)</button>' : ''}${can('exportXlsx') ? '<button type="button" class="st-btn" data-act="xlsx">تنزيل Excel</button>' : ''}</div>
      <p class="st-status" role="status" aria-live="polite"></p>
    </section>`;
  }
  function render() {
    if (!host) return;
    if (!app || !app.isAdmin()) { host.innerHTML = ''; return; }
    let html = `<div class="st"><div class="st-head"><div><h2>الإحصائيات والتقارير</h2><p class="st-sub">${state.loaded ? `آخر تحميل للبيانات: ${esc(S.fmtTime(state.loadedAt))}` : 'تُحمَّل البيانات عند فتح هذا القسم.'}</p></div><button type="button" class="st-btn" data-act="refresh"${state.loading ? ' disabled' : ''}>${state.loading ? 'جارٍ التحميل…' : 'تحديث البيانات'}</button></div>`;
    if (state.error) html += `<div class="st-alert" role="alert">${esc(state.error)}</div>`;
    if (!state.ds) { host.innerHTML = html + '<p class="st-empty">جارٍ التحضير…</p></div>'; return; }
    if (!state.ds.rows.length) { host.innerHTML = html + '<div class="st-card"><p class="st-empty">لا توجد بيانات امتحانات. ارفع ملف الجدول من قسم «ملف الامتحانات» أولًا.</p></div></div>'; return; }
    const keepFocus = document.activeElement && document.activeElement.dataset ? { f: document.activeElement.dataset.f, t: document.activeElement.dataset.t, r: document.activeElement.dataset.r } : null;
    const model = modelFor({}, { sections: {}, orientation: 'portrait' });
    html += filtersHtml() + kpisHtml(state.out);
    html += `<div class="st-tabs" role="tablist">${visibleTabs().map(([k, t]) => `<button type="button" role="tab" class="st-tab${state.tab === k ? ' on' : ''}" aria-selected="${state.tab === k}" data-tab="${k}">${esc(t)}</button>`).join('')}</div>`;
    html += `<div class="st-panel" role="tabpanel">${panelHtml(model)}</div>` + builderHtml() + '</div>';
    host.innerHTML = html;
    if (keepFocus && (keepFocus.f || keepFocus.t || keepFocus.r)) {
      const sel = keepFocus.f ? `[data-f="${keepFocus.f}"]` : (keepFocus.t ? `[data-t="${keepFocus.t}"]` : `[data-r="${keepFocus.r}"]`);
      const el = host.querySelector(sel); if (el) { el.focus(); if (el.setSelectionRange && el.type === 'search') { try { el.setSelectionRange(el.value.length, el.value.length); } catch (e) { /* ignore */ } } }
    }
  }

  // ------------------------------------------------------------------ التقرير
  function buildMeta(out) {
    const now = new Date();
    const term = app.getTerm() || {};
    const ms = now.getTime();
    const fp = M.fingerprintOf(out, state.filters);
    const p2 = n => String(n).padStart(2, '0');
    const sg = M.resolveSigners(k => app.getSetting(k), (app.getAdminName && app.getAdminName()) || '');
    return {
      termCover: M.termCover(term), termYear: term.semester ? `${term.semester} ${term.academicYear || ''}`.trim() : '',
      scopePartial: (f => !!((f.scope === 'day' && f.day) || (f.scope === 'week' && f.week) || (f.scope === 'range' && (f.from || f.to)) || f.period || f.hall || f.course || f.sectionType || f.dept))(state.filters),
      term: term.semester ? `الفصل الدراسي (${term.semester}) — العام الأكاديمي ${term.academicYear || ''}` : '',
      reportNo: `UTAS-${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}-${p2(now.getHours())}${p2(now.getMinutes())}-${fp.slice(0, 4)}`,
      generatedAt: `${S.fmtDate(S.localDateStr(ms))} ${S.fmtTime(ms)}`, generatedBy: sg.preparedBy, signers: sg.signers,
      scopeText: M.describeScope(state.filters, state.fds.range, state.ds), lastUpdate: (function () { const t = app.getLastUpdateMs ? app.getLastUpdateMs() : 0; return t ? `${S.fmtDate(S.localDateStr(t))} ${S.fmtTime(t)}` : 'غير محدد'; })(), attendanceMinutes: state.ds.attendanceMinutes,
      fingerprint: fp
    };
  }
  function buildModel() {
    const r = state.rep;
    const sec = repSections();
    return modelFor(buildMeta(state.out), { sections: sec, absence: !!sec.absence, orientation: r.orientation, title: (r.title || '').trim() || M.PRESETS[r.preset].title || M.PRESETS[r.preset].label });
  }
  /** تقرير لجدول واحد (عند فتح تبويب البند): كما يظهر على الشاشة، بملف Excel أو PDF لهذا الجدول وحده. */
  function buildTableModel(id) {
    const probe = modelFor({}, { sections: {}, orientation: 'portrait' });
    const t = probe.tables.find(x => x.id === id); if (!t || !t.rows.length) return null;
    const withAbsence = ['byDay', 'byDayPeriod', 'byPeriod', 'byHall', 'byCourse', 'absenceDetails', 'missing'].includes(id);   // جداول الغياب كما تظهر على الشاشة؛ غيرها بلا أي ذكر للغياب
    const m = modelFor(buildMeta(state.out), { sections: { [t.section]: 1 }, absence: withAbsence, orientation: t.columns.length > 7 ? 'landscape' : 'portrait', title: t.title });
    m.tables = m.tables.filter(x => x.id === id); m.fileTag = id;
    return m;
  }
  function status(msg, isErr) { const el = host && host.querySelector('.st-status'); if (el) { el.textContent = msg || ''; el.classList.toggle('err', !!isErr); } }

  function download(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }
  async function getLogo() {
    if (state.logoBuf) return state.logoBuf;
    try { const r = await fetch('assets/logo.png', { cache: 'force-cache' }); if (r.ok) state.logoBuf = await r.arrayBuffer(); } catch (e) { /* الشعار اختياري */ }
    return state.logoBuf;
  }
  function checkBeforeReport(single) {
    if (!state.out || !state.out.summary.examRows) { status('لا توجد بيانات ضمن عوامل التصفية الحالية.', true); return false; }
    if (!single && !Object.keys(repSections()).some(k => k !== 'absence' && repSections()[k])) { status('اختر قسمًا واحدًا على الأقل في التقرير.', true); return false; }
    return true;
  }
  async function exportXlsx(preModel) {
    if (!checkBeforeReport(!!preModel)) return;
    status('جارٍ إنشاء ملف Excel…');
    try {
      const model = preModel || buildModel();
      const buf = await X.build(model, { logo: await getLogo() });
      download(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${M.fileName(model)}.xlsx`);
      status(`تم إنشاء الملف (${model.meta.reportNo}).`);
      app.log('تصدير تقرير Excel', `${model.title} — ${model.meta.reportNo}`);
    } catch (e) { console.error(e); status('تعذّر إنشاء ملف Excel: ' + (e && e.message || ''), true); }
  }
  function closeOverlay() {
    if (state.overlay) { if (state.overlay._onResize) window.removeEventListener('resize', state.overlay._onResize); state.overlay.remove(); state.overlay = null; document.body.classList.remove('st-noscroll'); }
  }
  const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));
  /** يصغّر المعاينة لتتسع عرض النافذة (zoom للعرض فقط؛ يُلغى عند الطباعة والتنزيل). */
  function fitPreview(fr) {
    try {
      const doc = fr.contentDocument, host = doc && doc.getElementById('pages'), pg = host && host.querySelector('.page');
      if (!pg) return;
      host.style.zoom = '1';
      const need = pg.offsetWidth + 24, have = fr.clientWidth;
      host.style.zoom = String(have > 0 && have < need ? Math.max(0.3, have / need) : 1);
    } catch (e) { /* ignore */ }
  }
  // الطباعة خارج Chrome/Edge قد تحوّل «#القسم» إلى عنوان الموقع. فتُنزع href هناك ويبقى الانتقال داخل المعاينة و«تنزيل PDF» بـ data-to.
  const LINKS = 'a[data-to],a[href^="#"]', linkTo = a => a.dataset.to || a.getAttribute('href').slice(1);
  const PRINT_BREAKS_LINKS = !/Chrome\//.test(navigator.userAgent);
  function ovLabel(ov, text) { const el = ov.querySelector('.st-ov-pages'); if (el) el.textContent = text; }

  /** يضمّن صور التقرير داخله فلا يُعاد تحميلها لكل صفحة عند الطباعة أو التنزيل، ثم يتأكد من ظهورها كلها. */
  const missingImages = doc => Array.from(doc.images).filter(i => !(i.complete && i.naturalWidth));
  async function embedImages(doc) {
    const srcs = [...new Set(Array.from(doc.images).map(i => i.src).filter(x => !/^data:/.test(x)))];
    await Promise.all(srcs.map(async src => {
      let data = '';
      for (let k = 0; k < 3 && !data; k++) {
        try {
          const r = await fetch(src, { cache: k ? 'reload' : 'default' }); if (!r.ok) continue;
          const blob = await r.blob(); if (!/^image\//.test(blob.type)) continue;
          data = await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(blob); });
        } catch (e) { /* أعد المحاولة */ }
      }
      if (data) Array.from(doc.images).forEach(i => { if (i.src === src) i.src = data; });
    }));
    await Promise.race([Promise.all(Array.from(doc.images).map(i => i.decode ? i.decode().catch(() => {}) : null)), new Promise(r => setTimeout(r, 8000))]);
    return !missingImages(doc).length;
  }

  /** بعد تحميل المعاينة: انتظر الخطوط ثم وزّع الكتل على صفحات A4. */
  async function preparePreview(ov, fr) {
    const doc = fr.contentDocument;
    await Pg.fontsReady(doc);
    // الصور (الشعار ورسوم الغلاف) قبل إتاحة الطباعة
    await Promise.race([Promise.all(Array.from(doc.images).map(i => i.decode ? i.decode().catch(() => {}) : null)), new Promise(r => setTimeout(r, 6000))]);
    const res = Pg.paginate(doc);
    // روابط المحتويات داخل المعاينة
    if (PRINT_BREAKS_LINKS) doc.querySelectorAll('a[href^="#"]').forEach(a => { a.dataset.to = linkTo(a); a.removeAttribute('href'); a.style.cursor = 'pointer'; });
    doc.addEventListener('click', ev => {
      const a = ev.target.closest && ev.target.closest(LINKS); if (!a) return;
      ev.preventDefault();
      const el = doc.getElementById(linkTo(a)); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    await embedImages(doc);
    fitPreview(fr);
    ovLabel(ov, `${S.fmtInt(res.pages)} صفحة`);
    ov.querySelectorAll('[data-ov="print"],[data-ov="pdf"]').forEach(b => { b.disabled = false; });
    // النشاط داخل المعاينة يُحتسب نشاطًا للمستخدم (حتى لا تنتهي الجلسة أثناء قراءة تقرير طويل)
    const touch = () => { try { if (app.touch) app.touch(); } catch (e) { /* ignore */ } };
    ['mousemove', 'scroll', 'wheel', 'keydown', 'click', 'touchstart', 'touchmove'].forEach(ev => doc.addEventListener(ev, touch, { passive: true, capture: true }));
  }

  /** تنزيل مباشر: كل صفحة تُلتقط صورة عالية الدقة وتُرصّ في PDF بمقاس A4 (يعمل في Safari وكل المتصفحات). */
  async function downloadPdf(ov, fr, model) {
    if (!root.html2canvas || !PW) { ovLabel(ov, 'مكتبة التنزيل غير محمّلة'); return; }
    const doc = fr.contentDocument, host = doc && doc.getElementById('pages');
    const pages = host ? Array.from(host.querySelectorAll('.page')) : [];
    if (!pages.length) { ovLabel(ov, 'لا توجد صفحات جاهزة بعد'); return; }
    const land = model.orientation === 'landscape';
    const btns = ov.querySelectorAll('[data-ov="print"],[data-ov="pdf"]'); btns.forEach(b => { b.disabled = true; });
    const prevZoom = host.style.zoom; host.style.zoom = '1'; doc.body.classList.add('capturing');
    try {
      await Pg.fontsReady(doc);
      if (missingImages(doc).length && !(await embedImages(doc))) throw new Error('لم تُحمَّل صور التقرير، أعد المحاولة');
      const imgs = [], links = pages.map(() => []);
      // روابط المحتويات: موضع كل رابط والصفحة التي يفتحها (نِسب من أبعاد الصفحة)
      pages.forEach((pg, i) => pg.querySelectorAll(LINKS).forEach(a => {
        const el = doc.getElementById(linkTo(a)), k = el ? pages.findIndex(p => p.contains(el)) : -1; if (k < 0) return;
        const P0 = pg.getBoundingClientRect(), r = a.getBoundingClientRect(), T0 = pages[k].getBoundingClientRect(), t = el.getBoundingClientRect();
        links[i].push({ x: (r.left - P0.left) / P0.width, y: (r.top - P0.top) / P0.height, w: r.width / P0.width, h: r.height / P0.height, page: k, top: Math.max(0, (t.top - T0.top) / T0.height - 0.02) });
      }));
      for (let i = 0; i < pages.length; i++) {
        ovLabel(ov, `جارٍ تجهيز الصفحة ${i + 1} من ${pages.length}…`);
        await nextFrame();
        const canvas = await root.html2canvas(pages[i], { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false, imageTimeout: 8000 });
        imgs.push({ jpeg: PW.dataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92)), width: canvas.width, height: canvas.height, links: links[i] });
        canvas.width = 1; canvas.height = 1;   // حرّر الذاكرة قبل الصفحة التالية
      }
      const pdf = PW.build(imgs, { widthPt: land ? PW.A4.h : PW.A4.w, heightPt: land ? PW.A4.w : PW.A4.h, title: `${model.title} — ${model.meta.reportNo}`, author: model.meta.generatedBy || '', subject: 'لجنة دعم ومراقبة الامتحانات' });
      download(new Blob([pdf], { type: 'application/pdf' }), `${M.fileName(model)}.pdf`);
      ovLabel(ov, `تم إنشاء الملف (${S.fmtInt(pages.length)} صفحة)`);
      app.log('تنزيل تقرير PDF', `${model.title} — ${model.meta.reportNo}`);
    } catch (e) {
      console.error(e); ovLabel(ov, 'تعذّر إنشاء الملف: ' + ((e && e.message) || ''));
    } finally {
      host.style.zoom = prevZoom; doc.body.classList.remove('capturing'); btns.forEach(b => { b.disabled = false; });
    }
  }

  function openPreview(preModel) {
    if (!checkBeforeReport(!!preModel)) return;
    status('');
    const model = preModel || buildModel();
    const html = H.render(model, { base: new URL('.', document.baseURI).href, fileName: M.fileName(model) });
    closeOverlay();
    const ov = document.createElement('div'); ov.className = 'st-overlay'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'معاينة التقرير');
    ov.innerHTML = `<div class="st-ov-bar"><strong>${esc(model.title)}</strong><span class="st-ov-no">${esc(model.meta.reportNo)}</span><span class="st-ov-pages" role="status" aria-live="polite">جارٍ تجهيز الصفحات…</span><span class="st-ov-sp"></span><button type="button" class="st-btn primary" data-ov="pdf" disabled>تنزيل PDF</button><button type="button" class="st-btn" data-ov="print" disabled>طباعة</button>${can('exportXlsx') ? '<button type="button" class="st-btn" data-ov="xlsx">Excel</button>' : ''}<button type="button" class="st-btn ghost" data-ov="close">إغلاق</button></div><iframe class="st-frame" title="معاينة التقرير"></iframe>`;
    document.body.appendChild(ov); document.body.classList.add('st-noscroll'); state.overlay = ov;
    const fr = ov.querySelector('iframe');
    fr.addEventListener('load', () => { preparePreview(ov, fr).catch(e => { console.error(e); ovLabel(ov, 'تعذّر تقسيم التقرير إلى صفحات'); }); }, { once: true });
    fr.srcdoc = html;
    const onResize = () => fitPreview(fr); window.addEventListener('resize', onResize); ov._onResize = onResize;
    ov.addEventListener('click', ev => {
      const b = ev.target.closest('[data-ov]'); if (!b || b.disabled) return;
      if (b.dataset.ov === 'close') closeOverlay();
      else if (b.dataset.ov === 'xlsx') exportXlsx(model.fileTag ? model : null);
      else if (b.dataset.ov === 'pdf') downloadPdf(ov, fr, model);
      else if (b.dataset.ov === 'print') {
        try {
          const w = fr.contentWindow; const host = w.document.getElementById('pages'); const z = host.style.zoom; host.style.zoom = '1';
          const oldTitle = document.title; document.title = M.fileName(model);   // الاسم المقترح للملف عند «حفظ كملف PDF»
          const restore = () => { host.style.zoom = z; document.title = oldTitle; w.removeEventListener('afterprint', restore); };
          w.addEventListener('afterprint', restore);
          w.focus(); w.print();
        } catch (e) { console.error(e); ovLabel(ov, 'تعذّرت الطباعة من المعاينة'); }
      }
    });
    ov.addEventListener('keydown', ev => { if (ev.key === 'Escape') closeOverlay(); });
    ov.tabIndex = -1; ov.focus();
    app.log('معاينة تقرير PDF', `${model.title} — ${model.meta.reportNo}`);
  }

  // ------------------------------------------------------------------ أحداث
  function onClick(ev) {
    const t = ev.target.closest('[data-tab],[data-act]'); if (!t || !host.contains(t)) return;
    if (t.dataset.tab) { state.tab = t.dataset.tab; render(); return; }
    const act = t.dataset.act;
    if (act === 'refresh') load(true);
    else if (act === 'student-lock') app.toggleStudentLock();
    else if (act === 'reset') { state.filters = { scope: 'all', day: '', week: '', from: '', to: '', period: '', hall: '', course: '', sectionType: '', dept: '' }; state.limits = {}; recompute(); render(); }
    else if (act === 'more') { state.limits[t.dataset.id] = (state.limits[t.dataset.id] || 150) + 200; render(); }
    else if (act === 'csv' && can('exportXlsx')) {
      const tab = modelFor().tables.find(x => x.id === t.dataset.id);
      if (tab) { download(new Blob([X.toCSV(tab)], { type: 'text/csv;charset=utf-8' }), `UTAS-${tab.id}-${S.localDateStr(Date.now())}.csv`); app.log('تصدير CSV', tab.title); }
    }
    else if (act === 'tx' && can('exportXlsx')) { const m = buildTableModel(t.dataset.id); if (m) exportXlsx(m); }
    else if (act === 'tp' && can('exportPdf')) { const m = buildTableModel(t.dataset.id); if (m) openPreview(m); }
    else if (act === 'pdf' && can('exportPdf')) openPreview();
    else if (act === 'xlsx' && can('exportXlsx')) exportXlsx();
  }
  let courseTimer = null;
  function onChange(ev) {
    const el = ev.target;
    if (el.name === 'stPreset') {
      const p = M.PRESETS[el.value]; if (!p) return;
      state.rep = { preset: el.value, sections: Object.assign({}, p.sections), orientation: p.orientation, title: p.title || p.label }; render(); return;
    }
    if (el.dataset.sec) {
      state.rep.sections[el.dataset.sec] = el.checked ? 1 : 0;
      if (el.dataset.sec === 'absence') {
        const stash = state.rep.absenceStash = state.rep.absenceStash || {};
        M.ABSENCE_ONLY_SECTIONS.forEach(k => {
          if (!el.checked) { stash[k] = state.rep.sections[k] ? 1 : 0; state.rep.sections[k] = 0; }   // نتذكّر اختياره ليعود عند إعادة تفعيل «الغياب»
          else state.rep.sections[k] = stash[k] == null ? 1 : stash[k];
          const cb = host.querySelector(`[data-sec="${k}"]`); if (cb) { cb.disabled = !el.checked; cb.checked = !!state.rep.sections[k]; }
        });
      }
      return;
    }
    if (el.dataset.r) { state.rep[el.dataset.r] = el.value; return; }
    if (el.dataset.t === 'threshold') {
      const v = Number(el.value); if (v > 0 && v <= 100) { state.threshold = v; try { localStorage.setItem(THR_KEY, String(v)); } catch (e) { /* ignore */ } recompute(); render(); } return;
    }
    if (el.dataset.f) {
      state.filters[el.dataset.f] = el.value; state.limits = {};
      if (el.dataset.f === 'scope') { state.filters.day = ''; state.filters.week = ''; state.filters.from = ''; state.filters.to = ''; }
      recompute(); render();
    }
  }
  function onInput(ev) {
    const el = ev.target;
    if (el.dataset.f === 'course') { clearTimeout(courseTimer); courseTimer = setTimeout(() => { state.filters.course = el.value; state.limits = {}; recompute(); render(); }, 350); }
    else if (el.dataset.r === 'title') {
      const lab = M.PRESETS[state.rep.preset].label;
      state.rep.title = (I && I.lang() === 'en' && el.value === I.tr(lab)) ? lab : el.value;   // العنوان الافتراضي يبقى بالعربية داخليًا
    }
  }

  // ------------------------------------------------------------------ واجهة الوحدة
  /** العنوان الافتراضي يُعرض مترجمًا في الواجهة الإنجليزية دون تغيير ما هو مخزَّن. */
  function titleShown(v) { return I && Object.keys(M.PRESETS).some(k => M.PRESETS[k].label === v) ? I.t(v) : v; }
  U.init = function (appApi) {
    app = appApi; host = document.getElementById('statsRoot');
    if (!host) return; loadThreshold();
    host.addEventListener('click', onClick); host.addEventListener('change', onChange); host.addEventListener('input', onInput);
    if (I) I.onChange(() => { if (state.loaded && app.isAdmin() && host.offsetParent) { try { closeOverlay(); } catch (e) { /* ignore */ } render(); } });
  };
  U.onShow = function () { if (app && app.isAdmin()) load(false); };
  U.onAdminReady = function () { if (host && host.closest('.settings-section.active')) load(false); };
  U.onDataChanged = function () { if (state.loaded && app && app.isAdmin()) { recompute(); if (host && host.offsetParent) render(); } };
  /** بعد فتح بيانات الطلبة المشفّرة أو إخفائها */
  U.reloadNotes = async function () {
    if (!state.loaded || !app.getCommitteeNotes) return;
    state.notes = await app.getCommitteeNotes().catch(() => []);
    if (!state.loaded) return;
    recompute(); if (host && host.offsetParent) render();
  };
  U.onPermsChanged = function () {
    if (!visibleTabs().some(([k]) => k === state.tab)) state.tab = 'overview';
    if (host && host.offsetParent && state.loaded) render();
  };
  U.onLogout = function () {
    closeOverlay(); state.loaded = false; state.reports = []; state.requests = []; state.ds = state.fds = state.out = null; state.notes = []; state.notesF = []; state.loadedAt = 0;
    if (host) host.innerHTML = '';
  };
  root.UTASStatsUI = U;
})(window);
