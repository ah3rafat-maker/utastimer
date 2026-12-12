'use strict';
const fs = require('fs'), path = require('path');
const S = require('../stats-engine.js'); global.UTASStats = S;
const M = require('../report-model.js'); global.UTASReportModel = M;
const X = require('../report-xlsx.js');
const { makeData } = require('./fixture-data.js');
async function main() {
  const d = makeData(7);
  const ds = S.buildDataset({ exams: d.exams, reports: d.reports, requests: d.requests, attendanceMinutes: 30, now: d.now });
  const filters = { scope: 'all' }; const fds = S.applyFilters(ds, filters); const out = S.compute(fds, { highAbsenceRate: 10 });
  const fp = M.fingerprintOf(out, filters);
  const meta = { college: 'كلية التربية بالرستاق', department: 'لجنة دعم ومراقبة الامتحانات', term: 'الفصل الدراسي الأول — العام الأكاديمي 2026/2027', reportNo: 'UTAS-20261216-' + fp.slice(0, 4), generatedAt: '16/12/2026 12:00', generatedBy: 'admin@example.com', scopeText: M.describeScope(filters, fds.range), lastUpdate: '12/12/2026 21:10', attendanceMinutes: 30, fingerprint: fp, signers: [{ role: 'أعدّه', name: 'admin@example.com', title: '' }, { role: 'اعتمده', name: 'د. اسم رئيس اللجنة', title: 'رئيس لجنة دعم ومراقبة الامتحانات' }] };
  const model = M.build(out, meta, { sections: M.PRESETS.full.sections, orientation: 'landscape', title: 'التقرير الشامل' });
  const logo = fs.readFileSync(path.join(__dirname, '..', 'assets', 'logo.png'));
  const omit = process.argv.includes('--omit');
  const buf = await X.build(model, { logo, omitResults: omit });
  const out_ = path.join(__dirname, '..', '_preview', omit ? 'full-nocache.xlsx' : 'full.xlsx');
  fs.writeFileSync(out_, Buffer.from(buf)); console.log('wrote', out_, buf.byteLength, 'bytes');
  fs.writeFileSync(path.join(__dirname, '..', '_preview', 'expected.json'), JSON.stringify({ summary: out.summary, byDay: out.byDay.map(x => ({ date: x.date, students: x.students, absent: x.absent, rate: x.absentRate })), byHall: out.byHall.map(x => ({ hall: x.hall, absent: x.absent, rate: x.absentRate })), byCourse: out.byCourse.map(x => ({ code: x.courseCode, absent: x.absent, rate: x.absentRate })) }));
}
main().catch(e => { console.error(e); process.exit(1); });
