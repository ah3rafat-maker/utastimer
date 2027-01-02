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
