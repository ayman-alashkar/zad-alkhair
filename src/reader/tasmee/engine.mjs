/* نقطة التحميل الكسول لمحرّك التسميع (Tilawa v2).
   يُجمع هذا الملف وحده في quran/runtime/tasmee-engine.mjs فلا يُحمَّل منه حرف واحد
   إلا حين يضغط القارئ زر «تسميع». الصوت يبقى على جهاز المستخدم ولا يُرفع لأي خادم. */
import * as ort from "onnxruntime-web/all";
export { createTilawa, prepareMicrophone } from "@tilawa/core/web";
export { MicrophoneError } from "@tilawa/core";
const ORT_VERSION = ort.env.versions?.web || "1.31.1";
export const ORT_WASM_PATHS = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;
