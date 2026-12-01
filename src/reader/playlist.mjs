import { playCurrent, primeNextEveryAyah, primeNextTimedSurah, releaseAudioPreload } from "./audio-playback.mjs";
import { playback } from "./player-state.mjs";
import { updatePlayer } from "./player-ui.mjs";
import { STORAGE_KEYS, storageJsonSet, storageSet } from "./storage.mjs";
export function syncQueueControls(){
  const button=document.getElementById("queueBtn"),toggle=document.getElementById("queueToggle");
  button.classList.toggle("active",playback.queueActive);
  button.title=playback.queueActive?"قائمة التشغيل مفعّلة":"قائمة التشغيل غير مفعّلة";
  button.setAttribute("aria-label",`فتح قائمة التشغيل — ${playback.queueActive?"مفعّلة":"غير مفعّلة"}`);
  toggle.setAttribute("aria-checked",String(playback.queueActive));toggle.disabled=!playback.playbackQueue.length;
  toggle.title=!playback.playbackQueue.length?"أضف سوراً إلى القائمة لتفعيلها":playback.queueActive?"إيقاف التشغيل من القائمة":"تفعيل التشغيل من القائمة";
  const enabled=document.getElementById("queueEnabled"),hint=document.getElementById("queueSourceHint");
  if(enabled){enabled.checked=playback.queueActive;enabled.disabled=!playback.playbackQueue.length}
  if(hint)hint.textContent=!playback.playbackQueue.length?"أضف سوراً لتفعيل التشغيل من القائمة.":playback.queueActive?"يتابع المشغّل حسب ترتيب قائمتك بعد السورة الحالية.":"المتابعة حسب ترتيب المصحف، وتبقى قائمتك محفوظة.";
}
export function setQueuePlayback(enabled){
  if(enabled&&!playback.playbackQueue.length)return false;
  if(enabled){
    if(!playback.queueActive)playback.queueIndex=playback.playbackQueue.findIndex(item=>item.s===playback.play.surah);
    playback.queueActive=true;
    playback.play.repeatAyah=playback.play.repeatAyahLeft=playback.play.repeatGroup=playback.play.repeatGroupLeft=playback.play.repeatSurah=playback.play.repeatSurahLeft=1;
  }else{playback.queueActive=false;playback.queueIndex=-1}
  // Only change what follows the sounding surah; never restart or pause it.
  playback.continuousMode=true;playback.continuousStopRef=null;storageSet(STORAGE_KEYS.continuous,"1");
  updatePlayer();releaseAudioPreload();primeNextEveryAyah();primeNextTimedSurah();
  return true;
}
export function savePlaybackQueue(){storageJsonSet("zad:player:queue:v1",{items:playback.playbackQueue});updatePlayer()}
export async function playQueueEntry(index){
  if(!playback.playbackQueue[index])return;
  playback.seqList=null;playback.queueActive=true;playback.queueIndex=index;playback.continuousMode=true;playback.continuousStopRef=null;
  storageSet(STORAGE_KEYS.continuous,"1");
  const s=playback.playbackQueue[index].s;
  playback.play={surah:s,from:1,to:1,current:1,repeatAyah:1,repeatAyahLeft:1,repeatGroup:1,repeatGroupLeft:1,repeatSurah:1,repeatSurahLeft:1,speed:playback.play.speed||1};
  playback.pendingSurahBasmala=s!==1&&s!==9;playback.basmalaFallbackTarget=null;
  await playCurrent(true);
}
export function reorderQueue(from,to){
  if(from<0||to<0||from>=playback.playbackQueue.length||to>=playback.playbackQueue.length||from===to)return;
  const current=playback.queueActive?playback.playbackQueue[playback.queueIndex]?.id:null;
  playback.playbackQueue.splice(to,0,playback.playbackQueue.splice(from,1)[0]);
  if(current)playback.queueIndex=playback.playbackQueue.findIndex(x=>x.id===current);
  savePlaybackQueue();
}
