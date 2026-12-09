/* دوال مساعدة نقية لميزة التسميع، بلا اعتماد على DOM لتسهيل اختبارها مباشرةً. */

const ERROR_LABELS = {
  wrong_word: "كلمة مختلفة",
  omitted_word: "كلمة ساقطة",
  added_word: "كلمة زائدة",
  skipped_passage: "مقطع متجاوز",
};

const SENSITIVITY_CONFIDENCE = {
  sensitive: 0.38,
  balanced: 0.52,
  strict: 0.7,
};

export function errorClassLabel(errorClass) {
  return ERROR_LABELS[errorClass] || "تنبيه حفظ";
}

export function wordRefKey(ref) {
  if (!ref || !ref.surah || !ref.ayah || !ref.word) return "";
  return `${ref.surah}:${ref.ayah}:${ref.word}`;
}

export function compareWordRef(a, b) {
  if (a.surah !== b.surah) return a.surah - b.surah;
  if (a.ayah !== b.ayah) return a.ayah - b.ayah;
  return a.word - b.word;
}

export function buildSessionPolicy({ sensitivity = "sensitive", countSelfCorrections = false } = {}) {
  const minConfidence = SENSITIVITY_CONFIDENCE[sensitivity] ?? SENSITIVITY_CONFIDENCE.sensitive;
  return {
    confirm: { after: "next-word" },
    minConfidence,
    countSelfCorrections: Boolean(countSelfCorrections),
  };
}

export function sessionAccuracyPct(recitedWords, mistakeCount) {
  const total = Math.max(0, Number(recitedWords) || 0);
  const errors = Math.max(0, Number(mistakeCount) || 0);
  if (!total) return errors ? 0 : 100;
  return Math.max(0, Math.min(100, Math.round(((total - errors) / total) * 100)));
}

/**
 * يستخرج سياقًا مختصرًا للآية حول الكلمة المحددة (كلمتان قبلها وكلمتان بعدها) للعرض في بطاقة الخطأ.
 */
export function ayahContextSnippet(verseText, wordIndex) {
  const words = String(verseText || "").trim().split(/\s+/).filter(Boolean);
  const idx = Number(wordIndex) - 1;
  if (!words.length || !Number.isInteger(idx) || idx < 0 || idx >= words.length) {
    return { before: "", target: "", after: "" };
  }
  const start = Math.max(0, idx - 2);
  const end = Math.min(words.length, idx + 3);
  const before = (start > 0 ? "… " : "") + words.slice(start, idx).join(" ");
  const target = words[idx];
  const after = words.slice(idx + 1, end).join(" ") + (end < words.length ? " …" : "");
  return { before: before.trim(), target, after: after.trim() };
}

export function formatDurationClock(ms) {
  const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/**
 * يستخرج نطاق مقطع الحفظ (سورة واحدة من آية إلى آية) من مفاتيح الآيات الظاهرة في الصفحة.
 * يعيد null إذا كانت الصفحة تضم أكثر من سورة أو لا تحتوي على آيات صالحة، ليُستخدم التسميع الحر.
 */
export function pagePassageFromAyahs(ayahKeys) {
  let surah = null;
  let fromAyah = Infinity;
  let toAyah = 0;
  for (const key of ayahKeys || []) {
    const [sRaw, aRaw] = String(key || "").split(":");
    const s = Number(sRaw);
    const a = Number(aRaw);
    if (!Number.isInteger(s) || !Number.isInteger(a) || s < 1 || a < 1) continue;
    if (surah === null) surah = s;
    else if (surah !== s) return null;
    if (a < fromAyah) fromAyah = a;
    if (a > toAyah) toAyah = a;
  }
  if (surah === null || !toAyah || fromAyah > toAyah) return null;
  return { surah, fromAyah, toAyah };
}

export function loadStageLabel(stage) {
  if (stage === "reference") return "تجهيز الفهرس الصوتي للقرآن";
  if (stage === "model") return "تنزيل نموذج التسميع (يُحفظ للعمل دون اتصال)";
  if (stage === "init" || stage === "warmup") return "تهيئة محرك التسميع على جهازك";
  return "تجهيز محرك التسميع";
}

export function microphoneErrorMessage(err) {
  if (!err) return "تعذّر تشغيل التسميع الصوتي.";
  if (err.name === "AbortError") return "تم إلغاء تجهيز التسميع.";
  const reason = err.reason || err.code || "";
  if (reason === "denied" || err.name === "NotAllowedError") {
    return "تم رفض إذن الميكروفون. اسمح للموقع باستخدام الميكروفون من إعدادات المتصفح ثم أعد المحاولة.";
  }
  if (reason === "unavailable" || err.name === "NotFoundError") {
    return "لم يُعثر على ميكروفون متاح على هذا الجهاز.";
  }
  if (reason === "insecure-context") {
    return "يتطلب التسميع الصوتي اتصالًا آمنًا (HTTPS).";
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return "يتطلب التسميع اتصالًا بالإنترنت في المرة الأولى لتنزيل النموذج، ثم يعمل دون اتصال.";
  }
  const detail = String(err.message || err.name || "").trim();
  if (detail) {
    const shortDetail = detail.length > 140 ? `${detail.slice(0, 140)}…` : detail;
    return `تعذّر تشغيل محرك التسميع (${shortDetail}).`;
  }
  return "تعذّر تشغيل محرك التسميع. تحقق من الاتصال وأعد المحاولة.";
}
