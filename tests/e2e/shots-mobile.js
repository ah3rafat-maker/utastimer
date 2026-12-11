'use strict';
// لقطات شاشة الهاتف لصفحات التطبيق العامة (شاشة القاعة وصفحة لجنة الدعم) للفحص البصري. OUT=/tmp/x node tests/e2e/shots-mobile.js
const fs = require('fs'), path = require('path');
const L = require('./lib.js');
const seed = require('./seed.js')(7);
const NOW = seed.data.now.getTime();
const OUT = process.env.OUT || '/tmp/shotsm'; fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const { server, base } = L.startServer(); L.base = base; const browser = await L.launch();
  for (const [vw, vh, tag] of [[390, 844, 'm'], [768, 1024, 't']]) {
    const pg = await L.newPage(browser, seed.docs, NOW, {});
    await pg.setViewport({ width: vw, height: vh, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    await pg.goto(base + '/', { waitUntil: 'load' });
    await pg.waitForSelector('#hallSelect', { visible: true, timeout: 15000 }); await L.sleep(800);
    const shot = async name => {
      const h = await pg.evaluate(() => Math.max(document.body.scrollHeight, document.documentElement.scrollHeight));
      await pg.setViewport({ width: vw, height: Math.min(Math.max(h, vh), 3000), isMobile: true, hasTouch: true }); await L.sleep(250);
      await pg.screenshot({ path: path.join(OUT, `${tag}-${name}.png`) });
      await pg.setViewport({ width: vw, height: vh, isMobile: true, hasTouch: true });
    };
    await shot('display-setup');
    const halls = await pg.$$eval('#hallSelect option', o => o.map(x => x.value).filter(Boolean));
    await pg.select('#hallSelect', halls[0]); await pg.waitForSelector('#examView', { visible: true, timeout: 10000 }); await L.sleep(900);
    await shot('display-running-modal');
    await pg.evaluate(() => document.querySelectorAll('.modal-card').forEach(c => c.parentElement.classList.add('hidden'))); await L.sleep(300);
    await shot('display-running');
    await pg.goto(base + '/#support', { waitUntil: 'load' }); await L.sleep(1000);
    await shot('support-login');
    await pg.__ctx.close();
  }
  await browser.close(); server.close(); console.log('done', OUT);
})();
