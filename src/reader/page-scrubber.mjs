/* «تصفّح الصفحات» (من رقم الصفحة في التذييل): أداة واحدة هادئة. في رأسها رقم الصفحة بخط الرقعة وسورتها
   وجزؤها، وعلى جانبيه سهما الصفحة السابقة والتالية للضبط الدقيق؛ وتحته مسطرة من ١ إلى ٦٠٤ عليها علامات
   بدايات الأجزاء، وزرّا الجزء السابق والتالي. السحب على المسطرة يعرض الصفحة في الرأس، وترك الإصبع ينقل
   إليها؛ والأسهم وأزرار الأجزاء تنقل فورًا. الصفحة تظهر خلف اللوحة، والإغلاق بالضغط خارجها أو بالرجوع. */
import { go } from "./reading-tools.mjs";
import { reading } from "./reader-state.mjs";
import { JUZ_PAGES, juzForPage, TOTAL_PAGES } from "./quran-structure.mjs";
import { ar, escapeHtml } from "./util.mjs";

/* أول سورة في الصفحة، كما في رأسها */
export function surahNameOfPage(p) {
  let best = null, bestId = Infinity;
  for (const [id, ch] of reading.chapterMap || []) {
    const from = Number(ch?.pages?.[0]), to = Number(ch?.pages?.[1]);
    if (from <= p && p <= to && Number(id) < bestId) { best = ch; bestId = Number(id); }
  }
  return best?.name_arabic || "";
}

export function openPageScrubber() {
  if (document.querySelector(".ps-sheet")) return;
  let focus = Number(reading.currentPage) || 1;
  const scrim = document.createElement("div");
  scrim.className = "ps-scrim";
  const el = document.createElement("div");
  el.className = "ps-sheet";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", "تصفّح الصفحات");
  /* علامات بدايات الأجزاء على المسطرة؛ الصفحة ١ عند الطرف الأيمن كما في المصحف. */
  const ticks = JUZ_PAGES.slice(1).map(([from]) => `<i style="right:${((from - 1) / (TOTAL_PAGES - 1) * 100).toFixed(2)}%"></i>`).join("");
  const arrow = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  el.innerHTML = `<div class="ps-head">
      <button type="button" class="ps-step" data-d="-1" aria-label="الصفحة السابقة">${arrow("m9 6 6 6-6 6")}</button>
      <div class="ps-now" aria-live="polite"><b></b><span></span></div>
      <button type="button" class="ps-step" data-d="1" aria-label="الصفحة التالية">${arrow("m15 6-6 6 6 6")}</button>
    </div>
    <div class="ps-bar"><div class="ps-ticks" aria-hidden="true">${ticks}</div><input type="range" min="1" max="${TOTAL_PAGES}" step="1" dir="rtl" aria-label="رقم الصفحة"></div>
    <div class="ps-juzrow"><button type="button" class="ps-juz" data-dir="-1"></button><button type="button" class="ps-juz" data-dir="1"></button></div>`;
  document.body.append(scrim, el);
  const range = el.querySelector("input"), now = el.querySelector(".ps-now");
  const [prevJ, nextJ] = el.querySelectorAll(".ps-juz");
  const [prevP, nextP] = el.querySelectorAll(".ps-step");

  /* يعرض الصفحة المختارة (رقمها وسورتها وجزؤها) دون أن ينتقل إليها. */
  const mark = p => {
    focus = Math.max(1, Math.min(TOTAL_PAGES, p));
    const j = juzForPage(focus);
    range.value = String(focus);
    range.style.setProperty("--pct", ((focus - 1) / (TOTAL_PAGES - 1) * 100).toFixed(2) + "%");
    now.querySelector("b").textContent = ar(focus);
    now.querySelector("span").textContent = [surahNameOfPage(focus), `الجزء ${ar(j)}`].filter(Boolean).join(" · ");
    prevP.disabled = focus <= 1; nextP.disabled = focus >= TOTAL_PAGES;
    prevJ.hidden = j <= 1; nextJ.hidden = j >= 30;
    prevJ.innerHTML = `${arrow("m9 6 6 6-6 6")}الجزء ${ar(j - 1)}`;
    nextJ.innerHTML = `الجزء ${ar(j + 1)}${arrow("m15 6-6 6 6 6")}`;
  };
  const open = p => { mark(p); if (focus !== Number(reading.currentPage)) go(focus); };

  range.addEventListener("input", () => mark(Number(range.value)));
  range.addEventListener("change", () => open(Number(range.value)));
  el.querySelectorAll(".ps-step").forEach(b => b.onclick = () => open(focus + Number(b.dataset.d)));
  el.querySelectorAll(".ps-juz").forEach(b => b.onclick = () => {
    const j = juzForPage(focus) + Number(b.dataset.dir);
    if (j >= 1 && j <= 30) open(Number(JUZ_PAGES[j - 1][0]));
  });
  const close = () => { scrim.remove(); el.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = e => { if (e.key === "Escape") close(); };
  el._close = close;   // زر الرجوع يغلقه (closeTopReaderSurface في mushaf.mjs)
  scrim.onclick = close;
  document.addEventListener("keydown", onKey);
  mark(focus);
}
