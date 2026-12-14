/* العرض الشاقولي: الصفحات متتابعة من أعلى إلى أسفل، تمرّ بالتمرير كما في «مصحف المدينة»، بدل التقليب
   الأفقي. يُفعَّل من مفتاحه في «قائمة المصحف» ويُحفظ (zad:view = "scroll")، ويعمل في كل الروايات.

   الهندسة: لا يُعاد بناء القارئ. الصفحات نفسها (.page في #track) ورسمها وملاءمتها وطبقاتها كما هي، ويتغير
   ثلاثة أشياء فقط:
   - التخطيط (styles.css، html[data-view="scroll"]): #track عمود يُمرَّر، وارتفاع كل صفحة ثابت يُحسب من
     عرض عمود المصحف (sizePages)، فتتسع الكلمات للعرض كله، وتتساوى الصفحات
     فيُعرف موضع أي صفحة بالحساب، ولا يقفز التمرير حين تُفرَّغ صفحة بعيدة.
   - الموضع: showPage(p) يمرّر إليها بدل تحريك المسار أفقيًا (updatePage في reading-tools.mjs).
   - الصفحة الحالية: يعرفها التمرير نفسه (الصفحة التي تحت ثلث الشاشة الأعلى)، فيُبلَّغ القارئ عبر
     onPage ليحفظ الموضع ويحدّث العلامة كما يفعل التقليب، ويُرسم ما يقترب من الشاشة ويُفرَّغ ما يبتعد.
   الإيماءات (اللمس والضغط المطوّل) كما هي، والسحب الأفقي لا يقلّب في هذا العرض (bindPageSwipe). */
import { ensurePage, prefetchAround, trimPageDom } from "./mushaf.mjs";
import { loadedPages } from "./page-layers.mjs";
import { fitPage } from "./page-fit.mjs";
import { TOTAL_PAGES } from "./quran-structure.mjs";
import { track } from "./reader-dom.mjs";
import { reading } from "./reader-state.mjs";
import { storageGet, storageSet } from "./storage.mjs";

const KEY = "zad:view";
const READ_AT = .35;   // الصفحة الحالية هي التي تحت هذا الجزء من ارتفاع الشاشة
let hooks = { onPage() {} };
let raf = 0, settling = 0, recheck = 0;

export const isScrollView = () => document.documentElement.dataset.view === "scroll";

/* ارتفاع الصفحة بالبكسل الصحيح: عرض عمود المصحف (min(99.2vw,780px) في .mushaf) × ١٫٤٢ يتسع لخمسة عشر سطرًا
   بالعرض كله، ثم ٨٩ للرأس والتذييل. يُحسب هنا عددًا صحيحًا (--vpage-core) لأن كسر البكسل يتراكم على
   ستمئة صفحة فيبتعد موضع الصفحة عن حسابه. حافتا الشاشة الآمنتان تضيفهما CSS. */
const SHAPE = 1.42, CHROME_PX = 89;
function sizePages() {
  const w = Math.min(innerWidth * .992, 780);
  track.style.setProperty("--vpage-core", Math.round(w * SHAPE + CHROME_PX) + "px");
}
const pageHeight = () => track.querySelector(".page")?.offsetHeight || innerHeight;
const pageAt = y => Math.max(1, Math.min(TOTAL_PAGES, Math.floor(y / pageHeight()) + 1));

/** يُظهر الصفحة p: يمرّر إليها (بسلاسة للصفحة المجاورة، وفورًا للقفزة). */
export function showPage(p, animate = true) {
  const top = (p - 1) * pageHeight();
  const near = Math.abs(track.scrollTop - top) <= pageHeight() * 1.5;
  /* تمريرٌ يطلبه القارئ نفسه: لا تُحسب الصفحات التي يمرّ بها في الطريق صفحاتٍ مقروءة. */
  settling = performance.now() + (animate && near ? 700 : 120);
  track.scrollTo({ top, behavior: animate && near ? "smooth" : "auto" });
}

/* بعد كل تمرير: تُرسم الصفحات الظاهرة وجاراتها، وتُبلَّغ الصفحة الحالية إن تغيّرت. */
function onScroll() {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => {
    if (!isScrollView()) return;
    const top = track.scrollTop, h = track.clientHeight;
    const first = pageAt(top), last = pageAt(top + h - 1);
    for (let p = Math.max(1, first - 1); p <= Math.min(TOTAL_PAGES, last + 1); p++) ensurePage(p).catch(() => {});
    const p = pageAt(top + h * READ_AT);
    if (p === reading.currentPage) return;
    /* أثناء تمريرٍ طلبه القارئ لا تُحسب الصفحات العابرة، لكن يُعاد الفحص بعده فلا يضيع تمريرُ القارئ نفسه. */
    const wait = settling - performance.now();
    if (wait > 0) { clearTimeout(recheck); recheck = setTimeout(onScroll, wait + 16); return; }
    hooks.onPage(p);
    prefetchAround(p).then(() => trimPageDom(p));
  });
}

/* تغيّر حجم الصفحة (الدخول إلى العرض أو الخروج منه): تُضبط الصفحات المرسومة من جديد. */
const refit = () => requestAnimationFrame(() => loadedPages().forEach(root => fitPage(Number(root.dataset.page))));

/* تغيّر حجم النافذة (تدوير الهاتف): يتغير ارتفاع الصفحات، فيُحفظ موضع القراءة داخل صفحته ويُعاد إليه. */
function onResize() {
  if (!isScrollView()) return;
  const h = pageHeight(), at = track.scrollTop / h;
  sizePages();
  settling = performance.now() + 200;
  track.scrollTop = at * pageHeight();
  onScroll();
}

function apply(on, { keepPage = true } = {}) {
  const p = reading.currentPage;
  if (on) sizePages();
  document.documentElement.dataset.view = on ? "scroll" : "pages";
  const sw = document.getElementById("viewBtn");
  if (sw) sw.setAttribute("aria-pressed", String(on));
  refit();
  if (keepPage) hooks.reposition?.(p);
}

export function setScrollView(on) {
  storageSet(KEY, on ? "scroll" : "pages");
  apply(on);
}

/** يربط العرض بالقارئ. hooks.onPage(p): التمرير بلغ صفحة جديدة. hooks.reposition(p): أعِد وضع الصفحة p. */
export function initScrollView(h) {
  hooks = { ...hooks, ...h };
  apply(storageGet(KEY, "pages") === "scroll", { keepPage: false });
  track.addEventListener("scroll", onScroll, { passive: true });
  addEventListener("resize", onResize, { passive: true });
  const sw = document.getElementById("viewBtn");
  if (sw) sw.onclick = () => setScrollView(!isScrollView());
}
