'use strict';
// v94: الجهة المعنية في ملاحظات اللجنة، أيام الملاحظات، حذف امتحان، وسطر الحقوق أسفل المحتوى.
const fs = require('fs'); const L = require('./lib.js'); const RK = L.rulesKeys();
let n = 0, failed = 0; const ok = (t, c, x) => { n++; if (!c) failed++; console.log((c ? '  ✓ ' : '  ✗ ') + t + (c ? '' : '  → ' + (typeof x === 'string' ? x : JSON.stringify(x)))); };
const row = (c, name, s, d, h, p) => ({ 'رمز المقرر': c, 'اسم المقرر': name, 'الشعبة': s, 'اليوم': '', 'التاريخ': d, 'الفترة': p || '08:15 - 10:15', 'عدد الطلاب': 20, 'القاعة': h });
const T = '2026-12-27', rows = [row('MATH1101', 'رياضيات', '1', '2026-12-24', 'C104'), row('MATH1102', 'جبر', '1', T, 'C104'), row('EDMA2001', 'طرق', '2', T, 'C104'), row('PHYS1101', 'فيزياء', '3', T, 'C104'), row('CHEM1101', 'كيمياء', '1', T, 'C106', '11:00 - 13:00'), row('BIOL1101', 'أحياء', '1', '2026-12-29', 'D05')];
const NOW = Date.parse(T + 'T09:00:00+04:00');
const note = (o) => Object.assign({ date: T, periodKey: '08:15 - 10:15', type: 'reserve_call', details: 'تفاصيل', authorEmail: 'x@utas.test', authorName: 'اسم المعدّ السري', createdAtMs: NOW - 1e6 }, o);
const docs = () => ({ 'examData/main': { rowsJson: JSON.stringify(rows), rowCount: rows.length, updatedAt: 1, fileName: 't.xlsx' }, 'settings/config': { attendanceTime: '30', semester: 'خريف', academicYear: '2026 - 2027' },
  'committeeNotes/old': note({ details: 'ملاحظة قديمة بلا جهة' }), 'committeeNotes/o1': note({ details: 'بند العلوم', entity: 'academic', dept: 'science', unit: 'chemistry' }), 'committeeNotes/o2': note({ details: 'بند جهة أخرى', entity: 'other', entityOther: 'قسم الأمن' }) });
async function admin(browser, vp, opts) {
  const p = await L.newPage(browser, docs(), NOW, Object.assign({ admin: true, acceptDialogs: true }, opts || {})); await p.setViewport(vp || { width: 1440, height: 900 });
  await p.goto(L.base + '/#admin', { waitUntil: 'load' }); await L.sleep(500);
  if (!(await p.$eval('#settingsPanel', e => e.offsetParent !== null))) await p.click('#loginBtn');
  await p.waitForSelector('#settingsPanel', { visible: true, timeout: 15000 }); await L.sleep(700); return p;
}
const go = async (p, s) => { await p.evaluate(x => document.querySelector(`[data-settings-section-target="${x}"]`).click(), s); await L.sleep(500); };
const status = p => p.$eval('#noteStatus', e => e.textContent), notesW = async p => (await L.writes(p)).filter(x => x[1].startsWith('committeeNotes/'));
const shown = p => p.evaluate(() => ['noteDeptWrap', 'noteUnitWrap', 'noteEntityOtherWrap'].filter(i => document.getElementById(i).offsetParent !== null).join());
const opts = (p, s) => p.$$eval(s + ' option', o => o.map(x => x.textContent));
(async () => {
  const { server, base } = L.startServer(); L.base = base; const browser = await L.launch();
  let p = await admin(browser);
  console.log('— الجهة المعنية'); await go(p, 'committee-notes');
  ok('الأيام: السابقة واليوم فقط بلا 29/12', JSON.stringify(await p.$$eval('#noteDateSelect option', o => o.map(x => x.value))) === JSON.stringify(['2026-12-24', T]) && (await p.$eval('#noteDateSelect', e => e.value)) === T);
  const lab = id => p.$$eval(`#${id} label`, o => o.map(x => x.textContent.trim()).join('|')), tick = async (id, ...v) => { for (const x of v) await p.click(`#${id} input[value=${x}]`); }, add = async () => { await p.click('#addNoteBtn'); await L.sleep(600); };
  ok('الجهات', (await lab('noteEntityChecks')) === 'الأقسام الأكاديمية|الشئون الإدارية|مركز القبول والتسجيل|أخرى', await lab('noteEntityChecks')); ok('لا حقول تابعة في البداية', (await shown(p)) === '');
  await add(); ok('بلا جهة: لا حفظ', /الجهة المعنية/.test(await status(p)) && !(await notesW(p)).length);
  await tick('noteEntityChecks', 'academic'); ok('أكاديمي → القسم', (await shown(p)) === 'noteDeptWrap'); ok('الأقسام', (await lab('noteDeptChecks')) === 'الرياضيات|العلوم|اللغة الإنجليزية|الدراسات التربوية|الدراسات التحضيرية|المتطلبات المساندة', await lab('noteDeptChecks'));
  await tick('noteDeptChecks', 'science'); ok('العلوم → الوحدة', (await shown(p)) === 'noteDeptWrap,noteUnitWrap');
  await tick('noteUnitChecks', 'physics', 'biology'); await tick('noteDeptChecks', 'math'); await tick('noteEntityChecks', 'admin', 'other'); await p.type('#noteDetailsInput', 'بند متعدد'); await add(); ok('«حدد الجهة» إجباري', /حدد الجهة/.test(await status(p)) && !(await notesW(p)).length);
  await p.type('#noteEntityOther', 'الصيانة'); await p.screenshot({ path: '/tmp/v95_note.png' }); await add(); let d = (await notesW(p))[0][2];
  ok('عدة جهات وأقسام ووحدات', JSON.stringify([...d.entities].sort()) === JSON.stringify(['admin', 'biology', 'math', 'other', 'physics']) && d.entityOther === 'الصيانة' && Object.keys(d).every(k => RK.committeeNotes.only.includes(k)), d);
  ok('النموذج أُفرغ', (await p.$$('.check-group input:checked')).length === 0 && (await shown(p)) === '');
  await tick('noteEntityChecks', 'academic'); await tick('noteDeptChecks', 'science', 'math'); await tick('noteUnitChecks', 'biology'); await tick('noteDeptChecks', 'science'); await add(); d = (await notesW(p))[1][2]; ok('إلغاء العلوم يلغي وحداتها', JSON.stringify(d.entities) === '["math"]' && !('entityOther' in d), d);
  let lt = await p.$eval('#notesList', e => e.innerText); ok('القائمة: الجديدة والقديمة (v94)', /قسم الرياضيات، قسم العلوم - الفيزياء، قسم العلوم - الأحياء، الشئون الإدارية، الصيانة/.test(lt) && /قسم العلوم - الكيمياء/.test(lt) && /قسم الأمن/.test(lt), lt);
  await p.evaluate(() => [...document.querySelectorAll('.note-row')].find(r => /بند متعدد/.test(r.textContent)).querySelector('[data-note-edit]').click()); await L.sleep(200);
  ok('التعديل يعيد الاختيارات', (await p.$$('.check-group input:checked')).length === 7 && (await p.$eval('#noteEntityOther', e => e.value)) === 'الصيانة', (await p.$$('.check-group input:checked')).length);
  await tick('noteEntityChecks', 'other'); await tick('noteUnitChecks', 'chemistry'); await add(); const dbn = await p.evaluate(() => [...window.__DB__].filter(([k, v]) => k.startsWith('committeeNotes/') && v.details === 'بند متعدد').map(x => x[1])[0]);
  ok('التعديل يحذف «أخرى» ويضيف الوحدة', dbn && dbn.entities.length === 5 && !dbn.entityOther, dbn); lt = await p.$eval('#notesList', e => e.innerText); ok('الوحدات الثلاث = قسم العلوم', /قسم الرياضيات، قسم العلوم، الشئون الإدارية/.test(lt), lt);

  await tick('noteEntityChecks', 'academic'); await add(); d = (await notesW(p)).pop()[2]; ok('الأقسام الأكاديمية وحدها تُحفظ', JSON.stringify(d.entities) === '["academic"]', d);
  await tick('noteEntityChecks', 'academic'); await tick('noteDeptChecks', 'science'); await add(); d = (await notesW(p)).pop()[2]; ok('العلوم بلا وحدة تُحفظ', JSON.stringify(d.entities) === '["science"]', d);
  await p.evaluate(() => [...document.querySelectorAll('.note-row')].pop().querySelector('[data-note-edit]').click()); await L.sleep(200); ok('تعديلها يعيد الاختيار بلا وحدة', (await p.$$eval('.check-group input:checked', e => e.map(x => x.value).join())) === 'academic,science'); await p.click('#cancelNoteEditBtn');
  lt = await p.$eval('#notesList', e => e.innerText); ok('عرضهما في القائمة', /الأقسام الأكاديمية ·/.test(lt) && /قسم العلوم ·/.test(lt), lt);
  console.log('— التقارير'); await go(p, 'statistics'); await p.waitForSelector('#statsRoot .st-kpis', { visible: true });
  await p.evaluate(() => document.querySelector('#statsRoot [data-tab="notes"]').click()); await L.sleep(300); let t = await p.$eval('#statsRoot', e => e.innerText);
  ok('شاشة الإحصائيات: الجهة بدل الاسم', /الجهة المعنية/.test(t) && /قسم العلوم - الكيمياء/.test(t) && !/اسم المعدّ السري/.test(t));
  await p.evaluate(() => document.querySelector('input[name="stPreset"][value="committee"]').click()); await L.sleep(300); await p.click('[data-act="pdf"]');
  await p.waitForFunction(() => { const f = document.querySelector('.st-overlay iframe'); return f && f.contentDocument && f.contentDocument.querySelector('.page'); }, { timeout: 20000 }); await L.sleep(600);
  t = await p.$eval('.st-overlay iframe', f => f.contentDocument.body.innerText); ok('PDF: الجهة بلا اسم المعدّ', /الجهة المعنية/.test(t) && /قسم الأمن/.test(t) && !/اسم المعدّ السري/.test(t)); await p.screenshot({ path: '/tmp/v94_rep.png' });
  const xl = await p.evaluate(() => { const M = window.UTASReportModel; return M ? 1 : 0; }); void xl;
  await p.click('.st-overlay [data-ov="close"]');

  console.log('— حذف امتحان'); await go(p, 'exam-file'); await p.select('#editDateSelect', T); await L.sleep(100); await p.select('#editHallSelect', 'C104'); await L.sleep(200);
  ok('زر حذف لكل سجل', (await p.$$('[data-exam-del]')).length === 3); await p.$eval('.edit-row-card:nth-child(3) [data-field="__students"]', e => { e.value = '33'; });
  await (await p.$$('[data-exam-del]'))[1].click(); await L.sleep(200); const cm = await p.$eval('#confirmModalMessage', e => e.textContent); ok('التأكيد يذكر الامتحان', /طرق/.test(cm) && /EDMA2001/.test(cm) && /C104/.test(cm), cm);
  await p.screenshot({ path: '/tmp/v94_del.png' }); await p.click('#confirmNoBtn'); await L.sleep(300); const ex = async () => JSON.parse((await L.dbGet(p, 'examData/main')).rowsJson); ok('إلغاء: لا حذف', (await ex()).length === 6);
  await (await p.$$('[data-exam-del]'))[1].click(); await L.sleep(200); await p.click('#confirmYesBtn'); await L.sleep(900);
  let e = await ex(); ok('حُذف المقصود وحده', e.length === 5 && !e.some(x => x['رمز المقرر'] === 'EDMA2001'), e.map(x => x['رمز المقرر'])); ok('سُجّلت العملية', (await L.writes(p)).some(x => x[1].startsWith('operationLogs/') && x[2].action === 'حذف امتحان' && /EDMA2001/.test(x[2].details)));
  ok('تعديل غير محفوظ في سجل آخر بقي، والعدد صحيح', (await p.$$('.edit-row-card')).length === 2 && (await p.$eval('.edit-row-card:nth-child(2) [data-field="__students"]', x => x.value)) === '33');
  await p.click('#saveEditsBtn'); await L.sleep(900); e = await ex(); ok('الحفظ بعد الحذف يصيب السجل الصحيح', String(e.find(x => x['رمز المقرر'] === 'PHYS1101')['عدد الطلاب']) === '33' && String(e.find(x => x['رمز المقرر'] === 'CHEM1101')['عدد الطلاب']) === '20' && e.length === 5, e);
  // جهاز آخر يحذف سجلًا أسبق أثناء عرض البطاقات
  await p.evaluate(() => { const v = window.__DB__.get('examData/main'), r = JSON.parse(v.rowsJson).slice(1); window.__dbSet('examData/main', Object.assign({}, v, { rowsJson: JSON.stringify(r), rowCount: r.length, updatedAt: Date.now() + 5000 })); }); await L.sleep(500);
  await (await p.$$('[data-exam-del]'))[0].click(); await L.sleep(200); await p.click('#confirmYesBtn'); await L.sleep(900); e = await ex(); ok('تغيّر الترتيب من جهاز آخر: يُحذف المقصود (MATH1102) لا غيره', e.map(x => x['رمز المقرر']).join() === 'PHYS1101,CHEM1101,BIOL1101', e.map(x => x['رمز المقرر']));
  ok('لا أخطاء', p.__errors.filter(m => !/404/.test(m)).length === 0, p.__errors);
  // حذف كل السجلات
  await p.select('#editDateSelect', T); await p.select('#editHallSelect', 'C106').catch(() => {}); await L.sleep(300); await (await p.$$('[data-exam-del]'))[0].click(); await L.sleep(200); await p.click('#confirmYesBtn'); await L.sleep(800); ok('حذف آخر سجل في القاعة: القائمة تُفرغ', (await p.$$('.edit-row-card')).length === 0 && (await ex()).length === 2);

  console.log('— سطر الحقوق');
  // الشريط ثابت بارتفاع 40 أعلى التمرير وأسفله، مصمت الخلفية، وآخر المحتوى فوقه عند نهاية الصفحة
  const foot = async pg => { const at = async y => { await pg.evaluate(v => { document.body.scrollTop = v; }, y); await L.sleep(60); return pg.evaluate(() => { const f = [...document.querySelectorAll('.copyright')].filter(e => e.getClientRects().length); if (f.length !== 1) return { n: f.length }; const r = f[0].getBoundingClientRect(), cs = getComputedStyle(f[0]), top = document.elementFromPoint(innerWidth / 2, innerHeight - 20);
    const hit = [...document.querySelectorAll('button,input,select,textarea,p,h1,h2,h3,td,.settings-card,.support-dashboard-card,.timer-card,.course-card,.note-row,.setup-panel')].filter(e => e.getClientRects().length && !e.closest('.copyright,.app-modal,.cd-table,.cd-chips,.app-toast')).filter(e => { const b = e.getBoundingClientRect(); return b.bottom > r.top + 1 && b.top < r.bottom; }).map(e => e.tagName + '.' + e.className); return { n: 1, h: Math.round(r.height), bottom: Math.round(innerHeight - r.bottom), pos: cs.position, bg: cs.backgroundColor, front: top === f[0], text: f[0].textContent, w: Math.round(r.width) === document.documentElement.clientWidth || r.width >= innerWidth - 20, hit: hit.slice(0, 4), max: document.body.scrollHeight - document.body.clientHeight }; }); }; return { a: await at(0), b: await at(1e6) }; };
  const base1 = r => r.n === 1 && r.h === 40 && r.bottom === 0 && r.pos === 'fixed' && r.bg === 'rgb(255, 255, 255)' && r.front && r.w && /^Dr\. Ahmed Arafat © 2026$/.test(r.text);
  const good = f => base1(f.a) && base1(f.b) && !f.b.hit.length;
  for (const vp of [{ width: 1440, height: 900 }, { width: 1920, height: 1080 }, { width: 390, height: 844 }]) {
    await p.setViewport(vp); for (const s of ['exam-file', 'timer-alerts', 'attendance', 'hall-management', 'statistics', 'committee-notes', 'archive-log', 'platform']) { await go(p, s); const f = await foot(p); ok(`${vp.width}: ${s}`, good(f), f); }
  }
  await p.setViewport({ width: 1440, height: 900 }); await go(p, 'committee-notes'); await p.evaluate(() => { document.body.scrollTop = 1e6; }); await L.sleep(200); await p.screenshot({ path: '/tmp/v94_foot.png' }); await p.__ctx.close();
  for (const vp of [{ width: 1920, height: 1080 }, { width: 1366, height: 700 }, { width: 390, height: 844 }]) {
    p = await L.newPage(browser, docs(), NOW, {}); await p.setViewport(vp); await p.goto(L.base + '/', { waitUntil: 'load' }); await p.waitForFunction(() => document.querySelectorAll('#hallSelect option').length > 1); let f = await foot(p); ok(`${vp.width}: الشاشة الرئيسية`, good(f), f);
    await p.select('#hallSelect', 'C104'); await L.sleep(1200); await p.evaluate(() => document.getElementById('attendanceModal').classList.add('hidden')); f = await foot(p); ok(`${vp.width}: شاشة القاعة`, good(f), f); await p.screenshot({ path: `/tmp/v94_hall_${vp.width}.png` }); await p.__ctx.close();
    p = await L.newPage(browser, docs(), NOW, {}); await p.setViewport(vp); await p.goto(L.base + '/#admin', { waitUntil: 'load' }); await L.sleep(700); f = await foot(p); ok(`${vp.width}: صفحة الدخول`, good(f), f); await p.__ctx.close();
  }
  await browser.close(); server.close(); console.log(`\n${n - failed}/${n} اختبارًا ناجحًا`); process.exit(failed ? 1 : 0);
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(2); });
