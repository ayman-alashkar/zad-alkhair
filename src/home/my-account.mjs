/* «حسابي»: شاشة الحساب العام من قائمة «المزيد». الدخول بتيليغرام، والاسم والكنية،
   والخروج والحذف. الحساب للمزامنة فقط؛ كل شيء يعمل دونه.
   الدخول بتيليغرام: طلب من القاعدة، ثم تأكيد
   بزر في البوت، ثم سؤال القاعدة حتى يصل التأكيد. الطلب المعلّق يُحفظ ليُستأنف إن
   أعاد المتصفح تحميل الصفحة عند العودة من تيليغرام. */
import { BOT_USERNAME, GOOGLE_CLIENT_ID } from "./config.mjs";
import { TG_ICON, appConfirm, toast } from "./ui.mjs";
import { rpc } from "./api.mjs";
import { deviceId } from "./identity.mjs";
import { esc } from "./format.mjs";
import { zkArmRootGuard } from "./bootstrap-hooks.mjs";
import { PHONE_CODES, guessCountry, joinPhone, splitPhone } from "./phone-codes.mjs";
import { GONE_EVENT, accountClear, SB_URL, accountDelete, accountRpc, accountSave, accountSession, TELEGRAM_PROVIDER_ID, accountLink, accountSignInWithGoogle, accountSignInWithTelegram, accountSignOut, accountToken, accountUnlink, accountUser } from "../shared/account-session.mjs";
import { accountSyncForget, accountSyncNow, accountSyncReset } from "../shared/account-sync.mjs";
import { holdBusy, pressFx } from "../shared/press.mjs";
import { pushAvailable, pushDisableHere, pushEnable, pushEnvironment, pushSubscribedHere, pushSync, pushTest } from "../shared/push.mjs";

const PENDING_KEY="zad:account-tg";
const PENDING_MS=15*60*1000;
let pollTimer=null,wake=null;

const ICONS={
  edit:`<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>`,
  out:`<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M10 16l-4-4 4-4M6 12h10"/>`,
  outAll:`<rect x="3" y="4" width="13" height="10" rx="2"/><path d="M8 18h3M17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1V9"/>`,
  trash:`<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>`,
  bell:`<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>`
};
const GOOGLE_ICON='<svg class="tgicon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3zM12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22zM6.4 14a6 6 0 0 1 0-3.9V7.5H3.1a10 10 0 0 0 0 9zM12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.5L6.4 10C7.2 7.8 9.4 6 12 6z"/></svg>';
const GOOGLE_G='<svg class="tgicon" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.5 28.6A14.6 14.6 0 0 1 9.5 24c0-1.6.3-3.2.8-4.6l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.2 0-11.5-4.2-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>';
const CHEV=`<svg class="zc-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg>`;
const row=(id,icon,label,cls="")=>`<button class="zc-row${cls?" "+cls:""}" id="${id}" type="button">
  <svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon]}</svg><span>${label}</span>${cls?"":CHEV}</button>`;

const tgUrl=nonce=>`https://t.me/${BOT_USERNAME}?start=acct_${nonce}`;
function pendingGet(){
  try{
    const p=JSON.parse(localStorage.getItem(PENDING_KEY)||"null");
    if(p&&/^[0-9a-f]{32}$/.test(p.nonce)&&Date.now()-p.at<PENDING_MS) return p;
  }catch(_){ }
  pendingClear();
  return null;
}
function pendingClear(){ try{ localStorage.removeItem(PENDING_KEY); }catch(_){ } }
function stopPolling(){
  clearInterval(pollTimer); pollTimer=null;
  if(wake){
    document.removeEventListener("visibilitychange",wake);
    window.removeEventListener("pageshow",wake);
    window.removeEventListener("focus",wake);
    wake=null;
  }
}

/* ── الطريق إلى الختمة (khatmah-join.mjs) ──
   الانضمام والإنشاء يستعملان هذه الشاشة لخطواتهما الناقصة (الدخول، والبيانات، وطريقة وصول
   التذكير). حين تكتمل خطوة يُسأل readyHook: إن كان للختمة ما تكمله أخذت الشاشة منه، وإلا ظهرت
   «حسابي» كالعادة. وإغلاق الشاشة بيد المستخدم يلغي ما كان يريده (closeHook). */
let readyHook=()=>false,closeHook=()=>{},pendingHook=()=>false;
export function onAccountReady(fn){ readyHook=fn; }
export function onAccountClose(fn){ closeHook=fn; }
export function onAccountPending(fn){ pendingHook=fn; }
/* خطوة ناقصة بعنوان ما يريده المستخدم وسببه: signin أو profile أو channel. */
export function accountStep(kind,ctx){
  if(kind==="signin"){ const p=pendingGet(); return p?waitForTelegram(p):showSignedOut(ctx); }
  if(kind==="profile") return editProfile(accountSession(),true);
  return showChannelGate(ctx);
}

/* ── الشاشة ── */
const screen=()=>document.getElementById("zc-screen");
export function zcIsOpen(){ const s=screen(); return !!(s&&!s.hidden); }
function show(title,html){
  const s=screen();
  if(!s) return;
  document.getElementById("zc-title").textContent=title;
  document.getElementById("zc-body").innerHTML=html;
  if(s.hidden){ s.hidden=false; document.body.classList.add("zc-open"); zkArmRootGuard(); }
}
/* ── الأزرار: أثر الضغطة وحالة الانتظار من src/shared/press.mjs، كبقية التطبيق. ── */
export function zcClose(){
  const s=screen();
  if(!s||s.hidden) return false;
  stopPolling();
  s.hidden=true;
  document.body.classList.remove("zc-open");
  remindersOpen=false;
  closeHook();
  return true;
}
const on=(id,fn)=>{ const el=document.getElementById(id); if(el) el.onclick=fn; };

/* بعد الدخول: الجلسة، ثم الملف من القاعدة، ثم أول مزامنة على هذا الجهاز (ما عليه يُدمج مع
   ما في الحساب). */
async function signedIn(tokens){
  accountSave(tokens,null);
  let me=null;
  try{ me=await accountRpc("account_me"); }catch(_){ }
  const s=accountSave(null,me);
  syncMenu();
  accountSyncReset();
  accountSyncNow();
  accountChanged();
  syncDevice();
  return s;
}

export function openMyAccount(){
  const s=accountSession();
  if(s) return showAccount(s);
  const p=pendingGet();
  if(p) return waitForTelegram(p);
  showSignedOut();
}

function showSignedOut(ctx=null){
  show(ctx?ctx.title:"حسابي",`<div class="zc-hero">
      <span class="zc-mark" aria-hidden="true"><img src="icons/zad-mark-reverse.svg" alt="" width="60" height="60"></span>
      <h3 class="zc-name">${ctx?"ادخل بحسابك":"حسابك في زاد الخير"}</h3>
      <p class="zc-sub">${ctx?esc(ctx.reason):"قراءتك وعلاماتك وتفضيلاتك معك على كل أجهزتك"}</p>
    </div>
    <button class="zc-tg" id="zc-tg" type="button">${TG_ICON}<span>ادخل عبر تيليغرام</span></button>
    <div class="zc-google-wrap">
      <span class="zc-google-face" aria-hidden="true">${GOOGLE_G}<span>ادخل بحساب Google</span></span>
      <div class="zc-google" id="zc-google" aria-label="ادخل بحساب Google"></div>
    </div>
    <p class="zc-note">${ctx?"حساب واحد لكل ختماتك وتذكيراتك، تجده على كل أجهزتك.":"زاد الخير مجاني ودون إعلانات، وكل ميزاته تعمل دون حساب إلا الختمات الجماعية.<br>والحساب يتيح لك المشاركة في الختمات الجماعية وإنشاءها وإدارتها، ويحفظ علاماتك وتظليلاتك وتعليقاتك وإعدادات المواقيت، فتجدها على كل أجهزتك ولا تُمحى إن غيّرت جهازك."}</p>`);
  on("zc-tg",e=>startTelegram(false,e.currentTarget));
  mountGoogle();
}

/* ── Google: زر Google الرسمي (Google Identity Services) يعطي رمز هوية في نافذة فوق الصفحة،
   فيعطيه المتصفح Supabase Auth. nonce عشوائي: بصمته لـGoogle، وأصله لـSupabase. ── */
let gisLoading=null;
/* وقت آخر نشاط لنافذة Google (الضغط على زرها، أو مغادرة الصفحة إليها، أو العودة بالنتيجة). */
let googleAt=0;
export const zcBusy=()=>Date.now()-googleAt<8000;
function watchGoogle(){
  const mark=()=>{ if(document.getElementById("zc-google")) googleAt=Date.now(); };
  /* الضغط داخل إطار زر Google ينقل التركيز إليه، فتفقد النافذة التركيز. */
  window.addEventListener("blur",()=>{
    if(!(document.activeElement&&document.activeElement.closest&&document.activeElement.closest("#zc-google"))) return;
    googleAt=Date.now();
    /* أثر الضغطة: الضغطة تقع في إطار Google فلا يراها الزر نفسه، فيُعرف بانتقال التركيز إليه. */
    const face=document.activeElement.closest(".zc-google-wrap")?.querySelector(".zc-google-face");
    if(face) pressFx(face);
  });
  document.addEventListener("visibilitychange",()=>{ if(document.visibilityState==="hidden"&&zcIsOpen()) mark(); });
}
function loadGis(){
  if(window.google&&window.google.accounts&&window.google.accounts.id) return Promise.resolve();
  if(!gisLoading) gisLoading=new Promise((resolve,reject)=>{
    const script=document.createElement("script");
    script.src="https://accounts.google.com/gsi/client";script.async=true;
    script.onload=()=>resolve();script.onerror=()=>{gisLoading=null;reject(new Error("gis"));};
    document.head.appendChild(script);
  });
  return gisLoading;
}
async function mountGoogle(link=false){
  const host=document.getElementById("zc-google");
  if(!host) return;
  const raw=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("");
  const hashed=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw))),b=>b.toString(16).padStart(2,"0")).join("");
  try{ await loadGis(); }catch(_){ host.parentElement.hidden=true; return; }
  if(!document.body.contains(host)) return;
  const id=window.google.accounts.id;
  id.initialize({client_id:GOOGLE_CLIENT_ID,nonce:hashed,ux_mode:"popup",use_fedcm_for_button:true,
    callback:response=>(link?linkGoogle:finishGoogle)(response.credential,raw)});
  /* زر Google الرسمي يُرسم بأبعاده هو (أقصى عرضه ٤٠٠ وارتفاعه ٤٤)؛ فيُمدّ شفافًا فوق زر بشكل
     زر تيليغرام وحجمه، فتقع الضغطة عليه هو. */
  const wrap=host.parentElement;
  id.renderButton(host,{type:"standard",theme:"outline",size:"large",shape:"pill",text:"signin_with",locale:"ar",
    width:Math.min(400,Math.round(wrap.clientWidth||320))});
  /* زر Google لا يصغر عن نحو ٢٠٠ بكسل، فيُصغَّر ليطابق الزر الذي تحته، ويُعاد كلما تغيّر حجمه
     (إطاره يُحمَّل متأخرًا أحيانًا). */
  const fit=()=>{
    const frame=host.firstElementChild;
    if(!frame||!document.body.contains(wrap)) return;
    const w=frame.offsetWidth||1,h=frame.offsetHeight||1;
    host.style.transform=`scale(${wrap.clientWidth/w},${wrap.clientHeight/h})`;
  };
  if(window.ResizeObserver){
    const ro=new ResizeObserver(()=>{ if(!document.body.contains(wrap)) return ro.disconnect(); fit(); });
    ro.observe(wrap);
    new MutationObserver((_,mo)=>{ const f=host.firstElementChild; if(f){ ro.observe(f); fit(); mo.disconnect(); } }).observe(host,{childList:true});
    if(host.firstElementChild) ro.observe(host.firstElementChild);
  }
  fit();setTimeout(fit,300);setTimeout(fit,1200);
}
async function finishGoogle(credential,nonce){
  googleAt=Date.now();
  let tokens;
  try{ tokens=await accountSignInWithGoogle(credential,nonce); }
  catch(_){ return toast("تعذّر الدخول الآن، حاول بعد قليل"); }
  const s=await signedIn(tokens);
  /* حساب جديد: الاسم والكنية من Google (الميلاد والجنس والهاتف لا تعطيها Google دون مراجعة خاصة). */
  if(!s.complete&&!s.first){
    const meta=(tokens.user&&tokens.user.user_metadata)||{};
    const parts=String(meta.full_name||meta.name||"").trim().split(/\s+/);
    accountSave(null,{first_name:meta.given_name||parts[0]||"",family_name:meta.family_name||parts.slice(1).join(" "),providers:s.providers,complete:false});
  }
  /* العودة من نافذة Google تترك الصفحة على الهاتف فارغة أحيانًا حتى تُحدَّث، فتُحدَّث هي: الجلسة
     محفوظة، و?account يفتح «حسابي» بعد التحميل (نموذج البيانات إن كان الحساب جديدًا). */
  try{ sessionStorage.setItem("zad:account-welcome","1"); }catch(_){ }
  location.replace(location.pathname+"?account"+location.hash);
}

async function startTelegram(link=false,button=null){
  /* النافذة تُفتح داخل الضغطة نفسها، وإلا منعها المتصفح. */
  const w=window.open("about:blank","_blank");
  if(w) w.opener=null;
  const done=holdBusy(button);
  let nonce=null;
  try{ nonce=await rpc("account_tg_start",{p_device:deviceId()}); }catch(_){ }
  done();
  if(typeof nonce!=="string"||!/^[0-9a-f]{32}$/.test(nonce)){
    if(w) w.close();
    return toast("تعذّر الآن، حاول بعد قليل");
  }
  const p={nonce,at:Date.now(),link:link===true};
  try{ localStorage.setItem(PENDING_KEY,JSON.stringify(p)); }catch(_){ }
  if(w) w.location.replace(tgUrl(nonce));
  waitForTelegram(p);
}

function waitForTelegram(p){
  stopPolling();
  show("حسابي",`<div class="zc-hero">
      <span class="zc-icon">${TG_ICON}</span>
      <h3 class="zc-name">أكمل في تيليغرام</h3>
      <p class="zc-sub">اضغط «ابدأ» ثم «نعم، أدخلني»، وارجع إلى هنا</p>
    </div>
    <a class="zc-tg" id="zc-open" href="${tgUrl(p.nonce)}" target="_blank" rel="noopener">${TG_ICON}<span>افتح تيليغرام</span></a>
    <button class="zc-cancel" id="zc-cancel" type="button">إلغاء</button>`);
  on("zc-cancel",()=>{ stopPolling(); pendingClear(); if(readyHook()) return; if(p.link&&accountSession()) showAccount(accountSession()); else showSignedOut(); });
  let checking=false;
  const check=async()=>{
    if(checking) return;
    checking=true;
    try{
      let r=null;
      try{
        const res=await fetch(SB_URL+"/functions/v1/telegram-idp/claim",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({nonce:p.nonce,device:deviceId()})});
        r=await res.json();
      }catch(_){ return; }
      if(r&&r.pending){
        if(Date.now()-p.at>PENDING_MS){ stopPolling(); pendingClear(); showSignedOut(); toast("انتهت مدة الطلب، حاول من جديد"); }
        return;
      }
      stopPolling();
      pendingClear();
      if(!r||!r.ok||!r.id_token){ if(p.link&&accountSession()) showAccount(accountSession()); else showSignedOut(); return toast("انتهت مدة الطلب، حاول من جديد"); }
      if(p.link&&accountSession()) await linkTelegram(r); else await finish(r);
    }finally{ checking=false; }
  };
  wake=()=>{ if(document.visibilityState==="visible") check(); };
  document.addEventListener("visibilitychange",wake);
  window.addEventListener("pageshow",wake);
  window.addEventListener("focus",wake);
  pollTimer=setInterval(check,2500);
  check();
}

/* دخول بلا شاشة برمز هوية تيليغرام أصدره الخادم (الانتقال من النظام القديم، أو زر رسالة البوت). */
export async function accountQuietSignIn(idToken){
  return signedIn(await accountSignInWithTelegram(idToken));
}

/* تغيّر صاحب الحساب على هذا الجهاز (دخل، أو ربط تيليغرام فالتحق بعضوياته القديمة، أو خرج):
   يُعلَن حدثًا، فتتحدّث «ختماتي» والختمة المفتوحة وبطاقة «اليوم» دون أن تعرفها هذه الوحدة. */
export const ACCOUNT_EVENT="zad:account-changed";
const accountChanged=()=>{ try{ window.dispatchEvent(new Event(ACCOUNT_EVENT)); }catch(_){ } };

/* رمز تيليغرام ← جلسة Supabase ← الملف. حساب جديد (لا ملف) يُسأل بياناته، والاسم مقترح من تيليغرام. */
async function finish(r){
  let tokens;
  try{ tokens=await accountSignInWithTelegram(r.id_token); }
  catch(_){ showSignedOut(); return toast("تعذّر الدخول الآن، حاول بعد قليل"); }
  const s=await signedIn(tokens);
  /* دخل ليكمل أمرًا في ختمة: هي تقرّر ما يلزمه بعد الدخول (البيانات لا تُطلب لمجرد إيجاد عضويته). */
  if(readyHook()) return toast("أهلًا بك");
  if(!s.complete) return editProfile({...s,first:s.first||r.first||"",family:s.family||r.last||""},true);
  toast("أهلًا بك");
  showAccount(s);
}

/* ── ربط طريقة دخول ثانية: تيليغرام وGoogle في حساب واحد، فيُدخل بأيهما. ── */
function linkError(e){
  return toast(e&&/identity.*(exists|already)|already.*linked|identity_already_exists/i.test(e.code||e.message||"")
    ?"هذا الحساب مرتبط بحساب آخر في زاد الخير":"تعذّر الربط الآن، حاول بعد قليل");
}
async function linkTelegram(r){
  try{ await accountLink(TELEGRAM_PROVIDER_ID,r.id_token); }
  catch(e){ showAccount(accountSession()); return linkError(e); }
  accountChanged();
  let me=null;
  try{ me=await accountRpc("account_me"); }catch(_){ }
  const s=accountSave(null,me);
  toast("رُبط تيليغرام بحسابك");
  if(readyHook()) return;
  showAccount(s);
}
async function linkGoogle(credential,nonce){
  googleAt=Date.now();
  try{ await accountLink("google",credential,nonce); }
  catch(e){ return linkError(e); }
  /* كما بعد الدخول بـGoogle: تُحدَّث الصفحة وتُفتح «حسابي». */
  try{ sessionStorage.setItem("zad:account-welcome","linked-google"); }catch(_){ }
  location.replace(location.pathname+"?account"+location.hash);
}

/* بيانات الحساب: الاسم والكنية والميلاد والجنس والجنسية والهاتف، كلها إلزامية، والزر لا يعمل حتى تُملأ. */
const today=()=>new Date().toISOString().slice(0,10);
function profileForm(v,submit){
  const [iso,local]=splitPhone(v.phone,guessCountry());
  const options=PHONE_CODES.map(([c,name,code])=>`<option value="${c}"${c===iso?" selected":""}>${name} ‎+${code}</option>`).join("");
  /* الجنسية: الدولة نفسها التي يُقدَّر منها رمز الهاتف، ما لم تُختر من قبل. */
  const nat=v.nationality||"";
  const nations=[...PHONE_CODES].filter((c,i,a)=>a.findIndex(x=>x[0]===c[0])===i)
    .map(([c,name])=>`<option value="${c}"${c===nat?" selected":""}>${name}</option>`).join("");
  const sex=(val,label)=>`<label class="zc-seg-opt"><input type="radio" name="zc-gender" value="${val}"${v.gender===val?" checked":""}><span>${label}</span></label>`;
  return `<form class="zc-form" id="zc-form" novalidate>
      <label>الاسم<input id="zc-first" maxlength="40" autocomplete="given-name" required value="${esc(v.first||"")}"></label>
      <label>الكنية<input id="zc-family" maxlength="40" autocomplete="family-name" required value="${esc(v.family||"")}"></label>
      <label>تاريخ الميلاد<input id="zc-birth" type="date" min="1900-01-01" max="${today()}" autocomplete="bday" required value="${esc(v.birth||"")}"></label>
      <div class="zc-field"><span>الجنس</span><div class="zc-seg">${sex("m","ذكر")}${sex("f","أنثى")}</div></div>
      <label>الجنسية<select id="zc-nation" class="zc-select" required><option value=""${nat?"":" selected"} disabled>اختر</option>${nations}</select></label>
      <div class="zc-field"><span>رقم الهاتف</span><div class="zc-phone">
        <select id="zc-code" aria-label="رمز الدولة">${options}</select>
        <input id="zc-phone" type="tel" inputmode="tel" autocomplete="tel-national" required value="${esc(local)}"></div></div>
      <div class="zc-privacy">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/><path d="M12 14.5v2"/></svg>
        <div><strong>بياناتك في أمان</strong>
        <p>بياناتك الشخصية محفوظة ومشفّرة، ولا نشاركها مع أي جهة. نستخدمها فقط في الإحصاءات العامة لتحسين زاد الخير، وللتواصل معك بشأن بلاغاتك الفنية.</p></div>
      </div>
      <button class="zt-btn" id="zc-save" type="submit">${submit}</button>
    </form>
    <button class="zc-cancel" id="zc-cancel" type="button">إلغاء</button>`;
}
function bindProfileForm(onSubmit,focus=true){
  const form=document.getElementById("zc-form"),button=document.getElementById("zc-save");
  const el=id=>document.getElementById(id);
  const value=()=>{
    const birth=el("zc-birth").value;
    return {first:el("zc-first").value.trim(),family:el("zc-family").value.trim(),
      birth:birth&&birth>="1900-01-01"&&birth<=today()?birth:"",
      gender:(form.querySelector('input[name="zc-gender"]:checked')||{}).value||"",
      nationality:el("zc-nation").value,
      phone:joinPhone(el("zc-code").value,el("zc-phone").value)};
  };
  const ready=v=>!!(v.first&&v.family&&v.birth&&v.gender&&v.nationality&&v.phone);
  const sync=()=>{ button.disabled=!ready(value()); };
  form.oninput=sync; form.onchange=sync; sync();
  form.onsubmit=async e=>{
    e.preventDefault();
    const v=value();
    if(!ready(v)) return;
    button.disabled=true;
    try{ await onSubmit(v); }finally{ if(document.body.contains(button)) sync(); }
  };
  if(focus) (el("zc-first").value?el("zc-family"):el("zc-first")).focus({preventScroll:true});
}
const PROVIDER_NAMES={"custom:zad-telegram":"Telegram",google:"Google",email:"البريد"};
function showAccount(s){
  if(!s.complete) return editProfile(s,true);
  const chips=(s.providers||[]).map(p=>`<span class="zc-chip">${p==="custom:zad-telegram"?TG_ICON:p==="google"?GOOGLE_ICON:""}${esc(PROVIDER_NAMES[p]||p)}</span>`).join("");
  show("حسابي",`<div class="zc-hero">
      <span class="zc-mark" aria-hidden="true"><img src="icons/zad-mark-reverse.svg" alt="" width="60" height="60"></span>
      <h3 class="zc-name" id="zc-name">${esc(s.first)} ${esc(s.family)}</h3>
      ${chips?`<div class="zc-chips">${chips}</div>`:""}
    </div>
    <div class="zc-list">
      ${row("zc-rename","edit","تعديل البيانات")}
      ${row("zc-out","out","الخروج من هذا الجهاز")}
      ${row("zc-out-all","outAll","الخروج من كل الأجهزة")}
    </div>
    <div class="zc-methods" id="zc-notify" hidden></div>
    ${signInMethods(s)}
    <div class="zc-list">${row("zc-delete","trash","حذف الحساب","danger")}</div>`);
  on("zc-link-tg",e=>startTelegram(true,e.currentTarget));
  document.querySelectorAll("[data-unlink]").forEach(b=>b.onclick=()=>unlinkMethod(s,b.dataset.unlink,b));
  fillIdentities();
  fillReminders();
  syncDevice();
  if(document.getElementById("zc-google")) mountGoogle(true);
  on("zc-rename",()=>editProfile(s));
  on("zc-out",()=>signOut(s,false));
  on("zc-out-all",()=>signOut(s,true));
  on("zc-delete",()=>deleteAccount(s));
  refreshAccount(s);
}
/* «طرق الدخول»: Telegram وGoogle بشكل قائمة الإعدادات، وتحت كل منهما الحساب المربوط (المعرّف أو
   البريد). المربوطة عليها علامة ✓، وحين تكون الاثنتان مربوطتين يظهر «فك الربط» (لا تُفك الوحيدة).
   وغير المربوطة زر «ربط» صغير (لـGoogle زرها الرسمي ممدود فوقه شفافًا، كما في شاشة الدخول). */
const CHECK='<span class="zc-check" aria-label="مربوط"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6.5 12.5 3.6 3.6 7.4-8.2"/></svg></span>';
function signInMethods(s){
  const has=p=>(s.providers||[]).includes(p);
  const both=has(TELEGRAM_PROVIDER_ID)&&has("google");
  const end=(p,link)=>has(p)?`${both?`<button class="zc-unlink" type="button" data-unlink="${p}">فك الربط</button>`:""}${CHECK}`:link;
  const tgLink='<button class="zc-pill" id="zc-link-tg" type="button">ربط</button>';
  const googleLink=`<span class="zc-google-wrap zc-pill-wrap">
      <span class="zc-google-face zc-pill" aria-hidden="true">ربط</span>
      <span class="zc-google" id="zc-google" aria-label="ربط Google بحسابك"></span></span>`;
  const line=(p,icon,cls,name,link)=>`<div class="zc-method"><span class="zc-method-icon${cls}">${icon}</span>
      <span class="zc-method-text"><b>${name}</b><small data-sub="${p}"></small></span>${end(p,link)}</div>`;
  return `<div class="zc-methods">
    <p class="zc-section">طرق الدخول</p>
    <div class="zc-list">
      ${line(TELEGRAM_PROVIDER_ID,TG_ICON," tg","Telegram",tgLink)}
      ${line("google",GOOGLE_G,"","Google",googleLink)}
    </div></div>`;
}
/* «التذكيرات»: سؤال واحد، أين يصل التذكير (تيليغرام أو إشعارات التطبيق)، وتحته سطر صغير لما يلزم
   الخيار المختار: تفعيل إشعارات هذا الجهاز، أو إشعار تجريبي له، أو سبب التعذّر. القسم كله مخفي
   حتى تُضبط مفاتيح الإشعارات في الخادم. */
const DEVICE_NOTES={
  "in-app":"افتح زاد الخير في المتصفح لتفعيل الإشعارات، فهذا المتصفح الداخلي لا يدعمها.",
  "ios-browser":"على الآيفون تصل الإشعارات بعد تثبيت زاد الخير: زر المشاركة، ثم «إضافة إلى الشاشة الرئيسية».",
  unsupported:"هذا المتصفح لا يدعم الإشعارات.",
  denied:"الإشعارات ممنوعة في هذا المتصفح. اسمح بها من إعدادات الموقع، ثم ارجع إلى هنا."
};
/* «التذكيرات»: سؤال واحد، أين يصل التذكير، وتحته سطر صغير لما يلزم الخيار المختار.
   - المختار هو ما سيُستعمل فعلًا: اختيار صاحبه الصريح، أو تيليغرام إن ربطه، أو إشعارات التطبيق
     إن فعّلها على جهاز. ومن لم يختر ولا قناة له لا يجد شيئًا مختارًا.
   - تيليغرام لا يُختار قبل أن يُربط بالحساب.
   - من لا ختمة له: القسم مطوي في سطر السؤال، يفتحه ويطويه بضغطة. وما يختاره يُحفظ تفضيلًا يُستعمل
     حين ينضم إلى ختمة، فيظهر بلون هادئ لا بلون المفعّل، ويصير مفعّلًا حين تكون له ختمة. */
let remindersOpen=false;
async function fillReminders(){
  const box=document.getElementById("zc-notify");
  if(!box||!await pushAvailable()) return;
  let ch=null,mine=null;
  try{ [ch,mine]=await Promise.all([accountRpc("my_channel"),accountRpc("khatmah_mine").catch(()=>null)]); }catch(_){ }
  if(!ch||!document.body.contains(box)) return;
  const idle=Array.isArray(mine)&&!mine.length;
  const head=`<button class="zc-via-head" id="zc-n-toggle" type="button" aria-expanded="${remindersOpen}">
      <svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.bell}</svg><span>أين تفضّل أن يصلك التذكير؟</span>${CHEV}</button>`;
  if(idle&&!remindersOpen){
    box.innerHTML=`<p class="zc-section">التذكيرات</p><div class="zc-list">${head}</div>`;
    box.hidden=false;
    on("zc-n-toggle",()=>{ remindersOpen=true; fillReminders(); });
    return;
  }
  const env=pushEnvironment();
  const here=await pushSubscribedHere();
  const tg=!!ch.telegram;
  const sel=ch.notify_via==="push"?"push":tg?"auto":ch.channel==="push"?"push":"";
  const lines=[];
  if(idle) lines.push("حين تنضم إلى ختمة، يصلك تذكير بجزئك بالطريقة التي تختارها هنا.");
  if(sel==="push"){
    if(here) lines.push('<button class="zc-n-link" id="zc-n-test" type="button">أرسل إشعارًا تجريبيًا لهذا الجهاز</button>');
    else if(env==="ask"||env==="granted") lines.push('<button class="zc-n-link" id="zc-n-on" type="button">فعّل إشعارات التطبيق على هذا الجهاز</button>');
    else lines.push(esc(DEVICE_NOTES[env]||"")+(env==="ios-browser"?' <a href="/install/">طريقة التثبيت</a>':""));
  }
  if(!tg) lines.push("لتختار تيليغرام، اربطه بحسابك أولًا من «طرق الدخول» أدناه.");
  const opt=(val,label,disabled=false)=>`<label class="zc-seg-opt${disabled?" is-off":""}"><input type="radio" name="zc-via" value="${val}"${sel===val?" checked":""}${disabled?" disabled":""}><span>${label}</span></label>`;
  box.innerHTML=`<p class="zc-section">التذكيرات</p>
    <div class="zc-list"><div class="zc-method zc-via${idle?" is-idle":""}">
      ${idle?head:'<span class="zc-method-text"><b>أين تفضّل أن يصلك التذكير؟</b></span>'}
      <div class="zc-seg">${opt("auto","تيليغرام",!tg)}${opt("push","إشعارات التطبيق")}</div>
      ${lines.map(l=>`<small class="zc-n-line">${l}</small>`).join("")}
    </div></div>`;
  box.hidden=false;
  on("zc-n-toggle",()=>{ remindersOpen=false; fillReminders(); });
  on("zc-n-on",e=>enableHere(e.currentTarget));
  on("zc-n-test",e=>sendTest(e.currentTarget));
  box.querySelectorAll('input[name="zc-via"]').forEach(input=>input.onchange=async()=>{
    let ok=false;
    try{ ok=await accountRpc("account_notify_via",{p_via:input.value}); }catch(_){ }
    if(!ok) toast("تعذّر الحفظ الآن");
    fillReminders();
  });
}
/* ── طريقة وصول التذكير، قبل الانضمام إلى ختمة أو إنشائها ──
   خياران بحسب الجهاز: إشعارات التطبيق، وتيليغرام (يُربط بالحساب نفسه فيصير قناته في كل ختماته).
   الأسهل على الجهاز أولًا: على أندرويد والحاسب الإشعارات بضغطة، وعلى الآيفون في المتصفح أو في
   متصفح داخلي تيليغرام، لأن الإشعارات تحتاج هناك إلى تثبيت التطبيق أو فتح المتصفح. وإذن
   الإشعارات لا يُطلب إلا بضغطة هذا الزر. */
const GATE_NOTES={
  "in-app":"لتصلك إشعارات التطبيق افتح هذه الصفحة في المتصفح: من زر القائمة اختر «فتح في المتصفح».",
  "ios-browser":"لتصلك إشعارات التطبيق على الآيفون ثبّت زاد الخير أولًا: اضغط زر المشاركة، ثم «إضافة إلى الشاشة الرئيسية»، وافتحه من هناك.",
  unsupported:"هذا المتصفح لا يدعم الإشعارات.",
  denied:"الإشعارات ممنوعة في هذا المتصفح. اسمح بها من إعدادات الموقع، ثم اضغط «أعد المحاولة»."
};
async function showChannelGate(ctx){
  const env=pushEnvironment();
  const push=await pushAvailable();
  const ready=push&&(env==="ask"||env==="granted");
  const tg=`<button class="zc-tg" id="zc-g-tg" type="button">${TG_ICON}<span>${ready?"تيليغرام بدلًا منها":"تيليغرام"}</span></button>`;
  const on1=ready?`<button class="zt-btn zc-g-push" id="zc-g-push" type="button"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.bell}</svg><span>فعّل إشعارات التطبيق</span></button>`:"";
  const note=push&&!ready&&GATE_NOTES[env]?`<p class="zc-note zc-g-note">${esc(GATE_NOTES[env])}${env==="denied"?' <button class="zc-n-link" id="zc-g-retry" type="button">أعد المحاولة</button>':""}</p>`:"";
  show(ctx.title,`<div class="zc-hero">
      <span class="zc-icon zc-bell" aria-hidden="true"><svg viewBox="0 0 24 24">${ICONS.bell}</svg></span>
      <h3 class="zc-name">كيف يصلك التذكير؟</h3>
      <p class="zc-sub">${esc(ctx.reason)}</p>
    </div>
    ${on1}${tg}${note}
    <button class="zc-cancel" id="zc-cancel" type="button">إلغاء</button>`);
  on("zc-cancel",zcClose);
  on("zc-g-tg",e=>startTelegram(true,e.currentTarget));
  on("zc-g-retry",()=>showChannelGate(ctx));
  on("zc-g-push",async e=>{
    const done=holdBusy(e.currentTarget);
    const r=await pushEnable();
    done();
    if(r.ok){
      /* اختارها صريحًا، فتبقى اختياره ولو ربط تيليغرام لاحقًا (لا تتحول التذكيرات إليه دون أن يختار). */
      await accountRpc("account_notify_via",{p_via:"push"}).catch(()=>{});
      toast("فُعّلت إشعارات التطبيق"); if(!readyHook()) showChannelGate(ctx); return;
    }
    if(r.reason==="denied") return showChannelGate(ctx);
    if(r.reason!=="dismissed") toast("تعذّر التفعيل الآن، جرّب تيليغرام");
  });
}

async function enableHere(button){
  const done=holdBusy(button);
  const r=await pushEnable();
  done();
  if(r.ok) toast("فُعّلت إشعارات التطبيق على هذا الجهاز");
  else if(r.reason==="denied") toast("لم يُسمح بالإشعارات");
  else if(r.reason!=="dismissed") toast("تعذّر التفعيل الآن");
  fillReminders();
}
async function sendTest(button){
  const done=holdBusy(button);
  const ok=await pushTest();
  done();
  toast(ok?"أُرسل الإشعار، وسيصل إلى هذا الجهاز بعد لحظات":"تعذّر الإرسال الآن");
}
/* عند فتح التطبيق بحساب مكتمل، وحين يكتمل الحساب أو يدخل صاحبه: يُجدَّد اشتراك هذا الجهاز إن كان
   مفعّلًا، ويُحفظ توقيته لموعد التذكير. ما أُرسل يُذكر لكل حساب وحده: حساب آخر على الجهاز نفسه يُرسل
   توقيته هو، وإلا بقي بلا توقيت فجاءه التذكير بتوقيت دمشق. */
const ZONE_KEY="zad:account-zone";
function syncDevice(){
  const s=accountSession();
  if(!s||!s.complete) return;
  pushSync();
  let zone="";
  try{ zone=Intl.DateTimeFormat().resolvedOptions().timeZone||""; }catch(_){ }
  const key=`${ZONE_KEY}:${s.user_id}`;
  let saved="";
  try{ saved=localStorage.getItem(key)||""; }catch(_){ }
  if(!zone||zone===saved) return;
  accountRpc("account_time_zone",{p_tz:zone}).then(ok=>{
    if(ok) try{ localStorage.setItem(key,zone); }catch(_){ }
  }).catch(()=>{});
}

/* الحساب المربوط بكل طريقة، من هويات Supabase. */
let identities=[];
async function fillIdentities(){
  let user=null;
  try{ user=await accountUser(); }catch(_){ }
  if(!user||!Array.isArray(user.identities)) return;
  identities=user.identities;
  for(const it of identities){
    const d=it.identity_data||{};
    const label=it.provider==="google"?(d.email||user.email||""):d.preferred_username?"@"+d.preferred_username:(d.name||"");
    const el=document.querySelector(`.zc-method small[data-sub="${it.provider}"]`);
    if(el) el.textContent=label;
  }
}
async function unlinkMethod(s,provider,button){
  const it=identities.find(x=>x.provider===provider);
  const name=provider==="google"?"Google":"Telegram";
  const note=provider==="google"?"ستدخل حسابك بعدها بـTelegram وحده.":"ستدخل حسابك بعدها بـGoogle وحده، ولن تصلك تذكيرات الختمات عبر الحساب.";
  if(!it) return toast("تعذّر الآن، حاول بعد قليل");
  if(!await appConfirm(note,{title:`فك ربط ${name}`,ok:"فك الربط"})) return;
  const done=holdBusy(button);
  const ok=await accountUnlink(it.identity_id);
  done();
  if(!ok) return toast("تعذّر فك الربط الآن");
  let me=null;
  try{ me=await accountRpc("account_me"); }catch(_){ }
  showAccount(accountSave(null,me));
  toast(`فُك ربط ${name}`);
}
/* حُذف الحساب من جهاز آخر (account_me يقول gone): يخرج هذا الجهاز منه فورًا، ولا تُطلب بيانات لحساب
   لم يعد موجودًا. */
function accountGone(){
  accountClear(); accountSyncForget(); syncMenu(); accountChanged();
  if(zcIsOpen()) showSignedOut();
  toast("حُذف هذا الحساب، فخرجتَ منه على هذا الجهاز");
}
window.addEventListener(GONE_EVENT,accountGone);

/* الاسم قد يُعدَّل من جهاز آخر، والجلسة قد تُلغى منه: يُسأل الخادم عند كل فتح. */
async function refreshAccount(s){
  let me;
  try{ me=await accountRpc("account_me"); }
  catch(e){
    /* الجلسة أُلغيت من جهاز آخر أو حُذف الحساب: accountRpc نسي الجلسة. */
    if(!accountSession()){ accountSyncForget(); syncMenu(); accountChanged(); if(document.getElementById("zc-out")){ showSignedOut(); toast("خرجت من حسابك على هذا الجهاز"); } }
    return;
  }
  if(!me) return;
  if(me.gone) return accountGone();
  const here=!!document.getElementById("zc-out");
  if(me.first_name!==s.first||me.family_name!==s.family||String(me.providers)!==String(s.providers)
     ||(me.birth_date||"")!==s.birth||(me.gender||"")!==s.gender||(me.nationality||"")!==s.nationality||(me.phone||"")!==s.phone||me.complete!==s.complete){
    const next=accountSave(null,me);
    if(here) showAccount(next);
  }
}

/* تعديل البيانات، أو إكمالها لحساب أُنشئ قبل أن تصير إلزامية (first). */
function editProfile(s,first=false,focus=true){
  show(first?"أكمل بياناتك":"تعديل البيانات",profileForm(s,"حفظ"));
  on("zc-cancel",()=>first?zcClose():showAccount(s));
  bindProfileForm(async v=>{
    let ok=false;
    try{ ok=await accountRpc("account_set_profile",{p_first:v.first,p_family:v.family,p_birth:v.birth,p_gender:v.gender,p_nationality:v.nationality,p_phone:v.phone}); }catch(_){ }
    if(!ok){
      /* قد يكون الحساب حُذف من جهاز آخر: يخرج منه بدل أن يبقى عالقًا في البيانات. */
      let me=null;
      try{ me=await accountRpc("account_me"); }catch(_){ }
      if(me&&me.gone) return accountGone();
      return toast("تعذّر الحفظ الآن");
    }
    const saved=accountSave(null,{first_name:v.first,family_name:v.family,birth_date:v.birth,gender:v.gender,nationality:v.nationality,phone:v.phone,complete:true,providers:s.providers});
    toast("حُفظ");
    syncDevice();
    if(readyHook()) return;
    showAccount(saved);
  },focus);
}

/* بعد الخروج لا يُدخله المتصفح بحساب Google وحده: Chrome يعيد الدخول تلقائيًا لمن دخل قبلًا (FedCM)
   ما لم يُطلب منه غير ذلك. هذا ما توصي به Google عند الخروج (disableAutoSelect). */
function noSilentGoogle(){
  try{ Promise.resolve(navigator.credentials?.preventSilentAccess?.()).catch(()=>{}); }catch(_){ }
  try{ window.google?.accounts?.id?.disableAutoSelect(); }catch(_){ }
}

async function signOut(s,everywhere){
  if(everywhere&&!await appConfirm("ستخرج من حسابك على كل أجهزتك.",{title:"الخروج من كل الأجهزة",ok:"خروج"})) return;
  /* لا تصل هذا الجهاز تذكيرات حساب خرج منه. ثم يخرج ولو تعذّر الاتصال: الجلسة تُنسى هنا. */
  await pushDisableHere();
  /* ما تغيّر على الجهاز يُرفع إلى الحساب أولًا (أربع ثوانٍ على الأكثر)، ثم يُمحى منه. */
  await Promise.race([accountSyncNow(),new Promise(r=>setTimeout(r,4000))]).catch(()=>{});
  await accountSignOut(everywhere);
  noSilentGoogle();
  accountSyncForget(); syncMenu(); accountChanged(); showSignedOut();
  toast("خرجت من حسابك، وعلاماتك وتظليلاتك محفوظة فيه حتى تعود");
}

async function deleteAccount(s){
  /* ما يحدث لمشاركاته يُقال باسم ختماته: تنتهي، ويبقى ما أتمّه باسمه. */
  let titles=[];
  try{ const mine=await accountRpc("khatmah_mine"); titles=(Array.isArray(mine)?mine:[]).filter(k=>!k.organizer).map(k=>k.title); }catch(_){ }
  const where=titles.length===1?`في ختمة «${titles[0]}»`:titles.length===2?`في ختمتَي «${titles[0]}» و«${titles[1]}»`:titles.length?`في ${titles.length} ختمات`:"";
  const note=where?`يُحذف حسابك وما حُفظ فيه نهائيًا، وتنتهي مشاركتك ${where}: تعود الأجزاء التي لم تُتمّها متاحة لغيرك، وتبقى الأجزاء التي أتممت قراءتها مقرونة باسمك.`
    :"يُحذف حسابك وما حُفظ فيه نهائيًا.";
  if(!await appConfirm(note,{title:"حذف الحساب",ok:"حذف",danger:true})) return;
  let ok=false;
  try{ ok=await accountDelete(); }catch(_){ return toast("تعذّر الحذف الآن"); }
  if(ok&&ok.owner){
    const t=ok.owner;
    const which=t.length===1?`ختمة «${t[0]}»`:t.length?`${t.length===2?"ختمتَي":"ختمات"} ${t.map(x=>`«${x}»`).join(" و")}`:"ختمة في زاد الخير";
    return appConfirm(`أنت مشرف ${which}، وإدارتها تحتاج إلى حسابك.

انقل الإشراف إلى مشارك آخر، أو أنهِ الختمة، من «إدارة الختمة». ثم تستطيع حذف حسابك.`,{title:"لا يُحذف حسابك الآن",ok:"حسنًا",cancel:"إغلاق"});
  }
  if(!ok) return toast("تعذّر الحذف الآن");
  await Promise.resolve(pushDisableHere()).catch(()=>{});
  await accountSignOut(false); noSilentGoogle(); accountSyncForget(); syncMenu(); accountChanged(); showSignedOut();
  toast("حُذف الحساب");
}

/* زر «حسابي» في القائمة ظاهر للجميع منذ أن عملت المزامنة. */
function syncMenu(){
  const item=document.getElementById("zt-account");
  if(item) item.hidden=false;
}

export function initMyAccount(){
  syncMenu();
  syncDevice();
  watchGoogle();
  document.getElementById("zt-account")?.addEventListener("click",()=>{
    document.getElementById("zt-menu").hidden=true;
    document.getElementById("zt-menu-btn")?.setAttribute("aria-expanded","false");
    openMyAccount();
  });
  document.getElementById("zc-back")?.addEventListener("click",zcClose);
  /* طلب معلّق من قبل إعادة التحميل يُستأنف. */
  if(pendingGet()&&!accountSession()) openMyAccount();
  /* ?account: بعد الدخول بـGoogle (finishGoogle) تُفتح «حسابي» مباشرة. */
  if(new URLSearchParams(location.search).has("account")){
    history.replaceState(history.state,"",location.pathname+location.hash);
    if(!pendingHook()) openMyAccount();
    let welcome=false;
    try{ welcome=sessionStorage.getItem("zad:account-welcome"); sessionStorage.removeItem("zad:account-welcome"); }catch(_){ }
    if(welcome==="linked-google") toast("رُبط Google بحسابك");
    else if(welcome&&accountSession()&&accountSession().complete) toast("أهلًا بك");
  }
}
