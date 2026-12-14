/* Transport policy: queue entries are complete surahs using the selected reciter. */
import { showToast } from "./mushaf.mjs";
import { sheet } from "./reading-tools.mjs";
import { advanceTimedSegmentWithoutPause, clearSurahBasmalaPrelude, handleAudioFailure, isFinalQuranAyah, nextAyahRef, playCurrent, releaseAudioPreload, syncPlaybackSelectionInBackground } from "./audio-playback.mjs";
import { maxAyah } from "./audio-sources.mjs";
import { playback, playbackHooks } from "./player-state.mjs";
import { completeAudioProgress, formatAudioTime, installMediaSession, paintAudioProgress, seekAudioProgress, syncPlay, timingRowAt, updateMediaSessionPosition, updatePlayer, updateReciterMarquee } from "./player-ui.mjs";
import { verseParts } from "./quran-structure.mjs";
import { audio } from "./reader-dom.mjs";
import { reading } from "./reader-state.mjs";
import { defaultReciter, isSurahOnly, RECITERS, SURAH_ONLY_HINT } from "./reciters.mjs";
import { STORAGE_KEYS, storageJsonSet, storageSet } from "./storage.mjs";
import { tayassur, tayassurActive, tayassurAtBoundary, tayassurPlay } from "./tayassar.mjs";
import { ar, escapeHtml } from "./util.mjs";
/* تشغيل من «المفضلة» أو «المنزّلة» ما دامت السورة الجارية منها */
export function seqActive(){return !playback.queueActive&&Array.isArray(playback.seqList)&&playback.seqList.includes(Number(playback.play.surah))}
export function nextSurahRef(){
  if(playback.repeatMode==="one")return {s:playback.play.surah,a:1};
  if(seqActive()){
    const L=playback.seqList,i=L.indexOf(Number(playback.play.surah));
    if(i+1<L.length)return {s:L[i+1],a:1};
    return playback.repeatMode==="all"?{s:L[0],a:1}:null;
  }
  if(playback.queueActive){
    const next=playback.queueIndex+1;
    if(next<playback.playbackQueue.length)return {s:playback.playbackQueue[next].s,a:1};
    return playback.repeatMode==="all"&&playback.playbackQueue.length?{s:playback.playbackQueue[0].s,a:1}:null;
  }
  return playback.play.surah<114?{s:playback.play.surah+1,a:1}:playback.repeatMode==="all"?{s:1,a:1}:null;
}
export function atSurahEnd(){return isSurahOnly()?audio.ended:Number(playback.play.current)>=Number(maxAyah(playback.play.surah))}
export function detachQueue(){playback.queueActive=false;playback.queueIndex=-1;if(playback.repeatMode==="all")playback.repeatMode="off"}
function stopAtTimerBoundary(){
  if(playback.sleepAfterSurah&&atSurahEnd()){clearSleepTimer();playback.playbackRequestId++;playback.playbackWanted=false;audio.pause();syncPlay();completeAudioProgress();showToast("توقف الاستماع بعد نهاية السورة");return true}
  return checkSleepTimer();
}
async function finishWholeSurah(){
  if(checkSleepTimer())return;
  if(playback.sleepAfterSurah){
    clearSleepTimer();playback.playbackRequestId++;playback.playbackWanted=false;audio.pause();syncPlay();completeAudioProgress();
    showToast("توقف الاستماع بعد نهاية السورة");return;
  }
  const next=playback.continuousMode?nextSurahRef():null;
  if(next){
    if(playback.queueActive&&playback.repeatMode!=="one")playback.queueIndex=(playback.queueIndex+1)%playback.playbackQueue.length;
    playback.play.surah=next.s;await playCurrent(false);return;
  }
  playback.playbackWanted=false;audio.pause();syncPlay();completeAudioProgress();
}
export async function finishCurrentAyah(){
  if(stopAtTimerBoundary())return;
  if(playbackHooks.afterAyah&&!(await playbackHooks.afterAyah()))return;
  if(playback.continuousMode&&atSurahEnd()&&playback.repeatMode==="one"){
    playback.play.current=playback.play.from=playback.play.to=1;playback.pendingSurahBasmala=playback.play.surah!==1&&playback.play.surah!==9;
    await playCurrent(false);return;
  }
  if(playback.play.repeatAyahLeft>1){playback.play.repeatAyahLeft--;await playCurrent(false);return}
  playback.play.repeatAyahLeft=playback.play.repeatAyah;
  if(playback.play.current<playback.play.to){playback.play.current++;await playCurrent(false);return}
  if(playback.play.repeatGroupLeft>1){playback.play.repeatGroupLeft--;playback.play.current=playback.play.from;await playCurrent(false);return}
  if(playback.continuousMode){
    if(playback.play.current>=maxAyah(playback.play.surah)&&(playback.play.repeatSurah||1)>1&&(playback.play.repeatSurahLeft||1)>1){
      playback.play.repeatSurahLeft--;playback.play.from=1;playback.play.to=1;playback.play.current=1;playback.play.repeatAyahLeft=1;playback.play.repeatGroupLeft=1;
      playback.pendingSurahBasmala=(playback.play.surah!==1&&playback.play.surah!==9);await playCurrent(false);return;
    }
    if(playback.continuousStopRef&&playback.play.surah===playback.continuousStopRef.s&&playback.play.current===playback.continuousStopRef.a){
      /* «ما تيسّر»: نهاية المقطع بداية المقطع التالي. */
      if(tayassurActive()){await tayassurPlay(tayassur.i+1);return}
      playback.continuousStopRef=null;playback.playbackWanted=false;audio.pause();syncPlay();completeAudioProgress();return;
    }
    const previousSurah=playback.play.surah,n=atSurahEnd()?nextSurahRef():nextAyahRef(playback.play.surah,playback.play.current);
    if(atSurahEnd()&&n&&playback.queueActive&&playback.repeatMode!=="one")playback.queueIndex=(playback.queueIndex+1)%playback.playbackQueue.length;
    if(n){
      if(n.s!==previousSurah)playback.play.repeatSurahLeft=playback.play.repeatSurah||1;
      const changedSurah=n.s!==playback.play.surah;playback.play.surah=n.s;playback.play.current=n.a;
      if(changedSurah){
        playback.play.from=n.a;playback.play.to=n.a;
        playback.pendingSurahBasmala=(n.a===1&&n.s!==1&&n.s!==9);
      }else{
        playback.pendingSurahBasmala=false;
      }
      playback.play.repeatAyahLeft=playback.play.repeatAyah;playback.play.repeatGroupLeft=1;
      await playCurrent(false);return;
    }
  }
  playback.playbackWanted=false;audio.pause();syncPlay();completeAudioProgress();
  playbackHooks.rangeEnd?.();
}
function reconcileTimedPosition(ended=false){
  if(audio.dataset.playMode!=="gapless"||!playback.activeTimingRows||!playback.continuousMode||playback.play.repeatAyah>1||playback.play.repeatGroup>1)return;
  let row=ended?playback.activeTimingRows[playback.activeTimingRows.length-1]:timingRowAt(audio.currentTime);
  if(playback.continuousStopRef&&playback.continuousStopRef.s===playback.play.surah&&Number(row?.ayah)>playback.continuousStopRef.a)row=playback.activeTimingRows.find(x=>Number(x.ayah)===playback.continuousStopRef.a);
  if(!row||Number(row.ayah)===playback.play.current)return;
  playback.play.current=Number(row.ayah);
  playback.activeSegment={start:Number(row.start_time)/1000,end:Number(row.end_time)/1000};
  updatePlayer();syncPlaybackSelectionInBackground(++playback.playbackRequestId);
}
const progressSeek=document.getElementById("progressSeek");

/** يشغّل مقطعًا من سورة: القارئ، ومن آية إلى آية، وتكرار المقطع وكل آية. يستعمله «إعدادات الاستماع»
    وجلسة التحفيظ. start: {ayah, basmala} كما يعطيه audioStartSelection. */
export async function playRange({reciter,surah,start,to,each=1,group=1,speed=playback.play.speed||1}){
  playback.reciter=reciter||defaultReciter();playback.playbackRequestId++;audio.pause();playback.activeSegment=null;playback.activeTimingRows=null;releaseAudioPreload();playback.basmalaFallbackTarget=null;delete audio.dataset.source;delete audio.dataset.playMode;audio.removeAttribute("src");audio.load();storageJsonSet(STORAGE_KEYS.qari,playback.reciter);
  detachQueue();playback.repeatMode="off";playback.pendingSurahBasmala=start.basmala;playback.continuousStopRef=null;
  playback.play={surah,from:start.ayah,to,current:start.ayah,repeatAyah:each,repeatAyahLeft:each,repeatGroup:group,repeatGroupLeft:group,repeatSurah:1,repeatSurahLeft:1,speed};
  await playCurrent(true);
}
export function opts(max,sel){let s="";for(let i=1;i<=max;i++)s+=`<option value="${i}" ${i===sel?"selected":""}>${ar(i)}</option>`;return s}
const BASMALA_AUDIO_LABEL="بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ";
export function audioAyahOptions(surah,selected=1){
  const s=Math.max(1,Math.min(114,Number(surah)||1)),max=maxAyah(s);let out="";
  if(s===1){
    for(let i=1;i<=max;i++)out+=`<option value="${i}" ${Number(selected)===i?"selected":""}>${ar(i)}</option>`;
    return out;
  }
  if(s!==9)out+=`<option value="basmala" ${selected==="basmala"?"selected":""}>${BASMALA_AUDIO_LABEL}</option>`;
  for(let i=1;i<=max;i++)out+=`<option value="${i}" ${Number(selected)===i?"selected":""}>${ar(i)}</option>`;
  return out;
}
export function audioStartSelection(surah,value){
  const s=Math.max(1,Math.min(114,Number(surah)||1));
  if(value==="basmala"&&s!==1&&s!==9)return {ayah:1,basmala:true};
  return {ayah:Math.max(1,Number(value)||1),basmala:false};
}

export function playerSurahOptions(selected){
  return [...reading.chapterMap.values()]
    .sort((a,b)=>Number(a.id)-Number(b.id))
    .map(c=>`<option value="${Number(c.id)}" ${Number(c.id)===Number(selected)?"selected":""}>${ar(Number(c.id))} - ${escapeHtml(c.name_arabic||"")}</option>`)
    .join("");
}

export function clearSleepTimer(){
  clearInterval(playback.sleepTimerId);playback.sleepTimerId=null;playback.sleepDeadline=0;playback.sleepAfterSurah=false;
  const l=document.getElementById("timerLabel");if(l)l.textContent="—";
}
export function checkSleepTimer(){
  if(!playback.sleepDeadline||Date.now()<playback.sleepDeadline)return false;
  clearSleepTimer();playback.playbackWanted=false;playback.playbackRequestId++;clearTimeout(playback.audioRetryTimer);playback.audioRetryTimer=null;audio.pause();syncPlay();showToast("توقف الاستماع بانتهاء المؤقت");return true;
}
function setSleepTimer(seconds){
  clearSleepTimer();if(!seconds)return;
  playback.sleepDeadline=Date.now()+seconds*1000;
  const tick=()=>{if(!checkSleepTimer())document.getElementById("timerLabel").textContent=formatAudioTime(Math.ceil((playback.sleepDeadline-Date.now())/1000))};
  tick();playback.sleepTimerId=setInterval(tick,1000);
}
let timerHapticStamp=-Infinity;
function timerHaptic(duration=8){
  // Enhancement only: unsupported/disabled vibration must never interrupt the timer.
  try{
    if(typeof navigator.vibrate!=="function"||document.hidden)return;
    if(typeof matchMedia==="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const now=performance.now();
    if(duration<16&&now-timerHapticStamp<65)return;
    timerHapticStamp=now;navigator.vibrate(duration);
  }catch(_){ }
}

/* ربط الأزرار والأحداث، يستدعيه app.js في موضع هذا القسم القديم فلا يتغيّر ترتيب الإقلاع. */
export function initTransportControls(){
  audio.ontimeupdate=()=>{
    if(checkSleepTimer())return;
    reconcileTimedPosition();
    if(!playback.progressSeeking)paintAudioProgress();
    updateMediaSessionPosition();
    if(playback.activeSegment){
      // On the very last ayah of the Quran, do not cut the recording at the
      // timestamp boundary. If the reciter continues with a closing phrase,
      // let the source file finish naturally and handle completion in onended.
      if(isFinalQuranAyah())return;
      /* At a surah boundary, never pause the media element before loading the next
         surah. On locked/background Android that pause can terminate the active
         media session before JavaScript gets a chance to start the following file.
         Let the source file end naturally; onended performs the transition. */
      if(playback.continuousMode&&Number(playback.play.current)>=Number(maxAyah(playback.play.surah)))return;

      if(!playback.segmentAdvancing&&!audio.paused&&audio.currentTime>=playback.activeSegment.end){
        playback.segmentAdvancing=true;

        // Same source file keeps playing. Only the active ayah changes.
        if(advanceTimedSegmentWithoutPause()){
          playback.segmentAdvancing=false;
        }else{
          /* حدّ مقطع «ما تيسّر»: لا يُوقَف الملف هنا. إيقافه والشاشة مقفلة على أندرويد ينهي
             جلسة الصوت فتتجمّد الصفحة قبل تشغيل المقطع التالي. الانتقال يبدّل الملف مباشرة إن
             كان المقطع التالي جاهزًا، ويوقفه بنفسه إن احتاج انتظار الشبكة. */
          if(!tayassurAtBoundary())audio.pause();
          Promise.resolve(finishCurrentAyah()).finally(()=>{playback.segmentAdvancing=false});
        }
      }
    }
  };
  progressSeek.addEventListener("pointerdown",()=>{playback.progressSeeking=true});
  progressSeek.addEventListener("input",e=>{
    playback.progressSeeking=true;
    paintAudioProgress(Number(e.target.value)/1000);
  });
  progressSeek.addEventListener("change",e=>{
    seekAudioProgress(e.target.value);
    playback.progressSeeking=false;
    paintAudioProgress();
  });
  progressSeek.addEventListener("pointercancel",()=>{playback.progressSeeking=false;paintAudioProgress()});
  audio.addEventListener("loadedmetadata",()=>paintAudioProgress());
  audio.addEventListener("durationchange",()=>{paintAudioProgress();updateMediaSessionPosition(true)});
  audio.onplay=()=>{if(!checkSleepTimer())syncPlay()};
  audio.addEventListener("playing",()=>{playback.lastPlayingAt=Date.now()});
  audio.onpause=syncPlay;
  audio.addEventListener("error",()=>{
    /* ٢ انقطاع التحميل، ٣ تعذّر فك جزء منه: كلاهما يُعاد تحميله من الموضع نفسه. */
    if((audio.error?.code===2||audio.error?.code===3)&&document.body.classList.contains("player-on"))handleAudioFailure(new Error("audio network"),playback.playbackRequestId);
  });
  installMediaSession();
  audio.onended=async()=>{
    if(audio.dataset.playMode==="basmala"){
      const target=playback.basmalaFallbackTarget;
      clearSurahBasmalaPrelude();
      if(target&&target.s===playback.play.surah&&target.a===playback.play.current){
        delete audio.dataset.source;delete audio.dataset.playMode;
        await playCurrent(false);
      }
      return;
    }
    // A media file can reach its physical end a few milliseconds before the
    // final timestamp callback. Treat the file ending as a valid completion
    // for BOTH timed-surah and ayah-by-ayah modes.
    if(playback.segmentAdvancing)return;
    if(audio.dataset.playMode==="surah"){
      playback.segmentAdvancing=true;try{await finishWholeSurah()}finally{playback.segmentAdvancing=false}return;
    }
    if(audio.dataset.playMode==="ayah"&&playback.riwayaRest.length){
      /* المذهب يعدّ رأس آية داخل آية حفص: الملف الثاني منها. */
      const src=playback.riwayaRest.shift();audio.dataset.source=src;audio.src=src;audio.playbackRate=playback.play.speed;
      try{await audio.play()}catch(e){handleAudioFailure(e,playback.playbackRequestId)}
      return;
    }
    reconcileTimedPosition(true);
    playback.segmentAdvancing=true;
    try{await finishCurrentAyah()}
    finally{playback.segmentAdvancing=false}
  };
  document.getElementById("audioJump").onclick=()=>{
    const initialS=Number(playback.play.surah)||1,initialA=Number(playback.play.current)||1;
    const b=sheet("الانتقال إلى",`<div class="settings">
      <div class="field"><label>السورة</label><select id="jumpSurah">${playerSurahOptions(initialS)}</select></div>
      <div class="field" ${isSurahOnly()?"hidden":""}><label>الآية</label><select id="jumpAyah" ${isSurahOnly()?"disabled":""}>${audioAyahOptions(initialS,initialA)}</select></div>
      ${isSurahOnly()?`<p class="player-hint">${SURAH_ONLY_HINT}</p>`:""}
      <button type="button" class="apply" id="applyAudioJump">تشغيل</button>
    </div>`);
    b.classList.add("player-backdrop");
    const ss=b.querySelector("#jumpSurah"),aa=b.querySelector("#jumpAyah");
    ss.onchange=()=>{
      const s=Number(ss.value)||1;
      aa.innerHTML=audioAyahOptions(s,(s===1||s===9)?1:"basmala");
    };
    b.querySelector("#applyAudioJump").onclick=async()=>{
      const s=Number(ss.value)||1,start=isSurahOnly()?{ayah:1,basmala:false}:audioStartSelection(s,aa.value),a=start.ayah;
      detachQueue();playback.pendingSurahBasmala=start.basmala;playback.basmalaFallbackTarget=null;
      playback.play.surah=s;playback.play.from=a;playback.play.to=a;playback.play.current=a;
      playback.continuousStopRef=null;playback.play.repeatAyahLeft=playback.play.repeatAyah;
      playback.play.repeatGroup=1;playback.play.repeatGroupLeft=1;playback.play.repeatSurah=1;playback.play.repeatSurahLeft=1;
      b.remove();
      await playCurrent(true);
    };
  };
  document.getElementById("audioSettings").onclick=()=>{
    const s=reading.selectedKey?verseParts(reading.selectedKey).s:playback.play.surah,max=maxAyah(s);
    const b=sheet("إعدادات الاستماع",`<div class="settings">
      <div class="field"><label>القارئ</label><select id="qari">${RECITERS.map(r=>`<option value="${escapeHtml(r.id)}" ${r.id===playback.reciter.id?"selected":""}>${escapeHtml(r.name)}</option>`).join("")}</select></div>
      <p class="player-hint" id="surahOnlySettingsHint" hidden>${SURAH_ONLY_HINT}</p>
      <div class="grid2 audio-verse-settings"><div class="field"><label>من الآية</label><select id="from">${audioAyahOptions(s,playback.pendingSurahBasmala?"basmala":playback.play.from)}</select></div><div class="field"><label>إلى الآية</label><select id="to">${opts(max,playback.play.to)}</select></div></div>
      <div class="grid2 audio-verse-settings"><div class="field"><label>تكرار المجموعة</label><select id="grp"><option>1</option><option>2</option><option>3</option><option>5</option><option>10</option></select></div><div class="field"><label>تكرار كل آية</label><select id="each"><option>1</option><option>2</option><option>3</option><option>5</option><option>10</option></select></div></div>
      <div class="field"><label>السرعة</label><select id="speed"><option value=".75">0.75×</option><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></div>
      <button type="button" class="apply" id="applyAudio">تطبيق وتشغيل</button></div>`);
    b.classList.add("player-backdrop");
    function syncSettingsCapabilities(){
      const chosen=RECITERS.find(r=>r.id===b.querySelector("#qari").value)||defaultReciter(),whole=isSurahOnly(chosen);
      b.querySelector("#surahOnlySettingsHint").hidden=!whole;
      b.querySelectorAll(".audio-verse-settings").forEach(el=>{el.hidden=whole;el.querySelectorAll("select").forEach(input=>input.disabled=whole)});
    }
    b.querySelector("#qari").onchange=syncSettingsCapabilities;syncSettingsCapabilities();
    b.querySelector("#grp").value=String(playback.play.repeatGroup);b.querySelector("#each").value=String(playback.play.repeatAyah);b.querySelector("#speed").value=String(playback.play.speed);
    b.querySelector("#applyAudio").onclick=async()=>{
      const reciter=RECITERS.find(r=>r.id===b.querySelector("#qari").value)||defaultReciter(),whole=isSurahOnly(reciter);
      const start=whole?{ayah:1,basmala:false}:audioStartSelection(s,b.querySelector("#from").value),t=whole?1:+b.querySelector("#to").value;if(t<start.ayah){showToast("اختر نهاية بعد البداية");return}
      b.remove();
      await playRange({reciter,surah:s,start,to:t,each:+b.querySelector("#each").value,group:+b.querySelector("#grp").value,speed:+b.querySelector("#speed").value});
    }
  };
  document.addEventListener("visibilitychange",()=>{checkSleepTimer();if(!document.hidden)updateReciterMarquee()});
  document.getElementById("sleepTimer").onclick=()=>{
    const remaining=playback.sleepDeadline?Math.max(0,Math.ceil((playback.sleepDeadline-Date.now())/1000)):1800;
    const values=[Math.floor(remaining/3600),Math.floor(remaining%3600/60),remaining%60];
    const units=[{name:"ساعة",max:23},{name:"دقيقة",max:59},{name:"ثانية",max:59}];
    const b=sheet("مؤقت إيقاف التلاوة",`<div class="settings">
      <p class="player-hint">مرّر الأرقام لاختيار المدة، أو أوقف التلاوة بعد نهاية السورة الحالية.</p>
      <div class="timer-digits">
        ${units.map((unit,i)=>`<div class="timer-column">
          <div class="timer-column-title" id="timerUnit${i}">${unit.name}</div>
          <button type="button" class="timer-nudge" data-nudge="${i}" data-step="-1" aria-label="إنقاص ${unit.name}">⌃</button>
          <div class="timer-wheel-wrap"><div class="timer-wheel" data-unit="${i}" role="listbox" tabindex="0" aria-labelledby="timerUnit${i}">
            ${Array.from({length:unit.max+1},(_,v)=>`<button type="button" class="timer-value" role="option" tabindex="-1" data-value="${v}" id="timerOption${i}_${v}" aria-selected="${v===values[i]}">${ar(String(v).padStart(2,"0"))}</button>`).join("")}
          </div></div>
          <button type="button" class="timer-nudge" data-nudge="${i}" data-step="1" aria-label="زيادة ${unit.name}">⌄</button>
        </div>`).join("")}
      </div>
      <div class="timer-presets">${[5,15,30,60].map(m=>`<button type="button" data-min="${m}">${ar(m)} د</button>`).join("")}</div>
      <button type="button" class="apply" id="startSleep">بدء المؤقت</button>
      <div class="queue-toolbar"><button type="button" id="endSurahTimer">بعد نهاية السورة</button><button type="button" id="cancelSleep">إلغاء المؤقت</button></div>
    </div>`);
    b.classList.add("player-backdrop");
    const wheels=[...b.querySelectorAll(".timer-wheel")];
    function mark(i,v,feedback=false){
      const previous=values[i];
      values[i]=Math.max(0,Math.min(units[i].max,v));
      if(feedback&&values[i]!==previous)timerHaptic();
      wheels[i].querySelectorAll("[role=option]").forEach(option=>option.setAttribute("aria-selected",String(Number(option.dataset.value)===values[i])));
      wheels[i].setAttribute("aria-activedescendant",`timerOption${i}_${values[i]}`);
    }
    function choose(i,v,smooth=false,feedback=true){
      mark(i,v,feedback);
      wheels[i].scrollTo({top:values[i]*44,behavior:smooth&&!matchMedia("(prefers-reduced-motion: reduce)").matches?"smooth":"instant"});
    }
    wheels.forEach((wheel,i)=>{
      wheel.addEventListener("scroll",()=>mark(i,Math.round(wheel.scrollTop/44),true),{passive:true});
      wheel.onclick=e=>{const option=e.target.closest("[data-value]");if(option)choose(i,Number(option.dataset.value),true)};
      wheel.onkeydown=e=>{
        const shifts={ArrowUp:-1,ArrowDown:1,PageUp:-5,PageDown:5};
        if(e.key in shifts){e.preventDefault();choose(i,values[i]+shifts[e.key])}
        else if(e.key==="Home"||e.key==="End"){e.preventDefault();choose(i,e.key==="Home"?0:units[i].max)}
      };
      choose(i,values[i],false,false);
    });
    b.querySelectorAll("[data-nudge]").forEach(button=>button.onclick=()=>{const i=Number(button.dataset.nudge);choose(i,values[i]+Number(button.dataset.step))});
    b.querySelectorAll("[data-min]").forEach(button=>button.onclick=()=>{const seconds=Number(button.dataset.min)*60;choose(0,Math.floor(seconds/3600),false,false);choose(1,seconds%3600/60,false,false);choose(2,0,false,false);timerHaptic()});
    b.querySelector("#startSleep").onclick=()=>{
      // Read actual wheel positions so a tap during inertial scrolling uses the visible value.
      wheels.forEach((wheel,i)=>choose(i,Math.round(wheel.scrollTop/44),false,false));
      const seconds=values[0]*3600+values[1]*60+values[2];
      if(!seconds){showToast("اختر مدة أكبر من صفر");return}setSleepTimer(seconds);timerHaptic(18);b.remove();
    };
    b.querySelector("#endSurahTimer").onclick=()=>{clearSleepTimer();playback.sleepAfterSurah=true;playback.continuousMode=true;playback.continuousStopRef=null;storageSet(STORAGE_KEYS.continuous,"1");updatePlayer();document.getElementById("timerLabel").textContent="نهاية";timerHaptic(18);b.remove()};
    b.querySelector("#cancelSleep").onclick=()=>{clearSleepTimer();b.remove()};
  };
}
