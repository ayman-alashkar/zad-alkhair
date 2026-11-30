/* بوابة التخزين الوحيدة للقارئ (localStorage)، آمنة مع التحضير في الخلفية (prerender).
   كل مفاتيح القارئ في STORAGE_KEYS. */
export const STORAGE_KEYS=Object.freeze({
  qari:"zad:qcf4:qari",
  continuous:"zad:qcf4:continuous",
  meta:"zad:qcf4:meta-v1",
  verseIndex:"zad:qcf4:verse-index-v1",
  indexExcerpts:"zad:qcf4:index-excerpts-v1",
  recentVisits:"zad:qcf4:recent-visits",
  lastPosition:"zad:qcf4:last-position",
  lastSurface:"zad:qcf4:last-surface-v1",
  readerParent:"zad:qcf4:reader-parent-v1",
  pageBookmarks:"zad:qcf4:page-bookmarks",
  ayahBookmarks:"zad:qcf4:ayah-bookmarks",
  searchIndex:"zad:qcf4:search-v1",
  audioOffline:"zad:qcf4:audio-offline-v1",
  legacyBookmarks:"zad:qcf4:bookmarks",
  theme:"zad:qcf4:theme"
});
/* The home screen may prepare (prerender) the reader in the background before
   the user taps. A prepared page must leave no trace unless it is opened, so its
   writes wait here and are applied on activation. Reads see the pending value.
   If the home screen changed a key meanwhile (e.g. the theme), its value wins. */
const prerenderWrites=new Map();
if(document.prerendering){
  document.addEventListener("prerenderingchange",()=>{
    for(const [key,{value,before}] of prerenderWrites){
      try{if(localStorage.getItem(key)===before)localStorage.setItem(key,value)}catch(_){}
    }
    prerenderWrites.clear();
  },{once:true});
}
function storageWrite(key,value){
  if(document.prerendering){
    const queued=prerenderWrites.get(key);
    let before=queued?queued.before:null;
    if(!queued)try{before=localStorage.getItem(key)}catch(_){}
    prerenderWrites.set(key,{value,before});
    return true;
  }
  try{localStorage.setItem(key,value);return true}catch(_){return false}
}
function storageRead(key){
  if(prerenderWrites.has(key))return prerenderWrites.get(key).value;
  return localStorage.getItem(key);
}
export function storageGet(key,fallback=null){
  try{const v=storageRead(key);return v===null?fallback:v}catch(_){return fallback}
}
export function storageSet(key,value){
  return storageWrite(key,String(value));
}
export function storageJsonGet(key,fallback=null){
  try{const raw=storageRead(key);return raw===null?fallback:JSON.parse(raw)}catch(_){return fallback}
}
export function storageJsonSet(key,value){
  try{return storageWrite(key,JSON.stringify(value))}catch(_){return false}
}
