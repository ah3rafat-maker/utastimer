'use strict';
// v114: القاعة في مكان واحد (سيرفر الجامعة وVercel معًا)، وقائمة القاعة في الإعدادات لا في الصفحة الرئيسية
const L = require('./lib.js'); const S = require('../../stats-engine.js');
let n = 0, failed = 0; const ok = (t, c, x) => { n++; if (!c) failed++; console.log((c ? '  ✓ ' : '  ✗ ') + t + (c ? '' : '  → ' + JSON.stringify(x))); };
const D1 = '2027-01-04', D2 = '2027-01-06', row = (c, period, hall, date, sec) => ({ 'رمز المقرر': 'TEST10' + c, 'اسم المقرر': 'مقرر ' + c, 'الشعبة': String(sec || 1), 'اليوم': '', 'التاريخ': date, 'الفترة': period, 'عدد الطلاب': 20, 'القاعة': hall });
const rows = [row(1, '8:00 - 10:00', 'C104', D1), row(2, '8:00 - 10:00', 'C104', D1), row(3, '8:00 - 10:00', 'C106', D1), row(4, '11:00 - 1:00', 'C106', D1), row(5, '2:00 - 4:00', 'B200', D1), row(6, '9:00 - 11:00', 'C104', D2), row(7, '8:00 - 10:00', 'C106', '2027-01-02')];
const docs = x => Object.assign({ 'examData/main': { rowsJson: JSON.stringify(rows), rowCount: rows.length, updatedAt: 1, fileName: 't.xlsx' }, 'settings/config': { attendanceTime: '30', semester: 'خريف 2026', academicYear: '2026 - 2027', hallMsg: { items: { phone: { auto: false } } } } }, x || {});
const at = (t, d) => Date.parse((d || D1) + 'T' + t + '+04:00'), full = p => p.evaluate(() => !!document.fullscreenElement), vis = (p, s) => p.$eval(s, e => !e.classList.contains('hidden') && e.getClientRects().length > 0), txt = (p, s) => p.$eval(s, e => e.innerText.replace(/\s+/g, ' ').trim());
// ساعة قابلة للتقديم
const skew = () => { const R = Date; window.__skew = 0; class F extends R { constructor(...a) { if (a.length === 0) super(R.now() + window.__skew); else super(...a); } static now() { return R.now() + window.__skew; } } window.Date = F; window.__wl = 0; Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { window.__wl++; const l = new EventTarget(); l.release = async () => { window.__wl--; l.dispatchEvent(new Event('release')); }; return l; } } }); };
const jump = (p, min) => p.evaluate(m => { window.__skew += m * 60000; }, min).then(() => L.sleep(1600));
const db = (p, k) => p.evaluate(k => window.__DB__.get(k), k), set = (p, k, v) => p.evaluate((k, v) => window.__dbSet(k, v), k, v), all = (p, c) => p.evaluate(c => [...window.__DB__.entries()].filter(x => x[0].startsWith(c + '/')).map(x => [x[0], x[1]]), c);
(async () => {
  const { server, base } = L.startServer(); const b = await L.launch(); const pages = [];
  const page = async (t, d, opts) => { const p = await L.newPage(b, d || docs(), typeof t === 'number' ? t : at(t), Object.assign({ acceptDialogs: true }, opts)); await p.evaluateOnNewDocument(skew); await p.setViewport({ width: 1600, height: 900 }); pages.push(p); return p; };
  const hall = async (t, h, d) => { const p = await page(t, d); await p.goto(base + '/', { waitUntil: 'load' }); await p.waitForFunction(() => document.querySelectorAll('#hallSelect option').length > 1, { timeout: 15000 }); await p.mouse.click(5, 850); await p.select('#hallSelect', h); await L.sleep(1300); return p; };
  const support = async (t, d) => { const p = await page(t, d); await p.goto(base + '/#support', { waitUntil: 'load' }); await p.waitForSelector('#supportAccessCode', { visible: true }); await p.type('#supportAccessCode', 'any-code-1'); await p.keyboard.press('Enter'); await p.waitForSelector('#supportNotifications', { visible: true }); await L.sleep(1200); return p; };
  const manager = async (t, d) => { const p = await page(t, d); await p.goto(base + '/#admin', { waitUntil: 'load' }); await p.waitForSelector('#loginBtn', { visible: true }); await p.click('#loginBtn'); await p.waitForSelector('[data-settings-section-target="hall-management"]', { visible: true }); await p.evaluate(() => { location.hash = 'support'; }); await p.waitForSelector('#supportNotifications', { visible: true }); await L.sleep(1200); return p; };
  const { server: server2, base: vercel } = L.startServer();   // عنوان ثانٍ يمثّل Vercel: متصفحه وتخزينه منفصلان، وقاعدة البيانات واحدة
  // أقفال مشتركة بين الصفحات، بقواعد firestore.rules نفسها وبساعة الخادم
  const locks = new Map(), t0 = Date.now(); let base0 = at('08:10:00'); const srv = () => base0 + Date.now() - t0;
  const net = async (op, id, d) => {
    const cur = locks.get(id), near = x => Math.abs(x - srv()) < 900000, deny = { denied: true };
    if (op === 'get') return { d: cur || null }; if (op === 'del') { locks.delete(id); return {}; }
    if (op === 'merge') { if (!cur || !near(d.updatedAtMs)) return deny; locks.set(id, Object.assign({}, cur, d)); return {}; }
    if (!near(d.openedAtMs) || !near(d.updatedAtMs)) return deny;
    if (cur && !(cur.forceClose || cur.updatedAtMs < srv() - 150000 || cur.sessionId === d.sessionId)) return deny;
    locks.set(id, d); return {};
  };
  const link = async p => { await p.exposeFunction('__net', net); await p.evaluateOnNewDocument(() => { window.__off = false; document.addEventListener('DOMContentLoaded', () => { const call = async (...a) => { if (window.__off) throw Object.assign(new Error('offline'), { code: 'unavailable' }); const r = await window.__net(...a); if (r.denied) throw Object.assign(new Error('denied'), { code: 'permission-denied' }); return r; };
    window.hallLocksCollection = () => ({ doc: id => ({ id, get: async () => { const r = await call('get', id); return { exists: !!r.d, data: () => r.d }; }, set: async (d, o) => call(o && o.merge ? 'merge' : 'set', id, d), delete: async () => call('del', id), onSnapshot: () => () => {} }) }); }); }); };
  const open = async (url, h, o = {}) => { const p = await page(o.t || '08:10:00', null); await link(p); await p.goto(url + '/', { waitUntil: 'load' }); await p.waitForFunction(() => document.querySelectorAll('#hallSelect option').length > 1, { timeout: 15000 }); if (o.before) await p.evaluate(o.before); if (o.skewMin) await p.evaluate(m => { window.__skew = m * 60000; }, o.skewMin); await p.select('#hallSelect', h); await L.sleep(o.wait || 1500); return p; };
  const shown = async p => (await vis(p, '#examView')) && await txt(p, '#hallName'), busyMsg = async p => /القاعة مفتوحة على شاشة أخرى/.test(await txt(p, '#emptyState'));

  console.log('— القاعة في مكان واحد');
  let a = await open(base, 'C104'); ok('سيرفر الجامعة يفتح C104', await shown(a) === 'C104');
  let v = await open(vercel, 'C104'); ok('Vercel: لا تُفتح وهي مفتوحة هناك', !(await shown(v)) && await busyMsg(v)); ok('والأولى لم تتأثر', await shown(a) === 'C104');
  await L.sleep(5600); await v.select('#hallSelect', 'C106'); await L.sleep(1500); ok('وقاعة أخرى غير مفتوحة تعمل', await shown(v) === 'C106');
  let w = await open(base, 'C106'); ok('والعكس: مفتوحة من Vercel فلا تُفتح من الجامعة', !(await shown(w)) && await busyMsg(w));
  w = await open(vercel, 'C104', { skewMin: 6 }); ok('جهاز ساعته متقدمة 6 دقائق: لا تُفتح', !(await shown(w)) && await busyMsg(w));
  w = await open(vercel, 'C104', { skewMin: -6 }); ok('وساعته متأخرة: لا تُفتح', !(await shown(w)) && await busyMsg(w));
  await v.evaluate(() => { localStorage.removeItem('finalExamTimer.lastHall'); goHome(false); }); await L.sleep(800); w = await open(base, 'C106'); ok('بعد إغلاقها في مكانها تُفتح في غيره', await shown(w) === 'C106');
  await w.evaluate(() => { localStorage.removeItem('finalExamTimer.lastHall'); goHome(false); }); await L.sleep(800);
  const both = await Promise.all([page('08:10:00'), page('08:10:00')]); for (const [i, p] of both.entries()) { await link(p); await p.goto([base, vercel][i] + '/', { waitUntil: 'load' }); await p.waitForFunction(() => document.querySelectorAll('#hallSelect option').length > 1); }
  await Promise.all(both.map(p => p.evaluate(() => { renderHall('C106'); }))); await L.sleep(2000); const open2 = [await shown(both[0]), await shown(both[1])]; ok('فُتحت من المكانين في اللحظة نفسها: واحدة فقط', open2.filter(x => x === 'C106').length === 1, open2);
  for (const p of both) await p.evaluate(() => { localStorage.removeItem('finalExamTimer.lastHall'); goHome(false); }); await L.sleep(800);

  console.log('— تحديث الصفحة ونسخ التبويب');
  await a.reload({ waitUntil: 'load' }); await L.sleep(4500); ok('تحديث صفحة القاعة يعيدها إلى نفسها', await shown(a) === 'C104', await txt(a, '#emptyState'));
  // تبويب منسوخ في المتصفح نفسه يرث هوية الجلسة (نسخة ثانية من هوية a)
  const ids = await a.evaluate(async () => { const first = currentSessionId, held = async id => (await navigator.locks.query()).held.some(l => l.name === 'utas-session-' + id); return [first, await held(first)]; }); ok('هوية الصفحة محجوزة في المتصفح', ids[1]);
  const dup = await a.evaluate(async url => { const w = window.open(url, '_blank'); await new Promise(r => setTimeout(r, 4500)); return w ? [w.sessionStorage.getItem('finalExamTimer.sessionId'), w.document.getElementById('examView').classList.contains('hidden')] : null; }, base + '/').catch(e => String(e)); ok('نافذة ثانية من المتصفح نفسه: هوية مختلفة', Array.isArray(dup) && dup[0] && dup[0] !== ids[0], dup);

  console.log('— انقطاع الإنترنت');
  let f = await open(vercel, 'C106', { before: () => { window.__off = true; } }); ok('بلا اتصال: تُفتح ولا يتعطل الامتحان', await shown(f) === 'C106'); ok('ولم تُحجز بعد', ![...locks.values()].some(x => x.hall === 'C106'));
  await f.evaluate(() => { window.__off = false; }); await L.sleep(11000); ok('عاد الاتصال: حُجزت', [...locks.values()].some(x => x.hall === 'C106') && await shown(f) === 'C106');
  let g = await open(vercel, 'C104', { before: () => { window.__off = true; } }); ok('بلا اتصال والقاعة مفتوحة في مكان آخر: لا يمكن معرفة ذلك', await shown(g) === 'C104'); await g.evaluate(() => { window.__off = false; }); await L.sleep(11000); ok('فتُغلق عند عودة الاتصال وتبقى الأصلية', !(await shown(g)) && await shown(a) === 'C104');

  console.log('— الصفحة الرئيسية والإعدادات');
  let h = await page('07:00:00'); await h.goto(base + '/', { waitUntil: 'load' }); await h.evaluate(() => { setScreenHall('B200'); localStorage.setItem('finalExamTimer.lastHall', 'B200'); }); await h.reload({ waitUntil: 'load' }); await L.sleep(2500); ok('قاعة بلا امتحان: الرسالة وحدها بلا قائمة', /B200/.test(await txt(h, '#emptyState')) && !(await vis(h, '#hallSelect')) && await h.evaluate(() => ![...document.querySelectorAll('#displayPage select')].some(e => e.getClientRects().length))); await h.screenshot({ path: '/tmp/v114-home.png' });
  await h.evaluate(() => { __dbSet('settings/config', Object.assign({}, __DB__.get('settings/config'), { hallMoves: { B200: { to: 'C106', at: Date.now() } } })); }); await L.sleep(5800); ok('المدير ينقل شاشة B200 إلى C106 عن بُعد: تتحول وحدها', /قاعة C106/.test(await txt(h, '#emptyState')), await txt(h, '#emptyState'));
  await jump(h, 46); await L.sleep(6000); ok('وتُفتح عليها C106 في موعدها', await shown(h) === 'C106');
  const moved = x => h.evaluate(x => { __dbSet('settings/config', Object.assign({}, __DB__.get('settings/config'), { hallMoves: x })); }, x); await moved({ C106: { to: 'C104', at: at('09:30:00') } }); await L.sleep(5800); ok('أثناء الامتحان لا يتغير شيء', await shown(h) === 'C106');
  await h.evaluate(() => { localStorage.removeItem('finalExamTimer.lastHall'); goHome(false); }); await L.sleep(300); ok('وبعد الخروج منه يُنفَّذ الأمر', await h.evaluate(() => localStorage.getItem('finalExamTimer.screenHall')) === 'C104');
  await L.sleep(1500); await h.evaluate(() => { localStorage.removeItem('finalExamTimer.lastHall'); goHome(false); setScreenHall('C106'); populateHalls(false); }); await L.sleep(500); ok('الأمر القديم لا يتكرر على شاشة خُصصت بعده', await h.evaluate(() => localStorage.getItem('finalExamTimer.screenHall')) === 'C106');
  const m = await manager('07:00:00'); await m.evaluate(() => { location.hash = 'admin'; }); await L.sleep(500); await m.click('[data-settings-section-target="hall-management"]'); await L.sleep(500); await m.select('#hallMoveFrom', 'C104'); await m.select('#hallMoveTo', 'B200'); await m.click('#hallMoveBtn'); await L.sleep(500); await m.screenshot({ path: '/tmp/v114-set.png' });
  let cfg = await db(m, 'settings/config'); ok('زر النقل يحفظ الأمر', cfg.hallMoves.C104.to === 'B200' && cfg.hallMoves.C104.at > 0, cfg.hallMoves); await m.select('#hallMoveFrom', 'C106'); await m.evaluate(() => paintHallMove()); ok('التحديث لا يمسح الاختيار', await m.$eval('#hallMoveFrom', e => e.value) === 'C106'); await m.select('#hallMoveTo', '-'); await m.click('#hallMoveBtn'); await L.sleep(500); cfg = await db(m, 'settings/config'); ok('و«بلا تخصيص» مع بقاء الأمر السابق', cfg.hallMoves.C106.to === '' && cfg.hallMoves.C104.to === 'B200', cfg.hallMoves);
  console.log('— صوت طلب إعادة إدخال الغياب');
  await m.click('[data-settings-section-target="timer-alerts"]'); await L.sleep(300); ok('الافتراضي: مفعل، ثانية، صفارة', await m.evaluate(() => [document.getElementById('beepAbsenceEnabledInput').checked, document.getElementById('beepAbsenceDurationInput').value, document.querySelector('[data-tone="absence"]').value].join()) === 'true,1,beep');
  await m.$eval('#beepAbsenceDurationInput', e => { e.value = '4'; }); await m.select('[data-tone="absence"]', 'chime'); await m.click('#saveAlertsBtn'); await L.sleep(500); cfg = await db(m, 'settings/config'); ok('يُحفظ لكل القاعات', cfg.beepAbsenceDuration === '4' && cfg.beepAbsenceEnabled === true && cfg.beepTones.absence === 'chime', cfg.beepTones); await m.evaluate(() => document.getElementById('beepAbsenceDurationInput').closest('section').scrollIntoView({ block: 'center' })); await m.screenshot({ path: '/tmp/v115-alerts.png' });
  const reopen = async on => { const q = await page('08:31:00', Object.assign(docs(), { 'settings/config': Object.assign({}, docs()['settings/config'], { beepAbsenceDuration: '4', beepAbsenceEnabled: on, beepTones: { absence: 'chime' } }) })); await q.goto(base + '/', { waitUntil: 'load' }); await q.waitForFunction(() => document.querySelectorAll('#hallSelect option').length > 1); await q.select('#hallSelect', 'C106'); await L.sleep(1200);
    return q.evaluate(async () => { const log = []; const o = playBeep; window.playBeep = (d, t) => log.push([d, t]); const c = attendanceReportsCollection().doc(safeDocId(attendanceKeyForCurrentPeriod())); attendanceSubmitted = true; document.getElementById('attendanceModal').classList.add('hidden'); await c.set({ submittedAtMs: Date.now() - 1000, reopenedAtMs: Date.now(), details: [] }); await new Promise(r => setTimeout(r, 600)); return { log, open: !document.getElementById('attendanceModal').classList.contains('hidden') }; }); };
  let z = await reopen(true); ok('القاعة تستخدم النغمة والمدة المختارتين', z.open && z.log.some(x => x[0] === 4 && x[1] === 'chime'), z); z = await reopen(false); ok('وعند الإيقاف: النافذة تظهر بلا صوت', z.open && !z.log.length, z);
  const errs = pages.flatMap(p => p.__errors || []).filter(x => /pageerror|TypeError|ReferenceError/.test(x)); ok('بلا أخطاء برمجية', !errs.length, errs.slice(0, 3));
  await b.close(); server.close(); server2.close(); console.log(`${n - failed}/${n} اختبارًا ناجحًا`); process.exit(failed ? 1 : 0);
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(2); });
