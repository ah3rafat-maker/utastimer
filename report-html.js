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
    .replace(/border-radius:1\.2mm 1\.2mm 1\.2mm 6mm/g, 'border-radius:1.2mm 1.2mm 6mm 1.2mm').replace(/border-radius:\.8mm \.8mm \.8mm 3\.4mm/g, 'border-radius:.8mm .8mm 3.4mm .8mm');

  const esc = v => String(v == null ? '' : v).replace(/[&<>"'`]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));
  const ltr = v => `<span class="ltr">${esc(v)}</span>`;
  /** يهرّب النص ثم يعزل النطاقات الرقمية (2026 - 2027 / 13/12/2026 – 17/12/2026) لتبقى بترتيبها الصحيح داخل سياق عربي. */
  const rich = v => esc(v).replace(/(\d{1,4}(?:\/\d{1,2}){0,2}\s*[-–]\s*\d{1,4}(?:\/\d{1,2}){0,2}(?:\/\d{2,4})?)/g, '<span class="ltr">$1</span>');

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
:root{--blue:#3959A8;--indigo:#29338E;--orange:#E66925;--orange-brand:#F68921;--ink:#1B2433;--muted:#5B6472;--line:#DDE2EC;--grid:#E9EDF4;--zebra:#F7F9FC;--tint:#F1F4FA;--flag:#FFF3E8}
*{box-sizing:border-box}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font-family:DINNextArabic,"DIN Next LT Arabic","Segoe UI",Tahoma,Arial,sans-serif;color:var(--ink);font-size:10pt;line-height:1.6;direction:rtl;background:#E9EDF3;font-variant-numeric:lining-nums}
a{color:inherit;text-decoration:none}
.ltr{direction:ltr;unicode-bidi:isolate;display:inline-block}
.pages{display:flex;flex-direction:column;align-items:center;gap:8mm;padding:8mm 0;transform-origin:top center}
.page{position:relative;flex:none;width:${PW}mm;height:${PH}mm;background:#fff;box-shadow:0 6px 28px rgba(20,30,60,.18);display:flex;flex-direction:column;padding:9mm 14mm 7mm;overflow:hidden}
.page.full{padding:0}
.page-head{flex:none;margin-bottom:5mm}
.page-body{flex:1 1 auto;min-height:0;overflow:hidden;display:flow-root}
.page-foot{flex:none;margin-top:3mm}
.blk{break-inside:avoid;margin-bottom:5mm}
.blk:last-child{margin-bottom:0}
.run-head{display:flex;align-items:center;justify-content:space-between;padding-bottom:3mm;border-bottom:.3mm solid var(--line)}
.run-head img{height:10.5mm;display:block}
.run-head .rt{color:var(--blue);font-weight:500;font-size:9.5pt}
.run-foot{display:flex;justify-content:space-between;align-items:center;padding-top:2.4mm;border-top:.3mm solid var(--line);font-size:8.5pt;color:var(--muted)}
.run-foot .pn{color:var(--indigo);font-weight:700}
/* عنوان القسم: رقم داخل شكل مستوحى من انحناءة الشعار */
.sec{display:flex;align-items:center;gap:4mm;margin:0 0 4mm}
.sec .no{position:relative;flex:none;width:12.5mm;height:12.5mm;background:var(--indigo);color:#fff;font-weight:700;font-size:16pt;line-height:12.5mm;text-align:center;border-radius:1.2mm 1.2mm 1.2mm 6mm}
.sec .no i{position:absolute;left:-2.4mm;top:0;width:1.4mm;height:12.5mm;background:var(--orange-brand);border-radius:.7mm}
.sec h2{margin:0 1.5mm 0 0;font-size:17pt;line-height:1.25;color:var(--indigo);font-weight:700}
.sec.plain{gap:2.6mm}.sec.plain i{flex:none;width:1.4mm;height:8mm;background:var(--orange-brand);border-radius:.7mm}
.sec .ln{flex:1;height:.35mm;background:var(--line)}
h3{margin:0 0 2.2mm;font-size:11.5pt;line-height:1.35;color:var(--blue);font-weight:700}
.note{margin:-1.4mm 0 2.4mm;color:var(--muted);font-size:8.8pt}
.cont-cap{margin:0 0 2.4mm;color:var(--blue);font-weight:700;font-size:10pt}
.lead{margin:0;padding:3.6mm 5mm;background:var(--tint);border-right:1mm solid var(--orange-brand);border-radius:1.2mm;font-size:10.5pt;line-height:1.75}
.lead b{color:var(--indigo)}
/* المؤشرات */
.hero{display:grid;grid-template-columns:1.25fr 1fr 1fr;gap:4mm}
.hero>div{border:.3mm solid var(--line);border-radius:2.4mm;padding:4mm;text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center}
.hero .big{background:var(--indigo);border-color:var(--indigo);color:#fff}
.hero .big .v{font-size:38pt;font-weight:700;line-height:1.1}
.hero .big .l{font-size:12pt;font-weight:500}
.hero .big .s{font-size:9pt;color:#DDE3F6}
.ring{position:relative;width:29mm;height:29mm}
.ring svg{display:block;width:29mm;height:29mm}
.ring b{position:absolute;left:0;right:0;top:0;line-height:29mm;font-size:14pt;color:var(--ink);direction:ltr}
.hero .l{font-weight:700;color:var(--indigo);font-size:10.5pt;margin-top:1.5mm}
.hero .s{font-size:8.6pt;color:var(--muted)}
.hero .big .l{color:#fff;margin-top:0}.hero .big .s{color:#DDE3F6}
.kpis{display:grid;grid-template-columns:repeat(6,1fr);gap:4mm;margin-top:4mm}
.kpi{grid-column:span ${land ? 1 : 2};display:flex;align-items:center;gap:3.4mm;border:.3mm solid var(--line);border-top:.9mm solid var(--blue);border-radius:2mm;padding:3mm 3.6mm}
.kpi.s3{grid-column:span 3}.kpi.s6{grid-column:span 6}
.kpi.o{border-top-color:var(--orange-brand)}
.kpi .ic{flex:none;width:10mm;height:10mm;border-radius:50%;background:var(--tint);color:var(--blue);display:flex;align-items:center;justify-content:center}
.kpi.o .ic{background:var(--flag);color:var(--orange)}
.kpi .ic svg{width:5.6mm;height:5.6mm;display:block}
.kpi .v{font-size:18pt;font-weight:700;color:var(--indigo);line-height:1.1}
.kpi .l{font-size:9.2pt;font-weight:700}
.kpi .s{font-size:8pt;color:var(--muted);line-height:1.4}
.summary-text{margin:0;padding:0;list-style:none;display:grid;gap:1.7mm;font-size:10pt}
.summary-text li{position:relative;padding-right:5mm}
.summary-text li i{position:absolute;right:.3mm;top:2.5mm;width:1.9mm;height:1.9mm;background:var(--orange-brand);transform:rotate(45deg)}
/* الرسوم */
.charts{display:grid;gap:4mm}
.crow{display:grid;gap:4mm;align-items:stretch}
figure.chart{margin:0;border:.3mm solid var(--line);border-radius:2.4mm;padding:3.4mm 4mm 3mm;break-inside:avoid}
figure.chart figcaption{display:flex;flex-direction:column;margin-bottom:2.4mm}
figure.chart figcaption b{font-size:11pt;color:var(--indigo);line-height:1.35}
figure.chart figcaption span{font-size:8.4pt;color:var(--muted)}
.keys{display:flex;gap:5mm;flex-wrap:wrap;font-size:8.2pt;color:var(--muted);margin-top:2mm}
.keys i{display:inline-block;width:3mm;height:3mm;border-radius:.6mm;vertical-align:-.4mm;margin-left:1.4mm}
.keys i.ref{height:0;border-top:.5mm dashed var(--muted);width:6mm;border-radius:0;vertical-align:.9mm}
.cols{position:relative;display:flex;align-items:flex-end;gap:3mm;height:40mm;border-bottom:.4mm solid #9AA4B6}
.cols .c{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%}
.cols .c b{position:relative;z-index:1;background:#fff;padding:0 1mm;font-size:9.5pt;line-height:1.3;direction:ltr}
.cols .c i{display:block;width:62%;max-width:17mm;background:var(--blue);border-radius:1.1mm 1.1mm 0 0}
.cols .c.f i{background:var(--orange)}
.cols .th{position:absolute;left:0;right:0;border-top:.45mm dashed var(--muted)}
.colsx{display:flex;gap:3mm;padding-top:1.4mm;font-size:8.6pt;line-height:1.35;text-align:center}
.colsx div{flex:1}.colsx b{display:block}.colsx span{color:var(--muted)}
.hb{display:grid;grid-template-columns:auto 1fr;column-gap:3mm}
.hb .lab{font-size:9pt;display:flex;align-items:center;min-height:6.4mm;white-space:nowrap}
.hb .trk{position:relative;min-height:6.4mm}
.hb .trk:before{content:"";position:absolute;left:0;right:0;top:1.4mm;height:3.6mm;background:var(--grid);border-radius:.8mm}
.hb .fill{position:absolute;right:0;top:1.4mm;height:3.6mm;background:var(--blue);border-radius:.8mm}
.hb .fill.o{background:var(--orange)}
.hb .val{position:absolute;top:50%;transform:translateY(-50%);font-size:8.6pt;font-weight:700;white-space:nowrap;direction:ltr;background:#fff;padding:0 .8mm;line-height:1.1}
.hb .ref{position:absolute;top:0;bottom:0;border-right:.45mm dashed var(--muted)}
.split{display:flex;gap:.6mm;height:9mm;margin:1mm 0 2.4mm}
.split div{display:flex;align-items:center;justify-content:center;font-weight:700;font-size:9.5pt;border-radius:1mm;min-width:0;overflow:hidden;white-space:nowrap}
.split .blue{background:var(--blue);color:#fff}.split .orange{background:var(--orange-brand);color:#191919}
.legend{display:flex;gap:7mm;flex-wrap:wrap;font-size:9pt}
.legend i{display:inline-block;width:3mm;height:3mm;border-radius:.6mm;margin-left:1.6mm;vertical-align:-.3mm}
/* الجداول */
table.dt{width:100%;border-collapse:collapse;font-size:8.8pt}
table.dt th{background:var(--indigo);color:#fff;font-weight:700;padding:1.9mm 1.6mm;text-align:center;line-height:1.3;vertical-align:middle}
table.dt td{padding:calc(1.45mm - var(--k,0)*.11mm) 1.6mm;border-bottom:.25mm solid var(--line);vertical-align:middle;line-height:1.35}
table.dt.many td,table.dt.many th{padding-left:1mm;padding-right:1mm;font-size:8.5pt}
table.dt td.c{text-align:center;font-variant-numeric:tabular-nums}
table.dt td.r,table.dt th.r{text-align:right}
table.dt td.w{width:34%;min-width:38mm}
table.dt td .ltr{white-space:nowrap}
table.dt tbody tr:nth-child(even) td{background:var(--zebra)}
table.dt tr.flag td{background:var(--flag)!important}
table.dt td .tag{font-size:7.6pt;font-weight:700;border:.25mm solid var(--orange);border-radius:1mm;padding:0 1.4mm;background:#fff;white-space:nowrap}
table.dt tr.total td{font-weight:700;color:var(--indigo);background:var(--tint)!important;border-top:.5mm solid var(--indigo);border-bottom:0}
.empty{color:var(--muted);font-size:9.5pt;padding:3mm 4mm;background:var(--zebra);border-radius:1.5mm}
.quality{list-style:none;margin:0;padding:0;display:grid;gap:1.6mm}
.quality li{padding:2.2mm 4mm;background:var(--zebra);border-right:.9mm solid var(--blue);border-radius:1.2mm}
.quality li.error{border-right-color:var(--orange);background:var(--flag)}
.quality li b{margin-left:1.5mm}
table.defs-t{width:100%;border-collapse:collapse;font-size:9.2pt}
table.defs-t th{width:40mm;text-align:right;color:var(--indigo);font-weight:700;padding:calc(1.8mm - var(--k,0)*.16mm) 3mm;border-bottom:.25mm solid var(--line);vertical-align:top}
table.defs-t td{padding:calc(1.8mm - var(--k,0)*.16mm) 3mm;border-bottom:.25mm solid var(--line)}
.sign{display:grid;grid-template-columns:repeat(3,1fr);gap:6mm}
.sign .box{border-top:.9mm solid var(--indigo);background:var(--zebra);border-radius:0 0 2mm 2mm;padding:3mm 4mm;min-height:30mm;display:flex;flex-direction:column}
.sign .role{font-size:9pt;color:var(--muted)}
.sign .nm{font-weight:700;color:var(--indigo);font-size:10.5pt}
.sign .tt{font-size:8.8pt;color:var(--muted)}
.sign .ln{margin-top:auto;border-top:.3mm solid var(--muted);padding-top:1mm;font-size:8.2pt;color:var(--muted);display:flex;justify-content:space-between}
table.defs-t.info th{width:38mm;padding-right:0}table.defs-t.info td{font-weight:500}
/* الغلاف */
.cover{position:relative;width:100%;height:100%;background:#fff;overflow:hidden}
.cover .art{position:absolute;left:0;right:0;bottom:9mm;width:100%;display:block}
.cover .base{position:absolute;left:0;right:0;bottom:0;height:9.3mm;background:#1F2F8C}
.cover .orn{position:absolute;left:0;top:0;width:51.5mm;display:block}
.cover .logo{position:absolute;right:19mm;top:16.6mm;height:20.6mm}
.cover .txt{position:absolute;right:19mm;left:19mm;top:67mm}
.cover h1{margin:0;font-size:43pt;line-height:1.16;color:var(--indigo);font-weight:700;text-wrap:balance}
.cover h1.one{font-size:62pt}
.cover .org{color:var(--blue);font-weight:700;font-size:25pt;line-height:1.35;margin-top:4mm}
.cover .term{position:absolute;right:19mm;top:133mm;font-size:21pt;font-weight:700;color:var(--orange);line-height:1.35}
.cover .scope{position:absolute;right:19mm;top:144mm;font-size:12pt;font-weight:500;color:var(--muted);max-width:110mm}
/* الصفحة الأخيرة */
.back .mid{position:absolute;left:20mm;right:20mm;top:84mm;text-align:center}
.back .mid img{height:27mm;margin:0 auto 15mm;display:block}
.back .mid .a{font-size:21pt;font-weight:700;color:var(--indigo);line-height:1.4}
.back .mid .b{font-size:15pt;font-weight:700;color:var(--orange);margin-top:2mm}
/* المحتويات */
.toc-page .page-body{display:flex;flex-direction:column}
.toc-t{font-size:27pt;font-weight:700;color:var(--indigo);line-height:1.2;margin:2mm 0 0}
.toc-b{width:18mm;height:1.4mm;border-radius:.7mm;background:var(--orange-brand);margin:3mm 0 4mm}
.toc{flex:1;display:flex;flex-direction:column;justify-content:space-between}
.toc-page{isolation:isolate}
.toc-art{position:absolute;left:0;bottom:${land ? 13.4 : 14.8}mm;width:100%;opacity:.2;z-index:-1}
.toc .grp{display:contents}
.toc.two .grp{display:block}
.toc a{display:flex;align-items:baseline;gap:3mm}
.toc .g{font-size:12.5pt;font-weight:700;color:var(--indigo)}
.toc .g .n{flex:none;width:7.6mm;height:7.6mm;line-height:7.6mm;text-align:center;background:var(--indigo);color:#fff;font-size:10.5pt;border-radius:.8mm .8mm .8mm 3.4mm}
.toc .d{flex:1;border-bottom:.35mm dotted #AEB7C8}
.toc .p{flex:none;min-width:7mm;text-align:left;font-weight:700;direction:ltr}
.toc .g .p{color:var(--orange)}
.toc .u{font-size:10.3pt;padding-right:10.6mm;color:var(--ink);line-height:1.75}
.toc .u .p{font-weight:500;color:var(--muted)}
.toc.few{justify-content:flex-start;gap:4.5mm}
.toc.few .g{font-size:14pt}.toc.few .u{font-size:11.5pt;line-height:2}
.capturing .page{box-shadow:none}
${land ? `
/* ===== الوضع الأفقي ===== */
.page{padding:8mm 14mm 6mm}
.page.full{padding:0}
.page-head{margin-bottom:4mm}.run-head img{height:9.5mm}.run-head{padding-bottom:2.4mm}
.cover .orn{width:37mm}
.cover .logo{top:15mm;height:20mm}
.cover .txt{top:51mm;left:98mm}
.cover h1{font-size:38pt}.cover h1.one{font-size:56pt}
.cover .org{font-size:22pt;margin-top:3mm}
.cover .term{top:112mm;font-size:19pt}
.cover .scope{top:122mm;max-width:150mm}
.back .art{bottom:-9mm}
.back .mid{top:27mm}
.back .mid img{height:24mm;margin-bottom:8mm}
.back .mid .a{font-size:19pt}.back .mid .b{margin-top:1mm}
.toc.two{display:block;column-count:2;column-gap:14mm;column-fill:balance}
.toc.two .grp{break-inside:avoid;margin-bottom:4.6mm}.toc.two .u{line-height:2.1}.toc.two .g{font-size:13pt}
.toc-t{font-size:25pt;margin-top:0}
.hero>div{padding:3mm}.ring,.ring svg{width:25mm;height:25mm}.ring b{line-height:25mm;font-size:12.5pt}
.kpi{flex-direction:column;text-align:center;gap:1.4mm;padding:2.6mm 2mm}.kpi .ic{width:8.4mm;height:8.4mm}.kpi .v{font-size:16pt}
.cols{height:34mm}
.keys{gap:1mm 3.4mm}.legend{gap:1mm 5mm}` : ''}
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
    const head = t.columns.map(c => `<th${c.align === 'center' ? '' : ' class="r"'}>${esc(c.label)}</th>`).join('');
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
    return `<table class="dt${t.columns.length >= 9 ? ' many' : ''}"><thead><tr>${head}</tr></thead><tbody>${bodyKwn}${total}</tbody></table>`;
  }

  const keysOf = (ch, anyFlag) => (ch.ref ? `<span><i class="ref"></i>${esc(ch.ref.label)}</span>` : '') + (anyFlag ? `<span><i style="background:var(--blue)"></i>ضمن الحد</span><span><i style="background:var(--orange)"></i>أعلى من الحد</span>` : '');
  /** أعمدة: للأيام (حتى 14 يومًا) */
  function renderCols(ch) {
    const vals = ch.rows.map(r => r.value || 0), max = Math.max(ch.ref ? ch.ref.value * 1.1 : 0, Math.max.apply(null, vals) * 1.18, 1);
    const cs = ch.rows.map(r => `<div class="c${r.flagged ? ' f' : ''}"><b>${esc(r.valueText)}</b><i style="height:${r.value == null ? 0 : (r.value / max) * 100}%"></i></div>`).join('');
    const xs = ch.rows.map(r => { const m = /^(.*?)\s+([\d/]+)$/.exec(r.label); return m ? `<div><b>${esc(m[1])}</b><span>${ltr(m[2])}</span></div>` : `<div><b>${esc(r.label)}</b></div>`; }).join('');
    const th = ch.ref ? `<div class="th" style="bottom:${(ch.ref.value / max) * 100}%"></div>` : '';
    return `<figure class="chart wide"><figcaption><b>${esc(ch.title)}</b><span>${esc(ch.subtitle || '')}</span></figcaption><div class="cols">${th}${cs}</div><div class="colsx">${xs}</div><div class="keys">${keysOf(ch, ch.rows.some(r => r.flagged))}</div></figure>`;
  }
  function renderHBar(ch) {
    if (!ch.rows.length) return '';
    if (ch.id === 'dayRate' && ch.rows.length <= 14) return renderCols(ch);
    const SIDE = (root.UTASI18N && root.UTASI18N.lang() === 'en') ? 'left' : 'right';   // جهة بداية الأشرطة (تتبدّل في الإنجليزية)
    const vals = ch.rows.map(r => r.value).filter(v => v != null);
    const max = Math.max(ch.ref ? ch.ref.value * 1.1 : 0, (vals.length ? Math.max.apply(null, vals) : 0) * (ch.tight ? 1.62 : 1.3), 3);
    let rows = '';
    ch.rows.forEach(r => {
      const w = r.value == null ? 0 : Math.max(0, Math.min(100, (r.value / max) * 100));
      const refLine = ch.ref ? `<i class="ref" style="${SIDE}:${(ch.ref.value / max) * 100}%"></i>` : '';
      const bar = r.value == null ? `<span class="val" style="${SIDE}:2mm;color:#5B6472">—</span>`
        : `<div class="fill${r.flagged ? ' o' : ''}" style="width:${w}%"></div><span class="val" style="${SIDE}:calc(${w}% + 1mm)">${esc(r.valueText)}</span>`;
      rows += `<div class="lab"><span>${r.ltr ? ltr(r.label) : esc(r.label)}</span></div><div class="trk">${refLine}${bar}</div>`;
    });
    return `<figure class="chart"><figcaption><b>${esc(ch.title)}</b><span>${esc(ch.subtitle || '')}</span></figcaption><div class="hb">${rows}</div><div class="keys">${keysOf(ch, ch.rows.some(r => r.flagged))}</div></figure>`;
  }

  function renderSplit(ch) {
    const total = ch.parts.reduce((s, p) => s + p.value, 0);
    if (total <= 0) return '';
    const segs = ch.parts.filter(p => p.value > 0).map(p => {
      const share = (p.value / total) * 100;
      return `<div class="${p.tone}" style="flex:${p.value} 1 0">${share >= 13 ? S.fmtPct(share, 1) : ''}</div>`;
    }).join('');
    const legend = ch.parts.map(p => `<span><i style="background:${p.tone === 'orange' ? 'var(--orange-brand)' : 'var(--blue)'}"></i>${esc(p.label)}: <b>${S.fmtInt(p.value)}</b> (${S.fmtPct((p.value / total) * 100, 2)})</span>`).join('');
    return `<figure class="chart wide"><figcaption><b>${esc(ch.title)}</b><span>${esc(ch.subtitle || '')}</span></figcaption><div class="split" role="img" aria-label="${esc(ch.title)}">${segs}</div><div class="legend">${legend}</div></figure>`;
  }

  H.renderTable = renderTable;
  H.renderChart = ch => ch.kind === 'split' ? renderSplit(ch) : renderHBar(ch);
  H.esc = esc;

  // ------------------------------------------------------------------ التجميع
  const nameHtml = v => /@/.test(String(v || '')) ? ltr(v) : esc(v || '—');

  const ICONS = {
    absent: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 8c0-3.6 3.6-6 8-6 1 0 2 .1 2.900.4A6 6 0 0 0 13 20H4Zm12.200-4.900 1.900 1.900 1.900-1.900 1.100 1.100-1.900 1.900 1.900 1.900-1.100 1.100-1.900-1.900-1.900 1.900-1.100-1.100 1.900-1.900-1.900-1.900 1.100-1.100Z',
    calls: 'M12 3a7 7 0 0 0-7 7v4.500L3.500 17v1h17v-1L19 14.500V10a7 7 0 0 0-7-7Zm-2.500 16.200a2.500 2.500 0 0 0 5 0h-5Z',
    early: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm.9 9.500-4.300 2.600-.8-1.300 3.600-2.200V6.800h1.500v5.700Z',
    examsCompleted: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-1.300 13.200-4-4 1.300-1.300 2.700 2.700 5.500-5.500L17.500 9.400l-6.800 6.800Z',
    examsRunning: 'M7 4h2.200v16H7V4Zm0 .5h11.500l-2.300 4 2.300 4H7v-8Z',
    examsUpcoming: 'M7 3v2H4.500v15h15V5H17V3h-2v2H9V3H7Zm-.7 7h11.400v8.200H6.300V10Z'
  };
  const icon = (k, color) => `<svg viewBox="0 0 24 24" fill="${color}" aria-hidden="true"><path d="${ICONS[k] || ICONS.examsCompleted}"/></svg>`;
  function ring(k, color) {
    const v = Math.max(0, Math.min(100, Number(k.num) || 0)), C = 2 * Math.PI * 42, len = (v / 100) * C;
    return `<div><div class="ring"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" fill="none" stroke="#E9EDF4" stroke-width="11"/>${v > 0 ? `<circle cx="50" cy="50" r="42" fill="none" stroke="${color}" stroke-width="11" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" transform="rotate(-90 50 50)"/>` : ''}</svg><b>${esc(k.value)}</b></div><div class="l">${esc(k.label)}</div><div class="s">${esc(k.sub || '')}</div></div>`;
  }

  /** كتلة جدول قابلة للتجزئة: العنوان + الجدول، والصفوف هي الوحدات (يُكرَّر رأس الجدول في كل صفحة). */
  function tableBlock(t, id, land, short) {
    const split = t.rows.length > (land ? 5 : 9) ? ` data-split="tbody" data-min="${land ? 3 : 4}"` : '';
    return `<section class="blk"${split} id="${id}" data-title="${esc(t.title)}">${short ? `<div class="sec plain" data-head><i></i><h2>${esc(t.title)}</h2><div class="ln"></div></div>` : `<h3 data-head>${esc(t.title)}</h3>`}${t.note ? `<p class="note" data-head>${esc(t.note)}</p>` : ''}${renderTable(t)}</section>`;
  }

  // أقسام التقرير الرئيسية وما يندرج تحتها، والعنوان البديل حين لا يضم القسم إلا بعض بنوده
  H.GROUPS = [
    ['الملخص التنفيذي', ['summary']],
    ['مؤشرات الغياب', ['charts']],
    ['التوزيع التفصيلي', ['byDay', 'byDayPeriod', 'byPeriod', 'byHall', 'byCourse']],
    ['حالة الاختبارات', ['examsCompleted', 'examsRunning', 'examsUpcoming']],
    ['جدول الامتحانات', ['schedule']],
    ['تفاصيل الغياب', ['absenceDetails', 'missing']],
    ['الاستدعاءات والإنهاء المبكر', ['support', 'early'], { support: 'استدعاءات لجنة الدعم', early: 'إنهاء الاختبار المبكر' }],
    ['ملاحظات اللجنة', ['committeeNotes']],
    ['جودة البيانات ومنهجية الحساب', ['notes', 'method', 'info'], { info: 'بيانات التقرير', 'method,info': 'منهجية الحساب وبيانات التقرير', 'notes,info': 'ملاحظات الجودة وبيانات التقرير' }]
  ];

  H.render = function (model, opts) {
    opts = opts || {};
    const base = opts.base || '';
    const on = model.sectionsOn || {};
    const m = model.meta || {};
    const orientation = model.orientation || 'portrait';
    const logo = `${base}assets/report/logo.png`;   // نسخة خفيفة للتقارير: الأصل (4893 بكسل) يثقل على Safari فيسقط الشعار من آخر الصفحات
    const COMMITTEE = 'لجنة دعم ومراقبة الامتحانات';
    const en = model.lang === 'en';
    const kp = id => model.kpis.find(k => k.id === id);

    const head = `<header class="run-head"><img src="${esc(logo)}" alt=""><div class="rt">${esc(model.title)}</div></header>`;
    const foot = `<footer class="run-foot"><span>${esc(COMMITTEE)} - ${rich(m.termCover || m.term || '')}</span><span class="pn"></span></footer>`;

    const parts = {
      summary: () => {
        const st = kp('students'), rate = kp('rate'), cov = kp('coverage');
        const done = kp('examsCompleted'), all = ['examsCompleted', 'examsRunning', 'examsUpcoming'].reduce((s, k) => s + (kp(k) ? kp(k).num : 0), 0);
        const rings = rate ? ring(rate, '#E66925') + ring(cov, '#3959A8')
          : (all ? ring({ num: done.num / all * 100, value: S.fmtPct(done.num / all * 100, 1), label: done.label, sub: done.sub }, '#3959A8') : '');
        const cards = model.kpis.filter(k => !['students', 'rate', 'coverage'].includes(k.id));
        const T = model.summaryText;
        return [
          `<section class="blk"><p class="lead">${rich(T[0] || '').replace(/(\d[\d,]*)(?![^<]*>)/g, '<b>$1</b>')}</p></section>`,
          `<section class="blk"><div class="hero" style="grid-template-columns:1.25fr repeat(${rate ? 2 : (all ? 1 : 0)},1fr)"><div class="big"><div class="v">${esc(st.value)}</div><div class="l">${esc(st.label)}</div><div class="s">${esc(st.sub)}</div></div>${rings}</div>
           <div class="kpis"${orientation === 'landscape' ? ` style="grid-template-columns:repeat(${Math.min(6, cards.length)},1fr)"` : ''}>${cards.map((k, i) => `<div class="kpi${i % 2 ? ' o' : ''}${orientation !== 'landscape' && cards.length % 3 && i >= cards.length - cards.length % 3 ? (cards.length % 3 === 2 ? ' s3' : ' s6') : ''}"><div class="ic">${icon(k.id, i % 2 ? '#E66925' : '#3959A8')}</div><div><div class="v">${esc(k.value)}</div><div class="l">${esc(k.label)}</div><div class="s">${esc(k.sub || '')}</div></div></div>`).join('')}</div></section>`,
          T.length > 1 ? `<section class="blk" data-split="ul" data-min="2" data-title="أبرز النتائج"><h3 data-head>أبرز النتائج</h3><ul class="summary-text">${T.slice(1).map(t => `<li><i></i>${rich(t)}</li>`).join('')}</ul></section>` : ''
        ];
      },
      charts: () => {
        const cs = model.charts.map(ch => ch.kind === 'split' ? renderSplit(ch) : renderHBar(Object.assign({ tight: orientation === 'landscape' }, ch))).filter(Boolean);
        if (!cs.length) return [];
        // كل صف من الرسوم الصغيرة وحدة واحدة لا تنقسم بين صفحتين، ويملأ عرض الصفحة
        const isWide = c => /^<figure class="chart wide/.test(c), per = orientation === 'landscape' ? 4 : 2, sm = cs.filter(c => !isWide(c)), rows = [];
        for (let k = 0; k < sm.length; k += per) { const g = sm.slice(k, k + per); rows.push(`<div class="crow" style="grid-template-columns:repeat(${g.length},1fr)">${g.join('')}</div>`); }
        const wides = cs.filter(isWide), first = isWide(cs[0]) ? [wides.shift()] : [];
        return [`<section class="blk" data-split=".charts" data-min="1" data-title="الرسوم البيانية"><div class="charts">${first.concat(rows, wides).join('')}</div></section>`];
      },
      notes: () => [model.notes.length
        ? `<section class="blk" id="t-notes" data-split="ul" data-min="1" data-title="ملاحظات جودة البيانات"><h3 data-head>ملاحظات جودة البيانات</h3><ul class="quality">${model.notes.map(n => `<li class="${esc(n.level)}"><b>${n.level === 'error' ? '✖ تعارض' : '▲ تنبيه'}</b>${esc(n.text)}</li>`).join('')}</ul></section>`
        : `<section class="blk" id="t-notes"><h3>ملاحظات جودة البيانات</h3><div class="empty">لم تُرصد ملاحظات: الأعداد متسقة ولا توجد تعارضات في الجدولة.</div></section>`],
      method: () => [`<section class="blk" id="t-method" data-split="tbody" data-min="2" data-title="منهجية الحساب"><h3 data-head>منهجية الحساب</h3><table class="defs-t"><tbody>${model.definitions.map(([a, b]) => `<tr><th>${esc(a)}</th><td>${esc(b)}</td></tr>`).join('')}</tbody></table></section>`]
    };

    parts.info = () => [`<section class="blk" id="t-info"><h3>بيانات التقرير</h3><table class="defs-t info"><tbody>
      <tr><th>رقم التقرير</th><td>${ltr(m.reportNo || '—')}</td><th>تاريخ ووقت الإصدار</th><td>${rich(m.generatedAt || '')}</td></tr>
      <tr><th>أُعدّ بواسطة</th><td>${nameHtml(m.generatedBy)}</td><th>آخر تحديث لجدول الامتحانات</th><td>${rich(m.lastUpdate || '—')}</td></tr>
      <tr><th>نطاق التقرير</th><td>${rich(m.scopeText || '')}</td><th>الفصل الدراسي</th><td>${rich(m.termYear || m.termCover || '')}</td></tr>
      <tr><th>بصمة البيانات</th><td>${ltr(m.fingerprint || '—')}</td>${model.absenceOn === false ? '<th></th><td></td>' : `<th>مهلة تسجيل الغياب</th><td>${esc(m.attendanceMinutes || '')} دقيقة</td>`}</tr></tbody></table></section>`];
    const LABELS = { notes: 'ملاحظات جودة البيانات', method: 'منهجية الحساب', info: 'بيانات التقرير' };
    const short = !!model.fileTag;   // تقرير جدول واحد: الغلاف ثم الجدول، بلا محتويات ولا صفحة أخيرة
    const blocks = [], toc = [];
    let no = 0;
    H.GROUPS.forEach(([full, keys, partial]) => {
      const title = (partial && partial[keys.filter(k => on[k] || k === 'info').join()]) || full;
      const inner = [], subs = [];
      keys.forEach(key => {
        if (!on[key] && key !== 'info') return;
        if (parts[key]) { const r = parts[key]().filter(Boolean); inner.push(...r); if (r.length && LABELS[key]) subs.push([LABELS[key], 't-' + key]); return; }
        const tabs = M.tablesFor(model, key);
        if (!tabs.length) { inner.push(`<section class="blk" id="t-${key}"><h3>${esc(M.SECTION_LABELS[key] || key)}</h3><div class="empty">${key === 'committeeNotes' ? 'لم تُسجَّل ملاحظات للجنة دعم ومراقبة الامتحانات ضمن نطاق التقرير الحالي.' : 'لا توجد بيانات ضمن نطاق التقرير الحالي.'}</div></section>`); subs.push([M.SECTION_LABELS[key] || key, 't-' + key]); return; }
        tabs.forEach(t => { inner.push(tableBlock(t, 't-' + t.id, orientation === 'landscape', short)); subs.push([t.title, 't-' + t.id]); });
      });
      if (!inner.length) return;
      no++;
      const id = 's-' + no;
      // عنوان القسم داخل أول كتلة فيه: لا يبقى وحده أسفل الصفحة
      if (!short) inner[0] = inner[0].replace(/^(<section[^>]*>)/, `$1<div class="sec" id="${id}" data-head><div class="no"><i></i>${no}</div><h2>${esc(title)}</h2><div class="ln"></div></div>`);
      // قسم من بند واحد بالاسم نفسه: لا يتكرر العنوان
      if (!short) inner[0] = inner[0].replace(`<h3>${esc(title)}</h3>`, '').replace(`<h3 data-head>${esc(title)}</h3>`, '');
      blocks.push(...inner);
      toc.push([no, title, id, subs.length > 1 ? subs : []]);
    });

    // الموقّعون: تحدّدهم إعدادات التقرير (أعدّه / راجعه / اعتمده)
    const sign = Array.isArray(m.signers) ? m.signers : [];
    if (sign.length) blocks.push(`<section class="blk"><div class="sign" style="grid-template-columns:repeat(${Math.max(2, sign.length)},1fr)">${sign.map(x => `<div class="box"><div class="role">${esc(x.role)}</div><div class="nm">${x.name ? nameHtml(x.name) : ''}</div><div class="tt">${esc(x.title || '')}</div><div class="ln"><span>التوقيع</span><span>التاريخ</span></div></div>`).join('')}</div></section>`);

    const art = f => `${base}assets/report/${f}`, flip = en ? ' style="transform:scaleX(-1)"' : '';   // الإنجليزية: نفس العناصر معكوسة الاتجاه
    // «التقرير الختامي / للجنة دعم…»، ولا يُكرَّر اسم اللجنة إن كان في العنوان نفسه
    const org = /لجنة دعم ومراقبة|Proctoring Committee/.test(model.title) ? '' : (/^(ال)?تقرير/.test(model.title) && !/لجنة/.test(model.title) ? 'للجنة دعم ومراقبة الامتحانات' : COMMITTEE);
    const cover = `<div class="cover"><img class="art" src="${art(en ? 'cover-en.jpg' : 'cover.jpg')}" alt=""><div class="base"></div><img class="orn" src="${art('ornament.png')}" alt=""${flip}><img class="logo" src="${esc(logo)}" alt="">
      <div class="txt"><h1${model.title.length <= 18 ? ' class="one"' : ''}>${esc(model.title)}</h1>${org ? `<div class="org">${esc(org)}</div>` : ''}</div>
      <div class="term">${rich(m.termCover || '')}</div>${m.scopePartial ? `<div class="scope">${rich(m.scopeText || '')}</div>` : ''}</div>`;
    const back = `<div class="cover back"><img class="art" src="${art('back.jpg')}" alt=""${flip}><div class="base"></div><img class="orn" src="${art('ornament.png')}" alt=""${flip}><div class="mid"><img src="${esc(logo)}" alt=""><div class="a">${esc(COMMITTEE)}</div><div class="b">${rich(m.termCover || '')}</div></div></div>`;
    const tocLines = toc.reduce((n, x) => n + 1 + x[3].length, 0);
    const tocCls = orientation === 'landscape' ? (tocLines > 13 ? ' two' : (tocLines < 9 ? ' few' : '')) : (tocLines < 15 ? ' few' : '');
    // محتويات قصيرة: مشهد باهت أسفل الصفحة بدل الفراغ
    const tocArt = tocLines < (orientation === 'landscape' ? 8 : 16) ? `<img class="toc-art" src="${art('back.jpg')}" alt=""${flip}>` : '';
    const tocHtml = `${tocArt}<div class="toc-t">المحتويات</div><div class="toc-b"></div><nav class="toc${tocCls}">${toc.map(([n, t, id, subs]) => `<div class="grp"><a class="g" href="#${id}"><span class="n">${n}</span><span>${esc(t)}</span><span class="d"></span><span class="p" data-ref="${id}"></span></a>${subs.map(([st, sid]) => `<a class="u" href="#${sid}"><span>${esc(st)}</span><span class="d"></span><span class="p" data-ref="${sid}"></span></a>`).join('')}</div>`).join('')}</nav>`;

    const sheet = css(base, orientation);
    let doc = `<!doctype html><html lang="${en ? 'en' : 'ar'}" dir="${en ? 'ltr' : 'rtl'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(opts.fileName || `${model.title} — ${m.reportNo || ''}`)}</title><style>${en ? mirror(sheet) : sheet}</style></head><body class="${orientation}">
<div id="tplHead" hidden>${head}</div><div id="tplFoot" hidden>${foot}</div><div id="tplCover" hidden>${cover}</div>${short ? '' : `<div id="tplToc" hidden>${tocHtml}</div><div id="tplBack" hidden>${back}</div>`}
<div id="pages" class="pages"></div><div id="src" class="page-src">${blocks.join('\n')}</div></body></html>`;
    if (en && root.UTASI18N) doc = root.UTASI18N.html(doc);
    return doc;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = H;
  else root.UTASReportHTML = H;
})(typeof window !== 'undefined' ? window : globalThis);
