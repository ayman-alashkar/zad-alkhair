/* ===================== الإقلاع ===================== */
import { quietAccount, takeLoginToken } from "./account.mjs";
import { handleTopMenuClick } from "./actions.mjs";
import { zaBack, zaIsOpen } from "./adhkar.mjs";
import { appState } from "./app-state.mjs";
import { registerBootstrap } from "./bootstrap-hooks.mjs";
import { loadPublicKhatmahs } from "./dialogs.mjs";
import { zwClose, zwIsOpen } from "./friday-wird.mjs";
import { ACCOUNT_EVENT, initMyAccount, zcBusy, zcClose, zcIsOpen } from "./my-account.mjs";
import { initKhatmahJoin, resumeIntent } from "./khatmah-join.mjs";
import { inboxRefreshDot, initInbox, znBack, znIsOpen } from "./inbox.mjs";
import { initBindings } from "./ui-bindings.mjs";
import { zLoop } from "./khatmah-deadline.mjs";
import { zlEnsure, zlHealthy } from "./live-sync.mjs";
import { flushOutbox, outboxWake } from "./notification-outbox.mjs";
import { helpDialog } from "./organizer.mjs";
import { readerLink } from "./reader-links.mjs";
import { activeKhatmahForget, activeKhatmahGet, activeKhatmahSet, hashCode, hashPeek, loadMine, zkReplaceHash } from "./session.mjs";
import { accountSession } from "../shared/account-session.mjs";
import { khatmahStateSaved, refresh, viewerFrom } from "./state-sync.mjs";
import { ztNavigateAfterTab, ztOnLaunchChange, ztReadingRender, ztSetView, ztView } from "./today.mjs";
import { closeLayer, toast } from "./ui.mjs";
import { closeTopMenu, render, toggleTopMenu } from "./views.mjs";
import { zuSurface } from "../shared/usage.mjs";
import { initAccountSync } from "../shared/account-sync.mjs";
import { installPress } from "../shared/press.mjs";
/* مدخل الرئيسية: يُقيَّم بعد كل الوحدات (app.js يستورده آخرًا)، ثم يربط الأزرار ويقلع.
   ما يحتاجه غيره من دواله يُسجَّل أولًا في bootstrap-hooks.mjs. */
registerBootstrap({ boot, syncState, zkArmRootGuard, zkCountSurface, zkHideLaunch, zkLaunchVisible, zkShowLaunch, zkSyncSection });
async function boot(){
  flushOutbox();
  loadMine().then(changed=>{ if(changed&&(appState.screen==="home"||appState.screen==="main")) render(); });
  appState.code=hashCode();
  appState.peekId=hashPeek();
  appState.channel=undefined;
  closeLayer();
  if(appState.peekId){ appState.state=null;appState.viewer=null;appState.screen="boot";render();await refresh();return; }

  if(!appState.code){
    /* تبويب الختمات يفتح الختمة النشطة على الجهاز إن وُجدت، وإلا صفحة الختمات. */
    const active=activeKhatmahGet();
    if(active){zkReplaceHash(active);appState.code=active;}
    else{appState.state=null;appState.viewer=null;appState.screen="home";render();loadPublicKhatmahs();resumeIntent();return;}
  }

  activeKhatmahSet(appState.code,false);
  zlEnsure();
  /* آخر حالة معروفة تظهر فورًا (لصاحب الحساب نفسه وحده)، ثم يصحّحها الخادم. */
  const saved=khatmahStateSaved(appState.code);
  if(saved){appState.state=saved;appState.viewer=viewerFrom(saved);appState.screen="main";render();}
  else{appState.state=null;appState.viewer=null;appState.screen="boot";render();}
  await refresh();
  resumeIntent();
}
/* دخل صاحب الحساب أو خرج أو ربط تيليغرام: «ختماتي» والختمة المفتوحة من الخادم من جديد. */
/* صاحب الحساب تغيّر (خروج، أو دخول بحساب آخر): ختمته النشطة على الجهاز تُنسى، فيفتح تبويب الختمات
   ختمات صاحب الحساب الجديد، أو صفحة الختمات إن لم تكن له ختمة. والختمة المفتوحة الآن تبقى أمامه. */
let accountOwner=accountSession()?.user_id||"";
window.addEventListener(ACCOUNT_EVENT,()=>{
  const owner=accountSession()?.user_id||"";
  if(owner!==accountOwner){
    if(accountOwner) activeKhatmahForget();
    accountOwner=owner;
  }
  appState.mine=null; appState.channel=undefined;
  inboxRefreshDot();
  loadMine().then(()=>{ if(appState.screen==="home") render(); try{ ztReadingRender(); }catch(_){ } });
  if(appState.code&&appState.screen==="main") refresh(true).then(ok=>{ if(ok) render(); });
});
document.getElementById("btn-help").onclick=helpDialog;
const tbHome=document.getElementById("tb-home");
/* «زاد الخير» opens the launch screen; the active khatmah is kept, so choosing
   «الختمات الجماعية» there returns to it. */
if(tbHome) tbHome.onclick=()=>{zkShowLaunch();zkArmRootGuard()};
const tbReader=document.getElementById("tb-reader");
if(tbReader) tbReader.onclick=()=>{ location.href=readerLink(null,appState.code); };
const tbUser=document.getElementById("tb-user");
if(tbUser) tbUser.onclick=e=>{e.stopPropagation();toggleTopMenu();};
const tbPopover=document.getElementById("tb-popover");
if(tbPopover) tbPopover.onclick=e=>{e.stopPropagation();handleTopMenuClick(e);};
document.addEventListener("click",e=>{
  if(!e.target.closest("#tb-user,#tb-popover")) closeTopMenu();
});
document.addEventListener("keydown",e=>{if(e.key==="Escape") closeTopMenu();});
/* يمنع الضغطة المزدوجة العرضية مع إبقاء أثر اللمس المرئي كما هو. */
document.addEventListener("click",e=>{
  const target=e.target.closest("button,a,[role='button']");
  if(!target||target.disabled) return;
  /* زر العدّ في «وردك اليوم» يُضغط متتابعًا عمدًا. */
  if(target.hasAttribute("data-rapid")) return;
  const now=Date.now(),lockedUntil=Number(target.dataset.tapLock||0);
  if(now<lockedUntil){ e.preventDefault(); e.stopImmediatePropagation(); return; }
  target.dataset.tapLock=String(now+700);
},true);
const zkLaunch=document.getElementById("zk-launch");
const zkOfflineStatus=document.getElementById("zk-offline-status");

/* v111 · critical home assets gate.
   The launcher canvas is revealed only after its actual Arabic display font
   and local mark are ready, so the browser never paints fallback typography
   and then reflows it a fraction of a second later. */
let zkHomeReady=false;
function zkRevealHome(){
  if(zkHomeReady)return;
  zkHomeReady=true;
  zkLaunch?.classList.add("zk-home-ready");
}
async function zkPrepareHome(){
  const jobs=[];
  try{
    if(document.fonts?.load){
      jobs.push(document.fonts.load('700 67px "Aref Ruqaa"',"زاد الخير اقرأ وارتق القرآن العظيم الختمات الجماعية مواقيت الصلاة"));
    }
  }catch(_){ }
  try{
    const mark=zkLaunch?.querySelector(".zk-launch-mark");
    if(mark?.decode) jobs.push(mark.decode());
  }catch(_){ }
  try{ await Promise.allSettled(jobs); }catch(_){ }
  zkRevealHome();
}
/* Safety only: never leave navigation inaccessible because of a broken
   browser font API. Normal cached/PWA launches resolve far earlier. */
const zkHomeReadyFallback=setTimeout(zkRevealHome,1800);
zkPrepareHome().finally(()=>clearTimeout(zkHomeReadyFallback));

const ZK_HOME_BASE_W=500,ZK_HOME_BASE_H=780,ZK_HOME_GUTTER=24;
function zkFitLaunch(){
  if(!zkLaunch)return;
  const vv=window.visualViewport;
  const w=vv?.width||window.innerWidth||ZK_HOME_BASE_W;
  const h=vv?.height||window.innerHeight||ZK_HOME_BASE_H;
  const x=(vv?.offsetLeft||0)+(w/2);
  const y=(vv?.offsetTop||0)+(h/2);
  const scale=Math.max(.1,Math.min(1,(w-ZK_HOME_GUTTER)/ZK_HOME_BASE_W,(h-ZK_HOME_GUTTER)/ZK_HOME_BASE_H));
  zkLaunch.style.setProperty("--zk-home-scale",String(scale));
  zkLaunch.style.setProperty("--zk-home-cx",x+"px");
  zkLaunch.style.setProperty("--zk-home-cy",y+"px");
}

function zkCaptureIncomingKhatmah(){
  const incoming=hashCode();
  if(!incoming)return "";
  /* الرابط يحدد سياق هذه الجلسة حتى لو كان المستخدم جديدًا في الختمة.
     لا نجعله دائمًا إلا إن كان هذا الجهاز مسجّلًا فيها بالفعل. */
  const known=!!localStorage.getItem("zad:viewer:"+incoming);
  activeKhatmahSet(incoming,known);
  zkReplaceHash("");
  return incoming;
}
function zkShowLaunch(){
  if(!zkLaunch)return;
  closeTopMenu();closeLayer();
  zkFitLaunch();
  document.documentElement.classList.add("zk-launch-open");
  document.body.classList.add("zk-launch-open");
  zkLaunch.classList.add("show");
  zkLaunch.setAttribute("aria-hidden","false");
  ztOnLaunchChange();
  zkSyncSection();
  zlEnsure();
}
function zkHideLaunch(){
  if(!zkLaunch)return;
  zkLaunch.classList.remove("show");
  zkLaunch.setAttribute("aria-hidden","true");
  document.documentElement.classList.remove("zk-launch-open");
  document.body.classList.remove("zk-launch-open");
  ztOnLaunchChange();
  zkSyncSection();
  zlEnsure();
}
const zkRootGuardToken=`${Date.now()}-${Math.random().toString(36).slice(2)}`;
let zkExitPressedAt=0,zkExitRearmTimer=null;
function zkArmRootGuard(){
  clearTimeout(zkExitRearmTimer);
  try{
    if(history.state?.zkRootGuard===zkRootGuardToken)return;
    history.pushState({...history.state,zkRootGuard:zkRootGuardToken},"",location.href);
  }catch(_){ }
}
function zkLaunchVisible(){return !!zkLaunch?.classList.contains("show")}
function zkConfirmNativeExit(){
  zkExitPressedAt=Date.now();
  toast("اضغط الرجوع مرة أخرى للخروج");
  clearTimeout(zkExitRearmTimer);
  /* Keep the guard removed briefly. A second physical Back now belongs to
     Android/Chrome. If the user stays, restore the guard automatically. */
  zkExitRearmTimer=setTimeout(()=>{zkExitPressedAt=0;zkArmRootGuard()},2200);
}
function zkRootBack(){
  /* العودة من نافذة Google قد تصل رجوعًا إلى الصفحة: لا يُغلق «حسابي» ولا يُخرج من الرئيسية به. */
  if(zcIsOpen()&&zcBusy()){zkArmRootGuard();return}
  if(typeof zwIsOpen==="function"&&zwIsOpen()){zwClose();zkArmRootGuard();return}
  if(znIsOpen()&&!document.getElementById("layer")?.innerHTML){znBack();zkArmRootGuard();return}
  if(typeof zaIsOpen==="function"&&zaIsOpen()){zaBack();zkArmRootGuard();return}
  if(zcIsOpen()&&!document.getElementById("layer")?.innerHTML&&!document.querySelector(".app-confirm-overlay")){zcClose();zkArmRootGuard();return}
  if(document.getElementById("layer")?.innerHTML){closeLayer();zkArmRootGuard();return}
  const topMenu=document.getElementById("tb-popover");
  if(topMenu&&!topMenu.hidden){closeTopMenu();zkArmRootGuard();return}
  if(!zkLaunchVisible()){
    zkShowLaunch();ztSetView("today");zkArmRootGuard();return;
  }
  if(ztView!=="today"){ztSetView("today");zkArmRootGuard();return}
  zkConfirmNativeExit();
}
window.addEventListener("popstate",()=>zkRootBack());
document.getElementById("zk-launch-quran")?.addEventListener("click",event=>{
  event.preventDefault();
  ztNavigateAfterTab("zk-launch-quran","/quran-read/?from=zad");
});
document.getElementById("zk-launch-listen")?.addEventListener("click",event=>{
  event.preventDefault();
  ztNavigateAfterTab("zk-launch-listen","/quran-listen/?from=zad");
});
document.getElementById("zk-launch-zad")?.addEventListener("click",event=>{event.preventDefault();zkHideLaunch();boot()});
document.getElementById("zk-launch-prayer")?.addEventListener("click",()=>{
  if(!zkLaunchVisible())zkShowLaunch();
  ztSetView("prayer");zkArmRootGuard();
});
window.addEventListener("hashchange",()=>{
  const incoming=hashCode();
  if(incoming){
    const known=!!localStorage.getItem("zad:viewer:"+incoming);
    activeKhatmahSet(incoming,known);zkReplaceHash("");zkHideLaunch();boot();return;
  }
  if(!zkLaunchVisible())boot();
});
window.addEventListener("resize",zkFitLaunch,{passive:true});
window.visualViewport?.addEventListener("resize",zkFitLaunch,{passive:true});
window.visualViewport?.addEventListener("scroll",zkFitLaunch,{passive:true});
window.addEventListener("online",outboxWake);
/* رمز الدخول يُقرأ ويُحذف من العنوان قبل أي شيء، ثم تنتظره الختمة عند الإقلاع. */
/* الدخول بلا خطوات يسبق فتح الختمة (ست ثوانٍ على الأكثر)، فتظهر بعضوية صاحبها لا للزائر. */
const zkQuiet=quietAccount(takeLoginToken());
initKhatmahJoin();
initBindings();
const zkIncomingKhatmah=zkCaptureIncomingKhatmah();
const zkSection=new URLSearchParams(location.search).get("section");
/* العنوان يتبع الشاشة الظاهرة («?section=khatmahs» أو «prayer»، ولا شيء للرئيسية)،
   فيعيد التحديث فتح الشاشة نفسها، لا ما فُتح به التطبيق أول مرة. */
function zkSyncSection(){
  zkCountSurface();
  const onKhatmahs=!zkLaunchVisible();
  const section=onKhatmahs?"khatmahs":ztView==="prayer"?"prayer":"";
  try{
    const url=new URL(location.href);
    /* رمز الختمة (#ABCD) يضعه boot() في العنوان؛ وهو يفتح الختمة عند التحميل.
       فإذا ظهرت الرئيسية أو المواقيت يُزال، وإلا أعاد التحديث فتح الختمة. */
    const hash=onKhatmahs?url.hash:"";
    if((url.searchParams.get("section")||"")===section&&url.hash===hash)return;
    if(section)url.searchParams.set("section",section);else url.searchParams.delete("section");
    url.hash=hash;
    history.replaceState(history.state,"",url.href);
  }catch(_){}
}
/* إحصاءات الاستعمال: القسم الظاهر الآن (src/shared/usage.mjs يعدّه إن بقي ظاهرًا). */
function zkCountSurface(){
  if(typeof zaIsOpen==="function"&&zaIsOpen())zuSurface("adhkar");
  else if(!zkLaunchVisible())zuSurface("khatmahs");
  else zuSurface(ztView==="prayer"?"prayer":"home");
}
if(zkIncomingKhatmah||zkSection==="khatmahs"){
  zkHideLaunch();
  appState.screen="boot"; render();
  Promise.race([zkQuiet,new Promise(r=>setTimeout(r,6000))]).finally(boot);
}
else{zkShowLaunch();if(zkSection==="prayer")ztSetView("prayer")}
installPress();
initMyAccount();
initInbox();
initAccountSync();
zkArmRootGuard();
/* «تعليمات» من قائمة صفحات الدليل تفتح الرئيسية بـ?help: تُعرض التعليمات ويُحذف المعامل. */
(function zkOpenHelpFromLink(){
  try{
    const url=new URL(location.href);
    if(!url.searchParams.has("help"))return;
    url.searchParams.delete("help");
    history.replaceState(history.state,"",url.href);
  }catch(_){return}
  document.body.classList.add("zk-launch-prayer");helpDialog();
})();

/* PWA shell + offline Quran/Tafsir library. The index checks status only;
   opening the Quran reader is the opt-in that starts a missing full download. */
const ZK_OFFLINE_LIBRARY_KEY="zad:offline-library-v1";
function zkRememberOfflineLibrary(ready){
  try{
    if(ready)localStorage.setItem(ZK_OFFLINE_LIBRARY_KEY,"1");
    else localStorage.removeItem(ZK_OFFLINE_LIBRARY_KEY);
    localStorage.removeItem("zad:quran-offline-v1");
  }catch(_){ }
}
function zkPaintOfflineStatus(ready){
  if(!zkOfflineStatus)return;
  zkOfflineStatus.classList.toggle("ready",!!ready);
  const label=zkOfflineStatus.querySelector("span:last-child");
  if(label)label.textContent="";
}
if("serviceWorker" in navigator){
  navigator.serviceWorker.addEventListener("message",event=>{
    const data=event.data||{};
    if(data.type==="OFFLINE_LIBRARY_READY"){
      zkRememberOfflineLibrary(true);zkPaintOfflineStatus(true);
    }else if(data.type==="OFFLINE_LIBRARY_INCOMPLETE"){
      zkRememberOfflineLibrary(false);zkPaintOfflineStatus(false);
    }
  });
  const zkPrepareServiceWorker=()=>navigator.serviceWorker.register("sw.js",{updateViaCache:"none"})
    .then(reg=>Promise.allSettled([reg.update(),navigator.serviceWorker.ready]))
    .then(()=>navigator.serviceWorker.ready)
    .then(reg=>{
      const worker=reg.active||reg.waiting||reg.installing;
      worker?.postMessage({type:"CHECK_OFFLINE_LIBRARY"});
      if(navigator.onLine)worker?.postMessage({type:"ENSURE_OFFLINE_SHELL"});
      return reg;
    }).catch(()=>null);
  zkPrepareServiceWorker();
  window.addEventListener("online",zkPrepareServiceWorker);
  navigator.serviceWorker.addEventListener("controllerchange",()=>navigator.serviceWorker.ready.then(reg=>(reg.active||reg.waiting||reg.installing)?.postMessage({type:"CHECK_OFFLINE_LIBRARY"})).catch(()=>{}));
}
let outboxTimer=setInterval(flushOutbox,30000);
zLoop();
let syncBusy=false;
async function syncState(){
  if(syncBusy) return;
  if(appState.screen!=="main") return;
  if(appState.selected!==null || document.getElementById("layer").innerHTML) return;
  syncBusy=true;
  lastSyncAt=Date.now();
  const before=JSON.stringify(appState.state);
  try{
    const loaded=await refresh(true);
    if(loaded&&JSON.stringify(appState.state)!==before) render();
  }finally{ syncBusy=false; }
}
/* السؤال الدوري احتياط للتحديث الفوري (live-sync.mjs): كل ١٥ ثانية إن لم يكن الاتصال
   الفوري قائمًا، وكل دقيقة إن كان. */
let lastSyncAt=0;
let syncTimer=setInterval(()=>{
  if(zlHealthy()&&Date.now()-lastSyncAt<60000)return;
  syncState();
},15000);
