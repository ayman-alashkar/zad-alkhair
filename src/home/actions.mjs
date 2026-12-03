/* ===================== الأفعال ===================== */
import { rpcFrom } from "./api.mjs";
import { appState } from "./app-state.mjs";
import { historyDialog } from "./dialogs.mjs";
import { ar, fmtG, fmtH } from "./format.mjs";
import { cKey, deviceId, memberOf, orgCode, vKey } from "./identity.mjs";
import { boot } from "./bootstrap-hooks.mjs";
import { enqueueEdge } from "./notification-outbox.mjs";
import { askReminderHour, leaveDialog } from "./organizer.mjs";
import { activeKhatmahForget, linkFor, zkReplaceHash } from "./session.mjs";
import { refresh } from "./state-sync.mjs";
import { linkTelegram } from "./telegram.mjs";
import { appConfirm, appCopyFallback, closeLayer, toast } from "./ui.mjs";
import { closeTopMenu, render, showTopMenu } from "./views.mjs";
let actionBusy=false;
/* button: الزر الذي بدأ الفعل، يُظهر الانتظار حتى يرجع الخادم. */
export async function act(a,i,button){
  const num=i+1;
  const j=appState.state.juz[i];
  const mine=j.ownerId===appState.viewer.id;
  const o=j.ownerId?memberOf(j.ownerId):null;

  /* حين يتصرّف المنظّم في جزء غيره، يُسأل باسم صاحبه صراحةً */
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
    try{
      let r;
      if(a==="take")        r=await rpcFrom(button,"claim_juz",{p_code:appState.code,p_id:appState.viewer.id,p_num:num,p_device:deviceId()});
      else if(a==="free")   r=await rpcFrom(button,"release_juz",{p_code:appState.code,p_id:appState.viewer.id,p_num:num,p_org_code:orgCode(),p_device:deviceId()});
      else if(a==="done")   r=await rpcFrom(button,"set_done",{p_code:appState.code,p_id:appState.viewer.id,p_num:num,p_done:true,p_org_code:orgCode(),p_device:deviceId()});
      else if(a==="undone") r=await rpcFrom(button,"set_done",{p_code:appState.code,p_id:appState.viewer.id,p_num:num,p_done:false,p_org_code:orgCode(),p_device:deviceId()});
      if(r&&!r.ok){ await refresh(); return r.handled?undefined:toast(r.error||"تعذّر التنفيذ"); }
      if(r&&r.ownerId) ownerId=r.ownerId;
    }catch(e){ return toast("تعذّر الاتصال"); }

    closeLayer();
    const loaded=await refresh();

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
      toast(left===0?"تمّت الختمة، تقبّل الله"
        :mine?`تقبّل الله. بقي ${ar(left)} جزءًا`:`سُجّل جزء ${o?o.name:""}`);
    }
  }finally{ actionBusy=false; }
}

export function copyLink(){
  const url=linkFor(appState.code);
  navigator.clipboard.writeText(url).then(()=>toast("نُسخ الرابط"))
    .catch(()=>appCopyFallback("نسخ رابط الدعوة",url));
}

export function shareText(){
  const free=appState.state.juz.map((j,i)=>j.status==="free"?i+1:null).filter(Boolean);
  const done=appState.state.juz.filter(j=>j.status==="done").length;
  const msg=`${appState.state.title}${appState.state.dedication?"\nعلى نية: "+appState.state.dedication:""}
تنتهي: ${fmtG(appState.state.endDate)} — ${fmtH(appState.state.endDate)}
تمّت قراءة ${done} من 30 جزءًا.
${free.length?"الأجزاء المتاحة: "+free.join("، "):"اكتملت الحجوزات، بارك الله فيكم."}
ادخل واحجز جزءك: ${linkFor(appState.code)}`;
  navigator.clipboard.writeText(msg).then(()=>toast("نُسخت الرسالة، أرسلها للمجموعة"))
    .catch(()=>appCopyFallback("نسخ رسالة الدعوة",msg));
}

function logoutCurrent(){
  localStorage.removeItem(vKey()); localStorage.removeItem(cKey());
  activeKhatmahForget(appState.code);
  clearInterval(appState.lkTimer); appState.lkTimer=null; appState.linking=false;
  appState.viewer=null;appState.gateName="";closeTopMenu();closeLayer();appState.screen="gate";render();
}
function reminderFromAccountMenu(){
  /* في الختمة العامة لكل مشارك ساعة تذكير خاصة به؛
     لذلك يبدأ التفعيل وإعادة التفعيل دائمًا باختيار الساعة. */
  if(appState.state&&appState.state.accessType==="public") askReminderHour();
  else linkTelegram();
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
  else if(action==="reminder") reminderFromAccountMenu();
  else if(action==="logout") logoutCurrent();
  else if(action==="leave") leaveDialog();
}
