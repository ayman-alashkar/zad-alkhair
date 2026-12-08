/* مصحف كيندل: صفحة QCF V4 تملأ الشاشة، بخط الصفحة نفسه الذي يستعمله القارئ.
   النقر على كلمة يفتح بطاقتها (card.mjs). الشريط السفلي فيه «السابقة» و«التالية»، ورقم الصفحة
   يفتح الفهرس، فلكل زر عمل واحد ظاهر. آخر صفحة تُحفظ على الجهاز. */
import { $, ar, esc, getJson, load, pad3, save, PAGER, bindPager, updatePager } from "./common.mjs";
import { SURAH_NAMES, SURAH_START_PAGES, JUZ_PAGES, surahForPage } from "../home/quran-map.mjs";
import { SURAH_HEADER_GLYPHS } from "../reader/reader-config.mjs";
import { openCard, closeCard, cardOpen } from "./card.mjs";

const TOTAL = 604;
let page = 1;
let wordIndex = null;      // "السطر:الكلمة" → gi للصفحة الحالية
let indexData = null;
const fontsAdded = {};

function fontFamily(p) { return "QCFP" + p; }
function addPageFont(p) {
  if (fontsAdded[p]) return;
  fontsAdded[p] = true;
  const file = p === 328 ? "p328.woff" : "p" + p + ".woff2";
  const style = document.createElement("style");
  style.textContent = `@font-face{font-family:"${fontFamily(p)}";src:url("/fonts/qcf-v4/${file}");font-display:block}`;
  document.head.appendChild(style);
}

function juzOf(p) {
  for (let i = 0; i < JUZ_PAGES.length; i++) if (p >= JUZ_PAGES[i][0] && p <= JUZ_PAGES[i][1]) return i + 1;
  return 30;
}

/* رقم الكلمة العام (gi) لكل كلمة في الصفحة، من data/words/index.json كما في src/reader/word-gi.mjs. */
async function loadIndex() {
  if (!indexData) indexData = await getJson("/data/words/index.json");
  return indexData;
}
function giMapFor(p) {
  const I = indexData;
  if (!I) return null;
  const map = {};
  const from = I.page_starts[Math.max(0, p - 2)];
  const to = p + 1 < I.page_starts.length ? I.page_starts[p + 1] : I.count;
  let pg = Math.max(1, p - 1);
  for (let gi = from; gi < to; gi++) {
    while (pg < TOTAL && I.page_starts[pg] <= gi) pg++;
    const qp = I.qcf_page[gi] != null ? I.qcf_page[gi] : pg;
    if (qp === p) map[I.qcf_line[gi] + ":" + I.qcf_word[gi]] = gi;
  }
  const extra = I.qcf_extra || {};
  Object.keys(extra).forEach(gi => { const e = extra[gi]; if (e[0] === p) map[e[1] + ":" + e[2]] = Number(gi); });
  return map;
}
/* صفحة بيانات الكلمة (data/words/pages) هي صفحة المصحف التي يبدأ فيها رقمها. */
export function dataPageOf(gi) {
  const I = indexData;
  let p = 1;
  while (p < TOTAL && I.page_starts[p] <= gi) p++;
  return p;
}

/* رقم السورة التي يبدأ بها العنوان: من أول آية بعده، كما في src/reader/engines/qcf.mjs. */
function headerSurah(data, li) {
  for (let i = li + 1; i < data.lines.length; i++) {
    const w = data.lines[i].words.find(x => x.verse_key);
    if (w) return Number(w.verse_key.split(":")[0]);
  }
  return Number(data.lines[li].words[0].sura) || 1;
}

async function render(p) {
  page = Math.max(1, Math.min(TOTAL, p));
  save("page", page);
  history.replaceState({ p: page }, "", "?page=" + page);
  addPageFont(page);
  const [data] = await Promise.all([getJson("/data/qcf-v4/pages/" + pad3(page) + ".json"), loadIndex()]);
  const host = $("mushaf");
  if (!data) { host.innerHTML = '<p class="msg">تعذّر تحميل الصفحة. تأكد من الاتصال ثم اضغط في الوسط وأعد المحاولة.</p>'; return; }
  wordIndex = giMapFor(page);
  const s = surahForPage(page);
  $("head-surah").textContent = "سورة " + s.name;
  $("head-juz").textContent = "الجزء " + ar(juzOf(page));
  $("foot-page").textContent = "صفحة " + ar(page);
  $("prev").disabled = page <= 1;
  $("next").disabled = page >= TOTAL;

  let html = "";
  data.lines.forEach((line, li) => {
    const first = line.words[0];
    if (first && first.type === "surah_header") {
      const sid = headerSurah(data, li);
      html += `<div class="line center header">${esc(SURAH_HEADER_GLYPHS[sid] || "")}</div>`;
      return;
    }
    if (first && first.type === "bismillah") {
      html += `<div class="line center" style="font-family:QCF4_Hafs_01">${esc(first.char)}</div>`;
      return;
    }
    const centered = data.lines.length < 15 || line.words.length < 4 ? " short" : "";
    html += `<div class="line${centered}" style="font-family:${fontFamily(page)}">` + line.words.map((w, wi) => {
      if (w.type !== "word") return `<span>${esc(w.char)}</span>`;
      return `<span class="w" data-l="${li}" data-w="${wi}" data-k="${esc(w.verse_key)}">${esc(w.char)}</span>`;
    }).join("") + "</div>";
  });
  host.innerHTML = html;
  host.className = "mushaf" + (data.lines.length < 15 ? " opening" : "");
  /* القياس بعد وصول خطوط الصفحة، وإلا قيس عرض المحارف قبل أن تُرسم فخرجت الأسطر أعرض من الشاشة. */
  host.style.visibility = "hidden";
  await fontsReady(page);
  if (Number(history.state && history.state.p || page) !== page) return;
  fit();
  host.style.visibility = "";
  prefetch(page + 1);
}

/* حجم الخط: أكبر حجم تتسع فيه أطول الأسطر عرضًا، والأسطر الخمسة عشر ارتفاعًا. */
function fontsReady(p) {
  if (!document.fonts || !document.fonts.load) return new Promise(r => setTimeout(r, 1500));
  const wait = Promise.all([
    document.fonts.load('40px "' + fontFamily(p) + '"', "\uFC41"),
    document.fonts.load('40px "QUL_SurahHeader"', "\uFC45"),
    document.fonts.load('40px "QCF4_Hafs_01"', "\uFC41"),
  ]).catch(() => null);
  return Promise.race([wait, new Promise(r => setTimeout(r, 8000))]);
}

function fit() {
  const host = $("mushaf");
  host.style.fontSize = "40px";
  host.classList.add("measure");
  let widest = 1, tall = 0;
  const lines = host.querySelectorAll(".line");
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].classList.contains("header")) widest = Math.max(widest, lines[i].scrollWidth);
    tall += lines[i].offsetHeight;
  }
  host.classList.remove("measure");
  /* الأسطر الخمسة عشر بارتفاع السطر العادي على الأقل، فلا تكبر الصفحات القصيرة أكثر من غيرها. */
  tall = Math.max(tall, 15 * 40 * 1.42);
  host.style.paddingLeft = host.style.paddingRight = "";
  const w = host.clientWidth - 56, h = host.clientHeight - 12;
  const size = Math.floor(Math.min(40 * w / widest, 40 * h * 0.97 / tall));
  host.style.fontSize = size + "px";
  /* إن حدّ الارتفاعُ الحجمَ صار السطر أقصر من الشاشة: يُضيَّق عرض الصفحة إلى طول السطر نفسه،
     فلا تتباعد الكلمات كما في صفحات السور القصيرة. */
  const side = Math.max(0, (w - widest * size / 40) / 2) + 28;
  host.style.paddingLeft = host.style.paddingRight = side + "px";
}

function prefetch(p) {
  if (p > TOTAL) return;
  getJson("/data/qcf-v4/pages/" + pad3(p) + ".json");
  addPageFont(p);
  const probe = document.createElement("span");
  probe.style.cssText = `position:absolute;visibility:hidden;font-family:${fontFamily(p)}`;
  probe.textContent = "ﱁ";
  document.body.appendChild(probe);
  setTimeout(() => probe.remove(), 3000);
}

/* ---------- القائمة: الفهرس والأجزاء والانتقال إلى صفحة ---------- */
function openMenu(view) {
  const box = $("menu");
  box.hidden = false;
  const tabs = `<div class="tabs">
    <button type="button" data-view="surahs"${view === "surahs" ? ' class="on"' : ""}>السور</button>
    <button type="button" data-view="juz"${view === "juz" ? ' class="on"' : ""}>الأجزاء</button>
    <button type="button" data-view="page"${view === "page" ? ' class="on"' : ""}>صفحة</button>
    <button type="button" data-close>إغلاق</button></div>`;
  let body = "";
  if (view === "surahs") {
    body = '<div class="grid">' + SURAH_NAMES.map((n, i) =>
      `<button type="button" data-go="${SURAH_START_PAGES[i]}"><b>${ar(i + 1)}</b> ${esc(n)}</button>`).join("") + "</div>";
  } else if (view === "juz") {
    body = '<div class="grid juz">' + JUZ_PAGES.map((j, i) =>
      `<button type="button" data-go="${j[0]}">الجزء ${ar(i + 1)}</button>`).join("") + "</div>";
  } else {
    body = `<form id="goto" class="goto"><label>رقم الصفحة (١–٦٠٤)
      <input id="goto-n" type="number" min="1" max="604" inputmode="numeric" value="${page}"></label>
      <button type="submit">اذهب</button></form>`;
  }
  box.innerHTML = tabs + `<div class="scroll">${body}</div>` + PAGER;
  updatePager(box);
  const form = $("goto");
  if (form) form.onsubmit = e => { e.preventDefault(); closeMenu(); render(Number($("goto-n").value) || page); };
}
function closeMenu() { $("menu").hidden = true; }

function onMenuClick(e) {
  const t = e.target.closest("button");
  if (!t) return;
  if (t.hasAttribute("data-close")) return closeMenu();
  if (t.dataset.view) return openMenu(t.dataset.view);
  if (t.dataset.go) { closeMenu(); render(Number(t.dataset.go)); }
}

function onPageClick(e) {
  if (cardOpen()) return;
  const word = e.target.closest(".w");
  if (word && wordIndex) {
    const gi = wordIndex[word.dataset.l + ":" + word.dataset.w];
    const [surah, ayah] = word.dataset.k.split(":").map(Number);
    if (gi != null) {
      const sel = document.querySelector(".w.sel");
      if (sel) sel.classList.remove("sel");
      word.classList.add("sel");
      openCard({ gi, page, dataPage: dataPageOf(gi), surah, ayah, go: p => { closeCard(); render(p); } });
      return;
    }
  }
}

export function initQuran() {
  const q = Number(new URLSearchParams(location.search).get("page"));
  $("mushaf").addEventListener("click", onPageClick);
  $("next").onclick = () => render(page + 1);
  $("prev").onclick = () => render(page - 1);
  $("foot-page").onclick = () => openMenu("surahs");
  $("menu").addEventListener("click", onMenuClick);
  bindPager($("menu"));
  document.addEventListener("keydown", e => {
    if (e.key === "ArrowLeft") render(page + 1);
    if (e.key === "ArrowRight") render(page - 1);
  });
  window.addEventListener("resize", fit);
  document.addEventListener("zad-kindle:card-closed", () => {
    const sel = document.querySelector(".w.sel");
    if (sel) sel.classList.remove("sel");
  });
  render(q >= 1 && q <= TOTAL ? q : load("page", 1));
}
