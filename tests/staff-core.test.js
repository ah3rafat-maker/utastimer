'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { handle, OWNER_EMAIL, roleCanManage, titleKeyOf } = require('../lib/staff-core.js');

function makeEnv() {
  const staff = new Map(), users = new Map(), logs = []; let uid = 1; const revoked = [];
  const state = { perms: null, permsFail: false };
  const tokens = new Map();
  const deps = {
    now: () => 1800000000000,
    verifyIdToken: async t => { if (!tokens.has(t)) throw new Error('bad token'); return tokens.get(t); },
    getStaff: async e => staff.has(e) ? JSON.parse(JSON.stringify(staff.get(e))) : null,
    getPerms: async () => { if (state.permsFail) throw new Error('firestore down'); return state.perms ? JSON.parse(JSON.stringify(state.perms)) : null; },
    setStaff: async (e, d) => { staff.set(e, JSON.parse(JSON.stringify(d))); },
    deleteStaff: async e => { staff.delete(e); },
    getUserByEmail: async e => users.get(e) || null,
    createUser: async p => { const u = Object.assign({ uid: 'u' + (uid++) }, p); users.set(p.email, u); return u; },
    updateUser: async (id, p) => { const u = [...users.values()].find(x => x.uid === id); Object.assign(u, p); return u; },
    deleteUser: async id => { for (const [k, v] of users) if (v.uid === id) users.delete(k); },
    revokeRefreshTokens: async id => { revoked.push(id); },
    addLog: async e => { logs.push(e); }
  };
  const ownerTok = 'tok-owner'; tokens.set(ownerTok, { email: OWNER_EMAIL, email_verified: true, firebase: { sign_in_provider: 'google.com' }, auth_time: 1799999000 });
  const call = (token, body, method = 'POST') => handle({ method, headers: token ? { authorization: 'Bearer ' + token } : {}, body }, deps);
  const addTok = (name, email, provider, extra) => { tokens.set(name, Object.assign({ email, email_verified: true, firebase: { sign_in_provider: provider }, auth_time: 1799999500 }, extra || {})); return name; };
  return { staff, users, logs, revoked, tokens, deps, call, ownerTok, addTok, state };
}
const NEW = { action: 'create', email: 'Dean@Utas.edu.om', name: '  د. عميد  الكلية ', role: 'dean', password: 'Str0ng-Code-42' };

test('الدخول: بلا رمز = 401، رمز غير صالح = 403، طريقة غير POST = 405', async () => {
  const e = makeEnv();
  assert.equal((await e.call(null, NEW)).status, 401);
  assert.equal((await e.call('zzz', NEW)).status, 403);
  assert.equal((await e.call(e.ownerTok, NEW, 'GET')).status, 405);
});

test('الصلاحية: غير المالك (Google آخر) وبريد غير موثّق وأدوار غير نائب ممنوعون', async () => {
  const e = makeEnv();
  e.addTok('g-other', 'someone@gmail.com', 'google.com');
  e.addTok('g-unverified', OWNER_EMAIL, 'google.com', { email_verified: false });
  e.addTok('p-owner-spoof', OWNER_EMAIL, 'password');            // مالك بالرمز لا يكفي: يجب Google
  for (const [em, role] of [['chair@x.om', 'chair'], ['dean@x.om', 'dean'], ['mem@x.om', 'member']]) { e.staff.set(em, { email: em, role, disabled: false, tokensValidAfter: 0 }); e.addTok('p-' + role, em, 'password'); }
  for (const t of ['g-other', 'g-unverified', 'p-owner-spoof', 'p-chair', 'p-dean', 'p-member']) assert.equal((await e.call(t, NEW)).status, 403, t);
  assert.equal(e.users.size, 0);
});

test('إنشاء حساب: يُنشأ مستخدم موثّق البريد ومستند دور، ويُنظَّف الاسم والبريد، ولا يُسجَّل الرمز', async () => {
  const e = makeEnv();
  const r = await e.call(e.ownerTok, NEW);
  assert.equal(r.status, 200);
  const u = e.users.get('dean@utas.edu.om');
  assert.ok(u && u.emailVerified === true && u.disabled === false);
  const s = e.staff.get('dean@utas.edu.om');
  assert.equal(s.role, 'dean'); assert.equal(s.name, 'د. عميد الكلية'); assert.equal(s.createdBy, OWNER_EMAIL); assert.equal(s.disabled, false);
  assert.ok(s.tokensValidAfter > 0);
  assert.equal(e.logs.length, 1);
  assert.ok(!JSON.stringify(e.logs).includes('Str0ng-Code-42'), 'الرمز يجب ألا يدخل السجل');
  assert.equal((await e.call(e.ownerTok, NEW)).status, 409, 'تكرار الإنشاء');
});

test('إنشاء حساب: رفض المدخلات غير الصالحة', async () => {
  const e = makeEnv();
  const bad = [
    [{ ...NEW, email: 'not-an-email' }, 400], [{ ...NEW, email: OWNER_EMAIL }, 403], [{ ...NEW, name: 'x' }, 400], [{ ...NEW, name: '<>' }, 400],
    [{ ...NEW, role: 'owner' }, 400], [{ ...NEW, role: 'admin' }, 400], [{ ...NEW, password: 'short' }, 400], [{ ...NEW, password: 'aaaaaaaaaaaa' }, 400],
    [{ ...NEW, password: 12345678901234 }, 400], [{ ...NEW, action: 'nuke' }, 400]
  ];
  for (const [b, code] of bad) assert.equal((await e.call(e.ownerTok, b)).status, code, JSON.stringify(b).slice(0, 80));
  assert.equal(e.users.size, 0); assert.equal(e.staff.size, 0);
});

test('الاستيلاء على تسجيل مسبق: بريد سُجّل مسبقًا بلا توثيق يُعاد ضبط رمزه ويوثَّق ويُبطل رمزه القديم', async () => {
  const e = makeEnv();
  e.users.set('dean@utas.edu.om', { uid: 'attacker1', email: 'dean@utas.edu.om', password: 'attacker-pass', emailVerified: false });
  const r = await e.call(e.ownerTok, NEW);
  assert.equal(r.status, 200);
  const u = e.users.get('dean@utas.edu.om');
  assert.equal(u.password, 'Str0ng-Code-42'); assert.equal(u.emailVerified, true);
  assert.deepEqual(e.revoked, ['attacker1']);
});

test('نائب الرئيس: يدير الحسابات، ولا يمسّ مالك النظام ولا نفسه', async () => {
  const e = makeEnv();
  await e.call(e.ownerTok, { ...NEW, email: 'dep@utas.edu.om', role: 'deputy', name: 'نائب الرئيس' });
  e.staff.get('dep@utas.edu.om').mustChangePassword = false;   // سبق أن غيّر رمزه المؤقت
  const dep = e.addTok('p-dep', 'dep@utas.edu.om', 'password', { auth_time: 1800000000 });
  let r = await e.call(dep, { action: 'create', email: 'm1@utas.edu.om', name: 'عضو لجنة', role: 'member', password: 'Another-Str0ng!' });
  assert.equal(r.status, 200);
  assert.equal((await e.call(dep, { action: 'update', email: OWNER_EMAIL, disabled: true })).status, 403);
  assert.equal((await e.call(dep, { action: 'delete', email: OWNER_EMAIL })).status, 403);
  assert.equal((await e.call(dep, { action: 'delete', email: 'dep@utas.edu.om' })).status, 403, 'لا يحذف نفسه');
  assert.equal((await e.call(dep, { action: 'update', email: 'dep@utas.edu.om', role: 'member' })).status, 403, 'لا يغيّر دوره');
  assert.equal((await e.call(dep, { action: 'update', email: 'dep@utas.edu.om', disabled: true })).status, 403);
  assert.equal((await e.call(dep, { action: 'update', email: 'dep@utas.edu.om', password: 'Brand-New-Pass-9' })).status, 200, 'يغيّر رمزه');
});

test('نائب معطَّل أو جلسته أقدم من آخر تغيير للرمز لا يملك صلاحية', async () => {
  const e = makeEnv();
  e.staff.set('dep@utas.edu.om', { email: 'dep@utas.edu.om', role: 'deputy', disabled: true, tokensValidAfter: 0 });
  e.addTok('t1', 'dep@utas.edu.om', 'password');
  assert.equal((await e.call('t1', NEW)).status, 403);
  e.staff.set('dep@utas.edu.om', { email: 'dep@utas.edu.om', role: 'deputy', disabled: false, tokensValidAfter: 1799999999 });
  e.addTok('t2', 'dep@utas.edu.om', 'password', { auth_time: 1799999000 });
  assert.equal((await e.call('t2', NEW)).status, 403, 'جلسة أقدم من تغيير الرمز');
  e.addTok('t3', 'dep@utas.edu.om', 'password', { auth_time: 1800000000 });
  assert.equal((await e.call('t3', NEW)).status, 200);
});

test('تعديل: الاسم والدور والتعطيل وتغيير الرمز تُبطل الجلسات القديمة', async () => {
  const e = makeEnv();
  await e.call(e.ownerTok, NEW);
  const em = 'dean@utas.edu.om'; const uid = e.users.get(em).uid;
  let r = await e.call(e.ownerTok, { action: 'update', email: em, name: 'د. اسم جديد' });
  assert.equal(r.status, 200); assert.equal(e.staff.get(em).name, 'د. اسم جديد'); assert.equal(e.users.get(em).displayName, 'د. اسم جديد');
  e.revoked.length = 0;
  r = await e.call(e.ownerTok, { action: 'update', email: em, role: 'chair' });
  assert.equal(e.staff.get(em).role, 'chair'); assert.deepEqual(e.revoked, [uid], 'تغيير الدور يُبطل الجلسات');
  e.revoked.length = 0;
  r = await e.call(e.ownerTok, { action: 'update', email: em, password: 'Changed-Pass-77' });
  assert.equal(r.status, 200); assert.equal(e.users.get(em).password, 'Changed-Pass-77'); assert.deepEqual(e.revoked, [uid]);
  assert.ok(!JSON.stringify(e.logs).includes('Changed-Pass-77'));
  r = await e.call(e.ownerTok, { action: 'update', email: em, disabled: true });
  assert.equal(e.staff.get(em).disabled, true); assert.equal(e.users.get(em).disabled, true);
  r = await e.call(e.ownerTok, { action: 'update', email: em, disabled: false });
  assert.equal(e.staff.get(em).disabled, false);
  assert.equal((await e.call(e.ownerTok, { action: 'update', email: em })).status, 400, 'بلا تغييرات');
  assert.equal((await e.call(e.ownerTok, { action: 'update', email: em, role: 'owner' })).status, 400);
  assert.equal((await e.call(e.ownerTok, { action: 'update', email: 'nobody@utas.edu.om', name: 'اسم صحيح' })).status, 404);
});

test('حذف: يحذف المستخدم ومستند الدور ويُسجَّل', async () => {
  const e = makeEnv();
  await e.call(e.ownerTok, NEW);
  const r = await e.call(e.ownerTok, { action: 'delete', email: 'dean@utas.edu.om' });
  assert.equal(r.status, 200); assert.equal(e.users.size, 0); assert.equal(e.staff.size, 0);
  assert.equal((await e.call(e.ownerTok, { action: 'delete', email: 'dean@utas.edu.om' })).status, 404);
  assert.ok(e.logs.some(l => l.action === 'حذف حساب'));
});

test('صلاحية «إدارة النظام»: الافتراضي لنائب الرئيس فقط، ويغيّرها مدير النظام لأي دور', async () => {
  assert.equal(roleCanManage('deputy', null), true);
  for (const r of ['chair', 'dean', 'member']) assert.equal(roleCanManage(r, null), false, r + ' افتراضيًا لا');
  assert.equal(roleCanManage('deputy', { deputy_stats: true }), true, 'مستند قديم بلا مفتاح manage → الافتراضي');
  assert.equal(roleCanManage('deputy', { deputy_manage: false }), false);
  assert.equal(roleCanManage('member', { member_manage: true }), true);
  assert.equal(roleCanManage('member', { member_manage: 'true' }), false, 'غير المنطقي لا يُعتدّ به');
  assert.equal(roleCanManage('owner', {}), false, 'المالك لا يمرّ من هنا (Google فقط)');
});

test('الخادم يقرأ صلاحية manage: نائب مسحوبة منه ممنوع، وعضو ممنوحة له مسموح، والمالك دائمًا', async () => {
  const e = makeEnv();
  const mk = (email, role) => { e.staff.set(email, { email, role, name: role, disabled: false, tokensValidAfter: 0 }); return e.addTok('t-' + role, email, 'password'); };
  const dep = mk('dep@utas.edu.om', 'deputy'), mem = mk('mem@utas.edu.om', 'member'), chair = mk('chair@utas.edu.om', 'chair');
  const body = i => ({ ...NEW, email: `x${i}@utas.edu.om` });
  // بلا مستند صلاحيات: الافتراضي
  assert.equal((await e.call(dep, body(1))).status, 200);
  assert.equal((await e.call(mem, body(2))).status, 403);
  assert.equal((await e.call(chair, body(3))).status, 403);
  // المدير يسحبها من النائب ويمنحها للعضو
  e.state.perms = { deputy_manage: false, member_manage: true, chair_manage: false };
  assert.equal((await e.call(dep, body(4))).status, 403, 'النائب بلا صلاحية');
  assert.equal((await e.call(mem, body(5))).status, 200, 'العضو بصلاحية');
  assert.equal((await e.call(chair, body(6))).status, 403);
  assert.equal((await e.call(e.ownerTok, body(7))).status, 200, 'المدير دائمًا');
  // حماية المالك والنفس تبقى حتى مع الصلاحية
  assert.equal((await e.call(mem, { action: 'update', email: OWNER_EMAIL, disabled: true })).status, 403);
  assert.equal((await e.call(mem, { action: 'delete', email: 'mem@utas.edu.om' })).status, 403);
  assert.equal((await e.call(mem, { action: 'update', email: 'mem@utas.edu.om', role: 'deputy' })).status, 403);
});

test('تعذّر قراءة الصلاحيات يوقف الطلب ولا يمنح صلاحية (الفشل مغلق)', async () => {
  const e = makeEnv();
  e.staff.set('dep@utas.edu.om', { email: 'dep@utas.edu.om', role: 'deputy', name: 'ن', disabled: false, tokensValidAfter: 0 });
  const dep = e.addTok('t-dep', 'dep@utas.edu.om', 'password');
  e.state.permsFail = true;
  await assert.rejects(() => e.call(dep, NEW));
  assert.equal(e.users.size, 0);
  assert.equal((await e.call(e.ownerTok, NEW)).status, 200, 'المالك لا يحتاج قراءة الجدول');
});

test('دور «مساعد العميد»: يُنشأ بلا مسمّى، وافتراضيًا لا يدير الحسابات', async () => {
  const e = makeEnv();
  const r = await e.call(e.ownerTok, { ...NEW, email: 'as@utas.edu.om', role: 'asstdean', name: 'د. مساعد العميد', title: 'تجاهل' });
  assert.equal(r.status, 200);
  const d = e.staff.get('as@utas.edu.om');
  assert.equal(d.role, 'asstdean'); assert.equal(d.title, undefined, 'المسمّى لا يُخزَّن لغير «أخرى»'); assert.equal(d.titleKey, undefined);
  assert.equal(roleCanManage('asstdean', null), false);
  assert.equal(roleCanManage('other', null), false);
});

test('دور «أخرى»: المسمّى الوظيفي مطلوب ويُنظَّف ويُحسب له مفتاح ثابت', async () => {
  const e = makeEnv();
  let r = await e.call(e.ownerTok, { ...NEW, email: 'o1@utas.edu.om', role: 'other', name: 'فلان' });
  assert.equal(r.status, 400); assert.equal(r.body.code, 'bad-title');
  r = await e.call(e.ownerTok, { ...NEW, email: 'o1@utas.edu.om', role: 'other', name: 'فلان', title: '  مدير   الجودة <b> ' });
  assert.equal(r.status, 200);
  const d = e.staff.get('o1@utas.edu.om');
  assert.equal(d.title, 'مدير الجودة b'); assert.match(d.titleKey, /^t[0-9a-f]{10}$/);
  r = await e.call(e.ownerTok, { ...NEW, email: 'o2@utas.edu.om', role: 'other', name: 'علان', title: 'مدير الجودة' });
  assert.equal(r.status, 200);
  assert.equal(e.staff.get('o2@utas.edu.om').titleKey, titleKeyOf('مدير  الجودة'), 'نفس المسمّى بعد توحيد المسافات = نفس المفتاح');
  r = await e.call(e.ownerTok, { ...NEW, email: 'o3@utas.edu.om', role: 'other', name: 'ثالث', title: 'x'.repeat(61) });
  assert.equal(r.status, 400);
  assert.notEqual(titleKeyOf('أمين السر'), titleKeyOf('مدير الجودة'));
  assert.equal(titleKeyOf('QA Lead'), titleKeyOf('  qa   lead '));
});

test('تعديل: تغيير المسمّى يغيّر المفتاح ويُبطل الجلسات، وتغيير الدور من «أخرى» يحذف المسمّى', async () => {
  const e = makeEnv();
  await e.call(e.ownerTok, { ...NEW, email: 'o1@utas.edu.om', role: 'other', name: 'فلان', title: 'مدير الجودة' });
  const k1 = e.staff.get('o1@utas.edu.om').titleKey;
  e.revoked.length = 0;
  let r = await e.call(e.ownerTok, { action: 'update', email: 'o1@utas.edu.om', title: 'أمين السر' });
  assert.equal(r.status, 200); assert.notEqual(e.staff.get('o1@utas.edu.om').titleKey, k1); assert.equal(e.staff.get('o1@utas.edu.om').title, 'أمين السر');
  assert.equal(e.revoked.length, 1);
  r = await e.call(e.ownerTok, { action: 'update', email: 'o1@utas.edu.om', role: 'asstdean' });
  assert.equal(r.status, 200); assert.equal(e.staff.get('o1@utas.edu.om').role, 'asstdean');
  assert.equal(e.staff.get('o1@utas.edu.om').title, undefined); assert.equal(e.staff.get('o1@utas.edu.om').titleKey, undefined);
  r = await e.call(e.ownerTok, { action: 'update', email: 'o1@utas.edu.om', role: 'other' });
  assert.equal(r.status, 400, 'التحويل إلى «أخرى» بلا مسمّى مرفوض');
  r = await e.call(e.ownerTok, { action: 'update', email: 'o1@utas.edu.om', role: 'other', title: 'مدير المختبر' });
  assert.equal(r.status, 200); assert.equal(e.staff.get('o1@utas.edu.om').title, 'مدير المختبر');
});

test('الرمز المؤقت: الحساب الجديد وإعادة ضبط المدير لرمز غيره يُلزمان بتغييره، وتغيير النفس لا', async () => {
  const e = makeEnv();
  await e.call(e.ownerTok, NEW);
  assert.equal(e.staff.get('dean@utas.edu.om').mustChangePassword, true);
  e.staff.get('dean@utas.edu.om').mustChangePassword = false;
  await e.call(e.ownerTok, { action: 'update', email: 'dean@utas.edu.om', password: 'Reset-By-Admin-77' });
  assert.equal(e.staff.get('dean@utas.edu.om').mustChangePassword, true);
  await e.call(e.ownerTok, { ...NEW, email: 'dep@utas.edu.om', role: 'deputy', name: 'نائب' });
  const dep = e.addTok('p-dep', 'dep@utas.edu.om', 'password', { auth_time: 1800000000 });
  e.staff.get('dep@utas.edu.om').mustChangePassword = true;
  assert.equal((await e.call(dep, { ...NEW, email: 'zz@utas.edu.om' })).status, 403, 'نائب برمز مؤقت لا يدير الحسابات حتى يغيّره');
  e.staff.get('dep@utas.edu.om').mustChangePassword = false;
  assert.equal((await e.call(dep, { action: 'update', email: 'dep@utas.edu.om', password: 'Self-Changed-Pass-1' })).status, 200);
  assert.equal(e.staff.get('dep@utas.edu.om').mustChangePassword, false, 'تغيير النائب لرمزه بنفسه لا يجعله مؤقتًا');
});

test('changePassword: كل صاحب حساب يغيّر رمزه بنفسه بجلسة حديثة ويُرفع عنه الإلزام', async () => {
  const e = makeEnv();
  await e.call(e.ownerTok, { ...NEW, email: 'mem@utas.edu.om', role: 'member', name: 'عضو' });
  const uid = e.users.get('mem@utas.edu.om').uid;
  const NOW_S = 1800000000;                       // now() = 1800000000000 ms
  e.staff.get('mem@utas.edu.om').tokensValidAfter = NOW_S - 7200;
  const fresh = e.addTok('t-fresh', 'mem@utas.edu.om', 'password', { auth_time: NOW_S - 30 });
  const old = e.addTok('t-old', 'mem@utas.edu.om', 'password', { auth_time: NOW_S - 3600 });
  assert.equal(e.staff.get('mem@utas.edu.om').mustChangePassword, true);
  let r = await e.call(old, { action: 'changePassword', password: 'Fresh-Strong-Pass-5' });
  assert.equal(r.status, 403); assert.equal(r.body.code, 'reauth');
  r = await e.call(fresh, { action: 'changePassword', password: 'short' });
  assert.equal(r.status, 400); assert.equal(r.body.code, 'bad-password');
  e.revoked.length = 0;
  r = await e.call(fresh, { action: 'changePassword', password: 'Fresh-Strong-Pass-5' });
  assert.equal(r.status, 200);
  assert.equal(e.users.get('mem@utas.edu.om').password, 'Fresh-Strong-Pass-5');
  const d = e.staff.get('mem@utas.edu.om');
  assert.equal(d.mustChangePassword, false); assert.equal(d.passwordChangedAt, 1800000000000); assert.equal(d.tokensValidAfter, NOW_S);
  assert.deepEqual(e.revoked, [uid], 'الجلسات القديمة تُبطل');
  assert.ok(e.logs.some(l => l.action === 'تغيير الرمز الشخصي' && l.user === 'mem@utas.edu.om'));
  assert.ok(!JSON.stringify(e.logs).includes('Fresh-Strong-Pass-5'), 'الرمز لا يُسجَّل');
  assert.equal((await e.call(fresh, { ...NEW, email: 'q@utas.edu.om' })).status, 403, 'لا صلاحية إدارية من هذا الإجراء');
});

test('changePassword: ممنوع للمالك (Google) والمعطَّل وغير الموثّق وجلسة أقدم من تغيير الرمز ولغير المسجَّل', async () => {
  const e = makeEnv();
  const body = { action: 'changePassword', password: 'Fresh-Strong-Pass-5' };
  assert.equal((await e.call(e.ownerTok, body)).status, 403);
  assert.equal((await e.call(null, body)).status, 401);
  assert.equal((await e.call('zzz', body)).status, 403);
  e.staff.set('d@utas.edu.om', { email: 'd@utas.edu.om', role: 'member', disabled: true, tokensValidAfter: 0 });
  const t1 = e.addTok('t1', 'd@utas.edu.om', 'password', { auth_time: 1799999990 });
  assert.equal((await e.call(t1, body)).status, 403, 'معطَّل');
  e.staff.set('d@utas.edu.om', { email: 'd@utas.edu.om', role: 'member', disabled: false, tokensValidAfter: 1799999995 });
  assert.equal((await e.call(t1, body)).status, 403, 'جلسة أقدم من آخر تغيير');
  const t2 = e.addTok('t2', 'd@utas.edu.om', 'password', { auth_time: 1799999999, email_verified: false });
  assert.equal((await e.call(t2, body)).status, 403, 'بريد غير موثّق');
  const t3 = e.addTok('t3', 'ghost@utas.edu.om', 'password', { auth_time: 1799999999 });
  assert.equal((await e.call(t3, body)).status, 403, 'بلا مستند دور');
});

// ---------------------------------------------------------------- الاتصال من موقع آخر (CORS)
const core = require('../lib/staff-core.js');
test('originPolicy: نفس الموقع أو بلا Origin مسموح، وغيره فقط إن أُدرج حرفيًا في ALLOWED_ORIGINS', () => {
  const host = 'utastimer.vercel.app', allow = 'https://apps.univ.edu.om, http://10.1.2.3:8080/';
  assert.deepEqual(core.originPolicy(undefined, host, ''), { allowed: true, cross: false });
  assert.deepEqual(core.originPolicy('https://utastimer.vercel.app', host, ''), { allowed: true, cross: false });
  assert.deepEqual(core.originPolicy('https://apps.univ.edu.om', host, allow), { allowed: true, cross: true });
  assert.deepEqual(core.originPolicy('http://10.1.2.3:8080', host, allow), { allowed: true, cross: true });
  assert.equal(core.originPolicy('https://apps.univ.edu.om', host, '').allowed, false, 'بلا قائمة: لا يُسمح');
  assert.equal(core.originPolicy('https://evil.example', host, allow).allowed, false);
  assert.equal(core.originPolicy('https://apps.univ.edu.om.evil.example', host, allow).allowed, false, 'لا مطابقة جزئية');
  assert.equal(core.originPolicy('http://apps.univ.edu.om', host, allow).allowed, false, 'المخطط يُطابق');
  assert.equal(core.originPolicy('https://apps.univ.edu.om:8443', host, allow).allowed, false, 'المنفذ يُطابق');
  assert.equal(core.originPolicy('null', host, '*').allowed, false, 'لا يُقبل «*» ولا الأصل null');
  assert.equal(core.originPolicy('https://anything.example', host, '*').allowed, false);
});
test('parseAllowedOrigins يتجاهل القيم الفاسدة ويوحّد الشكل', () => {
  assert.deepEqual(core.parseAllowedOrigins(' HTTPS://A.Univ.edu.om/ ,, javascript:alert(1), *, ftp://x.y, https://b.om/path, http://h:99999x'), ['https://a.univ.edu.om']);
});
test('corsHeaders: تُرسل فقط للأصل المدرج، وتسمح بترويسة Authorization وطريقة POST دون ملفات ارتباط', () => {
  const o = 'https://apps.univ.edu.om', pol = core.originPolicy(o, 'x.vercel.app', o);
  const h = core.corsHeaders(o, pol);
  assert.equal(h['Access-Control-Allow-Origin'], o); assert.equal(h.Vary, 'Origin');
  assert.match(h['Access-Control-Allow-Headers'], /Authorization/); assert.match(h['Access-Control-Allow-Methods'], /POST/);
  assert.ok(!('Access-Control-Allow-Credentials' in h));
  assert.deepEqual(core.corsHeaders('https://x.vercel.app', core.originPolicy('https://x.vercel.app', 'x.vercel.app', '')), {});
  assert.deepEqual(core.corsHeaders('https://evil.example', core.originPolicy('https://evil.example', 'x.vercel.app', o)), {});
});
function callApi(req) {
  return new Promise(resolve => {
    const headers = {}; const res = { statusCode: 200, setHeader: (k, v) => { headers[k] = v; }, end: b => resolve({ status: res.statusCode, headers, body: b }) };
    require('../api/staff.js')(req, res);
  });
}
test('api/staff.js: طلب الفحص المسبق (OPTIONS) من أصل مدرج يُقبل بترويسات CORS، ومن غيره يُرفض بلا أي ترويسة CORS', async () => {
  process.env.ALLOWED_ORIGINS = 'https://apps.univ.edu.om';
  const okRes = await callApi({ method: 'OPTIONS', headers: { origin: 'https://apps.univ.edu.om', host: 'utastimer.vercel.app' } });
  assert.equal(okRes.status, 204); assert.equal(okRes.headers['Access-Control-Allow-Origin'], 'https://apps.univ.edu.om');
  const bad = await callApi({ method: 'OPTIONS', headers: { origin: 'https://evil.example', host: 'utastimer.vercel.app' } });
  assert.equal(bad.status, 403); assert.ok(!('Access-Control-Allow-Origin' in bad.headers)); assert.match(bad.body, /origin/);
  const same = await callApi({ method: 'OPTIONS', headers: { origin: 'https://utastimer.vercel.app', host: 'utastimer.vercel.app' } });
  assert.equal(same.status, 204); assert.ok(!('Access-Control-Allow-Origin' in same.headers), 'نفس الموقع لا يحتاج CORS');
  delete process.env.ALLOWED_ORIGINS;
  const none = await callApi({ method: 'OPTIONS', headers: { origin: 'https://apps.univ.edu.om', host: 'utastimer.vercel.app' } });
  assert.equal(none.status, 403, 'بلا ALLOWED_ORIGINS لا يُسمح بأي موقع آخر');
});

test('سقف الجلسة 12 ساعة: رمز دخول أقدم من ذلك يُرفض', async () => {
  const e = makeEnv(); const old = e.addTok('old-owner', OWNER_EMAIL, 'google.com', { auth_time: 1799999000 - 13 * 3600 });
  assert.equal((await e.call(old, { action: 'list' })).status, 403);
  assert.notEqual((await e.call(e.ownerTok, { action: 'list' })).status, 403);
});
