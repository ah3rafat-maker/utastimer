'use strict';
// قياس أزرار الرأس في كل صفحة (للتأكد من تطابق الأحجام ومنطقية الترتيب). node tests/e2e/measure-header.js
const L = require('./lib.js'); const seed = require('./seed.js')(7); const NOW = seed.data.now.getTime();
const measure = pg => pg.evaluate(() => {
  const out = {};
  document.querySelectorAll('header.main-header').forEach(h => {
    const vis = h.offsetParent !== null; if (!vis) return;
    const page = h.closest('section,main')?.id || 'x';
    out[page] = [...h.querySelectorAll('.header-controls > *')].filter(e => e.offsetParent !== null).map(e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return `${e.id || e.className.split(' ')[0]}:${Math.round(r.width)}x${Math.round(r.height)} x=${Math.round(r.left)} r=${s.borderRadius}`; });
  });
  return out;
});
(async () => {
  const { server, base } = L.startServer(); L.base = base; const browser = await L.launch();
  for (const [vw, vh, tag, mob] of [[1440, 900, 'desktop', false], [390, 844, 'mobile', true]]) {
    const pg = await L.newPage(browser, seed.docs, NOW, { acceptDialogs: true });
    await pg.setViewport({ width: vw, height: vh, isMobile: mob, hasTouch: mob });
    await pg.goto(base + '/', { waitUntil: 'load' }); await pg.waitForSelector('#hallSelect', { visible: true, timeout: 15000 }); await L.sleep(500);
    console.log(tag, 'display-setup', JSON.stringify(await measure(pg), null, 1));
    const halls = await pg.$$eval('#hallSelect option', o => o.map(x => x.value).filter(Boolean));
    await pg.select('#hallSelect', halls[0]); await pg.waitForSelector('#examView', { visible: true, timeout: 10000 }); await L.sleep(700);
    console.log(tag, 'display-running', JSON.stringify(await measure(pg), null, 1));
    await pg.__ctx.close();
    const ad = await L.newPage(browser, seed.docs, NOW, { acceptDialogs: true });
    await ad.setViewport({ width: vw, height: vh, isMobile: mob, hasTouch: mob });
    await ad.goto(base + '/#admin', { waitUntil: 'load' }); await ad.waitForSelector('#loginBtn', { visible: true }); await L.sleep(400);
    console.log(tag, 'admin-login', JSON.stringify(await measure(ad), null, 1));
    await ad.click('#loginBtn'); await ad.waitForSelector('#settingsPanel', { visible: true, timeout: 15000 }); await L.sleep(600);
    console.log(tag, 'admin', JSON.stringify(await measure(ad), null, 1));
    await ad.evaluate(() => document.getElementById('adminOpenSupportBtn').click()); await L.sleep(1200);
    console.log(tag, 'support', JSON.stringify(await measure(ad), null, 1));
    await ad.__ctx.close(); continue;
    await pg.__ctx.close();
  }
  await browser.close(); server.close();
})();
