/* «حسابي» في قائمة «المزيد»: الدخول إلى الحساب العام بتيليغرام، والاسم والكنية،
   والخروج والحذف. الحساب للمزامنة فقط؛ كل شيء يعمل دونه.
   الدخول مثل «ادخل عبر تيليغرام» في الختمات (telegram.mjs): طلب من القاعدة، ثم تأكيد
   بزر في البوت، ثم سؤال القاعدة حتى يصل التأكيد. الطلب المعلّق يُحفظ ليُستأنف إن
   أعاد المتصفح تحميل الصفحة عند العودة من تيليغرام. */
import { BOT_USERNAME } from "./config.mjs";
import { TG_ICON, appConfirm, closeLayer, modal, toast } from "./ui.mjs";
import { rpc } from "./api.mjs";
import { deviceId } from "./identity.mjs";
import { storeMemberships } from "./account.mjs";
import { esc } from "./format.mjs";
import { accountClear, accountSave, accountSession, accountVisible } from "../shared/account-session.mjs";

const PENDING_KEY="zad:account-tg";
const PENDING_MS=15*60*1000;
let pollTimer=null,wake=null;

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

/* حفظ الجلسة بعد الدخول، مع الاسم من القاعدة. */
async function signedIn(token){
  let me=null;
  try{ me=await rpc("account_me",{p_token:token}); }catch(_){ }
  accountSave(token,me);
  syncMenu();
}
/* دخول الختمات بتيليغرام يعيد رمز حساب إن كان لصاحبه حساب (finish_tg_login). */
export function adoptAccountToken(token){
  if(typeof token==="string"&&/^[0-9a-f]{64}$/.test(token)&&!accountSession()) signedIn(token);
}

export function openMyAccount(){
  const s=accountSession();
  if(s) return showAccount(s);
  const p=pendingGet();
  if(p) return waitForTelegram(p);
  showSignedOut();
}

function showSignedOut(){
  modal(`<div class="display" style="font-size:1.4rem">حسابي</div>
    <p class="hint" style="margin:.7rem 0 1.1rem;line-height:2">
      ادخل بحسابك فتجد موضع قراءتك وعلاماتك وتظليلاتك وتفضيلاتك على كل أجهزتك، ولا تضيع إن مُسحت بيانات المتصفح.
      وكل شيء يعمل دون حساب كما هو.</p>
    <div class="actions">
      <button class="btn tg-login" id="ac-tg">${TG_ICON}<span>ادخل عبر تيليغرام</span></button>
      <button class="btn quiet" id="ac-close">إغلاق</button></div>`);
  document.getElementById("ac-close").onclick=closeLayer;
  document.getElementById("ac-tg").onclick=startTelegram;
}

async function startTelegram(){
  /* النافذة تُفتح داخل الضغطة نفسها، وإلا منعها المتصفح. */
  const w=window.open("about:blank","_blank");
  if(w) w.opener=null;
  let nonce=null;
  try{ nonce=await rpc("account_tg_start",{p_device:deviceId()}); }catch(_){ }
  if(typeof nonce!=="string"||!/^[0-9a-f]{32}$/.test(nonce)){
    if(w) w.close();
    return toast("تعذّر الآن، حاول بعد قليل");
  }
  const p={nonce,at:Date.now()};
  try{ localStorage.setItem(PENDING_KEY,JSON.stringify(p)); }catch(_){ }
  if(w) w.location.replace(tgUrl(nonce));
  waitForTelegram(p);
}

function waitForTelegram(p){
  stopPolling();
  modal(`<div class="display" style="font-size:1.35rem">أكمل الدخول في تيليغرام</div>
    <p class="hint" style="margin:.7rem 0 1.1rem;line-height:2">
      في محادثة بوت زاد الخير اضغط «ابدأ»، ثم «نعم، أدخلني»، وارجع إلى هنا.</p>
    <div class="actions">
      <a class="btn tg-login" href="${tgUrl(p.nonce)}" target="_blank" rel="noopener">${TG_ICON}<span>افتح تيليغرام</span></a>
      <button class="btn quiet" id="ac-cancel">إلغاء</button></div>`);
  document.getElementById("ac-cancel").onclick=()=>{stopPolling();pendingClear();closeLayer();};
  let checking=false;
  const check=async()=>{
    if(checking) return;
    checking=true;
    try{
      let r=null;
      try{ r=await rpc("account_tg_finish",{p_nonce:p.nonce,p_device:deviceId()}); }catch(_){ return; }
      if(r&&r.pending){
        if(Date.now()-p.at>PENDING_MS){ stopPolling(); pendingClear(); closeLayer(); toast("انتهت مدة الطلب، حاول من جديد"); }
        return;
      }
      stopPolling();
      if(r&&r.need_name) return askName(p,r);
      pendingClear();
      if(!r||!r.ok){ closeLayer(); return toast("انتهت مدة الطلب، حاول من جديد"); }
      await finish(r);
    }finally{ checking=false; }
  };
  wake=()=>{ if(document.visibilityState==="visible") check(); };
  document.addEventListener("visibilitychange",wake);
  window.addEventListener("pageshow",wake);
  window.addEventListener("focus",wake);
  pollTimer=setInterval(check,2500);
  check();
}

async function finish(r){
  storeMemberships(r.memberships);
  await signedIn(r.token);
  showAccount(accountSession());
  toast(r.new?"أُنشئ حسابك":"أهلًا بك");
}

/* حساب جديد: الاسم والكنية، مقترحين من اسمه في تيليغرام. */
function nameFields(first,family){
  return `<div class="field-row" style="margin-top:1rem;margin-bottom:.7rem">
      <label for="ac-first">الاسم</label>
      <input id="ac-first" class="field" maxlength="40" autocomplete="given-name" value="${esc(first||"")}"></div>
    <div class="field-row" style="margin-bottom:1.1rem">
      <label for="ac-family">الكنية</label>
      <input id="ac-family" class="field" maxlength="40" autocomplete="family-name" value="${esc(family||"")}"></div>`;
}
function readName(){
  const first=document.getElementById("ac-first").value.trim();
  const family=document.getElementById("ac-family").value.trim();
  if(!first||!family){ toast("اكتب الاسم والكنية"); return null; }
  return {first,family};
}
function askName(p,r){
  modal(`<div class="display" style="font-size:1.4rem">حساب جديد</div>
    <p class="hint" style="margin:.7rem 0 0;line-height:2">باسمك هذا يُعرف حسابك. الاسم والكنية معًا يقلّلان تشابه الأسماء.</p>
    ${nameFields(r.first,r.family)}
    <div class="actions">
      <button class="btn gold" id="ac-create">أنشئ الحساب</button>
      <button class="btn quiet" id="ac-cancel">إلغاء</button></div>`);
  document.getElementById("ac-cancel").onclick=()=>{pendingClear();closeLayer();};
  const button=document.getElementById("ac-create");
  button.onclick=async()=>{
    const n=readName();
    if(!n) return;
    button.disabled=true;
    let res=null;
    try{ res=await rpc("account_tg_finish",{p_nonce:p.nonce,p_device:deviceId(),p_first:n.first,p_family:n.family}); }
    catch(_){ button.disabled=false; return toast("تعذّر الآن، حاول بعد قليل"); }
    if(res&&res.need_name){ button.disabled=false; return toast("اكتب الاسم والكنية"); }
    pendingClear();
    if(!res||!res.ok){ closeLayer(); return toast("انتهت مدة الطلب، حاول من جديد"); }
    await finish(res);
  };
}

const PROVIDER_NAMES={telegram:"تيليغرام",google:"Google"};
function showAccount(s){
  const via=(s.providers||[]).map(p=>PROVIDER_NAMES[p]||p).join(" و");
  modal(`<div class="display" style="font-size:1.4rem">حسابي</div>
    <p style="margin:.9rem 0 .2rem;font-size:1.15rem"><b>${esc(s.first)} ${esc(s.family)}</b></p>
    ${via?`<p class="hint" style="margin:0 0 1.1rem">تدخل عبر ${esc(via)}</p>`:""}
    <div class="actions">
      <button class="btn quiet" id="ac-rename">عدّل الاسم</button>
      <button class="btn quiet" id="ac-out">اخرج من هذا الجهاز</button>
      <button class="btn quiet" id="ac-out-all">اخرج من كل الأجهزة</button>
      <button class="btn danger" id="ac-delete">احذف الحساب</button>
      <button class="btn quiet" id="ac-close">إغلاق</button></div>`);
  document.getElementById("ac-close").onclick=closeLayer;
  document.getElementById("ac-rename").onclick=()=>rename(s);
  document.getElementById("ac-out").onclick=()=>signOut(s,false);
  document.getElementById("ac-out-all").onclick=()=>signOut(s,true);
  document.getElementById("ac-delete").onclick=()=>deleteAccount(s);
  refreshAccount(s);
}
/* الاسم قد يُعدَّل من جهاز آخر، والجلسة قد تُلغى منه: يُسأل الخادم عند كل فتح. */
async function refreshAccount(s){
  let me;
  try{ me=await rpc("account_me",{p_token:s.token}); }catch(_){ return; }
  if(me===null){ accountClear(); syncMenu(); if(document.getElementById("ac-out")){ closeLayer(); toast("خرجت من حسابك على هذا الجهاز"); } return; }
  if(me.first_name!==s.first||me.family_name!==s.family||String(me.providers)!==String(s.providers)){
    const next=accountSave(s.token,me);
    if(document.getElementById("ac-out")) showAccount(next);
  }
}

function rename(s){
  modal(`<div class="display" style="font-size:1.4rem">الاسم والكنية</div>
    ${nameFields(s.first,s.family)}
    <div class="actions">
      <button class="btn gold" id="ac-save">احفظ</button>
      <button class="btn quiet" id="ac-cancel">إلغاء</button></div>`);
  document.getElementById("ac-cancel").onclick=()=>showAccount(s);
  document.getElementById("ac-save").onclick=async()=>{
    const n=readName();
    if(!n) return;
    let ok=false;
    try{ ok=await rpc("account_set_name",{p_token:s.token,p_first:n.first,p_family:n.family}); }catch(_){ }
    if(!ok) return toast("تعذّر الحفظ الآن");
    showAccount(accountSave(s.token,{first_name:n.first,family_name:n.family,providers:s.providers}));
    toast("حُفظ");
  };
}

async function signOut(s,everywhere){
  if(everywhere&&!await appConfirm("ستخرج من حسابك على كل الأجهزة، وتبقى بياناتك في الحساب.",{title:"الخروج من كل الأجهزة",ok:"اخرج"})) return;
  try{ await rpc("account_sign_out",{p_token:s.token,p_everywhere:everywhere}); }catch(_){ }
  /* يخرج هذا الجهاز ولو تعذّر الاتصال: الرمز يُنسى هنا. */
  accountClear(); syncMenu(); closeLayer();
  toast(everywhere?"خرجت من كل الأجهزة":"خرجت من حسابك");
}

async function deleteAccount(s){
  if(!await appConfirm("يُحذف حسابك وكل ما حُفظ فيه نهائيًا. ختماتك وما على هذا الجهاز لا يُمسّ.",{title:"حذف الحساب",ok:"احذف",danger:true})) return;
  let ok=false;
  try{ ok=await rpc("account_delete",{p_token:s.token}); }catch(_){ return toast("تعذّر الحذف الآن"); }
  if(!ok) return toast("تعذّر الحذف الآن");
  accountClear(); syncMenu(); closeLayer();
  toast("حُذف الحساب");
}

/* زر «حسابي» في القائمة: ظاهر لمن دخل أو فتح التجربة (accountVisible). */
function syncMenu(){
  const item=document.getElementById("zt-account");
  if(item) item.hidden=!accountVisible();
}

export function initMyAccount(){
  syncMenu();
  document.getElementById("zt-account")?.addEventListener("click",()=>{
    document.getElementById("zt-menu").hidden=true;
    document.getElementById("zt-menu-btn")?.setAttribute("aria-expanded","false");
    openMyAccount();
  });
  /* طلب معلّق من قبل إعادة التحميل يُستأنف. */
  if(pendingGet()&&!accountSession()) openMyAccount();
}
