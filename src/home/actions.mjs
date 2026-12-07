/* ===================== الأفعال ===================== */
import { appState } from "./app-state.mjs";
import { historyDialog, leaveDialog, reminderDialog, renameDialog } from "./dialogs.mjs";
import { ar, fmtG, fmtH } from "./format.mjs";
import { memberOf } from "./identity.mjs";
import { boot } from "./bootstrap-hooks.mjs";
import { khatmahCall, khatmahError } from "./khatmah-api.mjs";
import { enqueueEdge } from "./notification-outbox.mjs";
import { manageScreen } from "./organizer.mjs";
import { linkFor, loadMine, zkReplaceHash } from "./session.mjs";
import { refresh } from "./state-sync.mjs";
import { appConfirm, appCopyFallback, closeLayer, toast } from "./ui.mjs";
import { closeTopMenu, showTopMenu } from "./views.mjs";

const RPC={take:["khatmah_take"],free:["khatmah_release"],done:["khatmah_done",true],undone:["khatmah_done",false]};
let actionBusy=false;
/* فعل الجزء: لصاحبه، وللمشرف في جزء غيره بعد أن يُسأل باسم صاحبه صراحة.
   button: الزر الذي بدأ الفعل، يُظهر الانتظار حتى يرجع الخادم. */
export async function act(a,i,button){
  const num=i+1;
  const j=appState.state.juz[i];
  const mine=!!j.ownerId&&j.ownerId===(appState.viewer&&appState.viewer.id);
  const o=j.ownerId?memberOf(j.ownerId):null;

  if(!mine&&o){
    if(a==="done"&&!await appConfirm(`هل أتمّ ${o.name} الجزء ${ar(num)} فعلًا؟\nسيتوقف تذكيره به، وتصله رسالة شكر.`,{title:"تأكيد القراءة",ok:"نعم، أتمّه"})) return;
    if(a==="undone"&&!await appConfirm(`سيعود الجزء ${ar(num)} إلى «لم يُتمّ» باسم ${o.name}، ويعود تذكيره به.`,{title:"إعادة حالة الجزء",ok:"أعده"})) return;
    if(a==="free"&&!await appConfirm(`سيُحرَّر الجزء ${ar(num)} من ${o.name} ويعود متاحًا للجميع.`,{title:"تحرير الجزء",ok:"حرّر الجزء",danger:true})) return;
  }

  if(actionBusy) return;
  actionBusy=true;
  let ownerId=j.ownerId;
  const unreadBefore=appState.state.juz.filter(x=>x.status!=="done").length;
  try{
    const [fn,done]=RPC[a];
    let r;
    try{ r=await khatmahCall(fn,done===undefined?{p_code:appState.code,p_num:num}:{p_code:appState.code,p_num:num,p_done:done},button); }
    catch(e){ return toast(khatmahError(e)); }
    if(!r||!r.ok){ await refresh(); return toast(khatmahError(r)); }
    if(r.ownerId) ownerId=r.ownerId;

    closeLayer();
    const loaded=await refresh();
    if(a==="take"||a==="free") loadMine();

    if(a==="done"){
      /* تحفظ الرسالة محليًا إن انقطع الاتصال، ثم تُعاد محاولتها تلقائيًا. */
      enqueueEdge("notify-done",{code: appState.code,id:ownerId,num},
        `notify:${appState.code}:${appState.state.roundNo||1}:${ownerId}:${num}:done`);
      const left=loaded&&appState.state
        ?appState.state.juz.filter(x=>x.status!=="done").length
        :Math.max(0,unreadBefore-1);
      if(left===0){
        /* اكتملت الثلاثون، فيُبلَّغ الجميع تلقائيًا. */
        enqueueEdge("announce",{kind:"done",code: appState.code},
          `announce:${appState.code}:${appState.state.roundNo||1}:done`);
      }
      loadMine();
      toast(left===0?"تمّت الختمة، تقبّل الله"
        :mine?`تقبّل الله. بقي ${ar(left)} جزءًا`:`سُجّل جزء ${o?o.name:""}`);
    }else if(a==="take") toast("حُجز الجزء، يسّر الله قراءته");
  }finally{ actionBusy=false; }
}

export function copyLink(){
  const url=linkFor(appState.code);
  navigator.clipboard.writeText(url).then(()=>toast("نُسخ الرابط"))
    .catch(()=>appCopyFallback("نسخ رابط الختمة",url));
}

/* دعوة الختمة: ورقة المشاركة في الهاتف إن وُجدت، وإلا نسخ رسالة فيها الأجزاء المتاحة والرابط. */
export function shareText(){
  const st=appState.state;
  const free=st.juz.map((j,i)=>j.status==="free"?i+1:null).filter(Boolean);
  const done=st.juz.filter(j=>j.status==="done").length;
  const msg=`${st.title}${st.dedication?"\nعلى نية: "+st.dedication:""}
تنتهي: ${fmtG(st.endDate)}، ${fmtH(st.endDate)}
تمّت قراءة ${done} من 30 جزءًا.
${free.length?"الأجزاء المتاحة: "+free.join("، "):"اكتملت الحجوزات، بارك الله فيكم."}
انضم واحجز جزءك: ${linkFor(appState.code)}`;
  if(typeof navigator.share==="function"){
    navigator.share({title:st.title,text:msg}).catch(()=>{});
    return;
  }
  navigator.clipboard.writeText(msg).then(()=>toast("نُسخت الدعوة، أرسلها للمجموعة"))
    .catch(()=>appCopyFallback("نسخ دعوة الختمة",msg));
}

export function handleTopMenuClick(e){
  const mine=e.target.closest("[data-top-mine]");
  if(mine){closeTopMenu();zkReplaceHash(mine.dataset.topMine);boot();return;}
  const action=e.target.closest("[data-top-action]")?.dataset.topAction;
  if(!action) return;
  if(action==="mine"){showTopMenu("mine");return;}
  if(action==="account"){showTopMenu("account");return;}
  closeTopMenu();
  if(action==="history") historyDialog();
  else if(action==="rename") renameDialog();
  else if(action==="reminder") reminderDialog();
  else if(action==="manage") manageScreen();
  else if(action==="leave") leaveDialog();
}
