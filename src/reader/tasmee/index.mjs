/* ميزة التسميع الصوتي المعزولة (Tilawa v2).
   - لا تُحمّل أي ملفات من Tilawa أو ONNX إلا عند ضغط زر «تسميع».
   - لا تغيّر بنية المصحف أو خطوطه؛ تضيف أصنافًا بصرية مؤقتة فقط وتزيلها كاملةً عند الإغلاق.
   - الصوت يبقى على جهاز المستخدم بالكامل (On-device). */
import { ensurePage, getVersePage, showToast } from "../mushaf.mjs";
import { reading } from "../reader-state.mjs";
import { updatePage } from "../reading-tools.mjs";
import { riwaya } from "../riwaya.mjs";
import { ar } from "../util.mjs";
import { uthmaniVerse } from "../uthmani.mjs";
import { surahName } from "../card/sections/util.mjs";
import {
  ayahContextSnippet,
  buildSessionPolicy,
  compareWordRef,
  errorClassLabel,
  formatDurationClock,
  loadStageLabel,
  microphoneErrorMessage,
  pagePassageFromAyahs,
  sessionAccuracyPct,
  wordRefKey,
} from "./helpers.mjs";

const ENGINE_URL = `/quran/runtime/tasmee-engine.mjs?v=${__TASMEE_ENGINE_VERSION__}`;
const PREFS_KEY = "zad:tasmee-prefs";

let engineModulePromise = null;
let tilawaInstance = null;
let tilawaTierLoaded = null;

function loadPrefs() {
  const defaults = {
    maskMode: "hide", // "hide" | "ghost" | "none"
    freeMode: false,
    sensitivity: "sensitive",
    tier: "auto",
    countSelfCorrections: false,
  };
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || "null");
    if (raw && typeof raw === "object") {
      if (typeof raw.maskEnabled === "boolean" && !raw.maskMode) {
        raw.maskMode = raw.maskEnabled ? "hide" : "none";
      }
      return { ...defaults, ...raw };
    }
  } catch (_) {}
  return defaults;
}

function savePrefs(prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch (_) {}
}

function loadEngineModule() {
  if (!engineModulePromise) {
    engineModulePromise = import(/* @vite-ignore */ ENGINE_URL).catch(err => {
      engineModulePromise = null;
      throw err;
    });
  }
  return engineModulePromise;
}

/** يجمع عناصر كلمات كل آية على الصفحة بالترتيب (باستثناء فواصل الآيات .end). */
function pageWordGroups(pageRoot) {
  const byAyah = new Map();
  if (!pageRoot) return byAyah;
  for (const el of pageRoot.querySelectorAll(".word:not(.end)[data-ayah]")) {
    const key = el.dataset.ayah;
    if (!key) continue;
    let list = byAyah.get(key);
    if (!list) { list = []; byAyah.set(key, list); }
    const gi = el.dataset.gi;
    const prev = list[list.length - 1];
    if (gi && prev && prev.gi === gi) {
      prev.els.push(el);
    } else {
      list.push({ gi: gi || null, els: [el] });
    }
  }
  return byAyah;
}

function activePageRoot() {
  return document.querySelector(`.page[data-page="${reading.currentPage}"]`);
}

function wordElementsForRef(pageRoot, ref) {
  if (!pageRoot || !ref) return [];
  const groups = pageWordGroups(pageRoot).get(`${ref.surah}:${ref.ayah}`);
  if (!groups) return [];
  const entry = groups[ref.word - 1];
  return entry ? entry.els : [];
}

function pageAyahKeys(pageRoot) {
  if (!pageRoot) return [];
  const seen = new Set();
  for (const el of pageRoot.querySelectorAll(".word:not(.end)[data-ayah]")) {
    if (el.dataset.ayah) seen.add(el.dataset.ayah);
  }
  return [...seen];
}

function escHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function initTasmee() {
  const btn = document.getElementById("tasmeeBtn");
  if (!btn) return;

  const prefs = loadPrefs();
  let dock = null;
  let sheet = null;
  let open = false;
  let listening = false;
  let activeSession = null;
  let activeMic = null;
  let unsubSession = null;
  let loadAbort = null;
  let wakeLock = null;
  let lastCursorRef = null;
  let pageSwitchPending = false;
  let sheetTab = null; // null | "review" | "settings"
  let toastTimer = null;
  let timerInterval = null;
  let sessionStartMs = 0;
  let lastElapsedMs = 0;
  let lastScrollKey = "";
  const revealedKeys = new Set();
  const recitedAyahs = new Set();
  const mistakeMap = new Map();

  function syncBtnVisibility() {
    const isHafs = riwaya() === "hafs";
    btn.hidden = !isHafs;
    if (!isHafs && open) closeTasmee();
  }

  async function acquireWakeLock() {
    try {
      if ("wakeLock" in navigator && !wakeLock) {
        wakeLock = await navigator.wakeLock.request("screen");
        wakeLock.addEventListener("release", () => { wakeLock = null; }, { once: true });
      }
    } catch (_) {}
  }

  function releaseWakeLock() {
    const wl = wakeLock;
    wakeLock = null;
    if (wl) wl.release().catch(() => {});
  }

  function clearPageMarks() {
    document.querySelectorAll(".page.ts-mask,.page.ts-mask-ghost").forEach(p => {
      p.classList.remove("ts-mask", "ts-mask-ghost");
    });
    document.querySelectorAll(".word.ts-revealed,.word.ts-current,.word.ts-mistake,.word.ts-peek,.word.ts-flash").forEach(w => {
      w.classList.remove("ts-revealed", "ts-current", "ts-mistake", "ts-peek", "ts-flash");
    });
  }

  function scrollCurrentIntoView(root) {
    const curKey = wordRefKey(lastCursorRef);
    if (!curKey || curKey === lastScrollKey) return;
    const els = wordElementsForRef(root, lastCursorRef);
    const target = els[0];
    if (!target) return;
    lastScrollKey = curKey;
    const rect = target.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    if (rect.top < vh * 0.14 || rect.bottom > vh * 0.72) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function applyMarksToCurrentPage() {
    const root = activePageRoot();
    if (!root) return;
    document.querySelectorAll(".page.ts-mask,.page.ts-mask-ghost").forEach(p => {
      if (p !== root) p.classList.remove("ts-mask", "ts-mask-ghost");
    });
    const masking = open && prefs.maskMode !== "none";
    root.classList.toggle("ts-mask", masking);
    root.classList.toggle("ts-mask-ghost", masking && prefs.maskMode === "ghost");

    const groups = pageWordGroups(root);
    const mistakeKeys = new Set();
    for (const m of mistakeMap.values()) {
      const k = wordRefKey(m.ref);
      if (k) mistakeKeys.add(k);
    }
    const currentKey = wordRefKey(lastCursorRef);

    for (const [ayahKey, list] of groups.entries()) {
      const [s, a] = ayahKey.split(":").map(Number);
      for (let idx = 0; idx < list.length; idx++) {
        const key = `${s}:${a}:${idx + 1}`;
        const isCurrent = key === currentKey;
        const isRevealed = revealedKeys.has(key);
        const isMistake = mistakeKeys.has(key);
        for (const el of list[idx].els) {
          el.classList.toggle("ts-revealed", !!isRevealed);
          el.classList.toggle("ts-current", isCurrent);
          el.classList.toggle("ts-mistake", isMistake);
        }
      }
    }
    if (listening && lastCursorRef) scrollCurrentIntoView(root);
  }

  function revealSpanOnCurrentPage(startRef, endRef) {
    const root = activePageRoot();
    if (!root || !startRef || !endRef) return;
    const lo = compareWordRef(startRef, endRef) <= 0 ? startRef : endRef;
    const hi = compareWordRef(startRef, endRef) <= 0 ? endRef : startRef;
    const groups = pageWordGroups(root);
    for (const [ayahKey, list] of groups.entries()) {
      const [s, a] = ayahKey.split(":").map(Number);
      for (let idx = 0; idx < list.length; idx++) {
        const ref = { surah: s, ayah: a, word: idx + 1 };
        if (compareWordRef(ref, lo) >= 0 && compareWordRef(ref, hi) <= 0) {
          revealedKeys.add(`${s}:${a}:${idx + 1}`);
        }
      }
    }
  }

  function peekNextWord() {
    const root = activePageRoot();
    if (!root) return;
    const groups = pageWordGroups(root);
    let foundNext = null;
    for (const [ayahKey, list] of groups.entries()) {
      const [s, a] = ayahKey.split(":").map(Number);
      for (let idx = 0; idx < list.length; idx++) {
        const key = `${s}:${a}:${idx + 1}`;
        const ref = { surah: s, ayah: a, word: idx + 1 };
        if (lastCursorRef && compareWordRef(ref, lastCursorRef) <= 0) continue;
        if (!revealedKeys.has(key)) {
          foundNext = { key, els: list[idx].els };
          break;
        }
      }
      if (foundNext) break;
    }
    if (!foundNext) return;
    revealedKeys.add(foundNext.key);
    for (const el of foundNext.els) {
      el.classList.add("ts-peek", "ts-flash");
      setTimeout(() => el.classList.remove("ts-flash"), 900);
    }
    applyMarksToCurrentPage();
  }

  function setStatus(text, tone = "") {
    if (!dock) return;
    const el = dock.querySelector(".ts-status");
    if (!el) return;
    el.textContent = text;
    el.dataset.tone = tone;
  }

  function updateWave(db) {
    if (!dock) return;
    const bars = dock.querySelectorAll(".ts-wave i");
    if (!bars.length) return;
    if (db === null) {
      bars.forEach(b => { b.style.height = "22%"; });
      return;
    }
    const level = Math.max(0.08, Math.min(1, (db + 56) / 42));
    const weights = [0.55, 0.85, 1, 0.72, 0.94, 0.65, 0.45];
    bars.forEach((b, i) => {
      const h = Math.round(18 + level * weights[i % weights.length] * 82);
      b.style.height = `${Math.min(100, h)}%`;
    });
  }

  function startTimer() {
    stopTimer();
    sessionStartMs = Date.now();
    lastElapsedMs = 0;
    const el = dock?.querySelector(".ts-timer");
    if (el) el.textContent = "٠٠:٠٠";
    timerInterval = setInterval(() => {
      lastElapsedMs = Date.now() - sessionStartMs;
      if (el) el.textContent = ar(formatDurationClock(lastElapsedMs));
    }, 500);
  }

  function stopTimer() {
    if (timerInterval) {
      lastElapsedMs = sessionStartMs ? Date.now() - sessionStartMs : lastElapsedMs;
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  function showMistakeToast(entry) {
    if (!dock || !entry) return;
    const toast = dock.querySelector(".ts-toast");
    if (!toast) return;
    clearTimeout(toastTimer);
    const wordHint = entry.wordText ? ` «${entry.wordText}»` : "";
    const ayahHint = entry.ref?.ayah ? ` · آية ${ar(entry.ref.ayah)}` : "";
    toast.innerHTML = `<strong>${escHtml(errorClassLabel(entry.errorClass))}</strong><span>${escHtml(wordHint + ayahHint)}</span>`;
    toast.hidden = false;
    toast.classList.add("show");
    try { navigator.vibrate?.([35, 25, 35]); } catch (_) {}
    toastTimer = setTimeout(() => {
      toast.classList.remove("show");
      toast.hidden = true;
    }, 3600);
  }

  function setProgress(fraction, visible) {
    if (!dock) return;
    const wrap = dock.querySelector(".ts-progress");
    const fill = dock.querySelector(".ts-progress-fill");
    if (!wrap || !fill) return;
    wrap.hidden = !visible;
    const pct = Math.max(0, Math.min(100, Math.round((fraction || 0) * 100)));
    fill.style.width = `${pct}%`;
  }

  function updateMistakeBadge() {
    if (!dock) return;
    const badge = dock.querySelector(".ts-mistakes");
    if (!badge) return;
    const count = mistakeMap.size;
    badge.classList.toggle("has-err", count > 0);
    badge.textContent = count === 0 ? "٠" : ar(count);
  }

  async function jumpToRef(ref) {
    if (!ref?.surah || !ref?.ayah) return;
    sheetTab = null;
    renderSheet();
    const key = `${ref.surah}:${ref.ayah}`;
    let root = activePageRoot();
    if (!root || !root.querySelector(`.word[data-ayah="${key}"]`)) {
      const targetPage = await getVersePage(key);
      if (targetPage && targetPage !== reading.currentPage) {
        reading.currentPage = targetPage;
        await ensurePage(targetPage);
        updatePage(true, false);
        applyMarksToCurrentPage();
        root = activePageRoot();
      }
    }
    const els = wordElementsForRef(root, ref);
    if (!els.length) return;
    els[0].scrollIntoView({ behavior: "smooth", block: "center" });
    for (const el of els) {
      el.classList.add("ts-peek", "ts-flash");
      setTimeout(() => el.classList.remove("ts-flash"), 1600);
    }
  }

  function buildSheet() {
    if (sheet) return sheet;
    const el = document.createElement("aside");
    el.className = "ts-sheet";
    el.hidden = true;
    el.setAttribute("aria-label", "تفاصيل التسميع");
    el.innerHTML = `
      <div class="ts-sheet-bar"><i class="ts-sheet-handle"></i></div>
      <div class="ts-sheet-head">
        <div class="ts-tabs">
          <button type="button" class="ts-tab" data-tab="review">مراجعة التلاوة</button>
          <button type="button" class="ts-tab" data-tab="settings">الإعدادات</button>
        </div>
        <button type="button" class="ts-sheet-close" aria-label="إغلاق اللوحة">✕</button>
      </div>
      <div class="ts-sheet-body"></div>
    `;
    el.querySelector(".ts-sheet-close").addEventListener("click", () => {
      sheetTab = null;
      renderSheet();
    });
    el.querySelectorAll(".ts-tab").forEach(t => {
      t.addEventListener("click", () => {
        sheetTab = t.dataset.tab;
        renderSheet();
      });
    });
    document.body.appendChild(el);
    sheet = el;
    return el;
  }

  function renderSheet() {
    if (!sheet) buildSheet();
    const visible = open && Boolean(sheetTab);
    sheet.hidden = !visible;
    sheet.classList.toggle("show", visible);
    dock?.querySelector(".ts-mistakes")?.classList.toggle("active", sheetTab === "review");
    dock?.querySelector(".ts-settings-btn")?.classList.toggle("active", sheetTab === "settings");
    if (!visible) return;

    sheet.querySelectorAll(".ts-tab").forEach(t => {
      t.classList.toggle("active", t.dataset.tab === sheetTab);
    });
    const body = sheet.querySelector(".ts-sheet-body");

    if (sheetTab === "settings") {
      body.innerHTML = `
        <div class="ts-sec">
          <div class="ts-sec-label">طريقة إخفاء المصحف</div>
          <div class="ts-seg" data-pref="maskMode">
            <button type="button" data-val="hide" class="${prefs.maskMode === "hide" ? "active" : ""}">إخفاء كامل</button>
            <button type="button" data-val="ghost" class="${prefs.maskMode === "ghost" ? "active" : ""}">تعتيم خفيف</button>
            <button type="button" data-val="none" class="${prefs.maskMode === "none" ? "active" : ""}">بلا إخفاء</button>
          </div>
        </div>
        <div class="ts-sec">
          <div class="ts-sec-label">نطاق التسميع</div>
          <div class="ts-seg" data-pref="freeMode">
            <button type="button" data-val="false" class="${!prefs.freeMode ? "active" : ""}">تسميع الصفحة</button>
            <button type="button" data-val="true" class="${prefs.freeMode ? "active" : ""}">تلاوة حرة</button>
          </div>
        </div>
        <div class="ts-sec">
          <div class="ts-sec-label">حساسية التصحيح</div>
          <div class="ts-seg" data-pref="sensitivity">
            <button type="button" data-val="sensitive" class="${prefs.sensitivity === "sensitive" ? "active" : ""}">دقيقة</button>
            <button type="button" data-val="balanced" class="${prefs.sensitivity === "balanced" ? "active" : ""}">متوازنة</button>
            <button type="button" data-val="strict" class="${prefs.sensitivity === "strict" ? "active" : ""}">صارمة</button>
          </div>
        </div>
        <div class="ts-sec">
          <div class="ts-sec-label">نموذج التعرّف الصوتي</div>
          <div class="ts-seg" data-pref="tier">
            <button type="button" data-val="auto" class="${prefs.tier === "auto" ? "active" : ""}">سريع (٢٥ م.ب)</button>
            <button type="button" data-val="full" class="${prefs.tier === "full" ? "active" : ""}">فائق الدقة (٦٨ م.ب)</button>
          </div>
        </div>
        <label class="ts-toggle-row">
          <span>احتساب الأخطاء التي يصححها القارئ فورًا</span>
          <input type="checkbox" class="ts-self-corr" ${prefs.countSelfCorrections ? "checked" : ""}>
        </label>
      `;
      body.querySelectorAll(".ts-seg button").forEach(b => {
        b.addEventListener("click", () => {
          const key = b.parentElement.dataset.pref;
          let val = b.dataset.val;
          if (key === "freeMode") val = val === "true";
          if (!key || prefs[key] === val) return;
          prefs[key] = val;
          savePrefs(prefs);
          if (key === "maskMode") {
            updateControls();
            applyMarksToCurrentPage();
          }
          if (key === "tier" && tilawaInstance && tilawaTierLoaded !== val) {
            tilawaInstance.dispose().catch(() => {});
            tilawaInstance = null;
            tilawaTierLoaded = null;
          }
          renderSheet();
          if (listening && (key === "freeMode" || key === "sensitivity" || key === "tier")) {
            stopListening().then(() => startListening());
          }
        });
      });
      body.querySelector(".ts-self-corr")?.addEventListener("change", e => {
        prefs.countSelfCorrections = Boolean(e.target.checked);
        savePrefs(prefs);
      });
      return;
    }

    const mistakes = [...mistakeMap.values()];
    const ayahsCount = recitedAyahs.size;
    const wordsCount = Math.max(revealedKeys.size, ayahsCount * 8);
    const acc = sessionAccuracyPct(wordsCount, mistakes.length);
    const circ = 2 * Math.PI * 24;
    const dashOffset = circ * (1 - acc / 100);
    const durStr = ar(formatDurationClock(lastElapsedMs));

    const heroHtml = `
      <div class="ts-hero">
        <div class="ts-ring">
          <svg viewBox="0 0 60 60" aria-hidden="true">
            <circle class="ts-ring-bg" cx="30" cy="30" r="24"/>
            <circle class="ts-ring-fg ${mistakes.length ? "warn" : ""}" cx="30" cy="30" r="24"
              stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${dashOffset.toFixed(1)}"/>
          </svg>
          <strong>${ar(acc)}٪</strong>
        </div>
        <div class="ts-hero-stats">
          <div class="ts-stat"><strong>${ar(ayahsCount)}</strong><span>الآيات</span></div>
          <div class="ts-stat ${mistakes.length ? "err" : "ok"}"><strong>${ar(mistakes.length)}</strong><span>الأخطاء</span></div>
          <div class="ts-stat"><strong>${durStr}</strong><span>المدة</span></div>
        </div>
      </div>
    `;

    if (!mistakes.length) {
      body.innerHTML = `${heroHtml}<div class="ts-empty">${
        listening
          ? "لا توجد أخطاء مسجّلة حتى الآن — واصل التلاوة."
          : ayahsCount
            ? "ما شاء الله! تلاوة متقنة بلا أخطاء مسجّلة."
            : "ابدأ التسميع لتظهر هنا نتائج التلاوة والتنبيهات."
      }</div>`;
      return;
    }

    const itemsHtml = mistakes.map((m, idx) => {
      const label = errorClassLabel(m.errorClass);
      const loc = `${m.surahLabel ? `سورة ${escHtml(m.surahLabel)}` : `سورة ${ar(m.ref?.surah || 1)}`} · الآية ${ar(m.ref?.ayah || 1)}`;
      const snip = ayahContextSnippet(m.verseText, m.ref?.word);
      const contextHtml = snip.target
        ? `<div class="ts-m-ctx" dir="rtl">${escHtml(snip.before)} <mark>${escHtml(snip.target)}</mark> ${escHtml(snip.after)}</div>`
        : `<div class="ts-m-ctx muted">الموضع: الكلمة ${ar(m.ref?.word || 1)}</div>`;
      return `
        <button type="button" class="ts-m-item" data-mid="${escHtml(m.id)}">
          <div class="ts-m-head">
            <span class="ts-m-num">${ar(idx + 1)}</span>
            <span class="ts-m-badge">${escHtml(label)}</span>
            <span class="ts-m-loc">${loc}</span>
          </div>
          ${contextHtml}
        </button>
      `;
    }).join("");

    body.innerHTML = `${heroHtml}<div class="ts-m-list">${itemsHtml}</div>`;
    body.querySelectorAll(".ts-m-item").forEach(item => {
      item.addEventListener("click", () => {
        const m = mistakeMap.get(item.dataset.mid);
        if (m?.ref) jumpToRef(m.ref);
      });
    });
  }

  function updateControls() {
    if (!dock) return;
    const toggleBtn = dock.querySelector(".ts-mic-btn");
    const maskBtn = dock.querySelector(".ts-mask-btn");
    const hintBtn = dock.querySelector(".ts-hint-btn");
    if (toggleBtn) {
      toggleBtn.classList.toggle("recording", listening);
      toggleBtn.setAttribute("aria-pressed", String(listening));
      toggleBtn.setAttribute("aria-label", listening ? "إيقاف التسميع" : "ابدأ التسميع");
    }
    if (maskBtn) {
      const masked = prefs.maskMode !== "none";
      maskBtn.classList.toggle("active", masked);
      maskBtn.setAttribute("aria-pressed", String(masked));
    }
    if (hintBtn) {
      hintBtn.disabled = prefs.maskMode === "none";
    }
    dock.classList.toggle("recording", listening);
    btn.classList.toggle("active", open);
    btn.setAttribute("aria-pressed", String(open));
  }

  function buildDock() {
    if (dock) return dock;
    const el = document.createElement("section");
    el.className = "tasmee-dock";
    el.setAttribute("aria-label", "التسميع الصوتي");
    el.innerHTML = `
      <div class="ts-toast" hidden role="alert"></div>
      <div class="ts-progress" hidden><i class="ts-progress-fill"></i></div>
      <div class="ts-pill">
        <button type="button" class="ts-mic-btn" aria-pressed="false" aria-label="ابدأ التسميع">
          <svg class="ic-mic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-5a3.5 3.5 0 1 0-7 0v5A3.5 3.5 0 0 0 12 15Zm6-3.5a6 6 0 0 1-12 0M12 17.5V21m-3.5 0h7"/></svg>
          <svg class="ic-stop" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2.5"/></svg>
        </button>
        <div class="ts-center">
          <div class="ts-status-row">
            <div class="ts-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
            <span class="ts-status" role="status" aria-live="polite">اضغط الميكروفون وابدأ التلاوة</span>
            <span class="ts-timer">٠٠:٠٠</span>
          </div>
        </div>
        <div class="ts-tools">
          <button type="button" class="ts-tool ts-hint-btn" title="تلميح: كشف الكلمة التالية" aria-label="تلميح الكلمة التالية">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6m-5 3h4M12 3a6 6 0 0 0-3.8 10.6c.6.5 1.1 1.4 1.3 2.4h5c.2-1 .7-1.9 1.3-2.4A6 6 0 0 0 12 3Z"/></svg>
          </button>
          <button type="button" class="ts-tool ts-mask-btn" title="إخفاء وإظهار النص" aria-label="إخفاء النص">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.8"/></svg>
          </button>
          <button type="button" class="ts-mistakes" title="مراجعة الأخطاء وملخص التلاوة" aria-label="مراجعة الأخطاء">٠</button>
          <button type="button" class="ts-tool ts-settings-btn" title="إعدادات التسميع" aria-label="إعدادات التسميع">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.78 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>
          </button>
          <button type="button" class="ts-tool ts-close" title="إغلاق التسميع" aria-label="إغلاق التسميع">✕</button>
        </div>
      </div>
    `;
    el.querySelector(".ts-close").addEventListener("click", () => closeTasmee());
    el.querySelector(".ts-mic-btn").addEventListener("click", () => {
      if (listening || loadAbort) stopListening();
      else startListening();
    });
    el.querySelector(".ts-hint-btn").addEventListener("click", () => peekNextWord());
    el.querySelector(".ts-mask-btn").addEventListener("click", () => {
      prefs.maskMode = prefs.maskMode === "none" ? "hide" : "none";
      savePrefs(prefs);
      updateControls();
      applyMarksToCurrentPage();
      if (sheetTab === "settings") renderSheet();
    });
    el.querySelector(".ts-mistakes").addEventListener("click", () => {
      sheetTab = sheetTab === "review" ? null : "review";
      renderSheet();
    });
    el.querySelector(".ts-settings-btn").addEventListener("click", () => {
      sheetTab = sheetTab === "settings" ? null : "settings";
      renderSheet();
    });
    document.body.appendChild(el);
    dock = el;
    buildSheet();
    return el;
  }

  async function followPageIfNeeded(ref) {
    if (!ref || pageSwitchPending) return;
    const key = `${ref.surah}:${ref.ayah}`;
    const root = activePageRoot();
    if (root && root.querySelector(`.word[data-ayah="${key}"]`)) return;
    pageSwitchPending = true;
    try {
      const targetPage = await getVersePage(key);
      if (targetPage && targetPage !== reading.currentPage) {
        reading.currentPage = targetPage;
        await ensurePage(targetPage);
        updatePage(true, false);
        applyMarksToCurrentPage();
      }
    } finally {
      pageSwitchPending = false;
    }
  }

  function enrichMistakeDetails(entry) {
    const ref = entry.ref;
    if (!ref?.surah || !ref?.ayah) return;
    Promise.all([
      uthmaniVerse(`${ref.surah}:${ref.ayah}`).catch(() => null),
      surahName(ref.surah).catch(() => null),
    ]).then(([verseText, sName]) => {
      if (!mistakeMap.has(entry.id)) return;
      if (verseText) {
        entry.verseText = verseText;
        if (ref.word) {
          const words = verseText.trim().split(/\s+/);
          entry.wordText = words[ref.word - 1] || "";
        }
      }
      if (sName) entry.surahLabel = sName;
      if (sheetTab === "review") renderSheet();
    });
  }

  function recordMistake(event) {
    const existing = mistakeMap.get(event.id);
    const entry = existing || {
      id: event.id,
      ref: event.location,
      errorClass: event.errorClass,
      expected: event.expected || "",
      observed: event.observed || "",
      confidence: event.confidence ?? 1,
      verseText: "",
      wordText: "",
      surahLabel: "",
      due: Boolean(event.due),
    };
    entry.errorClass = event.errorClass;
    entry.ref = event.location || entry.ref;
    entry.due = Boolean(event.due);
    mistakeMap.set(event.id, entry);
    if (!existing) {
      enrichMistakeDetails(entry);
      showMistakeToast(entry);
    }
    updateMistakeBadge();
    if (sheetTab === "review") renderSheet();
    applyMarksToCurrentPage();
  }

  function handleEngineEvent(event) {
    if (!open || !event) return;
    if (event.type === "position") {
      if (Array.isArray(event.withdrawn)) {
        for (const w of event.withdrawn) revealedKeys.delete(wordRefKey(w));
      }
      const top = event.observed?.[0];
      if (event.state === "locked" && top?.word) {
        lastCursorRef = top.word;
        recitedAyahs.add(`${top.word.surah}:${top.word.ayah}`);
        revealedKeys.add(wordRefKey(top.word));
        setStatus(`الآية ${ar(top.word.ayah)}`, "ok");
        followPageIfNeeded(top.word).then(() => {
          if (top.span?.start) revealSpanOnCurrentPage(top.span.start, top.word);
          applyMarksToCurrentPage();
          updateMistakeBadge();
          if (sheetTab === "review") renderSheet();
        });
      } else if (event.state === "ambiguous") {
        setStatus("يتحقق من الموضع…");
      } else if (event.state === "acquiring") {
        setStatus("يستمع للتلاوة…");
      } else if (event.state === "lost") {
        setStatus("واصل التلاوة بوضوح", "warn");
      }
      return;
    }
    if (event.type === "checker") {
      if (event.state === "confirmed" || (event.state === "suspected" && event.due)) {
        recordMistake(event);
      } else if (event.state === "resolved" || event.state === "uncertain") {
        if (event.state === "resolved" && prefs.countSelfCorrections) return;
        if (mistakeMap.delete(event.id)) {
          updateMistakeBadge();
          if (sheetTab === "review") renderSheet();
          applyMarksToCurrentPage();
        }
      }
    }
  }

  async function stopListening() {
    if (loadAbort) {
      loadAbort.abort();
      loadAbort = null;
    }
    listening = false;
    stopTimer();
    updateWave(null);
    setProgress(0, false);

    const mic = activeMic;
    activeMic = null;
    let finalEvents = [];
    if (mic) {
      try {
        finalEvents = (await mic.stop()) || [];
      } catch (_) {}
    }

    const session = activeSession;
    activeSession = null;
    if (session) {
      try {
        for (const ev of finalEvents) handleEngineEvent(ev);
        for (const m of session.mistakes() || []) recordMistake(m);
      } catch (_) {}
    }

    if (unsubSession) {
      try { unsubSession(); } catch (_) {}
      unsubSession = null;
    }
    if (session) {
      try { session.dispose(); } catch (_) {}
    }

    releaseWakeLock();
    updateControls();
    updateMistakeBadge();
    if (open) {
      const count = mistakeMap.size;
      if (recitedAyahs.size > 0 || count > 0) {
        sheetTab = "review";
        renderSheet();
        setStatus(
          count ? `انتهى · ${count === 1 ? "خطأ واحد" : `${ar(count)} أخطاء`}` : "انتهى · بلا أخطاء",
          count ? "warn" : "ok"
        );
      } else {
        setStatus("اضغط الميكروفون وابدأ التلاوة");
      }
    }
  }

  async function startListening() {
    if (riwaya() !== "hafs") {
      showToast("التسميع الصوتي متاح حاليًا لرواية حفص فقط");
      return;
    }
    const ctl = new AbortController();
    loadAbort = ctl;
    listening = true;
    lastScrollKey = "";
    sheetTab = null;
    mistakeMap.clear();
    revealedKeys.clear();
    recitedAyahs.clear();
    lastCursorRef = null;
    lastElapsedMs = 0;
    updateMistakeBadge();
    updateControls();
    renderSheet();
    applyMarksToCurrentPage();

    let prepared = null;
    try {
      setStatus("جارٍ التحميل…");
      const mod = await loadEngineModule();
      if (ctl.signal.aborted) return;

      /* تحضير الميكروفون مبكرًا داخل تفاعل المستخدم قدر الإمكان لدعم iOS Safari */
      try {
        prepared = mod.prepareMicrophone();
      } catch (_) {
        prepared = null;
      }

      if (!tilawaInstance || tilawaTierLoaded !== prefs.tier) {
        if (tilawaInstance) {
          await tilawaInstance.dispose().catch(() => {});
          tilawaInstance = null;
        }
        setProgress(0.05, true);
        tilawaInstance = await mod.createTilawa({
          tier: prefs.tier,
          wasmPaths: mod.ORT_WASM_PATHS,
          signal: ctl.signal,
          onProgress: p => {
            if (ctl.signal.aborted) return;
            const pct = Math.round((p.fraction || 0) * 100);
            setProgress(p.fraction || 0, true);
            setStatus(`${loadStageLabel(p.stage)}${pct ? ` (${ar(pct)}٪)` : "…"}`);
          },
        });
        tilawaTierLoaded = prefs.tier;
      }
      if (ctl.signal.aborted) {
        prepared?.release();
        return;
      }
      setProgress(0, false);

      const policy = buildSessionPolicy({
        sensitivity: prefs.sensitivity,
        countSelfCorrections: prefs.countSelfCorrections,
      });
      const passage = prefs.freeMode ? null : pagePassageFromAyahs(pageAyahKeys(activePageRoot()));
      const session = passage
        ? tilawaInstance.startMemorization(passage, policy)
        : tilawaInstance.startFreeRecitation(policy);
      activeSession = session;
      unsubSession = session.subscribe(handleEngineEvent);

      await acquireWakeLock();
      activeMic = await tilawaInstance.listen(session, {
        prepared: prepared || undefined,
        onLevel: db => {
          if (listening) updateWave(db);
        },
        onError: err => {
          console.warn("tasmee inference error", err);
        },
      });
      prepared = null;
      loadAbort = null;
      startTimer();
      updateMistakeBadge();
      setStatus(passage ? "يستمع لتلاوتك…" : "تلاوة حرة — ابدأ…", "ok");
    } catch (err) {
      prepared?.release();
      loadAbort = null;
      await stopListening();
      if (err?.name !== "AbortError") {
        console.error("tasmee error:", err);
        setStatus(microphoneErrorMessage(err), "err");
      }
    }
  }

  function openTasmee() {
    if (riwaya() !== "hafs") {
      showToast("التسميع الصوتي متاح حاليًا لرواية حفص فقط");
      return;
    }
    buildDock();
    open = true;
    dock.classList.add("show");
    document.body.classList.add("tasmee-open");
    updateControls();
    updateMistakeBadge();
    applyMarksToCurrentPage();
  }

  function closeTasmee() {
    open = false;
    sheetTab = null;
    renderSheet();
    stopListening();
    if (dock) dock.classList.remove("show");
    document.body.classList.remove("tasmee-open");
    lastCursorRef = null;
    revealedKeys.clear();
    recitedAyahs.clear();
    mistakeMap.clear();
    clearPageMarks();
    updateControls();
  }

  /* النقر على كلمة مخفية يكشفها مؤقتًا، والنقر على كلمة بها خطأ يفتح لوحة المراجعة */
  document.addEventListener("click", e => {
    if (!open) return;
    const word = e.target?.closest?.(".page .word:not(.end)");
    if (!word) return;
    if (word.classList.contains("ts-mistake") && mistakeMap.size > 0) {
      sheetTab = "review";
      renderSheet();
      return;
    }
    if (prefs.maskMode !== "none") word.classList.add("ts-peek");
  }, true);

  btn.addEventListener("click", () => {
    if (open) closeTasmee();
    else openTasmee();
  });

  document.addEventListener("zad:riwaya", syncBtnVisibility);
  window.addEventListener("pagehide", () => { if (listening) stopListening(); });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && wakeLock) releaseWakeLock();
    else if (!document.hidden && listening) acquireWakeLock();
  });

  syncBtnVisibility();
}
