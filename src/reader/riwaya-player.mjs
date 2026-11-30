/* ---------- تلاوة الرواية المختارة ----------
   في غير حفص يكون القارئ قارئ الرواية وحده (riwaya-audio.mjs)، بلا اختيار؛ ويعود قارئ
   المستخدم في حفص كما كان. صفحات «الاستماع» لا تتأثر بالرواية. */
import { releaseAudioPreload } from "./audio-playback.mjs";
import { playback } from "./player-state.mjs";
import { syncPlay, updateReciterMarquee } from "./player-ui.mjs";
import { audio } from "./reader-dom.mjs";
import { showToast } from "./reader-hooks.mjs";
import { defaultReciter, RECITERS } from "./reciters.mjs";
import { loadRiwayaAudio, riwayaAyahFiles, riwayaAyahNumber } from "./riwaya-audio.mjs";
import { riwaya, riwayaName } from "./riwaya.mjs";
import { STORAGE_KEYS, storageJsonGet } from "./storage.mjs";
let riwayaAudioData=null,hafsReciter=null;
export function riwayaFilesFor(s,a,r=playback.reciter){
  return r.riwaya&&riwayaAudioData?riwayaAyahFiles(riwayaAudioData,r.riwaya,s,a):null;
}
export function riwayaSurahMissing(s,r=playback.reciter){
  return !!(r.riwaya&&riwayaAudioData?.reciters[r.riwaya]?.missing?.includes(Number(s)));
}
const riwayaPlayerApplies=()=>!location.pathname.startsWith("/quran-listen");
/* رقم الآية كما في مصحف الرواية المعروضة (للشريط والمشغّل)؛ وفي حفص رقمها نفسه. */
export function shownAyah(s,a){
  const r=riwaya();
  return r!=="hafs"&&riwayaAudioData&&riwayaPlayerApplies()?riwayaAyahNumber(riwayaAudioData,r,Number(s),Number(a)):a;
}
async function applyRiwayaReciter(){
  if(!riwayaPlayerApplies())return;
  const r=riwaya();
  const want=r==="hafs"?null:r;
  if((playback.reciter.riwaya||null)===want)return;
  let next;
  if(want){
    try{riwayaAudioData=await loadRiwayaAudio()}catch(_){showToast("تعذّر تحميل تلاوة الرواية");return}
    if(riwaya()!==want)return;
    const rec=riwayaAudioData.reciters[want];
    if(!playback.reciter.riwaya)hafsReciter=playback.reciter;
    next={id:"riwaya:"+want,name:`${rec.name} — برواية ${riwayaName(want)}`,provider:"ayah",riwaya:want};
  }else next=hafsReciter||RECITERS.find(x=>x.id===storageJsonGet(STORAGE_KEYS.qari,null)?.id)||defaultReciter();
  const wasPlaying=document.body.classList.contains("player-on")&&!audio.paused;
  playback.playbackRequestId++;audio.pause();playback.riwayaRest=[];releaseAudioPreload();
  delete audio.dataset.source;delete audio.dataset.playMode;audio.removeAttribute("src");audio.load();
  playback.reciter=next;
  document.documentElement.classList.toggle("riwaya-audio",!!want);
  updateReciterMarquee();
  if(wasPlaying)syncPlay();
}

/* ربط الأزرار والأحداث، يستدعيه app.js في موضع هذا القسم القديم فلا يتغيّر ترتيب الإقلاع. */
export function initRiwayaPlayer(){
  document.addEventListener("zad:riwaya",()=>applyRiwayaReciter());
  applyRiwayaReciter();
}
