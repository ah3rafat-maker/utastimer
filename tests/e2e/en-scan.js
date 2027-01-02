'use strict';
// فحص الإنجليزية: يزور الصفحات والأقسام بلغة EN، يلتقط الشاشات، ويطبع كل نص عربي متبقٍ (واجهة غير مترجمة).
// الاستخدام: OUT=/tmp/en node tests/e2e/en-scan.js
const fs = require('fs'), path = require('path');
const L = require('./lib.js');
const seed = require('./seed.js')(7);
const NOW = seed.data.now.getTime();
const OUT = process.env.OUT || '/tmp/en'; fs.mkdirSync(OUT, { recursive: true });
const AR = /[؀-ۿ]/;
const docs = Object.assign({}, seed.docs, {
  'staff/dep@utas.test': { email: 'dep@utas.test', name: 'نائب الرئيس التجريبي', role: 'deputy', disabled: false, createdAt: NOW, createdBy: 'x', updatedAt: NOW, tokensValidAfter: 1 },
  'staff/mem@utas.test': { email: 'mem@utas.test', name: 'عضو اللجنة الأول', role: 'member', disabled: false, createdAt: NOW, createdBy: 'x', updatedAt: NOW, tokensValidAfter: 1 }
});
const left = {};
async function scan(pg, tag) {
  const found = await pg.evaluate(() => {
    const AR = /[؀-ۿ]/, out = [];
    const vis = el => { for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return false; } return true; };
    const w = document.createTreeWalker(document.body, 4 | 1);
    let n; while ((n = w.nextNode())) {
      if (n.nodeType === 3) {
        const p = n.parentElement; if (!p || /SCRIPT|STYLE/.test(p.tagName) || !vis(p)) continue;
        if (p.closest('[data-no-i18n]')) continue;
        if (AR.test(n.nodeValue)) out.push(n.nodeValue.trim().slice(0, 140));
      } else if (n.nodeType === 1 && vis(n)) {
        for (const a of ['placeholder', 'title', 'aria-label', 'alt']) { const v = n.getAttribute(a); if (v && AR.test(v) && !(n.hasAttribute('data-lang-toggle'))) out.push(`[${a}] ` + v.slice(0, 140)); }
      }
    }
    return out;
  });
  found.forEach(t => { (left[t] = left[t] || new Set()).add(tag); });
}
(async () => {
  const { server, base } = L.startServer(); L.base = base; const browser = await L.launch();
  const mk = async (vw, vh, who) => {
    const pg = await L.newPage(browser, docs, NOW, { accounts: { 'mem@utas.test': { password: 'Member-Pass-123' } }, acceptDialogs: true });
    await pg.evaluateOnNewDocument(() => { try { localStorage.setItem('utas.lang', 'en'); } catch (e) {} });
    await pg.setViewport({ width: vw, height: vh }); return pg;
  };
  for (const [vw, vh, tag] of [[1440, 1000, 'd'], [390, 844, 'm']]) {
    // الصفحة الرئيسية
    let pg = await mk(vw, vh);
    await pg.goto(base + '/', { waitUntil: 'load' }); await L.sleep(1200);
    await pg.screenshot({ path: path.join(OUT, `${tag}-home.png`) }); await scan(pg, tag + ':home');
    await pg.goto(base + '/#support', { waitUntil: 'load' }); await L.sleep(900);
    await pg.screenshot({ path: path.join(OUT, `${tag}-support.png`), fullPage: true }); await scan(pg, tag + ':support');
    await pg.goto(base + '/#admin', { waitUntil: 'load' }); await pg.waitForSelector('#loginBtn', { visible: true });
    await pg.screenshot({ path: path.join(OUT, `${tag}-login.png`) }); await scan(pg, tag + ':login');
    await pg.click('#loginBtn'); await pg.waitForSelector('#settingsPanel', { visible: true, timeout: 15000 }); await L.sleep(900);
    const secs = await pg.$$eval('[data-settings-section-target]', b => b.filter(x => x.offsetParent !== null).map(x => x.dataset.settingsSectionTarget));
    for (const s of secs) {
      await pg.evaluate(k => document.querySelector(`[data-settings-section-target="${k}"]`).click(), s); await L.sleep(900);
      await scan(pg, `${tag}:admin:${s}`);
      if (process.env.ONLY && process.env.ONLY !== s) continue;
      const h = await pg.evaluate(() => Math.max(document.body.scrollHeight, document.documentElement.scrollHeight, (document.getElementById('adminPage') || {}).scrollHeight || 0));
      await pg.setViewport({ width: vw, height: Math.min(Math.max(h, vh), 3600) }); await L.sleep(250);
      await pg.screenshot({ path: path.join(OUT, `${tag}-admin-${s}.png`) });
      await pg.setViewport({ width: vw, height: vh });
    }
    await pg.__ctx.close();
  }
  await browser.close(); server.close();
  const FIXTURE = /^(أوراق إجابة إضافية|Call مراقب|مشكلة فنية|Inquiry عن الجدول)$/;   // أنواع وهمية في بيانات الاختبار لا توجد في التطبيق
  const keys = Object.keys(left).filter(k => !FIXTURE.test(k));
  console.log('remaining Arabic strings:', keys.length);
  keys.forEach(k => console.log(' •', k, '   <', [...left[k]].slice(0, 3).join(','), '>'));
})();
