/* مدخل القارئ. يجمعه scripts/build-app.cjs بـesbuild في ملف واحد داخل صفحات القارئ.
   الوحدات تُقيَّم بترتيب أسطر import، ثم تُستدعى دوال تهيئتها أدناه بترتيب الأقسام القديمة نفسه:
   كل دالة تربط أزرار قسمها وأحداثه، والإقلاع (initBootstrap) آخرها. */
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
import "../shared/usage.mjs";
import "./util.mjs";
import "./reader-state.mjs";
import "./page-engine.mjs";
import "./engines/qcf.mjs";
import "./word-gi.mjs";
import "./engines/digitalkhatt.mjs";
import "./riwaya.mjs";
import "./riwaya-audio.mjs";
import "./offline-packs.mjs";
import "./card/index.mjs";
import "./hafiz.mjs";
import "./stop-mark.mjs";
import "./gharib.mjs";
import "./reader-menu.mjs";
import "./page-layers.mjs";
import "./recite.mjs";
import "./scroll-view.mjs";
import "./auto-read.mjs";
import "./memorize.mjs";
import "./hints.mjs";
import "./ayah-marks.mjs";
import "./gestures.mjs";
import "./search-text.mjs";
import "./tafsir.mjs";
import "./storage.mjs";
import "./appearance.mjs";
import "./player-state.mjs";
import "./quran-structure.mjs";
import "./reader-dom.mjs";
import "./playlist-ui.mjs";
import "./qcf-palettes.mjs";
import "./page-fit.mjs";
import "./uthmani.mjs";
import "./reciters.mjs";
import "./audio-sources.mjs";
import "./player-ui.mjs";
import "./audio-playback.mjs";
import "./transport-controls.mjs";
import "./riwaya-player.mjs";
import "./listen.mjs";
import "./tayassar.mjs";
import "./state.mjs";
import "./mushaf.mjs";
import "./reading-tools.mjs";
import "./library.mjs";
import "./offline.mjs";
import "./bootstrap.mjs";
import { initState } from "./state.mjs";
import { initMushaf } from "./mushaf.mjs";
import { initQcfPalettes } from "./qcf-palettes.mjs";
import { initGharib } from "./gharib.mjs";
import { initReaderMenu } from "./reader-menu.mjs";
import { initRecite } from "./recite.mjs";
import { initAutoRead } from "./auto-read.mjs";
import { initMemorize } from "./memorize.mjs";
import { initHints } from "./hints.mjs";
import { initReadingTools } from "./reading-tools.mjs";
import { initLibrary } from "./library.mjs";
import { initPlayerUi } from "./player-ui.mjs";
import { initAudioPlayback } from "./audio-playback.mjs";
import { initTransportControls } from "./transport-controls.mjs";
import { initRiwayaPlayer } from "./riwaya-player.mjs";
import { initPlaylistUi } from "./playlist-ui.mjs";
import { initListen } from "./listen.mjs";
import { initTayassar } from "./tayassar.mjs";
import { initAppearance } from "./appearance.mjs";
import { initOffline } from "./offline.mjs";
import { initBootstrap } from "./bootstrap.mjs";
import { initAccountSync } from "../shared/account-sync.mjs";

initState();
initMushaf();
initQcfPalettes();
initGharib();
initReaderMenu();
initRecite();
initAutoRead();
initMemorize();
initHints();
initReadingTools();
initLibrary();
initPlayerUi();
initAudioPlayback();
initTransportControls();
initRiwayaPlayer();
initPlaylistUi();
initListen();
initTayassar();
initAppearance();
initOffline();
initBootstrap();
initAccountSync();
