/* ===================== إدارة الختمة (للمشرف) =====================
   المشرف مالك الختمة، يعرفه الخادم من حسابه: لا رمز ولا جهاز. كل ما يخصّه هنا: إدارة الختمة
   (الإعدادات والأسماء والرسائل والدورة الجديدة ونقل الإشراف والإنهاء)، ونافذة كل مشارك،
   وإسناد الأجزاء. */
import { goHome } from "./account.mjs";
import { busy } from "../shared/press.mjs";
import { appState } from "./app-state.mjs";
import { JUZ } from "./content.mjs";
import { ar, esc, fmtG, fmtH, norm, plusDays, todayISO } from "./format.mjs";
import { isOrganizer, memberOf } from "./identity.mjs";
import { edgeError, khatmahCall, khatmahEdge, khatmahError } from "./khatmah-api.mjs";
import { enqueueEdge } from "./notification-outbox.mjs";
import { activeKhatmahForget, loadMine, mineForget } from "./session.mjs";
import { refresh } from "./state-sync.mjs";
import { appConfirm, closeLayer, modal, toast } from "./ui.mjs";
import { hourPicker } from "./views.mjs";

/* الرسائل تنتظر تيليغرام لكل مشارك، فمهلتها أطول من بقية الطلبات. */
const GROUP_TIMEOUT=60000;
const members=()=>appState.state.members||[];
const avatar=m=>`<span class="avatar">${esc(norm(m.name).charAt(0)||"؟")}</span>`;
const juzOf=id=>appState.state.juz.filter(j=>j.ownerId===id);
const kindTag=m=>m.kind==="managed"?'<span class="tag ex">تديره أنت</span>':m.quiet?'<span class="tag warn">لا يصله تذكير</span>':"";
/* من تصله رسالة المشرف: عضو له طريق تذكير. */
const reachable=m=>m.kind!=="managed"&&!m.quiet;

async function call(fn,args,button){
  try{
    const r=await khatmahCall(fn,{p_code:appState.code,...args},button);
    if(!r||!r.ok){ toast(khatmahError(r)); return null; }
    return r;
  }catch(e){ toast(khatmahError(e)); return null; }
}

/* ===================== إسناد جزء ===================== */
export function assignDialog(i){
  const num=i+1,cur=appState.state.juz[i].ownerId;
  const rows=members().map(m=>{
    const n=juzOf(m.id).length;
    return `<button class="asg-row${m.id===cur?" cur":""}" data-to="${esc(m.id)}">
      ${avatar(m)}<span class="asg-name">${esc(m.name)}</span>${kindTag(m)}
      <span class="asg-n">${n?`${ar(n)} ${n===1?"جزء":"أجزاء"}`:"لم يحجز"}</span>
    </button>`;
  }).join("");
  modal(`<div class="display" style="font-size:1.4rem">إسناد الجزء ${ar(num)}</div>
    <p class="hint" style="margin:.6rem 0 1rem">${esc(JUZ[i])}</p>
    <div class="asg-list">${rows}</div>
    <div class="rule" style="margin:1rem 0 .8rem"><i>◆</i></div>
    <p class="seclabel">اسم جديد</p>
    <div class="field-row" style="margin-bottom:.7rem">
      <input id="asg-new" class="field" maxlength="80" placeholder="لمن لا يستعمل التطبيق"></div>
    <div class="actions">
      <button class="btn" id="asg-add">أضفه وأسنده</button>
      <button class="btn quiet" id="asg-no">إغلاق</button></div>
    <p class="hint">الاسم الذي تضيفه تديره أنت، ولا يصله تذكير، فبلّغه بنفسك.</p>`);
  document.getElementById("asg-no").onclick=closeLayer;
  document.querySelectorAll("[data-to]").forEach(b=>b.onclick=async()=>{
    const m=memberOf(b.dataset.to);
    if(!await appConfirm(`سيُسنَد الجزء ${ar(num)} إلى ${m?m.name:""}.`,{title:"إسناد الجزء",ok:"أسنده"})) return;
    await doAssign(num,b.dataset.to,b);
  });
  document.getElementById("asg-add").onclick=async e=>{
    const nm=norm(document.getElementById("asg-new").value);
    if(!nm) return toast("اكتب الاسم");
    const added=await call("khatmah_add_name",{p_name:nm},e.currentTarget);
    if(added) await doAssign(num,added.id,e.currentTarget);
  };
}
async function doAssign(num,to,button){
  const r=await call("khatmah_assign",{p_num:num,p_mid:to},button);
  if(!r) return;
  const m=memberOf(to);
  closeLayer(); await refresh();
  toast(m&&reachable(m)?`أُسنِد إلى ${r.name}`:`أُسنِد إلى ${r.name}، فبلّغه بنفسك`);
}

/* ===================== نافذة المشارك ===================== */
export function memberDialog(id){
  const m=memberOf(id); if(!m) return;
  const n=juzOf(id).length,d=juzOf(id).filter(j=>j.status==="done").length;
  const status=m.kind==="managed"?"اسم تديره أنت":m.kind==="telegram"?"لم يدخل بحسابه بعد":m.quiet?"لا يصله تذكير":"يصله التذكير";
  const act=(id,title,sub,cls="")=>`<button class="mact${cls}" id="${id}"><b>${title}</b><span>${sub}</span></button>`;
  const accounts=members().filter(x=>x.kind==="account"&&x.id!==id);
  modal(`<div class="mhead">
      <span class="avatar big">${esc(norm(m.name).charAt(0)||"؟")}</span>
      <div>
        <div class="display" style="font-size:1.35rem">${esc(m.name)}</div>
        <p class="hint" style="margin:0">${n?`أتمّ ${ar(d)} من ${ar(n)} ${n===1?"جزء":"أجزاء"}`:"لم يحجز جزءًا بعد"} · ${status}</p>
      </div></div>
    <div class="mlist">
      ${reachable(m)?act("m-msg","أرسل له رسالة","تصله بطريقة تذكيره"):""}
      ${m.kind==="managed"?act("m-rename","غيّر الاسم","كما يظهر في الختمة"):""}
      ${m.kind!=="account"&&accounts.length?act("m-merge","ادمجه في مشارك","إن انضم صاحبه بحسابه: تنتقل أجزاؤه وسجلّه إليه"):""}
      ${m.kind==="account"?act("m-owner","اجعله مشرف الختمة","تصير أنت مشاركًا كغيرك"):""}
      ${act("m-remove","احذفه من الختمة","تعود أجزاؤه متاحة للجميع"," danger")}
    </div>
    <div class="actions" style="margin-top:1rem"><button class="btn quiet" id="m-close">إغلاق</button></div>`);
  const on=(x,fn)=>{ const el=document.getElementById(x); if(el) el.onclick=fn; };
  on("m-close",closeLayer);
  on("m-msg",()=>messageDialog(id,m.name));
  on("m-rename",()=>renameManaged(id));
  on("m-merge",()=>mergeDialog(id));
  on("m-owner",()=>transferTo(id));
  on("m-remove",()=>removeDialog(id));
}

function renameManaged(id){
  const m=memberOf(id); if(!m) return;
  modal(`<div class="display" style="font-size:1.4rem">تغيير الاسم</div>
    <div class="field-row" style="margin-top:1rem"><input id="mn-name" class="field" maxlength="80" value="${esc(m.name)}"></div>
    <div class="actions"><button class="btn gold" id="mn-go">حفظ</button><button class="btn quiet" id="mn-no">إلغاء</button></div>`);
  const field=document.getElementById("mn-name");
  document.getElementById("mn-no").onclick=()=>memberDialog(id);
  document.getElementById("mn-go").onclick=async e=>{
    const name=norm(field.value);
    if(!name) return toast("اكتب الاسم");
    if(!await call("khatmah_rename",{p_mid:id,p_name:name},e.currentTarget)) return;
    closeLayer(); await refresh(); toast("حُفظ الاسم");
  };
  field.focus();field.select();
}

function mergeDialog(fromId){
  const from=memberOf(fromId); if(!from) return;
  const into=members().filter(x=>x.kind==="account"&&x.id!==fromId);
  modal(`<div class="display" style="font-size:1.4rem">دمج «${esc(from.name)}»</div>
    <p class="hint" style="margin:.6rem 0 1rem">اختر المشارك الذي انضم بحسابه، فتنتقل إليه أجزاء «${esc(from.name)}» وسجلّ قراءته، ثم يُحذف هذا الاسم.</p>
    <div class="asg-list">${into.map(m=>`<button class="asg-row" data-into="${esc(m.id)}">${avatar(m)}<span class="asg-name">${esc(m.name)}</span></button>`).join("")}</div>
    <div class="actions" style="margin-top:1rem"><button class="btn quiet" id="mg-no">إلغاء</button></div>`);
  document.getElementById("mg-no").onclick=()=>memberDialog(fromId);
  document.querySelectorAll("[data-into]").forEach(b=>b.onclick=async()=>{
    const to=memberOf(b.dataset.into);
    if(!await appConfirm(`تنتقل أجزاء «${from.name}» وسجلّه إلى «${to?to.name:""}»، ويُحذف اسم «${from.name}».`,{title:"دمج",ok:"ادمج"})) return;
    const r=await call("khatmah_merge",{p_from:fromId,p_into:b.dataset.into},b);
    if(!r) return;
    closeLayer(); await refresh();
    toast(r.moved?`دُمج في ${r.name}، وانتقل ${ar(r.moved)} ${r.moved===1?"جزء":"أجزاء"}`:`دُمج في ${r.name}`);
  });
}

function removeDialog(id){
  const m=memberOf(id); if(!m) return;
  const n=juzOf(id).length,d=juzOf(id).filter(j=>j.status==="done").length;
  modal(`<div class="display" style="font-size:1.4rem">حذف «${esc(m.name)}»</div>
    <p class="hint" style="margin:.7rem 0 .9rem">يُحذف من المشاركين مع سجلّ قراءته في هذه الختمة.</p>
    ${n?`<p class="warnbox">يحمل ${ar(n)} ${n===1?"جزءًا":"أجزاء"}${d?`، أتمّ منها ${ar(d)}`:""}، وستعود كلها متاحة.</p>`:""}
    ${m.kind==="account"?'<p class="hint">وله أن ينضم من جديد من رابط الختمة.</p>':""}
    <div class="actions"><button class="btn danger" id="rm-go">احذفه</button><button class="btn quiet" id="rm-no">إلغاء</button></div>`);
  document.getElementById("rm-no").onclick=()=>memberDialog(id);
  document.getElementById("rm-go").onclick=async e=>{
    const r=await call("khatmah_remove",{p_mid:id},e.currentTarget);
    if(!r) return;
    closeLayer(); await refresh();
    toast(r.freed?`حُذف ${r.name}، وتحرّرت ${ar(r.freed)} ${r.freed===1?"جزء":"أجزاء"}`:`حُذف ${r.name}`);
  };
}

/* ===================== الرسائل ===================== */
export function messageDialog(id,name){
  const all=!id;
  const n=members().filter(m=>reachable(m)&&m.id!==(appState.viewer&&appState.viewer.id)).length;
  modal(`<div class="display" style="font-size:1.4rem">${all?"رسالة إلى المشاركين":"رسالة إلى "+esc(name)}</div>
    <p class="hint" style="margin:.6rem 0 .9rem">${all
      ?`تصل ${ar(n)} ${n===1?"مشاركًا":"من المشاركين"} بطريقة تذكير كلٍّ منهم. والأسماء التي تديرها لا تصلها.`
      :"تصله بطريقة تذكيره، تحت عنوان الختمة."}</p>
    <div class="field-row"><textarea id="msg-text" class="field msgbox" rows="6" maxlength="3800" placeholder="اكتب رسالتك…"></textarea></div>
    <div class="actions"><button class="btn gold" id="msg-go">أرسل</button><button class="btn quiet" id="msg-no">إلغاء</button></div>`);
  const ta=document.getElementById("msg-text"); ta.focus();
  document.getElementById("msg-no").onclick=()=>all?manageScreen():memberDialog(id);
  document.getElementById("msg-go").onclick=async()=>{
    const t=ta.value.trim();
    if(!t) return toast("اكتب الرسالة");
    if(all&&!await appConfirm(`ستصل الرسالة ${ar(n)} ${n===1?"مشاركًا":"من المشاركين"}.`,{title:"رسالة إلى المشاركين",ok:"أرسل"})) return;
    try{
      const r=await busy(document.getElementById("msg-go"),
        khatmahEdge("send-message",{code:appState.code,to:id||null,text:t},{timeout:GROUP_TIMEOUT}));
      closeLayer();
      toast(r.sent?`وصلت ${ar(r.sent)} ${r.sent===1?"رسالة":"رسائل"}`:"لم تصل أي رسالة");
    }catch(e){
      /* انقطاع بلا رد قد يأتي بعد أن خرجت الرسائل، فلا نقول «تعذّر» ولا نشجع على التكرار. */
      toast(e&&e.status?edgeError(e)
        :navigator.onLine===false?"تعذّر الاتصال":"لم يصل الرد، وربما خرجت الرسائل. تأكد قبل الإعادة");
    }
  };
}

/* ===================== إدارة الختمة ===================== */
export function manageScreen(){
  if(!isOrganizer()) return;
  const st=appState.state;
  const pub=st.accessType==="public";
  modal(`<div class="display" style="font-size:1.5rem">إدارة الختمة</div>
    <section class="mg-sec">
      <h4 class="mg-title">الإعدادات</h4>
      <div class="field-row"><label for="s-title">اسم الختمة</label>
        <input id="s-title" class="field" maxlength="120" value="${esc(st.title)}"></div>
      <div class="field-row"><label for="s-ded">على نية</label>
        <input id="s-ded" class="field" maxlength="500" value="${esc(st.dedication||"")}"></div>
      <fieldset class="access-picker"><legend>من يراها</legend><div class="access-options">
        <label class="access-option"><input type="radio" name="s-access" value="private"${pub?"":" checked"}>
          <span class="access-option-body"><b>خاصة</b><small>لا يصلها إلا من معه رابطها.</small></span></label>
        <label class="access-option"><input type="radio" name="s-access" value="public"${pub?" checked":""}>
          <span class="access-option-body"><b>عامة</b><small>تظهر في «الختمات الجارية».</small></span></label>
      </div></fieldset>
      <div class="dtgrid">
        <div class="dtcell"><label for="s-end">تنتهي في</label>
          <input id="s-end" class="field" type="date" value="${st.endDate}"><p class="dtprev" id="p-end"></p></div>
        <div class="dtcell"><label for="s-hour">التذكير اليومي</label>${hourPicker("s",st.reminderHour,st.reminderMinute??0)}
          <p class="dtprev">ولكل مشارك أن يغيّره لنفسه</p></div>
      </div>
      <button class="btn gold wide" id="s-save">حفظ الإعدادات</button>
    </section>
    <section class="mg-sec">
      <h4 class="mg-title">اسم لمن لا يستعمل التطبيق</h4>
      <div class="mg-inline"><input id="s-name" class="field" maxlength="80" placeholder="مثل: أبو طارق">
        <button class="btn" id="s-add">أضف</button></div>
      <p class="hint">تحجز له وتعلّم أجزاءه نيابة عنه من لوحة الجزء. وإن انضم صاحبه بحسابه لاحقًا، ادمج اسمه فيه من قائمة المشاركين.</p>
    </section>
    <section class="mg-sec mg-list">
      <button class="mact" id="s-msg"><b>رسالة إلى المشاركين</b><span>تصلهم بطريقة تذكير كلٍّ منهم</span></button>
      <button class="mact" id="s-next"><b>ابدأ ختمة جديدة</b><span>تُفتح الأجزاء الثلاثون من جديد، ويبقى المشاركون</span></button>
      <button class="mact" id="s-transfer"><b>انقل الإشراف</b><span>إلى مشارك انضم بحسابه</span></button>
      <button class="mact danger" id="s-del"><b>أنهِ الختمة</b><span>تُحذف نهائيًا، ويُبلَّغ المشاركون</span></button>
    </section>
    <div class="actions"><button class="btn quiet" id="s-close">إغلاق</button></div>`,"mg-modal");
  const $=id=>document.getElementById(id);
  const upd=()=>{ $("p-end").textContent=$("s-end").value?`${fmtG($("s-end").value)}، ${fmtH($("s-end").value)}`:""; };
  $("s-end").oninput=upd; upd();
  $("s-close").onclick=closeLayer;
  $("s-save").onclick=async e=>{
    if(!$("s-end").value) return toast("اختر تاريخ الانتهاء");
    const r=await call("khatmah_settings",{p_title:norm($("s-title").value),p_dedication:norm($("s-ded").value),
      p_end:$("s-end").value,p_hour:+$("s-hour").value,p_minute:+$("s-min").value,
      p_access:document.querySelector('input[name="s-access"]:checked')?.value||"private"},e.currentTarget);
    if(!r) return;
    closeLayer(); await refresh(); loadMine(); toast("حُفظت الإعدادات");
  };
  const add=async()=>{
    const nm=norm($("s-name").value);
    if(!nm) return toast("اكتب الاسم");
    const r=await call("khatmah_add_name",{p_name:nm},$("s-add"));
    if(!r) return;
    $("s-name").value="";
    await refresh(); toast(`أُضيف «${r.name}»`);
  };
  $("s-add").onclick=add;
  $("s-name").onkeydown=e=>{ if(e.key==="Enter") add(); };
  $("s-msg").onclick=()=>messageDialog(null,"");
  $("s-next").onclick=newRoundDialog;
  $("s-transfer").onclick=transferDialog;
  $("s-del").onclick=endKhatmah;
}

/* نافذة اختيار تاريخ: للختمة الجديدة وللتمديد. */
function datePicker(title,note,okLabel,onOk,back){
  modal(`<div class="display" style="font-size:1.4rem">${title}</div>
    <p class="hint" style="margin:.6rem 0 1.1rem">${note}</p>
    <div class="dtcell" style="margin-bottom:1.1rem"><label for="d-end">تنتهي في</label>
      <input id="d-end" class="field" type="date" value="${plusDays(7)}" min="${todayISO()}">
      <p class="dtprev" id="p-dend"></p></div>
    <div class="actions"><button class="btn gold" id="d-go">${okLabel}</button><button class="btn quiet" id="d-no">إلغاء</button></div>`);
  const e=document.getElementById("d-end");
  const u=()=>{ document.getElementById("p-dend").textContent=e.value?`${fmtG(e.value)}، ${fmtH(e.value)}`:""; };
  e.oninput=u; u();
  document.getElementById("d-no").onclick=back||closeLayer;
  document.getElementById("d-go").onclick=async()=>{
    if(!e.value) return toast("اختر التاريخ");
    try{ await busy(document.getElementById("d-go"),onOk(e.value)); }catch(err){ toast(edgeError(err)); }
  };
}

export function extendDialog(){
  const st=appState.state;
  datePicker("تمديد الموعد","تبقى الحجوزات كما هي، ويعود التذكير إلى العمل.","مدّد",async d=>{
    const r=await khatmahCall("khatmah_settings",{p_code:appState.code,p_title:st.title,p_dedication:st.dedication||"",
      p_end:d,p_hour:st.reminderHour,p_minute:st.reminderMinute??0,p_access:st.accessType||"private"});
    if(!r||!r.ok) return toast(khatmahError(r));
    closeLayer(); await refresh(); toast("مُدّد الموعد");
  });
}

export function newRoundDialog(){
  datePicker("ختمة جديدة","تُفرَّغ الأجزاء الثلاثون، ويبقى المشاركون وتذكيراتهم، ويصلهم خبر البداية.","ابدأ",async d=>{
    const round=appState.state.roundNo||1;
    const requestId=`${appState.code}:${round}:${d}`;
    const body={kind:"round",code:appState.code,end:d,requestId};
    toast("جارٍ البدء وإبلاغ المشاركين…");
    let r;
    try{ r=await khatmahEdge("announce",body,{timeout:GROUP_TIMEOUT}); }
    catch(err){
      /* إن انقطع الرد بعد أن بدأت الختمة في الخادم فقد تمّ الأمر؛ نتحقق قبل أن نقول تعذّر. */
      if(err&&err.status&&err.status!==409) throw err;
      await refresh();
      if(!appState.state||(appState.state.roundNo||1)<=round) throw err;
      closeLayer(); loadMine();
      return toast("بدأت ختمة جديدة");
    }
    if(r.failed) enqueueEdge("announce",body,`round-notify:${requestId}`);
    closeLayer(); await refresh(); loadMine();
    toast(r.sent?`بدأت ختمة جديدة، وأُبلغ ${ar(r.sent)}`:"بدأت ختمة جديدة");
  },manageScreen);
}

/* ===================== نقل الإشراف ===================== */
function transferDialog(){
  const others=members().filter(m=>m.kind==="account"&&m.id!==(appState.viewer&&appState.viewer.id));
  if(!others.length) return toast("لا مشارك انضم بحسابه لتنقل إليه الإشراف");
  modal(`<div class="display" style="font-size:1.4rem">نقل الإشراف</div>
    <p class="hint" style="margin:.6rem 0 1rem">اختر من يخلفك. وتبقى أنت مشاركًا بأجزائك وتذكيرك.</p>
    <div class="asg-list">${others.map(m=>`<button class="asg-row" data-owner="${esc(m.id)}">${avatar(m)}<span class="asg-name">${esc(m.name)}</span></button>`).join("")}</div>
    <div class="actions" style="margin-top:1rem"><button class="btn quiet" id="tr-no">إلغاء</button></div>`);
  document.getElementById("tr-no").onclick=manageScreen;
  document.querySelectorAll("[data-owner]").forEach(b=>b.onclick=()=>transferTo(b.dataset.owner,b));
}
async function transferTo(id,button){
  const m=memberOf(id);
  if(!await appConfirm(`سيصير ${m?m.name:""} مشرف الختمة، ولا تعود لك إدارتها.`,{title:"نقل الإشراف",ok:"انقل الإشراف",danger:true})) return;
  const r=await call("khatmah_transfer",{p_mid:id},button);
  if(!r) return;
  closeLayer(); await refresh(); loadMine(); toast(`صار ${r.name} مشرف الختمة`);
}

/* ===================== إنهاء الختمة ===================== */
async function endKhatmah(){
  if(!await appConfirm(`تُحذف الختمة نهائيًا بمشاركيها وسجلّها، ويتعطّل رابطها، ويُبلَّغ المشاركون.

لتبدأ ختمة جديدة بالمجموعة نفسها استعمل «ابدأ ختمة جديدة» بدلًا من هذا.`,{title:"إنهاء الختمة",ok:"أنهِ الختمة",danger:true})) return;
  try{
    await busy(document.getElementById("s-del"),khatmahEdge("cancel-khatmah",{code:appState.code}));
  }catch(e){ return toast(edgeError(e)); }
  mineForget(appState.code);
  activeKhatmahForget(appState.code);
  toast("انتهت الختمة");
  goHome();
}

/* ===================== التعليمات ===================== */
const HELP_ORG=[
 {t:"قبل أن تبدأ",
  b:["أرسل رابط الختمة إلى المجموعة: من يفتحه يراها، وينضم بضغطة، ويحجز جزءه.",
     "<b>الخاصة</b> لا يصلها إلا من معه رابطها، فاخترها لأهل بيت أو حلقة. و<b>العامة</b> تظهر في «الختمات الجارية» لمن يشاء. ولك تغيير ذلك متى شئت.",
     "أنت مشارك في ختمتك كغيرك. وإن لم تكن ستقرأ، اختر «بلا تذكير» من سطر التذكير."]},
 {t:"من لا يستعمل التطبيق",
  b:["أضف اسمه من «إدارة الختمة»، ثم احجز له جزءًا من لوحة الجزء، وعلّمه مقروءًا نيابة عنه حين يخبرك.",
     "لا يصله تذكير، فبلّغه بنفسك.",
     "وإن انضم صاحبه بحسابه لاحقًا، افتح اسمه من قائمة المشاركين واختر «ادمجه في مشارك»، فتنتقل أجزاؤه وسجلّه."]},
 {t:"نافذة المشارك (زر ⋯)",
  b:["<b>أرسل له رسالة</b>: تصله بطريقة تذكيره.",
     "<b>اجعله مشرف الختمة</b>: تنقل إليه الإدارة، وتبقى مشاركًا.",
     "<b>احذفه</b>: تعود أجزاؤه متاحة، وله أن ينضم من جديد."]},
 {t:"ما بعد الختمة",
  b:["<b>ابدأ ختمة جديدة</b>: تُفتح الأجزاء الثلاثون، ويبقى المشاركون والرابط كما هم.",
     "إن انقضى الموعد ولم تكتمل، فالتذكير يستمر أسبوعًا، ولك أن تمدّد الموعد بضغطة.",
     "<b>أنهِ الختمة</b>: يحذفها نهائيًا. لا تستعمله إلا لختمة أُنشئت بالخطأ."]}
];
const HELP_ONE=[
 {t:"كيف تنضم",
  b:["افتح رابط الختمة واضغط «انضم إلى الختمة». تدخل بحسابك (تيليغرام أو Google) مرة واحدة، فتجد ختماتك على كل أجهزتك.",
     "وتختار مرة واحدة طريقة يصلك بها التذكير: إشعارات التطبيق أو تيليغرام."]},
 {t:"كيف تشارك",
  b:["اختر جزءًا متاحًا، ثم «احجز هذا الجزء». ولك أن تحجز أكثر من جزء.",
     "وإن غيّرت رأيك، افتح جزءك واضغط «تراجع عن الحجز»."]},
 {t:"إذا أتممت جزءك",
  b:["افتحه واضغط «أتممت قراءته»، فيصير ذهبيًا، ويتوقف تذكيرك به."]},
 {t:"التذكير",
  b:["يصلك مرة كل يوم ما دام لك جزء لم تُتمّه، بتوقيت بلدك.",
     "تغيّر وقته من سطر التذكير تحت «أجزاؤك»، وطريقة وصوله من «حسابي»."]},
 {t:"إن أردت المغادرة",
  b:["من قائمتك في الختمة (زر الشخص في الأعلى): «مغادرة الختمة». ما لم تُتمّه يعود متاحًا، وما أتممته يبقى محسوبًا باسمك."]}
];
export function helpDialog(){
  const inside=!!(appState.state&&appState.viewer&&appState.screen==="main");
  const org=inside&&isOrganizer();
  const block=secs=>secs.map(x=>`<section class="hsec"><h4>${x.t}</h4><ul>${x.b.map(li=>`<li>${li}</li>`).join("")}</ul></section>`).join("");
  const title=!inside?"التعليمات":org?"دليل المشرف":"كيف تشارك";
  const body=!inside?`<p class="hgroup">للمشارك</p>${block(HELP_ONE)}<p class="hgroup">لمشرف الختمة</p>${block(HELP_ORG)}`
    :org?block(HELP_ORG):block(HELP_ONE);
  modal(`<div class="display" style="font-size:1.4rem;margin-bottom:1rem">${title}</div>
    <div class="hbody">${body}</div>
    <div class="actions" style="margin-top:1rem;justify-content:center"><button class="btn gold" id="h-close">حسنًا</button></div>`);
  document.getElementById("h-close").onclick=closeLayer;
}
