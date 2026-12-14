/* القراءة التلقائية: في العرض الشاقولي تنزلق الصفحات ببطء وأنت تقرأ، كما في «مصحف المدينة».
   تبدأ من «قائمة المصحف» (يظهر صفّها في العرض الشاقولي فقط). لرواية حفص، وفي المصحف المنزّل فقط
   (حزمة الأساس، قرار أيمن): خطوط الصفحات كلها على الجهاز، فلا تنتظر الشبكة وسط الانزلاق.

   شريط صغير أسفل الشاشة: أبطأ، السرعة، أسرع، إيقاف/متابعة، إغلاق. لمس الصفحة يوقفها مؤقتًا، والسرعة
   محفوظة (zad:auto-read-speed). أثناءها تبقى الشاشة مضاءة (Wake Lock حيث يدعمه المتصفح).
   تحرّك المسار نفسه (scrollTop)، فيعرف scroll-view.mjs الصفحة الحالية ويحفظ الموضع كما في التمرير باليد.
   تنتهي عند آخر المصحف، أو بالإغلاق، أو بإطفاء العرض الشاقولي، أو بتغيير الرواية إلى غير حفص. */
import { hideTools, showToast } from "./mushaf.mjs";
import { openDownloads, packReady } from "./offline-packs.mjs";
import { track } from "./reader-dom.mjs";
import { isScrollView } from "./scroll-view.mjs";
import { storageGet, storageSet } from "./storage.mjs";

/* السرعات: ثوانٍ لكل صفحة، من الأبطأ إلى الأسرع. تظهر للقارئ برقم الدرجة (١…٩). */
const SECONDS_PER_PAGE = [240, 180, 140, 110, 90, 70, 55, 42, 30];
const SPEED_KEY = "zad:auto-read-speed";
const ar = n => n.toLocaleString("ar-EG");

const run = { on: false, paused: false, level: 4, last: 0, carry: 0, raf: 0, lock: null };
const isHafs = () => (document.documentElement.dataset.riwaya || "hafs") === "hafs";

function bar() { return document.getElementById("autoReadBar"); }
function render() {
  const b = bar();
  if (!b) return;
  b.hidden = !run.on;
  b.classList.toggle("paused", run.paused);
  b.querySelector(".ar-speed b").textContent = ar(run.level + 1);
  b.querySelector('[data-ar="slower"]').disabled = run.level <= 0;
  b.querySelector('[data-ar="faster"]').disabled = run.level >= SECONDS_PER_PAGE.length - 1;
  b.querySelector('[data-ar="pause"]').setAttribute("aria-label", run.paused ? "متابعة" : "إيقاف مؤقت");
  document.documentElement.classList.toggle("auto-reading", run.on && !run.paused);
}

/* كل إطار: يتقدم المسار بقدر ما مضى من الوقت، بسرعة «صفحة كل N ثانية». الكسر يُجمع فلا يضيع على الشاشات البطيئة. */
function step(now) {
  if (!run.on) return;
  if (!run.paused && run.last) {
    const page = track.querySelector(".page")?.offsetHeight || innerHeight;
    run.carry += (now - run.last) * page / (SECONDS_PER_PAGE[run.level] * 1000);
    const px = Math.floor(run.carry);
    if (px >= 1) {
      run.carry -= px;
      const before = track.scrollTop;
      track.scrollTop = before + px;
      if (track.scrollTop === before) { stopAutoRead(); showToast("انتهت القراءة التلقائية عند آخر المصحف"); return; }
    }
  }
  run.last = now;
  run.raf = requestAnimationFrame(step);
}

async function keepAwake(on) {
  try {
    if (on && !run.lock && navigator.wakeLock && document.visibilityState === "visible") {
      run.lock = await navigator.wakeLock.request("screen");
      run.lock.addEventListener?.("release", () => { run.lock = null; });
    } else if (!on && run.lock) { await run.lock.release(); run.lock = null; }
  } catch { run.lock = null; }   // المتصفح لا يدعمه أو رفضه: تعمل القراءة دونه
}

function setPaused(p) {
  if (!run.on) return;
  run.paused = p; run.last = 0; run.carry = 0;
  keepAwake(!p);
  render();
}

/** تبدأ القراءة التلقائية إن صلحت شروطها، وإلا يُشرح للقارئ ما ينقصه. */
export function startAutoRead() {
  if (!isScrollView()) { showToast("القراءة التلقائية في العرض الشاقولي"); return false; }
  if (!isHafs()) { showToast("القراءة التلقائية لرواية حفص فقط"); return false; }
  if (!packReady("base")) {
    showToast("القراءة التلقائية تعمل في المصحف المنزّل", { action: "تنزيل", run: openDownloads });
    return false;
  }
  run.on = true; run.paused = false; run.last = 0; run.carry = 0;
  run.level = Math.max(0, Math.min(SECONDS_PER_PAGE.length - 1, Number(storageGet(SPEED_KEY, "4")) || 0));
  hideTools();
  keepAwake(true);
  render();
  cancelAnimationFrame(run.raf);
  run.raf = requestAnimationFrame(step);
  return true;
}

export function stopAutoRead() {
  if (!run.on) return;
  run.on = false; run.paused = false;
  cancelAnimationFrame(run.raf);
  keepAwake(false);
  render();
}

export const autoReading = () => run.on;

function setLevel(d) {
  run.level = Math.max(0, Math.min(SECONDS_PER_PAGE.length - 1, run.level + d));
  storageSet(SPEED_KEY, String(run.level));
  render();
}

export function initAutoRead() {
  const b = bar();
  b?.addEventListener("click", e => {
    const a = e.target.closest("[data-ar]")?.dataset.ar;
    if (a === "slower") setLevel(-1);
    else if (a === "faster") setLevel(1);
    else if (a === "pause") setPaused(!run.paused);
    else if (a === "close") stopAutoRead();
  });
  document.getElementById("autoReadBtn")?.addEventListener("click", startAutoRead);
  /* لمس الصفحة يوقفها مؤقتًا، ليقف القارئ عند آية أو يضغط على كلمة. */
  track.addEventListener("pointerdown", () => { if (run.on && !run.paused) setPaused(true); }, { passive: true });
  /* إطفاء العرض الشاقولي أو تغيير الرواية ينهيها؛ والعودة إلى التطبيق تعيد إبقاء الشاشة مضاءة. */
  new MutationObserver(() => { if (run.on && (!isScrollView() || !isHafs())) stopAutoRead(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ["data-view", "data-riwaya"] });
  document.addEventListener("visibilitychange", () => { if (run.on && !run.paused) keepAwake(true); });
  render();
}
