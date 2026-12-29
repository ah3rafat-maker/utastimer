'use strict';
process.env.TZ = 'Asia/Muscat';
const http = require('http'), fs = require('fs'), path = require('path');
const puppeteer = require('puppeteer-core');
const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(ROOT, '_preview', 'e2e'); fs.mkdirSync(OUT, { recursive: true });
const seed = require('./seed.js')(7);
const S = require('../../stats-engine.js');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.json': 'application/json' };
const results = []; let failed = 0;
const ok = (name, cond, extra) => { results.push([cond ? 'PASS' : 'FAIL', name, extra || '']); if (!cond) failed++; console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : '  → ' + (extra || ''))); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---- مرجع مستقل بالقوة الغاشمة (لا يستخدم stats-engine) ----
function brute(d, dayFilter) {
  const latest = new Map();
  d.reports.slice().sort((a, b) => a.submittedAtMs - b.submittedAtMs).forEach(r => r.details.forEach(x => latest.set(x.examKey, x.absenceCount)));
  let students = 0, absent = 0, rep = 0;
  d.exams.forEach(e => { if (dayFilter && e.date !== dayFilter) return; students += e.students; const k = d.key(e); if (latest.has(k)) { absent += latest.get(k); rep += e.students; } });
  return { students, absent, rep, rate: rep ? absent / rep * 100 : null };
}

(async () => {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    if (p === '/__probe-eval.js' && process.env.CSP === '1') { res.writeHead(200, { 'content-type': MIME['.js'] }); return res.end("try { new Function('return 1')(); window.__EV = 'allowed'; } catch (e) { window.__EV = 'blocked'; }"); }
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || /node_modules|\/tests\//.test(f) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('nf'); }
    const hdr = { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' };
    if (process.env.CSP === '1') {   // نفس ترويسات vercel.json (عدا ما يخص HTTPS لأن الاختبار على http محلي)
      JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')).headers[0].headers.forEach(h => {
        if (/^Strict-Transport/i.test(h.key)) return;
        hdr[h.key] = h.value.replace(/;?\s*upgrade-insecure-requests/, '');
      });
    }
    res.writeHead(200, hdr); fs.createReadStream(f).pipe(res);
  }).listen(0);
  const port = server.address().port, base = `http://127.0.0.1:${port}`;
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu', '--lang=ar', `--user-data-dir=/tmp/chrome-e2e-${Date.now()}`] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 1000 });
  const errors = [];
  page.on('dialog', d => { errors.push('dialog: ' + d.message()); d.dismiss().catch(() => {}); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const fake = fs.readFileSync(path.join(__dirname, 'fake-firebase.js'), 'utf8');
  await page.setRequestInterception(true);
  page.on('request', req => {
    const u = req.url();
    if (/firebase-app-compat\.js/.test(u)) return req.respond({ status: 200, contentType: 'text/javascript', body: fake });
    if (/firebase-(firestore|auth)-compat\.js/.test(u)) return req.respond({ status: 200, contentType: 'text/javascript', body: '/* stub */' });
    req.continue();
  });
  await page.evaluateOnNewDocument((docs, nowMs) => {
    window.__SEED__ = docs; window.__CSP__ = [];
    document.addEventListener('securitypolicyviolation', e => window.__CSP__.push(e.violatedDirective + ' ' + e.blockedURI));
    const R = Date, start = R.now();
    class FD extends R { constructor(...a) { if (a.length === 0) super(nowMs + (R.now() - start)); else super(...a); } static now() { return nowMs + (R.now() - start); } }
    window.Date = FD;
  }, seed.docs, seed.data.now.getTime());

  console.log('— تحميل الصفحة وتسجيل دخول الأدمن');
  await page.goto(base + '/#admin', { waitUntil: 'load' });
  await page.waitForSelector('#loginBtn', { visible: true, timeout: 15000 });
  await page.screenshot({ path: path.join(OUT, '01-login.png') });
  await page.click('#loginBtn');
  await page.waitForSelector('[data-settings-section-target="statistics"]', { visible: true, timeout: 15000 });
  ok('دخول الأدمن (Google وهمي) يُظهر لوحة الإعدادات', true);
  const navTxt = await page.$eval('[data-settings-section-target="statistics"]', e => e.textContent.trim());
  ok('عنوان القسم «الإحصائيات والتقارير»', navTxt === 'الإحصائيات والتقارير', navTxt);

  console.log('— لوحة الإحصائيات');
  await page.click('[data-settings-section-target="statistics"]');
  await page.waitForSelector('#statsRoot .st-kpis', { visible: true, timeout: 15000 });
  const kpis = await page.$$eval('.st-kpi', els => els.map(e => ({ l: e.querySelector('.l').textContent, v: e.querySelector('strong').textContent })));
  const B = brute(seed.data, null);
  const byLabel = Object.fromEntries(kpis.map(k => [k.l, k.v]));
  const fmt = n => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  ok('مؤشر الطلبة المسجلين يطابق المرجع المستقل', byLabel['الطلبة المسجلون'] === fmt(B.students), `${byLabel['الطلبة المسجلون']} vs ${fmt(B.students)}`);
  ok('مؤشر إجمالي الغياب يطابق المرجع المستقل', byLabel['إجمالي الغياب'] === fmt(B.absent), `${byLabel['إجمالي الغياب']} vs ${fmt(B.absent)}`);
  ok('نسبة الغياب تطابق المرجع المستقل', byLabel['نسبة الغياب'] === B.rate.toFixed(2) + '%', `${byLabel['نسبة الغياب']} vs ${B.rate.toFixed(2)}%`);
  await page.screenshot({ path: path.join(OUT, '02-stats-overview.png'), fullPage: false });

  console.log('— الفلاتر');
  const firstDay = seed.data.exams.map(e => e.date).sort()[0];
  await page.select('[data-f="scope"]', 'day');
  await page.waitForSelector('[data-f="day"]');
  await page.select('[data-f="day"]', firstDay);
  await sleep(200);
  const k2 = Object.fromEntries((await page.$$eval('.st-kpi', els => els.map(e => [e.querySelector('.l').textContent, e.querySelector('strong').textContent]))));
  const B2 = brute(seed.data, firstDay);
  ok('فلتر «يوم محدد»: الطلبة', k2['الطلبة المسجلون'] === fmt(B2.students), `${k2['الطلبة المسجلون']} vs ${fmt(B2.students)}`);
  ok('فلتر «يوم محدد»: الغياب', k2['إجمالي الغياب'] === fmt(B2.absent), `${k2['إجمالي الغياب']} vs ${fmt(B2.absent)}`);
  await page.select('[data-f="hall"]', 'A1'); await sleep(200);
  const k3 = Object.fromEntries((await page.$$eval('.st-kpi', els => els.map(e => [e.querySelector('.l').textContent, e.querySelector('strong').textContent]))));
  const exA1 = seed.data.exams.filter(e => e.date === firstDay && e.hall === 'A1').reduce((s, e) => s + e.students, 0);
  ok('فلتر القاعة A1 + اليوم: الطلبة', k3['الطلبة المسجلون'] === fmt(exA1), `${k3['الطلبة المسجلون']} vs ${exA1}`);
  await page.click('[data-act="reset"]'); await sleep(200);
  ok('إعادة الضبط تعيد الأرقام الكلية', (await page.$eval('.st-kpi strong', e => e.textContent)) === fmt(B.students));

  console.log('— التبويبات');
  for (const [tab, sel] of [['days', 'table.dt'], ['halls', 'table.dt'], ['courses', 'table.dt'], ['absence', 'table.dt'], ['support', 'table.dt'], ['schedule', 'table.dt']]) {
    await page.click(`[data-tab="${tab}"]`); await sleep(150);
    const n = await page.$$eval('.st-panel ' + sel + ' tbody tr', r => r.length);
    ok(`تبويب ${tab} يعرض صفوفًا`, n > 0, 'rows=' + n);
  }
  await page.click('[data-tab="courses"]'); await sleep(150);
  await page.screenshot({ path: path.join(OUT, '03-stats-courses.png') });
  await page.click('[data-tab="overview"]'); await sleep(150);
  await page.screenshot({ path: path.join(OUT, '02b-stats-overview-charts.png'), fullPage: false });

  console.log('— المعاينة والتصدير');
  await page.evaluate(() => document.querySelector('.st-builder').scrollIntoView());
  await page.click('input[name="stPreset"][value="absence"]'); await sleep(150);
  await page.click('[data-act="pdf"]');
  await page.waitForSelector('.st-frame', { visible: true });
  await sleep(800);
  const srcdoc = await page.$eval('.st-frame', f => f.srcdoc);
  ok('المعاينة تحتوي رقم التقرير وبصمة البيانات', /UTAS-\d{8}-\d{4}-[0-9A-F]{4}/.test(srcdoc) && /بصمة البيانات/.test(srcdoc));
  ok('المعاينة لا تحتوي نصوصًا برمجية', !/<script/i.test(srcdoc));
  ok('المعاينة تحتوي اسم رئيس اللجنة من الإعدادات', srcdoc.includes('د. اسم رئيس اللجنة'));
  fs.writeFileSync(path.join(ROOT, '_preview', 'e2e-absence.html'), srcdoc.replace(/(src|url\()(['"]?)(?:https?:\/\/127\.0\.0\.1:\d+\/)/g, '$1$2../'));
  await page.screenshot({ path: path.join(OUT, '04-preview-overlay.png') });
  const frameText = await page.$eval('.st-frame', f => f.contentDocument.body.innerText);
  ok('نص المعاينة يتضمن «الملخص التنفيذي»', /الملخص التنفيذي/.test(frameText));
  await page.click('[data-ov="close"]');
  ok('إغلاق المعاينة', (await page.$('.st-overlay')) === null);

  const client = await page.target().createCDPSession();
  const dl = path.join(OUT, 'downloads'); fs.rmSync(dl, { recursive: true, force: true }); fs.mkdirSync(dl, { recursive: true });
  await client.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dl });
  await page.click('input[name="stPreset"][value="full"]'); await sleep(150);
  await page.evaluate(() => document.querySelector('[data-act="xlsx"]').click());
  let xl = null; for (let i = 0; i < 60; i++) { const fs_ = fs.readdirSync(dl).filter(f => f.endsWith('.xlsx')); if (fs_.length) { xl = fs_[0]; break; } await sleep(250); }
  ok('تنزيل ملف Excel', !!xl, 'files=' + fs.readdirSync(dl).join(','));
  if (xl) {
    const ExcelJS = require('exceljs'); const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(path.join(dl, xl));
    ok('المصنف يحتوي ورقة الملخص وورقة اليوم', !!wb.getWorksheet('الملخص') && !!wb.getWorksheet('حسب اليوم'), wb.worksheets.map(w => w.name).join('|'));
    const ws = wb.getWorksheet('حسب اليوم'); let tot = null; ws.eachRow((r, n) => { if (n >= 6 && r.getCell(1).value === 'الإجمالي') tot = r; });
    const v = c => (c && typeof c.value === 'object' && c.value && 'result' in c.value) ? c.value.result : c.value;
    ok('إجمالي الغياب في Excel يطابق المرجع', tot && v(tot.getCell(7)) === B.absent, tot && v(tot.getCell(7)));
    ok('إجمالي الطلبة في Excel يطابق المرجع', tot && v(tot.getCell(5)) === B.students, tot && v(tot.getCell(5)));
    ok('الورقة من اليمين لليسار', ws.views[0].rightToLeft === true);
  }
  await page.click('[data-tab="courses"]');
  await page.evaluate(() => document.querySelector('[data-act="csv"]').click());
  let csv = null; for (let i = 0; i < 40; i++) { const c = fs.readdirSync(dl).filter(f => f.endsWith('.csv')); if (c.length) { csv = c[0]; break; } await sleep(250); }
  ok('تنزيل CSV', !!csv);
  if (csv) { const txt = fs.readFileSync(path.join(dl, csv), 'utf8'); ok('CSV بترميز UTF-8 مع BOM وترويسة عربية', txt.charCodeAt(0) === 0xFEFF && /الرمز/.test(txt)); }

  console.log('— الخروج');
  await page.evaluate(() => { location.hash = ''; });
  await sleep(700);
  const rootEmpty = await page.$eval('#statsRoot', e => e.innerHTML.trim() === '').catch(() => true);
  ok('تُفرَّغ لوحة الإحصائيات عند مغادرة الإعدادات (خروج الأدمن)', rootEmpty);
  const signedOut = await page.evaluate(() => { try { return window.firebase.auth().currentUser === null; } catch (e) { return false; } });
  ok('يُسجَّل خروج الأدمن من Auth عند مغادرة الإعدادات', signedOut);

  if (process.env.CSP === '1') {   // اختبار ضابط: السياسة مطبّقة فعلًا (eval وسكربت مضمّن ممنوعان)
    await page.evaluate(() => new Promise(r => { const sc = document.createElement('script'); sc.src = '/__probe-eval.js'; sc.onload = sc.onerror = () => r(); document.head.appendChild(sc); }));
    const probe = await page.evaluate(() => { let inl = 'allowed'; window.__PROBE__ = 0; const sc = document.createElement('script'); sc.textContent = 'window.__PROBE__=1'; document.head.appendChild(sc); if (window.__PROBE__ !== 1) inl = 'blocked'; return { ev: window.__EV, inl }; });
    ok('ضابط CSP: eval ممنوع', probe.ev === 'blocked', JSON.stringify(probe));
    ok('ضابط CSP: السكربت المضمّن ممنوع (حماية XSS)', probe.inl === 'blocked', JSON.stringify(probe));
    await page.evaluate(() => { window.__CSP__ = []; });
  }
  const csp = await page.evaluate(() => window.__CSP__ || []);
  ok('لا مخالفات لسياسة CSP' + (process.env.CSP === '1' ? ' (ترويسات vercel.json مفعّلة)' : ' (غير مفعّلة في هذا التشغيل)'), csp.length === 0, csp.slice(0, 5).join(' || '));
  const real = errors.filter(e => !/favicon|DevTools|Failed to load resource.*(404)|Executing inline script violates|Evaluating a string as JavaScript violates/.test(e));
  ok('لا أخطاء في وحدة التحكم', real.length === 0, real.slice(0, 5).join(' || '));
  await browser.close(); server.close();
  console.log(`\n${results.length - failed}/${results.length} اختبارًا ناجحًا`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(2); });
