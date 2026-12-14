/* القائمة (≡) في رأس القارئ: ما ليس قراءة في مكان واحد، فتبقى الصفحة هادئة.
   الأزرار فيها بمعرّفاتها (themeBtn وtajweedBtn وgharibBtn وreciteBtn وjumpBookmarkBtn)، فوحداتها
   (appearance وqcf-palettes وgharib وreading-tools) تربطها كما كانت، وهذه الوحدة تفتح اللوحة وتغلقها فقط.
   أزرار التبديل تُرسم مفاتيح (.rm-sw)، ولمس السطر كله يضغط مفتاحه. */
import { openDownloads } from "./offline-packs.mjs";

export function openReaderMenu() {
  const m = document.getElementById("readerMenu");
  if (!m || !m.hidden) return;
  m.hidden = false;
  requestAnimationFrame(() => m.classList.add("in"));
}
export function closeReaderMenu() {
  const m = document.getElementById("readerMenu");
  if (!m || m.hidden) return;
  m.classList.remove("in");
  m.hidden = true;
}

export function initReaderMenu() {
  const m = document.getElementById("readerMenu");
  if (!m) return;
  m._close = closeReaderMenu;   // زر الرجوع في الهاتف يغلقها (closeTopReaderSurface في mushaf.mjs)
  document.getElementById("readerMenuBtn").onclick = openReaderMenu;
  m.addEventListener("click", e => {
    if (e.target === m || e.target.closest("[data-rm-close]")) { closeReaderMenu(); return; }
    const row = e.target.closest(".rm-row[data-rm-for]");
    if (row && !e.target.closest(".rm-sw")) document.getElementById(row.dataset.rmFor)?.click();
  });
  /* الانتقال إلى العلامة والقراءة التلقائية وجلسة التحفيظ والتنزيل تنقل إلى شيء آخر: تُغلق القائمة قبلها. */
  for (const id of ["jumpBookmarkBtn", "autoReadBtn", "memorizeBtn", "guideBtn"]) document.getElementById(id)?.addEventListener("click", closeReaderMenu, { capture: true });
  const dl = document.getElementById("readerDownloadsBtn");
  if (dl) dl.onclick = () => { closeReaderMenu(); openDownloads(); };
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeReaderMenu(); });
}
