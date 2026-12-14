/* أقسام المشغّل القديمة تُشغَّل في vm، وحالتها كائن playback (src/reader/player-state.mjs).
   هذا يضع في السياق كائنًا جديدًا من الوحدة نفسها، ويربط به الأسماء القديمة (reciter وplay و...)،
   فتبقى الاختبارات تكتب f.ctx.reciter وplay.current كما كانت، وتقرأ وتغيّر الحالة الحقيقية. */
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function freshPlayback() {
  const src = fs.readFileSync(path.join(__dirname, "../../src/reader/player-state.mjs"), "utf8").replace(/^export /gm, "");
  const box = vm.createContext({});
  vm.runInContext(src + ";this.playback=playback;this.playbackHooks=playbackHooks", box);
  return { playback: box.playback, hooks: box.playbackHooks };
}

function withPlayback(ctx) {
  const { playback, hooks } = freshPlayback();
  for (const key of Object.keys(playback)) {
    if (Object.prototype.hasOwnProperty.call(ctx, key)) playback[key] = ctx[key];
    delete ctx[key];
    Object.defineProperty(ctx, key, { get: () => playback[key], set: v => { playback[key] = v; }, configurable: true, enumerable: true });
  }
  ctx.playback = playback;
  ctx.playbackHooks = hooks;   // نقاط الربط (فارغة في الاختبارات)
  return ctx;
}

module.exports = { withPlayback };
