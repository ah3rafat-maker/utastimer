'use strict';
/* نقطة نهاية Vercel لإدارة حسابات الأعضاء (POST /api/staff). المنطق في lib/staff-core.js.
   تحتاج متغير البيئة FIREBASE_SERVICE_ACCOUNT (محتوى ملف مفتاح الخدمة JSON، أو base64 له). */
const { handle, originPolicy, corsHeaders } = require('../lib/staff-core.js');

let cached = null;
function getAdmin() {
  if (cached) return cached;
  const { getApps, initializeApp, cert } = require('firebase-admin/app');
  const { getAuth } = require('firebase-admin/auth');
  const { getFirestore } = require('firebase-admin/firestore');
  let raw = process.env.FIREBASE_SERVICE_ACCOUNT || '';
  if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT is not set');
  if (!raw.trim().startsWith('{')) raw = Buffer.from(raw, 'base64').toString('utf8');
  const sa = JSON.parse(raw);
  if (!getApps().length) initializeApp({ credential: cert(sa) });
  cached = { auth: getAuth(), db: getFirestore() };
  return cached;
}

function makeDeps() {
  const { auth, db } = getAdmin();
  const staff = email => db.collection('staff').doc(email);
  return {
    now: () => Date.now(),
    verifyIdToken: token => auth.verifyIdToken(token, true),
    getStaff: async email => { const s = await staff(email).get(); return s.exists ? s.data() : null; },
    getPerms: async () => { const p = await db.collection('settings').doc('permissions').get(); return p.exists ? p.data() : null; },
    setStaff: (email, data) => staff(email).set(data),
    deleteStaff: email => staff(email).delete(),
    getUserByEmail: async email => { try { return await auth.getUserByEmail(email); } catch (e) { if (e && e.code === 'auth/user-not-found') return null; throw e; } },
    createUser: props => auth.createUser(props),
    updateUser: (uid, props) => auth.updateUser(uid, props),
    deleteUser: uid => auth.deleteUser(uid),
    revokeRefreshTokens: uid => auth.revokeRefreshTokens(uid),
    addLog: entry => db.collection('operationLogs').add(entry)
  };
}

module.exports = async function (req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    // لا نقبل طلبًا من موقع آخر إلا إن كان أصله مدرجًا في ALLOWED_ORIGINS (الموقع على سيرفر الجامعة مثلًا)
    const origin = req.headers.origin;
    const policy = originPolicy(origin, req.headers.host, process.env.ALLOWED_ORIGINS);
    if (!policy.allowed) { res.statusCode = 403; return res.end(JSON.stringify({ ok: false, error: 'مصدر غير مسموح.', code: 'origin' })); }
    Object.entries(corsHeaders(origin, policy)).forEach(([k, v]) => res.setHeader(k, v));
    if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
    const out = await handle({ method: req.method, headers: req.headers, body: req.body }, makeDeps());
    res.statusCode = out.status;
    res.end(JSON.stringify(out.body));
  } catch (e) {
    console.error('staff api error', e && e.code, e && e.message);
    const missing = e && /FIREBASE_SERVICE_ACCOUNT/.test(e.message || '');
    res.statusCode = 500;
    res.end(JSON.stringify({ ok: false, error: missing ? 'لم يُضبط مفتاح خدمة Firebase على الخادم (FIREBASE_SERVICE_ACCOUNT).' : 'تعذر تنفيذ الطلب على الخادم.', code: missing ? 'no-service-account' : 'server' }));
  }
};
