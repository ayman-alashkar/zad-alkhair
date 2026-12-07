/* دوال الختمة بالحساب (khatmah_*): الهوية من جلسة الحساب، لا من الجهاز.
   المشاهدة تعمل للزائر بالمفتاح العام، وكل فعل آخر بجلسة صاحبه. الخادم يردّ بالرفض رمزًا ثابتًا
   (error)، وهنا يصير جملة تقول ما حدث وما يُفعل. */
import { SB_URL, accountRpc, accountSession, accountToken } from "../shared/account-session.mjs";
import { busy } from "../shared/press.mjs";
import { rpc } from "./api.mjs";
import { SUPABASE_KEY } from "./config.mjs";

export const hasAccount=()=>!!accountSession();

/* حالة الختمة: بجلسة الحساب إن وُجدت (فيعرف الخادم عضويته)، وإلا بالمفتاح العام. */
export async function khatmahView(code){
  if(accountSession()){
    try{ return await accountRpc("khatmah_view",{p_code:code}); }
    catch(e){ if(!(e&&e.message==="signed-out")) throw e; }
  }
  return rpc("khatmah_view",{p_code:code});
}

/* فعل بجلسة الحساب. button: الزر الذي بدأه، ينتظر حتى يرجع الخادم. */
export function khatmahCall(fn,args,button){
  const task=accountRpc(fn,args);
  return button?busy(button,task):task;
}

const MESSAGES={
  not_signed_in:"ادخل بحسابك أولًا",
  no_profile:"أكمل بياناتك في «حسابي» أولًا",
  no_channel:"اختر طريقة يصلك بها التذكير أولًا",
  not_found:"لم تعد هذه الختمة موجودة",
  not_member:"انضم إلى الختمة أولًا",
  not_owner:"هذا لمشرف الختمة وحده",
  not_allowed:"لا يمكن هذا لهذا الجزء",
  invalid:"تأكّد مما كتبت ثم حاول من جديد",
  taken:"سبقك أحدهم إلى هذا الجزء، فاختر جزءًا آخر",
  done:"تمّت قراءة هذا الجزء",
  full:"اكتمل عدد المشاركين في هذه الختمة",
  limit_day:"أنشأت خمس ختمات اليوم، فجرّب غدًا",
  limit_active:"لك عشرون ختمة جارية، وهذا أقصى ما يُدار معًا",
  owner_stays:"المشرف لا يغادر ختمته، فانقل الإشراف أولًا",
  request_old:"بدأت ختمة جديدة من قبل"
};
/* جواب الخادم أو خطؤه ← جملة للمستخدم. */
export function khatmahError(r){
  if(r&&typeof r.error==="string") return MESSAGES[r.error]||"تعذّر التنفيذ الآن";
  if(r instanceof Error&&r.message==="signed-out") return MESSAGES.not_signed_in;
  return "تعذّر الاتصال، حاول بعد قليل";
}

/* وظيفة الخادم بجلسة الحساب (رسالة المشرف، ودورة جديدة، وإنهاء الختمة)، بمهلة. الجواب JSON،
   والرفض يُرمى خطأً فيه status ورسالة الخادم (رمز ثابت). */
export async function khatmahEdge(name,body,{timeout=20000}={}){
  const token=await accountToken();
  if(!token) throw new Error("signed-out");
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),timeout);
  try{
    const r=await fetch(`${SB_URL}/functions/v1/${name}`,{method:"POST",signal:controller.signal,
      headers:{"Content-Type":"application/json",apikey:SUPABASE_KEY,Authorization:"Bearer "+token},body:JSON.stringify(body||{})});
    let data=null;
    try{ data=await r.json(); }catch(_){ }
    if(!r.ok){ const e=new Error((data&&data.error)||("HTTP "+r.status)); e.status=r.status; e.data=data; throw e; }
    return data;
  }finally{ clearTimeout(timer); }
}
/* خطأ وظيفة ← جملة: رمز الخادم إن ردّ برفض واضح، وإلا «تعذّر الاتصال». */
export function edgeError(e){
  if(e&&e.status>=400&&e.status<500) return khatmahError({error:e.message});
  return khatmahError(e);
}
