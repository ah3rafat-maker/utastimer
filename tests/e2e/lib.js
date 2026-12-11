'use strict';
process.env.TZ = 'Asia/Muscat';
const http = require('http'), fs = require('fs'), path = require('path');
const puppeteer = require('puppeteer-core');
const staffCore = require('../../lib/staff-core.js');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.ttf': 'font/ttf', '.json': 'application/json' };
const fake = fs.readFileSync(path.join(__dirname, 'fake-firebase.js'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
function startServer() {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || /node_modules|\/tests\//.test(f) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('nf'); }
    const hdr = { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' };
    if (process.env.CSP === '1') JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')).headers[0].headers.forEach(h => { if (!/^Strict-Transport/i.test(h.key)) hdr[h.key] = h.value.replace(/;?\s*upgrade-insecure-requests/, ''); });
    res.writeHead(200, hdr); fs.createReadStream(f).pipe(res);
  }).listen(0);
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}
async function launch() {
  return puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu', '--lang=ar', `--user-data-dir=/tmp/chrome-e2e-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`] });
}
/** صفحة جديدة بسياق متصفح معزول (localStorage/sessionStorage مستقلان) */
async function newPage(browser, docs, nowMs, opts) {
  opts = opts || {};
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 1440, height: 1000 });
  page.__errors = []; page.__ctx = ctx;
  page.__dialogs = [];
  page.on('dialog', d => { page.__dialogs.push(d.type() + ': ' + d.message()); page.__errors.push('dialog: ' + d.message()); if (opts.onDialog) return opts.onDialog(d); if (opts.acceptDialogs) d.accept().catch(() => {}); else d.dismiss().catch(() => {}); });
  page.on('pageerror', e => page.__errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') page.__errors.push('console: ' + m.text()); });
  await page.setRequestInterception(true);
  page.on('request', req => {
    const u = req.url();
    if (/firebase-app-compat\.js/.test(u)) return req.respond({ status: 200, contentType: 'text/javascript', body: fake });
    if (/firebase-(firestore|auth)-compat\.js/.test(u)) return req.respond({ status: 200, contentType: 'text/javascript', body: '/* stub */' });
    if (/\/api\/staff(\?|$)/.test(u) && req.method() === 'POST') return staffApi(page, req, nowMs);
    req.continue();
  });
  if (opts.idleScale) await page.evaluateOnNewDocument(() => {      // يسرّع مهلة الخمول للاختبار: 15د→6ث، 60ث→3ث
    const st = window.setTimeout.bind(window);
    window.setTimeout = (fn, ms, ...a) => st(fn, ms >= 900000 ? 6000 : (ms >= 60000 ? 3000 : ms), ...a);
  });
  if (opts.captureDownloads) await page.evaluateOnNewDocument(() => {   // يلتقط ملفات التنزيل (Blob) بدل حفظها
    window.__DL__ = []; const blobs = new Map(); const cu = URL.createObjectURL.bind(URL);
    URL.createObjectURL = b => { const u = cu(b); blobs.set(u, b); return u; };
    const oc = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download && blobs.has(this.href)) { const b = blobs.get(this.href); const fr = new FileReader(); const name = this.download; fr.onload = () => window.__DL__.push({ name, type: b.type, size: b.size, b64: String(fr.result).split(',')[1] }); fr.readAsDataURL(b); return; }
      return oc.apply(this, arguments);
    };
  });
  await page.evaluateOnNewDocument((accounts) => { window.__SEED_ACCOUNTS__ = accounts; }, opts.accounts || {});
  await page.evaluateOnNewDocument((docs, nowMs, admin) => {
    window.__SEED__ = docs; window.__ADMIN_EMAIL__ = admin;
    const R = Date, start = R.now();
    class FD extends R { constructor(...a) { if (a.length === 0) super(nowMs + (R.now() - start)); else super(...a); } static now() { return nowMs + (R.now() - start); } }
    window.Date = FD;
  }, docs, nowMs, opts.adminEmail || 'ah.3rafat@gmail.com');
  return page;
}
/** يشغّل دالة الخادم الحقيقية (lib/staff-core.js) على «Admin SDK» وهمي مبني على قاعدة بيانات الصفحة الوهمية */
async function staffApi(page, req, nowMs) {
  if (page.__staffMock) return req.respond(page.__staffMock);   // محاكاة أخطاء المنصة (404/500/JSON بكائن)
  const ev = (fn, ...a) => page.evaluate(fn, ...a);
  const decode = tok => { const m = /^fake\.([^.]+)\.sig$/.exec(tok || ''); if (!m) throw new Error('bad token'); return JSON.parse(Buffer.from(m[1], 'base64').toString('utf8')); };
  let logSeq = 0;
  const deps = {
    now: () => nowMs,
    verifyIdToken: async t => decode(t),
    getStaff: e => ev(k => window.__DB__.get('staff/' + k) || null, e),
    setStaff: (e, d) => ev((k, v) => window.__dbSet('staff/' + k, v), e, d),
    deleteStaff: e => ev(k => window.__dbDel('staff/' + k), e),
    getUserByEmail: e => ev(k => { const a = window.__ACCOUNTS__[k]; return a ? Object.assign({ email: k }, a) : null; }, e),
    createUser: p => ev(q => { const uid = 'uid-' + q.email; window.__ACCOUNTS__[q.email] = { uid, password: q.password, emailVerified: q.emailVerified, disabled: !!q.disabled, displayName: q.displayName }; return { uid, email: q.email }; }, p),
    updateUser: (uid, p) => ev((u, q) => { const e = Object.keys(window.__ACCOUNTS__).find(k => window.__ACCOUNTS__[k].uid === u); Object.assign(window.__ACCOUNTS__[e], q); return { uid: u, email: e }; }, uid, p),
    deleteUser: uid => ev(u => { const e = Object.keys(window.__ACCOUNTS__).find(k => window.__ACCOUNTS__[k].uid === u); if (e) delete window.__ACCOUNTS__[e]; }, uid),
    revokeRefreshTokens: async () => {},
    addLog: entry => ev((id, v) => window.__dbSet('operationLogs/srv' + id, v), ++logSeq + '-' + Math.random().toString(36).slice(2, 6), entry)
  };
  let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (e) { /* ignore */ }
  page.__apiCalls = (page.__apiCalls || []).concat([{ body: JSON.parse(JSON.stringify(body)), auth: req.headers().authorization ? 'present' : 'missing' }]);
  const r = await staffCore.handle({ method: 'POST', headers: { authorization: req.headers().authorization || '' }, body }, deps);
  return req.respond({ status: r.status, contentType: 'application/json', body: JSON.stringify(r.body) });
}
const writes = page => page.evaluate(() => window.__WRITES__);
const dbGet = (page, p) => page.evaluate(k => window.__DB__.get(k) || null, p);
const dbKeys = (page, col) => page.evaluate(c => [...window.__DB__.keys()].filter(k => k.startsWith(c + '/')), col);

/** يستخرج قوائم الحقول المسموحة/المطلوبة من firestore.rules نفسه لمقارنتها مع ما يكتبه التطبيق فعلًا */
function rulesKeys() {
  const txt = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
  const arr = s => (s.match(/'([^']+)'/g) || []).map(x => x.slice(1, -1));
  const fn = name => { const m = txt.match(new RegExp('function ' + name + '\\(\\) \\{([\\s\\S]*?)\\n    \\}')); return m ? m[1] : ''; };
  const only = b => { const m = b.match(/hasOnly\(\s*\[([^\]]*)\]/); return m ? arr(m[1]) : null; };
  const all = b => { const m = b.match(/hasAll\(\s*\[([^\]]*)\]/); return m ? arr(m[1]) : null; };
  const block = re => { const m = txt.match(re); return m ? m[0] : ''; };
  const fn2 = name => { const m = txt.match(new RegExp('function ' + name + '\\(d\\) \\{([\\s\\S]*?)\\n    \\}')); return m ? m[1] : ''; };
  const sr = fn('validSupportRequest'), at = fn('validAttendance'), lk = fn('validLock');
  return {
    supportRequests: { only: only(sr), all: all(sr) }, attendanceReports: { only: only(at), all: all(at) }, hallLocks: { only: only(lk), all: null },
    operationLogs: { only: only(block(/match \/operationLogs[\s\S]*?\n    \}/)), all: null },
    committeeNotes: { only: only(fn2('validNote')), all: all(fn2('validNote')) },
    supportSessions: { only: only(block(/match \/supportSessions[\s\S]*?\n    \}/)), all: null },
    examData: { only: only(block(/match \/examData[\s\S]*?\n    \}/)), all: null },
    supportAccess: { only: only(block(/match \/private\/supportAccess[\s\S]*?\n    \}/)), all: null },
    permissions: { only: only(fn2('validPerms')), all: all(fn2('validPerms')) }
  };
}
module.exports = { ROOT, sleep, startServer, launch, newPage, writes, dbGet, dbKeys, rulesKeys };
