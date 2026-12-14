/* =============================================================================
 *  report-html.js — قالب التقرير المطبوع / PDF بهوية جامعة التقنية والعلوم التطبيقية
 *
 *  يأخذ نموذج التقرير من report-model.js ويبني مستند HTML (CSS مضمّن) يُعرض داخل iframe.
 *  المستند يحتوي «كتلًا» (#src) تُوزَّع على صفحات A4 حقيقية بواسطة report-paginate.js؛ فتظهر المعاينة
 *  صفحات منفصلة، وتتطابق الطباعة وزر «تنزيل PDF» معها. الطباعة تعطي PDF متجهيًا بنصوص حقيقية.
 *  لا مكتبات خارجية ولا نوافذ منبثقة. الرسوم البيانية عناصر HTML/CSS (أشرطة) لا صور.
 *
 *  الألوان من شعار الجامعة، وتم فحص تمايزها وتباينها آليًا (انظر docs/):
 *    أزرق #3959A8 · كحلي #29338E · برتقالي #E66925 · أخضر مزرق #12A090
 * ========================================================================== */
(function (root) {
  'use strict';
  const S = root.UTASStats || (typeof require !== 'undefined' ? require('./stats-engine.js') : null);
  const M = root.UTASReportModel || (typeof require !== 'undefined' ? require('./report-model.js') : null);
  const H = {};
  // نسخة CSS معكوسة للغة اليسار-لليمين (الإنجليزية): تبديل كل الخصائص الفيزيائية
  const mirror = c => c
    .replace(/direction:rtl/g, 'direction:ltr')
    .replace(/(margin|padding|border)-(left|right)/g, (m, a, b) => `${a}-${b === 'left' ? 'right' : 'left'}`)
    .replace(/border-(top|bottom)-(left|right)-radius/g, (m, a, b) => `border-${a}-${b === 'left' ? 'right' : 'left'}-radius`)
    .replace(/text-align:(left|right)/g, (m, a) => `text-align:${a === 'left' ? 'right' : 'left'}`)
    .replace(/([;{\s])(left|right):/g, (m, p0, a) => `${p0}${a === 'left' ? 'right' : 'left'}:`)
    .replace(/to left/g, 'to right')
    .replace(/border-radius:1\.1mm 0 0 1\.1mm/g, 'border-radius:0 1.1mm 1.1mm 0');

  const esc = v => String(v == null ? '' : v).replace(/[&<>"'`]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));
  const ltr = v => `<span class="ltr">${esc(v)}</span>`;
  /** يهرّب النص ثم يعزل النطاقات الرقمية (2026 - 2027 / 13/12/2026 – 17/12/2026) لتبقى بترتيبها الصحيح داخل سياق عربي. */
  const rich = v => esc(v).replace(/(\d{1,4}(?:\/\d{1,2}){0,2}\s*[-–]\s*\d{1,4}(?:\/\d{1,2}){0,2}(?:\/\d{2,4})?)/g, '<span class="ltr">$1</span>');

  // ترويسة الصفحة تبقى بتخطيطها العربي في الإنجليزية: الشعار على اليمين ورقم التقرير على اليسار (النصوص نفسها من اليسار إلى اليمين)
  const EN_HEAD_CSS = `
.run-head{direction:rtl}
.run-head:after{right:0;left:auto}
.run-head .rt{direction:ltr}
.run-head .rn{text-align:left;direction:ltr;justify-self:end}`;

  H.BRAND = { blue: '#3959A8', indigo: '#29338E', orange: '#E66925', orangeBrand: '#F68921', teal: '#12A090' };

  // ------------------------------------------------------------------ CSS
  function css(base, orientation) {
    const land = orientation === 'landscape';
    const PW = land ? 297 : 210, PH = (land ? 210 : 297) - 0.4;   // أقل بقليل من A4 كي لا تنزلق صفحة فارغة عند الطباعة
    return `
@font-face{font-family:DINNextArabic;src:url('${base}assets/fonts/DINNextLTArabic-Regular-3.ttf') format('truetype');font-weight:400}
@font-face{font-family:DINNextArabic;src:url('${base}assets/fonts/DINNextLTArabic-Medium-4.ttf') format('truetype');font-weight:500}
@font-face{font-family:DINNextArabic;src:url('${base}assets/fonts/DINNextLTArabic-Bold.ttf') format('truetype');font-weight:700}
@font-face{font-family:DINNextArabic;src:url('${base}assets/fonts/DINNEXTLTARABIC-LIGHT-2-2.ttf') format('truetype');font-weight:300}
:root{--blue:#3959A8;--indigo:#29338E;--orange:#E66925;--orange-brand:#F68921;--teal:#12A090;--ink:#1B2433;--muted:#5B6472;--line:#D9DFEA;--grid:#E6EAF2;--zebra:#F5F7FC;--tint:#EEF2FB;--flag:#FFF2E8}
*{box-sizing:border-box}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font-family:DINNextArabic,"DIN Next LT Arabic","Segoe UI",Tahoma,Arial,sans-serif;color:var(--ink);font-size:9.5pt;line-height:1.55;direction:rtl;background:#E9EDF3;font-variant-numeric:lining-nums}
.ltr{direction:ltr;unicode-bidi:isolate;display:inline-block}
.pages{display:flex;flex-direction:column;align-items:center;gap:8mm;padding:8mm 0;transform-origin:top center}
.page{position:relative;flex:none;width:${PW}mm;height:${PH}mm;background:#fff;box-shadow:0 6px 28px rgba(20,30,60,.18);display:flex;flex-direction:column;padding:9mm 11mm 7mm;overflow:hidden}
.page-head{flex:none;margin-bottom:4mm}
.page-body{flex:1 1 auto;min-height:0;overflow:hidden;display:flow-root}
.page-foot{flex:none;margin-top:2mm}
.page-body>.blk:first-child>h2:first-child{margin-top:0}
.blk{break-inside:avoid}
.cont-cap{margin:0 0 2.2mm;padding:1.2mm 3mm;background:var(--tint);color:var(--indigo);font-weight:700;font-size:9pt;border-radius:1mm;border-right:1.2mm solid var(--orange-brand)}
#src{display:block}
.run-head{display:grid;grid-template-columns:${land ? '34mm' : '30mm'} 1fr ${land ? '34mm' : '30mm'};align-items:center;gap:4mm;padding-bottom:2.6mm;border-bottom:1.2mm solid var(--blue);position:relative}
.run-head:after{content:"";position:absolute;right:0;bottom:-1.2mm;width:22mm;height:1.2mm;background:var(--orange-brand)}
.run-head img{height:13mm;display:block;justify-self:start}
.run-head .rt{text-align:center;color:var(--indigo);line-height:1.3}
.run-head .rt1{display:block;font-weight:700;font-size:11.5pt}
.run-head .rt2{display:block;font-weight:500;font-size:9.5pt;color:var(--muted);margin-top:.4mm}
.run-head .rn{text-align:left;direction:ltr;font-size:7.5pt;color:var(--muted);line-height:1.5;justify-self:end}
.run-foot{display:grid;grid-template-columns:1fr auto 1fr;gap:4mm;padding-top:2mm;border-top:.3mm solid var(--line);font-size:7.5pt;color:var(--muted);align-items:center}
.run-foot .pn{text-align:center;font-weight:500}
.run-foot span:last-child{text-align:left;direction:ltr}
.title-block{margin:2mm 0 4mm}
h1{margin:1mm 0 1.5mm;font-size:${land ? '22pt' : '20pt'};line-height:1.25;color:var(--indigo);font-weight:700}
.sub{margin:0;color:var(--muted);font-size:10.5pt;font-weight:500}
.meta{display:grid;grid-template-columns:repeat(3,1fr);gap:0;margin:4mm 0 5mm;border:.3mm solid var(--line);border-radius:2mm;overflow:hidden}
.meta div{padding:2mm 3mm;border-left:.3mm solid var(--line);border-bottom:.3mm solid var(--line);min-width:0}
.meta dt{font-size:7.5pt;color:var(--muted);margin:0}
.meta dd{margin:0;font-weight:500;font-size:9pt;overflow-wrap:anywhere}
h2{margin:5mm 0 2.2mm;font-size:12.5pt;color:var(--indigo);font-weight:700;display:flex;align-items:center;gap:2.5mm;break-after:avoid}
h2:before{content:"";width:1.6mm;height:5mm;background:var(--orange-brand);border-radius:.6mm;display:inline-block}
.note{margin:-1mm 0 2.5mm;color:var(--muted);font-size:8.5pt;break-after:avoid}
.kpis{display:grid;grid-template-columns:repeat(${land ? 6 : 3},1fr);gap:2.5mm;break-inside:avoid}
.kpi{border:.3mm solid var(--line);border-radius:2mm;padding:3mm 3.5mm;background:#fff;min-width:0}
.kpi .l{font-size:8pt;color:var(--muted);font-weight:500}
.kpi .v{font-size:${land ? '17pt' : '19pt'};font-weight:700;color:var(--indigo);line-height:1.2;margin:.5mm 0;font-variant-numeric:proportional-nums}
.kpi .s{font-size:7.5pt;color:var(--muted)}
.kpi.hero{background:var(--indigo);border-color:var(--indigo)}
.kpi.hero .l,.kpi.hero .s{color:#DCE3F7}.kpi.hero .v{color:#fff}
.kpi.hero.flag{border-bottom:1.4mm solid var(--orange-brand)}
.summary-text{margin:3.5mm 0 0;padding:0;list-style:none;display:grid;gap:1.6mm}
.summary-text li{position:relative;padding-right:5mm}
.summary-text li:before{content:"";position:absolute;right:0;top:2.4mm;width:1.8mm;height:1.8mm;background:var(--blue);border-radius:50%}
.charts{display:grid;grid-template-columns:1fr 1fr;gap:4mm 5mm;align-items:start}
figure.chart{margin:0;break-inside:avoid;border:.3mm solid var(--line);border-radius:2mm;padding:2.5mm 3mm 2mm}
figure.chart figcaption{display:flex;flex-direction:column;margin-bottom:2mm}
figure.chart figcaption b{font-size:10pt;color:var(--indigo)}
figure.chart figcaption span{font-size:7.8pt;color:var(--muted)}
.keys{display:flex;gap:4mm;flex-wrap:wrap;font-size:7.5pt;color:var(--muted);margin-top:1.5mm}
.keys i{display:inline-block;width:3mm;height:3mm;border-radius:.6mm;vertical-align:-.5mm;margin-left:1.2mm}
.keys i.ref{height:0;border-top:.5mm dashed var(--muted);width:5mm;border-radius:0;vertical-align:.8mm}
.hb{display:grid;grid-template-columns:${land ? '30mm' : '27mm'} 1fr}
.hb .lab{font-size:7.8pt;padding:.6mm 0 .6mm 1.5mm;display:flex;align-items:center;gap:1.5mm;min-height:5.8mm;line-height:1.2}
.hb .lab em{font-style:normal;font-size:7pt;font-weight:700;color:var(--ink);background:var(--flag);border:.25mm solid var(--orange);border-radius:1mm;padding:0 1.2mm;white-space:nowrap}
.hb .trk{position:relative;min-height:5.8mm;background-image:linear-gradient(to left,var(--grid) .25mm,transparent .25mm);background-size:25% 100%;background-repeat:repeat-x;border-right:.3mm solid #9AA4B6}
.hb .fill{position:absolute;right:0;top:1.2mm;height:3.4mm;background:var(--blue);border-radius:1.1mm 0 0 1.1mm}
.hb .fill.o{background:var(--orange)}
.hb .val{position:absolute;top:50%;transform:translateY(-50%);font-size:7.6pt;font-weight:700;color:var(--ink);white-space:nowrap;direction:ltr;margin-right:0}
.hb .ref{position:absolute;top:0;bottom:0;border-right:.5mm dashed var(--muted);z-index:2}
.hb .axis{grid-column:2;display:flex;justify-content:space-between;font-size:7pt;color:var(--muted);padding-top:.8mm;direction:rtl}
.split{display:flex;gap:.6mm;height:8mm;margin:1mm 0 2mm}
.split div{display:flex;align-items:center;justify-content:center;font-weight:700;font-size:9pt;border-radius:1.2mm;min-width:0;overflow:hidden;white-space:nowrap}
.split .blue{background:var(--blue);color:#fff}.split .orange{background:var(--orange);color:#191919}
.legend{display:flex;gap:6mm;flex-wrap:wrap;font-size:8pt}
.legend i{display:inline-block;width:3mm;height:3mm;border-radius:50%;margin-left:1.5mm;vertical-align:-.4mm}
table.dt{width:100%;border-collapse:collapse;font-size:${land ? '8.3pt' : '8pt'};margin-bottom:2mm}
table.dt thead{display:table-header-group}
table.dt th{background:var(--indigo);color:#fff;font-weight:700;padding:1.8mm 1.8mm;text-align:center;border-left:.25mm solid rgba(255,255,255,.28);line-height:1.3;vertical-align:middle}
table.dt th:first-child{border-top-right-radius:1.5mm}table.dt th:last-child{border-top-left-radius:1.5mm;border-left:0}
table.dt td{padding:1.3mm 1.8mm;border-bottom:.25mm solid var(--grid);vertical-align:middle;line-height:1.35}
table.dt td.c{text-align:center;font-variant-numeric:tabular-nums}
table.dt td.r{text-align:right}
table.dt td.w{width:30%}
table.dt td .ltr{white-space:nowrap}
table.dt tbody tr:nth-child(even) td{background:var(--zebra)}
table.dt tr{break-inside:avoid}
table.dt tr.flag td{background:var(--flag)}
table.dt td .tag{font-size:7pt;font-weight:700;border:.25mm solid var(--orange);border-radius:1mm;padding:0 1.4mm;background:#fff}
table.dt tr.total td{font-weight:700;background:var(--tint);border-top:.5mm solid var(--blue);border-bottom:.5mm solid var(--blue)}
.empty{color:var(--muted);font-size:9pt;padding:3mm;border:.3mm dashed var(--line);border-radius:2mm}
.quality{list-style:none;margin:0;padding:0;display:grid;gap:1.5mm}
.quality li{padding:2mm 3mm;border:.3mm solid var(--line);border-right:1.2mm solid var(--blue);border-radius:1.5mm;break-inside:avoid}
.quality li.error{border-right-color:var(--orange);background:var(--flag)}
.quality li b{margin-left:1.5mm}
table.defs-t{width:100%;border-collapse:collapse;font-size:8.3pt;border:.3mm solid var(--line)}
table.defs-t th{width:34mm;text-align:right;background:var(--tint);color:var(--indigo);font-weight:700;padding:1.6mm 3mm;border-bottom:.25mm solid var(--grid);vertical-align:top}
table.defs-t td{padding:1.6mm 3mm;border-bottom:.25mm solid var(--grid)}
table.defs-t tr{break-inside:avoid}
.sign{display:grid;grid-template-columns:repeat(3,1fr);gap:6mm;margin-top:7mm;break-inside:avoid}
.sign .box{border:.3mm solid var(--line);border-radius:2mm;padding:2.5mm 4mm;min-height:27mm;display:flex;flex-direction:column}
.sign .role{font-size:8pt;color:var(--muted)}
.sign .nm{font-weight:700;color:var(--indigo);margin-top:1mm;min-height:5mm}
.sign .tt{font-size:8.3pt;color:var(--muted);min-height:4.5mm}
.sign .ln{margin-top:auto;border-top:.3mm solid var(--ink);padding-top:1mm;font-size:7.5pt;color:var(--muted);display:flex;justify-content:space-between}
.stamp{position:absolute}
.capturing .page{box-shadow:none}
@page{size:A4 ${land ? 'landscape' : 'portrait'};margin:0}
@media print{
  body{background:#fff}
  .pages{display:block;padding:0;gap:0;transform:none!important;width:auto!important;height:auto!important}
  .page{box-shadow:none;margin:0;break-after:page;page-break-after:always}
  .page:last-child{break-after:auto;page-break-after:auto}
}
`;
  }

  // ------------------------------------------------------------------ مكوّنات
  function cell(c, v, row) {
    if (c.type === 'int') return v == null || v === '' ? '—' : S.fmtInt(v);
    if (c.type === 'pct') return S.fmtPct(v, 2);
    if (c.type === 'date') return v ? ltr(S.fmtDate(v)) : '';
    if (c.type === 'dur') return S.fmtDuration(v);
    if (c.type === 'time') return v ? ltr(v) : '';
    const t = v == null ? '' : String(v);
    return c.ltr ? (t ? ltr(t) : '') : esc(t);
  }

  function renderTable(t) {
    const head = t.columns.map(c => `<th>${esc(c.label)}</th>`).join('');
    const body = t.rows.map(r => {
      const flag = t.rowFlag && t.rowFlag(r);
      const tds = t.columns.map(c => {
        let v = c.ratio ? S.pct(r[c.ratio[0]] || 0, r[c.ratio[1]] || 0) : r[c.key];
        if (c.ratio && c.type === 'pct' && r[c.key] != null && !('ratioOverride' in c)) v = (r[c.ratio[1]] > 0) ? v : null;
        const cls = c.wide ? 'r w' : (c.align === 'center' ? 'c' : 'r');
        let inner = cell(c, v, r);
        if (c.key === 'flag' && v) inner = `<span class="tag">▲ ${esc(v)}</span>`;
        return `<td class="${cls}">${inner}</td>`;
      }).join('');
      return `<tr${flag ? ' class="flag"' : ''}>${tds}</tr>`;
    }).join('');
    let total = '';
    if (t.totals) {
      let first = true;
      total = '<tr class="total">' + t.columns.map(c => {
        if (first) { first = false; return `<td class="r">الإجمالي</td>`; }
        if (!(c.key in t.totals)) return '<td></td>';
        return `<td class="${c.align === 'center' ? 'c' : 'r'}">${cell(c, t.totals[c.key], null)}</td>`;
      }).join('') + '</tr>';
    }
    const bodyKwn = total ? body.replace(/<tr(?![\s\S]*<tr)/, m0 => m0 + ' data-kwn') : body;   // آخر صف بيانات لا يُفصل عن صف الإجمالي
    return `<table class="dt"><thead><tr>${head}</tr></thead><tbody>${bodyKwn}${total}</tbody></table>`;
  }

  /** يختار خطوة محور نظيفة بحيث تكون القيم القصوى مضاعفًا لها ولا يزيد عدد الفواصل على 6. */
  function niceScale(need) {
    const steps = [1, 2, 2.5, 5, 10, 20, 25, 50];
    for (const st of steps) { const k = Math.ceil(need / st); if (k <= 6 && k >= 3) return { step: st, k }; if (k < 3 && st === 1) return { step: st, k: 3 }; }
    return { step: 25, k: 4 };
  }

  function renderHBar(ch) {
    if (!ch.rows.length) return '';
    const SIDE = (root.UTASI18N && root.UTASI18N.lang() === 'en') ? 'left' : 'right';   // جهة بداية الأشرطة (تتبدّل في الإنجليزية)
    const vals = ch.rows.map(r => r.value).filter(v => v != null);
    const maxVal = vals.length ? Math.max.apply(null, vals) : 0;
    const need = Math.max(ch.ref ? ch.ref.value * 1.15 : 0, maxVal * 1.22, 3);
    const sc = niceScale(need), max = sc.step * sc.k;
    const anyFlag = ch.rows.some(r => r.flagged);
    let rows = '';
    ch.rows.forEach(r => {
      const w = r.value == null ? 0 : Math.max(0, Math.min(100, (r.value / max) * 100));
      const refLine = ch.ref && ch.ref.value <= max ? `<i class="ref" style="${SIDE}:${(ch.ref.value / max) * 100}%"></i>` : '';
      const bar = r.value == null ? `<span class="val" style="${SIDE}:2mm;color:#5B6472">—</span>`
        : `<div class="fill${r.flagged ? ' o' : ''}" style="width:${w}%"></div><span class="val" style="${SIDE}:calc(${w}% + 1.6mm)">${r.flagged ? '▲ ' : ''}${esc(r.valueText)}</span>`;
      rows += `<div class="lab"><span>${r.ltr ? ltr(r.label) : esc(r.label)}</span></div><div class="trk" style="background-size:${100 / sc.k}% 100%">${refLine}${bar}</div>`;
    });
    const ticks = Array.from({ length: sc.k + 1 }, (_, i) => `<span>${esc(String(+(sc.step * i).toFixed(1)))}%</span>`).join('');
    const keys = (ch.ref ? `<span><i class="ref"></i>${esc(ch.ref.label)}</span>` : '') + (anyFlag ? `<span><i style="background:var(--blue)"></i>ضمن الحد</span><span><i style="background:var(--orange)"></i>▲ أعلى من الحد</span>` : '');
    return `<figure class="chart"><figcaption><b>${esc(ch.title)}</b><span>${esc(ch.subtitle || '')}</span></figcaption><div class="hb">${rows}<div class="axis">${ticks}</div></div>${keys ? `<div class="keys">${keys}</div>` : ''}</figure>`;
  }

  function renderSplit(ch) {
    const total = ch.parts.reduce((s, p) => s + p.value, 0);
    if (total <= 0) return '';
    const segs = ch.parts.filter(p => p.value > 0).map(p => {
      const share = (p.value / total) * 100;
      return `<div class="${p.tone}" style="flex:${p.value} 1 0">${share >= 9 ? S.fmtPct(share, 1) : ''}</div>`;
    }).join('');
    const legend = ch.parts.map(p => `<span><i style="background:${p.tone === 'orange' ? 'var(--orange)' : 'var(--blue)'}"></i>${esc(p.label)}: <b>${S.fmtInt(p.value)}</b> (${S.fmtPct((p.value / total) * 100, 2)})</span>`).join('');
    return `<figure class="chart"><figcaption><b>${esc(ch.title)}</b><span>${esc(ch.subtitle || '')}</span></figcaption><div class="split" role="img" aria-label="${esc(ch.title)}">${segs}</div><div class="legend">${legend}</div></figure>`;
  }

  H.renderTable = renderTable;
  H.renderChart = ch => ch.kind === 'split' ? renderSplit(ch) : renderHBar(ch);
  H.esc = esc;

  // ------------------------------------------------------------------ التجميع
  const nameHtml = v => /@/.test(String(v || '')) ? ltr(v) : esc(v || '—');

  /** كتلة جدول قابلة للتجزئة: العنوان + الجدول، والصفوف هي الوحدات (يُكرَّر رأس الجدول في كل صفحة). */
  function tableBlock(t) {
    const html = renderTable(t);
    // الجداول الصغيرة (حتى 8 صفوف) لا تُجزَّأ: تنتقل كاملة إلى الصفحة التالية إن لم تتسع
    const split = t.rows.length > 8 ? ' data-split="tbody" data-min="3"' : '';
    return `<section class="blk"${split} data-title="${esc(t.title)}"><h2 data-head>${esc(t.title)}</h2>${t.note ? `<p class="note" data-head>${esc(t.note)}</p>` : ''}${html}</section>`;
  }
  function emptyBlock(label, text) {
    return `<section class="blk"><h2>${esc(label)}</h2><div class="empty">${esc(text)}</div></section>`;
  }

  H.render = function (model, opts) {
    opts = opts || {};
    const base = opts.base || '';
    const on = model.sectionsOn || {};
    const m = model.meta || {};
    const orientation = model.orientation || 'portrait';
    const logo = `${base}assets/logo.png`;
    const COMMITTEE = 'لجنة دعم ومراقبة الامتحانات';
    const en = model.lang === 'en';

    // ترويسة كل صفحة: الشعار + (لجنة دعم ومراقبة الامتحانات / عنوان التقرير) في الوسط + رقم التقرير. بلا اسم كلية أو جامعة.
    const head = `<header class="run-head"><img src="${esc(logo)}" alt="الشعار"><div class="rt"><span class="rt1">${esc(COMMITTEE)}</span><span class="rt2">${esc(model.title)}</span></div><div class="rn">${esc(m.reportNo || '')}<br>${esc(m.generatedAt || '')}</div></header>`;
    const foot = `<footer class="run-foot"><span>${esc(model.title)}</span><span class="pn"></span><span>${esc(m.reportNo || '')}</span></footer>`;

    const blocks = [];
    blocks.push(`<section class="blk"><div class="title-block"><h1>${esc(model.title)}</h1><p class="sub">${rich(m.term || '')}</p></div>
      <dl class="meta">
        <div><dt>رقم التقرير</dt><dd>${ltr(m.reportNo || '—')}</dd></div>
        <div><dt>تاريخ ووقت الإصدار</dt><dd>${esc(m.generatedAt || '')}</dd></div>
        <div><dt>أُعدّ بواسطة</dt><dd>${nameHtml(m.generatedBy)}</dd></div>
        <div style="grid-column:1/-1"><dt>نطاق التقرير</dt><dd>${rich(m.scopeText || '')}</dd></div>
        <div><dt>آخر تحديث لجدول الامتحانات</dt><dd>${esc(m.lastUpdate || '—')}</dd></div>
        ${model.absenceOn === false ? '' : `<div><dt>مهلة تسجيل الغياب بعد بداية الاختبار</dt><dd>${esc(m.attendanceMinutes || '')} دقيقة</dd></div>`}
        <div><dt>بصمة البيانات</dt><dd>${ltr(m.fingerprint || '—')}</dd></div>
      </dl></section>`);

    if (on.summary) {
      blocks.push(`<section class="blk"><h2>الملخص التنفيذي</h2><div class="kpis">${model.kpis.map(k => `<div class="kpi${k.hero ? ' hero' : ''}${k.flag ? ' flag' : ''}"><div class="l">${esc(k.label)}</div><div class="v">${esc(k.value)}</div><div class="s">${esc(k.sub)}</div></div>`).join('')}</div></section>`);
      blocks.push(`<section class="blk" data-split="ul" data-min="2" data-title="الملخص التنفيذي"><ul class="summary-text">${model.summaryText.map(t => `<li>${rich(t)}</li>`).join('')}</ul></section>`);
    }
    if (on.charts) {
      const cs = model.charts.map(ch => ch.kind === 'split' ? renderSplit(ch) : renderHBar(ch)).filter(Boolean);
      if (cs.length) blocks.push(`<section class="blk" data-split=".charts" data-min="2" data-title="الرسوم البيانية"><h2 data-head>الرسوم البيانية</h2><div class="charts">${cs.join('')}</div></section>`);
    }

    ['byDay', 'byDayPeriod', 'byPeriod', 'byHall', 'byCourse', 'examsCompleted', 'examsRunning', 'examsUpcoming', 'schedule', 'absenceDetails', 'missing', 'support', 'early', 'committeeNotes'].forEach(key => {
      if (!on[key]) return;
      const tabs = M.tablesFor(model, key);
      if (!tabs.length) {
        blocks.push(emptyBlock(M.SECTION_LABELS[key] || key, key === 'committeeNotes' ? 'لم تُسجَّل ملاحظات للجنة دعم ومراقبة الامتحانات ضمن نطاق التقرير الحالي.' : 'لا توجد بيانات ضمن نطاق التقرير الحالي.'));
        return;
      }
      tabs.forEach(t => blocks.push(tableBlock(t)));
    });

    if (on.notes) {
      if (model.notes.length) blocks.push(`<section class="blk" data-split="ul" data-min="1" data-title="ملاحظات جودة البيانات"><h2 data-head>ملاحظات جودة البيانات</h2><ul class="quality">${model.notes.map(n => `<li class="${esc(n.level)}"><b>${n.level === 'error' ? '✖ تعارض' : '▲ تنبيه'}</b>${esc(n.text)}</li>`).join('')}</ul></section>`);
      else blocks.push(emptyBlock('ملاحظات جودة البيانات', 'لم تُرصد ملاحظات: الأعداد متسقة ولا توجد تعارضات في الجدولة.'));
    }
    if (on.method) {
      blocks.push(`<section class="blk" data-split="tbody" data-min="2" data-title="منهجية الحساب"><h2 data-head>منهجية الحساب</h2><table class="defs-t"><tbody>${model.definitions.map(([a, b]) => `<tr><th>${esc(a)}</th><td>${esc(b)}</td></tr>`).join('')}</tbody></table></section>`);
    }

    // الموقّعون: تحدّدهم إعدادات التقرير (أعدّه / راجعه / اعتمده)؛ الاسم فقط، والمسمّى الوظيفي إن فُعِّل إظهاره
    const sign = Array.isArray(m.signers) ? m.signers : [];
    if (sign.length) blocks.push(`<section class="blk"><div class="sign">${sign.map(x => `<div class="box"><div class="role">${esc(x.role)}</div><div class="nm">${x.name ? nameHtml(x.name) : ''}</div><div class="tt">${esc(x.title || '')}</div><div class="ln"><span>التوقيع</span><span>التاريخ</span></div></div>`).join('')}</div></section>`);

    let doc = `<!doctype html><html lang="${en ? 'en' : 'ar'}" dir="${en ? 'ltr' : 'rtl'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(model.title)} — ${esc(m.reportNo || '')}</title><style>${en ? mirror(css(base, orientation)) + EN_HEAD_CSS : css(base, orientation)}</style></head><body class="${esc(orientation)}"><div id="tplHead" hidden>${head}</div><div id="tplFoot" hidden>${foot}</div><div id="src">${blocks.join('')}</div><div id="pages" class="pages"></div></body></html>`;
    if (en && root.UTASI18N) doc = root.UTASI18N.html(doc);
    return doc;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = H;
  else root.UTASReportHTML = H;
})(typeof window !== 'undefined' ? window : globalThis);
