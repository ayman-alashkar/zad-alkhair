/* ما تحتاجه وحدات القارئ من أقسامه القديمة التي لم تتحول بعد (mushaf وreading-tools وpage-fit).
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
