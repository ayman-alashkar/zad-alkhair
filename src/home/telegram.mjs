/* ===================== تلغرام ===================== */
import { appState } from "./app-state.mjs";
import { BOT_USERNAME } from "./config.mjs";
import { TG_ICON, closeLayer, modal, toast } from "./ui.mjs";
import { rpc } from "./api.mjs";
import { activeKhatmahSet } from "./session.mjs";
import { deviceId, memberOf } from "./identity.mjs";
import { loadViewer, storeMemberships } from "./account.mjs";
import { adoptAccountToken } from "./my-account.mjs";
import { refresh } from "./state-sync.mjs";
import { render } from "./views.mjs";

/* يفتح البوت ويظلّ يراقب حتى يتمّ التفعيل (appState.linking يمنع رمزًا ثانيًا) */

export async function startLinking(force){
  /* كل رمز جديد يمحو ما قبله، فتولّد رمزين على ضغطة واحدة
     يُفشل الربط ويُظهر اعتذارًا بلا سبب. */
  if(appState.linking && !force){ if(appState.screen!=="linking"){ appState.screen="linking"; render(); } return; }
  appState.linking=true;
  appState.screen="linking"; render();
  const opened=await openBot();
  if(!opened) showFallback();
  /* بعد ثوانٍ نعرض المخرج على كل حال، فقد يفشل الفتح صامتًا */
  setTimeout(showFallback,5000);
  clearInterval(appState.lkTimer);
  let tries=0,checking=false;
  appState.lkTimer=setInterval(async()=>{
    if(appState.screen!=="linking"||!appState.viewer){ clearInterval(appState.lkTimer); appState.lkTimer=null; appState.linking=false; return; }
    if(checking) return;
    checking=true;
    tries++;
    try{
      if(!await refresh(true)) return;
      if(!appState.state){ clearInterval(appState.lkTimer); appState.lkTimer=null; appState.linking=false; render(); return; }
      const m=memberOf(appState.viewer.id);
      if(m&&(m.linked||m.exempt)){
        clearInterval(appState.lkTimer); appState.lkTimer=null; appState.linking=false;
        if(appState.justCreated){ appState.justCreated=false; appState.screen="share"; render(); toast("بدأت الختمة"); return; }
        appState.screen="main"; render();
        toast(m.linked?"تم تفعيل التذكير، تقبّل الله":"أذن لك المنظّم بالدخول");
      } else if(tries>=100){ clearInterval(appState.lkTimer); appState.lkTimer=null; appState.linking=false; showFallback(); }
    }finally{ checking=false; }
  },3000);
}

function showFallback(){
  const el=document.getElementById("lk-fallback");
  if(el) el.classList.remove("lk-hidden");
}

/* يولّد رمز ربط ويفتح محادثة البوت. يعيد false إن منع المتصفح الفتح */
export async function openBot(){
  /* فتح النافذة داخل ضغطة المستخدم يمنع حاجب النوافذ من رفضها بعد انتظار الشبكة. */
  const w=window.open("about:blank","_blank");
  if(w) w.opener=null;
  let lc;
  try{ lc=await rpc("make_link_code",{p_code:appState.code,p_id:appState.viewer.id,p_device:deviceId()}); }
  catch(e){ if(w) w.close(); return false; }
  if(!lc){ if(w) w.close(); return false; }
  const url=`https://t.me/${BOT_USERNAME}?start=${lc}`;
  if(w){ w.location.replace(url); return true; }
  return false;
}

/* الزر الظاهر في الختمة لمن لم يفعّل، أو لمن حذف البوت */
let linkBusy=false;
export async function linkTelegram(){
  if(linkBusy) return;
  linkBusy=true;
  const ok=await openBot();
  toast(ok?"اضغط زر البدء في تلغرام ثم عد إلى هنا":"تعذّر فتح تلغرام");
  if(!ok){ linkBusy=false; return; }
  let n=0,checking=false;
  const t=setInterval(async()=>{
    if(checking) return;
    checking=true;
    n++;
    try{
      if(!await refresh(true)) return;
      if(!appState.state){ clearInterval(t); linkBusy=false; render(); return; }
      const m=memberOf(appState.viewer.id);
      if(m&&m.linked){
        clearInterval(t); linkBusy=false; render(); toast("تم تفعيل التذكير");
      }else if(n>=20){ clearInterval(t); linkBusy=false; }
    }finally{ checking=false; }
  },3000);
}

/* «ادخل عبر تيليغرام»: لمن يفتح الختمة في متصفح لا يعرفه الموقع (رابط واتساب مثلًا).
   يؤكد في البوت أنه صاحب الاسم، فيُضاف هذا المتصفح إلى أجهزته في كل ختماته،
   دون أن يحتاج المشرف. الطلب صالح عشر دقائق، ولا ينهيه إلا هذا المتصفح. */
export let tgLoginTimer=null;
let tgLoginWake=()=>{};
/* الطلب المعلّق يُحفظ في التخزين: على الآيفون قد يُعاد تحميل الصفحة عند الرجوع من
   تيليغرام فيضيع الانتظار، فيُستأنف عند فتح الصفحة بدل أن يبدأ المستخدم من جديد. */
const TG_PENDING_KEY="zad:tglogin";
const TG_PENDING_MS=15*60*1000;
function tgPendingSave(p){ try{ localStorage.setItem(TG_PENDING_KEY,JSON.stringify(p)); }catch(_){ } }
function tgPendingClear(){ try{ localStorage.removeItem(TG_PENDING_KEY); }catch(_){ } }
function tgPendingGet(){
  try{
    const p=JSON.parse(localStorage.getItem(TG_PENDING_KEY)||"null");
    if(p&&/^[0-9a-f]{32}$/.test(p.nonce)&&Date.now()-p.at<TG_PENDING_MS) return p;
  }catch(_){ }
  tgPendingClear();
  return null;
}
function tgLoginStop(){
  clearInterval(tgLoginTimer); tgLoginTimer=null;
  document.removeEventListener("visibilitychange",tgLoginWake);
  window.removeEventListener("pageshow",tgLoginWake);
  window.removeEventListener("focus",tgLoginWake);
}
export async function tgLogin(wantedId){
  if(tgLoginTimer) return;
  /* فتح النافذة داخل ضغطة المستخدم، كما في تفعيل التذكير. */
  const w=window.open("about:blank","_blank");
  if(w) w.opener=null;
  const wanted=typeof wantedId==="string"?wantedId:null;
  let nonce=null;
  try{ nonce=await rpc("start_tg_login",{p_device:deviceId(),p_code:appState.code||null,p_id:wanted}); }catch(_){ }
  if(typeof nonce!=="string"||!/^[0-9a-f]{32}$/.test(nonce)){
    if(w) w.close();
    return toast("تعذّر الآن، حاول بعد قليل");
  }
  const pending={nonce,code:appState.code||null,wanted,at:Date.now()};
  tgPendingSave(pending);
  if(w) w.location.replace(tgLoginUrl(nonce));
  tgLoginWait(pending);
}
function tgLoginUrl(nonce){ return `https://t.me/${BOT_USERNAME}?start=login_${nonce}`; }
/* عند فتح الصفحة: إن كان طلب دخول عبر تيليغرام معلّقًا من هذا المتصفح، يُكمَل. */
export function resumeTgLogin(){
  if(tgLoginTimer) return;
  const p=tgPendingGet();
  if(p) tgLoginWait(p);
}
function tgLoginWait(p){
  const nonce=p.nonce, wantedId=p.wanted;
  modal(`<div class="display" style="font-size:1.35rem">أكمل الدخول في تيليغرام</div>
    <p class="hint" style="margin:.7rem 0 1.1rem;line-height:2">
      في محادثة بوت زاد الخير اضغط «ابدأ»، ثم «نعم، أدخلني»، وارجع إلى هنا.</p>
    <div class="actions">
      <a class="btn tg-login" id="tl-open" href="${tgLoginUrl(nonce)}" target="_blank" rel="noopener">${TG_ICON}<span>افتح تيليغرام</span></a>
      <button class="btn quiet" id="tl-cancel">إلغاء</button></div>`);
  document.getElementById("tl-cancel").onclick=()=>{tgLoginStop();tgPendingClear();closeLayer();};

  let checking=false;
  const check=async()=>{
    if(checking) return;
    checking=true;
    try{
      let r=null;
      try{ r=await rpc("finish_tg_login",{p_nonce:nonce,p_device:deviceId()}); }catch(_){ return; }
      if(r&&r.pending){
        if(Date.now()-p.at>TG_PENDING_MS){ tgLoginStop(); tgPendingClear(); closeLayer(); toast("انتهت مدة الطلب، حاول من جديد"); }
        return;
      }
      tgLoginStop(); tgPendingClear(); closeLayer();
      if(!r||!r.ok) return toast("انتهت مدة الطلب، حاول من جديد");
      storeMemberships(r.memberships);
      adoptAccountToken(r.account);
      if(!appState.code){ toast("أهلًا بك"); return; }
      loadViewer();
      if(!appState.viewer){ appState.screen="gate"; render(); return toast("حساب تيليغرام هذا ليس في هذه الختمة"); }
      activeKhatmahSet(appState.code,true);
      appState.gateName="";
      await refresh();
      /* إن أكّد حساب صاحبه اسم آخر، يُقال له باسم من دخل. */
      toast(typeof wantedId==="string"&&appState.viewer.id!==wantedId?`دخلت باسم «${appState.viewer.name}»`:"أهلًا بك");
    }finally{ checking=false; }
  };
  /* العودة من تيليغرام تُظهر الصفحة، فيُسأل فورًا بدل انتظار الدورة التالية. */
  tgLoginWake=()=>{ if(document.visibilityState==="visible") check(); };
  document.addEventListener("visibilitychange",tgLoginWake);
  window.addEventListener("pageshow",tgLoginWake);
  window.addEventListener("focus",tgLoginWake);
  tgLoginTimer=setInterval(check,2500);
  check();
}
