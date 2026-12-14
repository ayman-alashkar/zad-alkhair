/* تلميحات أول استعمال: بطاقة صغيرة أسفل الشاشة فيها حركة قصيرة وجملة واحدة و«حسنًا». ليست جولة: تظهر
   واحدة، ولا تظهر التي بعدها حتى يقلّب القارئ صفحة (فيجرّب ما قرأه أولًا). كل تلميح مرة واحدة على
   الجهاز (zad:hints-seen)، ولا تحجب الصفحة: يمكن تجربة الإيماءة والبطاقة ظاهرة.
   لا تظهر فوق لوحة مفتوحة، ولا أثناء التسميع أو القراءة التلقائية. */
import { storageGet, storageSet } from "./storage.mjs";

const KEY = "zad:hints-seen";
const HINTS = [
  { id: "tap", gesture: "tap", text: "المس الآية لتحديدها وإظهار أدوات القراءة." },
  { id: "hold", gesture: "hold", text: "اضغط مطوّلًا على كلمة لترى قائمة الآية والكلمة: التفسير والمعنى والقراءات وغيرها." },
  { id: "gharib", gesture: "tap", gold: true, text: "الكلمات الذهبية لها معنى: المسها لتراه." },
  { id: "stop", gesture: "tap", ring: true, text: "المس رقم الآية لتضع عندها علامة التوقف، وتجدها في «الانتقال إلى»." },
  { id: "eye", gesture: "tap", eye: true, text: "العين بجانب رقم الصفحة تخفي الآيات للتسميع، والمس الآية لتكشفها." },
];
const HAND = '<svg class="hn-hand" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11m0-1.5a1.5 1.5 0 0 1 3 0V11m0-.5a1.5 1.5 0 0 1 3 0V14c0 3.3-2.2 6-5.5 6h-.7c-1.8 0-3.4-.9-4.3-2.4L4.6 14a1.5 1.5 0 0 1 2.5-1.6L9 14"/></svg>';

let el = null, waiting = false;
const seen = () => { const v = storageGet(KEY, ""); return v === "all" ? HINTS.map(h => h.id) : v.split(",").filter(Boolean); };
const next = () => { const s = seen(); return HINTS.find(h => !s.includes(h.id)) || null; };
const busy = () => document.querySelector(".backdrop, .reader-menu:not([hidden])")
  || document.documentElement.dataset.recite === "on" || document.documentElement.classList.contains("auto-reading");

function dismiss(h) {
  storageSet(KEY, [...new Set([...seen(), h.id])].join(","));
  el?.classList.remove("in");
  const gone = el; el = null;
  setTimeout(() => gone?.remove(), 250);
  waiting = true;   // التالي بعد تقليب صفحة
}

function show() {
  const h = next();
  if (!h || el) return;
  if (busy()) { setTimeout(show, 3000); return; }
  el = document.createElement("div");
  el.className = "hint-card";
  el.setAttribute("role", "status");
  const left = HINTS.length - seen().length;
  el.innerHTML = `<div class="hn-art${h.gesture === "hold" ? " hold" : ""}${h.gold ? " gold" : ""}${h.ring ? " ring" : ""}${h.eye ? " eye" : ""}"><i class="hn-dot"></i>${HAND}</div>
    <p></p><button type="button" class="hn-ok">حسنًا</button>${left > 1 ? `<small class="hn-left" aria-hidden="true">${"•".repeat(left - 1)}</small>` : ""}`;
  el.querySelector("p").textContent = h.text;
  el.querySelector(".hn-ok").onclick = () => dismiss(h);
  document.body.appendChild(el);
  requestAnimationFrame(() => el?.classList.add("in"));
}

/** يبدأ التلميحات بعد أن تظهر الصفحة الأولى. */
export function initHints() {
  if (!next()) return;
  setTimeout(show, 1400);
  document.addEventListener("zad:page-changed", () => { if (waiting) { waiting = false; setTimeout(show, 900); } });
}
