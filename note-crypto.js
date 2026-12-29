/* =============================================================================
 *  note-crypto.js — تشفير بيانات طلبة «اللجان الخاصة» قبل خروجها من المتصفح
 *
 *  قفل بمفتاحين (RSA-OAEP 3072 + AES-GCM 256):
 *    - المفتاح العام: يقفل فقط. يستخدمه أي عضو عند إضافة بند، ولا يفيد في الفتح.
 *    - المفتاح الخاص: يفتح. يُحفظ مقفولًا بكلمة سر مدير النظام (PBKDF2-SHA256)، ونسخة ثانية مقفولة برمز استرداد.
 *  كلمة السر ورمز الاسترداد لا يُحفظان ولا يُرسلان. من فقدهما معًا لا يستطيع أحد فتح بياناته.
 * ========================================================================== */
(function (root) {
  'use strict';
  const C = root.crypto || (typeof require !== 'undefined' ? require('crypto').webcrypto : null);
  const N = { MIN_PASS: 12, ITER: 600000 };
  const te = new TextEncoder(), td = new TextDecoder();
  const b64 = buf => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); };
  const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const rnd = n => C.getRandomValues(new Uint8Array(n));
  const RSA = { name: 'RSA-OAEP', hash: 'SHA-256' };
  const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';        // بلا حروف متشابهة (I O 0 1)

  N.supported = () => !!(C && C.subtle);
  N.normalizeRecovery = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  async function aesFrom(secret, salt, iter) {
    const k = await C.subtle.importKey('raw', te.encode(secret), 'PBKDF2', false, ['deriveKey']);
    return C.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function wrap(bytes, secret) {
    const salt = rnd(16), iv = rnd(12), k = await aesFrom(secret, salt, N.ITER);
    return [N.ITER, b64(salt), b64(iv), b64(await C.subtle.encrypt({ name: 'AES-GCM', iv }, k, bytes))].join('.');
  }
  async function unwrap(str, secret) {
    const [iter, salt, iv, ct] = String(str).split('.');
    const k = await aesFrom(secret, un64(salt), Number(iter));
    return C.subtle.decrypt({ name: 'AES-GCM', iv: un64(iv) }, k, un64(ct));
  }
  /** يفتح المفتاح الخاص بكلمة السر، وإلا برمز الاسترداد. يرجع null إن لم يطابق أيهما. */
  async function openPkcs8(priv, secret) {
    try { return await unwrap(priv.pwWrap, String(secret)); } catch (e) { /* ليست كلمة السر */ }
    const rc = N.normalizeRecovery(secret); if (rc.length !== 24) return null;
    try { return await unwrap(priv.rcWrap, rc); } catch (e) { return null; }
  }

  /** مفتاح جديد: { pub, priv, recovery } — recovery يُعرض مرة واحدة ولا يُحفظ */
  N.create = async function (pass) {
    const kp = await C.subtle.generateKey(Object.assign({ modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]) }, RSA), true, ['encrypt', 'decrypt']);
    const pkcs8 = await C.subtle.exportKey('pkcs8', kp.privateKey), spki = await C.subtle.exportKey('spki', kp.publicKey);
    const keyId = Array.from(rnd(4), x => x.toString(16).padStart(2, '0')).join('');
    const rc = Array.from(rnd(24), x => ABC[x & 31]).join('');
    return { pub: { keyId, publicKey: b64(spki) }, priv: { keyId, pwWrap: await wrap(pkcs8, pass), rcWrap: await wrap(pkcs8, rc) }, recovery: rc.match(/.{4}/g).join('-') };
  };
  N.unlock = async function (priv, secret) {
    const p = await openPkcs8(priv, secret); if (!p) return null;
    return { keyId: priv.keyId, key: await C.subtle.importKey('pkcs8', p, RSA, false, ['decrypt']) };
  };
  /** كلمة سر جديدة للمفتاح نفسه: البيانات السابقة تبقى مقروءة، ورمز الاسترداد لا يتغير. */
  N.changePass = async function (priv, secret, newPass) {
    const p = await openPkcs8(priv, secret); if (!p) return null;
    return { keyId: priv.keyId, pwWrap: await wrap(p, newPass), rcWrap: priv.rcWrap };
  };
  N.keyIdOf = s => String(s || '').split('.')[1] || '';
  N.encrypt = async function (pub, obj) {
    const pk = await C.subtle.importKey('spki', un64(pub.publicKey), RSA, false, ['encrypt']);
    const raw = rnd(32), iv = rnd(12), k = await C.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
    const ct = await C.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(pub.keyId) }, k, te.encode(JSON.stringify(obj)));
    return ['v1', pub.keyId, b64(await C.subtle.encrypt(RSA, pk, raw)), b64(iv), b64(ct)].join('.');
  };
  /** يرجع الكائن، أو null إن كان النص تالفًا أو لمفتاح آخر. */
  N.decrypt = async function (un, str) {
    try {
      const [v, id, wk, iv, ct] = String(str).split('.'); if (v !== 'v1' || !un || id !== un.keyId) return null;
      const k = await C.subtle.importKey('raw', await C.subtle.decrypt(RSA, un.key, un64(wk)), 'AES-GCM', false, ['decrypt']);
      return JSON.parse(td.decode(await C.subtle.decrypt({ name: 'AES-GCM', iv: un64(iv), additionalData: te.encode(id) }, k, un64(ct))));
    } catch (e) { return null; }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = N;
  else root.UTASNoteCrypto = N;
})(typeof window !== 'undefined' ? window : globalThis);
