/* ---------- الحالة المشتركة ----------
   بوابة التخزين صارت في storage.mjs. */
import { playback } from "./player-state.mjs";
import { reading } from "./reader-state.mjs";
import { defaultReciter, RECITERS } from "./reciters.mjs";
import { STORAGE_KEYS, storageGet, storageJsonGet, storageJsonSet } from "./storage.mjs";

/* حالة المشغّل في player-state.mjs (playback)؛ هنا قيمها الأولى المحفوظة على الجهاز. */
const storedReciter=storageJsonGet(STORAGE_KEYS.qari,null);
export const PAGE_DATA_CACHE_LIMIT=12;
export const pageDataLoads=new Map();
export const pageLoads=new Map();
export const qcfFontLoads=new Map();
export let indexExcerptCache=storageJsonGet(STORAGE_KEYS.indexExcerpts,{})||{},indexExcerptSaveTimer=null;
export function scheduleIndexExcerptSave(){
  clearTimeout(indexExcerptSaveTimer);
  indexExcerptSaveTimer=setTimeout(()=>storageJsonSet(STORAGE_KEYS.indexExcerpts,indexExcerptCache),180);
}

/* حُذفت «قائمة التشغيل»، والمفضلة هي قائمة التشغيل الآن: سور القائمة القديمة تُضاف إلى آخر المفضلة
   مرة واحدة (دون تكرار)، ثم يُمحى مفتاحها. */
const OLD_QUEUE_KEY="zad:player:queue:v1",FAVS_KEY="zad:listen:favorites-v1";
function migrateQueueToFavorites(){
  const old=storageJsonGet(OLD_QUEUE_KEY,null);if(!old)return;
  const items=Array.isArray(old.items)?old.items.map(x=>Number(x?.s)).filter(s=>Number.isInteger(s)&&s>=1&&s<=114):[];
  const favs=storageJsonGet(FAVS_KEY,[]),list=Array.isArray(favs)?favs.map(Number).filter(n=>n>=1&&n<=114):[];
  for(const s of items)if(!list.includes(s))list.push(s);
  if(items.length)storageJsonSet(FAVS_KEY,list);
  try{localStorage.removeItem(OLD_QUEUE_KEY)}catch(_){ }
}
/* ربط الأزرار والأحداث، يستدعيه app.js في موضع هذا القسم القديم فلا يتغيّر ترتيب الإقلاع. */
export function initState(){
  playback.reciter=RECITERS.find(r=>r.id===storedReciter?.id)||defaultReciter();
  playback.continuousMode=storageGet(STORAGE_KEYS.continuous,"0")==="1";
  migrateQueueToFavorites();
  if(typeof indexExcerptCache!=="object"||Array.isArray(indexExcerptCache))indexExcerptCache={};
  /* إقلاع القارئ (reading.readerBootReady): يكتمل حين تُحمَّل خطوط المصحف وتُرسم الصفحة الحالية.
     الفهرس قد يظهر قبل ذلك؛ ومن يغادره إلى المصحف ينتظر هذا الوعد. */
  reading.readerBootReady=new Promise(resolve=>{reading.readerBootDone=()=>{reading.readerBooted=true;resolve()}});
}
