/* تقدّم القارئ في جزئه من الختمة، تعرضه بطاقة «اليوم» (today.mjs) ولوحة الختمة (views.mjs). */
import { ar } from "./format.mjs";

export const ZT_JUZ_PROGRESS = "zad:juz-progress-v1";   /* يكتبه القارئ */
export function ztReadJson(key) { try { return JSON.parse(localStorage.getItem(key) || "null"); } catch (_) { return null; } }

const ZT_ORDINALS = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر"];
/* «جزؤك الثالث من ٥ أجزاء» حين يكون للقارئ أكثر من جزء. */
export function ztJuzOrder(k, n) {
  const count = n === 2 ? "جزأين" : n <= 10 ? `${ar(n)} أجزاء` : `${ar(n)} جزءًا`;
  return k <= 10 ? `جزؤك ${ZT_ORDINALS[k - 1]} من ${count}` : `جزؤك رقم ${ar(k)} من ${count}`;
}
