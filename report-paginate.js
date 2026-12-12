/* =============================================================================
 *  report-paginate.js — ترقيم صفحات التقرير بصفحات A4 حقيقية (قياس فعلي في المتصفح)
 *
 *  لماذا؟ الاعتماد على تقسيم المتصفح للصفحات (thead/tfoot و @page) يعطي نتائج مختلفة بين Chrome وSafari
 *  (ظهور التقرير صفحة واحدة طويلة). هنا نبني الصفحات بأنفسنا: كل صفحة عنصر .page بمقاس A4 ثابت،
 *  وتُوزَّع كتل التقرير عليها بالقياس. الناتج واحد في المعاينة والطباعة وزر «تنزيل PDF».
 *
 *  تعمل هذه الوحدة من الصفحة الأم على مستند الـ iframe (CSP يمنع النصوص المضمّنة داخل الـ iframe).
 *
 *  عقد المستند المُدخَل (يبنيه report-html.js):
 *    #src          حاوية الكتل (أبناؤها المباشرون هم كتل التقرير بالترتيب)
 *    #tplHead      ترويسة الصفحة (تتكرر في كل صفحة)
 *    #tplFoot      تذييل الصفحة (يتكرر؛ العنصر .pn يُملأ بـ «صفحة س من ص»)
 *    #pages        حاوية الصفحات الناتجة
 *  كل كتلة:
 *    افتراضيًا لا تُجزَّأ (تنتقل كاملة للصفحة التالية إن لم تتسع).
 *    data-split="<selector>"  حاوية وحدات قابلة للتجزئة داخل الكتلة (tbody أو ul أو .charts)
 *    data-min="N"             أقل عدد وحدات يبقى مع العنوان قبل الفاصل (افتراضي 2)
 *    data-title="..."         عنوان يُكتب في أعلى الجزء التابع «(تابع) ...»
 *    الوحدة التي لها data-kwn لا تُفصل عن الوحدة التي بعدها (صف قبل صف الإجمالي)
 *    العناصر التي لها data-head (العنوان/الملاحظة) لا تتكرر في الجزء التابع
 * ========================================================================== */
(function (root) {
  'use strict';
  const P = {};

  function overflows(body) { return body.scrollHeight - body.clientHeight > 1; }

  /** ينتظر تحميل خطوط المستند قبل القياس (القياس بخط بديل يعطي ترقيمًا خاطئًا). */
  P.fontsReady = async function (doc) {
    try {
      if (!doc.fonts) return;
      const faces = ['300', '400', '500', '700'].map(w => doc.fonts.load(`${w} 10pt DINNextArabic`, 'عArial0'));
      await Promise.race([Promise.all(faces).catch(() => {}), new Promise(r => setTimeout(r, 4000))]);
      await Promise.race([doc.fonts.ready, new Promise(r => setTimeout(r, 2000))]);
    } catch (e) { /* القياس بخط بديل أفضل من التعطّل */ }
  };

  P.paginate = function (doc) {
    const src = doc.getElementById('src');
    const host = doc.getElementById('pages');
    const tplHead = doc.getElementById('tplHead');
    const tplFoot = doc.getElementById('tplFoot');
    if (!src || !host) throw new Error('بنية مستند التقرير غير صالحة');
    const blocks = Array.from(src.children);
    host.innerHTML = '';

    const pages = [];
    function newPage() {
      const page = doc.createElement('div'); page.className = 'page';
      const head = doc.createElement('div'); head.className = 'page-head'; head.innerHTML = tplHead ? tplHead.innerHTML : '';
      const body = doc.createElement('div'); body.className = 'page-body';
      const foot = doc.createElement('div'); foot.className = 'page-foot'; foot.innerHTML = tplFoot ? tplFoot.innerHTML : '';
      page.appendChild(head); page.appendChild(body); page.appendChild(foot);
      host.appendChild(page); pages.push({ page, body });
      return pages[pages.length - 1];
    }
    let cur = newPage();
    const isEmpty = () => cur.body.childElementCount === 0;
    const goNext = () => { cur = newPage(); };

    /** هيكل الجزء التابع: نسخة من قالب الكتلة بلا العناوين وبلا الوحدات، مع سطر «(تابع)». */
    function makeContinuation(tpl, unitsSel) {
      const shell = tpl.cloneNode(true);
      shell.querySelectorAll('[data-head]').forEach(el => el.remove());
      const holder = shell.querySelector(unitsSel);
      shell.classList.add('cont');
      const cap = doc.createElement('div'); cap.className = 'cont-cap';
      cap.textContent = '(تابع) ' + (tpl.getAttribute('data-title') || '');
      shell.insertBefore(cap, shell.firstChild);
      return { shell, holder };
    }

    function placeSplittable(block) {
      const unitsSel = block.getAttribute('data-split');
      const minUnits = Math.max(1, Number(block.getAttribute('data-min')) || 2);
      const holder0 = block.querySelector(unitsSel);
      const units = Array.from(holder0.children);
      while (holder0.firstChild) holder0.removeChild(holder0.firstChild);
      const tpl = block.cloneNode(true);            // قالب نظيف (بلا وحدات) للأجزاء التابعة

      let shell = block, holder = holder0;
      cur.body.appendChild(shell);
      let startedOnFreshPage = cur.body.firstElementChild === shell;
      let placed = 0, i = 0;
      while (i < units.length) {
        holder.appendChild(units[i]);
        if (!overflows(cur.body)) { i++; placed++; continue; }
        // الوحدة i لم تتسع
        const start = i - placed;                    // أول وحدة في الجزء الحالي
        const needed = Math.min(minUnits, units.length - start);
        if (placed < needed) {
          if (!startedOnFreshPage) {
            // العنوان + الحد الأدنى من الوحدات لا يتسعان هنا ← الكتلة كلها إلى صفحة جديدة، ثم أعد المحاولة من أول وحدة
            for (let k = start; k <= i; k++) if (units[k].parentNode) units[k].parentNode.removeChild(units[k]);
            cur.body.removeChild(shell);
            goNext();
            cur.body.appendChild(shell);
            i = start; placed = 0; startedOnFreshPage = true;
            continue;
          }
          // صفحة جديدة أصلًا والوحدة وحدها أطول من الصفحة: نقبلها كما هي (لا حلقة لا نهائية)
          i++; placed++;
          continue;
        }
        // الفاصل الطبيعي: أزل الوحدة التي لم تتسع، وارجع للخلف إن كانت مرتبطة بما بعدها (data-kwn)
        holder.removeChild(units[i]);
        let cut = i;
        while (cut > start + 1 && units[cut - 1].hasAttribute('data-kwn')) { holder.removeChild(units[cut - 1]); cut--; }
        goNext();
        const cont = makeContinuation(tpl, unitsSel);
        cur.body.appendChild(cont.shell);
        shell = cont.shell; holder = cont.holder; placed = 0; i = cut; startedOnFreshPage = true;
      }
    }

    function placeWhole(block) {
      cur.body.appendChild(block);
      if (overflows(cur.body) && !isOnlyChild(block)) {
        cur.body.removeChild(block);
        goNext();
        cur.body.appendChild(block);
      }
    }
    const isOnlyChild = b => b.parentNode.childElementCount === 1;

    blocks.forEach(block => {
      if (block.getAttribute('data-split')) placeSplittable(block);
      else placeWhole(block);
    });

    // أزل صفحة أخيرة فارغة إن نتجت
    while (pages.length > 1 && pages[pages.length - 1].body.childElementCount === 0) { host.removeChild(pages.pop().page); }

    const total = pages.length;
    pages.forEach((p, i) => {
      const pn = p.page.querySelector('.pn');
      if (pn) pn.innerHTML = `صفحة <span class="ltr">${i + 1}</span> من <span class="ltr">${total}</span>`;
    });
    src.remove();
    if (tplHead) tplHead.remove();
    if (tplFoot) tplFoot.remove();
    return { pages: total, elements: pages.map(p => p.page) };
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = P;
  else root.UTASReportPaginate = P;
})(typeof window !== 'undefined' ? window : globalThis);
