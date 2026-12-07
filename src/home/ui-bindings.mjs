/* ===================== الربط بالواجهة ===================== */
import { goHome } from "./account.mjs";
import { act, copyLink, shareText } from "./actions.mjs";
import { appState } from "./app-state.mjs";
import { askKhatmahCode, joinKhatmahCard, openSheet, reminderDialog } from "./dialogs.mjs";
import { ar, fmtG, fmtH, norm } from "./format.mjs";
import { deadlineDialog, zTick } from "./khatmah-deadline.mjs";
import { boot } from "./bootstrap-hooks.mjs";
import { khatmahCall, khatmahError } from "./khatmah-api.mjs";
import { onCreateReady, onJoined, startChannel, startCreate, startJoin, startSignIn } from "./khatmah-join.mjs";
import { extendDialog, manageScreen, memberDialog, newRoundDialog } from "./organizer.mjs";
import { activeKhatmahSet, linkFor, loadMine, zkReplaceHash } from "./session.mjs";
import { refresh } from "./state-sync.mjs";
import { appConfirm, toast } from "./ui.mjs";
import { render } from "./views.mjs";

/* يربطها الإقلاع بعد تقييم كل الوحدات.
   بعد الانضمام: الحالة من الخادم، ثم الجزء الذي اختاره قبل الانضمام إن بقي متاحًا، وإلا الأجزاء المتاحة.
   وحين يكتمل الحساب لإنشاء ختمة: نموذجها. */
export function initBindings(){
onJoined(async ({joined,juz,quiet})=>{
  appState.channel=undefined;
  await refresh();
  loadMine().then(changed=>{ if(changed) render(); });
  if(!appState.viewer){ if(quiet) toast("لم نجد لك عضوية في هذه الختمة بهذا الحساب، فانضم إليها"); return; }
  if(quiet){ toast("أهلًا بك"); return; }
  const j=juz!=null&&appState.state.juz[juz];
  if(j&&j.status==="free"){ openSheet(juz); return toast(joined?"انضممت إلى الختمة":"أنت في هذه الختمة"); }
  if(joined&&appState.state.juz.some(x=>x.status==="free")){
    appState.juzFilter="free"; render();
    document.getElementById("juz-grid")?.scrollIntoView({behavior:"smooth",block:"start"});
  }
  toast(joined?"انضممت إلى الختمة، اختر جزءك":"أنت في هذه الختمة");
});
onCreateReady(()=>{
  zkReplaceHash(""); appState.code=""; appState.state=null; appState.viewer=null;
  appState.screen="create"; render();
});
}

export function bind(){
  const $=id=>document.getElementById(id);

  if($("cd-hms")) zTick();
  if($("deadline-trigger")) $("deadline-trigger").onclick=deadlineDialog;
  document.querySelectorAll("[data-mine]").forEach(b=>b.onclick=()=>{ zkReplaceHash(b.dataset.mine); boot(); });
  if($("btn-new")) $("btn-new").onclick=()=>startCreate();
  document.querySelectorAll("[data-khatmah-card]").forEach(button=>
    button.onclick=()=>joinKhatmahCard(button.dataset.khatmahCard));
  document.querySelectorAll("[data-home]").forEach(b=>b.onclick=goHome);

  if($("btn-join")){
    const go=()=>{
      const c=norm($("f-join").value).toUpperCase();
      if(c.length!==4) return toast("الرمز أربعة محارف");
      zkReplaceHash(c); boot();
    };
    $("btn-join").onclick=go;
    $("f-join").onkeydown=e=>{if(e.key==="Enter")go();};
  }

  if($("f-end")){
    const u=()=>{$("p-fend").textContent=$("f-end").value?`${fmtG($("f-end").value)}، ${fmtH($("f-end").value)}`:"";};
    $("f-end").oninput=u; u();
  }

  if($("btn-create")) $("btn-create").onclick=async()=>{
    const title=norm($("f-title").value),end=$("f-end").value;
    if(!title){ $("f-title").focus(); return toast("اكتب اسم الختمة"); }
    if(!end) return toast("اختر تاريخ الانتهاء");
    let r;
    try{
      r=await khatmahCall("khatmah_create",{p_title:title,p_dedication:norm($("f-ded").value),p_end:end,
        p_hour:+$("f-hour").value,p_minute:+$("f-min").value,
        p_access:document.querySelector('input[name="f-access"]:checked')?.value||"private"},$("btn-create"));
    }catch(e){ return toast(khatmahError(e)); }
    if(r&&r.error==="no_channel") return startCreate();
    if(!r||!r.ok) return toast(khatmahError(r));
    appState.code=r.code; zkReplaceHash(r.code); activeKhatmahSet(r.code,true);
    await refresh(true);
    loadMine();
    appState.screen="share"; render();
  };

  if($("btn-copy")) $("btn-copy").onclick=copyLink;
  if($("btn-native-share")) $("btn-native-share").onclick=()=>
    navigator.share({title:appState.state?appState.state.title:"زاد الخير",url:linkFor(appState.code)}).catch(()=>{});
  if($("btn-enter")) $("btn-enter").onclick=()=>{ appState.screen="main"; render(); };

  if($("btn-k-join")) $("btn-k-join").onclick=()=>startJoin();
  if($("btn-k-code")) $("btn-k-code").onclick=()=>askKhatmahCode();
  if($("btn-k-signin")) $("btn-k-signin").onclick=()=>startSignIn();
  if($("btn-remind")) $("btn-remind").onclick=reminderDialog;
  if($("btn-channel")) $("btn-channel").onclick=()=>startChannel();

  document.querySelectorAll(".cell").forEach(el=>el.onclick=()=>openSheet(+el.dataset.i));
  document.querySelectorAll("[data-sheet]").forEach(el=>el.onclick=()=>openSheet(+el.dataset.sheet));
  document.querySelectorAll("[data-complete]").forEach(b=>b.onclick=async()=>{
    const i=+b.dataset.complete;
    if(!await appConfirm(`هل أتممت قراءة الجزء ${ar(i+1)}؟`,{title:"إتمام الجزء",ok:"نعم، أتممته"}))return;
    act("done",i,b);
  });
  /* الفلتر يبدّل صنفًا على الشبكة فقط، دون إعادة رسم الصفحة. */
  document.querySelectorAll("[data-jf]").forEach(b=>b.onclick=()=>{
    appState.juzFilter=b.dataset.jf;
    $("juz-grid")?.classList.toggle("only-free",appState.juzFilter==="free");
    document.querySelectorAll("[data-jf]").forEach(x=>x.setAttribute("aria-pressed",String(x.dataset.jf===appState.juzFilter)));
  });
  if($("people-panel")) $("people-panel").ontoggle=e=>{appState.peopleOpen=e.target.open;};
  document.querySelectorAll("[data-member]").forEach(b=>b.onclick=()=>memberDialog(b.dataset.member));

  if($("btn-share")) $("btn-share").onclick=shareText;
  if($("btn-manage")) $("btn-manage").onclick=manageScreen;
  if($("btn-next")) $("btn-next").onclick=newRoundDialog;
  if($("btn-extend")) $("btn-extend").onclick=extendDialog;
}
