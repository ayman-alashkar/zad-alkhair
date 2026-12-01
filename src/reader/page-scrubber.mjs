/* «تصفّح الصفحات»: شريط صفحات يُسحب أفقيًا مع مؤشر من ١ إلى ٦٠٤، وسهمان للجزء السابق والتالي
   (اقتراح أيمن بدل كتابة رقم الصفحة). الصفحة تظهر خلف الشريط: الضغط على صفحة أو ترك المؤشر
   أو سهم الجزء ينقل إليها مباشرة ويبقى الشريط مفتوحًا، والإغلاق بالزر أو بالضغط خارجه. */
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
  let cards = "";
  for (let p = 1; p <= TOTAL_PAGES; p++) cards += `<button type="button" class="ps-card" data-p="${p}" aria-label="الصفحة ${ar(p)}"><i></i><span>${ar(p)}</span></button>`;
  el.innerHTML = `<button type="button" class="ps-x" aria-label="إغلاق"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
    <div class="ps-title"></div>
    <div class="ps-row"><button type="button" class="ps-juz" data-dir="-1"></button><div class="ps-track">${cards}</div><button type="button" class="ps-juz" data-dir="1"></button></div>
    <div class="ps-slide"><span>${ar(1)}</span><input type="range" min="1" max="${TOTAL_PAGES}" step="1" dir="rtl" aria-label="رقم الصفحة"><span>${ar(TOTAL_PAGES)}</span></div>`;
  document.body.append(scrim, el);
  const track = el.querySelector(".ps-track"), range = el.querySelector("input"), title = el.querySelector(".ps-title");
  const [prevJ, nextJ] = el.querySelectorAll(".ps-juz");
  const card = p => track.children[p - 1];

  const mark = (p, scroll, smooth) => {
    focus = Math.max(1, Math.min(TOTAL_PAGES, p));
    track.querySelector(".ps-card.on")?.classList.remove("on");
    const c = card(focus);
    c.classList.add("on");
    if (scroll) c.scrollIntoView({ inline: "center", block: "nearest", behavior: smooth ? "smooth" : "auto" });
    range.value = String(focus);
    title.textContent = surahNameOfPage(focus);
    const j = juzForPage(focus);
    prevJ.hidden = j <= 1; nextJ.hidden = j >= 30;
    prevJ.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg><b>${ar(j - 1)}</b>`;
    nextJ.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg><b>${ar(j + 1)}</b>`;
    prevJ.setAttribute("aria-label", `الجزء ${ar(j - 1)}`); nextJ.setAttribute("aria-label", `الجزء ${ar(j + 1)}`);
  };
  const open = p => { mark(p, true, true); if (p !== Number(reading.currentPage)) go(p); };

  /* السحب الأفقي يحدد الصفحة التي في الوسط دون أن ينتقل إليها */
  let raf = 0;
  track.addEventListener("scroll", () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const r = track.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest(".ps-card");
      if (hit && Number(hit.dataset.p) !== focus) mark(Number(hit.dataset.p), false);
    });
  }, { passive: true });
  track.addEventListener("click", e => { const c = e.target.closest(".ps-card"); if (c) open(Number(c.dataset.p)); });
  range.addEventListener("input", () => mark(Number(range.value), true, false));
  range.addEventListener("change", () => open(Number(range.value)));
  el.querySelectorAll(".ps-juz").forEach(b => b.onclick = () => {
    const j = juzForPage(focus) + Number(b.dataset.dir);
    if (j >= 1 && j <= 30) open(Number(JUZ_PAGES[j - 1][0]));
  });
  const close = () => { scrim.remove(); el.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = e => { if (e.key === "Escape") close(); };
  el.querySelector(".ps-x").onclick = close;
  el._close = close;   // زر الرجوع يغلقه (closeTopReaderSurface في mushaf.mjs)
  scrim.onclick = close;
  document.addEventListener("keydown", onKey);
  requestAnimationFrame(() => mark(focus, true, false));
}
