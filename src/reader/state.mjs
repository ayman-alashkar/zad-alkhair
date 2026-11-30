/* ---------- الحالة المشتركة ----------
   بوابة التخزين صارت في storage.mjs. */
import { playback } from "./player-state.mjs";
import { reading } from "./reader-state.mjs";
import { defaultReciter, RECITERS } from "./reciters.mjs";
import { STORAGE_KEYS, storageGet, storageJsonGet, storageJsonSet } from "./storage.mjs";

/* حالة المشغّل في player-state.mjs (playback)؛ هنا قيمها الأولى المحفوظة على الجهاز. */
const storedReciter=storageJsonGet(STORAGE_KEYS.qari,null);
const savedQueue=storageJsonGet("zad:player:queue:v1",{})||{};
export const PAGE_DATA_CACHE_LIMIT=12;
export const pageDataLoads=new Map();
export const pageLoads=new Map();
export const qcfFontLoads=new Map();
export let indexExcerptCache=storageJsonGet(STORAGE_KEYS.indexExcerpts,{})||{},indexExcerptSaveTimer=null;
export function scheduleIndexExcerptSave(){
  clearTimeout(indexExcerptSaveTimer);
  indexExcerptSaveTimer=setTimeout(()=>storageJsonSet(STORAGE_KEYS.indexExcerpts,indexExcerptCache),180);
}

/* ربط الأزرار والأحداث، يستدعيه app.js في موضع هذا القسم القديم فلا يتغيّر ترتيب الإقلاع. */
export function initState(){
  playback.reciter=RECITERS.find(r=>r.id===storedReciter?.id)||defaultReciter();
  playback.continuousMode=storageGet(STORAGE_KEYS.continuous,"0")==="1";
  playback.playbackQueue=Array.isArray(savedQueue.items)?savedQueue.items.filter(x=>x&&Number.isInteger(x.s)&&x.s>=1&&x.s<=114&&typeof x.id==="string").slice(0,300):[];
  if(typeof indexExcerptCache!=="object"||Array.isArray(indexExcerptCache))indexExcerptCache={};
  /* إقلاع القارئ (reading.readerBootReady): يكتمل حين تُحمَّل خطوط المصحف وتُرسم الصفحة الحالية.
     الفهرس قد يظهر قبل ذلك؛ ومن يغادره إلى المصحف ينتظر هذا الوعد. */
  reading.readerBootReady=new Promise(resolve=>{reading.readerBootDone=()=>{reading.readerBooted=true;resolve()}});
}
