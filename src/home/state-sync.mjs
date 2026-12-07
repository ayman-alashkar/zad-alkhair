/* ===================== البيانات =====================
   حالة الختمة المفتوحة من khatmah_view: للزائر بالمفتاح العام، ولصاحب الحساب بجلسته فيعرف
   الخادم عضويته (me). المشاهد (appState.viewer) هو عضويته في الختمة، لا شيء محفوظ في الجهاز. */
import { accountRpc, accountSession } from "../shared/account-session.mjs";
import { appState } from "./app-state.mjs";
import { rpc } from "./api.mjs";
import { khatmahView } from "./khatmah-api.mjs";
import { activeKhatmahForget, mineForget, mineRemember } from "./session.mjs";
import { toast } from "./ui.mjs";
import { render } from "./views.mjs";

/* المشاهد من حالة الخادم: عضويته واسمه فيها، أو null للزائر. */
export function viewerFrom(state){
  const me=state&&state.me;
  if(!me) return null;
  const m=(state.members||[]).find(x=>x.id===me.id);
  return {id:me.id,name:m?m.name:""};
}

let refreshSeq=0;
export async function refresh(silent=false){
  if(appState.peekId) return refreshPeek(silent);
  const requestedCode=appState.code;
  if(!requestedCode) return false;
  const seq=++refreshSeq;
  let nextState;
  try{ nextState=await khatmahView(requestedCode); }
  catch(e){
    if(seq===refreshSeq&&appState.code===requestedCode&&!silent) toast("تعذّر الاتصال بقاعدة البيانات");
    return false;
  }
  /* تُهمل الاستجابة إذا بدأ جلب أحدث أو غادر المستخدم الختمة. */
  if(seq!==refreshSeq||appState.code!==requestedCode) return false;
  appState.state=nextState;
  if(!appState.state){
    mineForget(appState.code); activeKhatmahForget(appState.code); khatmahStateForget();
    appState.viewer=null; appState.screen="notfound"; if(!silent) render(); return true;
  }
  appState.viewer=viewerFrom(appState.state);
  appState.screen="main";
  if(appState.viewer&&appState.channel===undefined) loadChannel();
  if(appState.viewer) mineRemember();
  khatmahStateSave();
  if(!silent) render();
  return true;
}

/* ختمة خاصة تُتصفَّح من بطاقتها: تقدّمها وأجزاؤها دون رمزها ولا أسماء أعضائها (khatmah_peek). */
async function refreshPeek(silent){
  const id=appState.peekId;
  let next;
  try{ next=await rpc("khatmah_peek",{p_public_id:id}); }
  catch(e){ if(!silent&&appState.peekId===id) toast("تعذّر الاتصال بقاعدة البيانات"); return false; }
  if(appState.peekId!==id) return false;
  appState.state=next; appState.viewer=null;
  appState.screen=next?"main":"notfound";
  if(!silent) render();
  return true;
}

/* قناة تذكير صاحب الحساب لسطر التذكير: تُسأل مرة لكل فتح للختمة (appState.channel=undefined يعيدها). */
let channelLoading=false;
function loadChannel(){
  if(channelLoading) return;
  channelLoading=true;
  accountRpc("my_channel").then(c=>{
    appState.channel=c||null;
    if(appState.screen==="main") render();
  }).catch(()=>{}).finally(()=>{ channelLoading=false; });
}

/* آخر حالة معروفة للختمة النشطة، فيُفتح تبويبها فورًا ثم يصحّحها الخادم. وكل فعل يذهب إلى الخادم.
   تُحفظ مع صاحب الحساب الذي رآها، فلا يرى جهازٌ خرج من حسابه عضويةَ غيره. */
const KHATMAH_STATE_KEY="zad:khatmah-state-v2";
const whoNow=()=>(accountSession()||{}).user_id||"";
function khatmahStateSave(){
  try{localStorage.setItem(KHATMAH_STATE_KEY,JSON.stringify({code:appState.code,who:whoNow(),state:appState.state}))}catch(_){}
}
export function khatmahStateSaved(c){
  try{
    const saved=JSON.parse(localStorage.getItem(KHATMAH_STATE_KEY)||"null");
    return saved&&saved.code===c&&saved.who===whoNow()&&saved.state&&Array.isArray(saved.state.juz)?saved.state:null;
  }catch(_){return null}
}
export function khatmahStateForget(){try{localStorage.removeItem(KHATMAH_STATE_KEY);localStorage.removeItem("zad:khatmah-state-v1")}catch(_){}}
