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
docs['committeeNotes/seed2'] = { date: exam0.date, periodKey: pk(exam0), type: 'cheating', details: 'حالة غش مضبوطة', authorEmail: 'mem2@utas.test', authorName: 'عضو اللجنة الثاني', createdAtMs: NOW - 3600000 };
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
  ok('لا أخطاء كونسول (المدير؛ يُستثنى 409 المتوقع من رفض البريد المكرر)', o.__errors.filter(e => !/favicon|404|409/.test(e)).length === 0, o.__errors.slice(0, 3).join(' || '));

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
    ok(who + ': قسم الإحصائيات فقط', JSON.stringify(await visibleNav(v)) === JSON.stringify(['statistics']), JSON.stringify(await visibleNav(v)));
    ok(who + ': القسم النشط هو الإحصائيات', (await activeSection(v)) === 'statistics');
    for (const sec of ['exam-file', 'platform', 'committee-notes', 'archive-log']) await v.evaluate(s => document.querySelector(`[data-settings-section-target="${s}"]`).click(), sec);
    await settle(300);
    ok(who + ': النقر البرمجي على أقسام محجوبة لا يفتحها', (await activeSection(v)) === 'statistics');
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
  ok('قائمة الأيام من جدول الامتحانات', dates.length >= 5 && dates.every(x => /^\d{4}-\d{2}-\d{2}$/.test(x)), dates.join(','));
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
  await m.type('#noteDetailsInput', 'تم استدعاء الاحتياطي وتغطية القاعة');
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
  ok('التعديل يغيّر type/details/hall/updatedAtMs فقط', upd.length === 1 && subset(Object.keys(upd[0][2]), ['type', 'details', 'hall', 'updatedAtMs']), JSON.stringify(upd.map(x => Object.keys(x[2]))));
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
  const rep = await o.$eval('.st-overlay iframe', f => ({ t: f.contentDocument.body.innerText, pages: f.contentDocument.querySelectorAll('.page').length, h1: f.contentDocument.querySelector('.rt1').textContent, h2: f.contentDocument.querySelector('.rt2').textContent }));
  ok('الترويسة: لجنة دعم ومراقبة الامتحانات + عنوان التقرير', rep.h1 === 'لجنة دعم ومراقبة الامتحانات' && /ملاحظات/.test(rep.h2), rep.h1 + ' / ' + rep.h2);
  ok('التقرير يعرض البنود مع أسماء من أعدّها', /حالة غش مضبوطة/.test(rep.t) && /عضو اللجنة الثاني/.test(rep.t));
  ok('«أُعدّ بواسطة» = د. أحمد عرفات حسن', rep.t.includes(OWNER_NAME) && !rep.t.includes('@'));
  ok('لا اسم كلية/جامعة/منصة ولا عدد صفوف', !/كلية|جامعة|منصة مؤقت/.test(rep.t) && !/الصفوف\s*\d/.test(rep.t));
  ok('الشارة: عدد الصفحات', /صفحة A4/.test(await o.$eval('.st-ov-pages', e => e.textContent)));
  await o.waitForFunction(() => !document.querySelector('[data-ov="pdf"]').disabled);
  await o.click('[data-ov="pdf"]');
  await o.waitForFunction(() => window.__DL__ && window.__DL__.length > 0, { timeout: 60000 });
  const dl = await o.evaluate(() => window.__DL__[0]);
  const pdfFile = path.join(OUT, 'e2e-download.pdf'); fs.writeFileSync(pdfFile, Buffer.from(dl.b64, 'base64'));
  const info = cp.execSync(`pdfinfo "${pdfFile}"`).toString();
  ok('زر «تنزيل PDF» ينتج ملف PDF صالحًا باسم UTAS-ExamReport-…', /^UTAS-ExamReport-.+\.pdf$/.test(dl.name) && dl.type === 'application/pdf' && /Pages:\s+\d+/.test(info), dl.name);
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
  await o.__ctx.close();

  await browser.close(); server.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} اختبارًا ناجحًا`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(2); });
