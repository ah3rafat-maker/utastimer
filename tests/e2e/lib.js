'use strict';
process.env.TZ = 'Asia/Muscat';
const http = require('http'), fs = require('fs'), path = require('path');
const puppeteer = require('puppeteer-core');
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
    req.continue();
  });
  await page.evaluateOnNewDocument((docs, nowMs, admin) => {
    window.__SEED__ = docs; window.__ADMIN_EMAIL__ = admin;
    const R = Date, start = R.now();
    class FD extends R { constructor(...a) { if (a.length === 0) super(nowMs + (R.now() - start)); else super(...a); } static now() { return nowMs + (R.now() - start); } }
    window.Date = FD;
  }, docs, nowMs, opts.adminEmail || 'ah.3rafat@gmail.com');
  return page;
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
  const sr = fn('validSupportRequest'), at = fn('validAttendance'), lk = fn('validLock');
  return {
    supportRequests: { only: only(sr), all: all(sr) }, attendanceReports: { only: only(at), all: all(at) }, hallLocks: { only: only(lk), all: null },
    operationLogs: { only: only(block(/match \/operationLogs[\s\S]*?\n    \}/)), all: null },
    admins: { only: only(block(/match \/admins[\s\S]*?\n    \}/)), all: null },
    supportSessions: { only: only(block(/match \/supportSessions[\s\S]*?\n    \}/)), all: null },
    examData: { only: only(block(/match \/examData[\s\S]*?\n    \}/)), all: null },
    supportAccess: { only: only(block(/match \/private\/supportAccess[\s\S]*?\n    \}/)), all: null }
  };
}
module.exports = { ROOT, sleep, startServer, launch, newPage, writes, dbGet, dbKeys, rulesKeys };
