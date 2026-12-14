/* ---------- Quran-style index: smooth panes + local collapsible Juz ---------- */
import { setTheme } from "./appearance.mjs";
import { playCurrent, previousAyahRef, switchReciter } from "./audio-playback.mjs";
import { ayahAudioSourceId, getMp3Timing, maxAyah } from "./audio-sources.mjs";
import { ayahElements } from "./ayah-marks.mjs";
import { allMarks } from "./hafiz.mjs";
import { openGuide } from "./guide.mjs";
import { openListenPage } from "./listen.mjs";
import { ensurePage, getPageData, getVersePage, normalizeArabic, pageDisplayInfo, showToast } from "./mushaf.mjs";
import { openDownloads } from "./offline-packs.mjs";
import { playback } from "./player-state.mjs";
import { showPlayer, updatePlayer } from "./player-ui.mjs";
import { JUZ_PAGES, juzForPage, LOCAL_HIZB_QUARTERS, TOTAL_PAGES, verseParts } from "./quran-structure.mjs";
import { loading } from "./reader-dom.mjs";
import { reading } from "./reader-state.mjs";
import { surahNameOfPage } from "./page-scrubber.mjs";
import { setStopMark, stopMark } from "./stop-mark.mjs";
import { copyText, enterReaderSurface, go, loadList, loadPageBookmarks, MARK_KINDS, openNote, openStopMark, stopRing, publicJuzUrl, publicSurahUrl, RECENT_VISITS_LIMIT, saveReaderSurface, selectVerse, setPageBookmark, sheet } from "./reading-tools.mjs";
import { isSurahOnly, RECITERS, wholeSurahAudioUrl } from "./reciters.mjs";
import { shownAyah } from "./riwaya-player.mjs";
import { searchMatcher, searchNormalize } from "./search-text.mjs";
import { indexExcerptCache, scheduleIndexExcerptSave } from "./state.mjs";
import { STORAGE_KEYS, storageJsonGet, storageJsonSet, storageSet } from "./storage.mjs";
import { clearRepeatAll, opts, playerSurahOptions } from "./transport-controls.mjs";
import { cleanSimpleQuranText, uthmaniLoad, uthmaniVerseNow } from "./uthmani.mjs";
import { ar, escapeHtml, pad3 } from "./util.mjs";
export function revelationArabic(place){return String(place||"").toLowerCase()==="madinah"?"مدنية":"مكية"}
export function juzStartPage(j){return Number(JUZ_PAGES[Math.max(0,Math.min(29,j-1))]?.[0]||1)}
function localQuarterRowsForJuz(j){
  const start=(j-1)*8;
  return LOCAL_HIZB_QUARTERS.slice(start,start+8).map((x,i)=>({
    rub:start+i+1,surah:Number(x[0]),ayah:Number(x[1]),page:Number(x[2]),phase:(start+i)%4,hizb:Math.floor((start+i)/4)+1
  }));
}
async function verseExcerptForIndex(k,p){
  if(indexExcerptCache[k])return indexExcerptCache[k];
  const data=reading.pages.get(Number(p))||await getPageData(Number(p)),out=[];
  for(const line of data?.lines||[])for(const w of line.words||[]){
    if(w.verse_key===k&&w.type==="word"&&w.text){
      out.push(w.text);
      if(out.length>=4)break;
    }
  }
  const txt=out.length?cleanSimpleQuranText(out.slice(0,4).join(" "))+"…":"";
  if(txt){
    indexExcerptCache[k]=txt;
    scheduleIndexExcerptSave();
  }
  return txt;
}
const HUB_PLAY_ICON='<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7Z"/></svg>';
export const HUB_SHARE_ICON='<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.5M8.2 13.2l7.6 4.5"/></svg>';
const HUB_DOWNLOAD_ICON='<svg viewBox="0 0 24 24"><path d="M12 3v11"/><path d="m8 10 4 4 4-4"/><path d="M5 18v2h14v-2"/></svg>';
const HUB_CHECK_ICON='<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.2 2.2 2.2 4.9-5"/></svg>';
const AUDIO_CACHE_NAME="zad-audio-v1";
export const AUDIO_OFFLINE_UNAVAILABLE="هذه السورة غير متاحة للتشغيل دون اتصال";
const MP3QURAN_READS_URL="https://mp3quran.net/api/v3/ayat_timing/reads";
export const audioDownloadJobs=new Map();
let audioDownloadPreparing=false;
function audioPackageKey(s,r=playback.reciter){return `${r.id}:${Number(s)||1}`}
export function audioOfflinePackages(){const value=storageJsonGet(STORAGE_KEYS.audioOffline,{});return value&&typeof value==="object"&&!Array.isArray(value)?value:{}}
function getAudioOfflinePackage(s,r=playback.reciter){return audioOfflinePackages()[audioPackageKey(s,r)]||null}
export function putAudioOfflinePackage(pkg){const all=audioOfflinePackages();all[pkg.key]=pkg;storageJsonSet(STORAGE_KEYS.audioOffline,all)}
function removeAudioOfflinePackage(s,r=playback.reciter){const all=audioOfflinePackages();delete all[audioPackageKey(s,r)];storageJsonSet(STORAGE_KEYS.audioOffline,all)}
async function audioPackageCached(pkg){
  if(!pkg||!Array.isArray(pkg.urls)||!pkg.urls.length||!("caches" in window))return false;
  try{
    const cache=await caches.open(AUDIO_CACHE_NAME);
    for(let i=0;i<pkg.urls.length;i+=24){
      const checks=await Promise.all(pkg.urls.slice(i,i+24).map(url=>cache.match(url,{ignoreVary:true})));
      if(checks.some(hit=>!hit))return false;
    }
    return true;
  }catch(_){return false}
}
async function isSurahAudioAvailableOffline(s,r=playback.reciter){
  const pkg=getAudioOfflinePackage(s,r);if(!pkg)return false;
  const ok=await audioPackageCached(pkg);
  if(!ok)removeAudioOfflinePackage(s,r);
  return ok;
}
function audioDownloadTag(s,r=playback.reciter){return `surah:${r.id}:${Number(s)||1}`}
export function setAudioDownloadButton(btn,state,pct=0){
  if(!btn)return;
  btn.classList.toggle("downloaded",state==="downloaded");
  btn.classList.toggle("downloading",state==="downloading");
  btn.classList.toggle("unavailable",state==="unavailable");
  btn.disabled=state==="downloading"||state==="unavailable";
  if(state==="unavailable"){btn.innerHTML=HUB_DOWNLOAD_ICON;btn.setAttribute("aria-label","التنزيل دون اتصال متاح لرواية حفص")}
  else if(state==="downloaded"){btn.innerHTML=HUB_CHECK_ICON;btn.setAttribute("aria-label","إدارة تنزيل السورة للاستماع دون اتصال")}
  else if(state==="downloading"){btn.textContent=`${ar(Math.max(0,Math.min(100,Number(pct)||0)))}٪`;btn.setAttribute("aria-label","جارٍ تنزيل السورة للاستماع دون اتصال")}
  else{btn.innerHTML=HUB_DOWNLOAD_ICON;btn.setAttribute("aria-label","تنزيل السورة للاستماع دون اتصال")}
}
async function buildSurahAudioPackage(s,r=playback.reciter){
  s=Math.max(1,Math.min(114,Number(s)||1));
  const key=audioPackageKey(s,r),resources=[],ownedUrls=[],sharedUrls=[];
  const add=(url,kind="audio",owned=true)=>{if(!url)return;resources.push({url,kind});(owned?ownedUrls:sharedUrls).push(url)};
  const sourceId=ayahAudioSourceId(s,r);
  if(sourceId){
    for(let a=1;a<=maxAyah(s);a++)add(`https://everyayah.com/data/${sourceId}/${pad3(s)}${pad3(a)}.mp3`,"audio",true);
    if(r.provider==="ayah"&&r.ayahBasmalaPrelude&&s!==1&&s!==9)add(`https://everyayah.com/data/${r.everyAyahId}/001001.mp3`,"audio",false);
  }else if(r.provider==="mp3quran-timed"){
    const timed=await getMp3Timing(s,r),read=timed.read;
    const timingUrl=`https://mp3quran.net/api/v3/ayat_timing?surah=${s}&read=${read.id}`;
    const src=(read.folder_url.endsWith("/")?read.folder_url:read.folder_url+"/")+pad3(s)+".mp3";
    add(MP3QURAN_READS_URL,"support",false);add(timingUrl,"support",true);add(src,"audio",true);
  }else if(isSurahOnly(r)){
    add(wholeSurahAudioUrl(s,r),"audio",true);
  }else throw new Error("offline audio provider");
  const urls=[...new Set(resources.map(x=>x.url))];
  return {version:2,key,reciterId:r.id,reciterName:r.name,surah:s,urls,ownedUrls:[...new Set(ownedUrls)],sharedUrls:[...new Set(sharedUrls)],resources,downloadedAt:Date.now()};
}
async function downloadedAudioPackagesForSurah(s,verify=true){
  const out=[];
  for(const r of RECITERS){
    const pkg=getAudioOfflinePackage(s,r);if(!pkg)continue;
    if(!verify){out.push({r,pkg});continue}
    const ok=await audioPackageCached(pkg);
    if(ok)out.push({r,pkg});else removeAudioOfflinePackage(s,r);
  }
  return out;
}
/* v99 · Offline playback follows the reciter actually downloaded.
   - one downloaded reciter: use it automatically;
   - multiple downloaded reciters: the Surah play button asks which one;
   - inside the reader, keep the current reciter if it is available, otherwise
     choose from the downloaded copies instead of blocking playback. */
function activateOfflineReciter(r){
  if(!r||r.id===playback.reciter.id)return false;
  switchReciter(r,{play:false});
  return true;
}
function chooseOfflineReciterForSurah(s,rows){
  return new Promise(resolve=>{
    let settled=false;
    const finish=r=>{if(settled)return;settled=true;try{b.remove()}catch(_){ }resolve(r||null)};
    const choices=rows.map(({r})=>`<button type="button" class="audio-qari-choice" data-offline-play-qari="${escapeHtml(r.id)}"><span>${escapeHtml(r.name)}</span><small>متاح دون اتصال ✓</small></button>`).join("");
    const b=sheet("اختر القارئ",`<div class="audio-offline-prompt">اختر من التلاوات المنزّلة لهذه السورة:</div><div class="audio-qari-choices">${choices}</div>`);
    b.querySelectorAll("[data-offline-play-qari]").forEach(btn=>btn.onclick=()=>{
      const r=rows.find(x=>x.r.id===btn.dataset.offlinePlayQari)?.r||null;finish(r);
    });
    b.addEventListener("click",e=>{if(e.target===b||e.target.closest(".close-sheet"))finish(null)});
  });
}
export async function ensureOfflinePlaybackReciter(s,{chooseWhenMultiple=false,confirmDifferent=false}={}){
  if(navigator.onLine)return true;
  const rows=await downloadedAudioPackagesForSurah(s,true);
  if(!rows.length){showToast(AUDIO_OFFLINE_UNAVAILABLE);return false}
  const current=rows.find(({r})=>r.id===playback.reciter.id)||null;
  if((rows.length>1&&chooseWhenMultiple)||(!current&&confirmDifferent)){
    const chosen=await chooseOfflineReciterForSurah(s,rows);if(!chosen)return false;
    activateOfflineReciter(chosen);return true;
  }
  if(current)return true;
  if(rows.length===1){
    const chosen=rows[0].r,changed=activateOfflineReciter(chosen);
    if(changed)showToast(`سيبدأ التشغيل بصوت ${chosen.name}`);
    return true;
  }
  const chosen=await chooseOfflineReciterForSurah(s,rows);if(!chosen)return false;
  activateOfflineReciter(chosen);return true;
}
export async function refreshAudioDownloadButton(btn,s){
  /* تلاوات الروايات لا تُنزَّل: الزر معطّل ما دام القارئ قارئ رواية. */
  if(playback.reciter.riwaya){setAudioDownloadButton(btn,"unavailable");return}
  const rows=await downloadedAudioPackagesForSurah(s,true);
  setAudioDownloadButton(btn,rows.length?"downloaded":"available");
}
/* تنزيلات قارئ أُزيل من التطبيق لا يمكن تشغيلها ولا حذفها من الواجهة، فتُحذف هنا مع ملفاتها
   التي لا تشاركها تنزيلات أخرى. */
export async function pruneRetiredAudioPackages(){
  const all=audioOfflinePackages(),known=new Set(RECITERS.map(r=>r.id));
  const retired=Object.keys(all).filter(key=>!known.has(key.split(":")[0]));
  if(!retired.length)return;
  const remainingRefs=new Set();
  for(const [key,pkg] of Object.entries(all))if(!retired.includes(key))for(const url of pkg?.urls||[])remainingRefs.add(url);
  try{
    const cache=await caches.open(AUDIO_CACHE_NAME);
    for(const key of retired)for(const url of all[key]?.ownedUrls||[])if(!remainingRefs.has(url))await cache.delete(url,{ignoreVary:true});
  }catch(_){}
  for(const key of retired)delete all[key];
  storageJsonSet(STORAGE_KEYS.audioOffline,all);
}
async function deleteSurahAudioPackages(s,reciterIds,btn){
  const ids=new Set((reciterIds||[]).map(String));if(!ids.size)return;
  const all=audioOfflinePackages(),deleteKeys=[];
  for(const id of ids)deleteKeys.push(`${id}:${Number(s)||1}`);
  const remainingRefs=new Set();
  for(const [key,pkg] of Object.entries(all)){
    if(deleteKeys.includes(key))continue;
    for(const url of pkg?.urls||[])remainingRefs.add(url);
  }
  try{
    const cache=await caches.open(AUDIO_CACHE_NAME);
    for(const key of deleteKeys){
      const pkg=all[key];if(!pkg)continue;
      for(const url of pkg.ownedUrls||[]){if(!remainingRefs.has(url))await cache.delete(url,{ignoreVary:true})}
      delete all[key];
    }
  }catch(_){for(const key of deleteKeys)delete all[key]}
  storageJsonSet(STORAGE_KEYS.audioOffline,all);
  if(btn)await refreshAudioDownloadButton(btn,s);
  window.dispatchEvent(new CustomEvent("zad:audio-downloads"));
  showToast(ids.size>1?"حُذفت التنزيلات المحددة":"حُذف تنزيل السورة");
}
/** حذف تنزيلات السورة: قارئ واحد يُحذف بعد تأكيد، وأكثر من قارئ يُختار منهم. */
export async function openDeleteSurahAudio(s,btn=null){
  const rows=await downloadedAudioPackagesForSurah(s,true);
  if(!rows.length){if(btn)setAudioDownloadButton(btn,"available");window.dispatchEvent(new CustomEvent("zad:audio-downloads"));return}
  if(rows.length===1){
    const name=reading.chapterMap.get(Number(s))?.name_arabic||ar(s),r=rows[0].r;
    const c=sheet("حذف التنزيل",`<div class="audio-offline-message">حذف تنزيل سورة ${escapeHtml(name)} بصوت ${escapeHtml(r.name)}؟ يمكنك تنزيلها مرة أخرى متى شئت.</div><div class="audio-offline-actions"><button type="button" class="ok">إلغاء</button><button type="button" class="delete">حذف</button></div>`);
    c.querySelector(".ok").onclick=()=>c.remove();
    c.querySelector(".delete").onclick=async()=>{c.remove();await deleteSurahAudioPackages(s,[r.id],btn)};
    return;
  }
  const items=rows.map(({r})=>`<label class="audio-offline-checkrow"><input type="checkbox" value="${escapeHtml(r.id)}"><span>${escapeHtml(r.name)}</span></label>`).join("");
  const b=sheet("حذف التنزيل",`<div class="audio-offline-delete-list"><label class="audio-offline-checkrow select-all"><input type="checkbox" id="audioDeleteAll"><span>تحديد الكل</span></label>${items}</div><div class="audio-offline-actions"><button type="button" class="ok">إلغاء</button><button type="button" class="delete">حذف المحدد</button></div>`);
  const all=b.querySelector("#audioDeleteAll"),checks=[...b.querySelectorAll('.audio-offline-checkrow:not(.select-all) input[type="checkbox"]')];
  all.onchange=()=>checks.forEach(x=>x.checked=all.checked);
  checks.forEach(x=>x.onchange=()=>{all.checked=checks.length>0&&checks.every(c=>c.checked);all.indeterminate=checks.some(c=>c.checked)&&!all.checked});
  b.querySelector(".ok").onclick=()=>b.remove();
  b.querySelector(".delete").onclick=async()=>{
    const selected=checks.filter(x=>x.checked).map(x=>x.value);
    if(!selected.length){showToast("اختر قارئًا واحدًا على الأقل");return}
    b.remove();await deleteSurahAudioPackages(s,selected,btn);
  };
}
async function openDownloadedSurahAudio(s,btn){
  const rows=await downloadedAudioPackagesForSurah(s,true);
  if(!rows.length){setAudioDownloadButton(btn,"available");return openAudioDownloadPicker(s,btn)}
  const names=rows.map(({r})=>`<li>${escapeHtml(r.name)}</li>`).join("");
  const more=rows.length<RECITERS.length?'<button type="button" class="audio-offline-more">تنزيل بصوت قارئ آخر</button>':"";
  const b=sheet("التشغيل دون اتصال",`<div class="audio-offline-message">هذه السورة متاحة للتشغيل دون اتصال، بصوت القارئ:<ul>${names}</ul>${more}</div><div class="audio-offline-actions"><button type="button" class="ok">حسنًا</button><button type="button" class="delete">حذف</button></div>`);
  b.querySelector(".ok").onclick=()=>b.remove();
  b.querySelector(".delete").onclick=()=>{b.remove();openDeleteSurahAudio(s,btn)};
  const moreBtn=b.querySelector(".audio-offline-more");if(moreBtn)moreBtn.onclick=()=>{b.remove();openAudioDownloadPicker(s,btn)};
}
async function openAudioDownloadPicker(s,btn){
  if(!navigator.onLine){showToast("يلزم الاتصال بالإنترنت لتنزيل السورة");return}
  if(audioDownloadPreparing||audioDownloadJobs.size){showToast("انتظر اكتمال تنزيل السورة الحالية");return}
  const downloaded=await downloadedAudioPackagesForSurah(s,true),have=new Set(downloaded.map(x=>x.r.id));
  const rows=RECITERS.map(r=>`<button type="button" class="audio-qari-choice${have.has(r.id)?" downloaded":""}" data-qari="${escapeHtml(r.id)}"><span>${escapeHtml(r.name)}</span>${have.has(r.id)?'<small>متاح دون اتصال ✓</small>':""}</button>`).join("");
  const b=sheet("تنزيل السورة",`<div class="audio-offline-prompt">بصوت أي قارئ تود تنزيل هذه السورة؟</div><div class="audio-qari-choices">${rows}</div>`);
  b.querySelectorAll("[data-qari]").forEach(x=>x.onclick=async()=>{
    const r=RECITERS.find(q=>q.id===x.dataset.qari);if(!r)return;
    if(have.has(r.id)){showToast("هذه النسخة متاحة بالفعل دون اتصال");return}
    b.remove();await downloadSurahAudio(s,btn,r);
  });
}
async function downloadSurahAudio(s,btn,r=playback.reciter){
  if(!navigator.onLine){showToast("يلزم الاتصال بالإنترنت لتنزيل السورة");return}
  if(audioDownloadPreparing||audioDownloadJobs.size){showToast("انتظر اكتمال تنزيل السورة الحالية");return}
  const existing=getAudioOfflinePackage(s,r);
  if(existing&&await audioPackageCached(existing)){await openDownloadedSurahAudio(s,btn);return}
  setAudioDownloadButton(btn,"downloading",0);audioDownloadPreparing=true;
  try{
    const pkg=await buildSurahAudioPackage(s,r),tag=audioDownloadTag(s,r);
    const reg=await navigator.serviceWorker?.ready,worker=reg&&(reg.active||reg.waiting||reg.installing);
    if(!worker)throw new Error("service worker");
    audioDownloadJobs.set(tag,{s,btn,pkg,r});
    worker.postMessage({type:"CACHE_AUDIO_PACKAGE",resources:pkg.resources,tag});
    showToast(`جارٍ تنزيل سورة ${reading.chapterMap.get(Number(s))?.name_arabic||ar(s)} بصوت ${r.name}`);
  }catch(e){console.error(e);await refreshAudioDownloadButton(btn,s);showToast("تعذّر بدء تنزيل السورة الآن")}
  finally{audioDownloadPreparing=false}
}
export function bindSurahDownloadButton(btn,s){
  btn.dataset.audioDownload=String(s);setAudioDownloadButton(btn,"available");
  btn.onclick=async()=>{if(playback.reciter.riwaya)return;const rows=await downloadedAudioPackagesForSurah(s,true);if(rows.length)await openDownloadedSurahAudio(s,btn);else await openAudioDownloadPicker(s,btn)};
  refreshAudioDownloadButton(btn,s).catch(()=>{});
}
let quranSearchIndex=storageJsonGet(STORAGE_KEYS.searchIndex,null);
let quranSearchBuildPromise=null;
/* النص الموحّد لكل آية (search-text.mjs)، يُحسب مرة في الجلسة. */
const quranSearchNormalized=new Map();
function searchTextOf(item){
  let text=quranSearchNormalized.get(item.key);
  if(text===undefined){text=searchNormalize(item.text);quranSearchNormalized.set(item.key,text)}
  return text;
}
async function buildQuranSearchIndex(onProgress=()=>{}){
  if(quranSearchIndex)return quranSearchIndex;
  if(quranSearchBuildPromise)return quranSearchBuildPromise;
  quranSearchBuildPromise=(async()=>{
    const verses=new Map();
    for(let from=1;from<=TOTAL_PAGES;from+=8){
      const nums=[];for(let p=from;p<from+8&&p<=TOTAL_PAGES;p++)nums.push(p);
      const batch=await Promise.all(nums.map(p=>getPageData(p)));
      for(const data of batch){
        for(const line of data?.lines||[])for(const w of line.words||[]){
          if(w.type!=="word"||!w.verse_key||!w.text)continue;
          let item=verses.get(w.verse_key);
          if(!item){const v=verseParts(w.verse_key);item={key:w.verse_key,s:v.s,a:v.a,page:Number(data.page)||1,text:""};verses.set(w.verse_key,item)}
          item.text+=(item.text?" ":"")+w.text;
        }
      }
      onProgress(Math.min(TOTAL_PAGES,from+nums.length-1),TOTAL_PAGES);
      await new Promise(r=>setTimeout(r,0));
    }
    quranSearchIndex=[...verses.values()].sort((a,b)=>a.s-b.s||a.a-b.a);
    storageJsonSet(STORAGE_KEYS.searchIndex,quranSearchIndex);
    return quranSearchIndex;
  })().finally(()=>{quranSearchBuildPromise=null});
  return quranSearchBuildPromise;
}
/* البحث: بالنص (المطابقة المتسامحة مع الرسم) أو بالجذر (من «مادة» في تصريف مركز تفسير)، وآخر ما
   بُحث عنه، و«انتقل إلى» سورة وآية أو صفحة في النافذة نفسها. */
const SEARCH_RECENT_KEY="zad:search-recent";
const recentSearches=()=>{try{return JSON.parse(localStorage.getItem(SEARCH_RECENT_KEY)||"[]").slice(0,6)}catch(_){return []}};
function rememberSearch(q,mode){
  const list=recentSearches().filter(x=>!(x.q===q&&x.m===mode));list.unshift({q,m:mode});
  try{localStorage.setItem(SEARCH_RECENT_KEY,JSON.stringify(list.slice(0,6)))}catch(_){}
}
let rootsIndexPromise=null;
const rootsIndex=()=>rootsIndexPromise||(rootsIndexPromise=fetch("/data/words/roots.json",{cache:"force-cache"}).then(r=>{if(!r.ok)throw new Error("roots");return r.json()}).then(d=>d.roots).catch(e=>{rootsIndexPromise=null;throw e}));
const normRootQuery=t=>String(t||"").replace(/[\u064B-\u0652\u0670\s]/g,"").replace(/[أإآٱ]/g,"ا").replace(/ى/g,"ي");
export async function openQuranSearch(){
  let mode="text";
  const currentChapter=[...reading.chapterMap.values()].find(ch=>reading.currentPage>=Number(ch.pages?.[0]||1)&&reading.currentPage<=Number(ch.pages?.[1]||1));
  const initialS=Number(currentChapter?.id)||1;
  const b=sheet("البحث في القرآن",`<div class="quran-search-wrap">
    <div class="qs-modes" role="tablist"><button type="button" class="qs-mode on" data-mode="text">النص</button><button type="button" class="qs-mode" data-mode="root">الجذر</button></div>
    <input class="quran-search-input" id="quranSearchInput" type="search" inputmode="search" autocomplete="off" placeholder="اكتب كلمة أو عبارة…" aria-label="البحث في القرآن">
    <div class="qs-recent"></div>
    <div class="quran-search-status" id="quranSearchStatus"></div>
    <div class="quran-search-results" id="quranSearchResults"></div>
    <div class="qs-jump"><div class="qs-jump-h">انتقل إلى</div>
      <div class="qs-jump-row"><select id="qsJumpSurah" aria-label="السورة">${playerSurahOptions(initialS)}</select><select id="qsJumpAyah" aria-label="الآية">${opts(maxAyah(initialS),1)}</select><button type="button" class="qs-go" id="qsJumpGo">انتقال</button></div>
      <div class="qs-page"><div class="qs-page-label"><b id="qsPageNo"></b><span id="qsPageSurah"></span></div><input type="range" id="qsPageRange" min="1" max="604" step="1" dir="rtl" aria-label="الصفحة"><div class="qs-page-ends"><span>١</span><span>٦٠٤</span></div></div>
    </div></div>`);
  const input=b.querySelector("#quranSearchInput"),status=b.querySelector("#quranSearchStatus"),results=b.querySelector("#quranSearchResults"),recent=b.querySelector(".qs-recent"),jump=b.querySelector(".qs-jump");
  const goKey=async(key,page)=>{b.remove();const hp=document.querySelector(".quran-index");if(hp?.dataset.homeMode==="1")reading.readerReturnToQuranHome=true;hp?.remove();const p=page||await getVersePage(key);if(!p)return;await go(p);await ensurePage(p);const a=key&&ayahElements(key,document.querySelector(`.page[data-page="${p}"]`)||document)[0];if(a)selectVerse(key,a,true)};
  /* انتقل إلى */
  const ss=b.querySelector("#qsJumpSurah"),aa=b.querySelector("#qsJumpAyah");
  ss.onchange=()=>{aa.innerHTML=opts(maxAyah(Number(ss.value)||1),1)};
  b.querySelector("#qsJumpGo").onclick=()=>goKey(`${Number(ss.value)||1}:${Number(aa.value)||1}`);
  /* الصفحة بالمؤشر: يتغير الرقم واسم السورة أثناء السحب، وترك المؤشر ينقل إلى الصفحة */
  const pr=b.querySelector("#qsPageRange"),pno=b.querySelector("#qsPageNo"),psu=b.querySelector("#qsPageSurah");
  const showPage=p=>{pno.textContent=`الصفحة ${ar(p)}`;const n=surahNameOfPage(p);psu.textContent=n?`سورة ${n}`:""};
  pr.value=String(reading.currentPage||1);showPage(Number(pr.value));
  pr.addEventListener("input",()=>showPage(Number(pr.value)));
  pr.addEventListener("change",()=>goKey(null,Number(pr.value)));
  /* آخر ما بُحث عنه */
  const drawRecent=()=>{
    const list=recentSearches();
    recent.innerHTML=list.map((x,i)=>`<button type="button" class="qs-chip" data-i="${i}"><span>${escapeHtml(x.q)}</span>${x.m==="root"?"<small>جذر</small>":""}</button>`).join("");
    recent.querySelectorAll("[data-i]").forEach(c=>c.onclick=()=>{const x=list[Number(c.dataset.i)];setMode(x.m);input.value=x.q;run()});
  };
  const idle=()=>{const empty=!input.value.trim();recent.hidden=!empty||!recentSearches().length;jump.hidden=!empty;if(empty){results.replaceChildren();status.textContent=mode==="root"?"اكتب حروف الجذر، مثل: قول":"اكتب حرفين على الأقل."}};
  const setMode=m=>{mode=m;b.querySelectorAll(".qs-mode").forEach(x=>x.classList.toggle("on",x.dataset.mode===m));input.placeholder=m==="root"?"اكتب الجذر، مثل: قول أو علم":"اكتب كلمة أو عبارة…"};
  b.querySelectorAll(".qs-mode").forEach(x=>x.onclick=()=>{setMode(x.dataset.mode);run()});
  const resultRow=(key,s,a,page,extra="")=>{
    const btn=document.createElement("button");btn.type="button";btn.className="quran-search-result";
    btn.innerHTML=`<b>${escapeHtml(uthmaniVerseNow(key)||"")}</b><small>سورة ${escapeHtml(reading.chapterMap.get(s)?.name_arabic||ar(s))} · الآية ${ar(a)}، الصفحة ${ar(page)}${extra}</small>`;
    btn.onclick=()=>{rememberSearch(input.value.trim(),mode);goKey(key,page)};
    return btn;
  };
  /* نص الآيات بالرسم العثماني حين تصل ملفات سورها */
  const fillText=(rows,items,mine)=>{for(const s of new Set(items.map(x=>x.s)))uthmaniLoad(s).then(()=>{if(mine!==token)return;items.forEach((x,i)=>{if(x.s===s&&rows[i]){const t=uthmaniVerseNow(x.key);if(t)rows[i].querySelector("b").textContent=t}})})};
  let token=0;
  async function run(){
    const mine=++token;idle();if(!input.value.trim())return;
    results.replaceChildren();
    if(mode==="root"){
      const q=normRootQuery(input.value);
      if(q.length<2){status.textContent="اكتب حرفين على الأقل من الجذر.";return}
      let R;try{status.textContent="جاري البحث…";R=await rootsIndex()}catch(_){if(mine===token)status.textContent="تعذّر تحميل الجذور الآن.";return}
      if(mine!==token)return;
      const list=R[q];
      if(!list){
        const near=Object.keys(R).filter(r=>r.startsWith(q)).slice(0,12);
        status.textContent=near.length?"لا يوجد جذر بهذه الحروف تمامًا. هل تقصد:":"لا يوجد جذر بهذه الحروف.";
        const box=document.createElement("div");box.className="qs-recent";
        box.innerHTML=near.map(r=>`<button type="button" class="qs-chip" data-r="${r}">${r}</button>`).join("");
        box.querySelectorAll("[data-r]").forEach(c=>c.onclick=()=>{input.value=c.dataset.r;run()});
        results.appendChild(box);return;
      }
      const words=list.reduce((n,x)=>n+x[3],0);
      status.textContent=`الجذر «${q}»: ${ar(words)} كلمة في ${ar(list.length)} آية${list.length>150?"، وهذه أول ١٥٠":""}`;
      const items=list.slice(0,150).map(([s,a,page,n])=>({key:`${s}:${a}`,s,a,page,n}));
      const frag=document.createDocumentFragment(),rows=items.map(x=>resultRow(x.key,x.s,x.a,x.page,x.n>1?` · ${ar(x.n)} كلمات`:""));
      rows.forEach(r=>frag.appendChild(r));results.appendChild(frag);fillText(rows,items,mine);
      return;
    }
    const q=normalizeArabic(input.value.trim()),matcher=searchMatcher(input.value);
    if(q.length<2){status.textContent="اكتب حرفين على الأقل.";return}
    if(!quranSearchIndex){status.textContent="جاري تجهيز البحث لأول مرة…"}
    let index;
    try{index=await buildQuranSearchIndex((p,total)=>{if(mine===token)status.textContent=`تجهيز البحث… ${ar(Math.round(p/total*100))}٪`})}
    catch(_){if(mine===token)status.textContent="تعذر تجهيز البحث الآن.";return}
    if(mine!==token)return;
    const matches=[];
    for(const item of index){
      if(matcher.test(searchTextOf(item))){matches.push(item);if(matches.length>=80)break}
    }
    status.textContent=matches.length?`${ar(matches.length)} نتيجة${matches.length>=80?" أولى":""}`:"لا توجد نتائج.";
    const frag=document.createDocumentFragment(),rows=matches.map(item=>{const r=resultRow(item.key,item.s,item.a,item.page);if(!uthmaniVerseNow(item.key))r.querySelector("b").textContent=cleanSimpleQuranText(item.text);return r});
    rows.forEach(r=>frag.appendChild(r));results.appendChild(frag);fillText(rows,matches,mine);
  }
  drawRecent();idle();
  let timer=0;input.addEventListener("input",()=>{clearTimeout(timer);timer=setTimeout(run,180)});
  input.addEventListener("keydown",e=>{if(e.key==="Enter"&&input.value.trim()){rememberSearch(input.value.trim(),mode);drawRecent()}});
  /* لا تُفتح لوحة المفاتيح وحدها: تظهر حين يضغط المستخدم صندوق الكتابة (اقتراح أيمن)، فتبقى النافذة
     كاملة لمن جاء لـ«انتقل إلى». */
}
function openReaderJump(closeHub=()=>{}){
  const currentChapter=[...reading.chapterMap.values()].find(ch=>reading.currentPage>=Number(ch.pages?.[0]||1)&&reading.currentPage<=Number(ch.pages?.[1]||1));
  const initialS=Number(currentChapter?.id)||Number(playback.play.surah)||1;
  const b=sheet("انتقل إلى",`<div class="settings"><div class="field"><label>السورة</label><select id="readerJumpSurah">${playerSurahOptions(initialS)}</select></div><div class="field"><label>الآية</label><select id="readerJumpAyah">${opts(maxAyah(initialS),1)}</select></div><button type="button" class="apply" id="applyReaderJump">انتقال</button></div>`);
  const ss=b.querySelector("#readerJumpSurah"),aa=b.querySelector("#readerJumpAyah");
  ss.onchange=()=>{aa.innerHTML=opts(maxAyah(Number(ss.value)||1),1)};
  b.querySelector("#applyReaderJump").onclick=async()=>{
    const s=Number(ss.value)||1,a=Number(aa.value)||1,key=`${s}:${a}`;const p=await getVersePage(key);
    b.remove();closeHub();if(!p)return;await go(p);await ensurePage(p);const anchor=ayahElements(key,document.querySelector(`.page[data-page="${p}"]`)||document)[0];if(anchor)selectVerse(key,anchor,true);
  };
}
export async function shareHubPayload(payload){
  try{if(navigator.share)await navigator.share({title:payload.title,url:payload.url});else await copyText(payload.url,"تم نسخ رابط المشاركة")}
  catch(e){if(e?.name!=="AbortError")showToast("تعذّرت المشاركة الآن")}
}
export function setIndexPlaybackBoundary(stop){clearRepeatAll();if(stop)playback.repeatMode="off";playback.continuousStopRef=stop||null}
async function playSurahFromHub(s,closeHub){
  s=Number(s)||1;
  if(!navigator.onLine&&!await ensureOfflinePlaybackReciter(s,{chooseWhenMultiple:true}))return;
  setIndexPlaybackBoundary(null);
  playback.continuousMode=true;storageSet(STORAGE_KEYS.continuous,"1");
  playback.play={surah:s,from:1,to:1,current:1,repeatAyah:1,repeatAyahLeft:1,repeatGroup:1,repeatGroupLeft:1,repeatSurah:1,repeatSurahLeft:1,speed:playback.play.speed||1};
  playback.pendingSurahBasmala=(s!==1&&s!==9);playback.basmalaFallbackTarget=null;
  closeHub();const p=Number(reading.chapterMap.get(s)?.pages?.[0]||1);await go(p);await playCurrent(true);
}
export function prepareSurahFromDeepLink(s){
  s=Number(s)||1;
  setIndexPlaybackBoundary(null);
  playback.continuousMode=true;storageSet(STORAGE_KEYS.continuous,"1");
  playback.play={surah:s,from:1,to:1,current:1,repeatAyah:1,repeatAyahLeft:1,repeatGroup:1,repeatGroupLeft:1,repeatSurah:1,repeatSurahLeft:1,speed:playback.play.speed||1};
  playback.pendingSurahBasmala=(s!==1&&s!==9);playback.basmalaFallbackTarget=null;
  updatePlayer();showPlayer(true);
  setTimeout(()=>showToast(`اضغط تشغيل للاستماع بصوت ${playback.reciter.name}`),220);
}
async function playJuzFromHub(j,closeHub){
  if(isSurahOnly()){showToast("تشغيل الجزء يحتاج قارئاً يدعم تحديد الآيات. يمكنك اختيار سورة كاملة بهذا الصوت.");return}
  j=Math.max(1,Math.min(30,Number(j)||1));const start=LOCAL_HIZB_QUARTERS[(j-1)*8];
  const next=j<30?LOCAL_HIZB_QUARTERS[j*8]:null;const stop=next?previousAyahRef(Number(next[0]),Number(next[1])):{s:114,a:maxAyah(114)};
  setIndexPlaybackBoundary(stop);playback.continuousMode=true;storageSet(STORAGE_KEYS.continuous,"1");
  playback.play={surah:Number(start[0]),from:Number(start[1]),to:Number(start[1]),current:Number(start[1]),repeatAyah:1,repeatAyahLeft:1,repeatGroup:1,repeatGroupLeft:1,repeatSurah:1,repeatSurahLeft:1,speed:playback.play.speed||1};
  closeHub();await go(Number(start[2]));await playCurrent(true);
}
function openQuranHubMenu(closeHub){
  const dark=document.documentElement.dataset.theme==="dark";
  const themeIcon=dark
    ?'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.5 1.5M17.6 17.6l1.5 1.5M2 12h2M20 12h2M4.9 19.1l1.5-1.5M17.6 6.4l1.5-1.5"/></svg>'
    :'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9Z"/></svg>';
  const arrow='<span class="quran-option-arrow" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m14 6-6 6 6 6"/></svg></span>';
  const b=sheet("قائمة الأدوات",`<div class="quran-options-intro">إعدادات سريعة للقارئ</div><div class="quran-hub-menu">
    <button type="button" data-hub="jump"><span class="quran-option-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6h10M5 12h7M5 18h10"/><path d="m16 10 3 2-3 2"/></svg></span><span class="quran-option-copy"><strong>انتقل إلى</strong><small>سورة وآية</small></span>${arrow}</button>
    <button type="button" data-hub="offline"><span class="quran-option-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M5 19h14"/></svg></span><span class="quran-option-copy"><strong>التنزيل للقراءة دون اتصال</strong><small>اختر ما يعمل على جهازك دون إنترنت</small></span>${arrow}</button>
    <button type="button" data-hub="theme"><span class="quran-option-icon gold">${themeIcon}</span><span class="quran-option-copy"><strong>${dark?"الوضع النهاري":"الوضع الليلي"}</strong><small>تغيير مظهر القارئ</small></span>${arrow}</button>
    <button type="button" data-hub="guide"><span class="quran-option-icon gold"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 0 1 5 0c0 1.2-.9 1.8-1.7 2.3-.5.3-.8.7-.8 1.3v.4M12 16.8v.2"/></svg></span><span class="quran-option-copy"><strong>دليل الاستخدام</strong><small>جولة قصيرة في إيماءات القارئ وأدواته</small></span>${arrow}</button>
  </div>`);
  b.querySelector(".sheet")?.classList.add("quran-options-sheet");
  b.querySelector('[data-hub="jump"]').onclick=()=>{b.remove();openReaderJump(closeHub)};
  b.querySelector('[data-hub="offline"]').onclick=()=>{b.remove();openDownloads()};
  b.querySelector('[data-hub="theme"]').onclick=()=>{setTheme(dark?"light":"dark");b.remove()};
  /* الدليل يجري على صفحة المصحف: يُغلق الفهرس، ويعود الدليل بعده إلى الصفحة التي كان عليها القارئ. */
  b.querySelector('[data-hub="guide"]').onclick=()=>{b.remove();closeHub();openGuide()};
}
/* أقسام زاد الخير الخمسة، كما في الصفحة الرئيسية. تظهر في الفهرس وحده، لا فوق صفحات المصحف. */
export const READER_APP_TABS=`<nav class="reader-app-tabs" aria-label="الأقسام" style="--app-tab-i:1"><span class="reader-app-dot" aria-hidden="true"></span>
  <a href="/" data-app-tab="home"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 10 9-7 9 7v11h-6v-6h-6v6H3Z"/></svg><span data-label="الرئيسية">الرئيسية</span></a>
  <a href="/quran-index/" aria-current="page" data-app-tab="quran"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v15M3 4c4-1 6 0 9 2 3-2 5-3 9-2v15c-4-1-6 0-9 2-3-2-5-3-9-2Z"/></svg><span data-label="القرآن">القرآن</span></a>
  <a href="/quran-listen/?from=zad" data-app-tab="listen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4.6" height="6.6" rx="2"/><rect x="16.4" y="14" width="4.6" height="6.6" rx="2"/></svg><span data-label="التلاوة">التلاوة</span></a>
  <a href="/?section=khatmahs" data-app-tab="khatmahs"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3"/><path d="M3 21v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 5"/></svg><span data-label="الختمات">الختمات</span></a>
  <a href="/?section=prayer" data-app-tab="prayer"><svg viewBox="0 0 25 24" aria-hidden="true"><path d="M9.15 9C5.68 5.5 11.01 3.75 12.5 2c1.49 1.75 6.82 3.5 3.35 7Z"/><path d="M18.5 12v-1c0-1.5-.5-2-2-2h-8c-1.5 0-2 .5-2 2v1"/><path d="M17.5 12h-10c-2.5 0-3 .5-3 3v4c0 2.5.5 3 3 3h10c2.5 0 3-.5 3-3v-4c0-2.5-.5-3-3-3Z"/><path d="M10 22v-3c0-3 2.5-4 2.5-4s2.5 1 2.5 4v3"/></svg><span data-label="المواقيت">المواقيت</span></a>
</nav>`;
/* شريط عناوين الأعمدة فوق فهرسي السور والأجزاء: يقول ما هو الرقم وما هي الأزرار.
   يأخذ أصناف الصفوف نفسها، فيقع كل عنوان فوق عموده بالقياسات نفسها على كل عرض.
   aria-hidden لأن لكل زر في الصف اسمه الكامل لقارئ الشاشة أصلًا. */
const SURAH_COLUMN_HEAD=`<div class="quran-index-row quran-index-row-with-actions quran-index-colhead" aria-hidden="true"><span class="quran-index-surah-num"></span><span class="quran-index-row-main"><span class="quran-index-main">السورة</span><span class="quran-index-page">الصفحة</span></span><span class="quran-index-actions"><span class="quran-index-action">تشغيل</span><span class="quran-index-action">مشاركة</span><span class="quran-index-action">تنزيل</span></span></div>`;
const JUZ_COLUMN_HEAD=`<div class="juz-accordion-head-v80 quran-index-colhead" aria-hidden="true"><span class="juz-accordion-head-main"><span class="juz-accordion-title">الجزء</span><span></span></span><span class="quran-index-actions"><span class="quran-index-action">تشغيل</span><span class="quran-index-action">مشاركة</span></span></div>`;
export function openQuranIndex(initialTab="s",options={}){
  document.querySelector(".quran-index")?.remove();
  const homeMode=!!options.home,fromReader=!homeMode;
  if(homeMode)saveReaderSurface("quran-home",{tab:initialTab});
  const panel=document.createElement("section");panel.className="quran-index";panel.setAttribute("aria-label","القرآن العظيم");panel.dataset.homeMode=homeMode?"1":"0";
  const firstIcon=homeMode?'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="m19.648 5.437-.659-1.043c-.364-.577-.546-.866-.785-.892-.238-.027-.505.247-1.038.795-1.722 1.77-3.444 1.508-5.166 4.691-1.722-3.183-3.444-2.921-5.166-4.691-.533-.548-.8-.822-1.038-.795-.239.026-.421.315-.785.892l-.658 1.043c-.255.402-.382.604-.347.816.034.212.217.357.584.647l6.182 4.898c.591.468.887.702 1.228.702s.637-.234 1.228-.702L19.41 6.9c.367-.29.55-.435.584-.647.035-.212-.092-.414-.346-.816M22 8.5l-16 12v-4.696M2 8.5l16 12v-4.696"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l7 7-7 7"/></svg>';
  panel.innerHTML=`<div class="quran-index-head"><div class="quran-index-title">القرآن العظيم</div><div class="quran-index-head-actions"><button class="quran-index-head-action" type="button" data-hub-action="resume" aria-label="${homeMode?"متابعة القراءة":"العودة إلى المصحف"}">${firstIcon}</button><button class="quran-index-head-action" type="button" data-hub-action="search" aria-label="البحث"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg></button><button class="quran-index-head-action" type="button" data-hub-action="more" aria-label="قائمة الأدوات"><svg viewBox="0 0 24 24" aria-hidden="true" class="quran-more-icon"><circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/></svg></button></div></div>
    <div class="quran-index-tabs" role="tablist"><button class="quran-index-tab active" type="button" data-tab="s">السور</button><button class="quran-index-tab" type="button" data-tab="j">الأجزاء</button><button class="quran-index-tab" type="button" data-tab="m">الانتقال إلى</button></div>
    <div class="quran-index-viewport" id="quranIndexViewport"><div class="quran-index-track" id="quranIndexTrack"><div class="quran-index-pane" data-pane="m"><div class="quran-index-scroll quran-index-bookmarks" id="quranBookmarkList"></div></div><div class="quran-index-pane" data-pane="j">${JUZ_COLUMN_HEAD}<div class="quran-index-scroll quran-index-juz-list" id="quranJuzList"></div></div><div class="quran-index-pane" data-pane="s">${SURAH_COLUMN_HEAD}<div class="quran-index-scroll" id="quranSurahList"></div></div></div></div>${READER_APP_TABS}`;
  document.body.appendChild(panel);
  const surahHost=panel.querySelector("#quranSurahList"),juzHost=panel.querySelector("#quranJuzList"),bookmarkHost=panel.querySelector("#quranBookmarkList");
  const viewport=panel.querySelector("#quranIndexViewport"),slider=panel.querySelector("#quranIndexTrack");
  let alive=true,activeTab="",ix=0,iy=0;const close=()=>{alive=false;panel.remove()};
  const leaveHubForReader=()=>{
    /* إن غادر القارئ الفهرس قبل اكتمال الإقلاع، تعود شاشة التحميل حتى تُرسم الصفحة. */
    if(!reading.readerBooted)loading.classList.remove("hide");
    reading.readerReturnToListen=false;
    enterReaderSurface({consumeTarget:true,fromHome:homeMode});close();
  };
  /* تبويب القرآن هو الصفحة الحالية: يعيد إلى السور بدل إعادة التحميل. */
  panel.querySelector('[data-app-tab="quran"]')?.addEventListener("click",e=>{e.preventDefault();setTab("s")});
  /* «التلاوة» في الصفحة نفسها: يُفتح دون إعادة تحميل، والتلاوة مستمرة. */
  panel.querySelector('[data-app-tab="listen"]')?.addEventListener("click",e=>{e.preventDefault();close();openListenPage()});
  /* الأقسام الأخرى: يتحرك المؤشر أولًا، ثم تُفتح الصفحة؛ والشريط يبقى ثابتًا أثناء الانتقال. */
  const appTabs=panel.querySelector(".reader-app-tabs");
  appTabs?.querySelectorAll("a[data-app-tab]:not([data-app-tab=quran]):not([data-app-tab=listen])").forEach(link=>link.addEventListener("click",e=>{
    if(e.metaKey||e.ctrlKey||e.shiftKey||e.button)return;
    e.preventDefault();
    const links=[...appTabs.querySelectorAll("a[data-app-tab]")];
    links.forEach(a=>a===link?a.setAttribute("aria-current","page"):a.removeAttribute("aria-current"));
    appTabs.style.setProperty("--app-tab-i",String(links.indexOf(link)));
    const still=window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    setTimeout(()=>{location.href=link.getAttribute("href")},still?0:280);
  }));
  panel.querySelector('[data-hub-action="resume"]').onclick=leaveHubForReader;
  panel.querySelector('[data-hub-action="search"]').onclick=openQuranSearch;
  panel.querySelector('[data-hub-action="more"]').onclick=()=>openQuranHubMenu(leaveHubForReader);
  const currentJuz=()=>juzForPage(reading.currentPage);
  function centerIndexItem(host,item){if(!host||!item)return;requestAnimationFrame(()=>{if(!alive||!host.isConnected||!item.isConnected)return;const hr=host.getBoundingClientRect(),ir=item.getBoundingClientRect(),delta=ir.top-hr.top-(host.clientHeight-ir.height)/2;host.scrollTop=Math.max(0,host.scrollTop+delta)})}
  function drawSurahs(){
    if(surahHost.dataset.ready==="1")return;
    const frag=document.createDocumentFragment();
    for(const ch of(reading.qcfMeta?.chapters||[])){
      const start=Number(ch.pages?.[0]||1),end=Number(ch.pages?.[1]||start),isCurrent=reading.currentPage>=start&&reading.currentPage<=end,row=document.createElement("div");row.className="quran-index-row quran-index-row-with-actions"+(isCurrent?" current":"");
      row.innerHTML=`<span class="quran-index-surah-num">${ar(ch.id)}</span><button class="quran-index-row-main" type="button"><span class="quran-index-main"><span class="quran-index-name">سورة ${escapeHtml(ch.name_arabic)}</span><span class="quran-index-meta">${revelationArabic(ch.revelation_place)} - ${ar(ch.verses_count)} آية</span></span><span class="quran-index-page">${ar(start)}</span></button><span class="quran-index-actions"><button class="quran-index-action play" type="button" aria-label="تشغيل سورة ${escapeHtml(ch.name_arabic)}">${HUB_PLAY_ICON}</button><button class="quran-index-action share" type="button" aria-label="مشاركة سورة ${escapeHtml(ch.name_arabic)}">${HUB_SHARE_ICON}</button><button class="quran-index-action download" type="button" aria-label="تنزيل سورة ${escapeHtml(ch.name_arabic)} للاستماع دون اتصال">${HUB_DOWNLOAD_ICON}</button></span>`;
      row.querySelector(".quran-index-row-main").onclick=async()=>{leaveHubForReader();await go(start)};row.querySelector(".play").onclick=()=>playSurahFromHub(ch.id,leaveHubForReader);row.querySelector(".share").onclick=()=>shareHubPayload({title:`سورة ${ch.name_arabic} | زاد الخير`,url:publicSurahUrl(ch.id)});bindSurahDownloadButton(row.querySelector(".download"),ch.id);frag.appendChild(row);
    }
    surahHost.appendChild(frag);surahHost.dataset.ready="1";const current=surahHost.querySelector(".quran-index-row.current");if(current)centerIndexItem(surahHost,current);
  }
  function createQuarterRow(info){
    const key=`${info.surah}:${info.ayah}`,row=document.createElement("button");row.type="button";row.className="quran-index-row quran-index-quarter-row";row.dataset.verseKey=key;const next=LOCAL_HIZB_QUARTERS[info.rub]||null,nextPage=next?Number(next[2]):TOTAL_PAGES+1;if(reading.currentPage>=info.page&&reading.currentPage<nextPage)row.classList.add("current");const ringClass=info.phase===0?"start":`q${info.phase}`,cached=indexExcerptCache[key]||"";row.innerHTML=`<span class="hizb-ring ${ringClass}">${info.phase===0?ar(info.hizb):""}</span><span class="quran-index-main"><span class="quran-index-quarter-title ${cached?"":"index-excerpt-placeholder"}" data-excerpt>${escapeHtml(cached||"بداية ربع الحزب")}</span><span class="quran-index-meta">سورة ${escapeHtml(reading.chapterMap.get(info.surah)?.name_arabic||ar(info.surah))}، آية ${ar(info.ayah)}</span></span><span class="quran-index-page">${ar(info.page)}</span>`;row.onclick=async()=>{leaveHubForReader();await go(info.page);await ensurePage(info.page);const a=document.querySelector(`.page[data-page="${info.page}"] .verse-segment[data-key="${key}"]`);if(a)selectVerse(key,a,true)};return row;
  }
  function enrichQuarterRows(rows){const work=async()=>{for(const row of rows){if(!alive||!row.isConnected)break;const key=row.dataset.verseKey;if(indexExcerptCache[key])continue;const info=row._quarterInfo,target=row.querySelector("[data-excerpt]");try{const txt=await verseExcerptForIndex(key,info.page);if(txt&&alive&&target&&target.isConnected){target.textContent=txt;target.classList.remove("index-excerpt-placeholder")}}catch(_){}}};if("requestIdleCallback" in window)requestIdleCallback(()=>work(),{timeout:700});else setTimeout(work,40)}
  function toggleJuz(section,force){const open=typeof force==="boolean"?force:!section.classList.contains("open");section.classList.toggle("open",open);section.querySelector(".juz-accordion-head-main").setAttribute("aria-expanded",open?"true":"false");const inner=section.querySelector(".juz-accordion-body-inner");if(!open){setTimeout(()=>{if(!section.classList.contains("open")){inner.replaceChildren();delete inner.dataset.ready}},280);return}if(inner.dataset.ready==="1")return;const j=Number(section.dataset.juz),rows=[],frag=document.createDocumentFragment();for(const info of localQuarterRowsForJuz(j)){const row=createQuarterRow(info);row._quarterInfo=info;rows.push(row);frag.appendChild(row)}inner.appendChild(frag);inner.dataset.ready="1";enrichQuarterRows(rows)}
  function drawJuz(){
    if(juzHost.dataset.ready==="1")return;const frag=document.createDocumentFragment(),cur=currentJuz();
    for(let j=1;j<=30;j++){const[from,to]=JUZ_PAGES[j-1],section=document.createElement("section");section.className="juz-accordion";section.dataset.juz=j;const head=document.createElement("div");head.className="juz-accordion-head-v80"+(j===cur?" current":"");head.innerHTML=`<button type="button" class="juz-accordion-head-main" aria-expanded="false"><span class="juz-accordion-title"><b>الجزء ${ar(j)}</b><small>الصفحات ${ar(from)}–${ar(to)}</small></span><span class="juz-accordion-chevron" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></span></button><span class="quran-index-actions"><button class="quran-index-action play" type="button" aria-label="تشغيل الجزء ${ar(j)}">${HUB_PLAY_ICON}</button><button class="quran-index-action share" type="button" aria-label="مشاركة الجزء ${ar(j)}">${HUB_SHARE_ICON}</button></span>`;const body=document.createElement("div");body.className="juz-accordion-body";body.innerHTML='<div class="juz-accordion-body-inner"></div>';head.querySelector(".juz-accordion-head-main").onclick=()=>toggleJuz(section);head.querySelector(".play").onclick=()=>playJuzFromHub(j,leaveHubForReader);head.querySelector(".share").onclick=()=>shareHubPayload({title:`الجزء ${ar(j)} | زاد الخير`,url:publicJuzUrl(j)});section.append(head,body);frag.appendChild(section)}
    juzHost.appendChild(frag);juzHost.dataset.ready="1";const current=juzHost.querySelector(".juz-accordion-head-v80.current");if(current)centerIndexItem(juzHost,current);
  }
  async function drawBookmarks(){
    if(bookmarkHost.dataset.ready==="1")return;bookmarkHost.dataset.ready="1";bookmarkHost.innerHTML='<div class="quran-bookmark-empty">تحميل المواضع…</div>';
    const recent=loadList(STORAGE_KEYS.recentVisits).slice(0,RECENT_VISITS_LIMIT),pagesList=loadPageBookmarks(),groups=[];
    for(const [name,kind,items] of [["آخر الزيارات","recent",recent],["العلامات","page",pagesList]]){
      const rows=[];
      for(const x of items){const info=await pageDisplayInfo(x.page),mk=MARK_KINDS.find(([k])=>k===x.kind);rows.push({kind,mark:x.kind,page:info.page,title:mk?`${mk[1]}: سورة ${info.sname}`:`سورة ${info.sname}`,meta:`الصفحة ${ar(info.page)}، الجزء ${ar(info.juz)}`})}
      groups.push({name,kind,rows});
    }
    /* علامة التوقف (stop-mark.mjs): أول القائمة، بسورتها وآيتها، وتُزال من هنا أيضًا. */
    const st=stopMark(),stopInfo=st?await pageDisplayInfo(Number(st.page)):null;
    if(!alive)return;
    bookmarkHost.replaceChildren();
    if(st&&stopInfo){
      const v=verseParts(st.ayah),sec=document.createElement("section");
      sec.className="quran-bookmark-group ref-stop";sec.innerHTML="<h4>علامة التوقف</h4>";
      const row=document.createElement("div");row.className="quran-bookmark-row";
      row.innerHTML=`<button type="button" class="quran-bookmark-open"><b>${stopRing}سورة ${escapeHtml(v.sname)} · الآية ${ar(shownAyah(v.s,v.a))}</b><small>الصفحة ${ar(stopInfo.page)}، الجزء ${ar(stopInfo.juz)}</small></button><button type="button" class="quran-bookmark-del" aria-label="إزالة علامة التوقف">×</button>`;
      row.querySelector(".quran-bookmark-open").onclick=()=>{leaveHubForReader();openStopMark()};
      row.querySelector(".quran-bookmark-del").onclick=()=>{setStopMark(null);bookmarkHost.dataset.ready="";drawBookmarks();showToast("أُزيلت علامة التوقف")};
      sec.appendChild(row);bookmarkHost.appendChild(sec);
    }
    /* تظليلات الحافظ وتعليقاته (hafiz.mjs)، بترتيب المصحف. */
    const marks=allMarks();let marksSec=null;
    if(marks.length){
      const sec=document.createElement("section");sec.className="quran-bookmark-group ref-marks";sec.innerHTML=`<h4>تظليلاتي وتعليقاتي</h4>`;
      for(const m of marks){
        const v=m.k?verseParts(m.k):null;
        const row=document.createElement("div");row.className="quran-bookmark-row hz-row";
        row.innerHTML=`<button type="button" class="quran-bookmark-open"><b>${m.c?`<i class="hz-sw hz-c${m.c}"></i>`:""}<span class="hz-row-word">${escapeHtml(m.w||"")}</span>${v?`<span class="hz-row-ref">سورة ${escapeHtml(v.sname)} · الآية ${ar(shownAyah(v.s,v.a))}</span>`:""}</b>${m.n?`<small>${escapeHtml(m.n.length>90?m.n.slice(0,90)+"…":m.n)}</small>`:""}</button>`;
        row.querySelector(".quran-bookmark-open").onclick=async()=>{leaveHubForReader();if(m.p)await go(m.p);if(m.n){const el=document.querySelector(`.page[data-page="${m.p}"] [data-gi="${m.gi}"]`);openNote(m.gi,el)}};
        sec.appendChild(row);
      }
      marksSec=sec;
    }
    for(const {name,kind,rows} of groups){
      const sec=document.createElement("section");sec.className=`quran-bookmark-group ${kind==="recent"?"ref-recent":"ref-pages"}`;sec.innerHTML=`<h4>${name}</h4>`;
      if(!rows.length)sec.insertAdjacentHTML("beforeend",`<div class="quran-bookmark-empty">${kind==="recent"?"ستظهر هنا مواضع آخر زياراتك.":"لحفظ موضعك، اضغط «أضف علامة» من أدوات القراءة."}</div>`);
      for(const item of rows){
        const row=document.createElement("div");row.className="quran-bookmark-row";
        row.innerHTML=`<button type="button" class="quran-bookmark-open"><b>${item.mark?`<svg class="mk-ribbon mk-${item.mark}" viewBox="0 0 24 32" aria-hidden="true"><path d="M3 0h18v30l-9-6-9 6Z"/></svg>`:""}${escapeHtml(item.title)}</b><small>${escapeHtml(item.meta)}</small></button>${kind==="recent"?"":`<button type="button" class="quran-bookmark-del" aria-label="إزالة ${escapeHtml(MARK_KINDS.find(([k])=>k===item.mark)?.[1]||"العلامة")} من الصفحة ${ar(item.page)}">×</button>`}`;
        row.querySelector(".quran-bookmark-open").onclick=async()=>{leaveHubForReader();await go(item.page)};
        const del=row.querySelector(".quran-bookmark-del");
        if(del)del.onclick=()=>{if(setPageBookmark(item.page,false,item.mark)){bookmarkHost.dataset.ready="";drawBookmarks();showToast("أُزيلت العلامة")}};
        sec.appendChild(row);
      }
      bookmarkHost.appendChild(sec);
    }
    if(marksSec)bookmarkHost.appendChild(marksSec);
  }
  function setTab(kind){if(!["s","j","m"].includes(kind)||kind===activeTab)return;activeTab=kind;if(homeMode)saveReaderSurface("quran-home",{tab:kind});panel.querySelectorAll(".quran-index-tab").forEach(x=>x.classList.toggle("active",x.dataset.tab===kind));slider.style.transform=kind==="s"?"translate3d(-66.666666%,0,0)":kind==="j"?"translate3d(-33.333333%,0,0)":"translate3d(0,0,0)";if(kind==="s")drawSurahs();else if(kind==="j")drawJuz();else drawBookmarks();viewport.scrollLeft=0}
  panel.querySelectorAll(".quran-index-tab").forEach(x=>x.onclick=()=>setTab(x.dataset.tab));viewport.addEventListener("pointerdown",e=>{ix=e.clientX;iy=e.clientY},{passive:true});viewport.addEventListener("pointerup",e=>{const dx=e.clientX-ix,dy=e.clientY-iy;if(Math.abs(dx)<52||Math.abs(dx)<Math.abs(dy)*1.25)return;if(activeTab==="s"&&dx>0)setTab("j");else if(activeTab==="j"&&dx>0)setTab("m");else if(activeTab==="m"&&dx<0)setTab("j");else if(activeTab==="j"&&dx<0)setTab("s")},{passive:true});
  setTab(["s","j","m"].includes(initialTab)?initialTab:"s");
}

/* ربط الأزرار والأحداث، يستدعيه app.js في موضع هذا القسم القديم فلا يتغيّر ترتيب الإقلاع. */
export function initLibrary(){
  if(!Array.isArray(quranSearchIndex))quranSearchIndex=null;
  document.getElementById("quranHomeBtn").onclick=()=>openQuranIndex("s",{home:false});
}
