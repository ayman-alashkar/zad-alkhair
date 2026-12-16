/* العرض الشاقولي: الصفحات متتابعة من أعلى إلى أسفل، تمرّ بالتمرير كما في «مصحف المدينة»، بدل التقليب
   الأفقي. يُفعَّل من مفتاحه في «قائمة الأدوات» ويُحفظ (zad:view = "scroll")، ويعمل في كل الروايات.

   الهندسة: لا يُعاد بناء القارئ. الصفحات نفسها (.page في #track) ورسمها وملاءمتها وطبقاتها كما هي، ويتغير
   ثلاثة أشياء فقط:
   - التخطيط (styles.css، html[data-view="scroll"]): #track عمود يُمرَّر، وارتفاع كل صفحة ثابت يُحسب من
     ارتفاع الشاشة (sizePages)، فتبدو كل صفحة كما في التقليب، وتتساوى الصفحات
     فيُعرف موضع أي صفحة بالحساب، ولا يقفز التمرير حين تُفرَّغ صفحة بعيدة.
   - الموضع: showPage(p) يمرّر إليها بدل تحريك المسار أفقيًا (updatePage في reading-tools.mjs).
   - الصفحة الحالية: يعرفها التمرير نفسه (الصفحة التي تحت ثلث الشاشة الأعلى)، فيُبلَّغ القارئ عبر
     onPage ليحفظ الموضع ويحدّث العلامة كما يفعل التقليب، ويُرسم ما يقترب من الشاشة ويُفرَّغ ما يبتعد.
   الإيماءات (اللمس والضغط المطوّل) كما هي، والسحب الأفقي لا يقلّب في هذا العرض (bindPageSwipe).

   والتقليب الأفقي يجري بالطريقة نفسها على المحور الآخر: المسار تمريرٌ أفقي يتوقف عند كل صفحة
   (scroll-snap في styles.css)، فالمتصفح يحرّك الصفحة مع الإصبع ولا ينتظر الكود. الفرق أن الصفحة
   الجديدة لا تُعلن إلا بعد أن يستقر التمرير عليها (scrollend)، فسحبٌ يرتد لا يُحسب تقليبًا. واتجاه
   المسار rtl، فموضع الصفحة p هو scrollLeft = -(p-1) × عرض المسار. */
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

/* ارتفاع الصفحة: ارتفاع الشاشة نفسه، فتبدو الصفحة كما في التقليب تمامًا (الملاءمة والمسافات واحدة). وإن
   كانت الشاشة أقصر من أن تتسع لصفحة بعرضها كله (الهاتف أفقيًا) طالت الصفحة إلى ما يتسع لخمسة عشر سطرًا
   بعرض عمود المصحف (min(99.2vw,780px) × ١٫٤٢ + الرأس والتذييل والهوامش)، فتُقرأ بالتمرير بخط كبير.
   الارتفاع عدد صحيح (--vpage-h) لأن كسر البكسل يتراكم على ستمئة صفحة فيبتعد موضع الصفحة عن حسابه. */
const SHAPE = 1.42, CHROME_PX = 113;
function sizePages() {
  const w = Math.min(innerWidth * .992, 780);
  const h = Math.max(Math.round(track.clientHeight || innerHeight), Math.round(w * SHAPE + CHROME_PX));
  track.style.setProperty("--vpage-h", h + "px");
}
/* طول الصفحة على محور التمرير، وموضع التمرير على هذا المحور (موجبًا في الاتجاهين). */
const pageHeight = () => track.querySelector(".page")?.offsetHeight || innerHeight;
const pageSize = () => isScrollView() ? pageHeight() : (track.clientWidth || innerWidth);
const scrollPos = () => isScrollView() ? track.scrollTop : Math.abs(track.scrollLeft);
const pageAt = y => Math.max(1, Math.min(TOTAL_PAGES, Math.floor(y / pageSize()) + 1));
function scrollToPos(pos, behavior) {
  if (isScrollView()) track.scrollTo({ top: pos, behavior });
  else track.scrollTo({ left: -pos, behavior });
}

/** يُظهر الصفحة p: يمرّر إليها (بسلاسة للصفحة المجاورة، وفورًا للقفزة). */
export function showPage(p, animate = true) {
  const pos = (p - 1) * pageSize();
  const near = Math.abs(scrollPos() - pos) <= pageSize() * 1.5;
  /* تمريرٌ يطلبه القارئ نفسه: لا تُحسب الصفحات التي يمرّ بها في الطريق صفحاتٍ مقروءة. */
  settling = performance.now() + (animate && near ? 700 : 120);
  scrollToPos(pos, animate && near ? "smooth" : "instant");
}

/* بعد كل تمرير: تُرسم الصفحات الظاهرة (وجاراتها في العرض الشاقولي)، وتُبلَّغ الصفحة الحالية إن تغيّرت.
   في التقليب الأفقي لا تُرسم الجارات أثناء السحب، فهي مرسومة قبله (prefetchAround)، ولا يُعلن تغيّر
   الصفحة إلا بعد الاستقرار (onScrollEnd). */
function onScroll() {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => {
    const vertical = isScrollView();
    const pos = scrollPos(), size = vertical ? track.clientHeight : pageSize();
    const first = pageAt(pos), last = pageAt(pos + size - 1), pad = vertical ? 1 : 0;
    for (let p = Math.max(1, first - pad); p <= Math.min(TOTAL_PAGES, last + pad); p++) ensurePage(p).catch(() => {});
    if (vertical) { reportPage(pageAt(pos + size * READ_AT)); return; }
    clearTimeout(endTimer); endTimer = setTimeout(() => settle(), 140);
  });
}
/* استقرار التقليب الأفقي: حين يتوقف التمرير والإصبع مرفوع. لا يُعتمد على scrollend وحده، فهو لا يصل
   إن بدأ سحبٌ جديد قبله، ولا في كل المتصفحات. وإن وقف المسار بين صفحتين (نادرًا، كأن تتغير الصفحات
   تحته أثناء التوقف) يُكمَل إلى أقرب صفحة، ثم تُعلن. */
let endTimer = 0, touching = false;
const hasScrollEnd = typeof window !== "undefined" && "onscrollend" in window;
/* final: التمرير انتهى يقينًا (scrollend). المؤقت وحده قد يصل والمتصفح ما زال يكمل الحركة إلى الصفحة
   إن تأخرت أحداث التمرير لانشغال الصفحة، فلا يُصحَّح الموضع منه حيث يوجد scrollend. */
function settle(final = !hasScrollEnd) {
  if (isScrollView() || touching) return;
  const size = pageSize(), pos = scrollPos(), at = Math.round(pos / size);
  if (Math.abs(pos - at * size) >= 1) { if (final) scrollToPos(at * size, "smooth"); return; }
  reportPage(at + 1);
}
function reportPage(p) {
  p = Math.max(1, Math.min(TOTAL_PAGES, p));
  if (p === reading.currentPage) return;
  /* أثناء تمريرٍ طلبه القارئ لا تُحسب الصفحات العابرة، لكن يُعاد الفحص بعده فلا يضيع تمريرُ القارئ نفسه. */
  const wait = settling - performance.now();
  if (wait > 0) { clearTimeout(recheck); recheck = setTimeout(isScrollView() ? onScroll : settle, wait + 16); return; }
  hooks.onPage(p);
  prefetchAround(p).then(() => trimPageDom(p));
}

/* تغيّر حجم الصفحة (الدخول إلى العرض أو الخروج منه): تُضبط الصفحات المرسومة من جديد. */
const refit = () => requestAnimationFrame(() => loadedPages().forEach(root => fitPage(Number(root.dataset.page))));

/* تغيّر حجم النافذة (تدوير الهاتف): يتغير ارتفاع الصفحات، فيُحفظ موضع القراءة داخل صفحته ويُعاد إليه. */
function onResize() {
  if (!isScrollView()) {
    /* عرض الصفحة تغيّر، فيُعاد المسار إلى الصفحة الحالية بعرضها الجديد. */
    settling = performance.now() + 200;
    scrollToPos((reading.currentPage - 1) * pageSize(), "instant");
    return;
  }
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

/** يشغّل العرض أو يطفئه. remember=false لتشغيل مؤقت لا يغيّر اختيار القارئ المحفوظ (القراءة التلقائية). */
export function setScrollView(on, { remember = true } = {}) {
  if (remember) storageSet(KEY, on ? "scroll" : "pages");
  apply(on);
}

/** يربط العرض بالقارئ. hooks.onPage(p): التمرير بلغ صفحة جديدة. hooks.reposition(p): أعِد وضع الصفحة p. */
export function initScrollView(h) {
  hooks = { ...hooks, ...h };
  apply(storageGet(KEY, "pages") === "scroll", { keepPage: false });
  track.addEventListener("scroll", onScroll, { passive: true });
  track.addEventListener("scrollend", () => { clearTimeout(endTimer); settle(true); }, { passive: true });
  track.addEventListener("pointerdown", e => { if (e.pointerType !== "mouse") touching = true; }, { passive: true });
  const lift = () => { if (!touching) return; touching = false; clearTimeout(endTimer); endTimer = setTimeout(() => settle(), 140); };
  track.addEventListener("pointerup", lift, { passive: true });
  track.addEventListener("pointercancel", lift, { passive: true });
  addEventListener("resize", onResize, { passive: true });
  const sw = document.getElementById("viewBtn");
  if (sw) sw.onclick = () => setScrollView(!isScrollView());
}
