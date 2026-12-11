'use strict';
// يحوّل بيانات الاختبار إلى مستندات Firestore الوهمية بنفس بنية التطبيق
const { makeData } = require('../fixture-data.js');
module.exports = function seed(seedNo) {
  const d = makeData(seedNo || 7);
  const rows = d.exams.map(e => ({ 'رمز المقرر': e.courseCode, 'اسم المقرر': e.courseName, 'الشعبة': e.section, 'اليوم': '', 'التاريخ': e.date, 'الفترة': e.periodRaw, 'عدد الطلاب': e.students, 'القاعة': e.hall }));
  const docs = {};
  docs['examData/main'] = { rowsJson: JSON.stringify(rows), rowCount: rows.length, updatedAt: d.now.getTime() - 3600000, fileName: 'exams.xlsx' };
  docs['settings/config'] = { attendanceTime: '30', supportChairName: 'د. اسم رئيس اللجنة', supportChairTitle: 'رئيس لجنة دعم ومراقبة الامتحانات', reportCollegeName: 'كلية التربية بالرستاق' };
  d.reports.forEach((r, i) => { docs['attendanceReports/rep' + i] = r; });
  d.requests.forEach(r => { docs['supportRequests/' + r.id] = Object.assign({}, r); });
  return { docs, data: d };
};
