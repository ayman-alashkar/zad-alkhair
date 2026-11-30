/* ما تحتاجه وحدات القارئ من أقسامه القديمة التي لم تتحول بعد (mushaf وreading-tools وpage-fit وlibrary).
   الوحدة لا تستورد قسمًا قديمًا، فتستورد هذه الدوال الوسيطة، ويسجّل app.js الدوال الحقيقية
   مرة عند الإقلاع (registerReader). كل دالة تُحذف من هنا حين يتحول قسمها إلى وحدة. */
const reader = {};
export function registerReader(fns) { Object.assign(reader, fns); }
export const closeMenu = (...args) => reader.closeMenu(...args);
export const fitPage = (...args) => reader.fitPage(...args);
export const hideTools = (...args) => reader.hideTools(...args);
export const placeReaderToolbar = (...args) => reader.placeReaderToolbar(...args);
export const renderSurahHeaderCanvas = (...args) => reader.renderSurahHeaderCanvas(...args);
export const showToolsFor = (...args) => reader.showToolsFor(...args);
export const armReaderBackGuard = (...args) => reader.armReaderBackGuard(...args);
export const audioOfflinePackages = (...args) => reader.audioOfflinePackages(...args);
export const bindSurahDownloadButton = (...args) => reader.bindSurahDownloadButton(...args);
export const clearVerseSelection = (...args) => reader.clearVerseSelection(...args);
export const directQuranPath = (...args) => reader.directQuranPath(...args);
export const ensureOfflinePlaybackReciter = (...args) => reader.ensureOfflinePlaybackReciter(...args);
export const ensurePage = (...args) => reader.ensurePage(...args);
export const enterReaderSurface = (...args) => reader.enterReaderSurface(...args);
export const getVersePage = (...args) => reader.getVersePage(...args);
export const go = (...args) => reader.go(...args);
export const normalizeArabic = (...args) => reader.normalizeArabic(...args);
export const openQuranIndex = (...args) => reader.openQuranIndex(...args);
export const prefetchAround = (...args) => reader.prefetchAround(...args);
export const refreshAudioDownloadButton = (...args) => reader.refreshAudioDownloadButton(...args);
export const revealVerse = (...args) => reader.revealVerse(...args);
export const revelationArabic = (...args) => reader.revelationArabic(...args);
export const setIndexPlaybackBoundary = (...args) => reader.setIndexPlaybackBoundary(...args);
export const shareHubPayload = (...args) => reader.shareHubPayload(...args);
export const sheet = (...args) => reader.sheet(...args);
export const showToast = (...args) => reader.showToast(...args);
export const trimPageDom = (...args) => reader.trimPageDom(...args);
export const updatePage = (...args) => reader.updatePage(...args);
/* هل اكتمل إقلاع القارئ (readerBooted في reading-tools.js) */
export const afterPageFit = (...args) => reader.afterPageFit(...args);
export const surahGlyphAspect = (...args) => reader.surahGlyphAspect(...args);
export const isReaderBooted = () => reader.isReaderBooted();
/* ثوابت من الأقسام القديمة (library.js)، يسجّلها app.js بعد تعريفها، وتُقرأ عند الاستعمال لا عند التحميل. */
export const readerValues = {};
export function registerReaderValues(values) { Object.assign(readerValues, values); }
