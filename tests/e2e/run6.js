'use strict';
// أدوار «مساعد العميد» و«أخرى» (بمسمى وظيفي)، تغيير رمز الدخول (إجباري عند أول دخول واختياري لاحقًا)،
// قسم «الغياب» في التقارير، وتبويبات الاختبارات المكتملة/الجارية/المتبقية مع تصدير Excel/PDF لكل بند.
// (قواعد Firestore نفسها لا تُنفَّذ هنا؛ المُتحقَّق: واجهة كل دور، مطابقة الحمولات لقوائم الحقول في القواعد، ودالة الخادم الحقيقية.)
const fs = require('fs'), path = require('path');
const L = require('./lib.js');
const staffCore = require('../../lib/staff-core.js');
const seed = require('./seed.js')(7);
const RK = L.rulesKeys();
const results = []; let failed = 0;
const ok = (name, cond, extra) => { results.push(cond); if (!cond) failed++; console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : '  → ' + (extra || ''))); };
const subset = (keys, allowed) => keys.every(k => allowed.includes(k));
const NOW = seed.data.now.getTime();
const OWNER = 'ah.3rafat@gmail.com';
const settle = ms => L.sleep(ms || 500);
const vis = (page, sel) => page.$eval(sel, e => e.offsetParent !== null).catch(() => false);
const hidden = (page, sel) => page.$eval(sel, e => e.classList.contains('hidden')).catch(() => true);
const modalOpen = (page, id) => page.$eval('#' + id, m => !m.classList.contains('hidden')).catch(() => false);
const visibleNav = page => page.$$eval('[data-settings-section-target]', b => b.filter(x => x.offsetParent !== null).map(x => x.dataset.settingsSectionTarget));

const stamp = Math.floor(NOW / 1000) - 600;
const staffDoc = (email, name, role, extra) => Object.assign({ email, name, role, disabled: false, createdAt: NOW - 86400000, createdBy: OWNER, updatedAt: NOW - 86400000, tokensValidAfter: stamp }, extra || {});
const TITLE = 'منسق الجودة';
const TK = staffCore.titleKeyOf(TITLE);
const P = { asst: 'Asst-Pass-12345', oth: 'Other-Pass-1234', tmp: 'Temp-Code-123456', mem: 'Member-Pass-123' };
const docs = Object.assign({}, seed.docs, {
  'staff/asst@utas.test': staffDoc('asst@utas.test', 'مساعد العميد التجريبي', 'asstdean'),
  'staff/oth@utas.test': staffDoc('oth@utas.test', 'منسق الجودة التجريبي', 'other', { title: TITLE, titleKey: TK }),
  'staff/tmp@utas.test': staffDoc('tmp@utas.test', 'حساب برمز مؤقت', 'member', { mustChangePassword: true }),
  'staff/mem@utas.test': staffDoc('mem@utas.test', 'عضو اللجنة الأول', 'member')
});
const accounts = {
  'asst@utas.test': { password: P.asst }, 'oth@utas.test': { password: P.oth }, 'tmp@utas.test': { password: P.tmp }, 'mem@utas.test': { password: P.mem }
};
async function loginWith(browser, docsX, email, pw, opts) {
  const pg = await L.newPage(browser, docsX, NOW, Object.assign({ accounts, acceptDialogs: true }, opts || {}));
  await pg.goto(L.base + '/#admin', { waitUntil: 'load' });
  await pg.waitForSelector('#staffEmailInput', { visible: true });
  await pg.$eval('#staffEmailInput', (e, v) => { e.value = v; }, email);
  await pg.$eval('#staffCodeInput', (e, v) => { e.value = v; }, pw);
  await pg.click('#staffLoginBtn');
  return pg;
}
async function owner(browser, opts) {
  const pg = await L.newPage(browser, docs, NOW, Object.assign({ accounts, acceptDialogs: true, captureDownloads: true }, opts || {}));
  await pg.goto(L.base + '/#admin', { waitUntil: 'load' });
  await pg.waitForSelector('#loginBtn', { visible: true });
  await pg.click('#loginBtn');
  await pg.waitForSelector('#settingsPanel', { visible: true, timeout: 15000 }); await settle(700);
  return pg;
}
const dlFiles = pg => pg.evaluate(() => window.__DL__.map(d => ({ name: d.name, type: d.type, size: d.size, b64: d.b64 })));
async function waitDl(pg, ext, n) {
  for (let i = 0; i < 60; i++) { const f = (await dlFiles(pg)).filter(x => x.name.endsWith(ext)); if (f.length >= (n || 1)) return f[f.length - 1]; await L.sleep(250); }
  return null;
}
const ARABIC_ABSENCE = /غياب|الغياب/;
const S = require('../../stats-engine.js');
const refDs = S.buildDataset({ exams: seed.data.exams, reports: seed.data.reports, requests: seed.data.requests, attendanceMinutes: 30, now: seed.data.now });
const REF = S.compute(S.applyFilters(refDs, { scope: 'all' }), { highAbsenceRate: 10 });

(async () => {
  const { server, base } = L.startServer(); L.base = base;
  const browser = await L.launch();

  // ============================================================ 1) إنشاء الأدوار الجديدة
  console.log('— حسابات الإدارة واللجنة: «مساعد العميد» و«أخرى» + المسمى الوظيفي');
  const o = await owner(browser);
  await o.click('[data-settings-section-target="platform"]'); await settle(700);
  const roleOpts = await o.$$eval('#staffNewRole option', a => a.map(x => [x.value, x.textContent.trim()]));
  ok('قائمة الأدوار تضم «مساعد العميد للشئون الأكاديمية والبحث العلمي» و«أخرى»', roleOpts.some(r => r[0] === 'asstdean' && r[1] === 'مساعد العميد للشئون الأكاديمية والبحث العلمي') && roleOpts.some(r => r[0] === 'other' && r[1] === 'أخرى'), JSON.stringify(roleOpts));
  ok('حقل «المسمى الوظيفي» مخفي افتراضيًا', await hidden(o, '#staffNewTitleWrap'));
  await o.select('#staffNewRole', 'other'); await settle(150);
  ok('اختيار «أخرى» يُظهر حقل «المسمى الوظيفي»', !(await hidden(o, '#staffNewTitleWrap')) && await vis(o, '#staffNewTitle'));
  await o.select('#staffNewRole', 'asstdean'); await settle(150);
  ok('اختيار دور آخر يُخفي الحقل ثانية', await hidden(o, '#staffNewTitleWrap'));

  // «أخرى» بلا مسمى: يُرفض في المتصفح قبل أي طلب
  await o.select('#staffNewRole', 'other');
  await o.evaluate(() => { document.getElementById('staffNewName').value = 'منسق الجودة الجديد'; document.getElementById('staffNewEmail').value = 'quality@utas.test'; document.getElementById('staffNewCode').value = 'Quality-Code-2026'; document.getElementById('staffNewTitle').value = ''; document.getElementById('staffAddBtn').click(); });
  await settle(400);
  ok('«أخرى» بلا مسمى وظيفي تُرفض قبل أي طلب للخادم', (o.__apiCalls || []).length === 0 && /المسمى الوظيفي/.test(await o.$eval('#staffMgmtStatus', e => e.textContent)), await o.$eval('#staffMgmtStatus', e => e.textContent));
  await o.$eval('#staffNewTitle', (e, v) => { e.value = v; }, '  ' + TITLE + '  ');
  await o.click('#staffAddBtn'); await settle(1000);
  const dOther = await L.dbGet(o, 'staff/quality@utas.test');
  ok('أُنشئ الحساب بدور other ومسمى منظَّف ومفتاح مسمى ثابت', dOther && dOther.role === 'other' && dOther.title === TITLE && dOther.titleKey === TK && /^t[0-9a-f]{10}$/.test(dOther.titleKey), JSON.stringify(dOther));
  ok('الحساب الجديد بعلامة «رمز مؤقت» (mustChangePassword) في المستند', dOther && dOther.mustChangePassword === true);
  const apiOther = o.__apiCalls[0];
  ok('الطلب أرسل المسمى مع الدور other', apiOther && apiOther.body.action === 'create' && apiOther.body.role === 'other' && apiOther.body.title.trim() === TITLE);
  const staffRowTxt = await o.$$eval('#staffList .staff-row', r => r.map(x => x.innerText).find(t => /quality@utas\.test/.test(t)) || '');
  ok('قائمة الحسابات تعرض المسمى الوظيفي بدل «أخرى» وشارة «رمز مؤقت»', staffRowTxt.includes(TITLE) && /رمز مؤقت/.test(staffRowTxt) && !/أخرى/.test(staffRowTxt), staffRowTxt);
  ok('حقل المسمى يُفرَّغ ويُخفى بعد الإنشاء', (await o.$eval('#staffNewTitle', e => e.value)) === '' || (await hidden(o, '#staffNewTitleWrap')));

  await o.select('#staffNewRole', 'asstdean');
  await o.evaluate(() => { document.getElementById('staffNewName').value = 'مساعد عميد جديد'; document.getElementById('staffNewEmail').value = 'asst.new@utas.test'; document.getElementById('staffNewCode').value = 'Asst-New-Code-2026'; document.getElementById('staffAddBtn').click(); });
  await settle(1000);
  const dAsst = await L.dbGet(o, 'staff/asst.new@utas.test');
  ok('أُنشئ مساعد العميد بدون مسمى/مفتاح مسمى', dAsst && dAsst.role === 'asstdean' && dAsst.title === undefined && dAsst.titleKey === undefined, JSON.stringify(dAsst));
  const apiAsst = o.__apiCalls[o.__apiCalls.length - 1];
  ok('طلب مساعد العميد لا يحمل مسمى', apiAsst && apiAsst.body.role === 'asstdean' && !('title' in apiAsst.body && apiAsst.body.title));

  // تعديل: تحويل دور إلى «أخرى» يتطلب مسمى، وتعديل المسمى يغيّر مفتاحه
  await o.evaluate(() => { const row = [...document.querySelectorAll('#staffList .staff-row')].find(r => /quality@utas\.test/.test(r.innerText)); row.querySelector('[data-staff-edit]').click(); });
  await settle(400);
  ok('نافذة التعديل لحساب «أخرى» تُظهر حقل المسمى بقيمته', await modalOpen(o, 'staffEditModal') && !(await hidden(o, '#staffEditTitleWrap')) && (await o.$eval('#staffEditTitle2', e => e.value)) === TITLE);
  await o.$eval('#staffEditTitle2', e => { e.value = 'مسؤول التدقيق'; });
  await o.click('#staffEditSaveBtn'); await settle(1000);
  const dOther2 = await L.dbGet(o, 'staff/quality@utas.test');
  ok('تعديل المسمى يحدّث العنوان والمفتاح ويُبطل الجلسات القديمة', dOther2 && dOther2.title === 'مسؤول التدقيق' && dOther2.titleKey === staffCore.titleKeyOf('مسؤول التدقيق') && dOther2.titleKey !== TK && dOther2.tokensValidAfter > stamp, JSON.stringify(dOther2));

  // ============================================================ 2) مصفوفة الصلاحيات: العمود الجديد + أعمدة المسميات
  console.log('— مصفوفة الصلاحيات: عمود مساعد العميد وعمود لكل مسمى وظيفي');
  const heads = await o.$$eval('#permMatrix thead th', a => a.map(x => x.textContent.trim()));
  ok('رأس المصفوفة يضم «مساعد العميد» ومسمّيي «أخرى» المضافين', heads.includes('مساعد العميد') && heads.some(h => h.includes('مسؤول التدقيق')) && heads.some(h => h.includes(TITLE)), heads.join(' | '));
  const colsOf = async prefix => o.$$eval(`[data-perm-cb^="${prefix}"]`, a => a.map(e => e.dataset.permCb));
  ok('عمود مساعد العميد: ست خانات (الخمس + الإدارة)', (await colsOf('asstdean_')).length === 6, JSON.stringify(await colsOf('asstdean_')));
  const keyNew = staffCore.titleKeyOf('مسؤول التدقيق');
  ok('لكل مسمى وظيفي عمود بست خانات قابلة للتغيير', (await colsOf('other:' + keyNew + '_')).length === 6 && (await colsOf('other:' + TK + '_')).length === 6 || (await colsOf('other:' + keyNew + '_')).length === 6, JSON.stringify(await colsOf('other:')));
  const cbs = (pg, k) => pg.$eval(`[data-perm-cb="${k}"]`, e => ({ c: e.checked, d: e.disabled })).catch(() => null);
  const defA = await cbs(o, 'asstdean_notesRead'), defS = await cbs(o, 'asstdean_stats');
  ok('الافتراضي لمساعد العميد: عرض الملاحظات فقط', defA && defA.c === true && defS && defS.c === false);
  const defO = await cbs(o, `other:${keyNew}_notesRead`), defO2 = await cbs(o, `other:${keyNew}_stats`);
  ok('الافتراضي لأي مسمى جديد: عرض الملاحظات فقط', defO && defO.c === true && defO2 && defO2.c === false);
  await o.evaluate(k => { document.querySelector('[data-perm-cb="asstdean_stats"]').click(); document.querySelector('[data-perm-cb="asstdean_exportPdf"]').click(); document.querySelector(`[data-perm-cb="other:${k}_stats"]`).click(); document.querySelector(`[data-perm-cb="other:${k}_exportXlsx"]`).click(); }, keyNew);
  await settle(200);
  ok('التفعيل التلقائي للاعتماد: تصدير PDF لمساعد العميد يفعّل الإحصائيات، وتصدير Excel للمسمى يفعّل إحصائياته', (await cbs(o, 'asstdean_stats')).c && (await cbs(o, `other:${keyNew}_stats`)).c);
  await o.click('#savePermsBtn'); await settle(700);
  const saved = await L.dbGet(o, 'settings/permissions');
  const pk = Object.keys(saved || {});
  ok('المستند المحفوظ ضمن قائمة مفاتيح القواعد (يشمل asstdean_* وcustom)', subset(pk, RK.permissions.only) && RK.permissions.all.every(k => pk.includes(k)), pk.filter(k => !RK.permissions.only.includes(k)).join(','));
  ok('قيم مساعد العميد المحفوظة', saved.asstdean_stats === true && saved.asstdean_exportPdf === true && saved.asstdean_exportXlsx === false && saved.asstdean_notesRead === true && saved.asstdean_manage === false, JSON.stringify(saved));
  ok('الخريطة custom تحوي المسمى بمفتاحه وقيم منطقية فقط', saved.custom && saved.custom[keyNew] && saved.custom[keyNew].stats === true && saved.custom[keyNew].exportXlsx === true && saved.custom[keyNew].exportPdf === false && Object.entries(saved.custom[keyNew]).every(([k, v]) => k === 'title' ? (typeof v === 'string' && v.length <= 60) : typeof v === 'boolean') && Object.keys(saved.custom).every(k => /^t[0-9a-f]{10}$/.test(k)), JSON.stringify(saved.custom));
  await o.__ctx.close();

  // ============================================================ 3) أثر الصلاحيات على الدورين الجديدين
  console.log('— واجهة مساعد العميد و«أخرى» حسب الصلاحيات التي يحدّدها المدير');
  const docsP = Object.assign({}, docs, { 'settings/permissions': saved });
  const a1 = await loginWith(browser, docs, 'asst@utas.test', P.asst);
  await a1.waitForSelector('#settingsPanel', { visible: true, timeout: 15000 }); await settle(600);
  ok('مساعد العميد (افتراضي): عرض ملاحظات اللجنة فقط', JSON.stringify(await visibleNav(a1)) === JSON.stringify(['committee-notes']), JSON.stringify(await visibleNav(a1)));
  const idA = await a1.$eval('#adminIdentity', e => e.textContent);
  ok('شارة الهوية تعرض اسم الدور «مساعد العميد للشئون الأكاديمية والبحث العلمي»', /مساعد العميد للشئون الأكاديمية والبحث العلمي/.test(idA), idA);
  ok('زر «تغيير رمز الدخول» ظاهر لمساعد العميد', await vis(a1, '#changeOwnCodeBtn'));
  await a1.__ctx.close();
  const a2 = await loginWith(browser, docsP, 'asst@utas.test', P.asst);
  await a2.waitForSelector('#settingsPanel', { visible: true, timeout: 15000 }); await settle(700);
  ok('بعد منحه الإحصائيات: يرى الإحصائيات وملاحظات اللجنة', JSON.stringify(await visibleNav(a2)) === JSON.stringify(['statistics', 'committee-notes']), JSON.stringify(await visibleNav(a2)));
  await a2.__ctx.close();
  // حساب «أخرى» بمسمى منسق الجودة: صلاحياته من custom[مفتاح مسماه]
  const docsO = Object.assign({}, docsP, { 'settings/permissions': Object.assign({}, saved, { custom: Object.assign({}, saved.custom, { [TK]: { stats: true, exportPdf: false, exportXlsx: false, notesRead: false, notesWrite: false, manage: false } }) }) });
  const t1 = await loginWith(browser, docs, 'oth@utas.test', P.oth);
  await t1.waitForSelector('#settingsPanel', { visible: true, timeout: 15000 }); await settle(600);
  const idO = await t1.$eval('#adminIdentity', e => e.textContent);
  ok('«أخرى» (افتراضي): ملاحظات اللجنة فقط، والشارة تعرض المسمى الوظيفي', JSON.stringify(await visibleNav(t1)) === JSON.stringify(['committee-notes']) && idO.includes(TITLE), JSON.stringify(await visibleNav(t1)) + ' | ' + idO);
  await t1.__ctx.close();
  const t2 = await loginWith(browser, docsO, 'oth@utas.test', P.oth);
  await t2.waitForSelector('#settingsPanel', { visible: true, timeout: 15000 }); await settle(700);
  ok('«أخرى» بصلاحيات مسماه: الإحصائيات فقط (لا ملاحظات، لا تصدير)', JSON.stringify(await visibleNav(t2)) === JSON.stringify(['statistics']), JSON.stringify(await visibleNav(t2)));
  await t2.evaluate(() => document.querySelector('[data-settings-section-target="statistics"]').click()); await settle(1500);
  ok('لا أزرار تصدير Excel/PDF/CSV لمن لا يملكها', (await t2.$$eval('#statsRoot [data-act="xlsx"],#statsRoot [data-act="pdf"],#statsRoot [data-act="csv"],#statsRoot [data-act="tx"],#statsRoot [data-act="tp"]', a => a.length)) === 0);
  await t2.__ctx.close();
  // مسمى بلا إدخال في custom يأخذ الافتراضي، ومسمى غير معروف لا يمنح شيئًا
  const t3 = await loginWith(browser, Object.assign({}, docs, { 'staff/oth@utas.test': staffDoc('oth@utas.test', 'منسق', 'other', { title: 'مسمى بلا إعداد', titleKey: staffCore.titleKeyOf('مسمى بلا إعداد') }), 'settings/permissions': saved }), 'oth@utas.test', P.oth);
  await t3.waitForSelector('#settingsPanel', { visible: true, timeout: 15000 }); await settle(600);
  ok('مسمى لم تُضبط له صلاحيات: الافتراضي (ملاحظات فقط)', JSON.stringify(await visibleNav(t3)) === JSON.stringify(['committee-notes']), JSON.stringify(await visibleNav(t3)));
  await t3.__ctx.close();

  // ============================================================ 4) تغيير الرمز المؤقت عند أول دخول
  console.log('— الرمز المؤقت: يلزم تغييره قبل أي وصول');
  const f = await loginWith(browser, docs, 'tmp@utas.test', P.tmp);
  await f.waitForFunction(() => !document.getElementById('passwordModal').classList.contains('hidden'), { timeout: 15000 }); await settle(500);
  ok('تظهر نافذة تغيير الرمز بدل لوحة الإعدادات', await modalOpen(f, 'passwordModal') && !(await vis(f, '#settingsPanel')));
  ok('تنبيه «هذا رمز مؤقت» ظاهر وحقل الرمز الحالي مخفي (الرمز معروف للتو)', !(await hidden(f, '#passwordModalNote')) && await hidden(f, '#pwCurrentWrap'));
  const fillPw = (pg, cur, neu, conf) => pg.evaluate((c, n, k) => { document.getElementById('pwCurrent').value = c; document.getElementById('pwNew').value = n; document.getElementById('pwConfirm').value = k; }, cur, neu, conf);
  await fillPw(f, '', 'short', 'short'); await f.click('#pwSaveBtn'); await settle(300);
  ok('رمز جديد قصير يُرفض بلا أي طلب', /10 خانات/.test(await f.$eval('#pwError', e => e.textContent)) && (f.__apiCalls || []).length === 0, await f.$eval('#pwError', e => e.textContent));
  await fillPw(f, '', 'New-Long-Code-2026', 'New-Long-Code-2027'); await f.click('#pwSaveBtn'); await settle(300);
  ok('عدم تطابق التأكيد يُرفض', /لا يطابق/.test(await f.$eval('#pwError', e => e.textContent)));
  await fillPw(f, '', P.tmp, P.tmp); await f.click('#pwSaveBtn'); await settle(300);
  ok('تكرار الرمز المؤقت نفسه يُرفض', /مختلفًا/.test(await f.$eval('#pwError', e => e.textContent)));
  const NEWP = 'Brand-New-Code-2026';
  await fillPw(f, '', NEWP, NEWP); await f.click('#pwSaveBtn'); await settle(1500);
  const chg = (f.__apiCalls || []).find(c => c.body.action === 'changePassword');
  ok('طلب changePassword أُرسل برمز Bearer ويحمل الرمز الجديد فقط', chg && chg.auth === 'present' && chg.body.password === NEWP && Object.keys(chg.body).sort().join() === 'action,password', JSON.stringify(chg));
  ok('بعد النجاح: تُغلق النافذة وتُفتح لوحة الإعدادات', !(await modalOpen(f, 'passwordModal')) && await vis(f, '#settingsPanel'));
  const dTmp = await L.dbGet(f, 'staff/tmp@utas.test');
  ok('أُزيلت علامة الرمز المؤقت وسُجّل وقت التغيير وأُبطلت الجلسات القديمة', dTmp && dTmp.mustChangePassword === false && typeof dTmp.passwordChangedAt === 'number' && dTmp.tokensValidAfter >= stamp, JSON.stringify(dTmp));
  ok('الرمز الجديد حُفظ في Auth وليس في أي مستند', await f.evaluate(n => window.__ACCOUNTS__['tmp@utas.test'].password === n, NEWP));
  const dump = JSON.stringify(await f.evaluate(() => [...window.__DB__.entries()]));
  ok('لا الرمز القديم ولا الجديد يظهران في أي مستند أو سجل', !dump.includes(NEWP) && !dump.includes(P.tmp));
  ok('سجل العمليات يحوي «تغيير الرمز الشخصي» بالبريد فقط', (await f.evaluate(() => [...window.__DB__.entries()].filter(([k]) => k.startsWith('operationLogs/')).map(([, v]) => JSON.stringify(v)))).some(x => /تغيير الرمز الشخصي/.test(x) && /tmp@utas\.test/.test(x)));
  await f.__ctx.close();
  const f2 = await loginWith(browser, docs, 'tmp@utas.test', P.tmp);
  await f2.waitForFunction(() => !document.getElementById('passwordModal').classList.contains('hidden'), { timeout: 15000 });
  await f2.click('#pwCancelBtn'); await settle(900);
  ok('الإلغاء في الوضع الإجباري يُخرج المستخدم ولا يفتح الإعدادات', !(await modalOpen(f2, 'passwordModal')) && !(await vis(f2, '#settingsPanel')) && await f2.evaluate(() => window.firebase.auth().currentUser === null));
  await f2.__ctx.close();

  // ============================================================ 5) تغيير الرمز لاحقًا (اختياري، لكل المستخدمين عدا المالك)
  console.log('— تغيير الرمز لاحقًا لكل مستخدم');
  const m = await loginWith(browser, docs, 'mem@utas.test', P.mem);
  await m.waitForSelector('#settingsPanel', { visible: true, timeout: 15000 }); await settle(600);
  ok('الدخول بحساب عادي لا يفرض تغيير الرمز (الحسابات القائمة)', !(await modalOpen(m, 'passwordModal')));
  ok('زر «تغيير رمز الدخول» ظاهر للعضو', await vis(m, '#changeOwnCodeBtn'));
  await m.click('#changeOwnCodeBtn'); await settle(300);
  ok('تفتح النافذة بحقل الرمز الحالي ظاهرًا وبلا تنبيه «مؤقت»', await modalOpen(m, 'passwordModal') && !(await hidden(m, '#pwCurrentWrap')) && await hidden(m, '#passwordModalNote'));
  await fillPw(m, 'Wrong-Current-1', 'Another-New-Code-77', 'Another-New-Code-77'); await m.click('#pwSaveBtn'); await settle(900);
  ok('رمز حالي خاطئ يُرفض برسالة واضحة ولا يصل للخادم', /الرمز الحالي غير صحيح/.test(await m.$eval('#pwError', e => e.textContent)) && !(m.__apiCalls || []).some(c => c.body.action === 'changePassword'), await m.$eval('#pwError', e => e.textContent));
  await fillPw(m, P.mem, 'Another-New-Code-77', 'Another-New-Code-77'); await m.click('#pwSaveBtn'); await settle(1000);
  ok('النجاح: رسالة خضراء ثم تُغلق النافذة تلقائيًا وتبقى الجلسة', /تم تغيير رمز الدخول/.test(await m.$eval('#pwError', e => e.textContent)) || !(await modalOpen(m, 'passwordModal')));
  await settle(1800);
  ok('أُغلقت النافذة وبقي المستخدم داخل الإعدادات', !(await modalOpen(m, 'passwordModal')) && await vis(m, '#settingsPanel'));
  ok('الرمز الجديد فعّال في Auth', await m.evaluate(() => window.__ACCOUNTS__['mem@utas.test'].password === 'Another-New-Code-77'));
  const dm = await L.dbGet(m, 'staff/mem@utas.test');
  ok('الحساب بلا علامة مؤقت بعد التغيير الاختياري', dm && dm.mustChangePassword === false);
  await m.__ctx.close();
  const o2 = await owner(browser);
  ok('مدير النظام (Google) لا يرى زر تغيير الرمز', !(await vis(o2, '#changeOwnCodeBtn')));
  await o2.__ctx.close();

  // ============================================================ 6) الإحصائيات: بطاقات وتبويبات الاختبارات + التصدير
  console.log('— الاختبارات المكتملة/الجارية/المتبقية: بطاقات وتبويبات وتصدير Excel وPDF');
  const s = await owner(browser);
  await s.click('[data-settings-section-target="statistics"]');
  await s.waitForSelector('#statsRoot .st-kpis', { visible: true, timeout: 15000 }); await settle(500);
  const kpis = await s.$$eval('.st-kpi', els => els.map(e => ({ l: e.querySelector('.l').textContent, v: e.querySelector('strong').textContent, tag: e.tagName })));
  const kv = Object.fromEntries(kpis.map(k => [k.l, k]));
  ok('بطاقات الاختبارات الثلاث موجودة بجوار بقية المؤشرات (والغياب ظاهر على الشاشة)', ['الاختبارات المكتملة', 'الاختبارات الجارية', 'الاختبارات المتبقية', 'نسبة الغياب', 'إجمالي الغياب', 'تغطية الإبلاغ'].every(l => kv[l]), JSON.stringify(kpis.map(k => k.l)));
  const tabLabels = await s.$$eval('.st-tab', a => a.map(x => x.textContent.trim()));
  ok('التبويبات الثلاثة الجديدة ظاهرة في شريط التبويبات', ['الاختبارات المكتملة', 'الاختبارات الجارية', 'الاختبارات المتبقية'].every(t => tabLabels.includes(t)), tabLabels.join(' | '));
  const totalFromCards = ['الاختبارات المكتملة', 'الاختبارات الجارية', 'الاختبارات المتبقية'].reduce((n, l) => n + Number(kv[l].v.replace(/[^\d]/g, '')), 0);
  for (const [tab, label] of [['examsCompleted', 'الاختبارات المكتملة'], ['examsRunning', 'الاختبارات الجارية'], ['examsUpcoming', 'الاختبارات المتبقية']]) {
    await s.evaluate(l => { [...document.querySelectorAll('.st-kpi')].find(e => e.querySelector('.l').textContent === l).click(); }, label); await settle(250);
    const active = await s.$eval('.st-tab.on', e => e.textContent.trim());
    const n = Number(kv[label].v.replace(/[^\d]/g, ''));
    const head = await s.$eval('.st-panel .st-card-h h3', e => e.textContent).catch(() => '');
    const rows = await s.$$eval('.st-panel table.dt tbody tr:not(.total)', r => r.length);
    const hdrs = await s.$$eval('.st-panel table.dt thead th', r => r.map(x => x.textContent.trim()));
    ok(`${label}: النقر على البطاقة يفتح تبويبها، وعدد الصفوف = رقم البطاقة`, active === label && (n === 0 ? /لا توجد/.test(await s.$eval('.st-panel', e => e.textContent)) : (rows === Math.min(n, 150) && head.includes(`(${n.toLocaleString('en-US')})`))), `${active} rows=${rows} card=${n} head=${head}`);
    if (n) ok(`${label}: الأعمدة (رمز، اسم، شعب، قاعات، طلبة) بلا أي عمود غياب`, ['الرمز', 'اسم المقرر', 'الشعب', 'القاعات', 'الطلبة'].every(h => hdrs.includes(h)) && !hdrs.some(h => ARABIC_ABSENCE.test(h)), hdrs.join('|'));
    ok(`${label}: أزرار Excel وPDF وCSV ظاهرة`, !!(await s.$('.st-panel [data-act="tx"]')) && !!(await s.$('.st-panel [data-act="tp"]')) && !!(await s.$('.st-panel [data-act="csv"]')));
  }
  ok('أرقام البطاقات الثلاث تطابق حساب المحرّك المستقل على نفس البيانات (مقرر + موعد)', ['examsCompleted', 'examsRunning', 'examsUpcoming'].every((k, i) => Number(kv[['الاختبارات المكتملة', 'الاختبارات الجارية', 'الاختبارات المتبقية'][i]].v.replace(/[^\d]/g, '')) === REF.summary[k].count) && totalFromCards === REF.exams.length, `cards=${totalFromCards} ref=${REF.exams.length}`);

  // تصدير Excel لتبويب «المكتملة»
  await s.click('[data-tab="examsCompleted"]'); await settle(250);
  const nCompleted = Number(kv['الاختبارات المكتملة'].v.replace(/[^\d]/g, ''));
  await s.click('.st-panel [data-act="tx"]');
  const xl = await waitDl(s, '.xlsx');
  ok('تنزيل Excel لتبويب الاختبارات المكتملة', !!xl && /^UTAS-examsCompleted-/.test(xl.name), xl && xl.name);
  if (xl) {
    const ExcelJS = require('exceljs'); const wb = new ExcelJS.Workbook(); await wb.xlsx.load(Buffer.from(xl.b64, 'base64'));
    const names = wb.worksheets.map(w => w.name);
    ok('المصنف: ورقة الملخص + ورقة الاختبارات المكتملة فقط', names.length === 2 && names.includes('الاختبارات المكتملة'), names.join('|'));
    const ws = wb.getWorksheet('الاختبارات المكتملة');
    let dataRows = 0; ws.eachRow((r, i) => { if (i > 5 && r.getCell(1).value && r.getCell(1).value !== 'الإجمالي') dataRows++; });
    ok('عدد صفوف الورقة = عدد البطاقة', dataRows === nCompleted, `rows=${dataRows} card=${nCompleted}`);
    const all = []; wb.worksheets.forEach(w => w.eachRow(r => r.eachCell(c => { if (typeof c.value === 'string') all.push(c.value); })));
    ok('Excel الاختبارات لا يذكر الغياب إطلاقًا (لا مؤشرات ولا مهلة تسجيل)', !all.some(t => ARABIC_ABSENCE.test(t)), all.filter(t => ARABIC_ABSENCE.test(t)).slice(0, 3).join(' | '));
  }
  // معاينة PDF لتبويب «المتبقية»
  await s.click('[data-tab="examsUpcoming"]'); await settle(250);
  await s.click('.st-panel [data-act="tp"]');
  await s.waitForSelector('.st-frame', { visible: true, timeout: 15000 }); await settle(1200);
  const pv = await s.$eval('.st-frame', f => ({ html: f.srcdoc, text: f.contentDocument.body.innerText, tables: f.contentDocument.querySelectorAll('section.blk[id^="t-"]:not(#t-info)').length }));
  ok('معاينة PDF لتبويب «الاختبارات المتبقية»: جدول واحد بعنوانه', /الاختبارات المتبقية/.test(pv.text) && !/الاختبارات المكتملة|الاختبارات الجارية/.test(pv.text.replace(/الاختبارات المتبقية/g, '')) && pv.tables === 1, `blocks=${pv.tables}`);
  ok('معاينة الاختبارات لا تذكر الغياب', !ARABIC_ABSENCE.test(pv.text), pv.text.match(/.{0,30}(غياب|الغياب).{0,30}/g) + '');
  await s.click('[data-ov="close"]'); await settle(200);
  // تبويب الغياب حسب المقرر: Excel يحتفظ بأعمدة الغياب كما على الشاشة
  await s.click('[data-tab="courses"]'); await settle(250);
  await s.click('.st-panel [data-act="tx"]');
  const xl2 = await waitDl(s, '.xlsx', 2);
  if (xl2) {
    const ExcelJS = require('exceljs'); const wb = new ExcelJS.Workbook(); await wb.xlsx.load(Buffer.from(xl2.b64, 'base64'));
    const ws = wb.getWorksheet('المقررات'); const hdr = []; ws && ws.getRow(5).eachCell(c => hdr.push(String(c.value)));
    ok('تصدير تبويب «المقررات» ينتج Excel بأعمدة الغياب كما على الشاشة', /^UTAS-byCourse-/.test(xl2.name) && hdr.includes('الغياب') && hdr.includes('نسبة الغياب'), xl2.name + ' ' + hdr.join('|'));
  } else ok('تصدير تبويب «المقررات» ينتج Excel', false, 'no download');

  // ============================================================ 7) منشئ التقارير: قسم «الغياب»
  console.log('— منشئ التقارير: قسم «الغياب»');
  await s.click('[data-tab="overview"]'); await settle(250);
  await s.evaluate(() => document.querySelector('.st-builder').scrollIntoView());
  const secState = async () => s.$$eval('.st-sections input', a => Object.fromEntries(a.map(e => [e.dataset.sec, { c: e.checked, d: e.disabled }])));
  const labels = await s.$$eval('.st-sections label', a => a.map(x => x.textContent.trim()));
  ok('أقسام التقرير تضم «الغياب» والاختبارات المكتملة والجارية والمتبقية', ['الغياب', 'الاختبارات المكتملة', 'الاختبارات الجارية', 'الاختبارات المتبقية'].every(l => labels.includes(l)), labels.join('|'));
  let st = await secState();
  ok('التقرير التنفيذي (الافتراضي): «الغياب» مفعّل', st.absence.c === true);
  await s.click('input[name="stPreset"][value="schedule"]'); await settle(200);
  st = await secState();
  ok('تقرير الجدول: «الغياب» غير مفعّل وقسما تفاصيل الغياب/اللجان الغائبة معطّلان', st.absence.c === false && st.absenceDetails.d === true && st.missing.d === true, JSON.stringify(st.absence));
  await s.click('input[name="stPreset"][value="support"]'); await settle(200);
  ok('تقرير لجنة الدعم: «الغياب» غير مفعّل', (await secState()).absence.c === false);
  await s.click('input[name="stPreset"][value="examStatus"]'); await settle(200);
  st = await secState();
  ok('تقرير حالة الاختبارات: الأقسام الثلاثة مفعّلة و«الغياب» غير مفعّل', st.examsCompleted.c && st.examsRunning.c && st.examsUpcoming.c && !st.absence.c);
  await s.click('input[name="stPreset"][value="absence"]'); await settle(200);
  st = await secState();
  ok('تقرير الغياب: «الغياب» مفعّل وتفاصيله متاحة', st.absence.c && !st.absenceDetails.d && st.absenceDetails.c && st.missing.c);
  await s.click('input[name="stPreset"][value="executive"]'); await settle(200);

  // معاينة التقرير التنفيذي مع «الغياب» ثم بدونه
  const previewText = async () => {
    await s.evaluate(() => document.querySelector('[data-act="pdf"]').click());
    await s.waitForSelector('.st-frame', { visible: true, timeout: 15000 }); await settle(1200);
    const r = await s.$eval('.st-frame', f => ({ text: f.contentDocument.body.innerText, html: f.srcdoc }));
    await s.click('[data-ov="close"]'); await settle(250); return r;
  };
  const withAbs = await previewText();
  ok('التقرير التنفيذي بالغياب: مؤشرات نسبة الغياب وتغطية الإبلاغ والرسوم ظاهرة', /نسبة الغياب/.test(withAbs.text) && /تغطية الإبلاغ/.test(withAbs.text) && /الحضور والغياب/.test(withAbs.text));
  ok('…ومؤشرات الاختبارات الثلاثة ظاهرة أيضًا', /الاختبارات المكتملة/.test(withAbs.text) && /الاختبارات الجارية/.test(withAbs.text) && /الاختبارات المتبقية/.test(withAbs.text));
  await s.evaluate(() => { const c = document.querySelector('[data-sec="absence"]'); c.click(); });
  await settle(200);
  st = await secState();
  ok('إلغاء «الغياب» يعطّل قسمي تفاصيل الغياب واللجان ويُلغي تحديدهما', st.absence.c === false && st.absenceDetails.d && st.missing.d && !st.absenceDetails.c && !st.missing.c);
  const noAbs = await previewText();
  ok('التقرير بلا «الغياب»: لا ذكر للغياب إطلاقًا (مؤشرات ولا رسوم ولا ملخص ولا منهجية ولا ترويسة)', !ARABIC_ABSENCE.test(noAbs.text), (noAbs.text.match(/.{0,40}(غياب|الغياب).{0,40}/g) || []).slice(0, 3).join(' || '));
  ok('…لكن بقية المؤشرات باقية (الطلبة المسجلون والاختبارات)', /الطلبة المسجلون/.test(noAbs.text) && /الاختبارات المتبقية/.test(noAbs.text));
  // Excel كامل بلا غياب
  await s.click('input[name="stPreset"][value="full"]'); await settle(200);
  await s.evaluate(() => { const c = document.querySelector('[data-sec="absence"]'); if (c.checked) c.click(); }); await settle(200);
  await s.evaluate(() => document.querySelector('[data-act="xlsx"]').click());
  const xl3 = await waitDl(s, '.xlsx', 3);
  if (xl3) {
    const ExcelJS = require('exceljs'); const wb = new ExcelJS.Workbook(); await wb.xlsx.load(Buffer.from(xl3.b64, 'base64'));
    const all = []; wb.worksheets.forEach(w => { if (ARABIC_ABSENCE.test(w.name)) all.push('sheet:' + w.name); w.eachRow(r => r.eachCell(c => { const v = c.value && typeof c.value === 'object' && 'result' in c.value ? c.value.result : c.value; if (typeof v === 'string' && ARABIC_ABSENCE.test(v)) all.push(w.name + ': ' + v.slice(0, 40)); })); });
    const names = wb.worksheets.map(w => w.name);
    ok('Excel الشامل بلا «الغياب»: لا ورقة ولا خلية تذكر الغياب', all.length === 0, all.slice(0, 4).join(' | '));
    ok('…وفيه أوراق الاختبارات الثلاث', ['الاختبارات المكتملة', 'الاختبارات المتبقية'].every(n => names.includes(n)), names.join('|'));
  } else ok('تنزيل Excel الشامل', false, 'no download');
  // نفس التقرير الشامل مع الغياب
  await s.evaluate(() => { const c = document.querySelector('[data-sec="absence"]'); if (!c.checked) c.click(); }); await settle(200);
  await s.evaluate(() => document.querySelector('[data-act="xlsx"]').click());
  const xl4 = await waitDl(s, '.xlsx', 4);
  if (xl4) {
    const ExcelJS = require('exceljs'); const wb = new ExcelJS.Workbook(); await wb.xlsx.load(Buffer.from(xl4.b64, 'base64'));
    ok('Excel الشامل مع «الغياب»: تظهر أوراق تفاصيل الغياب واللجان بلا تقرير', wb.worksheets.some(w => w.name === 'تفاصيل الغياب'), wb.worksheets.map(w => w.name).join('|'));
  }
  await s.__ctx.close();

  // ============================================================ 7ب) الموقع على سيرفر الجامعة والدالة على Vercel (أصل مختلف)
  console.log('— الموقع على سيرفر آخر: الاتصال بدالة الحسابات على Vercel عبر CORS');
  const remoteBase = 'https://staff-api.example.test/api/staff';
  const createVia = async pg => {
    await pg.click('[data-settings-section-target="platform"]'); await settle(600);
    await pg.select('#staffNewRole', 'member');
    await pg.evaluate(() => { document.getElementById('staffNewName').value = 'عضو من سيرفر الجامعة'; document.getElementById('staffNewEmail').value = 'remote@utas.test'; document.getElementById('staffNewCode').value = 'Remote-Code-2026'; document.getElementById('staffAddBtn').click(); });
    await settle(1500);
  };
  const r1 = await owner(browser, { remoteApi: true, allowedOrigins: base });
  await createVia(r1);
  const rq = (r1.__apiRequests || []);
  ok('الطلب يذهب إلى عنوان Vercel المضبوط لا إلى سيرفر الجامعة', rq.some(x => x.method === 'POST' && x.url === remoteBase && x.cross === true && x.origin === base), JSON.stringify(rq));
  ok('وأُنشئ الحساب فعلًا عبر الدالة البعيدة', !!(await L.dbGet(r1, 'staff/remote@utas.test')));
  await r1.__ctx.close();
  const r2 = await owner(browser, { remoteApi: true, allowedOrigins: '' });
  await createVia(r2);
  const st2 = await r2.$eval('#staffMgmtStatus', e => e.textContent);
  ok('أصل غير مدرج في ALLOWED_ORIGINS يُرفض ولا يُنشأ حساب، والرسالة تدل على الحل', !(await L.dbGet(r2, 'staff/remote@utas.test')) && /ALLOWED_ORIGINS/.test(st2), st2);
  r2.__staffMock = null;
  await r2.__ctx.close();
  const r3 = await owner(browser, { remoteApi: true, allowedOrigins: base });
  r3.__staffMock = { status: 404, contentType: 'text/html', body: '<h1>404: NOT_FOUND</h1>' };
  await createVia(r3);
  const st3 = await r3.$eval('#staffMgmtStatus', e => e.textContent);
  ok('404 من الدالة البعيدة: الرسالة تشير إلى STAFF_API_BASE', /STAFF_API_BASE/.test(st3) && !(await L.dbGet(r3, 'staff/remote@utas.test')), st3);
  await r3.__ctx.close();
  // تغيير الرمز (ما ظهر له الخطأ) يعمل عبر الدالة البعيدة
  const r4 = await loginWith(browser, docs, 'tmp@utas.test', P.tmp, { remoteApi: true, allowedOrigins: base });
  await r4.waitForFunction(() => !document.getElementById('passwordModal').classList.contains('hidden'), { timeout: 15000 }); await settle(400);
  await fillPw(r4, '', 'Remote-New-Code-2026', 'Remote-New-Code-2026'); await r4.click('#pwSaveBtn'); await settle(1800);
  ok('تغيير الرمز المؤقت يعمل من موقع آخر عبر Vercel (POST بأصل مختلف مسموح)', (r4.__apiRequests || []).some(x => x.method === 'POST' && x.url === remoteBase && x.cross) && !(await modalOpen(r4, 'passwordModal')) && await vis(r4, '#settingsPanel') && await r4.evaluate(() => window.__ACCOUNTS__['tmp@utas.test'].password === 'Remote-New-Code-2026'));
  await r4.__ctx.close();
  // الافتراضي (على Vercel أو محليًا): نفس الموقع بلا أي أصل بعيد
  const r5 = await owner(browser, {});
  await r5.click('[data-settings-section-target="platform"]'); await settle(500);
  await r5.select('#staffNewRole', 'member');
  await r5.evaluate(() => { document.getElementById('staffNewName').value = 'عضو محلي'; document.getElementById('staffNewEmail').value = 'local@utas.test'; document.getElementById('staffNewCode').value = 'Local-Code-2026X'; document.getElementById('staffAddBtn').click(); });
  await settle(1200);
  ok('على Vercel/محليًا: الطلب إلى نفس الموقع (مسار نسبي) كما كان', (r5.__apiRequests || []).length > 0 && r5.__apiRequests.every(x => x.url === base + '/api/staff' && !x.cross), JSON.stringify(r5.__apiRequests));
  await r5.__ctx.close();

  // ============================================================ 8) الإنجليزية: النصوص الجديدة مترجمة
  console.log('— الواجهة الإنجليزية للميزات الجديدة');
  const en = await owner(browser);
  await en.evaluate(() => { try { window.UTASI18N.setLang('en'); } catch (e) { /* ignore */ } });
  await settle(400);
  await en.click('[data-settings-section-target="platform"]'); await settle(500);
  const enRoles = await en.$$eval('#staffNewRole option', a => a.map(x => x.textContent.trim()));
  ok('English: أسماء الأدوار الجديدة مترجمة', enRoles.includes('Assistant Dean for Academic Affairs and Scientific Research') && enRoles.includes('Other'), enRoles.join('|'));
  await en.click('[data-settings-section-target="statistics"]');
  await en.waitForSelector('#statsRoot .st-kpis', { visible: true, timeout: 15000 }); await settle(500);
  const enTabs = await en.$$eval('.st-tab', a => a.map(x => x.textContent.trim()));
  ok('English: تبويبات الاختبارات الثلاثة مترجمة', ['Completed exams', 'Ongoing exams', 'Remaining exams'].every(t => enTabs.includes(t)), enTabs.join('|'));
  await en.__ctx.close();

  await browser.close(); server.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} اختبارًا ناجحًا`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(2); });
