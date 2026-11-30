/* دوال الإقلاع (bootstrap.mjs) التي تحتاجها وحدات أخرى. الإقلاع ينفّذ كل شيء عند تحميله،
   فيجب أن يُقيَّم بعد كل الوحدات، ولذلك لا تستورده أي وحدة. تستورد هذه الدوال الوسيطة بدلًا منه،
   ويسجّل الإقلاع الدوال الحقيقية في أوله (registerBootstrap)، قبل أي ضغطة من المستخدم. */
const bootstrap = {};
export function registerBootstrap(fns) { Object.assign(bootstrap, fns); }
export const boot = (...args) => bootstrap.boot(...args);
export const syncState = (...args) => bootstrap.syncState(...args);
export const zkArmRootGuard = (...args) => bootstrap.zkArmRootGuard(...args);
export const zkCountSurface = (...args) => bootstrap.zkCountSurface(...args);
export const zkHideLaunch = (...args) => bootstrap.zkHideLaunch(...args);
export const zkLaunchVisible = (...args) => bootstrap.zkLaunchVisible(...args);
export const zkShowLaunch = (...args) => bootstrap.zkShowLaunch(...args);
export const zkSyncSection = (...args) => bootstrap.zkSyncSection(...args);
