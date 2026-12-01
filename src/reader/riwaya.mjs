/* الرواية المختارة في المصحف، وزرّها في منتصف رأس الصفحة، ونافذة اختيارها.
   حفص يرسمه محرّك QCF، وكل رواية أخرى محرّك DigitalKhatt على الصفحة نفسها.
   الاختيار محفوظ في المتصفح (zad:riwaya). */
import { offlineBlocked, explainBlocked } from "./offline-packs.mjs";
import TERMS from "../../data/qiraat-src/terms.json";
import { onPageHeader, setActiveEngine, activeEngineId, refreshEngine, selectEngineAtBoot } from "./page-engine.mjs";

const KEY = "zad:riwaya";
export const IMAMS = [
  ["نافع", [["qalun", "قالون"], ["warsh", "ورش"]]],
  ["ابن كثير", [["bazzi", "البزي"], ["qunbul", "قنبل"]]],
  ["أبو عمرو", [["duri", "الدوري"], ["susi", "السوسي"]]],
  ["ابن عامر", [["hisham", "هشام"], ["dhakwan", "ابن ذكوان"]]],
  ["عاصم", [["shubah", "شعبة"], ["hafs", "حفص"]]],
  ["حمزة", [["khalaf", "خلف"], ["khallad", "خلاد"]]],
  ["الكسائي", [["harith", "أبو الحارث"], ["durik", "الدوري"]]],
  ["أبو جعفر", [["wardan", "ابن وردان"], ["jammaz", "ابن جماز"]]],
  ["يعقوب", [["ruwais", "رويس"], ["rawh", "روح"]]],
  ["خلف العاشر", [["ishaq", "إسحاق"], ["idris", "إدريس"]]],
];
const NAMES = Object.fromEntries(IMAMS.flatMap(([, rs]) => rs));
export const riwayaName = r => NAMES[r] || "حفص";
/* الألوان من --c1..8 (styles.css)، فتتبع الوضع الليلي كما في الصفحة */
const CAT_LEGEND = [["var(--c8)", "فرش"], ["var(--c5)", "همز ونقل"], ["var(--c1)", "إمالة"], ["var(--c2)", "تقليل"], ["var(--c3)", "صلة"], ["var(--c4)", "مدّ"], ["var(--c6)", "إدغام"], ["var(--c7)", "سكت"]];
const MARK_LEGEND = [["u", "أداء"], ["wu", "عند الوقف"], ["ap", "رأس آية زائد"], ["ag", "رأس آية عند حفص وحده"]];

/* «ألوان» أو «ألوان وتظليل» (الافتراضي كما في النموذج). */
const SHADE_KEY = "zad:qiraat-shade";
let shade = true;
try { shade = localStorage.getItem(SHADE_KEY) !== "0"; } catch {}
function setShade(on) {
  shade = on;
  document.documentElement.dataset.qshade = on ? "on" : "off";
  try { localStorage.setItem(SHADE_KEY, on ? "1" : "0"); } catch {}
}

let current = "hafs";
try { const v = localStorage.getItem(KEY); if (v && NAMES[v]) current = v; } catch {}
export const riwaya = () => current;
const engineFor = r => (r === "hafs" ? "qcf" : "digitalkhatt");

export async function setRiwaya(r) {
  if (!NAMES[r] || r === current) return;
  current = r;
  try { localStorage.setItem(KEY, r); } catch {}
  document.documentElement.dataset.riwaya = r;
  for (const b of document.querySelectorAll(".riwaya-btn")) b.innerHTML = label(r);
  document.dispatchEvent(new CustomEvent("zad:riwaya", { detail: r }));
  if (activeEngineId() === engineFor(r)) await refreshEngine();
  else await setActiveEngine(engineFor(r));
}

/** يُستدعى عند الإقلاع بعد تسجيل المحرّكين. */
export function initRiwaya() {
  document.documentElement.dataset.riwaya = current;
  setShade(shade);
  selectEngineAtBoot(engineFor(current));
}

const label = r => `برواية ${riwayaName(r)}<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`;

onPageHeader(meta => {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "riwaya-btn";
  b.setAttribute("aria-label", "اختيار الرواية");
  b.innerHTML = label(current);
  b.addEventListener("click", e => { e.stopPropagation(); openPicker(); });
  // بين اسم السورة والجزء
  const links = meta.querySelectorAll(".page-meta-link");
  if (links.length >= 2) meta.insertBefore(b, links[1]); else meta.appendChild(b);
});

function openPicker() {
  if (document.querySelector(".riwaya-sheet")) return;
  const scrim = document.createElement("div");
  scrim.className = "riwaya-scrim";
  const sheet = document.createElement("div");
  sheet.className = "riwaya-sheet";
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-modal", "true");
  sheet.setAttribute("aria-label", "القراءات العشر");
  sheet.innerHTML = `<div class="rs-head"><h2>القراءات العشر</h2><span>الإمام وراوياه</span></div>
    ${IMAMS.map(([imam, rs]) => `<div class="rs-row"><span class="rs-imam">${imam}</span>${rs.map(([k, n]) => `<button type="button" class="rs-r${k === current ? " on" : ""}${k !== "hafs" && offlineBlocked("qiraat") ? " off" : ""}" data-r="${k}">${n}</button>`).join("")}</div>`).join("")}
    <div class="rs-seg" role="group" aria-label="إظهار الخلاف">${[["0", "ألوان"], ["1", "ألوان وتظليل"]].map(([v, n]) => `<button type="button" data-shade="${v}" class="${(shade ? "1" : "0") === v ? "on" : ""}" aria-pressed="${(shade ? "1" : "0") === v}">${n}</button>`).join("")}</div>
    <div class="rs-legend">${CAT_LEGEND.map(([c, n]) => `<button type="button" data-term="${n}"><i style="background:${c}"></i>${n}</button>`).join("")}${MARK_LEGEND.map(([k, n]) => `<button type="button" data-term="${n}"><i class="${k}"></i>${n}</button>`).join("")}</div>
    <div class="rs-term" hidden></div>`;
  const close = () => { scrim.remove(); sheet.remove(); document.removeEventListener("keydown", onKey); };
  sheet._close = close;   // زر الرجوع يغلقها (closeTopReaderSurface في mushaf.mjs)
  const onKey = e => { if (e.key === "Escape") close(); };
  scrim.addEventListener("click", close);
  sheet.addEventListener("click", e => {
    const tb = e.target.closest("[data-term]");
    if (tb) return showTerm(sheet, tb);
    const sb = e.target.closest("[data-shade]");
    if (sb) {
      setShade(sb.dataset.shade === "1");
      for (const x of sheet.querySelectorAll("[data-shade]")) { const on = x === sb; x.classList.toggle("on", on); x.setAttribute("aria-pressed", String(on)); }
      return;
    }
    const b = e.target.closest("[data-r]");
    if (!b) return;
    close();
    if (b.dataset.r !== "hafs" && offlineBlocked("qiraat")) return explainBlocked("qiraat");
    setRiwaya(b.dataset.r);
  });
  document.addEventListener("keydown", onKey);
  document.body.append(scrim, sheet);
  sheet.querySelector(".rs-r.on")?.focus();
}

/* تعريف اللون أو العلامة تحت الدليل: الضغط على البند يعرض تعريفه منقولًا من كتب القراءات برابطه
   (data/qiraat-src/terms.json)، والضغط عليه ثانيةً يخفيه. */
const escT = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function showTerm(sheet, btn) {
  const box = sheet.querySelector(".rs-term"), name = btn.dataset.term, t = TERMS.terms[name];
  const open = !box.hidden && box.dataset.term === name;
  for (const b of sheet.querySelectorAll("[data-term]")) b.classList.toggle("on", !open && b === btn);
  if (open || !t) { box.hidden = true; return; }
  box.dataset.term = name;
  box.innerHTML = `<b>${escT(name)}</b>` + (t.app ? `<p>${escT(t.app)}</p>` : t.sources.map(s =>
    `<blockquote>${escT(s.quote)}</blockquote><a href="${escT(s.url)}" target="_blank" rel="noopener">${escT(s.book)}، ${escT(s.where)}</a>`).join(""));
  box.hidden = false;
  box.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

