/* ثوابت مصحف القارئ: نسخة بياناته ومساراتها، ورموز رؤوس السور في خط QUL.
   MUSHAF_VERSION يكتبه scripts/build-app.cjs عند البناء (define لـ__MUSHAF_VERSION__: بصمة بيانات المصحف وخطوطه)، و"dev" دون بناء. */
export const MUSHAF_VERSION=typeof __MUSHAF_VERSION__==="string"?__MUSHAF_VERSION__:"dev";
export const MUSHAF_Q="?v="+MUSHAF_VERSION;
export const QCF_BASE="/data/qcf-v4/";
export const PAGE_BASE=QCF_BASE+"pages/";
export const PAGE_SUFFIX=".json"+MUSHAF_Q;
export const INDEX_URL=QCF_BASE+"index.json"+MUSHAF_Q;
export const VERSE_INDEX_URL=QCF_BASE+"verses.json"+MUSHAF_Q;
export const QCF_FONT_BASE="/fonts/qcf-v4/";
export const SURAH_HEADER_GLYPHS=[null,"ﱅ","ﱆ","ﱇ","ﱊ","ﱋ","ﱎ","ﱏ","ﱑ","ﱒ","ﱓ","ﱕ","ﱖ","ﱘ","ﱚ","ﱛ","ﱜ","ﱝ","ﱞ","ﱡ","ﱢ","ﱤ","ﭑ","ﭒ","ﭔ","ﭕ","ﭗ","ﭘ","ﭚ","ﭛ","ﭝ","ﭞ","ﭠ","ﭡ","ﭣ","ﭤ","ﭦ","ﭧ","ﭩ","ﭪ","ﭬ","ﭭ","ﭯ","ﭰ","ﭲ","ﭳ","ﭵ","ﭶ","ﭸ","ﭹ","ﭻ","ﭼ","ﭾ","ﭿ","ﮁ","ﮂ","ﮄ","ﮅ","ﮇ","ﮈ","ﮊ","ﮋ","ﮍ","ﮎ","ﮐ","ﮑ","ﮓ","ﮔ","ﮖ","ﮗ","ﮙ","ﮚ","ﮜ","ﮝ","ﮟ","ﮠ","ﮢ","ﮣ","ﮥ","ﮦ","ﮨ","ﮩ","ﮫ","ﮬ","ﮮ","ﮯ","ﮱ","﮲","﮴","﮵","﮷","﮸","﮺","﮻","﮽","﮾","﯀","﯁","ﯓ","ﯔ","ﯖ","ﯗ","ﯙ","ﯚ","ﯜ","ﯝ","ﯟ","ﯠ","ﯢ","ﯣ","ﯥ","ﯦ","ﯨ","ﯩ","ﯫ"];
