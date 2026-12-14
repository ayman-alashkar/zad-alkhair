/* جلسة التحفيظ: لوحة واحدة (من «قائمة الأدوات») تختار فيها القارئ، ونطاق الآيات من سورة واحدة، وتكرار
   النطاق، وتكرار الآية الواحدة، والسكتة بعد كل آية بقدر طولها، و«اختبار بعد الجلسة».
   لحفص الآن، ومع القرّاء الذين لهم ملف أو توقيت لكل آية.

   لا تكرر المشغّل: التشغيل والتكرار من playRange في transport-controls.mjs (المحرّك نفسه الذي يستعمله
   «إعدادات الاستماع»). والجديد فيها يمر بنقطتي ربط المشغّل (playbackHooks في player-state.mjs):
   - afterAyah: بعد كل آية تُنتظر السكتة = طول الآية المسموعة × المرات (بسرعة التلاوة)، والمشغّل موقوف.
     إيقاف المستخدم أو تشغيله شيئًا آخر في أثنائها يلغي الانتقال.
   - rangeEnd: حين تنتهي الجلسة، ومعها «اختبار بعد الجلسة»، يبدأ التسميع على آيات الجلسة وحدها
     (startRecite في recite.mjs)، وتُفتح صفحة أولها.
   والجلسة تنتهي وحدها إن شغّل المستخدم مقطعًا آخر (يُعرف من تغيّر السورة أو النطاق).
   الإعدادات محفوظة (zad:memorize). */
import { getVersePage, showToast } from "./mushaf.mjs";
import { maxAyah } from "./audio-sources.mjs";
import { playback, playbackHooks } from "./player-state.mjs";
import { openReciterSheet } from "./player-ui.mjs";
import { verseParts } from "./quran-structure.mjs";
import { audio } from "./reader-dom.mjs";
import { reading } from "./reader-state.mjs";
import { go, sheet } from "./reading-tools.mjs";
import { startRecite } from "./recite.mjs";
import { isSurahOnly, RECITERS } from "./reciters.mjs";
import { storageJsonGet, storageJsonSet } from "./storage.mjs";
import { audioAyahOptions, audioStartSelection, opts, playerSurahOptions, playRange } from "./transport-controls.mjs";
import { ar, escapeHtml } from "./util.mjs";

const KEY = "zad:memorize";
const LIMITS = { group: [1, 10], each: [1, 10], silence: [0, 4] };
let session = null;   // {s, from, to, silence, test}

const isHafs = () => (document.documentElement.dataset.riwaya || "hafs") === "hafs";
const perAyahReciters = () => RECITERS.filter(r => !isSurahOnly(r));
const times = n => n === 1 ? "مرة" : n === 2 ? "مرتان" : `${ar(n)} مرات`;
const label = { group: n => times(n), each: n => n === 1 ? "بدون" : times(n), silence: n => n === 0 ? "بدون" : times(n) };

/* النطاق المقترح: الآية المحددة إلى آخر سورتها في الصفحة، وإلا أول آية في الصفحة إلى آخر سورتها فيها. */
function suggestedRange() {
  const root = document.querySelector(`.page[data-page="${reading.currentPage}"]`);
  const keys = [...new Set([...(root?.querySelectorAll("[data-ayah]") || [])].map(e => e.dataset.ayah))];
  const first = reading.selectedKey || keys[0] || "1:1";
  const v = verseParts(first);
  const same = keys.map(verseParts).filter(k => k.s === v.s && k.a >= v.a);
  return { s: v.s, from: v.a, to: same.length ? Math.max(...same.map(k => k.a)) : v.a };
}

/* بعد كل آية: السكتة بقدر الآية المسموعة. false = أُلغي الانتقال (أوقف المستخدم أو شغّل غيرها). */
async function afterAyah() {
  if (!active()) return true;
  if (!session.silence) return true;
  const seg = playback.activeSegment;
  const seconds = seg ? seg.end - seg.start : (Number.isFinite(audio.duration) ? audio.duration : 0);
  if (!(seconds > 0)) return true;
  const id = playback.playbackRequestId;
  audio.pause();
  await new Promise(r => setTimeout(r, seconds * 1000 * session.silence / (playback.play.speed || 1)));
  return id === playback.playbackRequestId && playback.playbackWanted !== false;
}

/* الجلسة قائمة ما دام المشغّل على نطاقها؛ وإن شغّل المستخدم غيره تنتهي. */
function active() {
  if (!session) return false;
  const p = playback.play;
  if (p.surah === session.s && p.from === session.from && p.to === session.to) return true;
  endSession();
  return false;
}
function endSession() {
  session = null;
  playbackHooks.afterAyah = null; playbackHooks.rangeEnd = null;
}

async function rangeEnd() {
  if (!active()) return;
  const { s, from, to, test } = session;
  endSession();
  if (!test) { showToast("انتهت جلسة التحفيظ"); return; }
  const keys = []; for (let a = from; a <= to; a++) keys.push(`${s}:${a}`);
  const p = await getVersePage(keys[0]).catch(() => null);
  if (p) await go(p);
  startRecite(keys);
  showToast("انتهت الجلسة، فسمّع: المس الآية لتكشفها");
}

function helpSheet() {
  sheet("أنواع التكرار", `<div class="mz-help">
    <section><h4>تكرار نطاق الآيات</h4><p>تُتلى آيات النطاق من أولها إلى آخرها، ثم يُعاد النطاق كله بعدد المرات التي تختارها.</p></section>
    <section><h4>تكرار الآية الواحدة</h4><p>تُعاد كل آية قبل الانتقال إلى التي بعدها، حتى تثبت في الذهن.</p></section>
    <section><h4>السكتة بقدر الآية</h4><p>بعد كل آية يتوقف القارئ مدةً بطولها (أو ضعفيها…) لتردّدها بنفسك قبل الآية التالية.</p></section>
    <section><h4>اختبار بعد الجلسة</h4><p>حين تنتهي الجلسة تُخفى آياتها في المصحف، والمس أي آية لتكشفها أو تخفيها.</p></section>
  </div>`);
}

export function openMemorize() {
  if (!isHafs()) { showToast("جلسة التحفيظ لرواية حفص الآن"); return; }
  const list = perAyahReciters();
  const saved = storageJsonGet(KEY, {}) || {};
  const r0 = list.find(r => r.id === saved.reciter) || list.find(r => r.id === playback.reciter?.id) || list[0];
  const range = suggestedRange();
  const val = { group: saved.group || 3, each: saved.each || 1, silence: saved.silence ?? 1, test: saved.test !== false };
  const stepper = k => `<div class="mz-row"><span>${{ group: "تكرار نطاق الآيات", each: "تكرار الآية الواحدة", silence: "السكتة بقدر الآية" }[k]}</span>
    <div class="mz-step" data-k="${k}"><button type="button" data-d="1" aria-label="زيادة">+</button><b></b><button type="button" data-d="-1" aria-label="إنقاص">−</button></div></div>`;
  const b = sheet("جلسة التحفيظ", `<div class="settings mz">
    <div class="field"><label>القارئ</label><button type="button" class="mz-qari" id="mzQari"><span></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button></div>
    <div class="field"><label>السورة</label><select id="mzSurah">${playerSurahOptions(range.s)}</select></div>
    <div class="grid2"><div class="field"><label>من الآية</label><select id="mzFrom"></select></div><div class="field"><label>إلى الآية</label><select id="mzTo"></select></div></div>
    <div class="mz-head"><h4>التكرار</h4><button type="button" class="mz-help-btn" aria-label="شرح أنواع التكرار">؟</button></div>
    ${stepper("group")}${stepper("each")}${stepper("silence")}
    <div class="mz-row mz-test"><span>اختبار بعد الجلسة<small>تُخفى آيات الجلسة حين تنتهي لتسمّعها</small></span><button type="button" class="iconbtn rm-sw" id="mzTest" aria-label="اختبار بعد الجلسة" aria-pressed="false"></button></div>
    <button type="button" class="apply" id="mzStart">ابدأ جلسة التحفيظ</button>
  </div>`);
  b.classList.add("player-backdrop");
  const $ = s => b.querySelector(s);
  /* القارئ من نافذة القرّاء نفسها في المشغّل؛ من يقرأ السورة كاملة دون توقيت للآيات معطّل هنا. */
  let reciter = r0;
  const showQari = () => { $("#mzQari span").textContent = reciter.name; };
  showQari();
  $("#mzQari").onclick = () => openReciterSheet({
    current: reciter.id, riwayas: false,  // جلسة التحفيظ برواية حفص وحدها
    blocked: r => isSurahOnly(r) ? "لا يصلح للتحفيظ: السورة كاملة دون توقيت للآيات" : null,
    onPick: r => { reciter = r; showQari(); },
  });
  const fill = (s, from, to) => {
    $("#mzFrom").innerHTML = audioAyahOptions(s, from);
    $("#mzTo").innerHTML = opts(maxAyah(s), Math.min(to, maxAyah(s)));
  };
  fill(range.s, range.from, range.to);
  $("#mzSurah").onchange = () => { const s = Number($("#mzSurah").value) || 1; fill(s, 1, maxAyah(s)); };
  const paint = () => b.querySelectorAll(".mz-step").forEach(el => {
    const k = el.dataset.k, [lo, hi] = LIMITS[k];
    el.querySelector("b").textContent = label[k](val[k]);
    el.querySelector('[data-d="-1"]').disabled = val[k] <= lo;
    el.querySelector('[data-d="1"]').disabled = val[k] >= hi;
  });
  b.querySelectorAll(".mz-step button").forEach(btn => btn.onclick = () => {
    const k = btn.closest(".mz-step").dataset.k, [lo, hi] = LIMITS[k];
    val[k] = Math.max(lo, Math.min(hi, val[k] + Number(btn.dataset.d)));
    paint();
  });
  paint();
  const test = $("#mzTest");
  test.setAttribute("aria-pressed", String(val.test));
  b.querySelector(".mz-test").onclick = () => { val.test = !val.test; test.setAttribute("aria-pressed", String(val.test)); };
  $(".mz-help-btn").onclick = helpSheet;
  $("#mzStart").onclick = async () => {
    const s = Number($("#mzSurah").value) || 1, start = audioStartSelection(s, $("#mzFrom").value), to = Number($("#mzTo").value);
    if (to < start.ayah) { showToast("اختر نهاية بعد البداية"); return; }
    storageJsonSet(KEY, { reciter: reciter.id, group: val.group, each: val.each, silence: val.silence, test: val.test });
    b.remove();
    const p = await getVersePage(`${s}:${start.ayah}`).catch(() => null);
    if (p && p !== reading.currentPage) await go(p);
    session = { s, from: start.ayah, to, silence: val.silence, test: val.test };
    playbackHooks.afterAyah = afterAyah; playbackHooks.rangeEnd = rangeEnd;
    await playRange({ reciter, surah: s, start, to, each: val.each, group: val.group });
  };
}

export function initMemorize() {
  document.getElementById("memorizeBtn")?.addEventListener("click", openMemorize);
  /* زر المشغّل: التكرار ومن آية إلى آية صارا في جلسة التحفيظ وحدها. */
  document.getElementById("playerMemorize")?.addEventListener("click", openMemorize);
}
