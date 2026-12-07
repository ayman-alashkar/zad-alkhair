/* إشعارات التطبيق على هذا الجهاز (Web Push)، لصاحب الحساب.

   الاشتراك يُطلب بضغطة من المستخدم وحدها (المتصفح لا يسأل عن الإذن إلا بعد ضغطة)، ثم يُحفظ في
   حسابه (push_subscribe). عند كل فتح للتطبيق يُجدَّد بصمت إن كان الإذن قائمًا، وعند الخروج من
   الحساب يُلغى اشتراك هذا الجهاز، فلا تصله تذكيرات حساب خرج منه.

   على الآيفون لا تعمل الإشعارات إلا إذا ثُبّت التطبيق على الشاشة الرئيسية (iOS 16.4 فأحدث).
   والمتصفحات الداخلية في واتساب وإنستغرام لا تدعمها أصلًا. */
import { accountFunction, accountRpc, accountSession, publicFunction } from "./account-session.mjs";

const STAMP_KEY="zad:push-synced";
const SYNC_EVERY=24*3600*1000;

const isIOS=()=>/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
const isStandalone=()=>matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;
const isInAppBrowser=()=>/FBAN|FBAV|Instagram|WhatsApp|Line\//.test(navigator.userAgent);
const supported=()=>"serviceWorker" in navigator&&"PushManager" in window&&"Notification" in window;

/* حال هذا الجهاز:
   in-app      متصفح داخلي (واتساب ونحوه): يُفتح الرابط في المتصفح
   ios-browser آيفون في المتصفح: يُثبَّت التطبيق أولًا
   unsupported المتصفح لا يدعم الإشعارات
   denied      رفض الإذن من قبل: يُعاد من إعدادات المتصفح
   ask         لم يُسأل بعد
   granted     الإذن قائم */
export function pushEnvironment(){
  if(isInAppBrowser()) return "in-app";
  if(isIOS()&&!isStandalone()) return "ios-browser";
  if(!supported()) return "unsupported";
  if(Notification.permission==="denied") return "denied";
  return Notification.permission==="granted"?"granted":"ask";
}

function keyBytes(base64url){
  const b64=base64url.replace(/-/g,"+").replace(/_/g,"/")+"===".slice((base64url.length+3)%4);
  return Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
}
const sameKey=(a,b)=>!!a&&!!b&&a.byteLength===b.byteLength&&new Uint8Array(a).every((x,i)=>x===b[i]);

let publicKeyCache;
async function publicKey(){
  if(publicKeyCache!==undefined) return publicKeyCache;
  try{
    const r=await publicFunction("push-config");
    publicKeyCache=r.ok?((await r.json()).publicKey||null):null;
  }catch(_){ return null; }
  return publicKeyCache;
}
/* الإشعارات مضبوطة في الخادم؟ قبل أن تُضاف مفاتيحها يُخفى الخيار كله. */
export async function pushAvailable(){ return !!await publicKey(); }

function ready(){
  return Promise.race([navigator.serviceWorker.ready,new Promise((_,no)=>setTimeout(()=>no(new Error("sw")),20000))]);
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
/* اشتراك المتصفح بمفتاح زاد الخير الحالي. إن تغيّر المفتاح يُلغى القديم ويُنشأ جديد.
   كروم على أندرويد قد يفشل في أول طلب وهو يسجّل لدى خدمة الإشعارات، فيُعاد حتى ثلاث مرات قبل
   أن يُقال للمستخدم «تعذّر». ولا تجري محاولتان معًا (فتح التطبيق وزر التفعيل)، فلا يُنشأ اشتراكان. */
let subscribing=null;
function browserSubscription(key){
  if(subscribing) return subscribing;
  subscribing=(async()=>{
    const reg=await ready();
    const current=await reg.pushManager.getSubscription();
    if(current&&sameKey(current.options&&current.options.applicationServerKey,key)) return current;
    if(current) await current.unsubscribe().catch(()=>{});
    for(let attempt=1;;attempt++){
      try{ return await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key}); }
      catch(e){
        console.warn("push subscribe",attempt,e&&e.name,e&&e.message);
        if(attempt>=3||(e&&e.name==="NotAllowedError")) throw e;
        await wait(1500*attempt);
      }
    }
  })().finally(()=>{ subscribing=null; });
  return subscribing;
}
async function saveSubscription(sub){
  const j=sub.toJSON();
  await accountRpc("push_subscribe",{p_endpoint:j.endpoint,p_p256dh:j.keys.p256dh,p_auth:j.keys.auth,p_ua:navigator.userAgent.slice(0,300)});
  try{ localStorage.setItem(STAMP_KEY,JSON.stringify({endpoint:j.endpoint,at:Date.now()})); }catch(_){ }
}

/* بضغطة المستخدم: يطلب الإذن، ويشترك، ويحفظ الاشتراك في الحساب.
   reason: denied (رفض) أو dismissed (أغلق السؤال) أو unavailable أو failed. */
/* فشل التفعيل: تُرسل المرحلة ونوع الخطأ فقط إلى الخادم (push_failure)، ليُعرف السبب. */
function reportFailure(stage,e){
  const error=e?`${e.name||"Error"}: ${String(e.message||"").slice(0,200)}`:"";
  accountRpc("push_failure",{p_stage:stage,p_error:error}).catch(()=>{});
}
export async function pushEnable(){
  const env=pushEnvironment();
  if(env!=="ask"&&env!=="granted") return {ok:false,reason:env};
  const key=await publicKey();
  if(!key){ reportFailure("key",null); return {ok:false,reason:"unavailable"}; }
  const permission=await Notification.requestPermission();
  if(permission!=="granted") return {ok:false,reason:permission==="denied"?"denied":"dismissed"};
  let sub;
  try{ sub=await browserSubscription(keyBytes(key)); }
  catch(e){ reportFailure(e&&e.message==="sw"?"worker":"subscribe",e); return {ok:false,reason:"failed"}; }
  try{ await saveSubscription(sub); }
  catch(e){ reportFailure("save",e); return {ok:false,reason:"failed"}; }
  return {ok:true};
}

/* عند فتح التطبيق: إن كان الإذن قائمًا يُجدَّد الاشتراك في الحساب مرة في اليوم، أو فورًا إن تغيّر. */
export async function pushSync(){
  if(!accountSession()||pushEnvironment()!=="granted") return;
  try{
    const key=await publicKey();
    if(!key) return;
    const sub=await browserSubscription(keyBytes(key));
    let stamp=null;
    try{ stamp=JSON.parse(localStorage.getItem(STAMP_KEY)||"null"); }catch(_){ }
    if(stamp&&stamp.endpoint===sub.endpoint&&Date.now()-stamp.at<SYNC_EVERY) return;
    await saveSubscription(sub);
  }catch(_){ }
}

/* قبل الخروج من الحساب: يُحذف اشتراك هذا الجهاز من الحساب، ويُلغى من المتصفح. */
export async function pushDisableHere(){
  try{ localStorage.removeItem(STAMP_KEY); }catch(_){ }
  if(!supported()) return;
  try{
    const reg=await navigator.serviceWorker.getRegistration();
    const sub=reg&&await reg.pushManager.getSubscription();
    if(!sub) return;
    if(accountSession()) await accountRpc("push_unsubscribe",{p_endpoint:sub.endpoint}).catch(()=>{});
    await sub.unsubscribe();
  }catch(_){ }
}

/* هل هذا الجهاز مشترك الآن؟ */
export async function pushSubscribedHere(){
  if(pushEnvironment()!=="granted") return false;
  try{
    const reg=await navigator.serviceWorker.getRegistration();
    return !!(reg&&await reg.pushManager.getSubscription());
  }catch(_){ return false; }
}

/* إشعار تجريبي إلى هذا الجهاز وحده. */
export async function pushTest(){
  try{
    const reg=await navigator.serviceWorker.getRegistration();
    const sub=reg&&await reg.pushManager.getSubscription();
    if(!sub) return false;
    const r=await accountFunction("push-test",{endpoint:sub.endpoint});
    if(!r||!r.ok) return false;
    return !!(await r.json()).ok;
  }catch(_){ return false; }
}
