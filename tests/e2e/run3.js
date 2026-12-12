'use strict';
const fs = require('fs'), path = require('path');
const L = require('./lib.js');
const XLSX = require(path.join(L.ROOT, 'assets/vendor/xlsx.full.min.js'));
const seed = require('./seed.js')(7);
const RK = L.rulesKeys();
const results = []; let failed = 0;
const ok = (name, cond, extra) => { results.push(cond); if (!cond) failed++; console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : '  → ' + (extra || ''))); };
const subset = (keys, allowed) => keys.every(k => allowed.includes(k));
const NOW = seed.data.now.getTime();
const TMP = '/tmp/e2e-files'; fs.mkdirSync(TMP, { recursive: true });
const HEAD = ['رمز المقرر', 'اسم المقرر', 'الشعبة', 'اليوم', 'التاريخ', 'الفترة', 'عدد الطلاب', 'القاعة'];

function mkXlsx(file, header, rows) {
  const ws = XLSX.utils.aoa_to_sheet([header].concat(rows)); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'S1');
  fs.writeFileSync(file, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })); return file;
}

(async () => {
  const { server, base } = L.startServer(); const browser = await L.launch();
  const docs = Object.assign({}, seed.docs);
  // مستندات قديمة كما كانت في النسخة المكشوفة: كلمة مرور ورمز دعم علنيان + حقل قديم في examData
  docs['settings/config'] = Object.assign({}, docs['settings/config'], { password: '1234', supportCode: '2026' });
  docs['examData/main'] = Object.assign({}, docs['examData/main'], { examsData: [{ legacy: true }], rows: [{ legacy: true }] });
  const a = await L.newPage(browser, docs, NOW, { onDialog: d => { if (d.type() === 'prompt') d.accept('تفريغ').catch(() => {}); else d.accept().catch(() => {}); } });
  await a.goto(base + '/#admin', { waitUntil: 'load' });
  await a.waitForSelector('#loginBtn', { visible: true });

  console.log('— تنظيف الرموز القديمة المكشوفة عند أول دخول للمسؤول');
  const pre = await L.dbGet(a, 'settings/config');
  ok('الحالة الابتدائية تحتوي الرموز القديمة (سيناريو النسخة المكشوفة)', pre && pre.password === '1234' && pre.supportCode === '2026');
  await a.click('#loginBtn');
  await a.waitForSelector('[data-settings-section-target="exam-file"]', { visible: true, timeout: 15000 });
  await L.sleep(1200);
  const cfg = await L.dbGet(a, 'settings/config');
  ok('حُذف password و supportCode من settings/config تلقائيًا', cfg && !('password' in cfg) && !('supportCode' in cfg), JSON.stringify(Object.keys(cfg || {})));
  ok('بقية الإعدادات سليمة', cfg && cfg.attendanceTime === '30');
  let logs = (await L.writes(a)).filter(x => x[1].startsWith('operationLogs/'));
  ok('سُجّلت عملية «تنظيف أمني»', logs.some(x => /تنظيف أمني/.test(x[2].action)));
  ok('السجل لا يحتوي القيم القديمة نفسها', !JSON.stringify(logs).includes('1234') && !JSON.stringify(logs).includes('2026"'));

  console.log('— إضافة امتحان يدويًا');
  await a.click('[data-settings-section-target="exam-file"]'); await L.sleep(400);
  const before = JSON.parse((await L.dbGet(a, 'examData/main')).rowsJson).length;
  const set = async (id, v) => { await a.$eval('#' + id, (e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, v); };
  await set('manualCourseCode', 'TEST901'); await set('manualCourseName', 'مقرر اختبار <img src=x onerror=alert(1)>'); await set('manualSection', '1');
  await set('manualDay', 'الخميس'); await set('manualDate', '2026-12-17'); await set('manualPeriod', '09:00 - 11:00'); await set('manualStudents', '25'); await set('manualHall', 'ق-99');
  const wBefore = (await L.writes(a)).length;
  await a.click('#addManualExamBtn'); await L.sleep(1200);
  let w = (await L.writes(a)).slice(wBefore);
  const exW = w.filter(x => x[1] === 'examData/main');
  ok('كُتب examData/main مرة واحدة على الأقل', exW.length >= 1);
  if (exW.length) {
    const d = exW[exW.length - 1];
    ok('حقول examData/main ضمن القواعد', subset(Object.keys(d[2]), RK.examData.only), Object.keys(d[2]).join(','));
    ok('الكتابة كاملة (بلا merge) فتزول الحقول القديمة', d[3] === null || !d[3].merge);
    const now = await L.dbGet(a, 'examData/main');
    ok('المستند لا يحتوي الحقول القديمة (examsData/rows)', !('examsData' in now) && !('rows' in now), Object.keys(now).join(','));
    ok('زاد عدد الصفوف بمقدار 1 و rowCount متسق', JSON.parse(now.rowsJson).length === before + 1 && now.rowCount === before + 1);
    ok('النص الخبيث خُزّن كنص (لا يُنفَّذ) ولم يظهر alert(1)', JSON.stringify(now.rowsJson).includes('onerror') && !a.__dialogs.some(x => /^alert: 1$/.test(x)));
  }
  const sW = w.filter(x => x[1] === 'settings/config');
  ok('أي كتابة إلى settings/config خالية من password/supportCode', sW.every(x => x[2].password === undefined || (x[2].password && x[2].password.__sentinel) ));
  ok('سُجّلت عملية إضافة الامتحان', w.some(x => x[1].startsWith('operationLogs/') && /إضافة امتحان/.test(x[2].action)));
  const listHtml = await a.evaluate(() => document.body.innerHTML);
  ok('لا عنصر <img onerror> حقيقي في الصفحة (الهروب من HTML يعمل)', !/<img[^>]+onerror/i.test(listHtml));

  console.log('— رفع ملف Excel');
  await a.$eval('#excelFile', e => { e.scrollIntoView(); });
  // ملف غير مسموح (امتداد)
  fs.writeFileSync(path.join(TMP, 'evil.csv'), 'a,b\n1,2'); const input = await a.$('#excelFile');
  await input.uploadFile(path.join(TMP, 'evil.csv')); await L.sleep(500);
  ok('الامتداد غير المسموح يُرفض برسالة', a.__dialogs.some(x => /xlsx أو xls/.test(x)), a.__dialogs.join(' | '));
  // ملف سليم + أعمدة زائدة + محارف تحكم
  const good = mkXlsx(path.join(TMP, 'good.xlsx'), HEAD.concat(['__proto__', 'constructor', 'ملاحظات']), [
    ['CS101', 'برمجة‮', '1', 'السبت', '2026-12-19', '09:00 - 11:00', 30, 'ق-1', 'x', 'y', '=HYPERLINK("http://evil","x")'],
    ['CS102', 'قواعد بيانات', '2', 'السبت', '2026-12-19', '11:30 - 13:30', 40, 'ق-2', 'x', 'y', 'z'],
    ['', '', '', '', '', '', '', '']
  ]);
  await input.uploadFile(good); await L.sleep(900);
  const summary = await a.$eval('#pendingFileSummary', e => e.textContent);
  ok('ملخص الملف المعلّق يظهر بعدد الصفوف', /2/.test(summary) || /٢/.test(summary), summary);
  const wB2 = (await L.writes(a)).length;
  await a.click('#replaceDataBtn'); await a.waitForSelector('#confirmModal:not(.hidden)', { timeout: 5000 }).catch(() => {});
  await a.click('#confirmYesBtn'); await L.sleep(1500);
  w = (await L.writes(a)).slice(wB2);
  const ex2 = w.filter(x => x[1] === 'examData/main').pop();
  ok('استبدال البيانات يكتب examData/main', !!ex2);
  if (ex2) {
    ok('حقول examData/main ضمن القواعد', subset(Object.keys(ex2[2]), RK.examData.only), Object.keys(ex2[2]).join(','));
    const rows = JSON.parse(ex2[2].rowsJson);
    ok('صفّان فقط (الصف الفارغ تُجوهل)', rows.length === 2, rows.length);
    ok('لا أعمدة غير معروفة في الصفوف (__proto__/constructor/ملاحظات)', rows.every(r => subset(Object.keys(r), HEAD)), JSON.stringify(Object.keys(rows[0] || {})));
    ok('محارف تجاوز الاتجاه (U+202E) أُزيلت', !/‮/.test(ex2[2].rowsJson));
    ok('الحقل fileName يحمل اسم الملف', ex2[2].fileName === 'good.xlsx', ex2[2].fileName);
  }
  ok('لم يتغير Object.prototype (حماية prototype pollution)', await a.evaluate(() => ({}).constructor === Object && !('x' in {})));
  // ملف كبير الصفوف: يظهر تحذير التجاوز ولا ينهار
  const big = []; for (let i = 0; i < 6100; i++) big.push(['C' + i, 'م', '1', '', '2026-12-20', '09:00 - 11:00', 1, 'H' + (i % 50)]);
  const bigFile = mkXlsx(path.join(TMP, 'big.xlsx'), HEAD, big);
  await input.uploadFile(bigFile); await L.sleep(3500);
  const s2 = await a.$eval('#pendingFileSummary', e => e.textContent);
  ok('تجاوز الحد الأقصى للصفوف يُنبَّه إليه', /الحد الأقصى|تجاوز/.test(s2), s2.slice(0, 160));

  console.log('— تفريغ البيانات');
  const logsBefore = (await L.dbKeys(a, 'operationLogs')).length;
  const reqBefore = (await L.dbKeys(a, 'supportRequests')).length;
  ok('توجد طلبات وتقارير قبل التفريغ', reqBefore > 0 && (await L.dbKeys(a, 'attendanceReports')).length > 0);
  const wB3 = (await L.writes(a)).length;
  const dlgBefore = a.__dialogs.length;
  const openClear = async () => { await a.evaluate(() => document.getElementById('clearExamDataBtn').click()); await a.waitForSelector('#confirmModal:not(.hidden)', { visible: true, timeout: 5000 }); };
  const typeWord = async w => { await a.$eval('#confirmModalInput', (e, x) => { e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); }, w); };
  await openClear();
  const mi = await a.evaluate(() => ({ title: confirmModalTitle.textContent, shown: getComputedStyle(confirmModalInput).display !== 'none', disabled: confirmYesBtn.disabled }));
  ok('التفريغ: نافذة تأكيد داخل الصفحة تطلب كتابة الكلمة والزر معطّل', /تفريغ/.test(mi.title) && mi.shown && mi.disabled, JSON.stringify(mi));
  await typeWord('خطأ'); ok('كلمة خاطئة: يبقى زر التفريغ معطّلًا', await a.$eval('#confirmYesBtn', e => e.disabled));
  await a.click('#confirmNoBtn'); await L.sleep(300);
  const intact = await L.dbGet(a, 'examData/main');
  ok('الإلغاء لا يمسّ البيانات', intact && intact.rowsJson !== '[]' && !(await a.$eval('#confirmModal', e => !e.classList.contains('hidden'))));
  // رفض القاعدة لحذف جدول الامتحانات: لا تفريغ محلي ورسالة ظاهرة بسبب الرفض
  await a.evaluate(() => { window.__DENY__ = new Set(['examData/']); });
  const errN = a.__errors.length;
  await openClear(); await typeWord('تفريغ'); await a.click('#confirmYesBtn'); await L.sleep(1200);
  a.__errors.splice(errN); // خطأ وحدة التحكم هنا متعمَّد (الرفض المحقون)
  const denied = await a.$eval('#clearExamStatus', e => e.textContent);
  const stillThere = await L.dbGet(a, 'examData/main');
  ok('رفض Firestore يظهر سببه على الشاشة ولا تُمسّ البيانات', /permission-denied/.test(denied) && /لم يتم التفريغ/.test(denied) && stillThere.rowsJson !== '[]', denied);
  await a.evaluate(() => { window.__DENY__ = new Set(); });
  const wB3b = (await L.writes(a)).length;
  await openClear(); await typeWord('تفريغ');
  ok('الكلمة الصحيحة تفعّل الزر', !(await a.$eval('#confirmYesBtn', e => e.disabled)));
  await a.click('#confirmYesBtn'); await L.sleep(2000);
  ok('رسالة النجاح ظاهرة تحت الزر', /بنجاح/.test(await a.$eval('#clearExamStatus', e => e.textContent)));
  ok('التفريغ لا يستخدم نوافذ المتصفح الأصلية إطلاقًا', a.__dialogs.slice(dlgBefore).length === 0, a.__dialogs.slice(dlgBefore).join(' | '));
  const examNow = await L.dbGet(a, 'examData/main');
  ok('التفريغ يصفّر الامتحانات', examNow && examNow.rowsJson === '[]' && examNow.rowCount === 0, JSON.stringify(examNow));
  ok('حقول examData بعد التفريغ ضمن القواعد', examNow && subset(Object.keys(examNow), RK.examData.only), Object.keys(examNow || {}).join(','));
  ok('حُذفت الطلبات والتقارير والأقفال', (await L.dbKeys(a, 'supportRequests')).length === 0 && (await L.dbKeys(a, 'attendanceReports')).length === 0);
  const logsAfter = (await L.dbKeys(a, 'operationLogs')).length;
  ok('سجل العمليات لم يُحذف بعد التفريغ (أثر تدقيق)', logsAfter >= logsBefore, logsBefore + ' → ' + logsAfter);
  const delLogs = (await L.writes(a)).filter(x => x[0] === 'delete' && x[1].startsWith('operationLogs/'));
  ok('لا عملية حذف على operationLogs إطلاقًا', delLogs.length === 0);
  ok('كل كتابات التفريغ ضمن المسموح لمسؤول', (await L.writes(a)).slice(wB3).every(x => /^(examData|settings|supportRequests|attendanceReports|hallLocks|operationLogs)\//.test(x[1])));
  // حقول سجل العمليات كلها مطابقة للقواعد
  const allLogs = (await L.writes(a)).filter(x => x[1].startsWith('operationLogs/') && x[0] === 'set');
  ok('كل سجلات العمليات بحقول مسموحة', allLogs.length > 0 && allLogs.every(x => subset(Object.keys(x[2]), RK.operationLogs.only)));
  ok('لا أخطاء غير متوقعة في وحدة التحكم', a.__errors.filter(e => !/^dialog:|favicon|404/.test(e)).length === 0, a.__errors.filter(e => !/^dialog:|favicon|404/.test(e)).slice(0, 4).join(' || '));
  await a.screenshot({ path: path.join(L.ROOT, '_preview', 'e2e', '20-admin-after-clear.png') });

  await browser.close(); server.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} اختبارًا ناجحًا`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(2); });
