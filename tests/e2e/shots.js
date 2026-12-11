'use strict';
// لقطات شاشة لكل أقسام لوحة الإدارة (للفحص البصري أثناء التطوير). الاستخدام: OUT=/tmp/shots node tests/e2e/shots.js [owner|member|chair]
const fs = require('fs'), path = require('path');
const L = require('./lib.js');
const seed = require('./seed.js')(7);
const NOW = seed.data.now.getTime();
const OUT = process.env.OUT || '/tmp/shots'; fs.mkdirSync(OUT, { recursive: true });
const who = process.argv[2] || 'owner';
const docs = Object.assign({}, seed.docs, {
  'staff/dep@utas.test': { email: 'dep@utas.test', name: 'نائب الرئيس التجريبي', role: 'deputy', disabled: false, createdAt: NOW, createdBy: 'x', updatedAt: NOW, tokensValidAfter: 1 },
  'staff/mem@utas.test': { email: 'mem@utas.test', name: 'عضو اللجنة الأول', role: 'member', disabled: false, createdAt: NOW, createdBy: 'x', updatedAt: NOW, tokensValidAfter: 1 },
  'staff/dean@utas.test': { email: 'dean@utas.test', name: 'عميد الكلية', role: 'dean', disabled: false, createdAt: NOW, createdBy: 'x', updatedAt: NOW, tokensValidAfter: 1 }
});
(async () => {
  const { server, base } = L.startServer(); L.base = base; const browser = await L.launch();
  for (const [vw, vh, tag] of [[1440, 1000, 'd'], [390, 844, 'm']]) {
    const pg = await L.newPage(browser, docs, NOW, { accounts: { 'mem@utas.test': { password: 'Member-Pass-123' } }, acceptDialogs: true });
    await pg.setViewport({ width: vw, height: vh });
    await pg.goto(base + '/#admin', { waitUntil: 'load' });
    await pg.waitForSelector('#loginBtn', { visible: true });
    await pg.screenshot({ path: path.join(OUT, `${tag}-login.png`), fullPage: true });
    if (who === 'owner') await pg.click('#loginBtn');
    else { await pg.$eval('#staffEmailInput', e => { e.value = 'mem@utas.test'; }); await pg.$eval('#staffCodeInput', e => { e.value = 'Member-Pass-123'; }); await pg.click('#staffLoginBtn'); }
    await pg.waitForSelector('#settingsPanel', { visible: true, timeout: 15000 }); await L.sleep(800);
    const secs = await pg.$$eval('[data-settings-section-target]', b => b.filter(x => x.offsetParent !== null).map(x => x.dataset.settingsSectionTarget));
    for (const s of secs) {
      await pg.evaluate(k => document.querySelector(`[data-settings-section-target="${k}"]`).click(), s); await L.sleep(700);
      if (process.env.ONLY && process.env.ONLY !== s) continue;
      // الصفحة تتمرّر داخل body بارتفاع ثابت: نكبّر نافذة العرض ليشمل اللقطة كل المحتوى
      const h = await pg.evaluate(() => Math.max(document.body.scrollHeight, document.documentElement.scrollHeight, (document.getElementById('adminPage') || {}).scrollHeight || 0));
      await pg.setViewport({ width: vw, height: Math.min(Math.max(h, vh), 3600) }); await L.sleep(250);
      await pg.screenshot({ path: path.join(OUT, `${tag}-${who}-${s}.png`) });
      await pg.setViewport({ width: vw, height: vh });
    }
    await pg.__ctx.close();
  }
  await browser.close(); server.close(); console.log('done', OUT);
})();
