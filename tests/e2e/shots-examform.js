'use strict';
// لقطة لمقارنة حقلي التاريخ والفترة في «تعديل بيانات الامتحانات» و«إضافة امتحان مقرر». OUT=/tmp/x node tests/e2e/shots-examform.js
const fs = require('fs'), path = require('path');
const L = require('./lib.js');
const seed = require('./seed.js')(7);
const NOW = seed.data.now.getTime();
const OUT = process.env.OUT || '/tmp/shots'; fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const { server, base } = L.startServer(); L.base = base; const browser = await L.launch();
  for (const [vw, tag] of [[1440, 'd'], [390, 'm']]) {
    const pg = await L.newPage(browser, seed.docs, NOW, { acceptDialogs: true });
    await pg.setViewport({ width: vw, height: 1000 });
    await pg.goto(base + '/#admin', { waitUntil: 'load' });
    await pg.waitForSelector('#loginBtn', { visible: true }); await pg.click('#loginBtn');
    await pg.waitForSelector('#settingsPanel', { visible: true, timeout: 15000 }); await L.sleep(700);
    await pg.evaluate(() => document.querySelector('[data-settings-section-target="exam-file"]').click()); await L.sleep(500);
    const d = await pg.$$eval('#editDateSelect option', o => o.map(x => x.value).filter(Boolean)); await pg.select('#editDateSelect', d[0]); await L.sleep(300);
    const h = await pg.$$eval('#editHallSelect option', o => o.map(x => x.value).filter(Boolean)); await pg.select('#editHallSelect', h[0]); await L.sleep(500);
    const info = await pg.evaluate(() => {
      const cs = el => { const s = getComputedStyle(el); return { h: s.height, fs: s.fontSize, fw: s.fontWeight, dir: s.direction, ta: s.textAlign, pad: s.padding, br: s.borderRadius, bg: s.backgroundColor, col: s.color, ff: s.fontFamily.slice(0, 24) }; };
      const q = sel => { const e = document.querySelector(sel); return e ? { type: e.type, ...cs(e) } : null; };
      return { editDate: q('.edit-row-card input[data-field="التاريخ"]'), editPeriod: q('.edit-row-card input[data-field="الفترة"]'), manDate: q('#manualDate'), manPeriod: q('#manualPeriod'), editCourse: q('.edit-row-card input[data-field="رمز المقرر"]'), manCourse: q('#manualCourseCode') };
    });
    console.log(tag, JSON.stringify(info, null, 1));
    const hh = await pg.evaluate(() => Math.max(document.body.scrollHeight, document.documentElement.scrollHeight, document.getElementById('adminPage').scrollHeight));
    await pg.setViewport({ width: vw, height: Math.min(hh, 3600) }); await L.sleep(250);
    await pg.screenshot({ path: path.join(OUT, `${tag}-examform.png`) });
    await pg.__ctx.close();
  }
  await browser.close(); server.close();
})();
