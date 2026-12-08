/* بطاقة الكلمة في مصحف كيندل: الأقسام نفسها التي في القارئ وبياناتها (src/reader/card/data.mjs)،
   عدا القراءات والاستماع. تُفتح بنقرة على الكلمة، وتملأ الشاشة. */
import { $, ar, esc, PAGER, bindPager, updatePager } from "./common.mjs";
import { SURAH_NAMES } from "../home/quran-map.mjs";
import { wordLayers, tafsirRecord, ayahIrab, nuzool, fawaed, surahGoals, mutashabihatFor, TAFSIRS } from "../reader/card/data.mjs";

const CENTER = "مركز تفسير للدراسات القرآنية";
const TAFSIR_SOURCE = {
  "al-mukhtasar": `المختصر في تفسير القرآن الكريم، ${CENTER}`,
  "al-saadi": `تفسير السعدي، عن ${CENTER}`,
  "al-wajeez": "التفسير الوجيز، د. وهبة الزحيلي",
  "al-baghawi": `معالم التنزيل للبغوي، عن ${CENTER}`,
  "al-qurtubi": "الجامع لأحكام القرآن للقرطبي، عن ترتيل (مكتبة QUL)",
};
const SECTIONS = [
  ["meaning", "المعنى"], ["sarf", "التصريف"], ["irab", "الإعراب"],
  ["tafsir", "التفسير"], ["ayah-irab", "إعراب الآية"], ["nuzool", "أسباب النزول"],
  ["mutashabihat", "المتشابهات"], ["page", "الفوائد والمقاصد"],
];
const BOOK_KEY = "zad:tafsir-book";   // الاختيار نفسه الذي يحفظه القارئ
let book = "al-wajeez";
try { const b = localStorage.getItem(BOOK_KEY); if (TAFSIRS.some(t => t.id === b)) book = b; } catch (e) {}

let ctx = null;
let section = "meaning";

export const cardOpen = () => !$("card").hidden;
export function closeCard() {
  $("card").hidden = true;
  document.dispatchEvent(new Event("zad-kindle:card-closed"));
}

const paras = text => String(text).split(/\n+/).filter(Boolean).map(t => `<p>${esc(t)
  .replace(/_([^_\n]+)_/g, "<b>$1</b>")
  .replace(/\[\[([^\]]+)\]\]/g, '<small>($1)</small>')}</p>`).join("");
const ref = (s, a) => `سورة ${SURAH_NAMES[s - 1]} · الآية ${ar(a)}`;
const none = text => `<p class="none">${text}</p>`;
const source = text => `<p class="source">المصدر: ${esc(text)}</p>`;

async function body() {
  const c = ctx;
  if (section === "meaning" || section === "sarf" || section === "irab") {
    const L = await wordLayers(c.dataPage, c.gi);
    return L && L[section] ? paras(L[section]) + source(CENTER) : none("لا يوجد في هذا القسم شيء لهذه الكلمة.");
  }
  if (section === "tafsir") {
    const chips = '<div class="chips">' + TAFSIRS.map(t =>
      `<button type="button" data-book="${t.id}"${t.id === book ? ' class="on"' : ""}>${esc(t.label)}</button>`).join("") + "</div>";
    const r = await tafsirRecord(book, c.surah, c.ayah);
    if (!r) return chips + none("تعذّر تحميل التفسير الآن.");
    const range = r.to > r.from ? `<p class="note">تفسير الآيات ${ar(r.from)}–${ar(r.to)} معًا</p>` : "";
    return chips + range + paras(r.text) + source(TAFSIR_SOURCE[book]);
  }
  if (section === "ayah-irab") {
    const t = await ayahIrab(c.surah, c.ayah);
    return t ? paras(t) + source(CENTER) : none("لا يوجد إعراب لهذه الآية.");
  }
  if (section === "nuzool") {
    const t = await nuzool(c.surah, c.ayah);
    return t ? paras(t) + source(CENTER) : none("لا يُذكر لهذه الآية سبب نزول.");
  }
  if (section === "mutashabihat") {
    const list = await mutashabihatFor(c.gi);
    if (!list.length) return none("لا متشابهات لهذه الكلمة.");
    return list.map(ph => '<div class="occ">' + ph.occ.map(o => {
      const here = c.gi >= o.a && c.gi <= o.b;
      return `<button type="button" class="occ-row${here ? " here" : ""}" data-go="${o.page}">
        <span class="occ-text">${esc(o.words.join(" "))}</span>
        <span class="occ-ref">${esc(ref(o.surah, o.ayah))} · صفحة ${ar(o.page)}</span></button>`;
    }).join("") + "</div>").join("") + source("ترتيل (Tarteel)، مكتبة QUL");
  }
  const [F, G] = await Promise.all([fawaed(c.page), surahGoals(c.surah)]);
  let html = "";
  if (F.length) html += `<h3>من فوائد الصفحة ${ar(c.page)}</h3>` + F.map(f => `<p>${esc(f)}</p>`).join("");
  if (G) html += `<h3>مقاصد سورة ${esc(SURAH_NAMES[c.surah - 1])}</h3><p>${esc(G)}</p>`;
  return html ? html + source(CENTER) : none("لا يوجد شيء لهذه الصفحة.");
}

async function draw() {
  const box = $("card");
  const L = await wordLayers(ctx.dataPage, ctx.gi);
  box.innerHTML = `<div class="card-head">
      <div><div class="card-word">${esc(L ? L.text : "")}</div><div class="card-ref">${esc(ref(ctx.surah, ctx.ayah))}</div></div>
      <button type="button" data-close>إغلاق</button></div>
    <div class="tabs">${SECTIONS.map(s => `<button type="button" data-sec="${s[0]}"${s[0] === section ? ' class="on"' : ""}>${s[1]}</button>`).join("")}</div>
    <div class="card-body scroll" id="card-body"><p class="none">…</p></div>${PAGER}`;
  updatePager(box);
  const want = section;
  const html = await body();
  if (want === section && cardOpen()) { $("card-body").innerHTML = html; updatePager(box); }
}

function onClick(e) {
  const t = e.target.closest("button");
  if (!t) return;
  if (t.hasAttribute("data-close")) return closeCard();
  if (t.dataset.sec) { section = t.dataset.sec; return draw(); }
  if (t.dataset.book) {
    book = t.dataset.book;
    try { localStorage.setItem(BOOK_KEY, book); } catch (err) {}
    return draw();
  }
  if (t.dataset.go) ctx.go(Number(t.dataset.go));
}

export function openCard(c) {
  ctx = c;
  const box = $("card");
  if (!box.dataset.bound) { box.addEventListener("click", onClick); bindPager(box); box.dataset.bound = "1"; }
  box.hidden = false;
  draw();
}
