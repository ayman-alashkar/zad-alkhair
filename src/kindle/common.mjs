/* أدوات مشتركة لنسخة كيندل (/kindle/).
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
