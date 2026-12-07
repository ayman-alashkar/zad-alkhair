/* «الإشعارات»: كل ما وصل صاحب الحساب من الختمات (التذكيرات، ورسائل المشرف، واكتمال الختمة،
   والدورة الجديدة، وإنهاء الختمة، والخواطر)، بنصّه الكامل، في شاشة من «المزيد».
   النمط المعروف: نقطة حمراء على زر «المزيد» حين يصل جديد لم تُفتح الشاشة بعده، وغير المقروء مميَّز
   حتى يُضغط. والضغط على إشعار يفتح ختمته. وإشعار التطبيق يفتح هذه الشاشة عليه (?inbox=<المعرّف>).
   ما يُحفظ وكيف: supabase/migrations/20261210000000_notifications_inbox.sql. */
import { accountRpc, accountSession } from "../shared/account-session.mjs";
import { holdBusy } from "../shared/press.mjs";
import { appState } from "./app-state.mjs";
import { boot, zkArmRootGuard, zkHideLaunch } from "./bootstrap-hooks.mjs";
import { ar, esc } from "./format.mjs";
import { zkReplaceHash } from "./session.mjs";
import { toast } from "./ui.mjs";

const SEEN_KEY="zad:inbox-seen";
const $=id=>document.getElementById(id);
const screen=()=>$("zn-screen");
export const znIsOpen=()=>{ const s=screen(); return !!(s&&!s.hidden); };

/* ── النقطة الحمراء ── */
let unread=0;
export async function inboxRefreshDot(){
  const item=$("zt-inbox");
  if(!accountSession()){
    unread=0;
    if(item) item.hidden=true;
    paintDot(false,false);
    return;
  }
  if(item) item.hidden=false;
  let r=null;
  try{ r=await accountRpc("inbox_unread"); }catch(_){ return; }
  unread=Number(r&&r.count)||0;
  let seen="";
  try{ seen=localStorage.getItem(SEEN_KEY)||""; }catch(_){ }
  const fresh=unread>0&&(!seen||(r.latest&&new Date(r.latest)>new Date(seen)));
  paintDot(fresh,unread>0);
}
function paintDot(onMenu,onItem){
  const d=$("zt-menu-dot"),i=$("zt-inbox-dot"),btn=$("zt-menu-btn");
  if(d) d.hidden=!onMenu;
  if(i) i.hidden=!onItem;
  if(btn) btn.setAttribute("aria-label",onMenu?"المزيد، فيه إشعارات جديدة":"المزيد");
}

/* ── الوقت النسبي ── */
function when(iso){
  const t=new Date(iso),diff=(Date.now()-t)/1000;
  if(diff<60) return "الآن";
  const m=Math.round(diff/60);
  if(m<60) return m===1?"قبل دقيقة":m===2?"قبل دقيقتين":m<=10?`قبل ${ar(m)} دقائق`:`قبل ${ar(m)} دقيقة`;
  const h=Math.round(m/60);
  if(h<24) return h===1?"قبل ساعة":h===2?"قبل ساعتين":h<=10?`قبل ${ar(h)} ساعات`:`قبل ${ar(h)} ساعة`;
  try{ return ar(t.toLocaleTimeString("ar",{hour:"numeric",minute:"2-digit",numberingSystem:"latn"})); }catch(_){ return ""; }
}
function dayOf(iso){
  const d=new Date(iso),today=new Date();today.setHours(0,0,0,0);
  const day=new Date(d);day.setHours(0,0,0,0);
  const n=Math.round((today-day)/86400000);
  if(n<=0) return "اليوم";
  if(n===1) return "أمس";
  if(n<7) return "هذا الأسبوع";
  return "أقدم";
}
function dateOf(iso){
  try{ return new Date(iso).toLocaleDateString("ar",{weekday:"long",day:"numeric",month:"long"}); }catch(_){ return ""; }
}

/* ── البطاقة ── */
const ICON={
  reminder:'<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  message:'<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="m4.5 7.5 7.5 5.5 7.5-5.5"/>',
  done_part:'<path d="M4.5 6.5c2.5-1.3 5-1.3 7.5.5 2.5-1.8 5-1.8 7.5-.5v12c-2.5-1.3-5-1.3-7.5.5-2.5-1.8-5-1.8-7.5-.5Z"/><path d="m9 12 2 2 4-4"/>',
  done_khatmah:'<path d="M12 2.8l2.2 2.4 3.2-.4.4 3.2 2.4 2.2-2.4 2.2-.4 3.2-3.2-.4L12 17.6l-2.2-2.4-3.2.4-.4-3.2L3.8 10.2l2.4-2.2.4-3.2 3.2.4Z"/><path d="m9.2 10.4 2 2 3.8-4"/>',
  new_round:'<path d="M19.5 12a7.5 7.5 0 0 1-13 5.1M4.5 12a7.5 7.5 0 0 1 13-5.1"/><path d="M17.5 3.5v3.4h-3.4M6.5 20.5v-3.4h3.4"/>',
  ended:'<circle cx="12" cy="12" r="8.5"/><path d="M9 12h6"/>',
  share:'<path d="M5 17.5V11a4 4 0 0 1 4-4M13 17.5V11a4 4 0 0 1 4-4"/><path d="M5 17.5h4v-4H5zM13 17.5h4v-4h-4z"/>'
};
const KIND_LABEL={reminder:"تذكير",done_part:"أتممت جزءًا",message:"رسالة من المشرف",done_khatmah:"اكتملت الختمة",new_round:"ختمة جديدة",ended:"انتهت الختمة",share:"خاطرة"};
function card(n,focus){
  const full=n.kind==="message"||n.kind==="share";
  /* رسالة المشرف عنوانها اسم الختمة: لا يتكرّر في السطر الأعلى. */
  const where=n.khatmahTitle&&n.khatmahTitle!==n.title?n.khatmahTitle:"";
  return `<button class="zn-card${n.read?"":" is-new"}${n.id===focus?" is-focus":""} zn-${esc(n.kind)}" type="button" data-id="${esc(n.id)}" data-code="${esc(n.code||"")}" data-kind="${esc(n.kind)}">
    <span class="zn-icon" aria-hidden="true"><svg viewBox="0 0 24 24">${ICON[n.kind]||ICON.reminder}</svg></span>
    <span class="zn-main">
      <span class="zn-meta"><span class="zn-kind">${esc(KIND_LABEL[n.kind]||"")}</span>${where?`<span class="zn-sep" aria-hidden="true">·</span><span class="zn-where">${esc(where)}</span>`:""}
        <time class="zn-time" datetime="${esc(n.at)}" title="${esc(dateOf(n.at))}">${esc(when(n.at))}</time></span>
      <span class="zn-title">${esc(n.title)}</span>
      ${n.body?`<span class="zn-text${full?" is-full":""}">${esc(n.body)}</span>`:""}
    </span>
    ${n.read?"":'<span class="zn-new" aria-label="لم يُقرأ"></span>'}
  </button>`;
}

/* ── الشاشة ── */
let items=[],more=false,focusId=null;
function paint(){
  const body=$("zn-body");
  if(!body) return;
  if(!items.length){
    body.innerHTML=`<div class="zn-empty">
        <span class="zn-empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24">${ICON.reminder}</svg></span>
        <h3>لا إشعارات بعد</h3>
        <p>حين تنضم إلى ختمة تجد هنا تذكيراتك ورسائل مشرفها وأخبارها.</p></div>`;
    return;
  }
  let html="",group="";
  for(const n of items){
    const g=dayOf(n.at);
    if(g!==group){ html+=`<h3 class="zn-day">${g}</h3>`; group=g; }
    html+=card(n,focusId);
  }
  const anyNew=items.some(n=>!n.read);
  body.innerHTML=`${anyNew?'<div class="zn-tools"><button class="zn-all" id="zn-all" type="button">علّم الكل مقروءًا</button></div>':""}
    <div class="zn-list">${html}</div>
    ${more?'<button class="zc-cancel zn-more" id="zn-more" type="button">إشعارات أقدم</button>':""}`;
  body.querySelectorAll(".zn-card").forEach(b=>b.onclick=()=>openItem(b));
  const all=$("zn-all");
  if(all) all.onclick=async()=>{
    const done=holdBusy(all);
    try{ await accountRpc("inbox_read",{p_id:null}); items=items.map(n=>({...n,read:true})); }catch(_){ toast("تعذّر الآن، حاول بعد قليل"); }
    done(); paint(); inboxRefreshDot();
  };
  const m=$("zn-more");
  if(m) m.onclick=async()=>{
    const done=holdBusy(m);
    try{
      const r=await accountRpc("inbox_list",{p_before:items[items.length-1].at});
      const next=Array.isArray(r&&r.items)?r.items:[];
      items=items.concat(next); more=next.length===50;
    }catch(_){ toast("تعذّر الآن، حاول بعد قليل"); }
    done(); paint();
  };
  if(focusId) requestAnimationFrame(()=>body.querySelector(".zn-card.is-focus")?.scrollIntoView({block:"center",behavior:"smooth"}));
}

/* الضغط على إشعار: يُعلَّم مقروءًا ويُفتح ما يخصّه (ختمته)، إلا ختمة انتهت فلا شيء يُفتح. */
async function openItem(b){
  const id=b.dataset.id,code=b.dataset.code,kind=b.dataset.kind;
  const n=items.find(x=>x.id===id);
  if(n&&!n.read){
    n.read=true;
    accountRpc("inbox_read",{p_id:id}).then(()=>inboxRefreshDot()).catch(()=>{});
  }
  if(kind==="ended"||!code){ paint(); return; }
  znClose();
  zkHideLaunch();
  zkReplaceHash(code);
  appState.peekId="";
  boot();
}

export async function openInbox(focus=null){
  const s=screen();
  if(!s) return;
  if(!accountSession()) return;
  focusId=focus;
  if(s.hidden){ s.hidden=false; document.body.classList.add("zn-open"); zkArmRootGuard(); }
  $("zn-body").innerHTML='<div class="zn-list">'+'<div class="zn-card zn-skeleton" aria-hidden="true"></div>'.repeat(3)+"</div>";
  let r=null;
  try{ r=await accountRpc("inbox_list"); }catch(_){ }
  if(!znIsOpen()) return;
  if(!r){ $("zn-body").innerHTML='<p class="zc-note">تعذّر تحميل الإشعارات الآن.</p>'; return; }
  items=Array.isArray(r.items)?r.items:[];
  more=items.length===50;
  try{ localStorage.setItem(SEEN_KEY,new Date().toISOString()); }catch(_){ }
  /* الإشعار الذي فُتح من الهاتف قد قُرئ بفتحه. */
  if(focus){
    const n=items.find(x=>x.id===focus);
    if(n&&!n.read){ n.read=true; accountRpc("inbox_read",{p_id:focus}).catch(()=>{}); }
  }
  paint();
  inboxRefreshDot();
}

export function znClose(){
  const s=screen();
  if(!s||s.hidden) return false;
  s.hidden=true;
  document.body.classList.remove("zn-open");
  focusId=null;
  return true;
}

/* إشعار التطبيق يفتح الصفحة على نسخته: ?inbox=<المعرّف> يُحذف من العنوان فورًا. */
function takeInboxParam(){
  try{
    const url=new URL(location.href);
    const id=url.searchParams.get("inbox");
    if(id===null) return "";
    url.searchParams.delete("inbox");
    history.replaceState(history.state,"",url.href);
    return /^[0-9a-f-]{36}$/i.test(id)?id.toLowerCase():"";
  }catch(_){ return ""; }
}

export function initInbox(){
  $("zt-inbox")?.addEventListener("click",()=>{
    $("zt-menu").hidden=true;
    $("zt-menu-btn")?.setAttribute("aria-expanded","false");
    openInbox();
  });
  $("zn-back")?.addEventListener("click",znClose);
  navigator.serviceWorker?.addEventListener("message",e=>{
    const d=e.data;
    if(d&&d.type==="zad:open-inbox"&&/^[0-9a-f-]{36}$/i.test(String(d.id))) openInbox(String(d.id).toLowerCase());
  });
  const focus=takeInboxParam();
  if(focus) openInbox(focus);
  inboxRefreshDot();
  document.addEventListener("visibilitychange",()=>{ if(document.visibilityState==="visible") inboxRefreshDot(); });
  setInterval(()=>{ if(document.visibilityState==="visible") inboxRefreshDot(); },5*60*1000);
}
