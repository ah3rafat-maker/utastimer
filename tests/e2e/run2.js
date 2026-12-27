'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const L = require('./lib.js');
const seed = require('./seed.js')(7);
const results = []; let failed = 0;
const ok = (name, cond, extra) => { results.push(cond); if (!cond) failed++; console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : '  → ' + (extra || ''))); };
const subset = (keys, allowed) => keys.every(k => allowed.includes(k));
const hasAll = (keys, req) => !req || req.every(k => keys.includes(k));
const RK = L.rulesKeys();
const pbkdf2 = code => crypto.pbkdf2Sync(Buffer.from(code), Buffer.from('utas-exam-timer/support-code/v1'), 150000, 32, 'sha256').toString('hex');
const NOW = seed.data.now.getTime();
const OUT = path.join(L.ROOT, '_preview', 'e2e'); fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const { server, base } = L.startServer();
  const browser = await L.launch();

  // ============================================================ 1) شاشة القاعة (الكشك)
  console.log('— شاشة القاعة: لا كتابة عند التحميل + مطابقة الحمولات للقواعد');
  const k = await L.newPage(browser, seed.docs, NOW);
  await k.goto(base + '/', { waitUntil: 'load' });
  await k.waitForSelector('#hallSelect', { visible: true, timeout: 15000 });
  await L.sleep(1500);
  let w = await L.writes(k);
  ok('تحميل شاشة القاعة لا يكتب شيئًا في Firestore (إصلاح ثغرة الكتابة التلقائية)', w.length === 0, JSON.stringify(w.map(x => x[1])));
  ok('لا يوجد أي مستند أُنشئ في examData/settings من الزائر', !w.some(x => /^(examData|settings)\//.test(x[1])));
  const hallOpts = await k.$$eval('#hallSelect option', o => o.map(x => x.value).filter(Boolean));
  const runningHalls = [...new Set(seed.data.exams.filter(e => e.date === '2026-12-16' && e.periodRaw.startsWith('11:30')).map(e => e.hall))];
  ok('القاعات المتاحة الآن = قاعات الفترة الجارية فقط', hallOpts.length > 0 && hallOpts.every(h => runningHalls.includes(h)), hallOpts.join(',') + ' vs ' + runningHalls.join(','));
  const hall = hallOpts[0];
  await k.select('#hallSelect', hall);
  await k.waitForSelector('#examView', { visible: true, timeout: 10000 });
  await L.sleep(800);
  w = await L.writes(k);
  const lock = w.find(x => x[1].startsWith('hallLocks/'));
  ok('فتح القاعة ينشئ قفل قاعة', !!lock);
  if (lock) ok('حقول قفل القاعة ضمن القائمة المسموحة في القواعد', subset(Object.keys(lock[2]), RK.hallLocks.only), Object.keys(lock[2]).join(','));
  await k.screenshot({ path: path.join(OUT, '10-kiosk.png') });

  // استدعاء لجنة الدعم
  await k.evaluate(async () => { currentSupportDraft = { hall: currentHall, type: 'استدعاء مراقب', gender: '', teacherReason: '' }; await submitSupportRequest(); });
  await L.sleep(400);
  w = await L.writes(k);
  const call = w.find(x => x[1].startsWith('supportRequests/') && x[2] && x[2].type === 'استدعاء مراقب');
  ok('إرسال استدعاء ينشئ طلبًا', !!call);
  if (call) { const ks = Object.keys(call[2]); ok('حقول الاستدعاء ضمن المسموح في القواعد', subset(ks, RK.supportRequests.only), ks.join(',')); ok('حقول الاستدعاء تشمل المطلوبة', hasAll(ks, RK.supportRequests.all)); }
  const sent = await k.evaluate(() => JSON.parse(localStorage.getItem('finalExamTimer.sentRequests') || '{}'));
  ok('الشاشة تتذكر معرّف طلبها (لمتابعة الاستلام بدون قراءة القائمة)', Object.keys(sent).length >= 1);

  // تسجيل الغياب
  await k.waitForSelector('#attendanceModal:not(.hidden)', { timeout: 20000 }).catch(() => {});
  const modalOpen = await k.$eval('#attendanceModal', e => !e.classList.contains('hidden')).catch(() => false);
  ok('نافذة تسجيل الغياب تظهر بعد مهلة الغياب', modalOpen);
  if (modalOpen) {
    const inputs = await k.$$('#attendanceRows input[data-absence-input]');
    let expectAbs = 0;
    for (let i = 0; i < inputs.length; i++) { const v = i === 0 ? 2 : (i === 1 ? 1 : 0); expectAbs += v; await inputs[i].click({ clickCount: 3 }); await inputs[i].type(String(v)); }
    // قيمة تتجاوز الطلبة يجب أن تُرفض
    await k.click('#attendanceSubmitBtn'); await L.sleep(900);
    w = await L.writes(k);
    const rep = w.find(x => x[1].startsWith('attendanceReports/'));
    ok('إرسال الغياب ينشئ تقريرًا', !!rep);
    if (rep) {
      const ks = Object.keys(rep[2]);
      ok('حقول تقرير الغياب ضمن المسموح في القواعد', subset(ks, RK.attendanceReports.only), ks.join(','));
      ok('حقول تقرير الغياب تشمل المطلوبة', hasAll(ks, RK.attendanceReports.all));
      ok('مجموع الغياب في التقرير = المُدخَل', rep[2].totalAbsence === expectAbs, rep[2].totalAbsence + ' vs ' + expectAbs);
      ok('details ≤ 60 عنصرًا', rep[2].details.length <= 60);
    }
    const absReqs = w.filter(x => x[1].startsWith('supportRequests/absence_'));
    ok('بلاغات الغياب حقولها مطابقة للقواعد', absReqs.length > 0 && absReqs.every(x => subset(Object.keys(x[2]), RK.supportRequests.only) && hasAll(Object.keys(x[2]), RK.supportRequests.all)));
    await k.screenshot({ path: path.join(OUT, '11-kiosk-after-absence.png') });
  }
  // فحص كل كتابات الشاشة: لا مسار خارج المسموح
  w = await L.writes(k);
  const badPaths = w.filter(x => !/^(hallLocks|supportRequests|attendanceReports)\//.test(x[1]));
  ok('كل كتابات الشاشة محصورة في hallLocks/supportRequests/attendanceReports', badPaths.length === 0, JSON.stringify(badPaths.map(x => x[1])));
  ok('لا أخطاء في وحدة التحكم (الشاشة)', k.__errors.filter(e => !/favicon|404/.test(e)).length === 0, k.__errors.slice(0, 4).join(' || '));
  await k.__ctx.close();

  // ============================================================ 2) إعداد رمز الدعم من الأدمن ثم دخول لجنة الدعم
  console.log('— رمز لجنة الدعم: الحفظ (أدمن) ثم الدخول (لجنة) يتطابقان');
  const ownerDocs = Object.assign({}, seed.docs);
  const a = await L.newPage(browser, ownerDocs, NOW);
  await a.goto(base + '/#admin', { waitUntil: 'load' });
  await a.waitForSelector('#loginBtn', { visible: true });
  await a.click('#loginBtn');
  await a.waitForSelector('[data-settings-section-target="platform"]', { visible: true, timeout: 15000 });
  await a.click('[data-settings-section-target="platform"]');
  await a.waitForSelector('#supportNewCodeInput', { visible: true });
  ok('حقل «الرمز الحالي» القديم أُزيل', (await a.$('#supportCurrentCodeInput')) === null);
  await a.type('#supportNewCodeInput', 'abc'); await a.type('#supportConfirmCodeInput', 'abc');
  await a.click('#saveSupportCodeBtn'); await L.sleep(500);
  ok('رمز ضعيف (قصير) يُرفض ولا يُكتب', (await L.dbGet(a, 'private/supportAccess')) === null);
  const GOOD = 'Utas#Exam-2026';
  for (const sel of ['#supportNewCodeInput', '#supportConfirmCodeInput']) { await a.click(sel, { clickCount: 3 }); await a.keyboard.press('Backspace'); }
  await a.type('#supportNewCodeInput', GOOD); await a.type('#supportConfirmCodeInput', GOOD);
  await a.click('#saveSupportCodeBtn'); await L.sleep(1500);
  const acc = await L.dbGet(a, 'private/supportAccess');
  ok('حُفظت بصمة الرمز في private/supportAccess', !!acc && /^[0-9a-f]{64}$/.test(acc.codeHash || ''));
  if (acc) { ok('البصمة تساوي PBKDF2 المحسوبة مستقلًا في Node', acc.codeHash === pbkdf2(GOOD)); ok('حقول supportAccess ضمن القواعد', subset(Object.keys(acc), RK.supportAccess.only), Object.keys(acc).join(',')); ok('لا يُخزَّن الرمز نفسه في أي مكان', !JSON.stringify([...(await a.evaluate(() => [...window.__DB__.entries()]))]).includes(GOOD)); }
  const cfg = await L.dbGet(a, 'settings/config');
  ok('settings/config لا تحتوي password ولا supportCode', cfg && !('password' in cfg) && !('supportCode' in cfg));
  const logs = await L.dbKeys(a, 'operationLogs');
  const lw = (await L.writes(a)).filter(x => x[1].startsWith('operationLogs/'));
  ok('سجل العمليات يكتب بحقول مسموحة', lw.length > 0 && lw.every(x => subset(Object.keys(x[2]), RK.operationLogs.only)), JSON.stringify(lw.map(x => Object.keys(x[2]))));
  ok('سجل العمليات لا يحتوي نص الرمز', !JSON.stringify(lw).includes(GOOD));
  const dbState = await a.evaluate(() => [...window.__DB__.entries()]);
  await a.__ctx.close();

  // دخول لجنة الدعم بعد ضبط الرمز
  const sdocs = {}; dbState.forEach(([kk, v]) => { sdocs[kk] = v; });
  const s = await L.newPage(browser, sdocs, NOW);
  const codeShown = () => s.$eval('#supportAccessCode', e => e.offsetParent !== null);
  await s.goto(base + '/#admin', { waitUntil: 'load' });
  await s.waitForSelector('#supportLoginToggle', { visible: true, timeout: 15000 });
  await L.sleep(500);
  ok('حقل رمز الشاشة مطوي افتراضيًا في صفحة الدخول', !(await codeShown()));
  ok('حقول الحساب ظاهرة قبل مدخل الشاشة', await s.evaluate(() => { const a = document.getElementById('staffEmailInput').getBoundingClientRect(), b = document.getElementById('supportLoginToggle').getBoundingClientRect(); return a.height > 0 && a.bottom < b.top; }));
  await s.click('#supportLoginToggle'); ok('الضغط يفتح خانة الرمز', await codeShown());
  await s.click('#supportLoginToggle'); ok('الضغط ثانية يطويها', !(await codeShown()));
  await s.goto('about:blank'); await s.goto(base + '/#support', { waitUntil: 'load' });
  await s.waitForSelector('#supportAccessCode', { visible: true, timeout: 15000 });
  ok('رابط الشاشة بلا جلسة يفتح خانة الرمز تلقائيًا', await codeShown());
  await s.evaluate(() => { window.__al = []; window.alert = m => { window.__al.push(String(m)); }; window.__DENY__ = ['supportSessions/']; });
  await s.type('#supportAccessCode', 'wrong-code-1'); await s.keyboard.press('Enter'); await L.sleep(2500);
  const al = await s.evaluate(() => window.__al);
  ok('رمز خاطئ عبر Enter: رسالة توجّه أصحاب الحسابات للبريد', al.length === 1 && /البريد الإلكتروني/.test(al[0]), JSON.stringify(al));
  ok('الرمز الخاطئ لا يفتح الشاشة', await codeShown());
  await s.evaluate(() => { window.__DENY__ = null; }); await s.$eval('#supportAccessCode', e => { e.value = ''; });
  await s.type('#supportAccessCode', GOOD);
  await s.click('#supportLoginBtn');
  await s.waitForSelector('#supportNotifications', { visible: true, timeout: 15000 });
  await L.sleep(1200);
  const sess = (await s.evaluate(() => [...window.__DB__.entries()].filter(([k]) => k.startsWith('supportSessions/'))));
  ok('أُنشئت جلسة دعم واحدة', sess.length === 1);
  if (sess.length) { const d = sess[0][1]; ok('بصمة الجلسة = بصمة الرمز المخزّنة', d.codeHash === pbkdf2(GOOD)); ok('حقول الجلسة ضمن القواعد', subset(Object.keys(d), RK.supportSessions.only), Object.keys(d).join(',')); const exp = d.expiresAt && (typeof d.expiresAt === 'number' ? d.expiresAt : (d.expiresAt.ms !== undefined ? d.expiresAt.ms : d.expiresAt.__ts)); ok('مدة الجلسة ≤ 12 ساعة', exp && (exp - NOW) <= 12 * 3600 * 1000 + 60000 && exp > NOW, exp - NOW); }
  const bodyTxt = await s.$eval('#supportPage', e => e.innerText);
  ok('صفحة الدعم تعرض بياناتها بعد الدخول', /لجنة|الاستدعاءات|الإشعارات/.test(bodyTxt));
  await s.screenshot({ path: path.join(OUT, '12-support-page.png') });
  ok('لا يوجد زر/محتوى للمسؤول داخل جلسة الدعم', !(await s.$eval('#settingsPanel', e => e.offsetParent !== null).catch(() => false)));
  await s.click('#supportLogoutBtn'); await L.sleep(800);
  const sess2 = (await s.evaluate(() => [...window.__DB__.entries()].filter(([k]) => k.startsWith('supportSessions/'))));
  ok('تسجيل خروج الدعم يحذف الجلسة', sess2.length === 0);
  ok('بعد الخروج يعود مدخل الشاشة مطويًا', !(await codeShown()));
  ok('لا أخطاء في وحدة التحكم (الدعم)', s.__errors.filter(e => !/favicon|404/.test(e)).length === 0, s.__errors.slice(0, 4).join(' || '));
  await s.__ctx.close();

  // ============================================================ 3) حساب Google آخر (لم يعد هناك «أدمن Google» ثانٍ: المالك فقط)
  console.log('— حساب Google غير المالك (حتى لو كان له مستند قديم في admins)');
  const adminDocs = Object.assign({}, seed.docs, { 'admins/second@example.com': { email: 'second@example.com', role: 'admin', createdAt: NOW } });
  const b = await L.newPage(browser, adminDocs, NOW, { adminEmail: 'second@example.com' });
  await b.goto(base + '/#admin', { waitUntil: 'load' });
  await b.waitForSelector('#loginBtn', { visible: true });
  await b.click('#loginBtn'); await L.sleep(2000);
  ok('حساب Google غير المالك لا يرى لوحة الإعدادات رغم وجود مستند admins قديم', !(await b.$eval('#settingsPanel', e => e.offsetParent !== null).catch(() => false)));
  ok('ويُسجَّل خروجه', await b.evaluate(() => window.firebase.auth().currentUser === null));
  ok('بلا كتابات', (await L.writes(b)).length === 0);
  await b.__ctx.close();

  // ============================================================ 4) غير مصرّح له
  console.log('— حساب Google غير مسجّل أدمن');
  const c = await L.newPage(browser, seed.docs, NOW, { adminEmail: 'stranger@example.com' });
  await c.goto(base + '/#admin', { waitUntil: 'load' });
  await c.waitForSelector('#loginBtn', { visible: true });
  await c.click('#loginBtn'); await L.sleep(2000);
  const panelShown = await c.$eval('#settingsPanel', e => e.offsetParent !== null).catch(() => false);
  ok('حساب غير مسجّل لا يرى لوحة الإعدادات', !panelShown);
  const signedOut = await c.evaluate(() => window.firebase.auth().currentUser === null);
  ok('يُسجَّل خروجه تلقائيًا', signedOut);
  ok('لا كتابات من حساب غير مصرّح', (await L.writes(c)).length === 0, JSON.stringify((await L.writes(c)).map(x => x[1])));
  await c.__ctx.close();

  await browser.close(); server.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} اختبارًا ناجحًا`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(2); });
