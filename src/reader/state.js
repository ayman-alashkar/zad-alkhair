/* ---------- الحالة المشتركة ----------
   بوابة التخزين صارت في storage.mjs. */

/* حالة المشغّل في player-state.mjs (playback)؛ هنا قيمها الأولى المحفوظة على الجهاز. */
const storedReciter=storageJsonGet(STORAGE_KEYS.qari,null);
playback.reciter=RECITERS.find(r=>r.id===storedReciter?.id)||defaultReciter();
playback.continuousMode=storageGet(STORAGE_KEYS.continuous,"0")==="1";
const savedQueue=storageJsonGet("zad:player:queue:v1",{})||{};
playback.playbackQueue=Array.isArray(savedQueue.items)?savedQueue.items.filter(x=>x&&Number.isInteger(x.s)&&x.s>=1&&x.s<=114&&typeof x.id==="string").slice(0,300):[];
const timedReadCache=new Map(),mp3TimingCache=new Map();
const PAGE_DATA_CACHE_LIMIT=12;
const pageDataLoads=new Map(),pageLoads=new Map(),qcfFontLoads=new Map();
let indexExcerptCache=storageJsonGet(STORAGE_KEYS.indexExcerpts,{})||{},indexExcerptSaveTimer=null;
if(typeof indexExcerptCache!=="object"||Array.isArray(indexExcerptCache))indexExcerptCache={};
function scheduleIndexExcerptSave(){
  clearTimeout(indexExcerptSaveTimer);
  indexExcerptSaveTimer=setTimeout(()=>storageJsonSet(STORAGE_KEYS.indexExcerpts,indexExcerptCache),180);
}

