/* =============================================================================
 *  report-xlsx.js — تصدير التقارير إلى Excel (ExcelJS) بهوية الجامعة
 *
 *  - يستهلك نفس نموذج التقرير (report-model.js) المستخدم في PDF، فتتطابق الأرقام تمامًا.
 *  - أوراق من اليمين لليسار، شعار الجامعة، ألوان الهوية، صف عناوين مجمَّد، تصفية تلقائية،
 *    صيغ حية (SUBTOTAL ونسب الغياب) مع قيم محسوبة مخزَّنة، أشرطة بيانات وتظليل للمقررات المرتفعة،
 *    وإعداد طباعة A4 مناسب (ملاءمة العرض + تكرار صف العناوين + ترقيم الصفحات).
 *  - النصوص تُكتب كنصوص (لا كصيغ) فلا مجال لحقن الصيغ من بيانات الجدول.
 * ========================================================================== */
(function (root) {
  'use strict';
  const S = root.UTASStats || (typeof require !== 'undefined' ? require('./stats-engine.js') : null);
  const M = root.UTASReportModel || (typeof require !== 'undefined' ? require('./report-model.js') : null);
  const X = {};
  let EN = false;                                   // لغة المصنَّف الجاري بناؤه
  const T = x => (EN && root.UTASI18N ? root.UTASI18N.tr(x) : x);
  const RTL = () => !EN;
  const HA = () => (EN ? 'left' : 'right');          // محاذاة البداية
  const RO = () => (EN ? 'ltr' : 'rtl');
  let OMIT_RESULTS = false; // للاختبار فقط: يجبر LibreOffice على إعادة حساب الصيغ
  const F = (formula, result) => OMIT_RESULTS ? { formula } : { formula, result };

  const C = { blue: 'FF3959A8', indigo: 'FF29338E', orange: 'FFE66925', tint: 'FFEEF2FB', flag: 'FFFFF2E8', line: 'FFD9DFEA', muted: 'FF5B6472', ink: 'FF1B2433', white: 'FFFFFFFF' };
  const FONT = 'Arial';
  const SHEET_NAMES = { byDay: 'حسب اليوم', byDayPeriod: 'اليوم والفترة', byPeriod: 'حسب الفترة', byHall: 'القاعات', byCourse: 'المقررات', examsCompleted: 'الاختبارات المكتملة', examsRunning: 'الاختبارات الجارية', examsUpcoming: 'الاختبارات المتبقية', schedule: 'الجدول',
    absenceDetails: 'تفاصيل الغياب', missing: 'لجان بلا تقرير', supportByType: 'الدعم - حسب النوع', supportCalls: 'الدعم - السجل', early: 'إنهاء مبكر', specialCommittees: 'اللجان الخاصة', committeeNotesByType: 'الملاحظات - حسب النوع', committeeNotes: 'ملاحظات اللجنة' };
  const ORDER = [['byDay', 'byDay'], ['byDayPeriod', 'byDayPeriod'], ['byPeriod', 'byPeriod'], ['byHall', 'byHall'], ['byCourse', 'byCourse'], ['examsCompleted', 'examsCompleted'], ['examsRunning', 'examsRunning'], ['examsUpcoming', 'examsUpcoming'], ['schedule', 'schedule'],
    ['absenceDetails', 'absenceDetails'], ['missing', 'missing'], ['support', 'supportByType'], ['support', 'supportCalls'], ['early', 'early'],
    ['committeeNotes', 'committeeNotesByType'], ['committeeNotes', 'committeeNotes'], ['committeeNotes', 'specialCommittees']];

  const colLetter = n => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const thin = { style: 'thin', color: { argb: C.line } };
  const border = { top: thin, left: thin, bottom: thin, right: thin };
  const isoToDate = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null; };

  function fmtFor(c) {
    if (c.type === 'int') return '#,##0';
    if (c.type === 'pct') return '0.00%';
    if (c.type === 'date') return 'dd/mm/yyyy';
    if (c.type === 'dur') return '[h]:mm:ss';
    return '@';
  }
  function cellValue(c, v) {
    if (c.type === 'int') return (v == null || v === '') ? null : Number(v);
    if (c.type === 'pct') return v == null ? null : Number(v) / 100;
    if (c.type === 'date') return isoToDate(v);
    if (c.type === 'dur') return v == null ? null : Number(v) / 86400;
    return v == null ? '' : String(v);
  }

  function banner(ws, ncols, model, title, logoId) {
    const m = model.meta || {};
    const last = Math.max(ncols, 6);
    for (let r = 1; r <= 3; r++) ws.getRow(r).height = 22;
    // الشعار على اليمين دائمًا: في العربية (ورقة من اليمين) يشغل الأعمدة 1-3، وفي الإنجليزية (ورقة من اليسار) يشغل آخر ثلاثة أعمدة
    const c0 = EN ? 1 : 4, c1 = EN ? last - 3 : last;
    ws.mergeCells(1, c0, 2, c1);
    const t = ws.getCell(1, c0);
    t.value = title; t.font = { name: FONT, size: 15, bold: true, color: { argb: C.indigo } };
    t.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: RO() };
    ws.mergeCells(3, c0, 3, c1);
    const s = ws.getCell(3, c0);
    s.value = [T('لجنة دعم ومراقبة الامتحانات'), m.term].filter(Boolean).join(' — ');
    s.font = { name: FONT, size: 9.5, color: { argb: C.muted } }; s.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: RO() };
    for (let c = 1; c <= last; c++) { ws.getCell(3, c).border = { bottom: { style: 'thick', color: { argb: C.blue } } }; }
    if (logoId != null) ws.__logo = { logoId, last };
  }

  /** يضع الشعار بعد ضبط عرض الأعمدة النهائي: عند أول الورقة في العربية، وملاصقًا لنهايتها اليمنى في الإنجليزية. */
  function placeLogo(wb, ws) {
    if (!ws.__logo) return;
    const { logoId, last } = ws.__logo, W = 228, H = 54;
    if (!EN) { ws.addImage(logoId, { tl: { col: 0.1, row: 0.1 }, ext: { width: W, height: H } }); return; }
    const px = i => Math.round((ws.getColumn(i).width || 8.43) * 7 + 5);
    let acc = 0, i = last;
    while (i > last - 3 || acc < W + 8) { acc += px(i); i--; if (i < 1) break; }
    const startCol = i + 1;                          // أول عمود يشغله الشعار (رقم من 1)
    const off = Math.max(0, acc - W - 6) / px(startCol);
    ws.addImage(logoId, { tl: { col: startCol - 1 + off, row: 0.1 }, ext: { width: W, height: H } });
  }

  function printSetup(ws, model, ncols, headerRow) {
    const m = model.meta || {};
    ws.pageSetup = { paperSize: 9, orientation: ncols > 8 ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.6, bottom: 0.7, header: 0.3, footer: 0.3 }, horizontalCentered: true };
    if (headerRow) ws.pageSetup.printTitlesRow = `${headerRow}:${headerRow}`;
    const esc = t => String(t || '').replace(/&/g, '&&');
    ws.headerFooter = { oddFooter: `&L&8${esc(m.reportNo)}&R&8&P / &N`, oddHeader: `&C&9&B${esc(T('لجنة دعم ومراقبة الامتحانات'))}&B\n&9${esc(model.title)}` };
  }

  function addSummarySheet(wb, model, logoId) {
    const m = model.meta || {}, on = model.sectionsOn || {};
    const ws = wb.addWorksheet(T('الملخص'), { views: [{ rightToLeft: RTL(), showGridLines: false }], properties: { tabColor: { argb: C.indigo } } });
    for (let i = 1; i <= 8; i++) ws.getColumn(i).width = 17;
    banner(ws, 8, model, model.title, logoId);
    let r = 5;
    const sectionBar = (text) => {
      ws.mergeCells(r, 1, r, 8);
      const c = ws.getCell(r, 1); c.value = text; c.font = { name: FONT, size: 11, bold: true, color: { argb: C.white } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.indigo } }; c.alignment = { horizontal: HA(), vertical: 'middle', readingOrder: RO(), indent: 1 };
      ws.getRow(r).height = 20; r++;
    };
    sectionBar(T('بيانات التقرير'));
    const meta = [[T('رقم التقرير'), m.reportNo], [T('تاريخ ووقت الإصدار'), m.generatedAt], [T('أُعدّ بواسطة'), m.generatedBy], [T('نطاق التقرير'), m.scopeText], [T('آخر تحديث لجدول الامتحانات'), m.lastUpdate],
      model.absenceOn === false ? null : [T('مهلة تسجيل الغياب (دقيقة)'), m.attendanceMinutes], [T('بصمة البيانات'), m.fingerprint]].filter(Boolean);
    meta.forEach(([k, v]) => {
      ws.mergeCells(r, 1, r, 2);
      const a = ws.getCell(r, 1); a.value = k; a.font = { name: FONT, size: 10, bold: true, color: { argb: C.indigo } }; a.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.tint } };
      a.alignment = { horizontal: HA(), vertical: 'middle', readingOrder: RO(), wrapText: true };
      ws.mergeCells(r, 3, r, 8);
      const b = ws.getCell(r, 3); const sv = v == null ? '' : String(v);
      b.value = sv; b.font = { name: FONT, size: 10, color: { argb: C.ink } };
      b.alignment = { horizontal: HA(), vertical: 'middle', readingOrder: /[A-Za-z0-9]/.test(sv) && !/[\u0600-\u06FF]/.test(sv) ? 'ltr' : 'rtl', wrapText: true };
      for (let c = 1; c <= 8; c++) ws.getCell(r, c).border = border;
      ws.getRow(r).height = Math.max(18, Math.ceil(sv.length / 80) * 15 + 3);
      r++;
    });
    r++;
    if (on.summary) {
      sectionBar(T('المؤشرات الرئيسية'));
      const hdr = [[T('المؤشر'), 1, 2], [T('القيمة'), 3, 3], [T('تفاصيل'), 4, 8]];
      hdr.forEach(([t, a, b]) => { if (b > a) ws.mergeCells(r, a, r, b); const c = ws.getCell(r, a); c.value = t; c.font = { name: FONT, size: 10, bold: true, color: { argb: C.white } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.blue } }; c.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: RO() }; for (let k = a; k <= b; k++) ws.getCell(r, k).border = border; });
      r++;
      model.kpis.forEach(k => {
        ws.mergeCells(r, 1, r, 2); ws.mergeCells(r, 4, r, 8);
        const l = ws.getCell(r, 1); l.value = k.label; l.font = { name: FONT, size: 10, bold: true, color: { argb: C.ink } }; l.alignment = { horizontal: HA(), vertical: 'middle', readingOrder: RO() };
        const v = ws.getCell(r, 3);
        if (k.id === 'rate' || k.id === 'coverage') { v.value = k.num == null ? '—' : k.num / 100; v.numFmt = '0.00%'; } else { v.value = k.num == null ? '—' : k.num; v.numFmt = '#,##0'; }
        v.font = { name: FONT, size: 11, bold: true, color: { argb: k.flag ? C.orange : C.indigo } }; v.alignment = { horizontal: 'center', vertical: 'middle' };
        const d = ws.getCell(r, 4); d.value = k.sub; d.font = { name: FONT, size: 9.5, color: { argb: C.muted } }; d.alignment = { horizontal: HA(), vertical: 'middle', readingOrder: RO(), wrapText: true };
        for (let c = 1; c <= 8; c++) ws.getCell(r, c).border = border;
        ws.getRow(r).height = 20; r++;
      });
      r++;
      sectionBar(T('الملخص التنفيذي'));
      model.summaryText.forEach(t => {
        ws.mergeCells(r, 1, r, 8);
        const c = ws.getCell(r, 1); c.value = '• ' + t; c.font = { name: FONT, size: 10, color: { argb: C.ink } }; c.alignment = { horizontal: HA(), vertical: 'top', wrapText: true, readingOrder: RO() };
        ws.getRow(r).height = Math.max(18, Math.ceil(t.length / 95) * 15 + 3); r++;
      });
      r++;
    }
    if (on.notes) {
      sectionBar(T('ملاحظات جودة البيانات'));
      const notes = model.notes.length ? model.notes.map(n => (n.level === 'error' ? T('✖ تعارض: ') : T('▲ تنبيه: ')) + n.text) : ['لم تُرصد ملاحظات: الأعداد متسقة ولا توجد تعارضات في الجدولة.'];
      notes.forEach(t => { ws.mergeCells(r, 1, r, 8); const c = ws.getCell(r, 1); c.value = t; c.font = { name: FONT, size: 10, color: { argb: C.ink } }; c.alignment = { horizontal: HA(), vertical: 'top', wrapText: true, readingOrder: RO() }; ws.getRow(r).height = Math.max(18, Math.ceil(t.length / 95) * 15 + 3); r++; });
      r++;
    }
    // الاعتماد (الموقّعون من إعدادات التقرير)
    const sign = (Array.isArray(m.signers) ? m.signers : []).map(x => [x.role, x.name || '', x.title || '']);
    if (sign.length) {
    sectionBar(T('الاعتماد'));
    const spans = ({ 1: [[1, 8]], 2: [[1, 4], [5, 8]], 3: [[1, 3], [4, 6], [7, 8]] })[Math.min(3, sign.length)];
    sign.slice(0, 3).forEach(([role, name, title], i) => {
      const [a, b] = spans[i];
      [[role, 9, true], [name, 11, true], [title, 9, false]].forEach(([txt, sz, bold], k) => {
        if (b > a) ws.mergeCells(r + k, a, r + k, b);
        const c = ws.getCell(r + k, a); c.value = txt; c.font = { name: FONT, size: sz, bold, color: { argb: k === 1 ? C.indigo : C.muted } }; c.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: RO() };
      });
      if (b > a) ws.mergeCells(r + 3, a, r + 3, b);
      for (let c = a; c <= b; c++) ws.getCell(r + 3, c).border = { bottom: { style: 'thin', color: { argb: C.ink } } };
      const sg = ws.getCell(r + 4, a); if (b > a) ws.mergeCells(r + 4, a, r + 4, b); sg.value = T('التوقيع / التاريخ'); sg.font = { name: FONT, size: 8, color: { argb: C.muted } }; sg.alignment = { horizontal: 'center' };
    });
    ws.getRow(r + 3).height = 34; r += 6;
    }
    printSetup(ws, model, 8, null);
    return ws;
  }

  function addDataSheet(wb, model, t, logoId, usedNames) {
    const m = model.meta || {};
    const ncols = t.columns.length;
    let name = T(SHEET_NAMES[t.id] || t.title).replace(/[\[\]:*?\/\\]/g, ' ').slice(0, 31);
    while (usedNames.has(name)) name = name.slice(0, 28) + '·' + (usedNames.size);
    usedNames.add(name);
    const HDR = 5;
    const ws = wb.addWorksheet(name, { views: [{ rightToLeft: RTL(), state: 'frozen', ySplit: HDR, showGridLines: false }], properties: { tabColor: { argb: C.blue } } });
    banner(ws, ncols, model, t.title, logoId);
    if (t.note) { ws.mergeCells(4, 1, 4, Math.max(ncols, 6)); const n = ws.getCell(4, 1); n.value = t.note; n.font = { name: FONT, size: 9, italic: true, color: { argb: C.muted } }; n.alignment = { horizontal: HA(), readingOrder: RO(), vertical: 'middle' }; }
    const idx = {}; t.columns.forEach((c, i) => { idx[c.key] = i + 1; });
    // رؤوس
    const hr = ws.getRow(HDR); hr.height = 30;
    t.columns.forEach((c, i) => {
      const cell = hr.getCell(i + 1); cell.value = c.label; cell.font = { name: FONT, size: 10, bold: true, color: { argb: C.white } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.indigo } }; cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true, readingOrder: RO() }; cell.border = border;
    });
    const first = HDR + 1, n = t.rows.length, lastRow = HDR + n;
    t.rows.forEach((row, ri) => {
      const r = first + ri; const xr = ws.getRow(r);
      t.columns.forEach((c, ci) => {
        const cell = xr.getCell(ci + 1);
        if (c.ratio) {
          const num = colLetter(idx[c.ratio[0]]) + r, den = colLetter(idx[c.ratio[1]]) + r;
          const dv = Number(row[c.ratio[1]]) || 0, nv = Number(row[c.ratio[0]]) || 0;
          cell.value = F(`IF(${den}>0,${num}/${den},"")`, dv > 0 ? nv / dv : '');
        } else cell.value = cellValue(c, row[c.key]);
        cell.numFmt = fmtFor(c);
        cell.font = { name: FONT, size: 10, color: { argb: C.ink } };
        cell.border = border;
        cell.alignment = { horizontal: c.align === 'center' ? 'center' : 'right', vertical: 'middle', wrapText: !!c.wide, readingOrder: c.ltr ? 'ltr' : 'rtl' };
        if (c.ltr) cell.alignment.horizontal = 'center';
      });
    });
    // الإجمالي
    let totalRow = null;
    if (t.totals && n) {
      totalRow = lastRow + 1; const xr = ws.getRow(totalRow);
      let firstCol = true; let uniqueNote = false;
      t.columns.forEach((c, ci) => {
        const cell = xr.getCell(ci + 1);
        const L = colLetter(ci + 1);
        if (firstCol) { cell.value = T('الإجمالي'); firstCol = false; }
        else if (c.ratio) {
          const num = colLetter(idx[c.ratio[0]]) + totalRow, den = colLetter(idx[c.ratio[1]]) + totalRow;
          cell.value = F(`IF(${den}>0,${num}/${den},"")`, t.totals[c.key] == null ? '' : t.totals[c.key] / 100);
        } else if (c.key in t.totals && c.total === 'sum') {
          const sumRows = t.rows.reduce((s, r) => s + (Number(r[c.key]) || 0), 0);
          if (sumRows === t.totals[c.key]) cell.value = F(`SUBTOTAL(109,${L}${first}:${L}${lastRow})`, sumRows);
          else { cell.value = t.totals[c.key]; uniqueNote = true; }
        } else if (c.key in t.totals) cell.value = cellValue(c, t.totals[c.key]);
        cell.numFmt = fmtFor(c);
        cell.font = { name: FONT, size: 10, bold: true, color: { argb: C.ink } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.tint } };
        cell.border = { top: { style: 'medium', color: { argb: C.blue } }, bottom: { style: 'medium', color: { argb: C.blue } }, left: thin, right: thin };
        cell.alignment = { horizontal: ci === 0 ? 'right' : 'center', vertical: 'middle', readingOrder: RO() };
      });
      if (uniqueNote) {
        const nr = totalRow + 2; ws.mergeCells(nr, 1, nr, Math.max(ncols, 6));
        const c = ws.getCell(nr, 1); c.value = T('ملاحظة: إجمالي أعمدة (الشعب / اللجان / الجلسات) هو العدد الفريد في النطاق وليس مجموع الصفوف، لأن الشعبة أو اللجنة قد تتكرر في أكثر من صف.');
        c.font = { name: FONT, size: 8.5, italic: true, color: { argb: C.muted } }; c.alignment = { horizontal: HA(), readingOrder: RO(), wrapText: true }; ws.getRow(nr).height = 24;
      }
    }
    // عرض الأعمدة
    t.columns.forEach((c, ci) => {
      let w = Math.max(String(c.label).length + 4, c.type === 'date' ? 13 : c.type === 'pct' ? 12 : c.type === 'int' ? 12 : c.type === 'dur' ? 14 : c.type === 'time' ? 9 : 10);
      if (c.type === 'text') { const mx = t.rows.reduce((s, r) => Math.max(s, String(r[c.key] == null ? '' : r[c.key]).length), 0); w = Math.max(w, Math.min(c.wide ? 46 : 28, mx + 4)); }
      ws.getColumn(ci + 1).width = w;
    });
    // تصفية وتنسيق شرطي
    if (n) {
      ws.autoFilter = { from: { row: HDR, column: 1 }, to: { row: lastRow, column: ncols } };
      const flagCol = t.columns.find(c => c.flagRate);
      if (flagCol) {
        const L = colLetter(idx[flagCol.key]); const thr = (model.threshold || 10) / 100;
        const rates = t.rows.map(r => flagCol.ratio ? (Number(r[flagCol.ratio[1]]) > 0 ? (Number(r[flagCol.ratio[0]]) || 0) / Number(r[flagCol.ratio[1]]) : 0) : (r[flagCol.key] || 0) / 100);
        const maxRate = Math.max(thr * 2, ...rates, 0.05);
        const rng = `${colLetter(1)}${first}:${colLetter(ncols)}${lastRow}`;
        ws.addConditionalFormatting({ ref: rng, rules: [{ type: 'expression', priority: 1, formulae: [`AND(ISNUMBER($${L}${first}),$${L}${first}>=${thr})`], style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: C.flag }, fgColor: { argb: C.flag } } } }] });
        ws.addConditionalFormatting({ ref: `${L}${first}:${L}${lastRow}`, rules: [{ type: 'dataBar', priority: 2, cfvo: [{ type: 'num', value: 0 }, { type: 'num', value: maxRate }], color: { argb: 'FF9DB1E0' } }] });
      }
    }
    printSetup(ws, model, ncols, HDR);
    return ws;
  }

  function addMethodSheet(wb, model, logoId) {
    const ws = wb.addWorksheet(T('المنهجية'), { views: [{ rightToLeft: RTL(), showGridLines: false }], properties: { tabColor: { argb: C.orange } } });
    ws.getColumn(1).width = 30; ws.getColumn(2).width = 110;
    banner(ws, 6, model, T('منهجية الحساب وتعريف المؤشرات'), logoId);
    let r = 5;
    [[T('المصطلح'), T('التعريف')]].concat(model.definitions).forEach(([a, b], i) => {
      const x = ws.getCell(r, 1), y = ws.getCell(r, 2); x.value = a; y.value = b;
      const hdr = i === 0;
      [x, y].forEach((c, k) => { c.font = { name: FONT, size: 10, bold: hdr || k === 0, color: { argb: hdr ? C.white : (k === 0 ? C.indigo : C.ink) } }; c.border = border; c.alignment = { horizontal: HA(), vertical: 'middle', wrapText: true, readingOrder: RO() }; if (hdr) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.indigo } }; else if (k === 0) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.tint } }; });
      ws.getRow(r).height = hdr ? 22 : Math.max(22, Math.ceil(String(b).length / 100) * 15 + 6); r++;
    });
    printSetup(ws, model, 2, null);
  }

  /** يبني مصنف Excel ويعيد Promise<ArrayBuffer|Buffer>. opts: {ExcelJS, logo: ArrayBuffer|Buffer} */
  X.build = async function (model, opts) {
    opts = opts || {};
    OMIT_RESULTS = !!opts.omitResults;
    const ExcelJS = opts.ExcelJS || root.ExcelJS || (typeof require !== 'undefined' ? require('exceljs') : null);
    if (!ExcelJS) throw new Error(T('مكتبة ExcelJS غير محمّلة'));
    const m = model.meta || {};
    EN = model.lang === 'en';
    const wb = new ExcelJS.Workbook();
    wb.creator = m.generatedBy || ''; wb.lastModifiedBy = m.generatedBy || ''; wb.company = '';
    wb.title = model.title; wb.subject = m.scopeText || ''; wb.description = T('رقم التقرير') + ' ' + (m.reportNo || '') + ' — ' + T('بصمة البيانات') + ' ' + (m.fingerprint || '');
    wb.created = new Date(); wb.modified = new Date();
    wb.calcProperties = { fullCalcOnLoad: true };
    const logoId = opts.logo ? wb.addImage({ buffer: opts.logo, extension: 'png' }) : null;
    addSummarySheet(wb, model, logoId);
    const on = model.sectionsOn || {};
    const used = new Set([T('الملخص'), T('المنهجية')]);
    ORDER.forEach(([sec, id]) => {
      if (!on[sec]) return;
      const t = model.tables.find(x => x.id === id);
      if (t && t.rows.length) addDataSheet(wb, model, t, logoId, used);
    });
    if (on.method) addMethodSheet(wb, model, logoId);
    wb.worksheets.forEach(ws => placeLogo(wb, ws));
    return wb.xlsx.writeBuffer();
  };

  /** CSV لجدول واحد (UTF-8 مع BOM ليفتح العربي سليمًا في Excel) مع حماية من حقن الصيغ. */
  X.toCSV = function (t) {
    const safe = v => {
      let s = v == null ? '' : String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const lines = [t.columns.map(c => safe(c.label)).join(',')];
    t.rows.forEach(row => lines.push(t.columns.map(c => {
      let v = c.ratio ? S.pct(row[c.ratio[0]] || 0, row[c.ratio[1]] || 0) : row[c.key];
      if (c.ratio && !(Number(row[c.ratio[1]]) > 0)) v = null;
      if (c.type === 'pct') return v == null ? '' : String(S.round(v, 4));
      if (c.type === 'dur') return v == null ? '' : String(Math.round(v));
      return safe(v);
    }).join(',')));
    return '﻿' + lines.join('\r\n') + '\r\n';
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = X;
  else root.UTASReportXLSX = X;
})(typeof window !== 'undefined' ? window : globalThis);
