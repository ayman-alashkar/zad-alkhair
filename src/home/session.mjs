/* ===================== الجلسة =====================
   الختمة المفتوحة في الرابط، والختمة النشطة في هذا المتصفح، وقائمة «ختماتي».
   حالة التطبيق المشتركة في app-state.mjs (appState). */
import { accountRpc, accountSession } from "../shared/account-session.mjs";
import { appState } from "./app-state.mjs";

/* تصفّح ختمة خاصة من بطاقتها دون رمزها: #p:<المعرّف العام>. */
export const hashPeek=()=>{ const m=(location.hash||"").match(/^#p:([0-9a-f-]{36})$/i); return m?m[1].toLowerCase():""; };
export const hashCode=()=>hashPeek()?"":(location.hash||"").replace(/^#/,"").trim().toUpperCase().slice(0,4);

export function zkReplaceHash(value=""){
  try{
    const url=new URL(location.href);url.hash=value?String(value):"";
    history.replaceState(history.state,"",url.href);
  }catch(_){location.hash=value?String(value):""}
}
/* الختمة النشطة:
   - LAST: آخر ختمة مؤكدة لهذا الجهاز، وتبقى بعد إغلاق التطبيق.
   - ACTIVE_SESSION: سياق الرابط/الاختيار الحالي في هذا التبويب.
   عند وجود الاثنين، سياق الجلسة هو الأحدث والأولى بالفتح. */
const LAST="zad:last";
const ACTIVE_SESSION="zad:active-khatmah-session";
export function cleanKhatmahCode(value){
  return String(value||"").trim().toUpperCase().slice(0,4);
}
function activeSessionGet(){
  try{return cleanKhatmahCode(sessionStorage.getItem(ACTIVE_SESSION));}catch(_){return ""}
}
/* الختمة النشطة تُحفظ مع صاحب الحساب الذي هي له (zad:last-owner)، فلا يفتحها التبويب لحساب آخر
   على الجهاز نفسه. ما حُفظ قبل هذا بلا صاحب تصحّحه loadMine. */
const LAST_OWNER="zad:last-owner";
const ownerNow=()=>accountSession()?.user_id||"";
export function activeKhatmahGet(){
  const session=activeSessionGet();
  if(session)return session;
  try{
    const owner=localStorage.getItem(LAST_OWNER);
    if(owner!==null&&owner!==ownerNow())return "";
    return cleanKhatmahCode(localStorage.getItem(LAST));
  }catch(_){return ""}
}
export function activeKhatmahSet(value,persist=false){
  const c=cleanKhatmahCode(value);if(!c)return "";
  try{sessionStorage.setItem(ACTIVE_SESSION,c);}catch(_){ }
  if(persist){try{localStorage.setItem(LAST,c);localStorage.setItem(LAST_OWNER,ownerNow());}catch(_){ }}
  return c;
}
export function activeKhatmahForget(value=""){
  const c=cleanKhatmahCode(value),session=activeSessionGet();
  try{if(!c||session===c)sessionStorage.removeItem(ACTIVE_SESSION);}catch(_){ }
  try{const last=cleanKhatmahCode(localStorage.getItem(LAST));if(!c||last===c){localStorage.removeItem(LAST);localStorage.removeItem(LAST_OWNER);}}catch(_){ }
  /* حالة الختمة المحفوظة للعرض الفوري (state-sync.mjs) تُنسى معها. */
  try{const saved=JSON.parse(localStorage.getItem("zad:khatmah-state-v2")||"null");if(!c||saved?.code===c)localStorage.removeItem("zad:khatmah-state-v2");}catch(_){ }
}
export const linkFor=c=>location.origin+location.pathname+"#"+c;

/* «ختماتي»: عضويات صاحب الحساب من الخادم (khatmah_mine)، فتظهر في أي جهاز يدخله.
   null قبل أول تحميل، و[] لمن لا حساب له. */
let mineLoading=null;
export function loadMine(){
  if(!accountSession()){ appState.mine=[]; return Promise.resolve(false); }
  if(mineLoading) return mineLoading;
  mineLoading=(async()=>{
    const before=JSON.stringify(appState.mine);
    try{
      const list=await accountRpc("khatmah_mine");
      appState.mine=Array.isArray(list)?list:[];
      /* الختمة النشطة المحفوظة لصاحب حساب آخر دخل قبله على الجهاز ليست له: تُنسى، فلا يفتحها
         التبويب لغير صاحبها. */
      const last=(()=>{ try{ return cleanKhatmahCode(localStorage.getItem(LAST)); }catch(_){ return ""; } })();
      if(last&&!appState.mine.some(k=>String(k.code).toUpperCase()===last)) activeKhatmahForget(last);
      /* جهاز جديد بلا ختمة نشطة: أحدث ختمات صاحبه تصير نشطة، فتظهر في «اليوم» ويفتحها التبويب. */
      if(appState.mine.length&&!activeKhatmahGet()) activeKhatmahSet(appState.mine[0].code,true);
    }
    catch(_){ if(!Array.isArray(appState.mine)) appState.mine=[]; }
    return JSON.stringify(appState.mine)!==before;  /* تغيّرت: يعيد المستدعي الرسم */
  })().finally(()=>{ mineLoading=null; });
  return mineLoading;
}
/* عضو في الختمة المفتوحة: تصير الختمة النشطة على الجهاز، ويفتحها تبويب الختمات مباشرة. */
export function mineRemember(){
  if(appState.code&&appState.viewer) activeKhatmahSet(appState.code,true);
}
export function mineForget(c){
  if(Array.isArray(appState.mine)) appState.mine=appState.mine.filter(x=>x.code!==c);
}
