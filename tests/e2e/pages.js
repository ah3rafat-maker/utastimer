'use strict';
// يفحص بناء صفحات A4 للتقارير فعليًا في Chrome: ترقيم الصفحات، عدم الفيض، تكرار رأس الجدول،
// خلو التقرير من اسم الكلية/الجامعة، والترويسة (سطران)، وتنزيل PDF (html2canvas + كاتب PDF) وطباعة PDF متجهية.
const fs = require('fs'), path = require('path'), cp = require('child_process');
const { startServer, launch } = require('./lib.js');
const ROOT = path.join(__dirname, '..', '..');
const S = require('../../stats-engine.js'); global.UTASStats = S;
const M = require('../../report-model.js'); global.UTASReportModel = M;
const H = require('../../report-html.js');
const { makeData } = require('../fixture-data.js');

const OUT = process.env.OUT || '/tmp/pages-out';
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; } else { fail++; console.log('  ✖ ' + m); } };

function buildHtml(presetKey, extra) {
  const d = makeData(7);
  const ds = S.buildDataset({ exams: d.exams, reports: d.reports, requests: d.requests, attendanceMinutes: 30, now: d.now });
  const filters = { scope: 'all' };
  const fds = S.applyFilters(ds, filters);
  const out = S.compute(fds, { highAbsenceRate: 10 });
  const rawNotes = [];
  const types = Object.keys(S.NOTE_TYPES);
  d.exams.slice(0, 40).forEach((e, i) => rawNotes.push({ id: 'n' + i, date: e.date, periodKey: `${e.period.startText} - ${e.period.endText}`, hall: i % 3 ? e.hall : '', type: types[i % types.length], details: i % 5 === 0 ? '' : 'تفاصيل البند رقم ' + i + ' — تم استدعاء مراقب احتياطي وتغطية القاعة خلال دقائق دون تأخير في بدء الاختبار.', authorName: i % 2 ? 'د. أحمد عرفات حسن' : 'أ. سالم الراشدي', createdAtMs: 1760000000000 + i * 1000 }));
  const notes = S.filterNotes(rawNotes, fds);
  const fp = M.fingerprintOf(out, filters);
  const meta = { termCover: 'فصل الخريف 2026', termYear: 'خريف 2026 - 2027', term: 'الفصل الدراسي الأول — العام الأكاديمي 2026/2027', reportNo: 'UTAS-20261216-' + fp.slice(0, 4), generatedAt: '16/12/2026 12:00',
    generatedBy: 'د. أحمد عرفات حسن', scopeText: M.describeScope(filters, fds.range), lastUpdate: '12/12/2026 21:10', attendanceMinutes: 30, fingerprint: fp,
    signers: [{ role: 'أعدّه', name: 'د. أحمد عرفات حسن', title: '' }, { role: 'راجعه', name: 'د. نائب الرئيس', title: 'نائب رئيس لجنة دعم ومراقبة الامتحانات' }, { role: 'اعتمده', name: 'د. اسم رئيس اللجنة', title: 'رئيس لجنة دعم ومراقبة الامتحانات' }] };
  const pr = M.PRESETS[presetKey];
  const model = M.build(out, meta, Object.assign({ sections: pr.sections, orientation: pr.orientation, title: pr.label, committeeNotes: notes }, extra || {}));
  return { html: H.render(model, { base: '/' }), model, notes };
}

(async () => {
  const { server, base } = startServer();
  const browser = await launch();
  const names = Object.keys(M.PRESETS);
  for (const key of names) {
    console.log('— ' + key);
    const { html, model } = buildHtml(key);
    fs.writeFileSync(path.join(ROOT, '__rep.html'), html);        // يُخدَّم من الجذر ليحمّل الخطوط عبر base='/'
    const page = await browser.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/favicon/.test(m.location().url || '')) errors.push(m.text() + ' ' + (m.location().url || '')); });
    await page.setBypassCSP(true);                                  // الصفحة المستقلة تحقن السكربت inline؛ التطبيق الفعلي مغطّى في run4 تحت CSP
    await page.setViewport({ width: 1200, height: 900 });
    await page.goto(base + '/__rep.html', { waitUntil: 'load' });
    await page.addScriptTag({ path: path.join(ROOT, 'report-paginate.js') });
    const res = await page.evaluate(async () => {
      const P = window.UTASReportPaginate; await P.fontsReady(document); const r = P.paginate(document);
      const pages = [...document.querySelectorAll('.page')];
      const land = document.body.classList.contains('landscape');
      return {
        n: r.pages, land,
        dims: pages.map(p => [Math.round(p.getBoundingClientRect().width), Math.round(p.getBoundingClientRect().height)]),
        overflow: pages.map(p => { const b = p.querySelector('.page-body') || p; return b.scrollHeight - b.clientHeight; }),
        empty: pages.map((p, i) => (p.querySelector('.page-body') || p).childElementCount === 0 ? i + 1 : 0).filter(Boolean),
        gaps: pages.filter(p => p.querySelector('.page-body') && !p.classList.contains('toc-page')).map(p => { const b = p.querySelector('.page-body'); return Math.round((b.getBoundingClientRect().bottom - b.lastElementChild.getBoundingClientRect().bottom) / 3.7795); }),
        full: pages.map(p => p.classList.contains('full')), toc: [...document.querySelectorAll('.toc a')].map(a => { const t = document.getElementById(a.getAttribute('href').slice(1)); return [a.querySelector('.p').textContent, String(pages.findIndex(p => p.contains(t)) + 1)]; }),
        headLines: pages.filter(p => !p.classList.contains('full')).map(p => p.querySelector('.run-head .rt')?.textContent),
        foots: pages.filter(p => !p.classList.contains('full')).map(p => p.querySelector('.run-foot span').textContent), cover: document.querySelector('.cover h1')?.textContent,
        pn: pages.map(p => p.querySelector('.pn')?.textContent.replace(/\s+/g, ' ')),
        contCaps: [...document.querySelectorAll('.cont-cap')].map(c => c.textContent),
        // كل جدول متجزئ يبدأ كل جزء منه برأس الجدول
        tablesWithoutHead: [...document.querySelectorAll('table.dt')].filter(t => !t.querySelector('thead th')).length,
        text: document.body.innerText,
        fontOk: document.fonts.check('700 12pt DINNextArabic'),
        srcLeft: !!document.getElementById('src')
      };
    });
    const mm = px => px / 3.7795;
    ok(res.n >= 1, key + ': عدد الصفحات ≥ 1');
    ok(!res.srcLeft, key + ': أُزيلت حاوية المصدر');
    ok(res.dims.every(([w, h]) => res.land ? (Math.abs(mm(w) - 297) < 1 && Math.abs(mm(h) - 209.6) < 1) : (Math.abs(mm(w) - 210) < 1 && Math.abs(mm(h) - 296.6) < 1)), key + ': كل الصفحات A4 ' + (res.land ? 'عرضي' : 'طولي') + ' ' + JSON.stringify(res.dims[0]));
    ok(res.overflow.every(o => o <= 1), key + ': لا فيض في أي صفحة ' + JSON.stringify(res.overflow.filter(o => o > 1)));
    ok(res.empty.length === 0, key + ': لا صفحات فارغة');
    ok(res.headLines.every(t => t === model.title) && res.cover === model.title, key + ': عنوان التقرير على الغلاف وفي ترويسة كل صفحة');
    ok(res.foots.every(t => t === 'لجنة دعم ومراقبة الامتحانات - فصل الخريف 2026'), key + ': التذييل: اللجنة والفصل ' + res.foots[0]);
    ok(res.full[0] && res.full[res.n - 1] && res.full.filter(Boolean).length === 2, key + ': غلاف في البداية وصفحة ختامية');
    ok(res.toc.length > 0 && res.toc.every(([a, b]) => a === b && Number(a) > 2), key + ': أرقام المحتويات وروابطها صحيحة ' + JSON.stringify(res.toc.filter(([a, b]) => a !== b)));
    ok(res.gaps.slice(0, -1).every(g => g <= 35), key + ': لا فراغات كبيرة ' + res.gaps.join(' '));
    ok(res.pn.every((t, i) => res.full[i] ? t === undefined : t === `صفحة ${i + 1} من ${res.n}`), key + ': ترقيم الصفحات صحيح ' + res.pn[1]);
    ok(res.tablesWithoutHead === 0, key + ': كل جدول له رأس');
    ok(!/كلية|جامعة|منصة مؤقت/.test(res.text), key + ': لا اسم كلية/جامعة/منصة في التقرير');
    ok(!/الصفوف\s*[\d,٠-٩]+/.test(res.text), key + ': لا ذكر لعدد الصفوف في نطاق التقرير');
    ok(!/@/.test(res.text), key + ': لا بريد إلكتروني في التقرير');
    ok(res.fontOk, key + ': خط DIN Next محمّل');
    ok(errors.length === 0, key + ': بلا أخطاء كونسول ' + errors.join('|'));
    console.log('   صفحات:', res.n, ' تابع:', res.contCaps.length);
    // صور الصفحات للفحص البصري
    const els = await page.$$('.page');
    for (let i = 0; i < Math.min(els.length, process.env.SHOTS ? 99 : 3); i++) await els[i].screenshot({ path: path.join(OUT, `${key}-p${i + 1}.png`) });

    // طباعة PDF متجهية: عدد صفحات PDF يطابق عدد الصفحات
    const pdfPath = path.join(OUT, `${key}-print.pdf`);
    await page.emulateMediaType('print');
    await page.pdf({ path: pdfPath, preferCSSPageSize: true, printBackground: true });
    const info = cp.execSync(`pdfinfo "${pdfPath}"`).toString();
    const pgs = +(info.match(/Pages:\s+(\d+)/) || [])[1];
    ok(pgs === res.n, key + `: PDF الطباعة ${pgs} صفحة = ${res.n}`);
    ok(/Page size:.*\(A4\)/.test(info), key + ': مقاس A4 في PDF الطباعة — ' + (info.match(/Page size:.*/) || [''])[0]);
    const txt = cp.execSync(`pdftotext -layout "${pdfPath}" - | head -c 3000`).toString();
    ok(/ومراقبة|لجنة/.test(txt), key + ': نص PDF الطباعة قابل للاستخراج');
    await page.close();
  }

  // ---- تنزيل PDF: html2canvas + كاتب PDF داخل Chrome
  console.log('— تنزيل PDF');
  {
    const { html } = buildHtml('absence');
    fs.writeFileSync(path.join(ROOT, '__rep.html'), html);
    const page = await browser.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/favicon/.test(m.location().url || '')) errors.push(m.text() + ' ' + (m.location().url || '')); });
    await page.setBypassCSP(true);                                  // الصفحة المستقلة تحقن السكربت inline؛ التطبيق الفعلي مغطّى في run4 تحت CSP
    await page.setViewport({ width: 1200, height: 900 });
    await page.goto(base + '/__rep.html', { waitUntil: 'load' });
    for (const f of ['assets/vendor/html2canvas.min.js', 'report-paginate.js', 'pdf-writer.js']) await page.addScriptTag({ path: path.join(ROOT, f) });
    const b64 = await page.evaluate(async () => {
      const P = window.UTASReportPaginate, W = window.UTASPdfWriter;
      await P.fontsReady(document); const r = P.paginate(document);
      document.body.classList.add('capturing');
      const imgs = [];
      for (const el of r.elements) {
        const c = await window.html2canvas(el, { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false });
        imgs.push({ jpeg: W.dataUrlToBytes(c.toDataURL('image/jpeg', 0.92)), width: c.width, height: c.height });
      }
      const pdf = W.build(imgs, { title: 'تقرير الغياب — UTAS', author: 'د. أحمد عرفات حسن' });
      let s = ''; for (let i = 0; i < pdf.length; i += 0x8000) s += String.fromCharCode.apply(null, pdf.subarray(i, i + 0x8000));
      return { b64: btoa(s), n: r.pages };
    });
    const file = path.join(OUT, 'download.pdf');
    fs.writeFileSync(file, Buffer.from(b64.b64, 'base64'));
    const info = cp.execSync(`pdfinfo "${file}"`).toString();
    ok(+(info.match(/Pages:\s+(\d+)/) || [])[1] === b64.n, 'تنزيل PDF: عدد الصفحات ' + b64.n);
    ok(/Page size:\s+595\.28 x 841\.89/.test(info), 'تنزيل PDF: A4 — ' + (info.match(/Page size:.*/) || [''])[0]);
    ok(/Title:\s+\S/.test(info), 'تنزيل PDF: العنوان موجود');
    cp.execSync(`pdftoppm -r 60 -png -f 1 -l 2 "${file}" "${OUT}/download"`);
    ok(errors.length === 0, 'تنزيل PDF: بلا أخطاء ' + errors.join('|'));
    console.log('   ' + info.split('\n').filter(l => /Pages|Page size|File size/.test(l)).join(' | '));
    await page.close();
  }

  try { fs.unlinkSync(path.join(ROOT, '__rep.html')); } catch (e) { /* ignore */ }
  await browser.close(); server.close();
  console.log(`\nنجح ${pass} · فشل ${fail}`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); try { fs.unlinkSync(path.join(ROOT, '__rep.html')); } catch (x) { /* ignore */ } process.exit(2); });
