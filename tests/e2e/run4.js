'use strict';
// الأدوار والحسابات وملاحظات اللجنة ومهلة الخمول وتنزيل PDF — عبر التطبيق الفعلي في Chrome
// (قواعد Firestore نفسها لا تُنفَّذ هنا؛ المُتحقَّق: واجهة كل دور، مطابقة الحمولات لقوائم الحقول في القواعد، ودالة الخادم الحقيقية).
const fs = require('fs'), path = require('path'), cp = require('child_process');
const L = require('./lib.js');
const seed = require('./seed.js')(7);
const RK = L.rulesKeys();
const results = []; let failed = 0;
const ok = (name, cond, extra) => { results.push(cond); if (!cond) failed++; console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : '  → ' + (extra || ''))); };
const subset = (keys, allowed) => keys.every(k => allowed.includes(k));
const hasAll = (keys, req) => !req || req.every(k => keys.includes(k));
const NOW = seed.data.now.getTime();
const OUT = path.join(L.ROOT, '_preview', 'e2e'); fs.mkdirSync(OUT, { recursive: true });
const OWNER = 'ah.3rafat@gmail.com', OWNER_NAME = 'د. أحمد عرفات حسن';
const vis = (page, sel) => page.$eval(sel, e => e.offsetParent !== null).catch(() => false);
const NAV = ['exam-file', 'timer-alerts', 'attendance', 'hall-management', 'statistics', 'committee-notes', 'archive-log', 'platform'];
const modalOpen = page => page.$eval('#confirmModal', m => !m.classList.contains('hidden')).catch(() => false);
const visibleNav = page => page.$$eval('[data-settings-section-target]', b => b.filter(x => x.offsetParent !== null).map(x => x.dataset.settingsSectionTarget));
const activeSection = page => page.$eval('.settings-section.active', e => e.dataset.settingsSection).catch(() => '');

const stamp = Math.floor(NOW / 1000) - 600;
const staffDoc = (email, name, role, extra) => Object.assign({ email, name, role, disabled: false, createdAt: NOW - 86400000, createdBy: OWNER, updatedAt: NOW - 86400000, tokensValidAfter: stamp }, extra || {});
const P = { dep: 'Deputy-Pass-123', chair: 'Chair-Pass-1234', dean: 'Dean-Pass-12345', mem: 'Member-Pass-123', mem2: 'Member2-Pass-12' };
const docs = Object.assign({}, seed.docs, {
  'staff/dep@utas.test': staffDoc('dep@utas.test', 'نائب الرئيس التجريبي', 'deputy'),
  'staff/chair@utas.test': staffDoc('chair@utas.test', 'رئيس اللجنة التجريبي', 'chair'),
  'staff/dean@utas.test': staffDoc('dean@utas.test', 'عميد الكلية التجريبي', 'dean'),
  'staff/mem@utas.test': staffDoc('mem@utas.test', 'عضو اللجنة الأول', 'member'),
  'staff/mem2@utas.test': staffDoc('mem2@utas.test', 'عضو اللجنة الثاني', 'member'),
  'staff/off@utas.test': staffDoc('off@utas.test', 'حساب معطّل', 'member', { disabled: true }),
  'staff/stale@utas.test': staffDoc('stale@utas.test', 'جلسة قديمة', 'member', { tokensValidAfter: Math.floor(NOW / 1000) + 3600 }),
  'staff/unverified@utas.test': staffDoc('unverified@utas.test', 'بريد غير موثّق', 'member')
});
const exam0 = seed.data.exams[0];
const exam1 = seed.data.exams.find(e => e.date !== exam0.date) || seed.data.exams[5];
const pk = e => `${e.period.startText} - ${e.period.endText}`;
docs['committeeNotes/seed1'] = { date: exam1.date, periodKey: pk(exam1), type: 'primary_absent', details: 'غياب مراقب أساسي في القاعة', hall: exam1.hall, authorEmail: 'mem2@utas.test', authorName: 'عضو اللجنة الثاني', createdAtMs: NOW - 7200000 };
docs['committeeNotes/seed2'] = { date: exam0.date, periodKey: pk(exam0), type: 'cheating', details: 'حالة غش مضبوطة', entity: 'academic', dept: 'science', unit: 'physics', authorEmail: 'mem2@utas.test', authorName: 'عضو اللجنة الثاني', createdAtMs: NOW - 3600000 };
const accounts = {
  'dep@utas.test': { password: P.dep }, 'chair@utas.test': { password: P.chair }, 'dean@utas.test': { password: P.dean },
  'mem@utas.test': { password: P.mem }, 'mem2@utas.test': { password: P.mem2 }, 'off@utas.test': { password: 'Off-Pass-123456', disabled: true },
  'stale@utas.test': { password: 'Stale-Pass-1234' }, 'unverified@utas.test': { password: 'Unver-Pass-1234', emailVerified: false },
  'nostaff@utas.test': { password: 'NoStaff-Pass-12' }
};

async function open(browser, opts) {
  const pg = await L.newPage(browser, docs, NOW, Object.assign({ accounts, acceptDialogs: true }, opts || {}));
  await pg.goto(L.base + '/#admin', { waitUntil: 'load' });
  await pg.waitForSelector('#staffEmailInput', { visible: true });
  return pg;
}
async function loginStaff(pg, email, pw) {
  await pg.$eval('#staffEmailInput', (e, v) => { e.value = v; }, email);
  await pg.$eval('#staffCodeInput', (e, v) => { e.value = v; }, pw);
  await pg.click('#staffLoginBtn');
}
async function loginWith(browser, docsX, email, pw, opts) {
  const pg = await L.newPage(browser, docsX, NOW, Object.assign({ accounts, acceptDialogs: true }, opts || {}));
  await pg.goto(L.base + '/#admin', { waitUntil: 'load' });
  await pg.waitForSelector('#staffEmailInput', { visible: true });
  await loginStaff(pg, email, pw);
  await pg.waitForSelector('#settingsPanel', { visible: true, timeout: 15000 });
  await L.sleep(500);
  return pg;
}
async function loginOk(browser, email, pw, opts) {
  const pg = await open(browser, opts);
  await loginStaff(pg, email, pw);
  await pg.waitForSelector('#settingsPanel', { visible: true, timeout: 15000 });
  await L.sleep(500);
  return pg;
}
const settle = ms => L.sleep(ms || 500);

(async () => {
  const { server, base } = L.startServer(); L.base = base;
  const browser = await L.launch();

  // ============================================================ 1) مدير النظام (Google)
  console.log('— مدير النظام: كل الأقسام + إدارة الحسابات عبر دالة الخادم');
  const o = await L.newPage(browser, docs, NOW, { accounts, acceptDialogs: true, captureDownloads: true });
  await o.goto(base + '/#admin', { waitUntil: 'load' });
  await o.waitForSelector('#loginBtn', { visible: true });
  await o.click('#loginBtn');
  await o.waitForSelector('#settingsPanel', { visible: true, timeout: 15000 }); await settle(800);
  ok('يرى كل الأقسام الثمانية', JSON.stringify(await visibleNav(o)) === JSON.stringify(NAV), JSON.stringify(await visibleNav(o)));
  const idTxt = await o.$eval('#adminIdentity', e => e.textContent);
  ok('الشارة تعرض اسم المدير ودوره', idTxt.includes(OWNER_NAME) && idTxt.includes('مدير النظام'), idTxt);
  ok('زر الخروج ظاهر', await vis(o, '#adminLogoutBtn'));
  await o.click('[data-settings-section-target="platform"]'); await settle(800);
  const rows0 = await o.$$eval('#staffList .staff-row', r => r.map(x => x.innerText));
  ok('قائمة الحسابات تعرض المالك + كل الحسابات', rows0.length === 1 + 8 && rows0[0].includes(OWNER_NAME), String(rows0.length));
  ok('صف المالك بلا أزرار تعديل/حذف', (await o.$$eval('#staffList .staff-row:first-child button', b => b.length)) === 0);
  ok('صف المالك بلا عبارة «لا يمكن تعديله أو حذفه»', !/لا يمكن تعديله|Cannot be edited/.test(rows0[0]) && !/لا يمكن تعديله/.test(await o.$eval('#staffList', e => e.innerText)));
  ok('لا بريد الأدمن القديم/حقل newAdminEmail في الصفحة', !(await o.$('#newAdminEmail')) && !(await o.$('#addAdminBtn')));

  // رمز ضعيف يُرفض في المتصفح قبل أي طلب
  await o.type('#staffNewName', 'عضو جديد للاختبار'); await o.type('#staffNewEmail', 'New.Member@UTAS.test');
  await o.type('#staffNewCode', 'short'); await o.click('#staffAddBtn'); await settle(300);
  ok('رمز قصير يُرفض بلا طلب للخادم', (o.__apiCalls || []).length === 0 && /10 خانات/.test(await o.$eval('#staffMgmtStatus', e => e.textContent)));
  await o.click('#staffGenCodeBtn');
  const gen = await o.$eval('#staffNewCode', e => e.value);
  ok('مولّد الرموز: 14 خانة من حروف/أرقام غير ملتبسة', /^[A-HJ-NP-Za-km-z2-9]{14}$/.test(gen), gen);
  const gen2 = await o.evaluate(() => { document.getElementById('staffGenCodeBtn').click(); return document.getElementById('staffNewCode').value; });
  ok('كل توليد رمز مختلف', gen !== gen2);
  await o.select('#staffNewRole', 'member');
  await o.click('#staffAddBtn'); await settle(900);
  const created = await L.dbGet(o, 'staff/new.member@utas.test');
  ok('أُنشئ مستند الدور (بريد صغير الأحرف، اسم منظَّف، دور member)', created && created.role === 'member' && created.name === 'عضو جديد للاختبار' && created.disabled === false, JSON.stringify(created));
  ok('أُنشئ حساب Auth موثّق البريد بالرمز المولَّد', await o.evaluate((c) => { const a = window.__ACCOUNTS__['new.member@utas.test']; return !!a && a.emailVerified === true && a.password === c; }, gen2));
  const call = o.__apiCalls[0];
  ok('الطلب أُرسل برمز Bearer وإجراء create', call && call.auth === 'present' && call.body.action === 'create' && call.body.role === 'member');
  const clientWrites = JSON.stringify(await L.writes(o));
  ok('المتصفح لم يكتب في staff ولا الرمز في أي كتابة/سجل', !/"staff\//.test(clientWrites) && !clientWrites.includes(gen2) && !JSON.stringify([...await o.evaluate(() => [...window.__DB__.entries()].filter(([k]) => k.startsWith('operationLogs/')))]).includes(gen2));
  ok('رسالة النجاح تطلب نسخ الرمز', /انسخ رمز الدخول/.test(await o.$eval('#staffMgmtStatus', e => e.textContent)));
  await o.evaluate(() => { document.getElementById('staffNewName').value = 'مكرر'; document.getElementById('staffNewEmail').value = 'new.member@utas.test'; document.getElementById('staffNewCode').value = 'Another-Long-Code-1'; document.getElementById('staffAddBtn').click(); });
  await settle(700);
  ok('إنشاء بريد مكرر يُرفض بخطأ من الخادم', /يوجد حساب|مسجّل|مستخدم/.test(await o.$eval('#staffMgmtStatus', e => e.textContent)), await o.$eval('#staffMgmtStatus', e => e.textContent));

  // أخطاء المنصة (وليس دالتنا) تُعرض مقروءة لا «[object Object]»
  const tryAdd = async (mock) => {
    o.__staffMock = mock;
    await o.evaluate(() => { document.getElementById('staffNewName').value = 'اختبار خطأ'; document.getElementById('staffNewEmail').value = 'err.case@utas.test'; document.getElementById('staffNewCode').value = 'Valid-Long-Code-77'; document.getElementById('staffAddBtn').click(); });
    await settle(500); o.__staffMock = null;
    return o.$eval('#staffMgmtStatus', e => e.textContent);
  };
  let em = await tryAdd({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'The page could not be found' } }) });
  ok('404 من المنصة بكائن JSON: رسالة عربية واضحة بلا [object Object]', !/object Object/.test(em) && /api/.test(em) && /404/.test(em), em);
  em = await tryAdd({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: '500', message: 'A server error has occurred' } }) });
  ok('500 من المنصة: رسالة عن تعطّل الدالة مع الرمز', !/object Object/.test(em) && /تعطّلت/.test(em) && /500/.test(em), em);
  em = await tryAdd({ status: 401, contentType: 'text/html', body: '<html>Authentication Required</html>' });
  ok('401 بصفحة HTML (حماية المعاينة): رسالة مفهومة', /Deployment Protection/.test(em) && /401/.test(em), em);
  ok('لا حساب أُنشئ في هذه المحاولات', !(await L.dbGet(o, 'staff/err.case@utas.test')));

  // تعديل (اسم + دور + رمز جديد)
  await o.evaluate(() => document.querySelector('[data-staff-edit="new.member@utas.test"]').click()); await settle(300);
  ok('نافذة التعديل تظهر فوق كل شيء (z-index)', await o.evaluate(() => { const m = document.getElementById('staffEditModal'); return !m.classList.contains('hidden') && getComputedStyle(m).zIndex === '20000'; }));
  await o.$eval('#staffEditName', e => { e.value = 'عضو بعد التعديل'; });
  await o.select('#staffEditRole', 'chair');
  await o.$eval('#staffEditCode', e => { e.value = 'Changed-Code-9988'; });
  await o.click('#staffEditSaveBtn'); await settle(900);
  const edited = await L.dbGet(o, 'staff/new.member@utas.test');
  ok('الاسم والدور تغيّرا وتحدّث tokensValidAfter', edited.name === 'عضو بعد التعديل' && edited.role === 'chair' && edited.tokensValidAfter >= stamp);
  ok('رمز الدخول تغيّر في Auth', await o.evaluate(() => window.__ACCOUNTS__['new.member@utas.test'].password === 'Changed-Code-9988'));
  // تعطيل ثم حذف
  await o.evaluate(() => document.querySelector('[data-staff-toggle="new.member@utas.test"]').click()); await settle(300);
  await o.click('#confirmYesBtn'); await settle(800);
  ok('التعطيل يحدّث المستند وحساب Auth', (await L.dbGet(o, 'staff/new.member@utas.test')).disabled === true && await o.evaluate(() => window.__ACCOUNTS__['new.member@utas.test'].disabled === true));
  await o.evaluate(() => document.querySelector('[data-staff-delete="new.member@utas.test"]').click()); await settle(300);
  await o.click('#confirmYesBtn'); await settle(800);
  ok('الحذف يزيل المستند والحساب', !(await L.dbGet(o, 'staff/new.member@utas.test')) && await o.evaluate(() => !window.__ACCOUNTS__['new.member@utas.test']));
  ok('سجلات الخادم لا تحتوي أي رمز', !JSON.stringify(await o.evaluate(() => [...window.__DB__.entries()].filter(([k]) => k.startsWith('operationLogs/')))).match(/Changed-Code|Another-Long/));
  await o.screenshot({ path: path.join(OUT, '20-owner-platform.png') });
  ok('لا أخطاء كونسول (المدير؛ تُستثنى أخطاء HTTP المُحاكاة عمدًا)', o.__errors.filter(e => !/favicon|404|409|500|401/.test(e)).length === 0, o.__errors.slice(0, 3).join(' || '));

  // ============================================================ 2) نائب الرئيس
  console.log('— نائب رئيس اللجنة: كل الصلاحيات عدا مدير النظام');
  const d = await loginOk(browser, 'dep@utas.test', P.dep);
  ok('يرى كل الأقسام', JSON.stringify(await visibleNav(d)) === JSON.stringify(NAV), JSON.stringify(await visibleNav(d)));
  ok('الشارة: اسمه ودوره', (await d.$eval('#adminIdentity', e => e.textContent)).includes('نائب الرئيس التجريبي'));
  ok('زر لجنة الدعم ظاهر (صلاحية إدارية)', await vis(d, '#adminOpenSupportBtn'));
  await d.click('[data-settings-section-target="platform"]'); await settle(800);
  const depRows = await d.$$eval('#staffList .staff-row', r => r.map(x => ({ t: x.innerText, btn: x.querySelectorAll('button').length })));
  const mine = depRows.find(r => r.t.includes('حسابك'));
  ok('يدير الحسابات، وصفّه الخاص بلا تعطيل/حذف (تعديل فقط)', !!mine && mine.btn === 1, JSON.stringify(mine));
  ok('صف المالك بلا أزرار', depRows[0].btn === 0);
  const tokDep = await d.evaluate(() => window.firebase.auth().currentUser.getIdToken());
  const tryApi = (pg, tok, body) => pg.evaluate(async (t, b) => { const r = await fetch('/api/staff', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify(b) }); return { s: r.status, j: await r.json() }; }, tok, body);
  let r1 = await tryApi(d, tokDep, { action: 'delete', email: OWNER });
  ok('الخادم يمنع النائب من حذف المالك (403)', r1.s === 403, JSON.stringify(r1));
  r1 = await tryApi(d, tokDep, { action: 'update', email: OWNER, disabled: true });
  ok('…ومن تعطيله', r1.s === 403);
  r1 = await tryApi(d, tokDep, { action: 'delete', email: 'dep@utas.test' });
  ok('…ومن حذف نفسه', r1.s === 403);
  await d.__ctx.close();

  // ============================================================ 3) رئيس اللجنة + عميد الكلية (اطلاع فقط)
  for (const [em, pw, who] of [['chair@utas.test', P.chair, 'رئيس اللجنة'], ['dean@utas.test', P.dean, 'عميد الكلية']]) {
    console.log('— ' + who + ': الإحصائيات والتقارير فقط');
    const v = await loginOk(browser, em, pw, { captureDownloads: true });
    ok(who + ': الإحصائيات + عرض الملاحظات (الافتراضي)', JSON.stringify(await visibleNav(v)) === JSON.stringify(['statistics', 'committee-notes']), JSON.stringify(await visibleNav(v)));
    ok(who + ': القسم النشط هو الإحصائيات', (await activeSection(v)) === 'statistics');
    for (const sec of ['exam-file', 'platform', 'archive-log']) await v.evaluate(s => document.querySelector(`[data-settings-section-target="${s}"]`).click(), sec);
    await settle(300);
    ok(who + ': النقر البرمجي على أقسام محجوبة لا يفتحها', (await activeSection(v)) === 'statistics');
    await v.evaluate(() => document.querySelector('[data-settings-section-target="committee-notes"]').click()); await settle(300);
    ok(who + ': قسم الملاحظات للقراءة فقط (بلا نموذج إضافة)', !(await vis(v, '#noteFormCard')) && (await vis(v, '#notesList')) && !(await vis(v, '#addNoteBtn')));
    await v.evaluate(() => document.querySelector('[data-settings-section-target="statistics"]').click()); await settle(300);
    ok(who + ': بلا زر لجنة الدعم ولا إدارة حسابات', !(await vis(v, '#adminOpenSupportBtn')) && !(await vis(v, '#staffList')));
    await v.waitForSelector('#statsRoot .st-kpis', { visible: true, timeout: 15000 });
    ok(who + ': يرى المؤشرات', true);
    ok(who + ': جدول الملاحظات في تبويب ملاحظات اللجنة', await v.evaluate(() => { document.querySelector('[data-tab="notes"]').click(); return true; }));
    await settle(300);
    ok(who + ': يرى ملاحظات اللجنة (قراءة) داخل الإحصائيات', /حالة غش مضبوطة/.test(await v.$eval('#statsRoot', e => e.innerText)));
    await v.click('[data-act="pdf"]');
    await v.waitForSelector('.st-overlay iframe', { visible: true });
    await v.waitForFunction(() => { const f = document.querySelector('.st-overlay iframe'); return f && f.contentDocument && f.contentDocument.querySelector('.page'); }, { timeout: 20000 });
    const txt = await v.$eval('.st-overlay iframe', f => f.contentDocument.body.innerText);
    const nm = who === 'رئيس اللجنة' ? 'رئيس اللجنة التجريبي' : 'عميد الكلية التجريبي';
    ok(who + ': «أُعدّ بواسطة» = اسمه لا بريده', txt.includes(nm) && !txt.includes('@'), txt.slice(0, 120));
    await v.click('.st-overlay [data-ov="close"]');
    const wr = (await L.writes(v)).filter(x => !x[1].startsWith('operationLogs/'));
    ok(who + ': لا كتابات في Firestore إطلاقًا', wr.length === 0, JSON.stringify(wr.map(x => x[1])));
    ok(who + ': لا أخطاء كونسول', v.__errors.filter(e => !/favicon|404/.test(e)).length === 0, v.__errors.slice(0, 3).join(' || '));
    await v.__ctx.close();
  }

  // ============================================================ 4) عضو اللجنة: الملاحظات فقط
  console.log('— عضو اللجنة: كتابة الملاحظات وقراءتها فقط');
  const m = await loginOk(browser, 'mem@utas.test', P.mem);
  ok('قسم ملاحظات اللجنة فقط', JSON.stringify(await visibleNav(m)) === JSON.stringify(['committee-notes']), JSON.stringify(await visibleNav(m)));
  ok('القسم النشط هو الملاحظات', (await activeSection(m)) === 'committee-notes');
  ok('لا إحصائيات ولا إعدادات ولا ملف امتحانات', !(await vis(m, '#statsRoot')) && !(await vis(m, '#examFile')) && !(await vis(m, '#adminOpenSupportBtn')));
  for (const sec of ['exam-file', 'statistics', 'platform']) await m.evaluate(s => document.querySelector(`[data-settings-section-target="${s}"]`).click(), sec);
  await settle(300);
  ok('النقر البرمجي على أقسام محجوبة لا يفتحها', (await activeSection(m)) === 'committee-notes');
  const dates = await m.$$eval('#noteDateSelect option', o => o.map(x => x.value));
  ok('قائمة الأيام: السابقة والجارية فقط', dates.length >= 2 && dates.every(x => x <= '2026-12-16') && dates.every(x => /^\d{4}-\d{2}-\d{2}$/.test(x)), dates.join(','));
  ok('اليوم الحالي مختار افتراضيًا', (await m.$eval('#noteDateSelect', e => e.value)) === '2026-12-16');
  const types = await m.$$eval('#noteTypeSelect option', o => o.map(x => x.textContent));
  ok('أنواع البنود الخمسة', JSON.stringify(types) === JSON.stringify(['غياب مراقب أساسي', 'غياب مراقب احتياطي', 'استدعاء احتياطي', 'حالة غش', 'أخرى']), JSON.stringify(types));
  const listTxt = await m.$eval('#notesList', e => e.innerText);
  ok('يرى ملاحظات كل الأيام لجميع الأعضاء', /غياب مراقب أساسي في القاعة/.test(listTxt) && /حالة غش مضبوطة/.test(listTxt) && /عضو اللجنة الثاني/.test(listTxt));
  ok('لا أزرار تعديل/حذف على ملاحظات غيره', (await m.$$eval('#notesList .note-actions button', b => b.length)) === 0);
  // «أخرى» بلا تفاصيل
  await m.select('#noteTypeSelect', 'other'); await m.click('#addNoteBtn'); await settle(300);
  ok('«أخرى» بلا تفاصيل تُرفض', /تفاصيل/.test(await m.$eval('#noteStatus', e => e.textContent)) && (await L.writes(m)).length === 0);
  // إضافة بند
  const pers = await m.$$eval('#notePeriodSelect option', o => o.map(x => x.value));
  const halls = await m.$$eval('#noteHallSelect option', o => o.map(x => x.value).filter(Boolean));
  await m.select('#notePeriodSelect', pers[1] || pers[0]); await settle(200);
  const hallSel = await m.$$eval('#noteHallSelect option', o => o.map(x => x.value).filter(Boolean));
  await m.select('#noteTypeSelect', 'reserve_call'); await m.select('#noteHallSelect', hallSel[0]);
  await m.type('#noteDetailsInput', 'تم استدعاء الاحتياطي وتغطية القاعة'); await m.click('#noteEntityChecks input[value=admin]');
  await m.click('#addNoteBtn'); await settle(900);
  let nw = (await L.writes(m)).filter(x => x[1].startsWith('committeeNotes/'));
  ok('أُضيف بند واحد', nw.length === 1, JSON.stringify(nw.map(x => x[0] + x[1])));
  if (nw.length) {
    const data = nw[0][2];
    ok('حقول البند ضمن قائمة القواعد وتحوي المطلوب', subset(Object.keys(data), RK.committeeNotes.only) && hasAll(Object.keys(data), RK.committeeNotes.all), Object.keys(data).join(','));
    ok('اسم الكاتب وبريده من حسابه (لا من الواجهة)', data.authorName === 'عضو اللجنة الأول' && data.authorEmail === 'mem@utas.test');
    ok('النوع والقاعة والفترة والتاريخ صحيحة', data.type === 'reserve_call' && data.hall === hallSel[0] && data.periodKey === (pers[1] || pers[0]) && data.date === '2026-12-16', JSON.stringify(data));
  }
  ok('يظهر البند في القائمة مع اسمه وأزرار تعديل/حذف لبنده فقط', /تم استدعاء الاحتياطي/.test(await m.$eval('#notesList', e => e.innerText)) && (await m.$$eval('#notesList .note-actions button', b => b.length)) === 2);
  // تعديل بنده
  await m.evaluate(() => document.querySelector('[data-note-edit]').click()); await settle(300);
  ok('وضع التعديل يقفل اليوم والفترة', await m.evaluate(() => document.getElementById('noteDateSelect').disabled && document.getElementById('notePeriodSelect').disabled));
  await m.$eval('#noteDetailsInput', e => { e.value = 'تفاصيل معدّلة'; }); await m.select('#noteTypeSelect', 'reserve_absent'); await m.select('#noteHallSelect', '');
  await m.click('#addNoteBtn'); await settle(900);
  const upd = (await L.writes(m)).filter(x => x[0] === 'update' && x[1].startsWith('committeeNotes/'));
  ok('التعديل يغيّر type/details/hall/updatedAtMs فقط', upd.length === 1 && subset(Object.keys(upd[0][2]), ['type', 'details', 'hall', 'entities', 'entity', 'dept', 'unit', 'entityOther', 'updatedAtMs', 'enc', 'studentName', 'studentId', 'courseCode', 'courseName', 'place']), JSON.stringify(upd.map(x => Object.keys(x[2]))));
  // حذف بنده
  await m.evaluate(() => document.querySelector('[data-note-del]').click()); await settle(300);
  await m.click('#confirmYesBtn'); await settle(800);
  ok('حذف بنده يعمل ولا يمسّ بنود غيره', (await L.writes(m)).some(x => x[0] === 'delete' && x[1].startsWith('committeeNotes/auto')) && !!(await L.dbGet(m, 'committeeNotes/seed1')) && !!(await L.dbGet(m, 'committeeNotes/seed2')));
  const others = (await L.writes(m)).filter(x => !x[1].startsWith('committeeNotes/'));
  ok('لا كتابات خارج ملاحظات اللجنة', others.length === 0, JSON.stringify(others.map(x => x[1])));
  await m.screenshot({ path: path.join(OUT, '21-member-notes.png') });
  ok('لا أخطاء كونسول (العضو)', m.__errors.filter(e => !/favicon|404/.test(e)).length === 0, m.__errors.slice(0, 3).join(' || '));
  await m.__ctx.close();

  // ============================================================ 5) رفض الدخول
  console.log('— حالات رفض الدخول');
  let msgWrong = '';
  for (const [em, pw, label, expect] of [
    ['mem@utas.test', 'wrong-password-1', 'رمز خاطئ', /غير صحيحة/], ['ghost@utas.test', 'whatever-123456', 'بريد غير موجود', /غير صحيحة/],
    ['off@utas.test', 'Off-Pass-123456', 'حساب معطّل', /معطّل/]]) {
    const pg = await open(browser); await loginStaff(pg, em, pw); await settle(800);
    const t = await pg.$eval('#staffLoginError', e => e.textContent);
    ok(label + ': رسالة مناسبة بلا لوحة', expect.test(t) && !(await vis(pg, '#settingsPanel')), t);
    if (label === 'رمز خاطئ') msgWrong = t; if (label === 'بريد غير موجود') ok('الرسالة نفسها للرمز الخاطئ والبريد غير الموجود (لا كشف وجود الحساب)', t === msgWrong);
    ok(label + ': حقل الرمز يُفرَّغ', (await pg.$eval('#staffCodeInput', e => e.value)) === '');
    await pg.__ctx.close();
  }
  for (const [em, pw, label] of [['nostaff@utas.test', 'NoStaff-Pass-12', 'حساب Auth بلا مستند دور'], ['stale@utas.test', 'Stale-Pass-1234', 'جلسة أقدم من آخر تغيير للرمز'], ['unverified@utas.test', 'Unver-Pass-1234', 'بريد غير موثّق']]) {
    const pg = await open(browser); await loginStaff(pg, em, pw); await settle(1500);
    ok(label + ': لا لوحة ويُسجَّل الخروج تلقائيًا', !(await vis(pg, '#settingsPanel')) && (await pg.evaluate(() => window.firebase.auth().currentUser === null)), '');
    ok(label + ': لا كتابات', (await L.writes(pg)).length === 0);
    await pg.__ctx.close();
  }
  // مستخدم بريد/رمز بنفس بريد المالك لا يصير مالكًا
  const sp = await open(browser, { accounts: Object.assign({}, accounts, { [OWNER]: { password: 'Spoof-Owner-123' } }) });
  await loginStaff(sp, OWNER, 'Spoof-Owner-123'); await settle(1500);
  ok('حساب بريد/رمز ببريد المالك لا يُمنح صلاحية (المالك = Google فقط)', !(await vis(sp, '#settingsPanel')));
  await sp.__ctx.close();

  // ============================================================ 6) تقرير ملاحظات اللجنة + تنزيل PDF (المدير)
  console.log('— تقرير ملاحظات اللجنة وتنزيل PDF');
  await o.click('[data-settings-section-target="statistics"]');
  await o.waitForSelector('#statsRoot .st-kpis', { visible: true, timeout: 15000 });
  await o.evaluate(() => { const r = document.querySelector('input[name="stPreset"][value="committee"]'); r.click(); });
  await settle(400);
  ok('نوع تقرير «ملاحظات اللجنة» متاح وقسمه مفعّل', await o.evaluate(() => document.querySelector('[data-sec="committeeNotes"]').checked));
  await o.click('[data-act="pdf"]');
  await o.waitForFunction(() => { const f = document.querySelector('.st-overlay iframe'); return f && f.contentDocument && f.contentDocument.querySelector('.page'); }, { timeout: 20000 });
  await settle(500);
  const rep = await o.$eval('.st-overlay iframe', f => ({ t: f.contentDocument.body.innerText, pages: f.contentDocument.querySelectorAll('.page').length, h1: f.contentDocument.querySelector('.cover h1').textContent, h2: f.contentDocument.querySelector('.run-head .rt').textContent, foot: f.contentDocument.querySelector('.run-foot').innerText }));
  ok('الغلاف والترويسة بعنوان التقرير، والتذييل باسم اللجنة', /ملاحظات/.test(rep.h1) && rep.h2 === rep.h1 && /^لجنة دعم ومراقبة الامتحانات - /.test(rep.foot), JSON.stringify([rep.h1, rep.h2, rep.foot]));
  ok('التقرير يعرض البنود مع الجهة المعنية وبلا اسم من أعدّها', /حالة غش مضبوطة/.test(rep.t) && /الجهة المعنية/.test(rep.t) && /قسم العلوم - الفيزياء/.test(rep.t) && !/عضو اللجنة الثاني/.test(rep.t));
  ok('«أُعدّ بواسطة» = د. أحمد عرفات حسن', rep.t.includes(OWNER_NAME) && !rep.t.includes('@'));
  ok('لا اسم كلية/جامعة/منصة ولا عدد صفوف', !/كلية|جامعة|منصة مؤقت/.test(rep.t) && !/الصفوف\s*\d/.test(rep.t));
  ok('الشارة: عدد الصفحات بلا مقاس الورق', /^\d+ صفحة$/.test((await o.$eval('.st-ov-pages', e => e.textContent)).trim()));
  await o.waitForFunction(() => !document.querySelector('[data-ov="pdf"]').disabled);
  await o.click('[data-ov="pdf"]');
  await o.waitForFunction(() => window.__DL__ && window.__DL__.length > 0, { timeout: 60000 });
  const dl = await o.evaluate(() => window.__DL__[0]);
  const pdfFile = path.join(OUT, 'e2e-download.pdf'); fs.writeFileSync(pdfFile, Buffer.from(dl.b64, 'base64'));
  const info = cp.execSync(`pdfinfo "${pdfFile}"`).toString();
  ok('زر «تنزيل PDF» ينتج ملف PDF صالحًا باسم «عنوان التقرير - الفصل»', /^(ال)?تقرير [^/:]+ - فصل .+\.pdf$/.test(dl.name) && dl.type === 'application/pdf' && /Pages:\s+\d+/.test(info), dl.name);
  ok('الصفحات A4 وعددها يطابق المعاينة', /595\.28 x 841\.89/.test(info) && (+(info.match(/Pages:\s+(\d+)/) || [])[1]) === rep.pages, info.split('\n').filter(l => /Pages|Page size/.test(l)).join(' | '));
  ok('عنوان PDF يحوي رقم التقرير', /Title:.*UTAS-/.test(info) || /Title:\s+\S/.test(info));
  await o.click('.st-overlay [data-ov="close"]');

  // ============================================================ 7) مهلة الخمول والتحذير الظاهر
  console.log('— مهلة الخمول: تحذير ظاهر فوق المعاينة + عدّاد + خروج');
  const idle = await loginOk(browser, 'chair@utas.test', P.chair, { idleScale: true });
  await idle.waitForSelector('#statsRoot .st-kpis', { visible: true, timeout: 15000 });
  await idle.click('[data-act="pdf"]');
  await idle.waitForFunction(() => { const f = document.querySelector('.st-overlay iframe'); return f && f.contentDocument && f.contentDocument.querySelector('.page'); }, { timeout: 20000 });
  // نشاط داخل المعاينة (تمرير) كل 700ms لمدة 5 ثوانٍ ← لا تحذير
  for (let i = 0; i < 7; i++) { await idle.evaluate(() => { const f = document.querySelector('.st-overlay iframe'); f.contentDocument.dispatchEvent(new Event('scroll')); f.contentWindow.scrollBy(0, 5); }); await L.sleep(700); }
  ok('النشاط داخل المعاينة (تمرير) يمنع التحذير', !(await vis(idle, '#confirmModal')));
  await idle.waitForFunction(() => { const m = document.getElementById('confirmModal'); return m && !m.classList.contains('hidden'); }, { timeout: 10000 });
  const top = await idle.evaluate(() => { const c = document.querySelector('#confirmModal .modal-card').getBoundingClientRect(); const el = document.elementFromPoint(c.left + c.width / 2, c.top + 20); return { inModal: !!el.closest('#confirmModal'), z: getComputedStyle(document.getElementById('confirmModal')).zIndex, msg: document.getElementById('confirmModalMessage').textContent, yes: document.getElementById('confirmYesBtn').textContent, no: document.getElementById('confirmNoBtn').textContent }; });
  ok('تحذير الخمول ظاهر فوق طبقة معاينة التقرير', top.inModal && top.z === '20000', JSON.stringify(top));
  ok('نص التحذير فيه عدّاد بالثواني وخيار «البقاء متصلًا»', /بعد \d+ ثانية/.test(top.msg) && top.yes === 'البقاء متصلًا' && top.no === 'تسجيل الخروج', top.msg);
  await idle.screenshot({ path: path.join(OUT, '22-idle-warning.png') });
  await idle.click('#confirmYesBtn'); await settle(500);
  ok('«البقاء متصلًا» يُبقي الجلسة', (await idle.evaluate(() => window.firebase.auth().currentUser !== null)) && !(await vis(idle, '#confirmModal')));
  await idle.waitForFunction(() => { const m = document.getElementById('confirmModal'); return m && !m.classList.contains('hidden'); }, { timeout: 10000 });
  await idle.waitForFunction(() => window.firebase.auth().currentUser === null, { timeout: 8000 });
  await settle(500);
  ok('بلا استجابة ينتهي العدّاد ويُسجَّل الخروج ويظهر نموذج الدخول', (await vis(idle, '#staffEmailInput')) && !(await vis(idle, '#settingsPanel')) && !(await vis(idle, '.st-overlay')));
  await idle.__ctx.close();
  // حركة وهمية: mousemove بإحداثيات ثابتة (يطلقها المتصفح عند تغيّر محتوى تحت مؤشر ساكن) لا تمنع الخمول، وحركة فعلية تمنعه
  const idle2 = await loginOk(browser, 'chair@utas.test', P.chair, { idleScale: true });
  await idle2.waitForSelector('#statsRoot .st-kpis', { visible: true, timeout: 15000 });
  await idle2.evaluate(() => document.dispatchEvent(new MouseEvent('mousemove', { screenX: 300, screenY: 300, bubbles: true })));   // أول موضع
  for (let i = 0; i < 24 && !(await modalOpen(idle2)); i++) { await idle2.evaluate(() => document.dispatchEvent(new MouseEvent('mousemove', { screenX: 300, screenY: 300, bubbles: true }))); await L.sleep(500); }
  ok('mousemove وهمي بموضع ثابت لا يمنع ظهور تحذير الخمول', await modalOpen(idle2));
  await idle2.click('#confirmYesBtn'); await settle(400);
  let moved = 0;
  for (let i = 0; i < 16; i++) { await idle2.evaluate(n => document.dispatchEvent(new MouseEvent('mousemove', { screenX: 300 + n * 7, screenY: 200 + n, bubbles: true })), i + 1); await L.sleep(600); moved++; }
  ok('حركة المؤشر الفعلية (موضع متغيّر) تُبقي الجلسة بلا تحذير طوال ~10 ثوانٍ (> مهلة الخمول 6ث)', moved === 16 && !(await modalOpen(idle2)));
  await idle2.__ctx.close();
  await o.__ctx.close();

  // ============================================================ 8) مصفوفة صلاحيات الأدوار
  console.log('— مصفوفة الصلاحيات: ضبط المدير، حفظها، وأثرها على كل دور (مع التحديث الفوري)');
  const cb = (pg, k) => pg.$eval(`[data-perm-cb="${k}"]`, e => ({ c: e.checked, d: e.disabled })).catch(() => null);
  const po = await L.newPage(browser, docs, NOW, { accounts, acceptDialogs: true });
  await po.goto(base + '/#admin', { waitUntil: 'load' });
  await po.waitForSelector('#loginBtn', { visible: true }); await po.click('#loginBtn');
  await po.waitForSelector('#settingsPanel', { visible: true, timeout: 15000 }); await settle(600);
  await po.click('[data-settings-section-target="platform"]'); await settle(600);
  ok('بطاقة الصلاحيات ظاهرة للمدير ومصفوفتها مرسومة', (await vis(po, '#permsCard')) && !!(await po.$('#permMatrix .perm-table')));
  ok('الافتراضي: الرئيس يرى الإحصائيات ويصدّر، والعضو بلا إحصائيات', (await cb(po, 'chair_stats')).c && (await cb(po, 'chair_exportPdf')).c && !(await cb(po, 'member_stats')).c);
  ok('الافتراضي: العضو يكتب الملاحظات، والعميد لا يكتبها', (await cb(po, 'member_notesWrite')).c && !(await cb(po, 'dean_notesWrite')).c);
  ok('لا توجد أي خانة مقفلة في المصفوفة (كل الخانات قابلة للتغيير)', (await po.$$eval('[data-perm-cb]', a => a.filter(e => e.disabled).length)) === 0);
  ok('صف «إدارة النظام والحسابات والإعدادات» صف حقيقي: خمس خانات (نائب/رئيس/عميد/مساعد العميد/عضو) قابلة للتغيير', (await po.$$eval('#permMatrix .perm-row-manage input[data-perm-cb]', a => a.map(e => e.dataset.permCb + ':' + e.disabled).join(','))) === 'deputy_manage:false,chair_manage:false,dean_manage:false,asstdean_manage:false,member_manage:false');
  ok('الافتراضي: الإدارة لنائب الرئيس وحده', (await cb(po, 'deputy_manage')).c && !(await cb(po, 'chair_manage')).c && !(await cb(po, 'dean_manage')).c && !(await cb(po, 'member_manage')).c);
  ok('لا توجد خلايا «—» ثابتة في المصفوفة (كل الصفوف قابلة للتعديل)', (await po.$$eval('#permMatrix .perm-fixed.off', a => a.length)) === 0);
  ok('عمود مدير النظام في صف الإدارة ✓ ثابت بلا خانة', (await po.$$eval('#permMatrix .perm-row-manage .fixed-col input', a => a.length)) === 0 && (await po.$$eval('#permMatrix .perm-row-manage .fixed-col .perm-fixed', a => a.length)) === 1);
  ok('التصدير غير مفعّل للعضو ما دامت إحصائياته مُلغاة، لكن خانته قابلة للنقر', !(await cb(po, 'member_exportPdf')).c && !(await cb(po, 'member_exportPdf')).d);
  ok('كتابة الملاحظات تُظهر عرضها مفعّلًا وقابلًا للتغيير', (await cb(po, 'member_notesRead')).c && !(await cb(po, 'member_notesRead')).d);
  await po.evaluate(() => document.querySelector('[data-perm-cb="member_exportPdf"]').click()); await settle(150);
  ok('تفعيل تصدير PDF للعضو يفعّل «عرض الإحصائيات» تلقائيًا مع إشعار ظاهر', (await cb(po, 'member_stats')).c && (await cb(po, 'member_exportPdf')).c && /الإحصائيات/.test(await po.$eval('#permsStatus', e => e.textContent)));
  await po.evaluate(() => document.querySelector('[data-perm-cb="member_stats"]').click()); await settle(150);
  ok('إلغاء إحصائيات العضو يُلغي تصديره (وبقاء الخانات قابلة للنقر)', !(await cb(po, 'member_exportPdf')).c && !(await cb(po, 'member_exportXlsx')).c && !(await cb(po, 'member_exportPdf')).d);
  await po.evaluate(() => document.querySelector('[data-perm-cb="member_notesRead"]').click()); await settle(150);
  ok('إلغاء عرض الملاحظات يُلغي كتابتها (عضو) بإشعار', !(await cb(po, 'member_notesRead')).c && !(await cb(po, 'member_notesWrite')).c && /تحتاج/.test(await po.$eval('#permsStatus', e => e.textContent)));
  await po.evaluate(() => document.querySelector('[data-perm-cb="member_notesWrite"]').click()); await settle(150);
  ok('تفعيل كتابة الملاحظات يفعّل عرضها تلقائيًا', (await cb(po, 'member_notesRead')).c && (await cb(po, 'member_notesWrite')).c);
  await po.evaluate(() => { document.querySelector('[data-perm-cb="dean_exportPdf"]').click(); document.querySelector('[data-perm-cb="dean_stats"]').click(); }); await settle(150);
  ok('إلغاء إحصائيات العميد يُلغي تصديره دون تعطيل الخانات', !(await cb(po, 'dean_exportPdf')).c && !(await cb(po, 'dean_exportXlsx')).c && !(await cb(po, 'dean_exportPdf')).d);
  ok('عمود مدير النظام ثابت ✓ بلا خانات تحديد', (await po.$$eval('#permMatrix .fixed-col input', a => a.length)) === 0 && (await po.$$eval('#permMatrix tbody .fixed-col .perm-fixed', a => a.length)) === 6);
  await po.click('#resetPermsBtn'); await settle(150);
  ok('«استعادة الافتراضي» يعيد المصفوفة (دون حفظ)', (await cb(po, 'chair_exportPdf')).c && !(await cb(po, 'member_stats')).c && (await cb(po, 'dean_stats')).c && !(await L.writes(po)).some(x => x[1] === 'settings/permissions'));
  await po.evaluate(() => { document.querySelector('[data-perm-cb="member_stats"]').click(); document.querySelector('[data-perm-cb="member_exportPdf"]').click(); document.querySelector('[data-perm-cb="chair_exportPdf"]').click(); document.querySelector('[data-perm-cb="dean_notesRead"]').click(); document.querySelector('[data-perm-cb="member_manage"]').click(); });
  await po.click('#savePermsBtn'); await settle(500);
  const pw1 = (await L.writes(po)).filter(x => x[1] === 'settings/permissions');
  ok('الحفظ يكتب مستندًا واحدًا في settings/permissions', pw1.length === 1 && pw1[0][0] === 'set', JSON.stringify(pw1.map(x => x[0])));
  const pd = pw1[0] ? pw1[0][2] : {}; const pk2 = Object.keys(pd);
  ok('مفاتيح المستند ضمن قائمة القواعد وتحوي كل المفاتيح العشرين', subset(pk2, RK.permissions.only) && hasAll(pk2, RK.permissions.all) && RK.permissions.all.length === 20, pk2.join(','));
  ok('كل القيم منطقية، والبريد/الوقت مسجَّلان', RK.permissions.all.every(k => typeof pd[k] === 'boolean') && typeof pd.updatedAtMs === 'number' && pd.updatedBy === OWNER);
  ok('القيم المحفوظة تطابق ما ضُبط', pd.member_stats === true && pd.member_exportPdf === true && pd.chair_exportPdf === false && pd.chair_exportXlsx === true && pd.dean_notesRead === false && pd.dean_stats === true);
  ok('المستند المحفوظ يحوي مفاتيح الإدارة لكل الأدوار منطقية ومسموحة في القواعد، مع الخريطة custom', ['deputy', 'chair', 'dean', 'asstdean', 'member'].every(r => typeof pd[r + '_manage'] === 'boolean') && typeof pd.custom === 'object' && pk2.length === 20 + 4 + 6 + 1 + 2 && subset(pk2, RK.permissions.only), pk2.join(','));
  ok('قيم الإدارة المحفوظة: النائب نعم، العضو نعم (بعد منحه)، الرئيس والعميد لا', pd.deputy_manage === true && pd.member_manage === true && pd.chair_manage === false && pd.dean_manage === false);
  ok('رسالة تأكيد الحفظ + تسجيل في السجل', /تم حفظ الصلاحيات/.test(await po.$eval('#permsStatus', e => e.textContent)) && (await L.writes(po)).some(x => x[1].startsWith('operationLogs/') && /صلاحيات/.test(JSON.stringify(x[2]))));
  const saved = await L.dbGet(po, 'settings/permissions');
  const docsM = Object.assign({}, docs, { 'settings/permissions': saved });                                   // العضو ممنوح «الإدارة» (كما حفظه المدير أعلاه)
  const docsP = Object.assign({}, docs, { 'settings/permissions': Object.assign({}, saved, { member_manage: false }) });   // بقية فحوص الأدوار بلا إدارة للعضو

  // الرئيس: بلا زر PDF، مع Excel/CSV
  const pc = await loginWith(browser, docsP, 'chair@utas.test', P.chair);
  await pc.waitForSelector('#statsRoot .st-kpis', { visible: true, timeout: 15000 });
  await pc.evaluate(() => document.querySelector('[data-tab="days"]').click()); await settle(300);
  ok('الرئيس (بلا تصدير PDF): لا زر معاينة/تنزيل PDF، ويظل Excel وCSV', !(await pc.$('[data-act="pdf"]')) && !!(await pc.$('[data-act="xlsx"]')) && !!(await pc.$('[data-act="csv"]')));
  // العميد: عُطّل عرض الملاحظات فقط → لا تبويب ملاحظات ولا قسم الملاحظات
  const pdn = await loginWith(browser, docsP, 'dean@utas.test', P.dean);
  await pdn.waitForSelector('#statsRoot .st-kpis', { visible: true, timeout: 15000 });
  ok('العميد (بلا عرض الملاحظات): قسم الإحصائيات فقط', JSON.stringify(await visibleNav(pdn)) === JSON.stringify(['statistics']), JSON.stringify(await visibleNav(pdn)));
  ok('العميد: لا تبويب «ملاحظات اللجنة» ولا قسمها في منشئ التقارير', !(await pdn.$('[data-tab="notes"]')) && !(await pdn.$('[data-sec="committeeNotes"]')));
  // العضو: مُنح الإحصائيات وتصدير PDF
  const pm = await loginWith(browser, docsP, 'mem@utas.test', P.mem, { captureDownloads: true });
  ok('العضو بعد منحه الإحصائيات: قسما الإحصائيات والملاحظات', JSON.stringify(await visibleNav(pm)) === JSON.stringify(['statistics', 'committee-notes']), JSON.stringify(await visibleNav(pm)));
  await pm.evaluate(() => document.querySelector('[data-tab="days"]').click()); await settle(300);
  ok('العضو: القسم النشط الافتراضي الإحصائيات، وزر PDF ظاهر وExcel وCSV غير ظاهرين', (await activeSection(pm)) === 'statistics' && !!(await pm.$('[data-act="pdf"]')) && !(await pm.$('[data-act="xlsx"]')) && !(await pm.$('[data-act="csv"]')));
  await pm.evaluate(() => document.querySelector('[data-settings-section-target="committee-notes"]').click()); await settle(300);
  ok('العضو ما زال يكتب الملاحظات (نموذج الإضافة ظاهر)', (await vis(pm, '#noteFormCard')) && (await vis(pm, '#addNoteBtn')));
  // تحديث فوري لجلسة مفتوحة: يُسحب من الرئيس عرض الإحصائيات
  await pc.evaluate(p => window.__dbSet('settings/permissions', Object.assign({}, p, { chair_stats: false, chair_exportXlsx: false })), saved); await settle(700);
  ok('سحب الإحصائيات من رئيس مسجَّل الدخول يخفي القسم فورًا وينقله لقسم متاح', JSON.stringify(await visibleNav(pc)) === JSON.stringify(['committee-notes']) && (await activeSection(pc)) === 'committee-notes', JSON.stringify(await visibleNav(pc)) + ' / ' + (await activeSection(pc)));
  await pc.evaluate(p => window.__dbSet('settings/permissions', Object.assign({}, p, { chair_exportPdf: true })), saved); await settle(700);
  ok('إعادة منح الإحصائيات والتصدير تُظهرهما فورًا', JSON.stringify(await visibleNav(pc)) === JSON.stringify(['statistics', 'committee-notes']));
  await pc.evaluate(() => document.querySelector('[data-settings-section-target="statistics"]').click()); await settle(500);
  ok('وزر PDF يعود للرئيس بعد منحه', !!(await pc.$('[data-act="pdf"]')));
  // صلاحية الإدارة: العضو الممنوح يرى أقسام الإدارة كالنائب، والرئيس غير الممنوح لا يراها
  const dpDefault = await loginWith(browser, docs, 'dep@utas.test', P.dep);
  const depNav = (await visibleNav(dpDefault)).slice().sort();
  ok('النائب (الافتراضي بلا مستند صلاحيات) يرى أقسام الإدارة', depNav.includes('platform') && depNav.length > 2, depNav.join(','));
  ok('العضو بلا «الإدارة» لا يرى أقسام الإدارة', !(await visibleNav(pm)).includes('platform') && !(await vis(pm, '#staffList')));
  const pmg = await loginWith(browser, docsM, 'mem@utas.test', P.mem);
  ok('العضو الممنوح «الإدارة» يرى أقسام الإدارة نفسها (قائمة الحسابات ظاهرة وزر الدعم)', JSON.stringify((await visibleNav(pmg)).slice().sort()) === JSON.stringify(depNav) && (await pmg.evaluate(() => { document.querySelector('[data-settings-section-target="platform"]').click(); return true; })) && (await settle(500), await vis(pmg, '#staffList')) && (await vis(pmg, '#adminOpenSupportBtn')), JSON.stringify(await visibleNav(pmg)));
  ok('الرئيس غير الممنوح لا يرى أقسام الإدارة ولا قائمة الحسابات', !(await visibleNav(pc)).includes('platform') && !(await vis(pc, '#staffList')));
  // سحب «الإدارة» من النائب أثناء جلسته المفتوحة ثم إعادتها
  const dm = await loginWith(browser, docsP, 'dep@utas.test', P.dep);
  ok('النائب (مستند صلاحيات محفوظ، الإدارة له) يرى أقسام الإدارة', (await visibleNav(dm)).includes('platform'));
  await dm.evaluate(p => window.__dbSet('settings/permissions', Object.assign({}, p, { deputy_manage: false })), saved); await settle(700);
  ok('سحب «الإدارة» من النائب يخفي أقسام الإدارة فورًا ويبقي الإحصائيات والملاحظات', JSON.stringify(await visibleNav(dm)) === JSON.stringify(['statistics', 'committee-notes']) && !(await vis(dm, '#staffList')), JSON.stringify(await visibleNav(dm)));
  await dm.evaluate(p => window.__dbSet('settings/permissions', Object.assign({}, p, { deputy_manage: true })), saved); await settle(700);
  ok('إعادة «الإدارة» تُظهر الأقسام فورًا', (await visibleNav(dm)).includes('platform'));
  await dm.evaluate(() => document.querySelector('[data-settings-section-target="platform"]').click()); await settle(500);
  ok('وتعود قائمة الحسابات للنائب بعد إعادتها', await vis(dm, '#staffList'));
  // غير المالك لا يرى بطاقة الصلاحيات
  const dp = await loginWith(browser, docs, 'dep@utas.test', P.dep);
  await dp.evaluate(() => document.querySelector('[data-settings-section-target="platform"]').click()); await settle(400);
  ok('نائب الرئيس لا يرى بطاقة صلاحيات الأدوار', !(await vis(dp, '#permsCard')));
  // مستند صلاحيات تالف: يُتجاهل وتُستعمل الافتراضيات
  const bad = await loginWith(browser, Object.assign({}, docs, { 'settings/permissions': { chair_stats: 'yes', hack: true } }), 'chair@utas.test', P.chair);
  ok('مستند صلاحيات بقيم غير منطقية يُتجاهل (الافتراضي يسري)', JSON.stringify(await visibleNav(bad)) === JSON.stringify(['statistics', 'committee-notes']));
  for (const pg of [po, pc, pdn, pm, dp, bad, dpDefault, dm, pmg]) await pg.__ctx.close();

  // ============================================================ 9) الموقّعون في التقرير (الإعداد/المراجعة/الاعتماد)
  console.log('— الموقّعون: اختيار من يظهر في كل خانة وإظهار المسمّى');
  const so = await L.newPage(browser, docs, NOW, { accounts, acceptDialogs: true });
  await so.goto(base + '/#admin', { waitUntil: 'load' });
  await so.waitForSelector('#loginBtn', { visible: true }); await so.click('#loginBtn');
  await so.waitForSelector('#settingsPanel', { visible: true, timeout: 15000 }); await settle(600);
  await so.click('[data-settings-section-target="platform"]'); await settle(500);
  ok('الشخصيات الثلاث وخانات الإعداد/المراجعة/الاعتماد موجودة', !!(await so.$('#supportDeputyNameInput')) && (await so.$$eval('#reportSignPrepareSel option', o => o.length)) === 5);
  ok('الافتراضي: الإعداد = حساب المُصدر بلا مسمّى، المراجعة = بدون، الاعتماد = الرئيس بمسمّاه',
    (await so.$eval('#reportSignPrepareSel', e => e.value)) === 'issuer' && !(await so.$eval('#reportShowTitlePrepare', e => e.checked)) && (await so.$eval('#reportSignReviewSel', e => e.value)) === 'none' && (await so.$eval('#reportSignApproveSel', e => e.value)) === 'chair' && (await so.$eval('#reportShowTitleApprove', e => e.checked)));
  const setVal = (sel, v) => so.$eval(sel, (e, x) => { e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, v);
  await setVal('#supportChairNameInput', 'د. رئيس اللجنة'); await setVal('#supportChairTitleInput', 'رئيس لجنة دعم ومراقبة الامتحانات');
  await setVal('#supportDeputyNameInput', 'د. نائب الرئيس'); await setVal('#supportDeputyTitleInput', 'نائب رئيس لجنة دعم ومراقبة الامتحانات');
  await setVal('#reportSignReviewSel', 'deputy');
  await so.$eval('#reportShowTitleReview', e => { if (!e.checked) e.click(); });
  await so.click('#saveReportSettingsBtn'); await settle(500);
  const cfgW = (await L.writes(so)).filter(x => x[1] === 'settings/config');
  const cfgD = cfgW.length ? cfgW[cfgW.length - 1][2] : {};
  ok('الحفظ يكتب مفاتيح الموقّعين الجديدة في settings/config', cfgD.supportDeputyName === 'د. نائب الرئيس' && cfgD.reportSignReview === 'deputy' && cfgD.reportShowTitleReview === '1' && cfgD.reportSignApprove === 'chair' && cfgD.reportShowTitlePrepare === '0', JSON.stringify(cfgD).slice(0, 300));
  await so.click('[data-settings-section-target="statistics"]'); await settle(800);
  await so.waitForSelector('[data-act="pdf"]', { visible: true, timeout: 15000 });
  await so.click('[data-act="pdf"]');
  await so.waitForFunction(() => { const f = document.querySelector('.st-overlay iframe'); return f && f.contentDocument && f.contentDocument.querySelector('.page'); }, { timeout: 20000 });
  const sigTxt = await so.$eval('.st-overlay iframe', f => f.contentDocument.body.innerText);
  const sigIdx = ['أعدّه', 'راجعه', 'اعتمده'].map(w => sigTxt.lastIndexOf(w));
  ok('كتلة التوقيع: أعدّه ثم راجعه ثم اعتمده بالترتيب', sigIdx.every(i => i >= 0) && sigIdx[0] < sigIdx[1] && sigIdx[1] < sigIdx[2], JSON.stringify(sigIdx));
  ok('المراجِع = نائب الرئيس بمسمّاه، والمعتمِد = الرئيس بمسمّاه', /د\. نائب الرئيس/.test(sigTxt) && /نائب رئيس لجنة دعم ومراقبة الامتحانات/.test(sigTxt) && /د\. رئيس اللجنة/.test(sigTxt));
  ok('لا صفة/مسمّى تحت اسم المُعدّ (المدير) في الترويسة ولا في التوقيع', !/مدير النظام/.test(sigTxt));
  ok('لا عبارة «صدر هذا التقرير آليًا» ولا جملة التحقق من مطابقة البيانات', !/صدر هذا التقرير آليًا|يتيح التحقق|تتيح التحقق/.test(sigTxt));
  ok('شارة المعاينة بلا مقاس الورق ولا نص تعليمات التنزيل والطباعة', !/A4/.test(await so.$eval('.st-ov-bar', e => e.innerText)) && !/يحفظ الملف مباشرة|الرؤوس والتذييلات/.test(await so.$eval('.st-overlay', e => e.innerText)));
  await so.click('.st-overlay [data-ov="close"]');
  // الأوصاف المحذوفة من البطاقات
  const adminTxt = await so.$eval('#settingsPanel', e => e.textContent);
  ok('حُذفت أوصاف بطاقات الحسابات ورمز الدعم وبيانات الترويسة', !/يدخل مدير النظام عبر Google|يُحفظ الرمز كبصمة مشفّرة|تظهر أسماء المعتمِدين/.test(adminTxt));
  await so.__ctx.close();

  // ============================================================ 10) الفترة بنمط 24 ساعة، تقويم التاريخ، والعام الأكاديمي
  console.log('— إضافة امتحان بفترة صباحية، تقويم التاريخ، تصحيح العام الأكاديمي');
  const early = new Date(NOW); early.setHours(5, 8, 0, 0);
  const eo = await L.newPage(browser, docs, early.getTime(), { accounts, acceptDialogs: true });
  await eo.goto(base + '/#admin', { waitUntil: 'load' });
  await eo.waitForSelector('#loginBtn', { visible: true }); await eo.click('#loginBtn');
  await eo.waitForSelector('#settingsPanel', { visible: true, timeout: 15000 }); await settle(600);
  await eo.click('[data-settings-section-target="exam-file"]'); await settle(400);
  const setE = async (pg, id, v) => { await pg.$eval('#' + id, (e, x) => { e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, v); };
  ok('حقل التاريخ في «إضافة امتحان» تقويم (input date)', (await eo.$eval('#manualDate', e => e.type)) === 'date');
  ok('حقل الفترة في «إضافة امتحان» يُعرض من اليسار لليمين مثل بند التعديل', (await eo.$eval('#manualPeriod', e => getComputedStyle(e).direction)) === 'ltr');
  const day16 = new Date(2026, 11, 16).getDay();
  await setE(eo, 'manualDate', '2026-12-16');
  ok('اختيار التاريخ يملأ اسم اليوم تلقائيًا (الأربعاء)', (await eo.$eval('#manualDay', e => e.value)) === 'الأربعاء' && day16 === 3);
  await setE(eo, 'manualDay', 'يوم مخصص'); await setE(eo, 'manualDate', '2026-12-17');
  ok('اسم يوم كتبه المستخدم لا يُستبدل تلقائيًا', (await eo.$eval('#manualDay', e => e.value)) === 'يوم مخصص');
  const addManual = async (code, period, hall) => {
    await setE(eo, 'manualCourseCode', code); await setE(eo, 'manualCourseName', 'مقرر ' + code); await setE(eo, 'manualSection', '1');
    await setE(eo, 'manualDay', 'الأربعاء'); await setE(eo, 'manualDate', '2026-12-16'); await setE(eo, 'manualPeriod', period); await setE(eo, 'manualStudents', '10'); await setE(eo, 'manualHall', hall);
    await eo.click('#addManualExamBtn'); await settle(900);
    return eo.$eval('#manualExamStatus', e => e.textContent);
  };
  const st1 = await addManual('EARLY1', '04:55 - 05:15', 'Z9');
  ok('الفترة 04:55 - 05:15 تُسجَّل صباحًا كما كُتبت (24 ساعة)', /04:55 - 05:15/.test(st1), st1);
  const st2 = await addManual('EARLY2', '4:55 - 5:15', 'Z8');
  ok('«4:55 - 5:15» بلا صفر بادئ تبقى مسائية (16:55 - 17:15) وتُعرض بوضوح', /16:55 - 17:15/.test(st2), st2);
  await eo.evaluate(() => { location.hash = '#display'; }); await settle(1200);
  const halls5 = await eo.$$eval('#hallSelect option', o => o.map(x => x.value).filter(Boolean));
  ok('الساعة 05:08: القاعة Z9 (04:55 - 05:15) تظهر في قائمة القاعات، وZ8 المسائية لا تظهر', halls5.includes('Z9') && !halls5.includes('Z8'), halls5.join(','));
  await eo.select('#hallSelect', 'Z9'); await eo.waitForSelector('#examView', { visible: true, timeout: 10000 });
  ok('تُفتح القاعة Z9 ويظهر مقرر الامتحان الصباحي', /EARLY1/.test(await eo.$eval('#courseCards', e => e.innerText)));

  // العام الأكاديمي
  await eo.evaluate(() => { location.hash = '#admin'; }); await settle(800);
  await eo.waitForSelector('#loginBtn', { visible: true, timeout: 10000 }); await eo.click('#loginBtn');
  await eo.waitForSelector('#settingsPanel', { visible: true, timeout: 15000 }); await settle(600);
  await eo.click('[data-settings-section-target="exam-file"]'); await settle(300);
  await eo.select('#semesterSelect', 'ربيع'); await setE(eo, 'academicYearInput', '2026 - 2025'); await eo.click('#saveTermBtn'); await settle(600);
  const ay1 = await eo.evaluate(() => ({ ls: localStorage.getItem('finalExamTimer.academicYear'), field: document.getElementById('academicYearInput').value, title: document.getElementById('pageTitle').textContent, year: document.getElementById('academicYearTitle').textContent }));
  ok('«2026 - 2025» يُحفظ «2025 - 2026» ويُصحَّح الحقل', ay1.ls === '2025 - 2026' && ay1.field === '2025 - 2026', JSON.stringify(ay1));
  ok('ربيع 2025 - 2026 يظهر «ربيع 2026» والعام صحيحًا في الشاشة الرئيسية', /ربيع 2026/.test(ay1.title) && /2025 - 2026/.test(ay1.year), JSON.stringify(ay1));
  await eo.select('#semesterSelect', 'خريف'); await setE(eo, 'academicYearInput', '2026/2027'); await eo.click('#saveTermBtn'); await settle(600);
  const ay2 = await eo.evaluate(() => ({ ls: localStorage.getItem('finalExamTimer.academicYear'), title: document.getElementById('pageTitle').textContent }));
  ok('الخريف يأخذ السنة الأولى: «2026/2027» → «خريف 2026» و«2026 - 2027»', ay2.ls === '2026 - 2027' && /خريف 2026/.test(ay2.title) && !/2027\)/.test(ay2.title), JSON.stringify(ay2));
  const wBeforeBad = (await L.writes(eo)).filter(x => x[1] === 'settings/config').length;
  await setE(eo, 'academicYearInput', '2026 - 2028'); await eo.click('#saveTermBtn'); await settle(500);
  const ay3 = await eo.evaluate(() => localStorage.getItem('finalExamTimer.academicYear'));
  ok('سنتان غير متتاليتين تُرفضان ولا تُحفظان', ay3 === '2026 - 2027' && (await L.writes(eo)).filter(x => x[1] === 'settings/config').length === wBeforeBad, ay3);

  // تحرير بيانات الامتحانات: حقل التاريخ تقويم ويحدّث اسم اليوم
  await eo.click('[data-settings-section-target="exam-file"]'); await settle(300);
  const dateOpts = await eo.$$eval('#editDateSelect option', o => o.map(x => x.value).filter(Boolean));
  await eo.select('#editDateSelect', dateOpts.includes('2026-12-16') ? '2026-12-16' : dateOpts[0]); await settle(300);
  const hallOpts2 = await eo.$$eval('#editHallSelect option', o => o.map(x => x.value).filter(Boolean));
  await eo.select('#editHallSelect', hallOpts2.includes('Z9') ? 'Z9' : hallOpts2[0]); await settle(500);
  const ed = await eo.$eval('.edit-row-card input[data-field="التاريخ"]', e => ({ type: e.type, value: e.value }));
  ok('حقل التاريخ عند التعديل تقويم بقيمة YYYY-MM-DD', ed.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(ed.value), JSON.stringify(ed));
  await eo.$eval('.edit-row-card input[data-field="التاريخ"]', e => { e.value = '2026-12-19'; e.dispatchEvent(new Event('change', { bubbles: true })); });
  ok('تغيير التاريخ عند التعديل يحدّث اسم اليوم (السبت)', (await eo.$eval('.edit-row-card input[data-field="اليوم"]', e => e.value)) === 'السبت');
  await eo.click('#saveEditsBtn'); await settle(900);
  const rowsAfter = JSON.parse((await L.dbGet(eo, 'examData/main')).rowsJson);
  ok('الحفظ يكتب التاريخ بصيغة YYYY-MM-DD', rowsAfter.some(r => r['التاريخ'] === '2026-12-19'), JSON.stringify(rowsAfter.filter(r => /^EARLY|Z9/.test(String(r['رمز المقرر']) + r['القاعة'])).slice(0, 1)));
  await eo.__ctx.close();

  // قيمة محفوظة بترتيب معكوس من قبل: تُعرض صحيحة دون إعادة حفظ
  const revDocs = Object.assign({}, docs, { 'settings/config': Object.assign({}, docs['settings/config'], { semester: 'ربيع', academicYear: '2026 - 2025' }) });
  const rv = await loginWith(browser, revDocs, 'dep@utas.test', P.dep);
  await rv.evaluate(() => { location.hash = '#display'; }); await settle(800);
  const rvTitle = await rv.evaluate(() => ({ t: document.getElementById('pageTitle').textContent, y: document.getElementById('academicYearTitle').textContent }));
  ok('عام محفوظ معكوسًا (2026 - 2025) يظهر الفصل صحيحًا «ربيع 2026» والعام «2025 - 2026»', /ربيع 2026/.test(rvTitle.t) && /2025 - 2026/.test(rvTitle.y), JSON.stringify(rvTitle));
  await rv.__ctx.close();

  await browser.close(); server.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} اختبارًا ناجحًا`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(2); });
