/* دليل الاستخدام: يظهر في أول فتح للقارئ (ومرة واحدة لمن استعمله من قبل)، ومن «قائمة الأدوات» متى شاء
   القارئ. يجري على صفحة واحدة ثابتة لكل المستخدمين (الصفحة ٣ برواية حفص)، مرسومة بالمحرّك نفسه، فيجرّب
   المستخدم الإيماءة الحقيقية: تُعتَّم الشاشة إلا العنصر المقصود، وبطاقة تشرحه، والخطوة تتقدم حين يفعلها
   (أو بـ«التالي»). «تخطي» في الأعلى يصير «حسنًا» في الخطوة الأخيرة. ما يُفتح للمشاهدة (الروايات، مسطرة
   الصفحات، القائمة) يُرى ولا يُختار منه شيء داخل الدليل.

   لا أثر للدليل في بيانات المستخدم: الرواية والتجويد والعرض الشاقولي وعلامة التوقف والتسميع تُعاد كما كانت،
   ويعود إلى الصفحة التي كان فيها. والصفحة ثابتة طوال الدليل: يُطفأ التجويد والعرض الشاقولي فيه، والسحب لا
   يقلّب، وإن انتقل القارئ إلى غيرها (انتقال متأخر عند الإقلاع مثلًا) أعادها الدليل إليها. والتجربة تُعرف من الصفحة نفسها (تحديد الآية، القائمة العائمة، فقاعة المعنى…) بمراقب واحد،
   فلا يحتاج أي جزء من القارئ أن يعرف الدليل. */
import { hideTools, showToolsFor } from "./mushaf.mjs";
import { setTajweed } from "./qcf-palettes.mjs";
import { isScrollView, setScrollView } from "./scroll-view.mjs";
import { reading } from "./reader-state.mjs";
import { clearVerseSelection, closeGharibPop, closeMenu, go } from "./reading-tools.mjs";
import { endRecite, reciteOn } from "./recite.mjs";
import { riwaya, setRiwaya } from "./riwaya.mjs";
import { setStopMark, stopMark } from "./stop-mark.mjs";
import { storageGet, storageSet } from "./storage.mjs";
import { ar } from "./util.mjs";

/* v3: يظهر مرة أخرى للجميع بعد إصلاح بقائه على صفحته (#262) وعودته إلى سورة المستخدم (#263). */
const DONE = "zad:guide-v3", RESTORE = "zad:guide-restore";
const PAGE = 3;
const P = () => document.querySelector(`.page[data-page="${PAGE}"]`);
const closeAll = () => { closeGharibPop(); closeMenu(); document.querySelector(".ps-sheet")?._close?.(); clearVerseSelection(); };

/* الخطوات. target: العنصر المضاء (أو مجموعة عناصر)؛ done: هل فعلها المستخدم؛ after: ما يُغلق بعدها. */
const STEPS = [
  { title: "اضغط على أي كلمة غير ملوّنة بالذهبي", text: "سيتم تحديد الآية كاملةً، وتظهر لك أدوات القراءة: التفسير، والاستماع، والعلامة.",
    target: () => ayahParts("2:9"), done: () => !!P()?.querySelector('[data-ayah="2:9"].selected') },
  { title: "اضغط مطوّلًا على أي كلمة", text: "اضغط مطوّلًا على أي كلمة، فتظهر لك قائمة الآية والكلمة: الاستماع والتفسير والمشاركة للآية، والمعنى والتظليل والتعليق للكلمة.",
    target: () => wordByText("2:10", "قلوبهم"), done: () => !!document.querySelector(".ayah-menu.show"), after: () => closeMenu() },
  { title: "معاني الكلمات", text: "الكلمات الملوّنة بالذهبي هي الكلمات ذات المعاني المشروحة وفق كتاب «السراج في بيان غريب القرآن»، وضغطة واحدة تعرض لك المعنى.",
    target: () => P()?.querySelector(".word.gharib"), done: () => !!document.querySelector(".gh-pop"), after: () => closeGharibPop(), skip: () => !P()?.querySelector(".word.gharib") },
  { title: "علامة التوقف", text: "اضغط على رقم الآية لتضع عندها علامة التوقف، ويمكنك العودة إليها من تبويب «الانتقال إلى» الموجود في الفهرس.",
    target: () => P()?.querySelector('.word.end[data-ayah="2:8"]'), done: () => !!P()?.querySelector(".stop-mark") },
  { title: "التسميع", text: "اضغط على رمز العين بجانب رقم الصفحة لحجب الآيات والمساعدة على التسميع. الضغط على مكان الآية يُظهرها، والضغط عليها مرة أخرى يحجبها مجددًا.",
    target: () => P()?.querySelector(".rc-eye"), done: () => reciteOn(), after: () => endRecite() },
  { title: "الروايات", text: "اضغط هنا لتختار الرواية: حفص أو ورش أو قالون أو غيرها. والاختلاف في كل الروايات هو اختلاف عن رواية حفص، مميّز بلون معيّن، والضغط عليه يفتح بطاقة الاختلاف.",
    target: () => P()?.querySelector(".riwaya-btn"), done: () => !!document.querySelector(".riwaya-sheet"), view: true, after: () => document.querySelector(".riwaya-sheet")?._close?.() },
  { title: "الانتقال إلى صفحة", text: "اضغط على رقم الصفحة لتنتقل إلى أي صفحة أو جزء بسرعة وسهولة.",
    target: () => P()?.querySelector(".page-no"), done: () => !!document.querySelector(".ps-sheet"), view: true, after: () => document.querySelector(".ps-sheet")?._close?.() },
  { title: "قائمة الأدوات", text: "اضغط على زر القائمة لترى بقية الأدوات: جلسة التحفيظ، والعرض الشاقولي، والقراءة التلقائية، والتجويد، والمعاني، والوضع الليلي، ودليل الاستخدام.",
    target: () => document.getElementById("readerMenuBtn"), tools: true, done: () => !!document.querySelector(".reader-menu:not([hidden])"), view: true,
    after: () => document.getElementById("readerMenu")?._close?.() },
];

/* كلمة من آية بنصها الإملائي (دون تشكيل)، لا بموضعها: «قلوبهم» في الآية العاشرة. */
function wordByText(key, plain) {
  const strip = t => (t || "").replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, "").replace(/[أإآٱ]/g, "ا");
  const ws = [...(P()?.querySelectorAll(`.word[data-ayah="${key}"]:not(.end)`) || [])];
  return ws.find(w => strip(w.dataset.text || w.getAttribute("aria-label") || w.textContent).includes(plain)) || ws.find(w => !w.classList.contains("gharib"));
}
function ayahParts(key) { return [...(P()?.querySelectorAll(`[data-ayah="${key}"]`) || [])]; }
function rectOf(t) {
  const els = (Array.isArray(t) ? t : [t]).filter(Boolean);
  let r = null;
  for (const e of els) { const b = e.getBoundingClientRect(); if (!b.width) continue; r = r ? { left: Math.min(r.left, b.left), top: Math.min(r.top, b.top), right: Math.max(r.right, b.right), bottom: Math.max(r.bottom, b.bottom) } : { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; }
  return r;
}

let g = null;   // {i, el, obs, saved, timer}

function layout() {
  if (!g) return;
  /* الصفحة ثابتة: إن انتقل شيء إلى غيرها (انتقال متأخر عند فتح رابط، أو تمرير)، يعود الدليل إليها،
     إلا ومسطرة الصفحات مفتوحة للمشاهدة. */
  if (reading.currentPage !== PAGE && !document.querySelector(".ps-sheet") && !g.returning) {
    /* هذه الصفحة هي التي أرادها القارئ (فتح سورة أو رابطًا والدليل قائم): إليها يعود بعد الدليل. */
    g.saved.page = reading.currentPage;
    g.returning = true;
    go(PAGE).finally(() => { if (g) { g.returning = false; requestAnimationFrame(layout); } });
    return;
  }
  const s = STEPS[g.i], t = s.target(), r = rectOf(t);
  const pad = 8, el = g.el;
  if (!r) return;
  const hole = { l: Math.max(4, r.left - pad), t: Math.max(4, r.top - pad), r: Math.min(innerWidth - 4, r.right + pad), b: Math.min(innerHeight - 4, r.bottom + pad) };
  /* أربعة حواجز حول الفتحة تمنع اللمس إلا على العنصر المقصود، والفتحة نفسها ظلّها يعتّم ما حولها. */
  const [top, right, bottom, left] = el.querySelectorAll(".gd-block");
  Object.assign(top.style, { left: "0", top: "0", width: "100%", height: hole.t + "px" });
  Object.assign(bottom.style, { left: "0", top: hole.b + "px", width: "100%", height: Math.max(0, innerHeight - hole.b) + "px" });
  Object.assign(left.style, { left: "0", top: hole.t + "px", width: hole.l + "px", height: hole.b - hole.t + "px" });
  Object.assign(right.style, { left: hole.r + "px", top: hole.t + "px", width: Math.max(0, innerWidth - hole.r) + "px", height: hole.b - hole.t + "px" });
  Object.assign(el.querySelector(".gd-hole").style, { left: hole.l + "px", top: hole.t + "px", width: hole.r - hole.l + "px", height: hole.b - hole.t + "px" });
  const pulse = el.querySelector(".gd-pulse");
  pulse.hidden = !s.done;
  Object.assign(pulse.style, { left: (Array.isArray(t) ? r.right - 22 : (r.left + r.right) / 2) + "px", top: (r.top + r.bottom) / 2 + "px" });
  /* البطاقة في الجهة الأوسع: تحت الفتحة أو فوقها. */
  const card = el.querySelector(".gd-card"), below = innerHeight - hole.b > hole.t;
  card.classList.toggle("below", below);
  card.style.top = below ? hole.b + 14 + "px" : "";
  card.style.bottom = below ? "" : innerHeight - hole.t + 14 + "px";
}

function render() {
  const s = STEPS[g.i], last = g.i === STEPS.length - 1, el = g.el;
  el.querySelector(".gd-count").textContent = `${ar(g.i + 1)} من ${ar(STEPS.length)}`;
  el.querySelector(".gd-dots").innerHTML = STEPS.map((_, i) => `<i class="${i === g.i ? "on" : i < g.i ? "done" : ""}"></i>`).join("");
  el.querySelector("h3").textContent = s.title;
  el.querySelector("p").textContent = s.text;
  el.querySelector(".gd-try").hidden = !s.done;
  el.querySelector(".gd-next").textContent = last ? "ابدأ القراءة" : "التالي";
  const skip = el.querySelector(".gd-skip");
  skip.textContent = last ? "حسنًا" : "تخطي";
  el.querySelector(".gd-card").classList.remove("in");
  if (s.tools) { document.body.classList.remove("hidden-tools"); showToolsFor(600000); } else hideTools();
  requestAnimationFrame(() => { layout(); requestAnimationFrame(() => el.querySelector(".gd-card").classList.add("in")); });
}

function goto(i) {
  STEPS[g.i]?.after?.();
  let n = i;
  while (n < STEPS.length && STEPS[n].skip?.()) n++;
  if (n >= STEPS.length) { finish(); return; }
  g.i = n; g.doneAt = 0;
  render();
}

/* تجربة الخطوة: نتيجتها تبقى لحظة ليراها، ثم الخطوة التالية. */
function check() {
  if (!g || g.doneAt) return;
  const s = STEPS[g.i];
  if (s.done?.()) {
    g.doneAt = Date.now();
    g.el.querySelector(".gd-card").classList.add("ok");
    /* ما يُفتح للمشاهدة (بطاقة الروايات، مسطرة الصفحات، القائمة) يبقى أطول ليُقرأ؛ والاختيار فيه معطّل في الدليل. */
    setTimeout(() => { if (g) { g.el.querySelector(".gd-card").classList.remove("ok"); goto(g.i + 1); } }, s.view ? 3200 : 1300);
  }
}

async function finish() {
  if (!g) return;
  const { saved, el, obs } = g;
  STEPS[g.i]?.after?.();
  obs.disconnect(); removeEventListener("resize", layout); clearInterval(g.timer);
  el.classList.remove("in"); setTimeout(() => el.remove(), 260);
  document.documentElement.classList.remove("guide-on");
  g = null;
  storageSet(DONE, "1");
  closeAll(); hideTools();
  if (reciteOn() && !saved.recite) endRecite();
  setStopMark(saved.stop);
  if (saved.tajweed) setTajweed(true);
  if (saved.scroll) setScrollView(true, { remember: false });
  if (saved.riwaya !== riwaya()) await setRiwaya(saved.riwaya);
  try { localStorage.removeItem(RESTORE); } catch {}
  if (saved.page !== PAGE) await go(saved.page);
}

/** يفتح الدليل (من «قائمة الأدوات» أو في أول فتح). */
export async function openGuide() {
  if (g) return;
  const saved = { page: reading.currentPage, riwaya: riwaya(), stop: stopMark(), recite: reciteOn(),
    tajweed: document.documentElement.dataset.tajweed === "on", scroll: isScrollView() };
  try { localStorage.setItem(RESTORE, JSON.stringify(saved)); } catch {}
  if (saved.recite) endRecite();
  if (saved.tajweed) setTajweed(false);
  if (saved.scroll) setScrollView(false, { remember: false });
  if (saved.riwaya !== "hafs") await setRiwaya("hafs");
  await go(PAGE);
  await new Promise(r => { const t = setInterval(() => { if (P()?.dataset.loaded === "1" && P().querySelector(".word.end")) { clearInterval(t); r(); } }, 60); setTimeout(() => { clearInterval(t); r(); }, 6000); });
  await new Promise(r => setTimeout(r, 250));
  const el = document.createElement("div");
  el.className = "guide";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", "دليل الاستخدام");
  el.innerHTML = `<div class="gd-block"></div><div class="gd-block"></div><div class="gd-block"></div><div class="gd-block"></div>
    <div class="gd-hole"></div><i class="gd-pulse"></i>
    <div class="gd-top"><span class="gd-brand">دليل الاستخدام</span><button type="button" class="gd-skip">تخطي</button></div>
    <div class="gd-card"><div class="gd-head"><span class="gd-count"></span><span class="gd-dots"></span></div>
      <h3></h3><p></p>
      <div class="gd-foot"><span class="gd-try">جرّبها الآن</span><button type="button" class="gd-next">التالي</button></div></div>`;
  document.body.appendChild(el);
  document.documentElement.classList.add("guide-on");
  el.querySelector(".gd-skip").onclick = finish;
  el.querySelector(".gd-next").onclick = () => goto(g.i + 1);
  const obs = new MutationObserver(check);
  obs.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-recite"] });
  g = { i: 0, el, obs, saved, doneAt: 0, timer: setInterval(layout, 400) };
  addEventListener("resize", layout);
  requestAnimationFrame(() => el.classList.add("in"));
  render();
}

export function initGuide() {
  document.getElementById("guideBtn")?.addEventListener("click", openGuide);
  /* أُغلق التطبيق في منتصف الدليل: تعود الرواية وعلامة التوقف كما كانتا. */
  try {
    const left = JSON.parse(localStorage.getItem(RESTORE) || "null");
    if (left) {
      localStorage.removeItem(RESTORE);
      setStopMark(left.stop);
      if (left.tajweed) setTajweed(true);
      if (left.riwaya && left.riwaya !== riwaya()) setRiwaya(left.riwaya);
    }
  } catch {}
  /* يبدأ بعد أن يستقر الإقلاع: أول صفحة ظاهرة ثم لحظة هدوء، فلا يسبقه انتقالٌ متأخر إلى الصفحة المطلوبة. */
  if (storageGet(DONE, "") !== "1") {
    let t = 0;
    /* لا يبدأ فوق الصفحة الرئيسية أو الفهرس أو صفحة الاستماع: ينتظر أن يكون القارئ نفسه ظاهرًا. */
    const ready = () => !document.querySelector(".backdrop, .quran-index, .zad-listen");
    const start = () => { clearTimeout(t); t = setTimeout(() => { if (!ready()) { start(); return; } document.removeEventListener("zad:page-changed", start); openGuide(); }, 1200); };
    document.addEventListener("zad:page-changed", start);
    start();
  }
}
