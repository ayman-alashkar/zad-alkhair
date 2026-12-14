/* القراءة التلقائية: تنزلق الصفحات ببطء وأنت تقرأ، كما في «مصحف المدينة».
   خيار مستقل في «قائمة الأدوات»: يشغّل العرض الشاقولي إن لم يكن مشغّلًا (دون أن يغيّر اختيار القارئ
   المحفوظ)، ويعيد التقليب عند الإنهاء. لرواية حفص، وفي المصحف المنزّل فقط (حزمة الأساس، قرار أيمن):
   خطوط الصفحات كلها على الجهاز، فلا تنتظر الشبكة وسط الانزلاق.

   السرعة بالدقائق للجزء (عشرون صفحة)، كما يقيس القرّاء أورادهم، ومحفوظة (zad:auto-read-minutes).
   «+» يزيد الدقائق و«−» ينقصها، كما يقرأ الرقم.
   أثناء الانزلاق لا يظهر إلا زر صغير للإيقاف. عند الإيقاف (منه أو بلمس الصفحة): متابعة، وزر الإعدادات،
   وإنهاء؛ والإعدادات وحدها تفتح السرعة. وتبقى الشاشة مضاءة (Wake Lock حيث يدعمه المتصفح).

   السلاسة: المتصفح يقرّب scrollTop إلى بكسل كامل، فالتمرير البطيء وحده يتقدم بقفزات. فالموضع يُحسب
   كسرًا من الوقت المنقضي: جزؤه الصحيح في scrollTop، وكسره إزاحة (transform) على الصفحات المرسومة
   (--ar-shift)، فتتحرك الصفحة بأجزاء البكسل على كل إطار. وتُرسم الصفحتان القادمتان مبكرًا في وقت
   فراغ المتصفح، فلا يقع رسم صفحة وسط الحركة.
   scroll-view.mjs يعرف الصفحة الحالية من التمرير ويحفظ الموضع كما في التمرير باليد. */
import { ensurePage, hideTools, showToast } from "./mushaf.mjs";
import { openDownloads, packReady } from "./offline-packs.mjs";
import { TOTAL_PAGES } from "./quran-structure.mjs";
import { track } from "./reader-dom.mjs";
import { reading } from "./reader-state.mjs";
import { isScrollView, setScrollView } from "./scroll-view.mjs";
import { storageGet, storageSet } from "./storage.mjs";

/* الدقائق للجزء، من الأسرع إلى الأبطأ. */
const MINUTES = [10, 12, 15, 18, 20, 25, 30, 35, 40, 45, 50, 60];   // من ١٠ إلى ٦٠ (قرار أيمن)
const PAGES_PER_JUZ = 20;
const MINUTES_KEY = "zad:auto-read-minutes";
const ar = n => n.toLocaleString("ar-EG");

const run = { on: false, paused: false, panel: false, minutes: 20, pos: 0, last: 0, raf: 0, lock: null, switched: false, ahead: 0 };
const isHafs = () => (document.documentElement.dataset.riwaya || "hafs") === "hafs";
const bar = () => document.getElementById("autoReadBar");

function render() {
  const b = bar();
  if (!b) return;
  b.hidden = !run.on;
  b.dataset.state = run.paused ? "paused" : "running";
  b.classList.toggle("panel", run.paused && run.panel);
  b.querySelector('[data-ar="settings"]').setAttribute("aria-expanded", String(run.paused && run.panel));
  b.querySelector(".ar-speed b").textContent = ar(run.minutes);
  b.querySelector('[data-ar="less"]').disabled = run.minutes <= MINUTES[0];
  b.querySelector('[data-ar="more"]').disabled = run.minutes >= MINUTES[MINUTES.length - 1];
  b.querySelector('[data-ar="toggle"]').setAttribute("aria-label", run.paused ? "متابعة القراءة التلقائية" : "إيقاف القراءة التلقائية");
  document.documentElement.classList.toggle("auto-reading", run.on);
}

function setShift(px) { track.style.setProperty("--ar-shift", px ? `${-px}px` : "0px"); }

/* الصفحتان القادمتان تُرسمان في وقت فراغ المتصفح، قبل أن تقتربا من الشاشة. */
function renderAhead() {
  const p = reading.currentPage;
  if (p === run.ahead) return;
  run.ahead = p;
  const idle = window.requestIdleCallback || (fn => setTimeout(fn, 200));
  for (const n of [p + 1, p + 2]) if (n <= TOTAL_PAGES) idle(() => ensurePage(n).catch(() => {}));
}

function step(now) {
  if (!run.on || run.paused) return;
  const page = track.querySelector(".page")?.offsetHeight || innerHeight;
  /* لمسٌ أو تمرير باليد غيّر الموضع: نبدأ من حيث تركه القارئ. */
  if (Math.abs(track.scrollTop - Math.floor(run.pos)) > 3) run.pos = track.scrollTop;
  if (run.last) run.pos += (now - run.last) * page * PAGES_PER_JUZ / (run.minutes * 60000);
  run.last = now;
  /* آخر المصحف: يُعرف من نهاية المسار نفسه، لا من قراءة scrollTop بعد كتابته؛ فبعض الهواتف تقرّبه إلى
     بكسل الجهاز (كسرٍ أقل من المكتوب)، فكان يُظن أن التمرير توقف. */
  const end = track.scrollHeight - track.clientHeight;
  if (run.pos >= end) { track.scrollTop = end; stopAutoRead(); showToast("انتهت القراءة التلقائية عند آخر المصحف"); return; }
  const whole = Math.floor(run.pos);
  if (Math.abs(track.scrollTop - whole) >= 1) track.scrollTop = whole;
  setShift(run.pos - track.scrollTop);   // الفرق عن الموضع الفعلي، ولو قرّبه الهاتف إلى كسر
  renderAhead();
  run.raf = requestAnimationFrame(step);
}

async function keepAwake(on) {
  try {
    if (on && !run.lock && navigator.wakeLock && document.visibilityState === "visible") {
      run.lock = await navigator.wakeLock.request("screen");
      run.lock.addEventListener?.("release", () => { run.lock = null; });
    } else if (!on && run.lock) { await run.lock.release(); run.lock = null; }
  } catch { run.lock = null; }   // لا يدعمه المتصفح أو رفضه: تعمل القراءة دونه
}

function setPaused(p) {
  if (!run.on || run.paused === p) return;
  run.paused = p;
  if (!p) run.panel = false;
  cancelAnimationFrame(run.raf);
  /* عند الإيقاف يُثبَّت الكسر في الموضع الصحيح، فلا تقفز الصفحة نصف بكسل. */
  setShift(0); run.pos = track.scrollTop; run.last = 0;
  if (!p) run.raf = requestAnimationFrame(step);
  keepAwake(!p);
  render();
}

/** تبدأ القراءة التلقائية إن صلحت شروطها، وإلا يُشرح للقارئ ما ينقصه. */
export function startAutoRead() {
  if (!isHafs()) { showToast("القراءة التلقائية لرواية حفص فقط"); return false; }
  if (!packReady("base")) {
    showToast("القراءة التلقائية تعمل في المصحف المنزّل", { action: "تنزيل", run: openDownloads });
    return false;
  }
  run.switched = !isScrollView();
  if (run.switched) setScrollView(true, { remember: false });
  const saved = Number(storageGet(MINUTES_KEY, "20"));
  run.minutes = MINUTES.includes(saved) ? saved : 20;
  run.on = true; run.paused = true; run.ahead = 0;
  hideTools();
  render();
  setPaused(false);
  return true;
}

export function stopAutoRead() {
  if (!run.on) return;
  run.on = false;
  cancelAnimationFrame(run.raf);
  setShift(0);
  keepAwake(false);
  render();
  /* إن شغّلت العرضَ الشاقولي القراءةُ التلقائية، يعود التقليب عند الصفحة نفسها. */
  if (run.switched && isScrollView()) setScrollView(false, { remember: false });
  run.switched = false;
}

export const autoReading = () => run.on;

function changeMinutes(d) {
  const i = MINUTES.indexOf(run.minutes) + d;
  run.minutes = MINUTES[Math.max(0, Math.min(MINUTES.length - 1, i))];
  storageSet(MINUTES_KEY, String(run.minutes));
  render();
}

export function initAutoRead() {
  bar()?.addEventListener("click", e => {
    const a = e.target.closest("[data-ar]")?.dataset.ar;
    if (a === "more") changeMinutes(1);
    else if (a === "less") changeMinutes(-1);
    else if (a === "settings") { run.panel = !run.panel; render(); }
    else if (a === "toggle") setPaused(!run.paused);
    else if (a === "close") stopAutoRead();
  });
  document.getElementById("autoReadBtn")?.addEventListener("click", startAutoRead);
  /* لمس الصفحة يوقفها مؤقتًا، ليقف القارئ عند آية أو يضغط على كلمة. */
  track.addEventListener("pointerdown", () => { if (run.on && !run.paused) setPaused(true); }, { passive: true });
  /* إطفاء العرض الشاقولي باليد أو تغيير الرواية ينهيها؛ والعودة إلى التطبيق تعيد إبقاء الشاشة مضاءة. */
  new MutationObserver(() => { if (run.on && (!isScrollView() || !isHafs())) { run.switched = false; stopAutoRead(); } })
    .observe(document.documentElement, { attributes: true, attributeFilter: ["data-view", "data-riwaya"] });
  document.addEventListener("visibilitychange", () => { if (run.on && !run.paused) keepAwake(true); });
  render();
}
