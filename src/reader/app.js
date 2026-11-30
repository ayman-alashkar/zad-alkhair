
import { zuDeviceId, zuPackFresh, zuPlatform, zuSurface, zuTrackAudio } from "../shared/usage.mjs";
import { ar, escapeHtml, pad3 } from "./util.mjs";
import { reading } from "./reader-state.mjs";
import { activeEngine, decoratePageHeader, onEngineChange, registerEngine } from "./page-engine.mjs";
import { qcfRenderLines } from "./engines/qcf.mjs";
import { loadWordIndex, wordGiAt } from "./word-gi.mjs";
import { createDigitalKhattEngine } from "./engines/digitalkhatt.mjs";
import { riwaya, riwayaName, initRiwaya } from "./riwaya.mjs";
import { loadRiwayaAudio, riwayaAyahFiles, riwayaAyahNumber } from "./riwaya-audio.mjs";
import { initOfflinePacks, packsMessage, maybeFirstNotice, openDownloads, offlineBlocked, explainBlocked } from "./offline-packs.mjs";
import { openCard, reportTarget, hasMutashabihat, wordText } from "./card/index.mjs";
import { HIGHLIGHTS, allMarks, decorateMarks, markOf, onMarksChange, setHighlight, setNote } from "./hafiz.mjs";
import { ayahAt, ayahElements, clearAyahHighlight, highlightAyah } from "./ayah-marks.mjs";
import { bindGestures, onGesture } from "./gestures.mjs";
import { searchMatcher, searchNormalize } from "./search-text.mjs";
import { TAFSIR_DATASET, loadTafsirIndex, tafsirAyahRecord, tafsirFadlForSurah } from "./tafsir.mjs";
import { STORAGE_KEYS, storageGet, storageJsonGet, storageJsonSet, storageSet } from "./storage.mjs";
import { initAppearance, readerAfterListen, setTheme } from "./appearance.mjs";
import { registerReader, registerReaderValues } from "./reader-hooks.mjs";
import { playback } from "./player-state.mjs";
import { JUZ_PAGES, LOCAL_HIZB_QUARTERS, TOTAL_PAGES, hizbPositionForPage, juzForPage, pageMilestoneLabel, verseParts } from "./quran-structure.mjs";
import { audio, audioPreload, loading, menu, notice, toast, track } from "./reader-dom.mjs";
import { initPlaylistUi } from "./playlist-ui.mjs";
import { addQcfPalettes, initQcfPalettes, removeQcfPalettes } from "./qcf-palettes.mjs";
import { fitPage } from "./page-fit.mjs";
import { cleanSimpleQuranText, uthmaniLoad, uthmaniVerse, uthmaniVerseNow } from "./uthmani.mjs";
import { defaultReciter, isSurahOnly, RECITERS, validateReciterConfig, wholeSurahAudioUrl } from "./reciters.mjs";
import { ayahAudioSourceId, getMp3Timing, maxAyah } from "./audio-sources.mjs";
import { initPlayerUi, showPlayer, updatePlayer } from "./player-ui.mjs";
import { initAudioPlayback, nextAyahRef, playCurrent, previousAyahRef, releaseAudioPreload, startSelected } from "./audio-playback.mjs";
import { detachQueue, initTransportControls, opts, playerSurahOptions } from "./transport-controls.mjs";
import { initRiwayaPlayer, shownAyah } from "./riwaya-player.mjs";
import { initListen, listenOnDownloaded, openListenPage } from "./listen.mjs";
import { initTayassar, tayassur } from "./tayassar.mjs";
(()=>{
"use strict";
/* v85 Reader Navigation + Hardware Back + Bottom Dock
   v80 Quran Home + Offline Foundation + Repeat Semantics
   Based on v78 Index Social Sharing.
   Built directly on the approved v56 reference. Visual/QCF layout contracts are unchanged; production dependencies are hardened and tafsir is lazy-loaded locally.

   Invariants:
   - QCF4 Mushaf composition/layout is untouched.
   - Verified tafsir is loaded lazily from the local audited static repository.
   - Audio behavior is provider-specific; no hidden provider switching.
   - UI ordering never determines the default reciter.
   - The Mushaf is QCF V4 (Madinah 1441, KFGQPC and Dar al-Maarifah, as published by QUL), self-hosted:
     one colour font per page (fonts/qcf-v4), page data built by scripts/build-qcf-v4.mjs.
     Reading uses the single-colour palette, so pages look as QCF4 did; tajweed switches the palette.
   - QUL decorative title remains optional with QCF fallback.
*/
const MUSHAF_VERSION="dev";
const MUSHAF_Q="?v="+MUSHAF_VERSION;
const QCF_BASE="/data/qcf-v4/";
const PAGE_BASE=QCF_BASE+"pages/";
const PAGE_SUFFIX=".json"+MUSHAF_Q;
const INDEX_URL=QCF_BASE+"index.json"+MUSHAF_Q;
const VERSE_INDEX_URL=QCF_BASE+"verses.json"+MUSHAF_Q;
const QCF_FONT_BASE="/fonts/qcf-v4/";
const SURAH_HEADER_GLYPHS=[null,"ﱅ","ﱆ","ﱇ","ﱊ","ﱋ","ﱎ","ﱏ","ﱑ","ﱒ","ﱓ","ﱕ","ﱖ","ﱘ","ﱚ","ﱛ","ﱜ","ﱝ","ﱞ","ﱡ","ﱢ","ﱤ","ﭑ","ﭒ","ﭔ","ﭕ","ﭗ","ﭘ","ﭚ","ﭛ","ﭝ","ﭞ","ﭠ","ﭡ","ﭣ","ﭤ","ﭦ","ﭧ","ﭩ","ﭪ","ﭬ","ﭭ","ﭯ","ﭰ","ﭲ","ﭳ","ﭵ","ﭶ","ﭸ","ﭹ","ﭻ","ﭼ","ﭾ","ﭿ","ﮁ","ﮂ","ﮄ","ﮅ","ﮇ","ﮈ","ﮊ","ﮋ","ﮍ","ﮎ","ﮐ","ﮑ","ﮓ","ﮔ","ﮖ","ﮗ","ﮙ","ﮚ","ﮜ","ﮝ","ﮟ","ﮠ","ﮢ","ﮣ","ﮥ","ﮦ","ﮨ","ﮩ","ﮫ","ﮬ","ﮮ","ﮯ","ﮱ","﮲","﮴","﮵","﮷","﮸","﮺","﮻","﮽","﮾","﯀","﯁","ﯓ","ﯔ","ﯖ","ﯗ","ﯙ","ﯚ","ﯜ","ﯝ","ﯟ","ﯠ","ﯢ","ﯣ","ﯥ","ﯦ","ﯨ","ﯩ","ﯫ"];
let surahHeaderReady=false;
/* إقلاع القارئ: يكتمل حين تُحمَّل خطوط المصحف وتُرسم الصفحة الحالية.
   الفهرس قد يظهر قبل ذلك؛ ومن يغادره إلى المصحف ينتظر هذا الوعد. */
let readerBooted=false,readerGoPending=false,readerBootDone=()=>{};
const readerBootReady=new Promise(resolve=>{readerBootDone=()=>{readerBooted=true;resolve()}});
/* ما تحتاجه الوحدات من الأقسام القديمة أدناه (reader-hooks.mjs). الدوال معرّفة بـfunction، فهي متاحة هنا. */
registerReader({
  closeMenu, fitPage, hideTools, placeReaderToolbar, renderSurahHeaderCanvas, showToolsFor,
  armReaderBackGuard, audioOfflinePackages, bindSurahDownloadButton, clearVerseSelection, directQuranPath,
  ensureOfflinePlaybackReciter, ensurePage, enterReaderSurface, getVersePage, go, normalizeArabic, openQuranIndex,
  prefetchAround, refreshAudioDownloadButton, revealVerse, revelationArabic, setIndexPlaybackBoundary,
  shareHubPayload, sheet, showToast, trimPageDom, updatePage, afterPageFit, surahGlyphAspect,
  isReaderBooted: () => readerBooted,
});


/* @include state.js */
/* @include mushaf.js */
initQcfPalettes();


/* @include reading-tools.js */

/* @include library.js */
registerReaderValues({ AUDIO_OFFLINE_UNAVAILABLE, HUB_SHARE_ICON, READER_APP_TABS });

initPlayerUi();


initAudioPlayback();
initTransportControls();
initRiwayaPlayer();

initPlaylistUi();
initListen();
initTayassar();
/* المظهر وحدة (appearance.mjs)؛ تهيئتها هنا، في موضعها القديم بعد تعريف المصحف وأدوات القراءة. */
initAppearance();


/* @include offline.js */

/* @include bootstrap.js */

})();
