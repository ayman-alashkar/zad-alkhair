import { audioOfflinePackages } from "./library.mjs";
import { ensurePage, getVersePage, prefetchAround, trimPageDom } from "./mushaf.mjs";
import { clearVerseSelection, revealVerse, sheet, updatePage } from "./reading-tools.mjs";
import { resumePlayback, stepPlayer, syncPlaybackSelectionInBackground } from "./audio-playback.mjs";
import { ayahElements, clearAyahHighlight } from "./ayah-marks.mjs";
import { LISTEN_ICONS, listenIsOpen, listenMonogram, listenPaint, listenReciterName } from "./listen.mjs";
import { playback } from "./player-state.mjs";
import { verseParts } from "./quran-structure.mjs";
import { audio, audioPreload } from "./reader-dom.mjs";
import { reading } from "./reader-state.mjs";
import { isSurahOnly } from "./reciters.mjs";
import { findReciter, heardAyah, missingSurahs, pickReaderReciter, recitersOf, reciterRiwaya } from "./riwaya-player.mjs";
import { IMAMS, riwayaName } from "./riwaya.mjs";
import { tayassurActive, tayassurStop } from "./tayassar.mjs";
import { clearSleepTimer } from "./transport-controls.mjs";
import { ar, escapeHtml } from "./util.mjs";
export function mediaReady(){
  if(audio.readyState>=1)return Promise.resolve();
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>bad(),15000);
    const ok=()=>{cleanup();resolve()},bad=()=>{cleanup();reject(new Error("audio metadata"))};
    const cleanup=()=>{clearTimeout(timer);audio.removeEventListener("loadedmetadata",ok);audio.removeEventListener("error",bad)};
    audio.addEventListener("loadedmetadata",ok,{once:true});audio.addEventListener("error",bad,{once:true});
  });
}

export function formatAudioTime(seconds){
  const total=Math.max(0,Math.floor(Number(seconds)||0));
  const h=Math.floor(total/3600),m=Math.floor((total%3600)/60),sec=total%60;
  const raw=h?`${h}:${String(m).padStart(2,"0")}:${String(sec).padStart(2,"0")}`:`${m}:${String(sec).padStart(2,"0")}`;
  return ar(raw);
}
function timedSurahProgressMode(){
  return playback.continuousMode&&audio.dataset.playMode==="gapless"&&Array.isArray(playback.activeTimingRows)&&playback.activeTimingRows.length>0&&Number.isFinite(audio.duration)&&audio.duration>0;
}
function audioProgressScope(){
  if(timedSurahProgressMode())return {start:0,end:audio.duration,current:audio.currentTime||0,surah:true};
  if(playback.activeSegment)return {start:playback.activeSegment.start,end:playback.activeSegment.end,current:audio.currentTime||playback.activeSegment.start,surah:false};
  if(Number.isFinite(audio.duration)&&audio.duration>0)return {start:0,end:audio.duration,current:audio.currentTime||0,surah:false};
  return {start:0,end:0,current:0,surah:false};
}
export function paintAudioProgress(value=null){
  const scope=audioProgressScope(),span=Math.max(0,scope.end-scope.start);
  const p=value===null?(span?Math.max(0,Math.min(1,(scope.current-scope.start)/span)):0):Math.max(0,Math.min(1,Number(value)||0));
  const fill=document.getElementById("progressFill"),seek=document.getElementById("progressSeek");
  if(fill)fill.style.width=(p*100)+"%";
  if(seek&&!playback.progressSeeking)seek.value=String(Math.round(p*1000));
  const current=document.getElementById("audioTimeCurrent"),total=document.getElementById("audioTimeTotal");
  if(current)current.textContent=formatAudioTime(span*p);
  if(total)total.textContent=formatAudioTime(span);
}
export function resetAudioProgress(){
  playback.progressSeeking=false;
  const seek=document.getElementById("progressSeek");if(seek)seek.value="0";
  const fill=document.getElementById("progressFill");if(fill)fill.style.width="0%";
  const current=document.getElementById("audioTimeCurrent"),total=document.getElementById("audioTimeTotal");
  if(current)current.textContent="٠:٠٠";if(total)total.textContent="٠:٠٠";
}
export function completeAudioProgress(){
  playback.progressSeeking=false;
  const scope=audioProgressScope(),span=Math.max(0,scope.end-scope.start);
  const seek=document.getElementById("progressSeek");if(seek)seek.value="1000";
  const fill=document.getElementById("progressFill");if(fill)fill.style.width="100%";
  const current=document.getElementById("audioTimeCurrent"),total=document.getElementById("audioTimeTotal");
  if(current)current.textContent=formatAudioTime(span);if(total)total.textContent=formatAudioTime(span);
}
export function timingRowAt(seconds){
  if(!Array.isArray(playback.activeTimingRows)||!playback.activeTimingRows.length)return null;
  const t=Number(seconds)||0;
  let chosen=playback.activeTimingRows[0];
  for(const row of playback.activeTimingRows){
    const start=Number(row.start_time)/1000,end=Number(row.end_time)/1000;
    if(t>=start)chosen=row;
    if(t>=start&&t<end)return row;
    if(t<start)break;
  }
  return chosen;
}
export function seekAudioProgress(value){
  const scope=audioProgressScope(),span=Math.max(0,scope.end-scope.start);
  if(!(span>0))return;
  const p=Math.max(0,Math.min(1,Number(value)/1000)),target=scope.start+span*p;
  if(scope.surah){
    const row=timingRowAt(target);
    if(row){
      const a=Number(row.ayah);
      playback.activeSegment={start:Number(row.start_time)/1000,end:Number(row.end_time)/1000};
      if(a&&a!==playback.play.current){
        playback.play.current=a;playback.play.repeatAyahLeft=playback.play.repeatAyah;
        updatePlayer();
        const requestId=++playback.playbackRequestId;
        syncPlaybackSelectionInBackground(requestId);
      }
    }
  }
  try{audio.currentTime=target}catch(_){return}
  paintAudioProgress(p);
}

export function updateReciterMarquee(){
  const label=document.getElementById("qariName"),wrap=label.parentElement;
  if(label.textContent!==playback.reciter.name){label.textContent=playback.reciter.name;wrap.classList.remove("moving")}
  document.getElementById("panelQariBtn").title=playback.reciter.name;
  requestAnimationFrame(()=>{
    const distance=Math.max(0,label.scrollWidth-wrap.clientWidth);
    label.style.setProperty("--qari-distance",distance+"px");
    label.style.setProperty("--qari-duration",Math.max(12,distance/22+6)+"s");
    wrap.classList.toggle("moving",distance>2);
  });
}
/* ---------- نافذة القرّاء (نفسها في المشغّل وتبويب الاستماع وجلسة التحفيظ) ----------
   صف الروايات في أعلاها، وتحته قرّاء الرواية المختارة. current: معرّف القارئ المختار؛
   riwayas: إظهار صف الروايات (لا في التحفيظ)؛ blocked(r): سبب تعطيل قارئ أو لا شيء؛
   onPick(r) بعد الاختيار، بالقارئ نفسه. */
const riwayaChips=()=>[["hafs","حفص","عاصم"],...IMAMS.flatMap(([imam,rs])=>rs.filter(([id])=>id!=="hafs").map(([id,name])=>[id,name,imam]))];
function reciterRow(r,{current,blocked,count}){
  const whole=isSurahOnly(r),n=r.riwaya?0:count(r.id),on=r.id===current,why=blocked(r);
  const meta=r.riwaya?[`برواية ${riwayaName(r.riwaya)}`]:[whole?"السورة كاملة":"تتبع الآيات"];
  const miss=missingSurahs(r).map(x=>reading.chapterMap.get(Number(x))?.name_arabic).filter(Boolean);
  if(miss.length)meta.push(`دون سورة ${miss.join(" و")}`);
  if(n)meta.push(n===1?"سورة منزّلة":`${ar(n)} سور منزّلة`);
  if(why)meta.splice(0,meta.length,why);
  const name=r.shortName||listenReciterName(r);
  return `<button type="button" class="zl-qrow${on?" on":""}" data-qari="${escapeHtml(r.id)}" aria-pressed="${on}"${why?" disabled":""}><span class="zl-qmono">${escapeHtml(listenMonogram({name}))}</span><span class="zl-qcopy"><b>${escapeHtml(name)}</b><small><i class="zl-dot${whole?" whole":""}"></i>${meta.join("، ")}</small></span>${on?`<span class="zl-qcheck">${LISTEN_ICONS.check}</span>`:""}</button>`;
}
export function openReciterSheet({current,riwayas=true,blocked=()=>null,onPick}){
  const offline=audioOfflinePackages(),count=id=>Object.keys(offline).filter(k=>k.startsWith(id+":")).length;
  let rw=riwayas?reciterRiwaya(findReciter(current)):"hafs";
  const chips=riwayas?`<div class="zl-riwayas" role="tablist" aria-label="الرواية">${riwayaChips().map(([id,name,imam])=>`<button type="button" class="zl-rchip" role="tab" data-rw="${id}" aria-selected="${id===rw}"><b>${name}</b><small>${imam}</small></button>`).join("")}</div>`:"";
  const b=sheet("اختر القارئ",`${chips}<div class="zl-legend"><span><i class="zl-dot"></i>تتبع الآيات في المصحف</span><span><i class="zl-dot whole"></i>السورة كاملة</span></div><div class="zl-qlist"></div>`);
  b.classList.add("player-backdrop","zl-sheet");
  const list=b.querySelector(".zl-qlist"),legend=b.querySelector(".zl-legend");
  let shown=[],draw=0;
  const render=async()=>{
    const ticket=++draw;
    b.querySelectorAll("[data-rw]").forEach(x=>x.setAttribute("aria-selected",String(x.dataset.rw===rw)));
    legend.hidden=rw!=="hafs";
    if(rw!=="hafs"&&!navigator.onLine){shown=[];list.innerHTML=`<div class="zl-empty"><b>تلاوات الروايات تحتاج اتصالًا</b><span>اتصل بالإنترنت لتستمع برواية ${riwayaName(rw)}.</span></div>`;return}
    try{shown=await recitersOf(rw)}catch(_){shown=[]}
    if(ticket!==draw)return;
    list.innerHTML=shown.length?shown.map(r=>reciterRow(r,{current,blocked,count})).join(""):`<div class="zl-empty"><b>تعذّر تحميل تلاوة الرواية</b><span>حاول مرة أخرى بعد قليل.</span></div>`;
  };
  b.querySelectorAll("[data-rw]").forEach(x=>x.onclick=()=>{if(x.dataset.rw===rw)return;rw=x.dataset.rw;render()});
  list.addEventListener("click",e=>{
    const btn=e.target.closest("[data-qari]");if(!btn||btn.disabled)return;
    const r=shown.find(x=>x.id===btn.dataset.qari);if(!r)return;
    b.remove();onPick(r);
  });
  render().then(()=>b.querySelector('.zl-rchip[aria-selected="true"]')?.scrollIntoView({inline:"center",block:"nearest"}));
  return b;
}
/* في المصحف: رواية المصحف ورواية القارئ واحدة، فاختيار قارئ رواية أخرى يغيّر المصحف معه. */
function openPanelReciters(){
  const ty=tayassurActive();
  openReciterSheet({current:playback.reciter.id,blocked:r=>ty&&isSurahOnly(r)?"غير متاح في «ما تيسّر»":null,onPick:r=>pickReaderReciter(r)});
}
export function showPlayer(expand=true){
  document.body.classList.add("player-on");
  document.body.classList.toggle("player-expanded",!!expand);
  updateReciterMarquee();
}
export function collapsePlayer(){document.body.classList.remove("player-expanded")}
function expandPlayer(){if(document.body.classList.contains("player-on"))document.body.classList.add("player-expanded")}
/* Move the collapsed control without seeking, pausing, or opening the player. */
export function installAudioFabDrag(){
  const fab=document.getElementById("audioFab");
  let drag=null,suppressClick=false;
  fab.addEventListener("pointerdown",e=>{
    if(drag||!e.isPrimary||e.button!==0)return;
    const rect=fab.getBoundingClientRect();
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:rect.left,top:rect.top,moved:false};
    suppressClick=false;
    fab.setPointerCapture(e.pointerId);
  });
  fab.addEventListener("pointermove",e=>{
    if(!drag||e.pointerId!==drag.id)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!drag.moved&&Math.hypot(dx,dy)<6)return;
    drag.moved=true;
    fab.style.setProperty("--audio-fab-x",(drag.left+dx)+"px");
    fab.style.setProperty("--audio-fab-y",(drag.top+dy)+"px");
    fab.classList.add("is-positioned","is-dragging");
    e.preventDefault();
  });
  const finish=e=>{
    if(!drag||e.pointerId!==drag.id)return;
    suppressClick=drag.moved;
    drag=null;
    fab.classList.remove("is-dragging");
    if(fab.hasPointerCapture(e.pointerId))fab.releasePointerCapture(e.pointerId);
  };
  fab.addEventListener("pointerup",finish);
  fab.addEventListener("pointercancel",finish);
  fab.addEventListener("lostpointercapture",finish);
  fab.onclick=e=>{
    if(suppressClick&&e.detail!==0){suppressClick=false;e.preventDefault();return}
    suppressClick=false;
    expandPlayer();
  };
}
export function stopPlayer(){
  tayassurStop();
  playback.playbackWanted=false;
  clearTimeout(playback.audioRetryTimer);playback.audioRetryTimer=null;
  playback.playbackRequestId++;
  audio.pause();audioPreload.pause();
  playback.activeSegment=null;playback.activeTimingRows=null;playback.segmentAdvancing=false;playback.primedEveryAyahSrc="";
  playback.pendingSurahBasmala=false;playback.basmalaFallbackTarget=null;
  delete audio.dataset.source;delete audio.dataset.playMode;audio.removeAttribute("src");audio.load();
  audioPreload.removeAttribute("src");audioPreload.load();
  document.body.classList.remove("player-on","player-expanded","audio-playing");
  if("mediaSession" in navigator){try{navigator.mediaSession.playbackState="none";navigator.mediaSession.metadata=null}catch(_){ }}
  resetAudioProgress();
  clearSleepTimer();
  listenPaint();
}
let mediaPositionStamp=0;
function updateMediaSessionMetadata(){
  if(!("mediaSession" in navigator)||typeof MediaMetadata!=="function")return;
  const v=verseParts(`${playback.play.surah}:${playback.play.current}`);
  try{
    navigator.mediaSession.metadata=new MediaMetadata({
      title:isSurahOnly()?`سورة ${v.sname} · استماع للسورة كاملة`:`سورة ${v.sname} · الآية ${ar(heardAyah(playback.play.surah,playback.play.current))}`,
      artist:playback.reciter.name,
      album:"القرآن العظيم · زاد الخير",
      artwork:[
        {src:new URL("/icons/icon-192.png",location.origin).href,sizes:"192x192",type:"image/png"},
        {src:new URL("/icons/icon-512.png",location.origin).href,sizes:"512x512",type:"image/png"}
      ]
    });
  }catch(_){ }
}
export function updateMediaSessionPosition(force=false){
  if(!("mediaSession" in navigator)||typeof navigator.mediaSession.setPositionState!=="function")return;
  const now=Date.now();if(!force&&now-mediaPositionStamp<900)return;mediaPositionStamp=now;
  try{
    const duration=Number(audio.duration),position=Math.max(0,Math.min(Number(audio.currentTime)||0,duration||0));
    if(Number.isFinite(duration)&&duration>0)navigator.mediaSession.setPositionState({duration,playbackRate:Math.max(.1,Number(audio.playbackRate)||1),position});
  }catch(_){ }
}
function updateMediaSessionState(){
  if(!("mediaSession" in navigator))return;
  try{navigator.mediaSession.playbackState=audio.paused?"paused":"playing"}catch(_){ }
  updateMediaSessionPosition(true);
}
export function installMediaSession(){
  if(!("mediaSession" in navigator))return;
  const set=(name,fn)=>{try{navigator.mediaSession.setActionHandler(name,fn)}catch(_){ }};
  set("play",async()=>{try{await resumePlayback()}catch(_){ }});
  set("pause",()=>{playback.playbackWanted=false;playback.playbackRequestId++;clearTimeout(playback.audioRetryTimer);playback.audioRetryTimer=null;audio.pause()});
  set("previoustrack",()=>stepPlayer(-1));
  set("nexttrack",()=>stepPlayer(1));
  set("seekbackward",details=>{const step=Number(details?.seekOffset)||10;try{audio.currentTime=Math.max(0,(audio.currentTime||0)-step)}catch(_){ }});
  set("seekforward",details=>{const step=Number(details?.seekOffset)||10;try{audio.currentTime=Math.min(Number.isFinite(audio.duration)?audio.duration:Infinity,(audio.currentTime||0)+step)}catch(_){ }});
  set("seekto",details=>{if(Number.isFinite(details?.seekTime)){try{audio.currentTime=details.seekTime}catch(_){ }}});
  set("stop",()=>stopPlayer());
}
/* «المفضلة» أو «المنزّلة» إن كانت السورة الجارية تُتلى من إحداهما (مثل seqActive في transport-controls). */
function seqWord(){return Array.isArray(playback.seqList)&&playback.seqList.includes(Number(playback.play.surah))?(playback.seqKind==="d"?"المنزّلة":"المفضلة"):""}
export function syncReciterCapabilities(){
  document.getElementById("listenBtn").innerHTML=isSurahOnly()?"<span>▶</span> استماع للسورة":"<span>▶</span> استماع";
  document.getElementById("audioJump").setAttribute("aria-label",isSurahOnly()?"اختيار السورة":"اختيار السورة والآية");
  document.getElementById("audioJump").title=isSurahOnly()?"الانتقال إلى سورة كاملة":"الانتقال إلى سورة وآية";
  const w=seqWord();
  document.getElementById("audioPrev").setAttribute("aria-label",w?`السورة السابقة في ${w}`:isSurahOnly()?"السورة السابقة":"الآية السابقة");
  document.getElementById("audioNext").setAttribute("aria-label",w?`السورة التالية في ${w}`:isSurahOnly()?"السورة التالية":"الآية التالية");
}
export function updatePlayer(){
  const v=verseParts(`${playback.play.surah}:${playback.play.current}`);
  document.getElementById("audioNow").innerHTML=`<span class="audio-surah-title">سورة ${escapeHtml(v.sname)}</span><span class="audio-ayah-label">${isSurahOnly()?"استماع للسورة كاملة":"الآية "+ar(heardAyah(playback.play.surah,playback.play.current))}</span>`;
  document.getElementById("speedBtn").textContent=(playback.play.speed===1?"1.0":String(playback.play.speed))+"×";
  const rb=document.getElementById("repeatBtn"),labels={off:"التكرار متوقف",one:"تكرار السورة باستمرار",all:seqWord()?`تكرار ${seqWord()}`:"تكرار المصحف"};
  rb.classList.toggle("active",playback.repeatMode!=="off");
  rb.setAttribute("aria-label",labels[playback.repeatMode]);rb.title=labels[playback.repeatMode];
  rb.dataset.repeat=playback.repeatMode;
  rb.setAttribute("aria-pressed",String(playback.repeatMode!=="off"));
  let badge=rb.querySelector("small");if(!badge){badge=document.createElement("small");rb.appendChild(badge)}
  badge.textContent=playback.repeatMode==="one"?"١":playback.repeatMode==="all"?"∞":"";
  updateReciterMarquee();
  syncReciterCapabilities();
  const c=document.getElementById("continuousBtn");if(c){c.classList.toggle("active",playback.continuousMode);c.textContent=playback.continuousMode?"مستمر":"متابعة";c.setAttribute("aria-label",isSurahOnly()?"متابعة التلاوة بين السور":"استمرار التلاوة بعد الآية المحددة")}
  updateMediaSessionMetadata();
  if(!playback.progressSeeking)paintAudioProgress();
  listenPaint();
}
export function syncPlay(){
  const paused=audio.paused;
  document.getElementById("panelPlay").textContent=paused?"▶":"Ⅱ";
  document.body.classList.toggle("audio-playing",!paused);
  updateMediaSessionState();
  listenPaint();
}

/* Keep the visible ayah selection locked to the ayah currently being recited. */
export async function syncPlaybackSelection(requestId){
  /* في صفحة الاستماع لا تتحرك صفحات المصحف خلفها، ولا يتغيّر موضع القراءة المحفوظ. */
  if(listenIsOpen())return false;
  const whole=isSurahOnly();
  if(whole&&requestId===playback.playbackRequestId)clearVerseSelection();
  const k=`${playback.play.surah}:${playback.play.current}`;
  const p=whole?Number(reading.chapterMap.get(Number(playback.play.surah))?.pages?.[0]||0):await getVersePage(k);
  if(requestId!==playback.playbackRequestId)return false;
  if(p){
    await ensurePage(p);
    if(requestId!==playback.playbackRequestId)return false;
    if(p!==reading.currentPage){
      reading.currentPage=p;updatePage(true);
      prefetchAround(p).then(()=>trimPageDom(p));
    }
  }
  if(whole)return true;
  const pageRoot=document.querySelector(`.page[data-page="${p||reading.currentPage}"]`);
  let matches=pageRoot?ayahElements(k,pageRoot):[];
  if(!matches.length)matches=ayahElements(k);
  if(!matches.length)return false;
  clearAyahHighlight();
  matches.forEach(x=>x.classList.add("selected"));
  reading.selectedKey=k;reading.selectedAnchor=matches[0];
  revealVerse(reading.selectedAnchor);
  return true;
}

/* ربط الأزرار والأحداث، يستدعيه app.js في موضع هذا القسم القديم فلا يتغيّر ترتيب الإقلاع. */
export function initPlayerUi(){
  window.addEventListener("resize",updateReciterMarquee);
  document.getElementById("panelQariBtn").onclick=e=>{e.currentTarget.blur();openPanelReciters()};
}
