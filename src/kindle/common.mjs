/* أدوات مشتركة لمصحف كيندل (/kindle/).
   متصفح Kindle Scribe نسخة من Chrome 80: لا ?. ولا ?? في الملفات المنشورة، فيحوّلها esbuild
   (target: chrome79 في scripts/build-kindle.cjs). شاشة حبر إلكتروني: لا حركة ولا ظلال. */
export { ar, esc } from "../home/format.mjs";

export const $ = id => document.getElementById(id);

const PREFIX = "zad-kindle:";
export function load(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(PREFIX + key));
    return v == null ? fallback : v;
  } catch (e) { return fallback; }
}
export function save(key, value) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch (e) {}
}

const jsonCache = {};
export function getJson(url) {
  if (!jsonCache[url]) {
    jsonCache[url] = fetch(url).then(r => (r.ok ? r.json() : null)).catch(() => null)
      .then(v => { if (v === null) delete jsonCache[url]; return v; });
  }
  return jsonCache[url];
}

export const pad3 = n => String(n).padStart(3, "0");

/* التمرير بزرّين: على كيندل لا يُضمن السحب، فالجزء الطويل (الفهرس، نص البطاقة) يتقدّم بشاشة
   في كل ضغطة. الزرّان يظهران حين لا يتسع المحتوى. */
export const PAGER = '<div class="pager"><button type="button" data-scroll="-1">▲ أعلى</button><button type="button" data-scroll="1">أسفل ▼</button></div>';
export function updatePager(box) {
  const area = box.querySelector(".scroll"), pager = box.querySelector(".pager");
  if (area && pager) pager.hidden = area.scrollHeight <= area.clientHeight + 4;
}
export function bindPager(box) {
  box.addEventListener("click", e => {
    const b = e.target.closest("[data-scroll]");
    if (!b) return;
    const area = box.querySelector(".scroll");
    area.scrollTop += Number(b.dataset.scroll) * Math.round(area.clientHeight * 0.92);
  });
}
