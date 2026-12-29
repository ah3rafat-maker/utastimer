/* =============================================================================
 *  pdf-writer.js — كاتب PDF مصغّر: صفحة A4 لكل صورة JPEG (بلا مكتبات خارجية)
 *
 *  يُستخدم لزر «تنزيل PDF» الذي يعمل في Safari وفي كل المتصفحات: تُلتقط كل صفحة من صفحات
 *  المعاينة كصورة (html2canvas ← JPEG) ثم تُرصّ هنا في ملف PDF صحيح البنية (جدول xref حقيقي).
 *  الناتج صور لا نص قابل للبحث؛ زر «طباعة» يعطي PDF متجهيًا بنصوص حقيقية عند الحاجة.
 *
 *  W.build(pages, opts) -> Uint8Array
 *    pages: [{ jpeg: Uint8Array, width: px, height: px, links?: [{ x, y, w, h, page, top }] }]  (نِسب 0..1 من الصفحة، والأصل أعلى اليسار)
 *    opts : { widthPt, heightPt, title, author, subject, created: Date }
 * ========================================================================== */
(function (root) {
  'use strict';
  const W = {};
  const A4 = { w: 595.28, h: 841.89 };
  W.A4 = A4;

  const enc = s => { const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xFF; return out; };
  const num = n => { const r = Math.round(n * 100) / 100; return String(r); };

  /** نص PDF بترميز UTF-16BE (يدعم العربية) على هيئة سلسلة سداسية <FEFF....> */
  function textString(s) {
    s = String(s == null ? '' : s).replace(/[\u0000-\u001F]/g, ' ').slice(0, 250);
    let hex = 'FEFF';
    for (let i = 0; i < s.length; i++) hex += s.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
    return '<' + hex + '>';
  }
  function dateString(d) {
    const p = (n, l) => String(n).padStart(l || 2, '0');
    return `(D:${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z)`;
  }

  W.build = function (pages, opts) {
    opts = opts || {};
    if (!Array.isArray(pages) || !pages.length) throw new Error('لا توجد صفحات');
    const wPt = opts.widthPt || A4.w, hPt = opts.heightPt || A4.h;
    const chunks = [];
    let length = 0;
    const offsets = [];            // offsets[n] = موضع الكائن n
    const push = u8 => { chunks.push(u8); length += u8.length; };
    const pushStr = s => push(enc(s));
    const begin = n => { offsets[n] = length; pushStr(`${n} 0 obj\n`); };

    pushStr('%PDF-1.4\n');
    push(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));   // علامة ثنائية: يعاملها القارئ كملف ثنائي

    // ترقيم: 1 Catalog، 2 Pages، 3 Info، ثم لكل صفحة (Page, Content, Image)
    const n = pages.length;
    const pageObj = i => 4 + i * 3, contentObj = i => 5 + i * 3, imageObj = i => 6 + i * 3;
    const lastObj = 3 + n * 3;

    const frac = v => Math.max(0, Math.min(1, Number(v) || 0));
    const annots = p => {
      const ls = (p.links || []).filter(l => l && l.page >= 0 && l.page < n);
      return ls.length ? ` /Annots [${ls.map(l => `<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [${num(frac(l.x) * wPt)} ${num((1 - frac(l.y + l.h)) * hPt)} ${num(frac(l.x + l.w) * wPt)} ${num((1 - frac(l.y)) * hPt)}] /Dest [${pageObj(l.page)} 0 R /XYZ null ${num((1 - frac(l.top)) * hPt)} null] >>`).join(' ')}]` : '';
    };
    begin(1); pushStr('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    begin(2); pushStr(`<< /Type /Pages /Count ${n} /Kids [${pages.map((_, i) => pageObj(i) + ' 0 R').join(' ')}] >>\nendobj\n`);
    begin(3);
    pushStr(`<< /Title ${textString(opts.title || '')} /Author ${textString(opts.author || '')} /Subject ${textString(opts.subject || '')} /Producer ${textString('UTAS Exam Timer')} /CreationDate ${dateString(opts.created || new Date())} >>\nendobj\n`);

    pages.forEach((p, i) => {
      if (!(p.jpeg instanceof Uint8Array) || p.jpeg.length < 4 || p.jpeg[0] !== 0xFF || p.jpeg[1] !== 0xD8) throw new Error('صورة JPEG غير صالحة في الصفحة ' + (i + 1));
      begin(pageObj(i));
      pushStr(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(wPt)} ${num(hPt)}] /Resources << /ProcSet [/PDF /ImageC] /XObject << /Im0 ${imageObj(i)} 0 R >> >> /Contents ${contentObj(i)} 0 R${annots(p)} >>\nendobj\n`);
      const content = `q ${num(wPt)} 0 0 ${num(hPt)} 0 0 cm /Im0 Do Q`;
      begin(contentObj(i));
      pushStr(`<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`);
      begin(imageObj(i));
      pushStr(`<< /Type /XObject /Subtype /Image /Width ${p.width | 0} /Height ${p.height | 0} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
      push(p.jpeg);
      pushStr('\nendstream\nendobj\n');
    });

    const xrefAt = length;
    let xref = `xref\n0 ${lastObj + 1}\n0000000000 65535 f \n`;
    for (let k = 1; k <= lastObj; k++) xref += String(offsets[k]).padStart(10, '0') + ' 00000 n \n';
    pushStr(xref);
    pushStr(`trailer\n<< /Size ${lastObj + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`);

    const out = new Uint8Array(length);
    let pos = 0;
    chunks.forEach(c => { out.set(c, pos); pos += c.length; });
    return out;
  };

  /** يحوّل data:image/jpeg;base64 إلى Uint8Array */
  W.dataUrlToBytes = function (dataUrl) {
    const m = /^data:image\/jpeg;base64,(.*)$/.exec(String(dataUrl));
    if (!m) throw new Error('صيغة الصورة غير متوقعة');
    const bin = (typeof atob === 'function') ? atob(m[1]) : Buffer.from(m[1], 'base64').toString('binary');
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = W;
  else root.UTASPdfWriter = W;
})(typeof window !== 'undefined' ? window : globalThis);
