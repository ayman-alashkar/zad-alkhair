/* علامة التوقف: علامة واحدة على مستوى الآية، توضع بلمسة على رقم الآية وتنتقل حيث توضع (كما في
   «مصحف المدينة»). مستقلة عن علامات الصفحة الثلاث (القراءة والحفظ والمراجعة في reading-tools.mjs).
   تُحفظ في zad:stop-mark بصيغة {page, ayah: «سورة:آية»، savedAt}، وتزامنها مجموعة bookmarks.pages
   في src/shared/account-sync.mjs. في حفص يصير رقم الآية وسامًا أخضر برقم وزخرفة ذهبية، وفي الروايات يُلوَّن رقمها. */

const KEY = "zad:stop-mark";

export function stopMark() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    return v && typeof v.ayah === "string" && Number(v.page) >= 1 ? v : null;
  } catch { return null; }
}

/** يضع العلامة ({page, ayah}) أو يزيلها (null). يرجع false إن تعذّر الحفظ. */
export function setStopMark(v) {
  try {
    if (v) localStorage.setItem(KEY, JSON.stringify({ page: Number(v.page), ayah: v.ayah, savedAt: Number(v.savedAt) || Date.now() }));
    else localStorage.removeItem(KEY);
  } catch { return false; }
  decorateAllStopMarks();
  return true;
}

export function decorateStopMark(root) {
  root.querySelectorAll(".stop-mark").forEach(e => e.classList.remove("stop-mark"));
  const m = stopMark();
  if (!m) return;
  const k = String(m.ayah).replace(/[^0-9:]/g, "");
  root.querySelectorAll(`.word.end[data-ayah="${k}"], .dk-end[data-ayah="${k}"]`).forEach(e => {
    e.classList.add("stop-mark");
    if (e.classList.contains("word")) medallion(e);
  });
}

/* في حفص رقم الآية حرف في خط QCF: يُرسم في canvas ويُقاس حبره، فيوضع الوسام الأخضر في مركز زخرفته تمامًا
   (بوحدة em، فيتبع تكبير الصفحة)، ويُرسم الحرف فوقه ذهبيًّا بمرشّح (data-ink). */
function medallion(el) {
  ensureFilter();
  el.dataset.ink = el.textContent;
  const draw = () => {
    const cs = getComputedStyle(el), fs = parseFloat(cs.fontSize), r = el.getBoundingClientRect();
    if (!fs || !r.width) return;
    const k = 3, c = document.createElement("canvas");
    c.width = Math.ceil(r.width * k); c.height = Math.ceil(r.height * k);
    const x = c.getContext("2d");
    const probe = document.createElement("span");
    probe.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline";
    el.appendChild(probe); const base = probe.getBoundingClientRect().top - r.top; probe.remove();
    x.scale(k, k); x.font = `${cs.fontSize} ${cs.fontFamily}`; x.fillText(el.dataset.ink, 0, base);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    let x0 = c.width, x1 = -1, y0 = c.height, y1 = -1;
    for (let y = 0; y < c.height; y++) for (let i = 0; i < c.width; i++)
      if (d[(y * c.width + i) * 4 + 3] > 40) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return;
    const em = v => (v / k / fs).toFixed(3) + "em";
    el.style.setProperty("--sm-x", em((x0 + x1) / 2));
    el.style.setProperty("--sm-y", em((y0 + y1) / 2));
    el.style.setProperty("--sm-r", em(Math.min(x1 - x0, y1 - y0) / 2 * .9));
  };
  if (document.fonts?.check?.(`16px ${getComputedStyle(el).fontFamily}`) === false) document.fonts.ready.then(() => requestAnimationFrame(draw));
  else requestAnimationFrame(draw);
}
function ensureFilter() {
  if (document.getElementById("zk-stop")) return;
  const box = document.createElement("div");
  box.setAttribute("aria-hidden", "true");
  box.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
  box.innerHTML = '<svg width="0" height="0"><filter id="zk-stop" color-interpolation-filters="sRGB"><feFlood flood-color="#E4C980"/><feComposite in2="SourceAlpha" operator="in"/></filter></svg>';
  document.body.append(box);
}

function decorateAllStopMarks() {
  document.querySelectorAll('.page[data-loaded="1"]').forEach(decorateStopMark);
}

/* المزامنة أو تبويب آخر قد يغيّر العلامة. */
window.addEventListener("storage", e => { if (e.key === KEY || e.key === null) decorateAllStopMarks(); });
