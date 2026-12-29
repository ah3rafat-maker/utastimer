/* =============================================================================
 *  i18n.js — طبقة اللغة (عربي ↔ English) للمنصة كاملة
 *
 *  الفكرة: النصوص المصدرية عربية. عند اختيار English يترجم هذا الملف كل نص عربي ظاهر
 *  (عقد النص، placeholder/title/aria-label، نوافذ alert) عبر القاموس i18n-en.js، ويراقب
 *  الصفحة فيترجم أي محتوى يُضاف لاحقًا. العودة للعربية تعيد النصوص الأصلية كما كانت.
 *  البيانات (أسماء المقررات، أسماء الأشخاص…) لا تتغير إلا إن طابقت نصًّا معروفًا في القاموس.
 *  اللغة تُحفظ في localStorage وتُغيّر اتجاه الصفحة (rtl ↔ ltr).
 * ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.UTASI18N = factory(root);
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';
  const STORE_KEY = 'utas.lang';
  const AR = /[؀-ۿ]/;
  const AR_G = '\\u0600-\\u06FF';
  const norm = s => String(s).replace(/\s+/g, ' ').trim();
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  let lang = 'ar';
  try {
    const q = root.location && new URLSearchParams(root.location.search).get('lang');
    const s = root.localStorage && root.localStorage.getItem(STORE_KEY);
    lang = (q === 'en' || q === 'ar') ? q : (s === 'en' ? 'en' : 'ar');
  } catch (e) { /* التخزين غير متاح: العربية */ }

  const I = {};
  const exact = new Map();     // مفتاح عربي ثابت ← إنجليزي
  const tmpl = new Map();      // مفتاح عربي فيه {} ← قالب إنجليزي
  const pats = [];             // [{re, reFrag, en, weight}]
  let frag = null;             // مفاتيح ثابتة للاستبدال الجزئي (الأطول أولًا)
  const cache = new Map();
  const SAFE_WORDS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];   // أسماء الأيام تُترجم داخل النصوص المركّبة

  // ---------------------------------------------------------------- القاموس
  function load(pairs) {
    (pairs || []).forEach(p => {
      const k = norm(p[0]), e = p[1];
      if (!k) return;
      if (k.indexOf('{}') >= 0) {
        tmpl.set(k, e);
        const parts = k.split('{}');
        pats.push({
          en: e, weight: parts.join('').length,
          re: new RegExp('^' + parts.map(escRe).join('([\\s\\S]+?)') + '$'),
          reFrag: new RegExp('(?<![' + AR_G + '])' + parts.map(escRe).join('([^\\s،؛.:()]+)') + '(?![' + AR_G + '])', 'g')
        });
      } else exact.set(k, e);
    });
    pats.sort((a, b) => b.weight - a.weight);
    frag = null; cache.clear();
  }
  function fillSeq(tpl, vals) { let i = 0; return String(tpl).replace(/\{\}/g, () => (i < vals.length ? vals[i++] : '')); }

  function lookup(core) {
    if (exact.has(core)) return exact.get(core);
    for (let i = 0; i < pats.length; i++) {
      const m = core.match(pats[i].re);
      if (m) return fillSeq(pats[i].en, m.slice(1).map(v => (AR.test(v) ? tr(v) : v)));
    }
    return null;
  }
  function fragments() {
    if (frag) return frag;
    frag = [...exact.entries()].filter(([k]) => k.length >= 7 || /[\s:]/.test(k) || SAFE_WORDS.indexOf(k) >= 0)
      .sort((a, b) => b[0].length - a[0].length)
      .map(([k, e]) => ({ k, e, re: new RegExp('(?<![' + AR_G + '])' + escRe(k) + '(?![' + AR_G + '])', 'g') }));
    return frag;
  }
  // نص مركّب من أجزاء معروفة (مثل «القاعة: D012» أو جمل التقارير): استبدال جزئي للعبارات المعروفة
  function fallback(core) {
    let out = core, changed = false;
    const fr = fragments();
    for (let i = 0; i < fr.length; i++) {
      if (out.indexOf(fr[i].k) < 0) continue;
      const next = out.replace(fr[i].re, () => fr[i].e);
      if (next !== out) { out = next; changed = true; }
    }
    for (let i = 0; i < pats.length; i++) {
      if (pats[i].weight < 7) continue;
      pats[i].reFrag.lastIndex = 0;
      const next = out.replace(pats[i].reFrag, (...a) => fillSeq(pats[i].en, a.slice(1, 1 + (pats[i].en.split('{}').length - 1))));
      if (next !== out) { out = next; changed = true; }
    }
    if (!changed) return null;
    return out.replace(/،/g, ',').replace(/؛/g, ';').replace(/؟/g, '?');
  }
  /** ترجمة قسرية (بغض النظر عن اللغة الحالية). */
  function tr(s) {
    if (s == null) return s;
    s = String(s);
    if (!AR.test(s)) return s;
    if (cache.has(s)) return cache.get(s);
    const m = s.match(/^(\s*)([\s\S]*?)(\s*)$/);
    const core = norm(m[2]);
    let out = lookup(core);
    if (out == null) out = fallback(core);
    const res = out == null ? s : m[1] + out + m[3];
    if (cache.size > 6000) cache.clear();
    cache.set(s, res);
    return res;
  }
  /** ترجمة تتبع اللغة الحالية. */
  function t(s) { return lang === 'en' ? tr(s) : s; }
  /** قالب بـ {}: f('من {} إلى {}', a, b) */
  function f(key, ...vals) {
    const k = norm(key);
    return fillSeq(lang === 'en' && tmpl.has(k) ? tmpl.get(k) : key, vals);
  }
  /** ترجمة كل النصوص داخل بنية بسيطة (كائنات/مصفوفات) — لنموذج التقرير. */
  function deep(x) {
    if (lang !== 'en') return x;
    // مفاتيح تحمل بيانات أدخلها المستخدم (أسماء مقررات وأشخاص وقاعات ونصوص حرّة) فلا تُترجم
    const KEEP = { courseName: 1, name: 1, generatedBy: 1, detail: 1, teacherReason: 1, message: 1, hall: 1, courses: 1, issuer: 1, chair: 1, deputy: 1, other: 1, studentName: 1, studentId: 1, place: 1, details: 1 };
    const go = (v, k) => {
      if (k && KEEP[k]) return v;
      if (typeof v === 'string') return tr(v);
      if (Array.isArray(v)) return v.map(e => go(e));
      if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) { const o = {}; Object.keys(v).forEach(kk => { o[kk] = go(v[kk], kk); }); return o; }
      return v;
    };
    return go(x);
  }
  /** ترجمة نصوص سلسلة HTML جاهزة (بين الوسوم + alt/title/data-title) — لقالب التقرير. */
  const unesc = v => v.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  const escH = v => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function html(str) {
    if (lang !== 'en' || !AR.test(str)) return str;
    return String(str)
      .replace(/>([^<>]*)</g, (m, txt) => (AR.test(txt) ? '>' + escH(tr(unesc(txt))) + '<' : m))
      .replace(/\b(alt|title|data-title|aria-label|placeholder)="([^"]*)"/g, (m, a, v) => (AR.test(v) ? a + '="' + escH(tr(unesc(v))) + '"' : m));
  }
  /** وسم لغة Intl حسب اللغة الحالية (ar-OM… ← en-GB…). */
  function intl(tag) { return lang === 'en' ? String(tag).replace(/^ar(-[A-Z]{2})?/, 'en-GB') : tag; }

  // ---------------------------------------------------------------- الاتجاه
  function applyDir() {
    const d = root.document; if (!d) return;
    const h = d.documentElement;
    h.setAttribute('lang', lang); h.setAttribute('dir', lang === 'en' ? 'ltr' : 'rtl');
    h.classList.toggle('lang-en', lang === 'en');
  }

  // ---------------------------------------------------------------- ترجمة DOM
  const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
  const SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, NOSCRIPT: 1 };
  const origText = new WeakMap(), lastText = new WeakMap(), attrState = new WeakMap();
  let obs = null;

  function okParent(n) {
    const p = n.parentNode;
    if (!p || p.nodeType !== 1) return true;
    if (SKIP[p.tagName]) return false;
    return !(p.closest && p.closest('[data-no-i18n]'));
  }
  function xText(n) {
    const cur = n.data;
    if (lang === 'en') {
      if (lastText.get(n) === cur) return;
      if (!AR.test(cur)) return;
      const out = tr(cur);
      if (out !== cur) { origText.set(n, cur); lastText.set(n, out); n.data = out; }
    } else if (origText.has(n)) {
      if (lastText.get(n) === cur) n.data = origText.get(n);
      origText.delete(n); lastText.delete(n);
    }
  }
  function xAttr(el, a) {
    if (!el.getAttribute) return;
    const v = el.getAttribute(a);
    if (v == null) return;
    let st = attrState.get(el); if (!st) { st = {}; attrState.set(el, st); }
    const s = st[a];
    if (lang === 'en') {
      if (s && s.last === v) return;
      if (!AR.test(v)) return;
      const out = tr(v);
      if (out !== v) { st[a] = { orig: v, last: out }; el.setAttribute(a, out); }
    } else if (s) {
      if (s.last === v) el.setAttribute(a, s.orig);
      delete st[a];
    }
  }
  function xEl(el) {
    for (let i = 0; i < ATTRS.length; i++) xAttr(el, ATTRS[i]);
    if (el.tagName === 'INPUT' && /^(button|submit|reset)$/i.test(el.type || '')) xAttr(el, 'value');
  }
  function walk(rootNode) {
    const d = root.document; if (!d || !rootNode) return;
    if (rootNode.nodeType === 3) { if (okParent(rootNode)) xText(rootNode); return; }
    if (rootNode.nodeType !== 1 && rootNode.nodeType !== 9) return;
    const start = rootNode.nodeType === 9 ? rootNode.documentElement : rootNode;
    if (start.closest && start.closest('[data-no-i18n]')) return;
    if (SKIP[start.tagName]) { if (start.tagName === 'TEXTAREA') xEl(start); return; }
    xEl(start);
    const w = d.createTreeWalker(start, 1 | 4, { acceptNode: n => { if (n.nodeType !== 1) return 1; if (n.tagName === 'TEXTAREA') xEl(n); return (SKIP[n.tagName] || n.hasAttribute('data-no-i18n')) ? 2 : 1; } });
    let n;
    while ((n = w.nextNode())) { if (n.nodeType === 3) xText(n); else xEl(n); }
  }
  function onMutations(recs) {
    for (let i = 0; i < recs.length; i++) {
      const r = recs[i];
      if (r.type === 'childList') {
        r.addedNodes.forEach(nd => { if (nd.nodeType === 3) { if (okParent(nd)) xText(nd); } else if (nd.nodeType === 1) walk(nd); });
      } else if (r.type === 'characterData') { if (okParent(r.target)) xText(r.target); }
      else if (r.type === 'attributes') xAttr(r.target, r.attributeName);
    }
  }
  function startObserver() {
    const d = root.document;
    if (obs || !d || typeof root.MutationObserver !== 'function') return;
    obs = new root.MutationObserver(onMutations);
    obs.observe(d.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS.concat(['value']) });
  }

  // ---------------------------------------------------------------- الزر والتبديل
  const listeners = [];
  function refreshToggles() {
    const d = root.document; if (!d) return;
    d.querySelectorAll('[data-lang-toggle]').forEach(b => {
      const next = lang === 'en' ? 'AR' : 'EN';
      if (b.textContent !== next) b.textContent = next;
      const label = lang === 'en' ? 'العربية' : 'English';
      b.setAttribute('title', label); b.setAttribute('aria-label', label);
      attrState.delete(b);
    });
  }
  function setLang(l) {
    l = l === 'en' ? 'en' : 'ar';
    if (l === lang) { refreshToggles(); return; }
    lang = l;
    try { root.localStorage.setItem(STORE_KEY, l); } catch (e) { /* تجاهل */ }
    applyDir();
    if (root.document) walk(root.document);
    refreshToggles();
    listeners.slice().forEach(fn => { try { fn(lang); } catch (e) { /* لا يوقف التبديل */ } });
  }
  function toggle() { setLang(lang === 'en' ? 'ar' : 'en'); }
  function onChange(fn) { if (typeof fn === 'function') listeners.push(fn); }

  // ---------------------------------------------------------------- التشغيل
  if (root.UTASI18N_EN) load(root.UTASI18N_EN);
  if (root.document) {
    applyDir();
    startObserver();
    const ready = () => {
      if (lang === 'en') walk(root.document);
      refreshToggles();
      root.document.addEventListener('click', ev => { const b = ev.target && ev.target.closest && ev.target.closest('[data-lang-toggle]'); if (b) { ev.preventDefault(); toggle(); } });
    };
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', ready); else ready();
    // نوافذ المتصفح الأصلية
    ['alert', 'confirm', 'prompt'].forEach(name => {
      const orig = root[name]; if (typeof orig !== 'function') return;
      root[name] = function (msg, def) { return orig.call(root, t(msg == null ? '' : msg), def); };
    });
  }

  Object.assign(I, { load, t, tr, f, deep, html, intl, lang: () => lang, dir: () => (lang === 'en' ? 'ltr' : 'rtl'), setLang, toggle, onChange, walk, refreshToggles });
  return I;
});
