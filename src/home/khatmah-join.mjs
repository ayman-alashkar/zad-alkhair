/* الطريق إلى الختمة: الانضمام وإنشاء ختمة والدخول بالحساب.
   ضغطة واحدة، ثم لا يرى المستخدم إلا الخطوات الناقصة عنده، في شاشة الحساب فوق الختمة:
   الدخول، ثم البيانات، ثم طريقة وصول التذكير. وحين تكتمل يُنفَّذ ما أراده وحده.

   ما يريده يُحفظ في الجهاز ربع ساعة (localStorage لا sessionStorage)، فإن أُعيد تحميل الصفحة
   عند الرجوع من تيليغرام أو من نافذة Google أكمل من حيث توقف دون أن يعيد الضغط. */
import { accountRpc, accountSession } from "../shared/account-session.mjs";
import { appState } from "./app-state.mjs";
import { boot } from "./bootstrap-hooks.mjs";
import { khatmahCall, khatmahError } from "./khatmah-api.mjs";
import { accountStep, onAccountClose, onAccountPending, onAccountReady, zcClose } from "./my-account.mjs";
import { zkReplaceHash } from "./session.mjs";
import { toast } from "./ui.mjs";

const KEY="zad:khatmah-intent";
const TTL=15*60*1000;
/* action: join (الانضمام إلى code)، signin (عضو قديم يدخل بحسابه فيجد عضويته)،
   create (إنشاء ختمة)، channel (اختيار طريقة وصول التذكير). juz: جزء اختاره قبل الانضمام. */
export function intentGet(){
  try{
    const it=JSON.parse(localStorage.getItem(KEY)||"null");
    if(it&&typeof it.action==="string"&&Date.now()-it.at<TTL) return it;
  }catch(_){ }
  intentClear();
  return null;
}
function intentSet(it){ try{ localStorage.setItem(KEY,JSON.stringify({...it,at:Date.now()})); }catch(_){ } }
export function intentClear(){ try{ localStorage.removeItem(KEY); }catch(_){ } }

/* يربطها الإقلاع (bootstrap.mjs) بعد تقييم كل الوحدات:
   إغلاق شاشة الحساب بيد المستخدم يلغي ما كان يريده، واكتمال الدخول أو البيانات أو القناة
   فيها يكمل الخطوة التالية، وبعد إعادة التحميل بنافذة Google لا تُفتح «حسابي» فوق ما يُستأنف. */
export function initKhatmahJoin(){
  onAccountClose(intentClear);
  onAccountReady(()=>{ if(!intentGet()) return false; advance(); return true; });
  onAccountPending(()=>!!intentGet());
}

var joinedHook=()=>{};
/* ما يحدث بعد الانضمام (يعيد الحالة ويفتح الجزء): تسجّله الواجهة، فلا تستورد هذه الوحدة العرض. */
export function onJoined(fn){ joinedHook=fn; }
var createHook=()=>{};
export function onCreateReady(fn){ createHook=fn; }

const titleOf=it=>it.action==="create"?"ختمة جديدة":(appState.state&&appState.state.title)||"الختمة";
const REASON={
  join:"لتنضم إلى الختمة وتحجز جزءك",
  signin:"لتجد أجزاءك في هذه الختمة",
  create:"لتنشئ ختمتك وتديرها من أي جهاز",
  channel:"ليصلك تذكير بجزئك كل يوم"
};

export function startJoin(juz=null){ intentSet({action:"join",code:appState.code,juz}); return advance(); }
export function startSignIn(){ intentSet({action:"signin",code:appState.code}); return advance(); }
export function startCreate(){ intentSet({action:"create"}); return advance(); }
export function startChannel(){ intentSet({action:"channel",code:appState.code}); return advance(); }

let advancing=false;
export async function advance(){
  if(advancing) return;
  const it=intentGet();
  if(!it) return;
  advancing=true;
  try{
    const s=accountSession();
    const step=(kind)=>accountStep(kind,{title:titleOf(it),reason:REASON[it.action]});
    if(!s) return step("signin");
    /* البيانات تلزم من ينضم إلى ختمة جديدة أو ينشئها، لا من يدخل فيجد عضويته القديمة. */
    if(!s.complete&&(it.action==="join"||it.action==="create")) return step("profile");
    if(it.action!=="signin"){
      let ch=null;
      try{ ch=await accountRpc("my_channel"); }catch(_){ return toast("تعذّر الاتصال، حاول بعد قليل"); }
      if(!ch||!ch.channel) return step("channel");
    }
    /* اكتمل كل شيء: تُغلق شاشة الحساب ويُنفَّذ المطلوب. */
    intentClear();
    zcClose();
    if(it.code&&it.code!==appState.code){ zkReplaceHash(it.code); await boot(); }
    if(it.action==="join") return finishJoin(it);
    if(it.action==="create") return createHook();
    return joinedHook({joined:false,juz:null,quiet:true});
  }finally{ advancing=false; }
}

async function finishJoin(it){
  let r;
  try{ r=await khatmahCall("khatmah_join",{p_code:it.code}); }
  catch(e){ return toast(khatmahError(e)); }
  if(r&&r.error==="no_channel"){ intentSet(it); return advance(); }
  if(!r||!r.ok) return toast(khatmahError(r));
  return joinedHook({joined:!!r.joined,juz:it.juz});
}

/* بعد الإقلاع: ما بدأه المستخدم قبل إعادة تحميل الصفحة يُستأنف إن كان لهذه الختمة (أو بلا ختمة). */
export function resumeIntent(){
  const it=intentGet();
  if(!it) return;
  if(it.code&&it.code!==appState.code) return;
  advance();
}
