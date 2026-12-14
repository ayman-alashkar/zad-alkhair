/* ---------- تلاوات الروايات، وربطها بمصحف الرواية ----------
   قرّاء حفص في reciters.mjs، ولكل رواية أخرى قارئها من قرآنبيديا (riwaya-audio.mjs، ملف لكل آية).
   هنا يُبنى قارئ الرواية (معرّفه riwaya:<الرواية>) ويُحلّ أي معرّف قارئ، وهنا قاعدة الربط:
   - في المصحف: رواية المصحف ورواية القارئ واحدة دائمًا. تغيير رواية المصحف يأتي بقارئها، واختيار
     قارئ رواية أخرى من المشغّل يغيّر رواية المصحف (pickReaderReciter).
   - في تبويب الاستماع: يُختار القارئ بأي رواية دون أن يمسّ المصحف، وعند الدخول إلى المصحف
     («اقرأ مع التلاوة» وغيره) يتبع المصحفُ التلاوةَ الجارية (enterReaderRiwaya). */
import { showToast } from "./mushaf.mjs";
import { switchReciter } from "./audio-playback.mjs";
import { playback } from "./player-state.mjs";
import { defaultReciter, RECITERS } from "./reciters.mjs";
import { loadRiwayaAudio, riwayaAyahFiles, riwayaAyahNumber, surahFiles } from "./riwaya-audio.mjs";
import { riwaya, riwayaName, setRiwaya } from "./riwaya.mjs";
import { STORAGE_KEYS, storageJsonGet } from "./storage.mjs";

let riwayaAudioData=null,hafsReciter=null;
const built=new Map();
export const RIWAYA_ID_PREFIX="riwaya:";
/** رواية القارئ: «hafs» لقرّاء حفص. */
export const reciterRiwaya=r=>r?.riwaya||"hafs";

/** تحميل بيانات تلاوات الروايات مرة (يلزم قبل riwayaReciter). */
export async function ensureRiwayaAudio(){
  if(!riwayaAudioData)riwayaAudioData=await loadRiwayaAudio();
  return riwayaAudioData;
}
/** قارئ الرواية rw بعد تحميل البيانات، أو null. */
export function riwayaReciter(rw){
  const rec=riwayaAudioData?.reciters[rw];if(!rec)return null;
  if(!built.has(rw))built.set(rw,Object.freeze({id:RIWAYA_ID_PREFIX+rw,name:`${rec.name} — برواية ${riwayaName(rw)}`,shortName:rec.name,provider:"ayah",riwaya:rw}));
  return built.get(rw);
}
/** قرّاء الرواية rw: قرّاء حفص، أو قارئ الرواية (القائمة جاهزة لأكثر من قارئ). */
export async function recitersOf(rw){
  if(rw==="hafs")return RECITERS;
  await ensureRiwayaAudio();
  const r=riwayaReciter(rw);return r?[r]:[];
}
/** القارئ بمعرّفه، دون انتظار (قارئ رواية لم تُحمَّل بياناتها بعد: null). */
export function findReciter(id){
  id=String(id||"");
  if(id.startsWith(RIWAYA_ID_PREFIX))return riwayaReciter(id.slice(RIWAYA_ID_PREFIX.length));
  return RECITERS.find(r=>r.id===id)||null;
}
/** القارئ بمعرّفه، مع تحميل بيانات الروايات إن لزم (روابط المشاركة وآخر استماع). */
export async function resolveReciter(id){
  if(String(id||"").startsWith(RIWAYA_ID_PREFIX)){try{await ensureRiwayaAudio()}catch(_){return null}}
  return findReciter(id);
}

export function riwayaFilesFor(s,a,r=playback.reciter){
  return r.riwaya&&riwayaAudioData?riwayaAyahFiles(riwayaAudioData,r.riwaya,s,a):null;
}
export function riwayaSurahMissing(s,r=playback.reciter){
  return !!(r.riwaya&&riwayaAudioData?.reciters[r.riwaya]?.missing?.includes(Number(s)));
}
/** سور ليست في تلاوة القارئ (مثل سورة في تلاوة البزي). */
export function missingSurahs(r){return r?.riwaya?(riwayaAudioData?.reciters[r.riwaya]?.missing||[]):[]}
const numberIn=(rw,s,a)=>rw!=="hafs"&&riwayaAudioData?riwayaAyahNumber(riwayaAudioData,rw,Number(s),Number(a)):Number(a);
/* رقم الآية كما في مصحف الرواية المعروضة (علامات التوقف والتظليل)؛ وفي حفص رقمها نفسه. */
export function shownAyah(s,a){return numberIn(riwaya(),s,a)}
/* رقم الآية كما في رواية التلاوة الجارية (المشغّل وتبويب الاستماع). */
export function heardAyah(s,a,r=playback.reciter){return numberIn(reciterRiwaya(r),s,a)}
/** عدد آيات السورة في رواية القارئ r (عدد حفص لقرّاء حفص). */
export function surahAyahTotal(s,hafsCount,r=playback.reciter){
  const rw=reciterRiwaya(r),rec=riwayaAudioData?.reciters[rw];
  if(rw==="hafs"||!rec)return hafsCount;
  return Math.max(0,...surahFiles(riwayaAudioData,rec.count,Number(s)).flat());
}

/* القارئ الذي يتبع رواية المصحف rw: قارئ الرواية، أو آخر قارئ حفص اختاره المستخدم. */
function readerReciterFor(rw){
  if(rw!=="hafs")return riwayaReciter(rw);
  return hafsReciter||RECITERS.find(x=>x.id===storageJsonGet(STORAGE_KEYS.qari,null)?.id)||defaultReciter();
}
const inListenPage=()=>location.pathname.startsWith("/quran-listen");
async function followMushaf(){
  if(inListenPage())return;
  const rw=riwaya();
  if(reciterRiwaya(playback.reciter)===rw)return;
  if(rw!=="hafs"){
    try{await ensureRiwayaAudio()}catch(_){showToast("تعذّر تحميل تلاوة الرواية");return}
    if(riwaya()!==rw)return;
  }
  const next=readerReciterFor(rw);if(!next)return;
  if(!playback.reciter.riwaya)hafsReciter=playback.reciter;
  await switchReciter(next,{play:document.body.classList.contains("audio-playing")});
}

/** اختيار قارئ من مشغّل المصحف: قارئ رواية أخرى يغيّر رواية المصحف معه. */
export async function pickReaderReciter(r){
  if(!r||r.id===playback.reciter.id)return;
  const rw=reciterRiwaya(r);
  if(rw==="hafs")hafsReciter=r;
  if(rw!==riwaya()){await setRiwaya(rw);return}  // followMushaf يأتي بالقارئ (zad:riwaya)
  await switchReciter(r);
}
/** الدخول إلى المصحف من تبويب الاستماع: مع «اقرأ مع التلاوة» أو تلاوة جارية يتبع المصحفُ القارئَ،
    وإلا تبع القارئُ المصحف. */
export async function enterReaderRiwaya({readAlong=false}={}){
  const r=playback.reciter,rw=reciterRiwaya(r);
  if((readAlong||document.body.classList.contains("player-on"))&&rw!==riwaya()){
    if(rw==="hafs")hafsReciter=r;
    await setRiwaya(rw);
  }else await followMushaf();
}

export function initRiwayaPlayer(){
  document.addEventListener("zad:riwaya",()=>followMushaf());
  followMushaf();
}
