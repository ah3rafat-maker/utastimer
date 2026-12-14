/* نسخة وهمية من Firebase compat (Firestore + Auth) تعمل في الذاكرة — للاختبار الآلي فقط، لا تُنشر. */
(function () {
  const seed = window.__SEED__ || {};
  const store = new Map();      // "col/doc" -> data
  const listeners = [];         // {kind, key, fn, ...}
  const clone = o => o == null ? o : JSON.parse(JSON.stringify(o, (k, v) => (v && v.__ts) ? { __ts: v.ms } : v));
  Object.keys(seed).forEach(k => store.set(k, clone(seed[k])));
  window.__DB__ = store;
  window.__WRITES__ = [];
  class Timestamp { constructor(ms) { this.__ts = true; this.ms = ms; } toMillis() { return this.ms; } toDate() { return new Date(this.ms); } static fromMillis(ms) { return new Timestamp(ms); } static now() { return new Timestamp(Date.now()); } }
  const DEL = { __sentinel: 'delete' }, SRV = { __sentinel: 'serverTimestamp' };
  const applyData = (prev, data, merge) => {
    const base = merge ? Object.assign({}, prev || {}) : {};
    Object.keys(data).forEach(k => { const v = data[k]; if (v && v.__sentinel === 'delete') delete base[k]; else if (v && v.__sentinel === 'serverTimestamp') base[k] = Timestamp.now(); else base[k] = (v && typeof v === 'object' && !(v instanceof Timestamp) && !Array.isArray(v)) ? clone(v) : (Array.isArray(v) ? clone(v) : v); });
    return base;
  };
  const colOf = p => p.split('/')[0], idOf = p => p.split('/')[1];
  const revive = o => o == null ? o : JSON.parse(JSON.stringify(o, (k, v) => (v && v.__ts) ? { __ts: v.ms !== undefined ? v.ms : v.__ts } : v), (k, v) => (v && typeof v === 'object' && typeof v.__ts === 'number') ? new Timestamp(v.__ts) : v);
  const snapOf = p => { const has = store.has(p); const d = has ? store.get(p) : undefined; return { id: idOf(p), exists: has, ref: docRef(p), data: () => has ? revive(d) : undefined }; };
  const notify = path => { listeners.slice().forEach(l => { if (l.col === colOf(path)) setTimeout(() => l.fire(), 0); }); };
  function docsIn(col, q) {
    let docs = [...store.keys()].filter(k => colOf(k) === col).map(snapOf);
    (q && q.wheres || []).forEach(([f, op, val]) => { docs = docs.filter(d => { const x = d.data()[f]; return op === '==' ? x === val : op === '>=' ? x >= val : op === '<=' ? x <= val : op === '>' ? x > val : op === '<' ? x < val : true; }); });
    if (q && q.order) { const [f, dir] = q.order; docs.sort((a, b) => ((a.data()[f] > b.data()[f]) ? 1 : -1) * (dir === 'desc' ? -1 : 1)); }
    if (q && q.lim) docs = docs.slice(0, q.lim);
    return { docs, empty: docs.length === 0, size: docs.length, forEach: fn => docs.forEach(fn), docChanges: () => docs.map(d => ({ type: 'added', doc: d })) };
  }
  function docRef(p) {
    return {
      id: idOf(p), path: p,
      get: async () => snapOf(p),
      set: async (data, opts) => { if (window.__DENY__ && [...window.__DENY__].some(x => p.startsWith(x))) throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }); const prev = store.get(p); store.set(p, applyData(prev, data, opts && opts.merge)); window.__WRITES__.push(['set', p, clone(data), opts || null]); notify(p); },
      update: async data => { if (!store.has(p)) throw Object.assign(new Error('not-found'), { code: 'not-found' }); store.set(p, applyData(store.get(p), data, true)); window.__WRITES__.push(['update', p, clone(data), null]); notify(p); },
      delete: async () => { if (window.__DENY__ && [...window.__DENY__].some(x => p.startsWith(x))) throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }); store.delete(p); window.__WRITES__.push(['delete', p, null, null]); notify(p); },
      onSnapshot: (ok, err) => { const l = { col: colOf(p), fire: () => ok(snapOf(p)) }; listeners.push(l); setTimeout(() => l.fire(), 0); return () => { const i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); }; }
    };
  }
  function query(col, q) {
    const self = {
      where: (f, op, v) => query(col, Object.assign({}, q, { wheres: (q.wheres || []).concat([[f, op, v]]) })),
      orderBy: (f, dir) => query(col, Object.assign({}, q, { order: [f, dir || 'asc'] })),
      limit: n => query(col, Object.assign({}, q, { lim: n })),
      get: async () => docsIn(col, q),
      onSnapshot: (ok, err) => { const l = { col, fire: () => ok(docsIn(col, q)) }; listeners.push(l); setTimeout(() => l.fire(), 0); return () => { const i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); }; }
    };
    return self;
  }
  let autoId = 1;
  const db = {
    collection: col => Object.assign(query(col, {}), { doc: id => docRef(col + '/' + id), add: async data => { const id = 'auto' + (autoId++); await docRef(col + '/' + id).set(data); return docRef(col + '/' + id); } }),
    batch: () => { const ops = []; return { set: (r, d, o) => ops.push(() => r.set(d, o)), delete: r => ops.push(() => r.delete()), update: (r, d) => ops.push(() => r.update(d)), commit: async () => { for (const f of ops) await f(); } }; },
    runTransaction: async fn => { const writes = []; const tx = { get: async r => r.get(), set: (r, d, o) => writes.push(() => r.set(d, o)), update: (r, d) => writes.push(() => r.update(d)), delete: r => writes.push(() => r.delete()) }; const res = await fn(tx); for (const w of writes) await w(); return res; }
  };
  const firestore = () => db;
  firestore.FieldValue = { delete: () => DEL, serverTimestamp: () => SRV };
  firestore.Timestamp = Timestamp;

  // ----- Auth
  let user = null; const authCbs = [];
  const emit = () => authCbs.forEach(cb => setTimeout(() => cb(user), 0));
  // حسابات البريد/الرمز الوهمية: email -> { password, emailVerified, disabled, uid } (يعدّلها «خادم» الاختبار عبر /api/staff)
  window.__ACCOUNTS__ = window.__ACCOUNTS__ || {};
  Object.keys(window.__SEED_ACCOUNTS__ || {}).forEach(e => { window.__ACCOUNTS__[e] = Object.assign({ emailVerified: true, disabled: false, uid: 'uid-' + e }, window.__SEED_ACCOUNTS__[e]); });
  window.__dbSet = (p, d) => { store.set(p, clone(d)); notify(p); };
  window.__dbDel = p => { store.delete(p); notify(p); };
  const b64 = o => btoa(unescape(encodeURIComponent(JSON.stringify(o))));
  function makeUser(email, provider, extra) {
    const authTime = Math.floor(Date.now() / 1000);
    const claims = { email, email_verified: true, firebase: { sign_in_provider: provider }, auth_time: authTime };
    return Object.assign({ uid: 'uid-' + email, email, emailVerified: true, isAnonymous: false, providerData: [{ providerId: provider }],
      getIdTokenResult: async () => ({ claims }), getIdToken: async () => 'fake.' + b64(claims) + '.sig',
      reauthenticateWithCredential: async cred => {   // يتحقق من الرمز الحالي ويجدّد auth_time كما يفعل Firebase
        const a = window.__ACCOUNTS__[email];
        window.__REAUTH_ATTEMPTS__ = (window.__REAUTH_ATTEMPTS__ || 0) + 1;
        if (!a || !cred || a.password !== cred.password) throw Object.assign(new Error('wrong'), { code: 'auth/wrong-password' });
        claims.auth_time = Math.floor(Date.now() / 1000);
        return { user };
      } }, extra || {});
  }
  const auth = () => ({
    get currentUser() { return user; },
    onAuthStateChanged: cb => { authCbs.push(cb); setTimeout(() => cb(user), 0); return () => {}; },
    setPersistence: async () => {},
    signInWithPopup: async () => { user = makeUser(window.__ADMIN_EMAIL__ || 'ah.3rafat@gmail.com', 'google.com'); emit(); return { user }; },
    signInWithEmailAndPassword: async (email, pw) => {
      const a = window.__ACCOUNTS__[String(email).toLowerCase()];
      window.__SIGNIN_ATTEMPTS__ = (window.__SIGNIN_ATTEMPTS__ || 0) + 1;
      if (!a || a.password !== pw) throw Object.assign(new Error('invalid'), { code: 'auth/invalid-credential' });
      if (a.disabled) throw Object.assign(new Error('disabled'), { code: 'auth/user-disabled' });
      user = makeUser(String(email).toLowerCase(), 'password', { emailVerified: a.emailVerified !== false });
      emit(); return { user };
    },
    signInAnonymously: async () => { user = { uid: 'u-anon-' + Math.random().toString(36).slice(2, 7), isAnonymous: true, providerData: [], emailVerified: false }; emit(); return { user }; },
    signOut: async () => { user = null; emit(); }
  });
  auth.GoogleAuthProvider = function () { this.setCustomParameters = () => {}; };
  auth.EmailAuthProvider = { credential: (email, password) => ({ email, password }) };
  auth.Auth = { Persistence: { LOCAL: 'local', SESSION: 'session', NONE: 'none' } };
  window.firebase = { apps: [], initializeApp(cfg) { this.apps.push(cfg); return {}; }, firestore, auth };
})();
