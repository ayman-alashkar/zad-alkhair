/* رئيسية كيندل: التاريخ، ومواقيت الصلاة، وروابط المصحف والأذكار والختمات.
   الحساب نفسه الذي في التطبيق (prayer.mjs بمكتبة adhan، والتقويم الهجري من prayer-screen.mjs
   مع تصحيحات data/hijri-adjustments.json)، والإعداد في المفتاح نفسه zad:prayer. */
import { $, ar, esc, load } from "./common.mjs";
import { fmtClockG } from "../home/format.mjs";
import { PT_LANDS, PT_ORDER, ptGet, ptTimes, ptFmt, ptCurrent, ptNext, ptName, dateISOInZone } from "../home/prayer.mjs";
import { zpHijriLong, zpTodayNoon, onDatesChange } from "../home/prayer-screen.mjs";
import { surahForPage } from "../home/quran-map.mjs";

function drawDate() {
  const cfg = ptGet();
  const tz = cfg ? cfg.tz : undefined;
  $("date-g").textContent = fmtClockG(dateISOInZone(new Date(), tz || Intl.DateTimeFormat().resolvedOptions().timeZone));
  $("date-h").textContent = zpHijriLong(zpTodayNoon(tz));
}

function drawPrayer() {
  const cfg = ptGet();
  const box = $("prayer");
  if (!cfg) {
    box.innerHTML = '<p>لم تُختر مدينة بعد.</p><button type="button" id="pt-set" class="btn">اختر مدينتك</button>';
    $("pt-set").onclick = setup;
    return;
  }
  let t, cur, next;
  try { t = ptTimes(cfg); cur = ptCurrent(cfg); next = ptNext(cfg); } catch (e) { return setup(); }
  box.innerHTML = `<div class="pt-city">${esc(cfg.city)} <button type="button" id="pt-set" class="link">تغيير</button></div>
    <table class="pt">${PT_ORDER.map(k => {
      const cls = (k === cur ? "now" : "") + (next.today && k === next.key ? " next" : "");
      const tag = k === cur ? " <small>الآن</small>" : next.today && k === next.key ? " <small>القادمة</small>" : "";
      return `<tr class="${cls}"><td>${esc(ptName(k, t[k], cfg.tz))}${tag}</td><td>${ptFmt(t[k], cfg.tz)}</td></tr>`;
    }).join("")}</table>`;
  $("pt-set").onclick = setup;
}

/* اختيار المدينة: البلدان والمدن وطرق الحساب نفسها التي في التطبيق. */
function setup() {
  const cur = ptGet();
  let li = cur ? Math.max(0, PT_LANDS.findIndex(L => L[0] === cur.land)) : 0;
  const box = $("prayer");
  const draw = () => {
    const L = PT_LANDS[li];
    const ci = cur && cur.land === L[0] ? Math.max(0, L[3].findIndex(c => c[0] === cur.city)) : 0;
    box.innerHTML = `<form id="pt-form" class="form">
      <label>البلد<select id="pt-land">${PT_LANDS.map((x, i) => `<option value="${i}"${i === li ? " selected" : ""}>${esc(x[0])}</option>`).join("")}</select></label>
      <label>المدينة<select id="pt-city">${L[3].map((c, i) => `<option value="${i}"${i === ci ? " selected" : ""}>${esc(c[0])}</option>`).join("")}</select></label>
      <label>المذهب (يؤثّر في وقت العصر وحده)<select id="pt-madhab">
        <option value="Shafi">الجمهور: الشافعي والمالكي والحنبلي</option>
        <option value="Hanafi"${cur && cur.madhab === "Hanafi" ? " selected" : ""}>الحنفي</option></select></label>
      <button type="submit" class="btn">احفظ</button></form>`;
    $("pt-land").onchange = e => { li = Number(e.target.value); draw(); };
    $("pt-form").onsubmit = e => {
      e.preventDefault();
      const L2 = PT_LANDS[li], c = L2[3][Number($("pt-city").value)];
      const method = cur && cur.land === L2[0] ? cur.method : L2[2];
      try {
        localStorage.setItem("zad:prayer", JSON.stringify({ land: L2[0], city: c[0], lat: c[1], lng: c[2], tz: c[3] || L2[1], method, madhab: $("pt-madhab").value }));
      } catch (err) {}
      drawDate();
      drawPrayer();
    };
  };
  draw();
}

function drawContinue() {
  const p = load("page", 0);
  if (!p) return;
  $("continue").innerHTML = `تابع من صفحة ${ar(p)} · سورة ${esc(surahForPage(p).name)}`;
  $("continue").href = "/kindle/quran/?page=" + p;
  $("continue").hidden = false;
}

export function initHome() {
  drawDate();
  drawPrayer();
  drawContinue();
  onDatesChange(drawDate);
  /* الصفحة قد تبقى مفتوحة: يُعاد رسم المواقيت كل دقيقة دون حركة. */
  setInterval(() => { drawDate(); if (ptGet() && !$("pt-form")) drawPrayer(); }, 60000);
}
