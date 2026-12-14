/* التسميع: تُخفى كلمات الآيات وتبقى أرقامها وأسطرها في أماكنها، فيقرأ الحافظ من حفظه، ولمس الآية
   يكشفها أو يعيد إخفاءها. «اكشف الكل» و«أخفِ الكل» في شريط أعلى الصفحة، و«إنهاء» يعيد الصفحة.
   يبدأ من «قائمة المصحف». يعمل في كل الروايات: المحرّكان يضعان data-ayah وdata-gi على كل كلمة.
   الحالة للجلسة (sessionStorage): تبقى عند تقليب الصفحات وإعادة التحميل، وتنتهي بإغلاق التطبيق.
   الإخفاء طبقة صفحة (page-layers.mjs): html[data-recite="on"] يخفي الكلمات، و.rc-shown على كلمات
   الآيات المكشوفة. جلسة التحفيظ (لاحقًا) تستعمل startRecite بآيات محددة. */
import { addPageLayer, refreshPageLayer } from "./page-layers.mjs";

const KEY = "zad:recite";
/* الآية مكشوفة إن اختلفت عن الأصل: الأصل مخفي (all=false) أو مكشوف (all=true)، وflip الآيات التي لُمست. */
const state = { on: false, all: false, flip: new Set() };
const visible = key => state.all !== state.flip.has(key);

function save() {
  try {
    if (state.on) sessionStorage.setItem(KEY, JSON.stringify({ all: state.all, flip: [...state.flip] }));
    else sessionStorage.removeItem(KEY);
  } catch { /* الجلسة تعمل دون حفظ */ }
}
function restore() {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) || "null");
    if (!v) return;
    state.on = true; state.all = !!v.all; state.flip = new Set(Array.isArray(v.flip) ? v.flip : []);
  } catch { /* لا جلسة محفوظة */ }
}

export const reciteOn = () => state.on;

/* الطبقة: تكشف كلمات الآيات المكشوفة في الصفحة، وتخفي البقية. */
addPageLayer("recite", root => {
  for (const w of root.querySelectorAll("[data-gi][data-ayah]"))
    w.classList.toggle("rc-shown", state.on && visible(w.dataset.ayah));
});

function render() {
  document.documentElement.dataset.recite = state.on ? "on" : "off";
  const bar = document.getElementById("reciteBar");
  if (bar) {
    bar.hidden = !state.on;
    const t = bar.querySelector("[data-rc=all]");
    if (t) t.textContent = state.all || state.flip.size ? "أخفِ الكل" : "اكشف الكل";
  }
  refreshPageLayer("recite");
  save();
}

export function startRecite() {
  state.on = true; state.all = false; state.flip.clear();
  render();
}
export function endRecite() {
  state.on = false; state.all = false; state.flip.clear();
  render();
}
/** لمسة على آية أثناء التسميع: تكشفها، أو تخفيها إن كانت مكشوفة. */
export function toggleRecitedAyah(key) {
  if (!state.on || !key) return;
  if (state.flip.has(key)) state.flip.delete(key); else state.flip.add(key);
  render();
}
function toggleAll() {
  state.all = !(state.all || state.flip.size > 0); state.flip.clear();
  render();
}

export function initRecite() {
  restore();
  document.getElementById("reciteBtn")?.addEventListener("click", startRecite);
  const bar = document.getElementById("reciteBar");
  bar?.addEventListener("click", e => {
    const b = e.target.closest("[data-rc]");
    if (b?.dataset.rc === "all") toggleAll();
    else if (b?.dataset.rc === "end") endRecite();
  });
  render();
}
