'use strict';
// اللغة (عربي/إنجليزي)، أزرار الرأس (أحجام/ترتيب/رمز الخروج)، وتقارير PDF/Excel/CSV بالإنجليزية.
const fs = require('fs'), path = require('path');
const L = require('./lib.js');
const seed = require('./seed.js')(7);
const NOW = seed.data.now.getTime();
const results = []; let failed = 0;
const ok = (name, cond, extra) => { results.push(cond); if (!cond) failed++; console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : '  → ' + (extra || ''))); };
const AR = /[؀-ۿ]/;
const settle = ms => L.sleep(ms || 300);

// ----- جزء Node: نموذج التقرير وHTML وExcel وCSV بالإنجليزية -----
async function nodePart() {
  console.log('— التقارير بالإنجليزية (Node)');
  new Function('window', fs.readFileSync(path.join(L.ROOT, 'i18n-en.js'), 'utf8'))(global);
  const I = require('../../i18n.js'); global.UTASI18N = I; I.load(global.UTASI18N_EN);
  const S = require('../../stats-engine.js'); global.UTASStats = S;
  const M = require('../../report-model.js'); global.UTASReportModel = M;
  const H = require('../../report-html.js'); const X = require('../../report-xlsx.js');
  const { makeData } = require('../fixture-data.js');
  const build = lang => {
    I.setLang(lang);
    const d = makeData(7);
    const ds = S.buildDataset({ exams: d.exams, reports: d.reports, requests: d.requests, attendanceMinutes: 30, now: d.now });
    const filters = { scope: 'all' }; const fds = S.applyFilters(ds, filters); const out = S.compute(fds, { highAbsenceRate: 10 });
    const fp = M.fingerprintOf(out, filters);
    const meta = { term: 'الفصل الدراسي (خريف) — العام الأكاديمي 2026 - 2027', reportNo: 'UTAS-20261216-' + fp.slice(0, 4), generatedAt: '16/12/2026 12:00', generatedBy: 'د. أحمد عرفات حسن',
      scopeText: M.describeScope(filters, fds.range), lastUpdate: '12/12/2026 21:10', attendanceMinutes: 30, fingerprint: fp,
      signers: [{ role: 'أعدّه', name: 'د. أحمد عرفات حسن', title: '' }, { role: 'اعتمده', name: 'د. اسم', title: 'رئيس لجنة دعم ومراقبة الامتحانات' }] };
    const pr = M.PRESETS.comprehensive || M.PRESETS[Object.keys(M.PRESETS).pop()];
    const model = M.build(out, meta, { sections: pr.sections, orientation: pr.orientation, title: pr.label, committeeNotes: [] });
    return { model, html: H.render(model, { base: '/' }), out };
  };
  const ar = build('ar'), en = build('en');
  ok('العربي: اتجاه التقرير rtl ولغته ar', /<html lang="ar" dir="rtl">/.test(ar.html) && ar.model.lang === 'ar');
  ok('الإنجليزي: اتجاه التقرير ltr ولغته en', /<html lang="en" dir="ltr">/.test(en.html) && en.model.lang === 'en');
  ok('الإنجليزي: لا يبقى CSS اتجاه rtl في القالب، والغلاف برسمه المعكوس', !/direction:rtl/.test(en.html) && /cover-en\.jpg/.test(en.html) && /report\/cover\.jpg/.test(ar.html));
  // نصوص الواجهة الثابتة في التقرير (بدون خلايا الجداول التي تحمل بيانات أدخلها المستخدم)
  const chrome = en.html.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<td[\s\S]*?<\/td>/g, '').replace(/<svg[\s\S]*?<\/svg>/g, '');
  const leftover = [...chrome.matchAll(/>([^<>]*[؀-ۿ][^<>]*)</g)].map(m => m[1].trim()).filter(x => x && !/^د\./.test(x));   // الباقي أسماء أشخاص مُدخلة
  ok('الإنجليزي: لا نص عربي في عناوين التقرير وبطاقاته وجمله', leftover.length === 0, leftover.slice(0, 8).join(' | '));
  ok('الإنجليزي: العنوان والملخص التنفيذي مترجمان', /Executive summary/i.test(en.html) && /Report scope/i.test(en.html), '');
  ok('الإنجليزي: أسماء المقررات تبقى كما أُدخلت', en.out.byCourse.length === 0 || en.html.includes(en.out.byCourse[0].courseName));
  // Excel
  const ExcelJS = require('exceljs');
  const bufAr = await X.build(ar.model, { ExcelJS, logo: fs.readFileSync(path.join(L.ROOT, 'assets', 'logo.png')) }), wbAr = new ExcelJS.Workbook(); await wbAr.xlsx.load(bufAr);
  I.setLang('en');
  const bufEn = await X.build(en.model, { ExcelJS, logo: fs.readFileSync(path.join(L.ROOT, 'assets', 'logo.png')) }), wbEn = new ExcelJS.Workbook(); await wbEn.xlsx.load(bufEn);
  const namesEn = wbEn.worksheets.map(w => w.name);
  ok('Excel الإنجليزي: أسماء الأوراق إنجليزية', namesEn.length > 2 && namesEn.every(n => !AR.test(n)), namesEn.join(' | '));
  ok('Excel الإنجليزي: الأوراق من اليسار إلى اليمين', wbEn.worksheets.every(w => !(w.views[0] && w.views[0].rightToLeft)));
  ok('Excel العربي: الأوراق من اليمين إلى اليسار وأسماؤها عربية', wbAr.worksheets.every(w => w.views[0] && w.views[0].rightToLeft) && wbAr.worksheets.every(w => AR.test(w.name)));
  const strs = []; wbEn.worksheets.forEach(w => { w.eachRow(r => r.eachCell(c => { if (typeof c.value === 'string') strs.push(c.value); })); });
  const arCells = strs.filter(s => AR.test(s));
  const dataLike = new Set(en.out.byCourse.map(c => c.courseName)); en.out.byHall.forEach(h => dataLike.add(h.hall));
  const fixtureTypes = ['استدعاء مراقب', 'أوراق إجابة إضافية', 'مشكلة فنية', 'حالة طبية', 'استفسار عن الجدول'];   // أنواع الاستدعاء في بيانات الاختبار الوهمية (في التطبيق الحقيقي لها ترجمات)
  const nonData = arCells.filter(s => ![...dataLike].some(d => s.includes(d)) && !/د\. /.test(s) && !fixtureTypes.some(t => s.includes(t.split(' ')[0])) && !/^(Call|Inquiry) /.test(s));
  ok('Excel الإنجليزي: النصوص الثابتة (غير بيانات المستخدم) كلها إنجليزية', nonData.length === 0, nonData.slice(0, 10).join(' | '));
  const logoCols = wb => wb.worksheets.map(w => { const im = w.getImages()[0]; return im ? (im.range.tl.nativeCol + (im.range.tl.nativeColOff || 0) / 9525 / 60) : -1; });
  const lcEn = logoCols(wbEn), lcAr = logoCols(wbAr);
  ok('Excel العربي: الشعار عند أول الورقة (وهي من اليمين فيكون يمينًا)', lcAr.every(c => c >= 0 && c < 1), lcAr.join(','));
  ok('Excel الإنجليزي: الشعار عند نهاية الورقة اليمنى (آخر ثلاثة أعمدة) في كل الأوراق', lcEn.every((c, i) => c >= Math.max(wbEn.worksheets[i].columnCount, 6) - 4), lcEn.join(',') + ' / ' + wbEn.worksheets.map(w => w.columnCount).join(','));
  // CSV
  const csvEn = X.toCSV(en.model.tables.find(t => t.rows.length));
  ok('CSV الإنجليزي: ترويسة الأعمدة إنجليزية', !AR.test(csvEn.split(/\r?\n/)[0]), csvEn.split(/\r?\n/)[0]);
  I.setLang('ar');
  const csvAr = X.toCSV(ar.model.tables.find(t => t.rows.length));
  ok('CSV العربي: ترويسة الأعمدة عربية كما كانت', AR.test(csvAr.split(/\r?\n/)[0]));
  // الجمل المركبة والأرقام
  ok('جمل الملخص بالإنجليزية بلا بقايا قوالب', en.model.summaryText.every(t => !/\{\}|undefined|NaN/.test(t) && !AR.test(t)), en.model.summaryText.join(' | '));
  ok('جمل الملخص بالعربية لم تتغير (فيها عربي وأرقام غربية)', ar.model.summaryText.every(t => AR.test(t) && !/[٠-٩]/.test(t)));
}

(async () => {
  await nodePart();
  const { server, base } = L.startServer(); L.base = base; const browser = await L.launch();
  const newP = async (vw, vh, lang) => {
    const pg = await L.newPage(browser, seed.docs, NOW, { acceptDialogs: true });
    if (lang) await pg.evaluateOnNewDocument(l => { try { localStorage.setItem('utas.lang', l); } catch (e) { /* ignore */ } }, lang);
    await pg.setViewport({ width: vw, height: vh, isMobile: vw < 500, hasTouch: vw < 500 }); return pg;
  };
  const docState = pg => pg.evaluate(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir, ls: localStorage.getItem('utas.lang'), btn: (document.querySelector('[data-lang-toggle]:not(.hidden)') || {}).textContent }));

  console.log('— تبديل اللغة في التطبيق');
  let pg = await newP(1440, 900);
  await pg.goto(base + '/', { waitUntil: 'load' }); await pg.waitForSelector('#hallSelect', { visible: true }); await settle(600);
  const d0 = await docState(pg);
  ok('الافتراضي عربي: lang=ar dir=rtl والزر «EN»', d0.lang === 'ar' && d0.dir === 'rtl' && /^\s*EN\s*$/.test(d0.btn || ''), JSON.stringify(d0));
  const arSnap = await pg.evaluate(() => document.body.innerText);
  const langSel = '#displayPage [data-lang-toggle]';
  await pg.click(langSel); await settle(600);
  const d1 = await docState(pg);
  ok('بعد الضغط: lang=en dir=ltr والزر «AR» والتفضيل محفوظ', d1.lang === 'en' && d1.dir === 'ltr' && /^\s*AR\s*$/.test(d1.btn || '') && d1.ls === 'en', JSON.stringify(d1));
  const enTxt = await pg.evaluate(() => document.body.innerText);
  ok('الصفحة الرئيسية بلا أي نص عربي بعد التبديل', !AR.test(enTxt.replace(/كلية التربية بالرستاق|جامعة التقنية والعلوم التطبيقية/g, '')), (enTxt.match(/.*[؀-ۿ].*/g) || []).slice(0, 5).join(' | '));
  await pg.reload({ waitUntil: 'load' }); await pg.waitForSelector('#hallSelect', { visible: true }); await settle(600);
  const d2 = await docState(pg);
  ok('اللغة تبقى إنجليزية بعد إعادة تحميل الصفحة', d2.lang === 'en' && d2.dir === 'ltr', JSON.stringify(d2));
  await pg.click(langSel); await settle(600);
  const d3 = await docState(pg);
  const arSnap2 = await pg.evaluate(() => document.body.innerText);
  ok('الرجوع للعربية يعيد النصوص كما كانت حرفيًا', d3.lang === 'ar' && d3.dir === 'rtl' && arSnap2 === arSnap, arSnap.length + ' vs ' + arSnap2.length);
  // ?lang=en
  await pg.goto(base + '/?lang=en', { waitUntil: 'load' }); await settle(500);
  ok('الرابط ‎?lang=en‎ يفعّل الإنجليزية', (await docState(pg)).lang === 'en');
  await pg.evaluate(() => localStorage.setItem('utas.lang', 'ar')); await pg.close();

  // عرض القاعة (تشغيل) بالإنجليزية
  console.log('— شاشة القاعة بالإنجليزية');
  pg = await newP(1440, 900, 'en');
  await pg.goto(base + '/', { waitUntil: 'load' }); await pg.waitForSelector('#hallSelect', { visible: true, timeout: 15000 }); await settle(500);
  const halls = await pg.$$eval('#hallSelect option', o => o.map(x => x.value).filter(Boolean));
  await pg.select('#hallSelect', halls[0]); await pg.waitForSelector('#examView', { visible: true, timeout: 10000 }); await settle(1200);
  const runTxt = await pg.evaluate(() => [...document.querySelectorAll('#examView *')].filter(e => e.children.length === 0 && e.offsetParent !== null && !e.closest('[data-no-i18n]')).map(e => e.textContent).join('\n'));
  const runAr = (runTxt.match(/.*[؀-ۿ].*/g) || []).filter(x => !/\d{4}-\d{2}-\d{2}/.test(x));
  console.log('   نصوص عربية متبقية في الشاشة الجارية:', runAr.slice(0, 6).join(' | ') || 'لا شيء');
  ok('شاشة القاعة الجارية: عناوين البطاقات إنجليزية (الباقي بيانات المقرر)', !/المقرر|الشعبة|عدد الطلبة|الوقت المتبقي|القاعة/.test(runTxt), runAr.slice(0, 4).join(' | '));
  const g = await pg.evaluate(() => ({ dir: getComputedStyle(document.querySelector('#examView')).direction, hdr: document.querySelector('#displayPage .main-header .date-line, #displayPage .main-header #dateLine')?.textContent }));
  ok('اتجاه شاشة القاعة ltr والتاريخ إنجليزي', g.dir === 'ltr' && /[A-Za-z]{3,}/.test(g.hdr || ''), JSON.stringify(g));
  await pg.close();

  // أحجام وأزرار الرأس
  console.log('— أزرار الرأس');
  for (const [vw, vh, tag] of [[1440, 900, 'سطح المكتب'], [390, 844, 'الهاتف']]) {
    for (const lang of ['ar', 'en']) {
      pg = await newP(vw, vh, lang);
      await pg.goto(base + '/#admin', { waitUntil: 'load' }); await pg.waitForSelector('#loginBtn', { visible: true }); await settle(300);
      await pg.click('#loginBtn'); await pg.waitForSelector('#settingsPanel', { visible: true, timeout: 15000 }); await settle(700);
      const m = await pg.evaluate(() => [...document.querySelectorAll('#adminPage header.main-header .header-controls > *')].filter(e => e.offsetParent !== null).map(e => { const r = e.getBoundingClientRect(); return { id: e.id || e.className, w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.left), text: e.textContent.trim(), aria: e.getAttribute('aria-label') || e.title || '' }; }));
      const icons = m.filter(x => x.id !== 'adminIdentity');
      ok(`${tag}/${lang}: كل أزرار الرأس بحجم موحّد 34×34`, icons.length >= 4 && icons.every(x => x.w === 34 && x.h === 34), JSON.stringify(icons));
      const order = icons.slice().sort((a, b) => a.x - b.x).map(x => x.id);
      const iHome = order.findIndex(s => /home/i.test(s)), iLang = order.findIndex(s => /lang/i.test(s)), iFull = order.findIndex(s => /FullScreen|fullscreen/i.test(s)), iOut = order.findIndex(s => /logout/i.test(s));
      const pos = x => -x;   // الرأس بترتيب واحد في اللغتين: الشعار يمينًا والأزرار يسارًا، وأول الأزرار (الرئيسية) الأقرب للوسط
      const seq = [iHome, iLang, iFull, iOut].map(i => pos(icons.find(z => z.id === order[i]).x));
      ok(`${tag}/${lang}: الترتيب منطقي: رئيسية ← لغة ← ملء الشاشة ← خروج (الأخير)`, iHome >= 0 && iLang >= 0 && iFull >= 0 && iOut >= 0 && seq[0] < seq[1] && seq[1] < seq[2] && seq[2] < seq[3], order.join(','));
      const logoX = await pg.$eval('#adminPage header.main-header .college-logo', e => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; });
      ok(`${tag}/${lang}: الشعار على اليمين مهما كانت اللغة` + (vw < 500 ? ' (الهاتف: عمود واحد بالوسط كما كان)' : ''), vw < 500 ? Math.abs(logoX - vw / 2) < 8 : logoX > vw / 2, String(Math.round(logoX)));
      const out = m.find(x => /logout/i.test(x.id));
      ok(`${tag}/${lang}: زر الخروج رمز بلا نص وله اسم وصول`, out && out.text === '' && out.aria.length > 1, JSON.stringify(out));
      if (vw === 1440 && lang === 'en') {
        const t = await pg.$eval('#adminLogoutBtn', e => e.getAttribute('aria-label') + '|' + e.title);
        ok('زر الخروج: التسمية والتلميح بالإنجليزية', !AR.test(t) && /log ?out|sign ?out|exit/i.test(t), t);
      }
      if (vw === 1440 && lang === 'ar') {
        await pg.click('#adminLogoutBtn'); await settle(900);
        ok('الضغط على رمز الخروج يُنهي الجلسة ويعيد لشاشة الدخول', await pg.$eval('#loginBtn', e => e.offsetParent !== null).catch(() => false));
      }
      await pg.close();
    }
  }
  // صفحة الدعم + شاشة الدخول: وجود زر اللغة وحجمه
  pg = await newP(1440, 900);
  await pg.goto(base + '/#admin', { waitUntil: 'load' }); await pg.waitForSelector('#loginBtn', { visible: true }); await settle(300);
  await pg.click('#loginBtn'); await pg.waitForSelector('#settingsPanel', { visible: true, timeout: 15000 }); await settle(500);
  await pg.evaluate(() => document.getElementById('adminOpenSupportBtn').click()); await settle(1200);
  const sup = await pg.evaluate(() => [...document.querySelectorAll('#supportPage header.main-header .header-controls > *')].filter(e => e.offsetParent !== null).map(e => { const r = e.getBoundingClientRect(); return { id: e.id || e.className, w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.left), text: e.textContent.trim() }; }));
  ok('صفحة الدعم: زر اللغة وزر الخروج (رمز) موجودان بحجم 34×34', sup.some(x => /lang/.test(x.id) && x.w === 34 && x.h === 34) && sup.some(x => /logout/i.test(x.id) && x.w === 34 && x.h === 34 && x.text === ''), JSON.stringify(sup));
  await pg.close();

  // لوحة الإدارة بالإنجليزية: مصفوفة الصلاحيات + مسح قاعدة البيانات + الإحصائيات والمعاينة
  console.log('— لوحة الإدارة والتقرير بالإنجليزية');
  pg = await newP(1440, 1000, 'en');
  await pg.goto(base + '/#admin', { waitUntil: 'load' }); await pg.waitForSelector('#loginBtn', { visible: true }); await settle(300);
  await pg.click('#loginBtn'); await pg.waitForSelector('#settingsPanel', { visible: true, timeout: 15000 }); await settle(700);
  const adm = await pg.evaluate(() => ({ dir: getComputedStyle(document.querySelector('#settingsPanel')).direction, who: document.getElementById('adminIdentity').textContent }));
  ok('الإدارة: الاتجاه ltr واسم الدور بالإنجليزية واسم المالك بترجمته الثابتة', adm.dir === 'ltr' && /System manager/.test(adm.who) && /Ahmed Arafat/.test(adm.who) && !AR.test(adm.who), JSON.stringify(adm));
  await pg.evaluate(() => document.querySelector('[data-settings-section-target="exam-file"]').click()); await settle(500);
  await pg.click('#clearExamDataBtn').catch(() => {}); await settle(500);
  const modal = await pg.evaluate(() => { const m = document.querySelector('#confirmModal'); return m && !m.classList.contains('hidden') ? m.innerText + ' ' + ((document.getElementById('confirmModalInput') || {}).placeholder || '') : ''; });
  ok('نافذة تأكيد التفريغ بالإنجليزية بلا عربي', modal.length > 10 && !AR.test(modal), modal.replace(/\n/g, ' / ').slice(0, 200));
  const yesState = async w => { await pg.$eval('#confirmModalInput', e => { e.value = ''; }); await pg.type('#confirmModalInput', w); await settle(150); return pg.$eval('#confirmYesBtn', b => !b.disabled); };
  ok('التفريغ بالإنجليزية: كلمة «clear» بأي حالة أحرف تُفعّل الزر، وكلمة خاطئة لا تفعّله', (await yesState('Clear')) && (await yesState('clear')) && !(await yesState('clea')) && !(await yesState('delete')));
  ok('التفريغ بالإنجليزية: الكلمة العربية ما زالت مقبولة', await yesState('تفريغ'));
  await pg.evaluate(() => { const b = document.getElementById('confirmNoBtn'); if (b) b.click(); }); await settle(300);
  await pg.evaluate(() => document.querySelector('[data-settings-section-target="statistics"]').click()); await settle(2500);
  await pg.click('[data-act="pdf"]').catch(() => {}); await settle(3500);
  const ov = await pg.evaluate(() => { const f = document.querySelector('.st-overlay iframe'); if (!f) return null; const d = f.contentDocument; return { lang: d.documentElement.lang, dir: d.documentElement.dir, pages: d.querySelectorAll('.page').length, head: (d.querySelector('.run-head') || {}).innerText || '', h1: (d.querySelector('h1') || {}).textContent || '' }; });
  ok('معاينة PDF بالإنجليزية: lang=en dir=ltr وصفحات وترويسة إنجليزية', ov && ov.lang === 'en' && ov.dir === 'ltr' && ov.pages >= 1 && !AR.test(ov.head) && !AR.test(ov.h1), JSON.stringify(ov));
  const lp = await pg.evaluate(() => { const d = document.querySelector('.st-overlay iframe').contentDocument; const pgEl = d.querySelector('.page'), im = d.querySelector('.run-head img'), rn = d.querySelector('.run-head .rt'); if (!pgEl || !im || !rn) return null; const P = pgEl.getBoundingClientRect(), a = im.getBoundingClientRect(), b = rn.getBoundingClientRect(); return { logoLeft: a.left + a.width / 2 < P.left + P.width / 2, titleRight: b.left + b.width / 2 > P.left + P.width / 2 }; });
  ok('تقرير PDF بالإنجليزية: الشعار يسارًا وعنوان التقرير يمينًا (التصميم المعكوس المعتمد)', lp && lp.logoLeft && lp.titleRight, JSON.stringify(lp));
  await pg.screenshot({ path: path.join(L.ROOT, '_preview', 'e2e', 'en-report-preview.png') }).catch(() => {});
  ok('لا أخطاء في وحدة التحكم (الإنجليزية)', pg.__errors.length === 0, pg.__errors.join(' | '));
  await pg.close();

  await browser.close(); server.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} اختبارًا ناجحًا`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(2); });
