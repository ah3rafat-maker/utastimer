'use strict';
// يبني تقرير HTML لعدّة إعدادات ويحفظه في _preview لفحصه بصريًا (Chrome headless)
const fs = require('fs'), path = require('path');
const S = require('../stats-engine.js'); global.UTASStats = S;
const M = require('../report-model.js'); global.UTASReportModel = M;
const H = require('../report-html.js');
const { makeData } = require('./fixture-data.js');
const d = makeData(7);
const ds = S.buildDataset({ exams: d.exams, reports: d.reports, requests: d.requests, attendanceMinutes: 30, now: d.now });
const presets = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(M.PRESETS);
presets.forEach(p => {
  const filters = { scope: 'all' };
  const fds = S.applyFilters(ds, filters);
  const out = S.compute(fds, { highAbsenceRate: 10 });
  const fp = M.fingerprintOf(out, filters);
  const meta = { term: 'الفصل الدراسي الأول — العام الأكاديمي 2026/2027', reportNo: 'UTAS-20261216-' + fp.slice(0, 4),
    generatedAt: '16/12/2026 12:00', generatedBy: 'د. أحمد عرفات حسن', scopeText: M.describeScope(filters, fds.range), lastUpdate: '12/12/2026 21:10', attendanceMinutes: 30, fingerprint: fp,
    signers: [{ role: 'أعدّه', name: 'د. أحمد عرفات حسن', title: '' }, { role: 'راجعه', name: 'د. نائب الرئيس', title: 'نائب رئيس لجنة دعم ومراقبة الامتحانات' }, { role: 'اعتمده', name: 'د. اسم رئيس اللجنة', title: 'رئيس لجنة دعم ومراقبة الامتحانات' }] };
  const pr = M.PRESETS[p];
  const model = M.build(out, meta, { sections: pr.sections, orientation: pr.orientation, title: pr.label });
  fs.writeFileSync(path.join(__dirname, '..', '_preview', 'report-' + p + '.html'), H.render(model, { base: '../' }));
  console.log(p, model.tables.filter(t => t.rows.length).map(t => t.id + ':' + t.rows.length).join(' '));
});
