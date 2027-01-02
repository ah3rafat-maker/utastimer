'use strict';
// فحص بنيوي لملف القواعد: أقواس متوازنة، وكل دالة مستدعاة معرّفة مرة واحدة (لا يغني عن Rules Playground)
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const code = fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8').replace(/\/\/.*/g, '');
test('الأقواس متوازنة', () => { [['(', ')'], ['{', '}'], ['[', ']']].forEach(([a, b]) => assert.equal(code.split(a).length, code.split(b).length, a + b)); });
test('كل دالة مستدعاة معرّفة مرة واحدة ومستخدمة', () => {
  const defs = [...code.matchAll(/function (\w+)\(/g)].map(m => m[1]), calls = new Set([...code.matchAll(/(?<![.\w])(\w+)\(/g)].map(m => m[1]));
  ['get', 'exists', 'function', 'if', 'match'].forEach(x => calls.delete(x));
  assert.deepEqual([...calls].filter(c => !defs.includes(c)), []); assert.equal(new Set(defs).size, defs.length);
  assert.deepEqual(defs.filter(d => code.split(d + '(').length < 3), []);
});

// ---- تنفيذ نصّ القواعد نفسه (دوال «إعادة الغياب باستدعاء») بترجمته إلى JavaScript: حقل غير موجود = خطأ = رفض، كما في Firestore
const NOW = Date.parse('2027-01-04T08:40:00+04:00');
const rmap = o => o && typeof o === 'object' && !Array.isArray(o) ? new Proxy(o, { get: (t, k) => {
  if (k === 'get') return (f, d) => (f in t ? t[f] : d); if (k === 'diff') return b => ({ affectedKeys: () => { const B = b.__raw, ks = [...new Set([...Object.keys(t), ...Object.keys(B)])].filter(x => JSON.stringify(t[x]) !== JSON.stringify(B[x])); return { hasOnly: l => ks.every(x => l.includes(x)) }; } });
  if (k === '__raw') return t; if (typeof k === 'string' && !(k in t)) throw new Error('missing ' + k); return rmap(t[k]); } }) : o;
function rule(name, before, after, docs) {
  const fn = n => { const i = code.indexOf(`function ${n}(`); let d = 0, j = code.indexOf('{', i); const s = j; do { if (code[j] === '{') d++; if (code[j] === '}') d--; j++; } while (d); return { args: code.slice(code.indexOf('(', i) + 1, code.indexOf(')', i)), body: code.slice(s, j) }; };
  const js = n => { const f = fn(n); return `function ${n}(${f.args})` + f.body.replace(/\/databases\/\$\(database\)\/documents\/(\w+)\/\$\(([^)]+)\)/g, '"$1/"+($2)').replace(/(\w+) is string/g, 'typeof $1==="string"').replace(/(\w+) is number/g, 'typeof $1==="number"').replace(/\.size\(\)/g, '.length').replace(/([\w.]+) in (\[[^\]]*\])/g, '$2.includes($1)'); };
  const src = [name, 'nearNow', 'okStr', 'nowMs'].map(js).join('\n');
  try { return new Function('request', 'resource', 'get', `${src}\nreturn ${name}();`)({ resource: { data: rmap(after) }, time: { toMillis: () => NOW } }, { data: rmap(before) }, p => { if (!docs[p]) throw new Error('no doc'); return { data: rmap(docs[p]) }; }) === true; } catch { return false; }
}
test('حامل رمز اللجنة يعيد فتح الغياب فقط لقاعة طلبت «تعديل الغياب»', () => {
  const end = NOW + 80 * 60000, rep = { hall: 'C104', periodText: '08:00 - 10:00', examEndMs: end, submittedAtMs: NOW - 300000, totalAbsence: 2, details: [] };
  const call = { hall: 'C104', periodText: '08:00 - 10:00', examEndMs: end, type: 'تعديل الغياب', acknowledged: false, status: 'pending' };
  const go = (p, c, r) => rule('reopenByCall', Object.assign({}, rep, r), Object.assign({}, rep, r, { reopenedAtMs: NOW, reopenedBy: 'لجنة الدعم', reopenCallId: 'x1' }, p), c === null ? {} : { 'supportRequests/x1': Object.assign({}, call, c) });
  assert.equal(go(), true);
  assert.equal(go({}, null), false, 'بلا استدعاء'); assert.equal(go({}, { type: 'استفسار' }), false, 'استدعاء من نوع آخر'); assert.equal(go({}, { hall: 'C106' }), false, 'قاعة أخرى'); assert.equal(go({}, { examEndMs: end + 1 }), false, 'فترة أخرى');
  assert.equal(go({}, { acknowledged: true }), false, 'عولج من قبل'); assert.equal(go({}, { cancelled: true }), false, 'محذوف'); assert.equal(go({ totalAbsence: 0 }), false, 'لا يغيّر الأعداد'); assert.equal(go({ reopenedBy: 'د. فلان' }), false, 'لا ينتحل اسمًا'); assert.equal(go({ reopenedAtMs: NOW + 9e6 }), false); assert.equal(go({}, { examEndMs: NOW - 9e5 }, { examEndMs: NOW - 9e5 }), false, 'انتهى الاختبار');
});
test('حامل الرمز يلغي بلاغ الغياب وحده، لا الاستدعاءات', () => {
  const b = { hall: 'C104', kind: 'absence', examEndMs: NOW + 1e6, absenceCount: 2 }, up = { cancelled: true, editedAtMs: NOW, changedBy: 'لجنة الدعم' }, go = (x, y) => rule('absenceNoticeCancel', Object.assign({}, b, x), Object.assign({}, b, x, up, y), {});
  assert.equal(go(), true); assert.equal(go({ kind: '' }), false); assert.equal(go({ kind: 'earlyFinish' }), false); assert.equal(go({}, { absenceCount: 0 }), false); assert.equal(go({}, { cancelled: false }), false); assert.equal(go({ examEndMs: NOW - 9e5 }), false);
});
