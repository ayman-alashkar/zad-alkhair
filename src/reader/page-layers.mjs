/* طبقات صفحة المصحف: كل ميزة تضع شيئًا فوق الكلمات المرسومة (علامة التوقف، الغريب، التسميع…) تسجّل
   هنا دالة واحدة تأخذ عنصر الصفحة (.page) وتطبّق حالتها الحالية عليه، فتزيل ما وضعته قبل ذلك ثم تضعه
   من جديد. محرّك الرسم (mushaf.mjs) يطبّق الطبقات كلها بعد رسم أي صفحة، والميزة حين تتغير حالتها
   تطلب إعادة طبقتها وحدها على الصفحات المرسومة. فلا يعرف المحرّك شيئًا عن الميزات، وكل طريقة عرض
   للصفحات (الأفقي اليوم، والشاقولي لاحقًا) تمر بالمسار نفسه.
   الترتيب ترتيب التسجيل، والطبقة تُكتب بحيث يصح تطبيقها مرارًا (idempotent). */

const layers = new Map();   // الاسم ← apply(root)

/** يسجّل طبقة باسم ثابت. تسجيل الاسم نفسه ثانية يستبدلها. */
export function addPageLayer(name, apply) {
  layers.set(name, apply);
}

/** الصفحات المرسومة الآن. */
export const loadedPages = () => [...document.querySelectorAll('.page[data-loaded="1"]')];

/** يطبّق الطبقات كلها على صفحة رُسمت للتو. خطأ في طبقة لا يمنع غيرها. */
export function applyPageLayers(root) {
  for (const [name, apply] of layers) run(name, apply, root);
}

/** يعيد طبقة واحدة على كل الصفحات المرسومة، بعد تغيّر حالتها. */
export function refreshPageLayer(name) {
  const apply = layers.get(name);
  if (apply) loadedPages().forEach(root => run(name, apply, root));
}

function run(name, apply, root) {
  try {
    const r = apply(root);
    if (r && typeof r.catch === "function") r.catch(e => console.warn(`page layer ${name}:`, e));
  } catch (e) { console.warn(`page layer ${name}:`, e); }
}
