/* ---------- «ما تيسّر»: مقاطع متتابعة من مواضع مختلفة في المصحف ----------
   المواضع: بدايات السور الـ١١٤، وبدايات أرباع الأحزاب في وسط السور ما دام يبقى
   بعدها من سورتها أكثر من عشر آيات (يُستبعد ١٥ ربعًا تقع في آخر سورتها).
   المقطع يمتد من موضعه إلى أول حدّ بعده: بداية الربع التالي أو نهاية السورة.
   عند التفعيل يُخلط ترتيب المواضع مرة واحدة ويُختار قارئ يتتبع الآيات؛ ثم تُتلى
   المقاطع بهذا الترتيب: لا يتكرر مقطع حتى تنتهي كلها، والسابق والتالي معروفان.
   القارئ يُغيَّر متى شاء المستخدم ولا يتغيّر الترتيب. الوضع يعيش في المحرّك نفسه:
   continuousStopRef هو نهاية المقطع، وعندها يبدأ المقطع التالي بدل التوقف، دون إيقاف
   الملف (انظر tayassurPlay). */
import { setIndexPlaybackBoundary } from "./library.mjs";
import { showToast } from "./mushaf.mjs";
import { playCurrent, primeNextEveryAyah, primeNextTimedSurah, releaseAudioPreload } from "./audio-playback.mjs";
import { isTimedProvider, maxAyah, resolveTimedSource, timedSourceReady } from "./audio-sources.mjs";
import { listenActive, listenPaint, listenQuietReciter, listenReciterName, listenSurahName } from "./listen.mjs";
import { playback } from "./player-state.mjs";
import { showPlayer, syncPlay, timingRowAt, updatePlayer } from "./player-ui.mjs";
import { LOCAL_HIZB_QUARTERS } from "./quran-structure.mjs";
import { audio } from "./reader-dom.mjs";
import { isSurahOnly, RECITERS } from "./reciters.mjs";
import { storageJsonGet, storageJsonSet } from "./storage.mjs";
import { detachQueue } from "./transport-controls.mjs";
import { ar } from "./util.mjs";
const TAYASSUR_MIN_REMAINING=11;
/* يبقى الوضع محفوظًا حين يُغادَر مشغّل التلاوة إلى صفحة أخرى (الرئيسية، الختمات،
   المواقيت) فيتوقف الصوت؛ عند العودة يظهر مفعّلًا متوقفًا عند موضعه، والتشغيل يكمل منه. */
const TAYASSUR_KEY="zad:listen:tayassur-v1";
/* سحب القوس إلى آخره (آخر ٢٪) ينقل إلى المقطع التالي. */
export const TAYASSUR_NEXT_AT=.98;
export let tayassur=null;
/* مقطع تعذّر جلب توقيته عند الانتقال إليه: يُعاد عند العودة إلى التطبيق أو عود الاتصال أو بزر التشغيل. */
let tayassurRetryIndex=null,tayassurMoveId=0;

function tayassurPositions(){
  const out=[];
  for(let s=1;s<=114;s++)out.push({s,a:1});
  for(const[s,a]of LOCAL_HIZB_QUARTERS)if(a>1&&maxAyah(s)-a+1>=TAYASSUR_MIN_REMAINING)out.push({s,a});
  return out;
}
/* نهاية المقطع: الآية التي قبل أول ربع يبدأ بعد موضعه في السورة نفسها، أو آخر السورة. */
function tayassurEnd(p){
  let end=maxAyah(p.s);
  for(const[s,a]of LOCAL_HIZB_QUARTERS)if(s===p.s&&a>p.a&&a-1<end)end=a-1;
  return end;
}
function tayassurShuffle(list){
  const out=list.slice();
  for(let i=out.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[out[i],out[j]]=[out[j],out[i]]}
  return out;
}
/* يبقى الوضع مفعّلًا ما دامت نهاية المقطع هي حدّ المحرّك. أي تشغيل يختاره المستخدم
   بنفسه (سورة من القائمة، آية من المصحف، التكرار، متابعة التلاوة) يغيّر هذا الحدّ فينتهي. */
export function tayassurActive(){
  if(!tayassur)return false;
  if(playback.continuousStopRef===tayassur.stop&&!isSurahOnly())return true;
  tayassur=null;tayassurRetryIndex=null;tayassurForget();return false;
}
function tayassurSave(){
  if(!tayassur||!tayassur.stop)return;
  storageJsonSet(TAYASSUR_KEY,{o:tayassur.order.map(p=>`${p.s}:${p.a}`).join(","),i:tayassur.i,a:Number(playback.play.current)||tayassur.order[tayassur.i].a,q:playback.reciter.id});
}
function tayassurForget(){try{localStorage.removeItem(TAYASSUR_KEY)}catch(_){}}
/* يُستدعى عند فتح مشغّل التلاوة دون تلاوة جارية: يجهّز المشغّل متوقفًا على المقطع المحفوظ. */
export function tayassurRestore(){
  if(tayassur||listenActive())return false;
  const v=storageJsonGet(TAYASSUR_KEY,null);
  const order=String(v?.o||"").split(",").map(x=>{const[s,a]=x.split(":").map(Number);return{s,a}}).filter(p=>p.s>=1&&p.s<=114&&p.a>=1&&p.a<=maxAyah(p.s));
  const i=Number(v?.i),r=RECITERS.find(x=>x.id===v?.q);
  if(order.length<2||!Number.isInteger(i)||i<0||i>=order.length||!r||isSurahOnly(r)){tayassurForget();return false}
  listenQuietReciter(r);
  const p=order[i];
  tayassur={order,i,stop:{s:p.s,a:tayassurEnd(p)}};tayassurRetryIndex=null;
  /* قد يبقى في المشغّل ملف من تلاوة سابقة بالقارئ نفسه: يُفصل توقيته فلا يُستأنف، ويبدأ
     التشغيل من الموضع المحفوظ. */
  playback.activeSegment=null;playback.activeTimingRows=null;
  const a=Number(v.a)>=p.a&&Number(v.a)<=tayassur.stop.a?Number(v.a):p.a;
  detachQueue();playback.repeatMode="off";
  playback.continuousMode=true;playback.continuousStopRef=tayassur.stop;
  playback.play={surah:p.s,from:a,to:a,current:a,repeatAyah:1,repeatAyahLeft:1,repeatGroup:1,repeatGroupLeft:1,repeatSurah:1,repeatSurahLeft:1,speed:playback.play.speed||1};
  playback.pendingSurahBasmala=a===1&&p.s!==1&&p.s!==9;playback.basmalaFallbackTarget=null;
  playback.playbackWanted=false;
  updatePlayer();showPlayer(false);
  return true;
}
export function tayassurSegment(){
  if(!tayassurActive())return null;
  const p=tayassur.order[tayassur.i];
  return {s:p.s,from:p.a,to:tayassur.stop.a};
}
/* زر التشغيل، والعودة إلى التطبيق، وعود الاتصال: تُكمل انتقالًا تعذّر. */
export async function tayassurRetryPending(){
  if(tayassurRetryIndex===null||!tayassurActive())return false;
  await tayassurPlay(tayassurRetryIndex);
  return true;
}
export function tayassurNext(){
  if(!tayassurActive())return null;
  return tayassur.order[(tayassur.i+1)%tayassur.order.length];
}
/* هل تقف التلاوة الآن عند آخر آية من مقطع «ما تيسّر»؟ */
export function tayassurAtBoundary(){
  return tayassurActive()&&Number(playback.play.surah)===Number(tayassur.stop.s)&&Number(playback.play.current)===Number(tayassur.stop.a);
}
/* الانتقال إلى مقطع: لا تتغيّر الحالة (وما تعرضه الشاشة) إلا وتوقيت المقطع الجديد في اليد،
   ثم يُبدَّل الملف مباشرة دون إيقاف، كما يحدث بين السور. التوقيت يُجلب مسبقًا أثناء المقطع
   السابق (primeNextTimedSurah)؛ فإن لم يكن جاهزًا يُسكت الملف الحالي عند حدّه وتبقى الحالة على
   مقطعه حتى يصل، وإن تعذّر جلبه بقيت كما هي وأُعيدت المحاولة لاحقًا. فلا تشير الشاشة أبدًا
   إلى مقطع والملف المحمَّل إلى غيره. */
export async function tayassurPlay(i){
  const n=tayassur.order.length;i=((i%n)+n)%n;
  const p=tayassur.order[i],move=++tayassurMoveId;
  tayassurRetryIndex=null;
  if(isTimedProvider()&&!timedSourceReady(p.s)){
    if(!audio.paused)audio.pause();
  }
  /* عند التفعيل لا مقطع سابق تبقى عليه الشاشة: يبدأ الأول مباشرة، وفشل تحميله يعالجه
     التشغيل نفسه (handleAudioFailure) كأي سورة. */
  if(tayassur.stop&&isTimedProvider()&&!timedSourceReady(p.s)){
    try{await resolveTimedSource(p.s)}
    catch(_){
      if(move!==tayassurMoveId||!tayassurActive())return;
      tayassurRetryIndex=i;syncPlay();
      showToast(navigator.onLine?"تعذّر تحميل المقطع التالي. اضغط تشغيل للمحاولة مجددًا":"انقطع الاتصال؛ يكمل «ما تيسّر» حين يعود");
      return;
    }
    if(move!==tayassurMoveId||!tayassurActive())return;
  }
  tayassur.i=i;tayassur.stop={s:p.s,a:tayassurEnd(p)};
  /* توقيت السورة القديمة يُفصل قبل الانتقال: لو بقي فعّالًا لنقل play.current إلى آية من
     الملف القديم، فيبدأ المقطع الجديد من آية خاطئة أو يقفز مقطعًا. */
  playback.activeSegment=null;playback.activeTimingRows=null;
  detachQueue();playback.repeatMode="off";
  playback.continuousMode=true;playback.continuousStopRef=tayassur.stop;
  playback.listenPending=null;playback.listenSeekAfterLoad=null;
  playback.play={surah:p.s,from:p.a,to:p.a,current:p.a,repeatAyah:1,repeatAyahLeft:1,repeatGroup:1,repeatGroupLeft:1,repeatSurah:1,repeatSurahLeft:1,speed:playback.play.speed||1};
  playback.pendingSurahBasmala=p.a===1&&p.s!==1&&p.s!==9;playback.basmalaFallbackTarget=null;
  tayassurSave();
  await playCurrent(false);
}
async function tayassurStart(){
  if(!navigator.onLine){showToast("«ما تيسّر» يحتاج اتصالًا بالإنترنت");return}
  const pool=RECITERS.filter(r=>!isSurahOnly(r));
  const r=pool[Math.floor(Math.random()*pool.length)];
  playback.listenTarget=null;setIndexPlaybackBoundary(null);
  listenQuietReciter(r);
  tayassur={order:tayassurShuffle(tayassurPositions()),i:0,stop:null};
  await tayassurPlay(0);
}
/* الإطفاء لا يقطع التلاوة: تكمل السورة الجارية كما لو بدأها المستخدم من هذا الموضع،
   أي بمتابعة التلاوة كما تبدأ كل سورة في صفحة الاستماع (listenPlaySurah). */
export function tayassurStop(){
  if(!tayassur)return;
  const wasActive=playback.continuousStopRef===tayassur.stop;
  tayassur=null;tayassurRetryIndex=null;tayassurForget();
  if(wasActive){playback.continuousMode=true;playback.continuousStopRef=null;releaseAudioPreload();primeNextEveryAyah();primeNextTimedSurah()}
}
export async function tayassurToggle(){
  if(tayassurActive()){tayassurStop();showToast("أُطفئ «ما تيسّر»، وتكمل السورة الحالية");listenPaint();return}
  await tayassurStart();
  showToast(`ما تيسّر من القرآن بصوت ${listenReciterName(playback.reciter)}`);
}
/* القوس في هذا الوضع يمثل المقطع لا السورة. */
export function tayassurProgress(){
  const seg=tayassurSegment();if(!seg)return null;
  const d=Number(audio.duration),t=Number(audio.currentTime)||0;
  if(audio.dataset.playMode==="gapless"&&Array.isArray(playback.activeTimingRows)){
    const a=playback.activeTimingRows.find(x=>Number(x.ayah)===seg.from),b=playback.activeTimingRows.find(x=>Number(x.ayah)===seg.to);
    if(a&&b){
      const s0=Number(a.start_time)/1000,s1=Number(b.end_time)/1000,len=Math.max(.001,s1-s0);
      return {f:Math.max(0,Math.min(1,(t-s0)/len)),t:Math.max(0,t-s0),d:len,timed:true};
    }
  }
  const inner=audio.dataset.playMode==="ayah"&&Number.isFinite(d)&&d>0?Math.min(1,t/d):0;
  const count=seg.to-seg.from+1;
  return {f:Math.max(0,Math.min(1,(Number(playback.play.current)-seg.from+inner)/count)),timed:false};
}
export function tayassurAyahAt(f){
  const seg=tayassurSegment();if(!seg)return null;
  return Math.min(seg.to,seg.from+Math.floor(Math.max(0,f)*(seg.to-seg.from+1)));
}
export async function tayassurSeekTo(f){
  const seg=tayassurSegment();if(!seg)return false;
  if(f>=TAYASSUR_NEXT_AT){await tayassurPlay(tayassur.i+1);return true}
  if(audio.dataset.playMode==="gapless"&&Array.isArray(playback.activeTimingRows)){
    const a=playback.activeTimingRows.find(x=>Number(x.ayah)===seg.from),b=playback.activeTimingRows.find(x=>Number(x.ayah)===seg.to);
    if(a&&b){
      const target=Number(a.start_time)/1000+f*(Number(b.end_time)-Number(a.start_time))/1000,row=timingRowAt(target);
      if(row){
        playback.activeSegment={start:Number(row.start_time)/1000,end:Number(row.end_time)/1000};
        const n=Number(row.ayah);if(n&&n!==playback.play.current){playback.play.current=n;playback.play.repeatAyahLeft=playback.play.repeatAyah;updatePlayer()}
      }
      try{audio.currentTime=target}catch(_){ }
      return true;
    }
  }
  const n=tayassurAyahAt(f);
  if(n!==playback.play.current){playback.pendingSurahBasmala=false;playback.play.current=n;playback.play.repeatAyahLeft=playback.play.repeatAyah;await playCurrent(false)}
  return true;
}
export function tayassurRefLabel(p){return p.a===1?`سورة ${listenSurahName(p.s)}`:`سورة ${listenSurahName(p.s)} من الآية ${ar(p.a)}`}

/* ربط الأزرار والأحداث، يستدعيه app.js في موضع هذا القسم القديم فلا يتغيّر ترتيب الإقلاع. */
export function initTayassar(){
  /* الموضع داخل المقطع يُحفظ عند مغادرة الصفحة أو إخفائها (الاختبارات تحمّل الملف دون نافذة). */
  if(typeof addEventListener==="function"&&typeof document!=="undefined"){
    addEventListener("pagehide",()=>{if(tayassurActive())tayassurSave()});
    document.addEventListener("visibilitychange",()=>{
      if(document.visibilityState==="hidden"&&tayassurActive())tayassurSave();
      if(document.visibilityState==="visible")tayassurRetryPending();
    });
    addEventListener("online",()=>tayassurRetryPending());
  }
}
