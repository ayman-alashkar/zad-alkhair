import { AUDIO_OFFLINE_UNAVAILABLE, ensureOfflinePlaybackReciter } from "./library.mjs";
import { showToast } from "./mushaf.mjs";
import { audioUrl, ayahAudioSourceId, getMp3Timing, isTimedProvider, maxAyah, resolveGaplessForCurrentSurah } from "./audio-sources.mjs";
import { playback } from "./player-state.mjs";
import { collapsePlayer, installAudioFabDrag, mediaReady, resetAudioProgress, showPlayer, stopPlayer, syncPlay, syncPlaybackSelection, updatePlayer } from "./player-ui.mjs";
import { playQueueEntry } from "./playlist.mjs";
import { verseParts } from "./quran-structure.mjs";
import { audio, audioPreload } from "./reader-dom.mjs";
import { reading } from "./reader-state.mjs";
import { defaultReciter, isSurahOnly, normalizeWholeSurahPlayback, RECITERS, wholeSurahAudioUrl } from "./reciters.mjs";
import { riwayaFilesFor, riwayaSurahMissing } from "./riwaya-player.mjs";
import { riwayaName } from "./riwaya.mjs";
import { STORAGE_KEYS, storageJsonSet, storageSet } from "./storage.mjs";
import { tayassur, tayassurActive, tayassurNext, tayassurPlay, tayassurRetryPending } from "./tayassar.mjs";
import { atSurahEnd, checkSleepTimer, detachQueue, finishCurrentAyah, nextSurahRef, seqActive } from "./transport-controls.mjs";
import { pad3 } from "./util.mjs";
function nextPlaybackRefForPriming(){
  if(playback.play.repeatAyahLeft>1)return {s:playback.play.surah,a:playback.play.current};
  if(playback.play.current<playback.play.to)return {s:playback.play.surah,a:playback.play.current+1};
  if(playback.play.repeatGroupLeft>1)return {s:playback.play.surah,a:playback.play.from};
  if(playback.continuousMode){
    if(playback.play.current>=maxAyah(playback.play.surah)&&(playback.play.repeatSurah||1)>1&&(playback.play.repeatSurahLeft||1)>1)return {s:playback.play.surah,a:1};
    if(playback.continuousStopRef&&playback.play.surah===playback.continuousStopRef.s&&playback.play.current===playback.continuousStopRef.a)return tayassurActive()?tayassurNext():null;
    return atSurahEnd()?nextSurahRef():nextAyahRef(playback.play.surah,playback.play.current);
  }
  return null;
}
/* الملف الذي يُجهَّز مسبقًا للقارئ الموقّت: المقطع التالي في «ما تيسّر»، وإلا السورة التالية. */
function nextTimedSourceRef(){
  if(tayassurActive())return tayassurNext();
  if(playback.continuousStopRef&&Number(playback.play.surah)===Number(playback.continuousStopRef.s)&&Number(playback.play.current)>=Number(playback.continuousStopRef.a))return null;
  if((playback.play.repeatSurah||1)>1&&(playback.play.repeatSurahLeft||1)>1)return null;
  return nextSurahRef();
}
export function releaseAudioPreload(){
  playback.primedEveryAyahSrc="";playback.primedTimedSurahSrc="";
  try{
    audioPreload.pause();
    audioPreload.removeAttribute("src");
    audioPreload.load();
  }catch(_){}
}
export function primeNextEveryAyah(){
  const currentSourceId=ayahAudioSourceId(playback.play.surah);
  if(!currentSourceId||audio.dataset.playMode!=="ayah"||!document.body.classList.contains("player-on"))return;
  const n=nextPlaybackRefForPriming();
  if(!n){releaseAudioPreload();return}
  const nextSourceId=ayahAudioSourceId(n.s);
  if(!nextSourceId||nextSourceId!==currentSourceId){releaseAudioPreload();return}
  const src=audioUrl(n.s,n.a);
  if(!src||src===playback.primedEveryAyahSrc)return;
  playback.primedEveryAyahSrc=src;
  try{
    audioPreload.pause();
    audioPreload.src=src;
    audioPreload.load();
  }catch(_){}
}
export async function primeNextTimedSurah(){
  if(!playback.continuousMode||(!isTimedProvider()&&!isSurahOnly())||!["gapless","surah"].includes(audio.dataset.playMode)||!document.body.classList.contains("player-on"))return;
  const next=nextTimedSourceRef();if(!next||playback.sleepAfterSurah)return;
  const nextSurah=next.s;
  const guard=`${playback.reciter.id}:${playback.play.surah}`;
  try{
    let src="";
    if(playback.reciter.provider==="mp3quran-timed"){
      const timed=await getMp3Timing(nextSurah);
      src=(timed.read.folder_url.endsWith("/")?timed.read.folder_url:timed.read.folder_url+"/")+pad3(nextSurah)+".mp3";
    }else if(isSurahOnly()){src=wholeSurahAudioUrl(nextSurah)}
    if(!src||guard!==`${playback.reciter.id}:${playback.play.surah}`||!playback.continuousMode||nextTimedSourceRef()?.s!==nextSurah||!document.body.classList.contains("player-on"))return;
    if(src===playback.primedTimedSurahSrc)return;
    playback.primedTimedSurahSrc=src;playback.primedEveryAyahSrc="";
    audioPreload.pause();audioPreload.src=src;audioPreload.preload="auto";audioPreload.load();
  }catch(_){ }
}
/* هوية الملف المحمَّل: القارئ والسورة، والآية حين يكون الملف آية واحدة (أو البسملة قبلها).
   تُكتب مع كل ملف يُحمَّل، ولا يُستأنف ملف إلا إذا طابقت هويتُه ما تعرضه الشاشة؛ فإن
   تغيّرت الحالة دون الملف (انتقال انقطع في منتصفه) يُحمَّل الموضع الصحيح بدل إكمال القديم. */
function playbackSourceRef(mode=audio.dataset.playMode){
  return mode==="gapless"||mode==="surah"?`${playback.reciter.id}:${playback.play.surah}`:`${playback.reciter.id}:${playback.play.surah}:${playback.play.current}`;
}
function loadedAudioMatchesPlay(){
  const mode=audio.dataset.playMode;
  if(!audio.src||!audio.dataset.source||!mode||audio.dataset.ref!==playbackSourceRef(mode))return false;
  /* الملف الموقّت لا يُستأنف دون توقيته، وإلا لم يتحرك رقم الآية ولم يُعرف حدّ المقطع. */
  if(mode==="gapless")return Array.isArray(playback.activeTimingRows)&&Number(playback.activeTimingSurah)===Number(playback.play.surah);
  return true;
}
/* التشغيل بعد إيقاف: زر المشغّل وزر الإشعار. */
export async function resumePlayback(){
  playback.playbackWanted=true;playback.audioRetryCount=0;
  if(await tayassurRetryPending())return;
  if(playback.queueActive&&audio.ended&&atSurahEnd()&&!nextSurahRef()){await playQueueEntry(0);return}
  if(playback.activeSegment&&audio.currentTime>=playback.activeSegment.end-.08)await playCurrent(false);
  else if(loadedAudioMatchesPlay()&&!audio.ended&&!audio.error){
    try{await audio.play()}catch(_){await reloadAtPosition()}
  }else if(audio.error&&audio.dataset.source)await reloadAtPosition();
  else await playCurrent(false);
}
/* الملف الذي انقطع بخطأ لا يعود بـ play(): يُحمَّل من جديد ويُستأنف من الموضع نفسه. */
function reloadAtPosition(){
  const at=Number(audio.currentTime)||0;
  delete audio.dataset.source;
  playback.resumeAt=at>0?{ref:playbackSourceRef(audio.dataset.playMode),at}:0;
  return playCurrent(false);
}
export function syncPlaybackSelectionInBackground(requestId){
  Promise.resolve(syncPlaybackSelection(requestId)).catch(err=>console.error("selection sync",err));
}
function shouldPlaySurahBasmala(surah,ayah){
  return playback.pendingSurahBasmala&&Number(ayah)===1&&Number(surah)!==1&&Number(surah)!==9;
}
export function clearSurahBasmalaPrelude(){
  playback.pendingSurahBasmala=false;playback.basmalaFallbackTarget=null;
}

async function playEveryAyahBasmalaPrelude(requestId,keepExpanded){
  if(requestId!==playback.playbackRequestId||playback.reciter.provider!=="ayah"||!playback.reciter.everyAyahId||!playback.reciter.ayahBasmalaPrelude)return false;
  // Approved contract for per-ayah reciters:
  // same-reciter Fatiha 1:1 supplies the basmala before a new surah.
  const target={s:playback.play.surah,a:playback.play.current};
  playback.basmalaFallbackTarget=target;
  const src=`https://everyayah.com/data/${playback.reciter.everyAyahId}/001001.mp3`;
  playback.activeSegment=null;playback.activeTimingRows=null;
  audio.dataset.playMode="basmala";audio.dataset.ref=playbackSourceRef();
  audio.title="البسملة قبل بداية السورة";
  if(audio.dataset.source!==src){
    audio.pause();
    audio.dataset.source=src;audio.src=src;audio.preload="auto";
  }else{
    try{audio.currentTime=0}catch(_){}
  }
  audio.playbackRate=playback.play.speed;
  updatePlayer();showPlayer(keepExpanded);
  if(checkSleepTimer()||requestId!==playback.playbackRequestId)return;
  await audio.play();
  if(requestId===playback.playbackRequestId)syncPlay();
  return true;
}
function linearTimedNextRef(){
  if(!playback.activeTimingRows||playback.play.repeatAyahLeft>1)return null;
  if(playback.play.current<playback.play.to)return {s:playback.play.surah,a:playback.play.current+1};
  if(playback.play.repeatGroupLeft>1)return null;
  if(playback.continuousMode){
    if(playback.play.current>=maxAyah(playback.play.surah)&&(playback.play.repeatSurah||1)>1&&(playback.play.repeatSurahLeft||1)>1)return {s:playback.play.surah,a:1};
    if(playback.continuousStopRef&&playback.play.surah===playback.continuousStopRef.s&&playback.play.current===playback.continuousStopRef.a)return null;
    const n=nextAyahRef(playback.play.surah,playback.play.current);
    if(n&&n.s===playback.play.surah)return n;
  }
  return null;
}
export function isFinalQuranAyah(){
  return Number(playback.play.surah)===114&&Number(playback.play.current)===Number(maxAyah(114));
}
export function advanceTimedSegmentWithoutPause(){
  const n=linearTimedNextRef();
  if(!n)return false;
  const t=playback.activeTimingRows.find(x=>Number(x.ayah)===n.a);
  if(!t)return false;
  if(n.s===playback.play.surah&&n.a===1&&playback.play.current>=maxAyah(playback.play.surah)&&(playback.play.repeatSurahLeft||1)>1)playback.play.repeatSurahLeft--;
  playback.play.current=n.a;
  playback.play.repeatAyahLeft=playback.play.repeatAyah;
  playback.activeSegment={start:Number(t.start_time)/1000,end:Number(t.end_time)/1000};
  updatePlayer();
  const requestId=++playback.playbackRequestId;
  syncPlaybackSelectionInBackground(requestId);
  return true;
}

/* موضع الاستئناف بعد انقطاع، إن كان للسورة نفسها وداخل المقطع الحالي (وإلا يبدأ المقطع من أوله).
   يُستعمل مرة واحدة. */
function takeResumeAt(start,end){
  const r=playback.resumeAt;playback.resumeAt=0;
  if(!r||r.ref!==playbackSourceRef(audio.dataset.playMode))return null;
  return r.at>start&&r.at<end?r.at:null;
}
export function handleAudioFailure(error,requestId){
  if(!playback.playbackWanted||requestId!==playback.playbackRequestId)return;
  const key=`${playback.reciter.id}:${playback.play.surah}:${playback.play.current}`;
  if(key!==playback.audioRetryKey){playback.audioRetryKey=key;playback.audioRetryCount=0}
  /* بعد تشغيل متصل نصف دقيقة يُعدّ الانقطاع التالي جديدًا، فلا تنفد المحاولات في استماع طويل. */
  if(Date.now()-(playback.lastPlayingAt||0)>30000)playback.audioRetryCount=0;
  /* دون اتصال يُعاد أيضًا: الملف المحفوظ يُحمَّل من جديد، وغير المحفوظ يفشل فورًا فتظهر الرسالة. */
  const retryable=error?.name!=="NotAllowedError"&&error?.name!=="NotSupportedError";
  if(retryable&&playback.audioRetryCount<2){
    if(playback.audioRetryTimer)return;
    const delay=1000*(++playback.audioRetryCount);
    showToast("انقطع تحميل التلاوة؛ جارٍ إعادة المحاولة…");
    playback.audioRetryTimer=setTimeout(()=>{
      playback.audioRetryTimer=null;
      if(requestId!==playback.playbackRequestId||checkSleepTimer())return;
      reloadAtPosition();
    },delay);
  }else{
    showToast(error?.name==="NotAllowedError"?"اضغط تشغيل لمتابعة التلاوة":navigator.onLine?"تعذّر تحميل التلاوة. اضغط تشغيل للمحاولة مجدداً":AUDIO_OFFLINE_UNAVAILABLE);
    syncPlay();
  }
}
export async function playCurrent(expand=false){
  playback.playbackWanted=true;
  clearTimeout(playback.audioRetryTimer);playback.audioRetryTimer=null;
  const requestId=++playback.playbackRequestId;
  if(!navigator.onLine&&!await ensureOfflinePlaybackReciter(playback.play.surah))return false;
  if(requestId!==playback.playbackRequestId)return;
  if(isSurahOnly())normalizeWholeSurahPlayback();
  const keepExpanded=expand||document.body.classList.contains("player-expanded");
  resetAudioProgress();
  updatePlayer();showPlayer(keepExpanded);
  syncPlaybackSelectionInBackground(requestId);

  try{
    if(isSurahOnly()){
      const src=wholeSurahAudioUrl(playback.play.surah);
      playback.activeSegment=null;playback.activeTimingRows=null;audio.dataset.playMode="surah";audio.dataset.ref=playbackSourceRef();
      if(audio.dataset.source!==src){
        audio.src=src;audio.dataset.source=src;audio.preload="auto";audio.load();
        await mediaReady();if(requestId!==playback.playbackRequestId)return;
      }
      audio.currentTime=takeResumeAt(0,Infinity)||0;audio.playbackRate=playback.play.speed;
      if(checkSleepTimer()||requestId!==playback.playbackRequestId)return;
      await audio.play();if(requestId===playback.playbackRequestId){syncPlay();primeNextTimedSurah()}return;
    }
    const ayahSourceId=ayahAudioSourceId(playback.play.surah);
    if(ayahSourceId){
      if(shouldPlaySurahBasmala(playback.play.surah,playback.play.current)){
        const handled=await playEveryAyahBasmalaPrelude(requestId,keepExpanded);
        if(requestId!==playback.playbackRequestId)return;
        if(handled)return;
        clearSurahBasmalaPrelude();
      }

      playback.activeSegment=null;playback.activeTimingRows=null;
      if(playback.reciter.riwaya){
        if(riwayaSurahMissing(playback.play.surah)){playback.playbackWanted=false;syncPlay();showToast(`تلاوة هذه السورة غير متوفرة برواية ${riwayaName(playback.reciter.riwaya)}`);return}
        let files=riwayaFilesFor(playback.play.surah,playback.play.current)||[];
        /* آية حفص داخلة في ملف الآية قبلها: في التلاوة المتصلة سُمعت معها فيُنتقل إلى ما بعدها،
           وإن طُلبت وحدها يُشغَّل الملف الذي هي فيه. البسملة في الفاتحة لا ملف لها عند من لا يعدّها. */
        if(!files.length){
          const alone=playback.play.from===playback.play.current&&playback.play.to===playback.play.current;
          const prev=playback.play.current>1?(riwayaFilesFor(playback.play.surah,playback.play.current-1)||[]).slice(-1):[];
          if(alone&&prev.length)files=prev;
          else{if(alone)showToast(`البسملة ليست آية في عدّ رواية ${riwayaName(playback.reciter.riwaya)}`);await finishCurrentAyah();return}
        }
        playback.riwayaRest=files.slice(1);playback.riwayaFirst=files[0];
      }else playback.riwayaRest=[];
      audio.dataset.playMode="ayah";audio.dataset.ref=playbackSourceRef();
      const src=playback.reciter.riwaya?playback.riwayaFirst:audioUrl(playback.play.surah,playback.play.current);

      if(audio.dataset.source!==src){
        audio.dataset.source=src;
        audio.src=src;
        audio.preload="auto";
      }else{
        try{audio.currentTime=0}catch(_){}
      }

      audio.playbackRate=playback.play.speed;
      if(checkSleepTimer()||requestId!==playback.playbackRequestId)return;
      await audio.play();
      if(requestId!==playback.playbackRequestId)return;
      syncPlay();
      primeNextEveryAyah();
      return;
    }

    if(isTimedProvider()){
      /* الانتقال إلى سورة أخرى: توقيتها يُجلب والملف القديم ما زال يُسمع. لو بقي توقيت
         القديم فعّالًا لنقل play.current إلى آيته (فتظهر «الآية ١٢١ من ٤»)، ولم تجد السورة
         الجديدة تلك الآية فلا تبدأ، ويبقى المؤقت على الملف القديم. لذلك يُسكت ويُفصل أولًا. */
      if(playback.activeTimingRows&&playback.activeTimingSurah!==playback.play.surah){
        playback.activeSegment=null;playback.activeTimingRows=null;
        if(!audio.paused)audio.pause();
      }
      const {src,rows,t}=await resolveGaplessForCurrentSurah();
      if(requestId!==playback.playbackRequestId)return;

      playback.activeTimingRows=rows;playback.activeTimingSurah=playback.play.surah;
      playback.activeSegment={start:Number(t.start_time)/1000,end:Number(t.end_time)/1000};
      audio.dataset.playMode="gapless";audio.dataset.ref=playbackSourceRef();

      if(audio.dataset.source!==src){
        audio.src=src;
        audio.dataset.source=src;
        audio.preload="auto";
        audio.load();
        await mediaReady();
        if(requestId!==playback.playbackRequestId)return;
      }

      // Automatic surah-to-surah continuation starts from the beginning of
      // the source recording so its own basmala is heard naturally.
      // Al-Fatiha is handled by its exact ayah source when applicable;
      // At-Tawbah has no Basmala prelude.
      if(shouldPlaySurahBasmala(playback.play.surah,playback.play.current)){
        audio.currentTime=0;
        clearSurahBasmalaPrelude();
      }else{
        playback.pendingSurahBasmala=false;
        audio.currentTime=takeResumeAt(playback.activeSegment.start,playback.activeSegment.end)??playback.activeSegment.start;
      }

      audio.playbackRate=playback.play.speed;
      if(checkSleepTimer()||requestId!==playback.playbackRequestId)return;
      await audio.play();
      if(requestId===playback.playbackRequestId){syncPlay();primeNextTimedSurah()}
      return;
    }

    throw new Error("unknown reciter provider");
  }catch(e){
    if(requestId!==playback.playbackRequestId)return;
    console.error(e);
    playback.activeSegment=null;playback.activeTimingRows=null;
    handleAudioFailure(e,requestId);
  }
}
export async function startSelected(){
  if(!reading.selectedKey){showToast("اختر آية أولًا");return}
  const v=verseParts(reading.selectedKey);
  detachQueue();
  playback.pendingSurahBasmala=false;playback.basmalaFallbackTarget=null;
  playback.continuousStopRef=null;
  playback.play={surah:v.s,from:v.a,to:v.a,current:v.a,repeatAyah:1,repeatAyahLeft:1,repeatGroup:1,repeatGroupLeft:1,repeatSurah:1,repeatSurahLeft:1,speed:1};
  await playCurrent(true);
}
export function previousAyahRef(s,a){
  s=Number(s);a=Number(a);
  if(a>1)return {s,a:a-1};
  if(s>1)return {s:s-1,a:maxAyah(s-1)};
  return null;
}
export function nextAyahRef(s,a){
  s=Number(s);a=Number(a);
  if(a<maxAyah(s))return {s,a:a+1};
  if(s<114)return {s:s+1,a:1};
  return null;
}
export async function movePlayerTo(ref){
  if(!ref)return;playback.continuousStopRef=null;const changedSurah=ref.s!==playback.play.surah;
  if(changedSurah)detachQueue();
  // Manual previous/next seeks directly to the requested ayah.
  playback.pendingSurahBasmala=false;playback.basmalaFallbackTarget=null;
  playback.play.surah=ref.s;playback.play.current=ref.a;playback.play.repeatAyahLeft=playback.play.repeatAyah;
  if(changedSurah){playback.play.from=ref.a;playback.play.to=ref.a;playback.play.repeatGroupLeft=playback.play.repeatGroup}
  await playCurrent(false);
}
export async function stepPlayer(direction){
  if(tayassurActive()){await tayassurPlay(tayassur.i+direction);return}
  if(seqActive()){
    const L=playback.seqList;let i=L.indexOf(Number(playback.play.surah))+direction;
    if(playback.repeatMode==="all")i=(i+L.length)%L.length;
    if(i<0||i>=L.length){const w=playback.seqKind==="d"?"المنزّلة":"المفضلة";showToast(direction>0?`هذه آخر سورة في ${w}`:`هذه أول سورة في ${w}`);return}
    playback.play.surah=L[i];playback.play.current=playback.play.from=playback.play.to=1;
    playback.pendingSurahBasmala=L[i]!==1&&L[i]!==9;await playCurrent(false);return;
  }
  if(playback.queueActive){
    let index=playback.queueIndex+direction;
    if(playback.repeatMode==="all")index=(index+playback.playbackQueue.length)%playback.playbackQueue.length;
    if(index<0||index>=playback.playbackQueue.length){showToast(direction>0?"هذه آخر سورة في القائمة":"هذه أول سورة في القائمة");return}
    await playQueueEntry(index);return;
  }
  if(isSurahOnly()){
    let s=playback.play.surah+direction;
    if(playback.repeatMode==="all")s=(s+113)%114+1;
    if(s<1||s>114){showToast("وصلت إلى نهاية المصحف في هذا الاتجاه");return}
    playback.play.surah=s;await playCurrent(false);return;
  }
  await movePlayerTo(direction>0?nextAyahRef(playback.play.surah,playback.play.current):previousAyahRef(playback.play.surah,playback.play.current));
}
const speeds=[.75,1,1.25,1.5,2];

/* ربط الأزرار والأحداث، يستدعيه app.js في موضع هذا القسم القديم فلا يتغيّر ترتيب الإقلاع. */
export function initAudioPlayback(){
  document.getElementById("listenBtn").onclick=startSelected;
  installAudioFabDrag();
  document.getElementById("collapsePlayer").onclick=collapsePlayer;
  document.getElementById("stopPlayer").onclick=stopPlayer;
  document.getElementById("panelPlay").onclick=async()=>{
    if(audio.paused)await resumePlayback();
    else{playback.playbackWanted=false;playback.playbackRequestId++;clearTimeout(playback.audioRetryTimer);playback.audioRetryTimer=null;audio.pause()}
    syncPlay();
  };
  document.getElementById("audioPrev").onclick=()=>stepPlayer(-1);
  document.getElementById("audioNext").onclick=()=>stepPlayer(1);
  document.getElementById("continuousBtn").onclick=()=>{
    playback.continuousMode=!playback.continuousMode;playback.repeatMode="off";detachQueue();playback.continuousStopRef=null;storageSet(STORAGE_KEYS.continuous,playback.continuousMode?"1":"0");
    playback.play.repeatAyah=1;playback.play.repeatAyahLeft=1;playback.play.repeatSurah=1;playback.play.repeatSurahLeft=1;
    updatePlayer();primeNextEveryAyah();if(playback.continuousMode)primeNextTimedSurah();
    showToast(isSurahOnly()?(playback.continuousMode?"ستتابع التلاوة حسب ترتيب السور":"ستتوقف التلاوة عند نهاية السورة"):(playback.continuousMode?"ستستمر التلاوة بعد الآية المحددة":"ستتوقف التلاوة عند نهاية التحديد"));
  };
  document.getElementById("panelQari").onchange=async e=>{
    playback.reciter=RECITERS.find(r=>r.id===e.target.value)||defaultReciter();
    playback.playbackRequestId++;audio.pause();
    playback.activeSegment=null;playback.activeTimingRows=null;releaseAudioPreload();
    playback.pendingSurahBasmala=false;playback.basmalaFallbackTarget=null;
    delete audio.dataset.source;delete audio.dataset.playMode;audio.removeAttribute("src");audio.load();
    storageJsonSet(STORAGE_KEYS.qari,playback.reciter);
    updatePlayer();
    if(document.body.classList.contains("player-on"))await playCurrent(false);
  };
  document.getElementById("speedBtn").onclick=()=>{
    let i=speeds.indexOf(playback.play.speed);playback.play.speed=speeds[(i+1)%speeds.length];
    audio.playbackRate=playback.play.speed;updatePlayer();
  };
  document.getElementById("repeatBtn").onclick=()=>{
    playback.repeatMode=playback.repeatMode==="off"?"one":playback.repeatMode==="one"?"all":"off";
    if(playback.repeatMode!=="off"){
      playback.continuousMode=true;storageSet(STORAGE_KEYS.continuous,"1");playback.continuousStopRef=null;
      playback.play.repeatAyah=playback.play.repeatAyahLeft=playback.play.repeatGroup=playback.play.repeatGroupLeft=playback.play.repeatSurah=playback.play.repeatSurahLeft=1;
    }
    updatePlayer();primeNextEveryAyah();primeNextTimedSurah();
    showToast(playback.repeatMode==="one"?"ستتكرر السورة حتى تلغي التكرار":playback.repeatMode==="all"?(playback.queueActive?"ستتكرر قائمة التشغيل كاملة":"ستستمر التلاوة حسب ترتيب المصحف وتعود إلى أوله بعد سورة الناس"):"أُلغي التكرار");
  };
}
