/* «التنزيل للقراءة دون اتصال»: كل شيء يعمل متصلًا، ولا ينزل شيء إلا بموافقة المستخدم.
   حزمة الأساس وبنود اختيارية (data/offline-packs.json، يبنيها scripts/build-offline-packs.mjs)،
   ينزّلها عامل الخدمة (sw.js) ويخبر بحالتها. هنا: حالة الحزم، وصفحة التنزيل، والتنبيه الأول،
   وتبهيت ما لم يُنزَّل حين لا يوجد اتصال وشرح ما يفعله المستخدم.
   يُهيَّأ من offline.js: initOfflinePacks({ sheet, showToast, post }). */

const STATUS_KEY = "zad:packs-status-v1";
const listeners = new Set();
/* لا تُسمّى «status»: يحوّلها التجميع إلى var في أعلى الملف فتصير window.status (نصًّا). */
let env = null, packStatus = null, job = null;
try { packStatus = JSON.parse(localStorage.getItem(STATUS_KEY) || "null"); } catch {}

/* لا رمز فاصل بين رقمين؛ كل رقم في سطره مع ما يوضحه (ملاحظة أيمن). */
/* الأحجام بأرقام لاتينية ووحدة MB (اختيار أيمن)، معزولة الاتجاه (LRI…PDI) لتستقيم داخل الجملة العربية
   ولو كُتبت نصًّا. ما دون 10 MB بكسر واحد. */
const mb = bytes => { const v = bytes / 1048576; return "\u2066" + (v >= 10 ? Math.round(v) : v.toFixed(1)) + " MB\u2069"; };
/* الملفات تُحفظ على الجهاز مضغوطة كما نزلت (sw.js)، فالحجمان واحد في الغالب: سطر واحد.
   وإن اختلفا (متصفح لا يضغط) يُذكر كل منهما. */
const sizesLine = st => {
  const disk = st.disk || st.bytes;
  return Math.abs(disk - st.bytes) <= st.bytes * 0.05
    ? `<span>حجمه ${mb(st.bytes)} ويشغل المساحة نفسها من ذاكرة الجهاز</span>`
    : `<span>تنزيل ${mb(st.bytes)}</span><span>يشغل ${mb(disk)} من ذاكرة الجهاز</span>`;
};
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const STATE = { ready: "منزّل", update: "منزّل، ويوجد تحديث", partial: "منزّل جزئيًا", none: "غير منزّل" };
/* ما يحتاجه كل جزء من التطبيق */
export const BOOK_PACK = { "al-saadi": "saadi", "al-baghawi": "baghawi", "al-qurtubi": "qurtubi" };
const NEED = { base: "هذا الجزء", qiraat: "القراءات العشر", saadi: "تفسير السعدي", baghawi: "تفسير البغوي", qurtubi: "تفسير القرطبي" };

export function initOfflinePacks(e) { env = e; }
export const onPacksChange = fn => (listeners.add(fn), () => listeners.delete(fn));
const changed = () => { for (const fn of listeners) fn(packStatus, job); };

/** رسائل عامل الخدمة: PACKS_STATUS وPACKS_PROGRESS وPACKS_DONE. */
export function packsMessage(d) {
  if (d.type === "PACKS_STATUS") {
    packStatus = { packs: d.packs, at: Date.now() };
    try { localStorage.setItem(STATUS_KEY, JSON.stringify(packStatus)); } catch {}
    /* تنزيل متوقف (أوقفه المستخدم، أو انقطع الاتصال، أو أُغلق التطبيق في أثنائه): يظهر بزر «إكمال». */
    const p = d.pending;
    if (p && !(job && !job.paused)) job = { done: p.done || 0, total: p.total || 1, ids: p.ids, paused: p.reason || "offline" };
    else if (!p && job && job.paused) job = null;
  } else if (d.type === "PACKS_PROGRESS") job = { done: d.done, total: d.total, ids: d.ids, paused: null };
  else if (d.type === "PACKS_DONE") {
    if (d.paused) {
      job = { done: d.done, total: d.total, ids: d.ids, paused: d.paused };
      if (env && d.paused === "offline") env.showToast("توقف التنزيل لانقطاع الاتصال، ويكمل حين يعود");
    } else {
      job = null;
      if (env) env.showToast(d.ok ? "اكتمل التنزيل، وصار ما اخترته يعمل دون اتصال" : "لم يكتمل تنزيل بعض الملفات؛ اضغط «إكمال» حين يستقر الاتصال");
    }
  }
  changed();
}

export const packReady = id => { const st = packStatus && packStatus.packs[id]; return !!st && (st.state === "ready" || st.state === "update"); };
/** دون اتصال ولم تُنزَّل الحزمة: يُبهَت الزر، والضغط عليه يشرح ما يفعله المستخدم. */
export const offlineBlocked = id => !navigator.onLine && !packReady(id);
export function explainBlocked(id) {
  if (!env) return;
  const b = env.sheet("دون اتصال", `<div class="op-explain"><p>${esc(NEED[id] || "هذا الجزء")} غير منزّل على هذا الجهاز، ولا يوجد اتصال بالإنترنت الآن.</p>
    <p>اتصل بالإنترنت ليعمل مباشرة، أو نزّله ليعمل دون اتصال متى شئت.</p>
    <button type="button" class="op-primary">التنزيل للقراءة دون اتصال</button></div>`);
  b.querySelector(".op-primary").onclick = () => { b.remove(); openDownloads(); };
}

/* ---------- صفحة التنزيل ---------- */
/* أزرار الإيقاف والإكمال: أنماطها هنا لا في styles.css (ينقله فريق التنظيم الآن). */
function ensureCtrlStyle() {
  if (document.getElementById("op-ctrl-style")) return;
  const s = document.createElement("style");
  s.id = "op-ctrl-style";
  s.textContent = `.op-prow{display:flex;align-items:center;justify-content:space-between;gap:10px}
.op-ptext{display:flex;flex-direction:column;gap:2px}
.op-why{color:var(--ui-gold,#C59A4A)}
.op-ctrl{display:inline-flex;align-items:center;gap:6px;flex:none;border:1px solid var(--ui-line,rgba(0,0,0,.12));background:var(--ui-surface-2,transparent);color:var(--ui-text,inherit);border-radius:99px;padding:7px 14px;font:inherit;font-size:13px;cursor:pointer}
.op-ctrl svg{width:15px;height:15px;fill:currentColor}
.op-ctrl[data-ctrl="resume"]{background:var(--ui-accent,#0F5C46);border-color:transparent;color:#fff}
.op-progress.paused .op-bar i{background:var(--ui-gold,#C59A4A)}`;
  document.head.appendChild(s);
}
export function openDownloads() {
  if (!env) return;
  ensureCtrlStyle();
  env.post({ type: "PACKS_STATUS" });
  const b = env.sheet("التنزيل للقراءة دون اتصال", `<div class="op-page"><div class="op-intro">عند الاتصال بالإنترنت، يمكنك الوصول إلى كل محتويات قارئ زاد الخير. ولاستخدام القارئ دون اتصال (offline)، يمكنك تنزيل ما يناسب استخدامك:</div><div class="op-body"><div class="op-loading">جارٍ فحص ما على جهازك…</div></div></div>`);
  b.querySelector(".sheet")?.classList.add("op-sheet");
  const body = b.querySelector(".op-body");
  const pick = new Set();
  let seeded = false, lastKey = "";
  const draw = () => {
    if (!b.isConnected) return off();
    if (!packStatus) return;
    const P = packStatus.packs, ids = Object.keys(P);
    if (!seeded) {
      for (const id of ids) if (P[id].state !== "ready" && (!P[id].optional || P[id].chosen)) pick.add(id);
      seeded = true;
    }
    if ([...pick].some(id => P[id].optional) && P.base.state !== "ready") pick.add("base");
    const need = id => (P[id].state === "ready" ? 0 : Math.max(0, P[id].bytes - P[id].haveBytes));
    const total = [...pick].reduce((n, id) => n + need(id), 0);
    const row = id => {
      const st = P[id], on = pick.has(id), lock = id === "base" && [...pick].some(x => P[x].optional && P[x].state !== "ready");
      return `<div class="op-pack${st.state === "ready" ? " done" : ""}" data-id="${id}">
        <label class="op-check"><input type="checkbox" ${on ? "checked" : ""} ${st.state === "ready" || lock ? "disabled" : ""}><span></span></label>
        <div class="op-info"><b>${esc(st.title)}${st.optional ? "" : ' <small>أساسي</small>'}</b><small>${esc(st.items.join("، "))}</small>
          <span class="op-sizes">${sizesLine(st)}</span>
          <span class="op-meta"><span class="op-state s-${st.state}">${STATE[st.state]}</span>${st.state !== "none" ? `<button type="button" class="op-del" data-del="${id}">حذف</button>` : ""}</span></div></div>`;
    };
    const busy = !!job && !job.paused, paused = !!job && !!job.paused;
    const pct = job ? Math.min(100, Math.round((job.done / Math.max(1, job.total)) * 100)) : 0;
    const why = !paused ? "" : job.paused === "user" ? "متوقف مؤقتًا" : "توقف لانقطاع الاتصال، ويكمل وحده حين يعود";
    const ctrl = busy
      ? `<button type="button" class="op-ctrl" data-ctrl="pause" aria-label="إيقاف مؤقت"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>إيقاف مؤقت</button>`
      : `<button type="button" class="op-ctrl" data-ctrl="resume" aria-label="إكمال"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 12 7 18V6z"/></svg>إكمال</button>`;
    /* أثناء التنزيل يصل التقدم أربع مرات في الثانية: إن لم يتغير غير التقدم يُحدَّث الشريط ونصه في
       مكانهما، ولا تُعاد بناء الصفحة (كانت إعادة البناء ترجّ الصفحة مع كل تقدم). */
    const key = JSON.stringify([ids.map(id => [P[id].state, P[id].haveBytes]), [...pick], busy, paused, why, total, job && job.total]);
    const bar = body.querySelector(".op-bar i");
    if (key === lastKey && (!job || bar)) {
      if (job) {
        bar.style.width = pct + "%";
        body.querySelector(".op-pdone").textContent = `نزل ${mb(job.done)} من ${mb(job.total)}`;
        body.querySelector(".op-ppct").textContent = `\u2066${pct}%\u2069`;
      }
      return;
    }
    lastKey = key;
    body.innerHTML = `${row("base")}<div class="op-h">بنود اختيارية</div>${ids.filter(id => P[id].optional).map(row).join("")}
      ${job ? `<div class="op-progress${paused ? " paused" : ""}"><div class="op-bar"><i style="width:${pct}%"></i></div><div class="op-prow"><span class="op-ptext"><span class="op-pdone">نزل ${mb(job.done)} من ${mb(job.total)}</span><span class="op-ppct">\u2066${pct}%\u2069</span>${why ? `<span class="op-why">${why}</span>` : ""}</span>${ctrl}</div></div>` : ""}
      ${paused ? "" : `<button type="button" class="op-primary" ${busy || !total ? "disabled" : ""}>${busy ? "جارٍ التنزيل…" : total ? `تنزيل (${mb(total)})` : "كل ما اخترته منزّل"}</button>`}
      <div class="op-note op-used"></div>
      <div class="op-note">التلاوات منفصلة: تُنزَّل لكل سورة من زر التنزيل في مشغّل التلاوة.${navigator.onLine ? "" : " لا يوجد اتصال الآن؛ يمكن التنزيل حين يعود."}</div>`;
    body.querySelectorAll(".op-pack input").forEach(inp => inp.onchange = () => {
      const id = inp.closest(".op-pack").dataset.id;
      if (inp.checked) pick.add(id); else pick.delete(id);
      draw();
    });
    body.querySelectorAll("[data-del]").forEach(x => x.onclick = async () => {
      const id = x.dataset.del;
      if (!await confirmDelete(id)) return;
      env.post({ type: "PACKS_DELETE", ids: id === "base" ? ids : [id] });
      env.showToast("جارٍ الحذف…");
    });
    /* المساحة التي يشغلها زاد الخير على الجهاز كله (المصحف والتفاسير والتلاوات وغيرها)، ليرى المستخدم أثر التنزيل والحذف. */
    try {
      navigator.storage && navigator.storage.estimate && navigator.storage.estimate().then(e => {
        const u = body.querySelector(".op-used");
        if (u && e && e.usage != null) u.textContent = `يشغل زاد الخير الآن ${mb(e.usage)} من ذاكرة هذا الجهاز مع التلاوات المنزّلة`;
      });
    } catch {}
    const ctl = body.querySelector("[data-ctrl]");
    if (ctl) ctl.onclick = () => {
      if (ctl.dataset.ctrl === "pause") { env.post({ type: "PACKS_PAUSE" }); job = { ...job, paused: "user" }; draw(); return; }
      if (!navigator.onLine) { env.showToast("لا يوجد اتصال الآن"); return; }
      job = { ...job, paused: null };
      env.post({ type: "PACKS_DOWNLOAD", ids: job.ids });
      draw();
    };
    const go = body.querySelector(".op-primary");
    if (go) go.onclick = () => {
      if (!navigator.onLine) { env.showToast("لا يوجد اتصال الآن"); return; }
      const want = [...pick].filter(id => P[id].state !== "ready");
      if (!want.length) return;
      try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch {}
      job = { done: 0, total: 1, ids: want };
      env.post({ type: "PACKS_DOWNLOAD", ids: want });
      draw();
    };
  };
  /* تأكيد الحذف بنافذة زاد الخير لا بنافذة النظام. */
  const confirmDelete = id => new Promise(resolve => {
    const msg = id === "base" ? "سيُحذف كل ما نزّلته للقراءة دون اتصال، ومعه البنود الاختيارية. يبقى كل شيء يعمل متصلًا بالإنترنت." : `سيُحذف ${NEED[id]} من هذا الجهاز، ويبقى يعمل متصلًا بالإنترنت.`;
    const c = env.sheet("حذف من الجهاز", `<div class="op-explain"><p>${esc(msg)}</p><div class="op-actions"><button type="button" class="op-danger">حذف</button><button type="button" class="op-cancel">إلغاء</button></div></div>`);
    const done = v => { c.remove(); resolve(v); };
    c.querySelector(".op-danger").onclick = () => done(true);
    c.querySelector(".op-cancel").onclick = () => done(false);
    c.addEventListener("click", e => { if (e.target === c) done(false); });
  });
  const off = onPacksChange(draw);
  draw();
}

/* ---------- التنبيه: كلما فُتح المصحف متصلًا ولم يُنزَّل الأساس (مرة في كل فتح للصفحة) ---------- */
let noticeShown = false;
export function maybeFirstNotice() {
  if (!env || noticeShown || !navigator.onLine) return;
  if (location.pathname.startsWith("/quran-listen")) return;   // صفحات الاستماع لا تحتاجه
  if (packReady("base")) return;
  noticeShown = true;
  const bar = document.createElement("div");
  bar.className = "op-notice";
  bar.setAttribute("role", "status");
  bar.innerHTML = `<span>تقرأ الآن متصلًا بالإنترنت. للقراءة دون اتصال اختر ما تنزّله.</span><button type="button" class="op-notice-go">التنزيل</button><button type="button" class="op-notice-x" aria-label="إغلاق">×</button>`;
  bar.querySelector(".op-notice-go").onclick = () => { bar.remove(); openDownloads(); };
  bar.querySelector(".op-notice-x").onclick = () => bar.remove();
  document.body.appendChild(bar);
}
