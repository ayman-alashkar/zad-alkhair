/* التسميع: تُخفى كلمات الآيات وتبقى أرقامها وأسطرها في أماكنها، فيقرأ الحافظ من حفظه، ولمس الآية
   يكشفها أو يعيد إخفاءها. يُشغَّل ويُطفأ من زر العين بجانب رقم الصفحة (كما في «مصحف المدينة»)، أو من
   مفتاحه في «قائمة الأدوات». يعمل في كل الروايات: المحرّكان يضعان data-ayah وdata-gi على كل كلمة.
   الحالة للجلسة (sessionStorage): تبقى عند تقليب الصفحات وإعادة التحميل، وتنتهي بإغلاق التطبيق.
   الإخفاء طبقة صفحة (page-layers.mjs): html[data-recite="on"] يخفي الكلمات، و.rc-shown على كلمات
   الآيات المكشوفة. جلسة التحفيظ (لاحقًا) تستعمل startRecite بآيات محددة. */
import { addPageLayer, refreshPageLayer } from "./page-layers.mjs";

const KEY = "zad:recite";
/* الآية مكشوفة إن اختلفت عن الأصل: الأصل مخفي (all=false) أو مكشوف (all=true)، وflip الآيات التي لُمست. */
/* scope: آيات بعينها تُسمَّع (جلسة التحفيظ)، وما عداها ظاهر كما هو؛ null: الصفحة كلها. */
const state = { on: false, all: false, flip: new Set(), scope: null };
const visible = key => (state.scope && !state.scope.has(key)) || state.all !== state.flip.has(key);

function save() {
  try {
    if (state.on) sessionStorage.setItem(KEY, JSON.stringify({ all: state.all, flip: [...state.flip], scope: state.scope ? [...state.scope] : null }));
    else sessionStorage.removeItem(KEY);
  } catch { /* الجلسة تعمل دون حفظ */ }
}
function restore() {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) || "null");
    if (!v) return;
    state.on = true; state.all = !!v.all; state.flip = new Set(Array.isArray(v.flip) ? v.flip : []); state.scope = Array.isArray(v.scope) ? new Set(v.scope) : null;
  } catch { /* لا جلسة محفوظة */ }
}

export const reciteOn = () => state.on;

const EYE = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M2 12C2 12 5.5 5 12 5C18.5 5 22 12 22 12C22 12 18.5 19 12 19C5.5 19 2 12 2 12Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.6"/><path class="rc-slash" d="M3 3L21 21" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';

/* الطبقة: زر العين في تذييل الصفحة، وكشف كلمات الآيات المكشوفة وإخفاء البقية. */
addPageLayer("recite", root => {
  const foot = root.querySelector(".page-footer");
  if (foot && !foot.querySelector(".rc-eye"))
    foot.insertAdjacentHTML("beforeend", `<button type="button" class="rc-eye">${EYE}</button>`);
  const eye = foot?.querySelector(".rc-eye");
  if (eye) { eye.setAttribute("aria-pressed", String(state.on)); eye.setAttribute("aria-label", state.on ? "إنهاء التسميع" : "التسميع: إخفاء الآيات"); }
  for (const w of root.querySelectorAll("[data-gi][data-ayah]"))
    w.classList.toggle("rc-shown", state.on && visible(w.dataset.ayah));
});

function render() {
  document.documentElement.dataset.recite = state.on ? "on" : "off";
  document.getElementById("reciteBtn")?.setAttribute("aria-pressed", String(state.on));
  refreshPageLayer("recite");
  save();
}

/** keys: مفاتيح الآيات التي تُسمَّع وحدها (جلسة التحفيظ)؛ دونها تُسمَّع الصفحة كلها. */
export function startRecite(keys = null) {
  state.on = true; state.all = false; state.flip.clear();
  state.scope = Array.isArray(keys) && keys.length ? new Set(keys) : null;
  render();
}
export function endRecite() {
  state.on = false; state.all = false; state.flip.clear(); state.scope = null;
  render();
}
/** لمسة على آية أثناء التسميع: تكشفها، أو تخفيها إن كانت مكشوفة. */
export function toggleRecitedAyah(key) {
  if (!state.on || !key) return;
  if (state.flip.has(key)) state.flip.delete(key); else state.flip.add(key);
  render();
}
export const toggleRecite = () => (state.on ? endRecite() : startRecite());
/** هل الآية داخل التسميع الآن؟ (خارج آيات الجلسة تعمل اللمسات كالمعتاد.) */
export const reciteCovers = key => state.on && (!state.scope || state.scope.has(key));

export function initRecite() {
  restore();
  document.getElementById("reciteBtn")?.addEventListener("click", toggleRecite);
  /* زر العين في التذييل: في مرحلة الالتقاط، قبل معالج القارئ الذي يُظهر الأدوات ويخفيها (كرقم الصفحة). */
  document.addEventListener("click", e => {
    if (!e.target.closest?.(".rc-eye")) return;
    e.stopPropagation(); e.preventDefault(); toggleRecite();
  }, true);
  render();
}
