/* جلسة الحساب العام على هذا الجهاز: جلسة Supabase Auth (رمز الوصول ورمز التجديد) مع ملف
   صاحبها، في zad:account. مشتركة بين الرئيسية والقارئ (account-sync.mjs تقرؤها من الاثنين).
   رمز الوصول قصير العمر ويُجدَّد هنا قبل انتهائه؛ وإن رُفض التجديد (خروج من كل الأجهزة أو حذف
   الحساب) ينسى الجهاز الجلسة وتبقى بياناته عليه. */
export const SB_URL="https://webqpbcijjbawatykoxe.supabase.co";
const API_KEY="sb_publishable_51JPJ2XgwWW5l66bwqHN3Q_CJrEtyZv";
const ACCOUNT_KEY="zad:account";
/* مزوّد تيليغرام بزر البوت (supabase/functions/telegram-idp). */
const TELEGRAM_PROVIDER="custom:zad-telegram";

export function accountSession(){
  try{
    const s=JSON.parse(localStorage.getItem(ACCOUNT_KEY)||"null");
    if(!(s&&typeof s.refresh_token==="string"&&typeof s.access_token==="string"&&s.user_id)) return null;
    /* جلسة حُفظت قبل أن يصير الاسم حقلًا واحدًا: الاسم والكنية معًا، حتى يأتي ملف الخادم. */
    if(typeof s.name!=="string") s.name=[s.first,s.family].filter(Boolean).join(" ");
    return s;
  }catch(_){ return null; }
}
/* tokens: جواب Supabase (access_token وrefresh_token وexpires_at وuser) أو null لإبقاء الحالية.
   me: جواب account_me، أو null لإبقاء الملف الحالي. */
export function accountSave(tokens,me){
  const s={...(accountSession()||{})};
  if(tokens){
    s.access_token=tokens.access_token;s.refresh_token=tokens.refresh_token;
    s.expires_at=Number(tokens.expires_at)||Math.floor(Date.now()/1000)+Number(tokens.expires_in||3600);
    if(tokens.user&&tokens.user.id) s.user_id=tokens.user.id;
    /* جهاز دخل صاحبه حسابًا لا يُنقل بعدها صامتًا بعضوية قديمة عليه (quietAccount في home/account.mjs):
       الخروج منه خروج، ولا يُدخله أحدًا بعده. */
    try{ localStorage.setItem("zad:legacy-account","1"); }catch(_){ }
  }
  if(me){
    for(const k of ["first","family","birth","gender","nationality","phone"]) delete s[k];
    Object.assign(s,{name:me.name||"",providers:me.providers||[],complete:me.complete===true});
  }
  try{ localStorage.setItem(ACCOUNT_KEY,JSON.stringify(s)); }catch(_){ }
  return s;
}
/* حُذف الحساب من جهاز آخر: تعلنه المزامنة، فتخرج «حسابي» منه وتقول ذلك. */
export const GONE_EVENT="zad:account-gone";
export function accountClear(){
  try{ localStorage.removeItem(ACCOUNT_KEY); }catch(_){ }
  try{ window.dispatchEvent(new StorageEvent("storage",{key:ACCOUNT_KEY,storageArea:localStorage})); }catch(_){ }
}

const authFetch=(path,body,token)=>fetch(SB_URL+path,{method:"POST",
  headers:{"Content-Type":"application/json",apikey:API_KEY,...(token?{Authorization:"Bearer "+token}:{})},
  body:body==null?undefined:JSON.stringify(body)});

/* رمز هوية ← جلسة Supabase: من telegram-idp (زر البوت)، أو من زر Google (مع nonce الخام). */
async function signInWithIdToken(provider,idToken,nonce){
  const r=await authFetch("/auth/v1/token?grant_type=id_token",{provider,id_token:idToken,...(nonce?{nonce}:{})});
  if(!r.ok) throw new Error("sign-in "+r.status);
  return r.json();
}
export const accountSignInWithTelegram=idToken=>signInWithIdToken(TELEGRAM_PROVIDER,idToken);
/* ربط طريقة دخول ثانية بالحساب الحالي (رمز هوية مع link_identity). تفشل إن كانت الهوية في حساب آخر.
   بعدها تُجدَّد الجلسة لتحمل طرق الدخول الجديدة. */
export async function accountLink(provider,idToken,nonce){
  const token=await accountToken();
  if(!token) throw new Error("signed-out");
  const r=await authFetch("/auth/v1/token?grant_type=id_token",{provider,id_token:idToken,link_identity:true,...(nonce?{nonce}:{})},token);
  if(!r.ok){
    let body={};try{ body=await r.json(); }catch(_){ }
    const e=new Error("link "+r.status);e.code=body.error_code||body.code||"";throw e;
  }
  await accountToken(true);
}
export const TELEGRAM_PROVIDER_ID=TELEGRAM_PROVIDER;
export const accountSignInWithGoogle=(idToken,nonce)=>signInWithIdToken("google",idToken,nonce);

let refreshing=null;
function refresh(s){
  if(!refreshing) refreshing=(async()=>{
    const r=await authFetch("/auth/v1/token?grant_type=refresh_token",{refresh_token:s.refresh_token});
    if(r.status===400||r.status===401||r.status===403){ accountClear(); return null; }
    if(!r.ok) throw new Error("refresh "+r.status);
    return accountSave(await r.json(),null).access_token;
  })().finally(()=>{ refreshing=null; });
  return refreshing;
}
/* رمز وصول صالح، أو null إن لم يكن على الجهاز حساب. */
export async function accountToken(force=false){
  const s=accountSession();
  if(!s) return null;
  if(!force&&s.expires_at*1000-Date.now()>60000) return s.access_token;
  return refresh(s);
}
/* دالة حساب في القاعدة بجلسة المستخدم. رمز مرفوض يُجدَّد مرة ويُعاد الطلب. */
export async function accountRpc(fn,body={},{keepalive=false}={}){
  for(let attempt=0;attempt<2;attempt++){
    const token=await accountToken(attempt>0);
    if(!token) throw new Error("signed-out");
    const r=await fetch(`${SB_URL}/rest/v1/rpc/${fn}`,{method:"POST",keepalive,
      headers:{"Content-Type":"application/json",apikey:API_KEY,Authorization:"Bearer "+token},body:JSON.stringify(body)});
    if(r.status===401&&attempt===0) continue;
    if(!r.ok) throw new Error(fn+" "+r.status);
    return r.json();
  }
  throw new Error("signed-out");
}
/* الخروج: من هذا الجهاز، أو من كل الأجهزة (تُلغى كل جلسات الحساب). */
export async function accountSignOut(everywhere){
  const token=await accountToken().catch(()=>null);
  if(token) await authFetch(`/auth/v1/logout?scope=${everywhere?"global":"local"}`,null,token).catch(()=>{});
  accountClear();
}
/* وظيفة Supabase بجلسة المستخدم (مثل push-test). تعيد الاستجابة كما هي، أو null بلا حساب. */
export async function accountFunction(name,body={}){
  const token=await accountToken();
  if(!token) return null;
  return authFetch("/functions/v1/"+name,body,token);
}
/* وظيفة لا تحتاج حسابًا (مثل push-config). */
export function publicFunction(name){
  return fetch(SB_URL+"/functions/v1/"+name,{headers:{apikey:API_KEY}});
}
/* true إن حُذف، أو {owner:[عناوين]} إن كان صاحبه مشرفًا على ختمات (يُرفض حتى ينقل إشرافها أو ينهيها). */
export async function accountDelete(){
  const token=await accountToken();
  if(!token) return false;
  const r=await authFetch("/functions/v1/account-delete",{},token);
  if(r.status===409){ let b={};try{ b=await r.json(); }catch(_){ } return {owner:Array.isArray(b.titles)?b.titles:[]}; }
  return r.ok;
}

/* المستخدم من Supabase Auth مع هوياته (طرق الدخول وبياناتها: بريد Google، ومعرّف Telegram). */
export async function accountUser(){
  const token=await accountToken();
  if(!token) return null;
  const r=await fetch(SB_URL+"/auth/v1/user",{headers:{apikey:API_KEY,Authorization:"Bearer "+token}});
  return r.ok?r.json():null;
}
/* فك ربط طريقة دخول (identity_id من accountUser). Supabase يرفضه إن كانت الطريقة الوحيدة. */
export async function accountUnlink(identityId){
  const token=await accountToken();
  if(!token) return false;
  const r=await fetch(SB_URL+"/auth/v1/user/identities/"+encodeURIComponent(identityId),
    {method:"DELETE",headers:{apikey:API_KEY,Authorization:"Bearer "+token}});
  if(!r.ok) return false;
  await accountToken(true);
  return true;
}
