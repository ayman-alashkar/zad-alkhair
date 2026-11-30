/* «حسابي»: شاشة الحساب العام من قائمة «المزيد». الدخول بتيليغرام، والاسم والكنية،
   والخروج والحذف. الحساب للمزامنة فقط؛ كل شيء يعمل دونه.
   الدخول مثل «ادخل عبر تيليغرام» في الختمات (telegram.mjs): طلب من القاعدة، ثم تأكيد
   بزر في البوت، ثم سؤال القاعدة حتى يصل التأكيد. الطلب المعلّق يُحفظ ليُستأنف إن
   أعاد المتصفح تحميل الصفحة عند العودة من تيليغرام. */
import { BOT_USERNAME } from "./config.mjs";
import { TG_ICON, appConfirm, toast } from "./ui.mjs";
import { rpc } from "./api.mjs";
import { deviceId } from "./identity.mjs";
import { storeMemberships } from "./account.mjs";
import { activeKhatmahGet, activeKhatmahSet, mineAdd } from "./session.mjs";
import { ztReadingRender } from "./today.mjs";
import { esc } from "./format.mjs";
import { zkArmRootGuard } from "./bootstrap-hooks.mjs";
import { PHONE_CODES, guessCountry, joinPhone, splitPhone } from "./phone-codes.mjs";
import { accountClear, accountSave, accountSession } from "../shared/account-session.mjs";
import { accountSyncNow, accountSyncReset } from "../shared/account-sync.mjs";

const PENDING_KEY="zad:account-tg";
const PENDING_MS=15*60*1000;
let pollTimer=null,wake=null;

const ICONS={
  edit:`<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>`,
  out:`<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M10 16l-4-4 4-4M6 12h10"/>`,
  outAll:`<rect x="3" y="4" width="13" height="10" rx="2"/><path d="M8 18h3M17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1V9"/>`,
  trash:`<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>`
};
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
export function zcClose(){
  const s=screen();
  if(!s||s.hidden) return false;
  stopPolling();
  s.hidden=true;
  document.body.classList.remove("zc-open");
  return true;
}
const on=(id,fn)=>{ const el=document.getElementById(id); if(el) el.onclick=fn; };

/* حفظ الجلسة بعد الدخول، مع الاسم من القاعدة. */
async function signedIn(token){
  let me=null;
  try{ me=await rpc("account_me",{p_token:token}); }catch(_){ }
  accountSave(token,me);
  syncMenu();
  /* أول مزامنة على هذا الجهاز: ما عليه يُدمج مع ما في الحساب. */
  accountSyncReset();
  accountSyncNow();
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
  show("حسابي",`<div class="zc-hero">
      <span class="zc-mark" aria-hidden="true"><img src="icons/zad-mark-reverse.svg" alt="" width="60" height="60"></span>
      <h3 class="zc-name">حسابك في زاد الخير</h3>
      <p class="zc-sub">قراءتك وعلاماتك وتفضيلاتك معك على كل أجهزتك</p>
    </div>
    <button class="zc-tg" id="zc-tg" type="button">${TG_ICON}<span>ادخل عبر تيليغرام</span></button>
    <p class="zc-note">التطبيق كله يعمل دون حساب</p>`);
  on("zc-tg",startTelegram);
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
  show("حسابي",`<div class="zc-hero">
      <span class="zc-icon">${TG_ICON}</span>
      <h3 class="zc-name">أكمل في تيليغرام</h3>
      <p class="zc-sub">اضغط «ابدأ» ثم «نعم، أدخلني»، وارجع إلى هنا</p>
    </div>
    <a class="zc-tg" id="zc-open" href="${tgUrl(p.nonce)}" target="_blank" rel="noopener">${TG_ICON}<span>افتح تيليغرام</span></a>
    <button class="zc-cancel" id="zc-cancel" type="button">إلغاء</button>`);
  on("zc-cancel",()=>{ stopPolling(); pendingClear(); showSignedOut(); });
  let checking=false;
  const check=async()=>{
    if(checking) return;
    checking=true;
    try{
      let r=null;
      try{ r=await rpc("account_tg_finish",{p_nonce:p.nonce,p_device:deviceId()}); }catch(_){ return; }
      if(r&&r.pending){
        if(Date.now()-p.at>PENDING_MS){ stopPolling(); pendingClear(); showSignedOut(); toast("انتهت مدة الطلب، حاول من جديد"); }
        return;
      }
      stopPolling();
      if(r&&r.need_profile) return askName(p,r);
      pendingClear();
      if(!r||!r.ok){ showSignedOut(); return toast("انتهت مدة الطلب، حاول من جديد"); }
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

/* ختمات صاحب الحساب: يدخلها هذا الجهاز باسمه (storeMemberships)، وتُضاف إلى «ختماتي»، وإن لم
   تكن على الجهاز ختمة مفتوحة صارت أولاها الختمة النشطة، فتظهر بطاقتها في الرئيسية ويفتحها
   تبويب الختمات مباشرة. */
async function adoptMemberships(list){
  if(!Array.isArray(list)||!list.length) return;
  storeMemberships(list);
  const active=activeKhatmahGet();
  const hasActive=!!(active&&localStorage.getItem("zad:viewer:"+active));
  if(!hasActive) activeKhatmahSet(list[0].code,true);
  await Promise.all(list.map(async m=>{
    let st=null;
    try{ st=await rpc("get_state",{p_code:m.code}); }catch(_){ }
    mineAdd({code:m.code,name:m.name,title:st&&st.title||"",publicId:st&&st.publicId||null});
  }));
  try{ ztReadingRender(); }catch(_){ }
}

async function finish(r){
  adoptMemberships(r.memberships);
  await signedIn(r.token);
  showAccount(accountSession());
  toast(r.new?"أُنشئ حسابك":"أهلًا بك");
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
      <button class="zt-btn" id="zc-save" type="submit">${submit}</button>
    </form>
    <button class="zc-cancel" id="zc-cancel" type="button">إلغاء</button>`;
}
function bindProfileForm(onSubmit){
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
  (el("zc-first").value?el("zc-family"):el("zc-first")).focus({preventScroll:true});
}
function askName(p,r){
  show("حساب جديد",profileForm({first:r.first,family:r.family},"أنشئ الحساب"));
  on("zc-cancel",()=>{ pendingClear(); showSignedOut(); });
  bindProfileForm(async v=>{
    let res=null;
    try{ res=await rpc("account_tg_finish",{p_nonce:p.nonce,p_device:deviceId(),p_first:v.first,p_family:v.family,
      p_birth:v.birth,p_gender:v.gender,p_nationality:v.nationality,p_phone:v.phone}); }
    catch(_){ return toast("تعذّر الآن، حاول بعد قليل"); }
    if(res&&res.need_profile) return toast("تحقّق من البيانات");
    pendingClear();
    if(!res||!res.ok){ showSignedOut(); return toast("انتهت مدة الطلب، حاول من جديد"); }
    await finish(res);
  });
}

const PROVIDER_NAMES={telegram:"تيليغرام",google:"Google"};
function showAccount(s){
  if(!s.complete) return editProfile(s,true);
  const chips=(s.providers||[]).map(p=>`<span class="zc-chip">${p==="telegram"?TG_ICON:""}${esc(PROVIDER_NAMES[p]||p)}</span>`).join("");
  show("حسابي",`<div class="zc-hero">
      <span class="zc-mark" aria-hidden="true"><img src="icons/zad-mark-reverse.svg" alt="" width="60" height="60"></span>
      <h3 class="zc-name" id="zc-name">${esc(s.first)} ${esc(s.family)}</h3>
      ${chips}
    </div>
    <div class="zc-list">
      ${row("zc-rename","edit","تعديل البيانات")}
      ${row("zc-out","out","الخروج من هذا الجهاز")}
      ${row("zc-out-all","outAll","الخروج من كل الأجهزة")}
    </div>
    <div class="zc-list">${row("zc-delete","trash","حذف الحساب","danger")}</div>`);
  on("zc-rename",()=>editProfile(s));
  on("zc-out",()=>signOut(s,false));
  on("zc-out-all",()=>signOut(s,true));
  on("zc-delete",()=>deleteAccount(s));
  refreshAccount(s);
}
/* الاسم قد يُعدَّل من جهاز آخر، والجلسة قد تُلغى منه: يُسأل الخادم عند كل فتح. */
async function refreshAccount(s){
  let me;
  try{ me=await rpc("account_me",{p_token:s.token}); }catch(_){ return; }
  const here=!!document.getElementById("zc-out")||document.getElementById("zc-title")?.textContent==="أكمل بياناتك";
  if(me===null){ accountClear(); accountSyncReset(); syncMenu(); if(here){ showSignedOut(); toast("خرجت من حسابك على هذا الجهاز"); } return; }
  if(me.first_name!==s.first||me.family_name!==s.family||String(me.providers)!==String(s.providers)
     ||(me.birth_date||"")!==s.birth||(me.gender||"")!==s.gender||(me.nationality||"")!==s.nationality||(me.phone||"")!==s.phone||(me.complete!==false)!==s.complete){
    const next=accountSave(s.token,me);
    if(here) showAccount(next);
  }
}

/* تعديل البيانات، أو إكمالها لحساب أُنشئ قبل أن تصير إلزامية (first). */
function editProfile(s,first=false){
  show(first?"أكمل بياناتك":"تعديل البيانات",profileForm(s,"حفظ"));
  on("zc-cancel",()=>first?zcClose():showAccount(s));
  bindProfileForm(async v=>{
    let ok=false;
    try{ ok=await rpc("account_set_profile",{p_token:s.token,p_first:v.first,p_family:v.family,p_birth:v.birth,p_gender:v.gender,p_nationality:v.nationality,p_phone:v.phone}); }catch(_){ }
    if(!ok) return toast("تعذّر الحفظ الآن");
    showAccount(accountSave(s.token,{first_name:v.first,family_name:v.family,birth_date:v.birth,gender:v.gender,nationality:v.nationality,phone:v.phone,complete:true,providers:s.providers}));
    toast("حُفظ");
  });
}

async function signOut(s,everywhere){
  if(everywhere&&!await appConfirm("ستخرج من حسابك على كل أجهزتك.",{title:"الخروج من كل الأجهزة",ok:"خروج"})) return;
  try{ await rpc("account_sign_out",{p_token:s.token,p_everywhere:everywhere}); }catch(_){ }
  /* يخرج هذا الجهاز ولو تعذّر الاتصال: الرمز يُنسى هنا. */
  accountClear(); accountSyncReset(); syncMenu(); showSignedOut();
  toast("خرجت من حسابك");
}

async function deleteAccount(s){
  if(!await appConfirm("يُحذف حسابك وما حُفظ فيه نهائيًا. ختماتك لا تتأثر.",{title:"حذف الحساب",ok:"حذف",danger:true})) return;
  let ok=false;
  try{ ok=await rpc("account_delete",{p_token:s.token}); }catch(_){ return toast("تعذّر الحذف الآن"); }
  if(!ok) return toast("تعذّر الحذف الآن");
  accountClear(); accountSyncReset(); syncMenu(); showSignedOut();
  toast("حُذف الحساب");
}

/* زر «حسابي» في القائمة ظاهر للجميع منذ أن عملت المزامنة. */
function syncMenu(){
  const item=document.getElementById("zt-account");
  if(item) item.hidden=false;
}

export function initMyAccount(){
  syncMenu();
  document.getElementById("zt-account")?.addEventListener("click",()=>{
    document.getElementById("zt-menu").hidden=true;
    document.getElementById("zt-menu-btn")?.setAttribute("aria-expanded","false");
    openMyAccount();
  });
  document.getElementById("zc-back")?.addEventListener("click",zcClose);
  /* طلب معلّق من قبل إعادة التحميل يُستأنف. */
  if(pendingGet()&&!accountSession()) openMyAccount();
}
