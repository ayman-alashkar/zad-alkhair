/* ما تحتاجه وحدات الرئيسية من الأقسام القديمة التي لم تتحول بعد (views وdialogs وorganizer وbootstrap).
   الوحدة لا تستورد قسمًا قديمًا، فتستورد هذه الدوال الوسيطة، ويسجّل app.js الدوال الحقيقية
   مرة عند الإقلاع (registerLegacy). كل دالة تُحذف من هنا حين يتحول قسمها إلى وحدة. */
const legacy = {};
export function registerLegacy(fns) { Object.assign(legacy, fns); }
export const render = (...args) => legacy.render(...args);
export const loadPublicKhatmahs = (...args) => legacy.loadPublicKhatmahs(...args);
export const askReminder = (...args) => legacy.askReminder(...args);
export const zkArmRootGuard = (...args) => legacy.zkArmRootGuard(...args);
export const zkCountSurface = (...args) => legacy.zkCountSurface(...args);
