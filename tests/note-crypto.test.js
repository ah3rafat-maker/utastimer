'use strict';
const test = require('node:test'), assert = require('node:assert'); const N = require('../note-crypto.js');
const S = { studentName: 'طالب تجريبي', studentId: '12S3456', details: 'ملاحظة\nسطر ثانٍ ' + 'ن'.repeat(900) };
test('تشفير بالعام وفتح بكلمة السر أو رمز الاسترداد، وتغيير الكلمة يحفظ القديم', async () => {
  const k = await N.create('كلمة سر طويلة 2026'), e = await N.encrypt(k.pub, S);
  assert.match(e, /^v1\.[0-9a-f]{8}\.[A-Za-z0-9+/=.]+$/); assert.ok(e.length < 9000, String(e.length));
  assert.ok(!/12S3456/.test(e + JSON.stringify(k.priv) + JSON.stringify(k.pub))); assert.ok(!JSON.stringify([k.pub, k.priv]).includes(N.normalizeRecovery(k.recovery)));
  assert.notStrictEqual(e, await N.encrypt(k.pub, S));                                   // عشوائي في كل مرة
  assert.strictEqual(await N.unlock(k.priv, 'كلمة خاطئة تمامًا'), null);
  assert.deepStrictEqual(await N.decrypt(await N.unlock(k.priv, 'كلمة سر طويلة 2026'), e), S);
  assert.deepStrictEqual(await N.decrypt(await N.unlock(k.priv, k.recovery.toLowerCase().replace(/-/g, ' ')), e), S);
  const p2 = await N.changePass(k.priv, 'كلمة سر طويلة 2026', 'new-password-123');
  assert.strictEqual(await N.unlock(p2, 'كلمة سر طويلة 2026'), null);
  assert.deepStrictEqual(await N.decrypt(await N.unlock(p2, 'new-password-123'), e), S);
  assert.deepStrictEqual(await N.decrypt(await N.unlock(p2, k.recovery), e), S);
  assert.strictEqual(await N.changePass(k.priv, 'x', 'new-password-123'), null);
});
test('العبث أو مفتاح آخر: لا يُفتح', async () => {
  const a = await N.create('aaaaaaaaaaaa'), b = await N.create('bbbbbbbbbbbb'), e = await N.encrypt(a.pub, S), ua = await N.unlock(a.priv, 'aaaaaaaaaaaa');
  assert.strictEqual(await N.decrypt(await N.unlock(b.priv, 'bbbbbbbbbbbb'), e), null);
  const q = e.split('.'); q[4] = (q[4][0] === 'A' ? 'B' : 'A') + q[4].slice(1); assert.strictEqual(await N.decrypt(ua, q.join('.')), null);
  assert.strictEqual(await N.decrypt(ua, 'x'), null); assert.strictEqual(await N.decrypt(null, e), null);
});
