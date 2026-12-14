/* غريب القرآن على صفحة المصحف (رواية حفص): كلمات «السراج في بيان غريب القرآن» للخضيري ملوّنة بذهبي
   زاد (--reader-gold)، ولمسها يُظهر معناها (reading-tools.mjs)، و«غريب الصفحة» يجمعها كلها.
   البيانات data/gharib/pages/NNN.json يبنيها scripts/build-gharib.mjs: لكل عبارة [أول gi، آخر gi،
   نصها، معناها، «سورة:آية»]. التلوين مفعّل افتراضيًا، ومفتاحه في «قائمة الأدوات»، ويُطفأ ما دامت ألوان التجويد ظاهرة (zad:gharib = "0").
   خط QCF ملوّن فلا يتبع color: تُرسم الكلمة مرة ثانية فوقها (data-ink) بمرشّح SVG يملؤها باللون،
   كما تُلوَّن الكلمة المضغوطة مطوّلًا (styles.css). */
import { gharibPage } from "./card/data.mjs";
import { showToast } from "./mushaf.mjs";
import { storageGet, storageSet } from "./storage.mjs";
import { addPageLayer, refreshPageLayer } from "./page-layers.mjs";

const KEY = "zad:gharib";
export const GHARIB_SOURCE = "السراج في بيان غريب القرآن — محمد بن عبد العزيز الخضيري";
const byPage = new Map();   // الصفحة ← {items, byGi: Map(gi → item)}

const wanted = () => storageGet(KEY, "1") !== "0";
const tajweedOn = () => document.documentElement.dataset.tajweed === "on";
/* التلوينان لا يجتمعان: ألوان التجويد تُطفئ الغريب ما دامت ظاهرة، ويعود حين تُطفأ (الاختيار المحفوظ لا يتغير). */
export const gharibOn = () => wanted() && !tajweedOn();
const isHafs = () => { const r = document.documentElement.dataset.riwaya; return !r || r === "hafs"; };

async function pageData(page) {
  if (byPage.has(page)) return byPage.get(page);
  const d = await gharibPage(page);
  if (!d) return null;
  const byGi = new Map();
  d.items.forEach((it, i) => { for (let g = it[0]; g <= it[1]; g++) byGi.set(g, { i, from: it[0], to: it[1], text: it[2], meaning: it[3], ayah: it[4] }); });
  const v = { items: d.items, byGi };
  byPage.set(page, v);
  return v;
}

/** عبارة الغريب التي فيها الكلمة gi في الصفحة، إن كانت ملوّنة الآن. */
export function gharibAt(page, gi) {
  if (!gharibOn() || !isHafs() || gi == null) return null;
  return byPage.get(Number(page))?.byGi.get(gi) || null;
}
/** عبارات غريب الصفحة كلها بترتيب المصحف: [{from, to, text, meaning, ayah}…]. */
export async function gharibOfPage(page) {
  const d = await pageData(Number(page));
  return d ? d.items.map(it => ({ from: it[0], to: it[1], text: it[2], meaning: it[3], ayah: it[4] })) : [];
}

function ensureFilters() {
  if (document.getElementById("zk-gharib")) return;
  const box = document.createElement("div");
  box.setAttribute("aria-hidden", "true");
  box.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
  box.innerHTML = `<svg width="0" height="0"><filter id="zk-gharib" color-interpolation-filters="sRGB"><feFlood flood-color="#96702D"/><feComposite in2="SourceAlpha" operator="in"/></filter><filter id="zk-gharib-d" color-interpolation-filters="sRGB"><feFlood flood-color="#E4C980"/><feComposite in2="SourceAlpha" operator="in"/></filter></svg>`;
  document.body.append(box);
}

/** يلوّن كلمات الغريب في الصفحة المرسومة (أو يزيل التلوين إن كان مطفأً أو الرواية غير حفص). */
async function decorateGharib(root) {
  const page = Number(root?.dataset.page);
  const clear = () => root.querySelectorAll(".word.gharib").forEach(w => w.classList.remove("gharib"));
  if (!page || !gharibOn() || !isHafs()) { clear(); return; }
  const d = await pageData(page);
  if (!d || !root.isConnected || root.dataset.loaded !== "1") return;
  ensureFilters();
  clear();
  for (const w of root.querySelectorAll(".word[data-gi]")) {
    if (!d.byGi.has(Number(w.dataset.gi))) continue;
    w.dataset.ink = w.textContent;
    w.classList.add("gharib");
  }
}
addPageLayer("gharib", decorateGharib);
const decorateAll = () => refreshPageLayer("gharib");

function syncButton() {
  const b = document.getElementById("gharibBtn");
  if (b) { const on = gharibOn(); b.setAttribute("aria-pressed", String(on)); b.classList.toggle("active", on); }
}

/* زر «معاني» في الرأس: يطفئ التلوين ويعيده، كزر التجويد. لحفص وحدها. */
export function initGharib() {
  const b = document.getElementById("gharibBtn");
  if (b) b.onclick = () => {
    if (!isHafs()) { showToast("معاني الغريب لرواية حفص فقط"); return; }
    const on = !gharibOn();
    storageSet(KEY, on ? "1" : "0");
    /* تشغيل الغريب وألوان التجويد ظاهرة يطفئ التجويد، كما يطفئ التجويدُ الغريب. */
    if (on && tajweedOn()) document.getElementById("tajweedBtn")?.click();
    syncButton(); decorateAll();
    showToast(on ? "تم إظهار معاني الكلمات" : "تم إخفاء معاني الكلمات");
  };
  syncButton();
  let was = tajweedOn();
  new MutationObserver(() => {
    if (tajweedOn() === was) return;
    was = tajweedOn();
    syncButton(); decorateAll();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-tajweed"] });
}
