/* علامة التوقف: علامة واحدة على مستوى الآية، توضع بلمسة على رقم الآية وتنتقل حيث توضع (كما في
   «مصحف المدينة»). مستقلة عن علامات الصفحة الثلاث (القراءة والحفظ والمراجعة في reading-tools.mjs).
   تُحفظ في zad:stop-mark بصيغة {page, ayah: «سورة:آية»، savedAt}، وتزامنها مجموعة bookmarks.pages
   في src/shared/account-sync.mjs. تُرسم دائرة خلف رقم الآية (.word.end في حفص، و.dk-end في الروايات). */

const KEY = "zad:stop-mark";

export function stopMark() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    return v && typeof v.ayah === "string" && Number(v.page) >= 1 ? v : null;
  } catch { return null; }
}

/** يضع العلامة ({page, ayah}) أو يزيلها (null). يرجع false إن تعذّر الحفظ. */
export function setStopMark(v) {
  try {
    if (v) localStorage.setItem(KEY, JSON.stringify({ page: Number(v.page), ayah: v.ayah, savedAt: Number(v.savedAt) || Date.now() }));
    else localStorage.removeItem(KEY);
  } catch { return false; }
  decorateAllStopMarks();
  return true;
}

export function decorateStopMark(root) {
  root.querySelectorAll(".stop-mark").forEach(e => e.classList.remove("stop-mark"));
  const m = stopMark();
  if (!m) return;
  const k = String(m.ayah).replace(/[^0-9:]/g, "");
  root.querySelectorAll(`.word.end[data-ayah="${k}"], .dk-end[data-ayah="${k}"]`).forEach(e => e.classList.add("stop-mark"));
}

function decorateAllStopMarks() {
  document.querySelectorAll('.page[data-loaded="1"]').forEach(decorateStopMark);
}

/* المزامنة أو تبويب آخر قد يغيّر العلامة. */
window.addEventListener("storage", e => { if (e.key === KEY || e.key === null) decorateAllStopMarks(); });
