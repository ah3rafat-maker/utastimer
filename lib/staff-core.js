'use strict';
/* =============================================================================
 *  staff-core.js — منطق إدارة حسابات الأعضاء (بلا اعتماد على Firebase مباشرة لسهولة الاختبار)
 *
 *  يُستدعى من api/staff.js. المُنفِّذ الوحيد لكل تغيير على الحسابات:
 *   - إنشاء/تعديل/حذف مستخدم Firebase Authentication (بريد + رمز) عبر Admin SDK.
 *   - كتابة مستند الدور في staff/{email} (القواعد تمنع أي عميل من الكتابة فيه).
 *  لا يصل إلى هنا إلا من يحمل رمز Firebase صالحًا وهو مدير النظام (Google) أو صاحب صلاحية «إدارة النظام» (افتراضيًا نائب الرئيس).
 *  واستثناء واحد: الإجراء changePassword يغيّر به كل صاحب حساب بريد/رمز رمزه الشخصي (بجلسة حديثة)، ولا يمنحه أي صلاحية.
 * ========================================================================== */

const OWNER_EMAIL = 'ah.3rafat@gmail.com';
const OWNER_NAME = 'د. أحمد عرفات حسن';
const nodeCrypto = require('crypto');

// الأدوار: مساعد العميد (asstdean) ودور «أخرى» (other) بمسمّى وظيفي يكتبه مدير النظام/من يملك صلاحية الإدارة.
const ROLES = ['deputy', 'chair', 'dean', 'asstdean', 'member', 'other'];
const MAX_TITLE = 60;
const REAUTH_MAX_AGE_SEC = 600;   // تغيير الرمز الشخصي يلزمه تسجيل دخول حديث (خلال 10 دقائق)
const EMAIL_RE = /^[^@\s\/]+@[^@\s\/]+\.[^@\s\/]+$/;
const SESSION_MAX_AGE_SEC = 12 * 3600;   // سقف الجلسة: بعده يلزم دخول جديد (يطابق القواعد والواجهة)
const MIN_PASSWORD = 10;
const MAX_PASSWORD = 128;

const lower = v => String(v == null ? '' : v).trim().toLowerCase();
const cleanName = v => String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F‪-‮⁦-⁩<>]/g, '').replace(/\s+/g, ' ').trim();
const cleanTitle = cleanName;
// مفتاح ثابت للمسمّى الوظيفي (يطابق نفس المسمّى بعد توحيد المسافات والحالة): تُبنى عليه صلاحيات دور «أخرى» في settings/permissions
function titleKeyOf(title) {
  const norm = cleanTitle(title).normalize('NFC').toLowerCase();
  return 't' + nodeCrypto.createHash('sha1').update(norm, 'utf8').digest('hex').slice(0, 10);
}
const fail = (status, message, code) => ({ status, body: { ok: false, error: message, code: code || '' } });
const ok = (extra) => ({ status: 200, body: Object.assign({ ok: true }, extra || {}) });

function validatePassword(pw) {
  if (typeof pw !== 'string') return 'الرمز مطلوب.';
  if (pw.length < MIN_PASSWORD) return `الرمز قصير: ${MIN_PASSWORD} خانات على الأقل.`;
  if (pw.length > MAX_PASSWORD) return 'الرمز طويل جدًا.';
  if (/^(.)\1+$/.test(pw)) return 'الرمز ضعيف (تكرار).';
  return '';
}

/**
 * deps = { verifyIdToken, getStaff, getPerms, setStaff, deleteStaff, getUserByEmail, createUser, updateUser, deleteUser,
 *          revokeRefreshTokens, addLog, now }
 * getPerms(): مستند settings/permissions (كائن أو null). إن غاب أو لم يحوِ مفتاح الدور فالافتراضي: نائب الرئيس فقط.
 */
// هل يملك هذا الدور صلاحية «إدارة النظام والحسابات والإعدادات»؟ (يضبطها مدير النظام وحده؛ تطابق قواعد Firestore)
function roleCanManage(role, perms) {
  const v = perms && perms[role + '_manage'];
  return typeof v === 'boolean' ? v : role === 'deputy';
}

async function resolveCaller(token, deps) {
  let decoded;
  try { decoded = await deps.verifyIdToken(token); } catch { return null; }
  if (!decoded || decoded.email_verified !== true || !decoded.email) return null;
  const email = lower(decoded.email);
  const nowSec = Math.floor((deps.now ? deps.now() : Date.now()) / 1000);
  if (decoded.auth_time && nowSec - Number(decoded.auth_time) > SESSION_MAX_AGE_SEC) return null;
  const provider = decoded.firebase && decoded.firebase.sign_in_provider;
  if (provider === 'google.com' && email === OWNER_EMAIL) return { email, role: 'owner', name: OWNER_NAME };
  if (provider === 'password') {
    const s = await deps.getStaff(email);
    if (s && ROLES.includes(s.role) && !s.disabled && !s.mustChangePassword && Number(decoded.auth_time || 0) >= Number(s.tokensValidAfter || 0)) {
      const perms = deps.getPerms ? await deps.getPerms() : null;   // خطأ القراءة يوقف الطلب (يفشل مغلقًا)
      if (roleCanManage(s.role, perms)) return { email, role: s.role, name: s.name || email };
    }
  }
  return null;
}

// صاحب حساب بريد/رمز (أي دور) يغيّر رمزه الشخصي: يلزمه حساب فعّال وجلسة حديثة. لا يمنح هذا أي صلاحية إدارية.
async function resolveSelf(token, deps, nowSec) {
  let decoded;
  try { decoded = await deps.verifyIdToken(token); } catch { return { err: 'invalid' }; }
  if (!decoded || decoded.email_verified !== true || !decoded.email) return { err: 'invalid' };
  const email = lower(decoded.email);
  const provider = decoded.firebase && decoded.firebase.sign_in_provider;
  if (provider !== 'password' || email === OWNER_EMAIL) return { err: 'invalid' };
  const s = await deps.getStaff(email);
  const authTime = Number(decoded.auth_time || 0);
  if (!s || !ROLES.includes(s.role) || s.disabled || authTime < Number(s.tokensValidAfter || 0)) return { err: 'invalid' };
  if (!authTime || nowSec - authTime > REAUTH_MAX_AGE_SEC) return { err: 'reauth' };
  return { email, staff: s };
}

async function changeOwnPassword(token, body, deps, now) {
  const who = await resolveSelf(token, deps, Math.floor(now / 1000));
  if (who.err === 'reauth') return fail(403, 'أعد إدخال رمزك الحالي ثم حاول مجددًا.', 'reauth');
  if (who.err) return fail(403, 'ليست لديك صلاحية.', 'forbidden');
  const pwErr = validatePassword(body.password);
  if (pwErr) return fail(400, pwErr, 'bad-password');
  const user = await deps.getUserByEmail(who.email);
  if (!user) return fail(404, 'الحساب غير موجود.', 'not-found');
  const stamp = Math.floor(now / 1000);
  await deps.updateUser(user.uid, { password: body.password, emailVerified: true });
  await deps.revokeRefreshTokens(user.uid);
  await deps.setStaff(who.email, Object.assign({}, who.staff, { mustChangePassword: false, passwordChangedAt: now, tokensValidAfter: stamp, updatedAt: now }));
  await deps.addLog({ action: 'تغيير الرمز الشخصي', details: who.email, user: who.email, atMs: now, at: new Date(now).toISOString() });
  return ok({ email: who.email });
}

/* ---------- الاتصال من موقع آخر (الموقع على سيرفر الجامعة والدالة على Vercel) ----------
   الأصل = المخطط + المضيف + المنفذ (مثل https://apps.univ.edu.om). يُسمح بنفس مضيف الدالة دائمًا،
   وبأي أصل مدرج حرفيًا في متغير البيئة ALLOWED_ORIGINS (مفصول بفواصل). لا يُقبل «*». المصادقة برمز Bearer لا بملفات الارتباط. */
function normOrigin(v) {
  const t = String(v || '').trim().replace(/\/+$/, '').toLowerCase();
  if (!/^https?:\/\/[a-z0-9.\-]+(:\d{1,5})?$/.test(t)) return '';
  return t;
}
function parseAllowedOrigins(str) { return String(str || '').split(',').map(normOrigin).filter(Boolean); }
/** يرجع { allowed, cross }: هل يُقبل الطلب، وهل هو من أصل مختلف (فيلزم ترويسات CORS). بلا ترويسة Origin = ليس من متصفح موقع. */
function originPolicy(origin, host, allowedStr) {
  if (!origin) return { allowed: true, cross: false };
  let h = '';
  try { h = new URL(origin).host; } catch { return { allowed: false, cross: false }; }
  if (h === host) return { allowed: true, cross: false };
  return parseAllowedOrigins(allowedStr).includes(normOrigin(origin)) ? { allowed: true, cross: true } : { allowed: false, cross: false };
}
function corsHeaders(origin, policy) {
  if (!policy || !policy.allowed || !policy.cross) return {};
  return { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '600' };
}

async function handle(req, deps) {
  const now = deps.now ? deps.now() : Date.now();
  if (req.method !== 'POST') return fail(405, 'الطريقة غير مسموحة.', 'method');
  const auth = String((req.headers && (req.headers.authorization || req.headers.Authorization)) || '');
  const m = /^Bearer\s+(.+)$/i.exec(auth);
  if (!m) return fail(401, 'يلزم تسجيل الدخول.', 'unauthenticated');
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  if (body && typeof body === 'object' && body.action === 'changePassword') return changeOwnPassword(m[1].trim(), body, deps, now);
  const caller = await resolveCaller(m[1].trim(), deps);
  if (!caller) return fail(403, 'ليست لديك صلاحية إدارة الحسابات.', 'forbidden');
  if (!body || typeof body !== 'object') return fail(400, 'طلب غير صالح.', 'bad-request');
  const action = String(body.action || '');
  if (!['create', 'update', 'delete'].includes(action)) return fail(400, 'إجراء غير معروف.', 'bad-action');
  const email = lower(body.email);
  if (!EMAIL_RE.test(email) || email.length > 254) return fail(400, 'بريد إلكتروني غير صالح.', 'bad-email');
  if (email === OWNER_EMAIL) return fail(403, 'لا يمكن تعديل حساب مدير النظام من هنا.', 'owner-protected');
  const self = email === caller.email;
  const stamp = Math.floor(now / 1000);
  const log = (a, d) => deps.addLog({ action: a, details: d, user: caller.email, atMs: now, at: new Date(now).toISOString() });

  if (action === 'create') {
    const name = cleanName(body.name);
    if (name.length < 2 || name.length > 80) return fail(400, 'الاسم مطلوب (من حرفين إلى 80 حرفًا).', 'bad-name');
    if (!ROLES.includes(body.role)) return fail(400, 'الدور غير صالح.', 'bad-role');
    let title = '';
    if (body.role === 'other') {
      title = cleanTitle(body.title);
      if (title.length < 2 || title.length > MAX_TITLE) return fail(400, `المسمى الوظيفي مطلوب (من حرفين إلى ${MAX_TITLE} حرفًا).`, 'bad-title');
    }
    const pwErr = validatePassword(body.password);
    if (pwErr) return fail(400, pwErr, 'bad-password');
    if (await deps.getStaff(email)) return fail(409, 'يوجد حساب بهذا البريد بالفعل.', 'exists');
    let user = await deps.getUserByEmail(email);
    if (user) {
      // حساب سجّله شخص آخر مسبقًا بهذا البريد (بلا توثيق): نستولي عليه بإعادة ضبط الرمز وتوثيق البريد.
      user = await deps.updateUser(user.uid, { password: body.password, emailVerified: true, displayName: name, disabled: false });
      await deps.revokeRefreshTokens(user.uid);
    } else {
      user = await deps.createUser({ email, password: body.password, emailVerified: true, displayName: name, disabled: false });
    }
    const doc = { email, name, role: body.role, disabled: false, mustChangePassword: true, createdAt: now, createdBy: caller.email, updatedAt: now, tokensValidAfter: stamp };
    if (body.role === 'other') { doc.title = title; doc.titleKey = titleKeyOf(title); }
    await deps.setStaff(email, doc);
    await log('إنشاء حساب', `${name} — ${email} — ${body.role}${title ? ' — ' + title : ''}`);
    return ok({ email, name, role: body.role });
  }

  const staff = await deps.getStaff(email);
  if (!staff) return fail(404, 'الحساب غير موجود.', 'not-found');
  const user = await deps.getUserByEmail(email);

  if (action === 'update') {
    const patch = { updatedAt: now };
    const changes = [];
    const authProps = {};
    if (body.name !== undefined) {
      const name = cleanName(body.name);
      if (name.length < 2 || name.length > 80) return fail(400, 'الاسم غير صالح.', 'bad-name');
      patch.name = name; authProps.displayName = name; changes.push('الاسم');
    }
    if (body.role !== undefined) {
      if (self) return fail(403, 'لا يمكنك تغيير دور حسابك بنفسك.', 'self');
      if (!ROLES.includes(body.role)) return fail(400, 'الدور غير صالح.', 'bad-role');
      patch.role = body.role; changes.push('الدور');
    }
    const finalRole = patch.role !== undefined ? patch.role : staff.role;
    if (finalRole === 'other' && (body.title !== undefined || patch.role !== undefined)) {
      const title = cleanTitle(body.title !== undefined ? body.title : staff.title);
      if (title.length < 2 || title.length > MAX_TITLE) return fail(400, `المسمى الوظيفي مطلوب (من حرفين إلى ${MAX_TITLE} حرفًا).`, 'bad-title');
      if (title !== staff.title) { if (self) return fail(403, 'لا يمكنك تغيير مسماك الوظيفي بنفسك.', 'self'); patch.title = title; patch.titleKey = titleKeyOf(title); changes.push('المسمى الوظيفي'); }
    }
    if (body.disabled !== undefined) {
      if (self) return fail(403, 'لا يمكنك تعطيل حسابك بنفسك.', 'self');
      patch.disabled = !!body.disabled; authProps.disabled = !!body.disabled; changes.push(body.disabled ? 'تعطيل' : 'تفعيل');
    }
    if (body.password !== undefined) {
      const pwErr = validatePassword(body.password);
      if (pwErr) return fail(400, pwErr, 'bad-password');
      authProps.password = body.password; authProps.emailVerified = true; changes.push('تغيير الرمز');
      patch.mustChangePassword = !self;   // رمز وضعه المدير لغيره = مؤقت يُلزَم صاحبه بتغييره عند أول دخول
    }
    if (!changes.length) return fail(400, 'لا توجد تغييرات.', 'no-change');
    if (authProps.password !== undefined || patch.disabled !== undefined || patch.role !== undefined || patch.titleKey !== undefined) patch.tokensValidAfter = stamp;
    if (user && Object.keys(authProps).length) await deps.updateUser(user.uid, authProps);
    if (user && patch.tokensValidAfter) await deps.revokeRefreshTokens(user.uid);
    const next = Object.assign({}, staff, patch);
    if (next.role !== 'other') { delete next.title; delete next.titleKey; }
    await deps.setStaff(email, next);
    await log('تعديل حساب', `${email}: ${changes.join('، ')}`);
    return ok({ email, changes });
  }

  if (action === 'delete') {
    if (self) return fail(403, 'لا يمكنك حذف حسابك بنفسك.', 'self');
    if (user) await deps.deleteUser(user.uid);
    await deps.deleteStaff(email);
    await log('حذف حساب', email);
    return ok({ email });
  }

  return fail(400, 'إجراء غير معروف.', 'bad-action');
}

module.exports = { handle, parseAllowedOrigins, originPolicy, corsHeaders, resolveCaller, resolveSelf, roleCanManage, titleKeyOf, cleanTitle, validatePassword, OWNER_EMAIL, OWNER_NAME, ROLES, MIN_PASSWORD };
