/* ===================== لوح الجزء ونوافذ العضو ===================== */
import { act } from "./actions.mjs";
import { goHome } from "./account.mjs";
import { rpc, rpcFrom } from "./api.mjs";
import { appState } from "./app-state.mjs";
import { JUZ, MOTIV } from "./content.mjs";
import { ar, esc, fmtTime, norm, plusDays } from "./format.mjs";
import { isOrganizer, memberOf } from "./identity.mjs";
import { boot } from "./bootstrap-hooks.mjs";
import { khatmahCall, khatmahError } from "./khatmah-api.mjs";
import { startChannel, startJoin } from "./khatmah-join.mjs";
import { openMyAccount } from "./my-account.mjs";
import { assignDialog } from "./organizer.mjs";
import { arCount } from "./prayer.mjs";
import { readerLink } from "./reader-links.mjs";
import { activeKhatmahForget, loadMine, mineForget, zkReplaceHash } from "./session.mjs";
import { refresh } from "./state-sync.mjs";
import { BOOK_ICON, closeLayer, modal, toast } from "./ui.mjs";
import { hourPicker, mineByPublicId, myReminderTime, render } from "./views.mjs";
export function openSheet(i){
  appState.selected=i;
  const j=appState.state.juz[i];
  const o=j.ownerId?memberOf(j.ownerId):null, mine=!!j.ownerId&&j.ownerId===(appState.viewer&&appState.viewer.id);
  let acts="", note="";
  /* الزائر: الجزء المتاح يدعوه إلى الانضمام، ويُفتح له بعده مباشرة. */
  if(!appState.viewer){
    if(j.status==="free"){ note=appState.peekId?"انضم برمز الختمة لتحجز هذا الجزء.":"انضم إلى الختمة لتحجز هذا الجزء."; acts=`<button class="btn green" id="s-join" data-i="${i}">انضم واحجزه</button>`; }
    else if(!o) note=j.status==="done"?"تمّت قراءة هذا الجزء.":"هذا الجزء محجوز.";
    else note=j.status==="done"?`قرأه ${esc(o.name)}.`:`محجوز باسم ${esc(o.name)}.`;
  }
  else if(j.status==="free") acts=`<button class="btn green" data-act="take" data-i="${i}">احجز هذا الجزء</button>`
    + (isOrganizer()?`<button class="btn" id="s-assign" data-i="${i}">أسنده إلى مشارك</button>`:"");
  else if(mine&&j.status==="taken") acts=`<button class="btn gold" data-act="done" data-i="${i}">أتممت قراءته</button>
    <button class="btn quiet" data-act="free" data-i="${i}">تراجع عن الحجز</button>`;
  else if(mine) acts=`<button class="btn quiet" data-act="undone" data-i="${i}">تراجع عن الإتمام</button>`;
  else{ note=j.status==="done"&&!o
      ? "هذا الجزء مقروء، وقد غادر قارئه الختمة."
      : `محجوز باسم ${esc(o?o.name:"—")}${j.status==="done"?"، وقد أتمّه.":"."}`;
    if(isOrganizer()&&j.status==="taken")
      acts=`<button class="btn gold" data-act="done" data-i="${i}">علّمه مقروءًا نيابةً عنه</button>
            <button class="btn" id="s-assign" data-i="${i}">أسنده إلى غيره</button>
            <button class="btn" data-act="free" data-i="${i}">حرِّر الجزء للجميع</button>`;
    else if(isOrganizer()&&j.status==="done")
      acts=`<button class="btn quiet" data-act="undone" data-i="${i}">تراجع عن الإتمام</button>`; }
  document.getElementById("layer").innerHTML=`
    <div class="scrim" id="scrim"></div>
    <div class="frame sheet">
      <div class="grip"></div>
      <h3>الجزء ${ar(i+1)}</h3>
      <div class="range">${JUZ[i]}</div>
      <a class="readbtn" href="${readerLink(i+1)}">
        <span class="rb-icon">${BOOK_ICON}</span>
        <span class="rb-text">اقرأ الجزء</span>
        <span class="rb-src">قارئ زاد الخير</span>
        <span class="rb-fill"></span>
      </a>
      <div class="ward">
        <p class="motiv">${MOTIV[i].t}</p>
        <p class="quote ${MOTIV[i].k==="a"?"ayah":"hadith"}">${MOTIV[i].k==="a"
          ? "﴿ "+MOTIV[i].q+" ﴾" : "قال ﷺ: «"+MOTIV[i].q+"»"}</p>
        <p class="src">${MOTIV[i].s}</p>
      </div>
      ${note?`<p class="hint">${note}</p>`:""}
      <div class="actions">${acts}<button class="btn quiet spacer" id="s-close">إغلاق</button></div>
    </div>`;
  document.getElementById("scrim").onclick=closeLayer;
  document.getElementById("s-close").onclick=closeLayer;
  const sj=document.getElementById("s-join");
  if(sj) sj.onclick=()=>{ closeLayer(); if(appState.peekId) askKhatmahCode(i); else startJoin(i); };
  const asg=document.getElementById("s-assign");
  if(asg) asg.onclick=()=>assignDialog(i);
  document.querySelectorAll("[data-act]").forEach(b=>b.onclick=()=>act(b.dataset.act,+b.dataset.i,b));
}

export async function loadPublicKhatmahs(force=false){
  if(appState.publicKhatmahsLoading||(!force&&appState.publicKhatmahsLoaded)) return;
  appState.publicKhatmahsLoading=true;appState.publicKhatmahsError=false;
  if(appState.screen==="home") render();
  try{
    const rows=await rpc("list_active_khatmahs",{});
    appState.publicKhatmahs=Array.isArray(rows)?rows:[];
    appState.publicKhatmahsLoaded=true;
  }catch(e){
    /* بيانات عرض داخل بيئة المعاينة وحدها؛ لا تُستعمل على الموقع الحقيقي. */
    if(location.hostname==="terminal.local"){
      appState.publicKhatmahs=[
        {publicId:"preview-1",title:"ختمة أهل القرآن",accessType:"public",participantCount:12,reservedCount:23,doneCount:14,endDate:plusDays(5)},
        {publicId:"preview-2",title:"ختمة المحبة",accessType:"public",participantCount:8,reservedCount:17,doneCount:9,endDate:plusDays(8)},
        {publicId:"preview-3",title:"رفقة النور",accessType:"private",participantCount:21,reservedCount:30,doneCount:26,endDate:plusDays(2)},
        {publicId:"preview-4",title:"ختمة العائلة",accessType:"private",participantCount:6,reservedCount:11,doneCount:4,endDate:plusDays(10)}
      ];
      appState.publicKhatmahsLoaded=true;
    }else appState.publicKhatmahsError=true;
  }
  finally{
    appState.publicKhatmahsLoading=false;
    if(appState.screen==="home") render();
  }
}

/* الختمة الخاصة المتصفَّحة: الانضمام برمزها. يُتحقق أن الرمز لها، ثم تُفتح برمزها ويبدأ الانضمام
   (ومعه الجزء الذي اختاره إن اختار). */
export function askKhatmahCode(juz=null){
  const publicId=appState.peekId,title=appState.state&&appState.state.title||"";
  modal(`<div class="display" style="font-size:1.35rem">${esc(title)}</div>
    <p class="hint" style="margin:.55rem 0 1rem">اكتب رمز الختمة، أربعة محارف تأخذها من مشرفها.</p>
    <div class="field-row"><input id="card-code" class="field codebox" maxlength="4" autocomplete="off" inputmode="text" placeholder="ABCD"></div>
    <div class="actions"><button class="btn gold" id="card-go">انضم</button><button class="btn quiet" id="card-no">إلغاء</button></div>`);
  const field=document.getElementById("card-code");
  const go=async()=>{
    const c=norm(field.value).toUpperCase();
    if(c.length!==4) return toast("الرمز أربعة محارف");
    let matches=false;
    try{ matches=await rpcFrom(document.getElementById("card-go"),"match_khatmah_code",{p_public_id:publicId,p_code:c}); }
    catch(e){ return toast("تعذّر التحقق من الرمز"); }
    if(!matches) return toast("هذا الرمز ليس لهذه الختمة");
    closeLayer(); zkReplaceHash(c); await boot(); startJoin(juz);
  };
  document.getElementById("card-go").onclick=go;
  document.getElementById("card-no").onclick=closeLayer;
  field.onkeydown=e=>{ if(e.key==="Enter") go(); };
  field.focus();
}

export async function joinKhatmahCard(publicId){
  const item=appState.publicKhatmahs.find(k=>k.publicId===publicId);
  if(!item) return;
  const mine=mineByPublicId(publicId);
  if(mine){zkReplaceHash(mine.code);boot();return;}
  if(item.accessType==="public"){
    toast("جارٍ فتح الختمة…");
    let publicCode;
    try{publicCode=await rpcFrom([...document.querySelectorAll("[data-khatmah-card]")].find(b=>b.dataset.khatmahCard===publicId),"open_public_khatmah",{p_public_id:publicId});}
    catch(e){return toast("تعذّر فتح الختمة الآن");}
    if(!publicCode) return toast("لم تعد هذه الختمة متاحة");
    zkReplaceHash(String(publicCode).toUpperCase());boot();return;
  }
  /* الخاصة: تُتصفَّح دون رمزها، والانضمام إليها برمزها. */
  zkReplaceHash("p:"+publicId); boot();
}

export async function historyDialog(){
  modal(`<div class="display" style="font-size:1.4rem">سجلي في هذه الختمة</div>
    <p class="hint" style="margin:.8rem 0">جارٍ جمع ما قرأت عبر دورات هذه الختمة…</p>`);
  let result;
  try{
    result=await khatmahCall("khatmah_history",{p_code:appState.code});
  }catch(e){
    modal(`<div class="display" style="font-size:1.35rem">سجلي في هذه الختمة</div>
      <p class="hint" style="margin:.8rem 0 1rem">تعذّر تحميل السجل الآن.</p>
      <div class="actions"><button class="btn quiet" id="history-close">إغلاق</button></div>`);
    document.getElementById("history-close").onclick=closeLayer;
    return;
  }
  if(!result||!result.ok){
    modal(`<div class="display" style="font-size:1.35rem">سجلي في هذه الختمة</div>
      <p class="hint" style="margin:.8rem 0 1rem">${esc(khatmahError(result))}</p>
      <div class="actions"><button class="btn quiet" id="history-close">إغلاق</button></div>`);
    document.getElementById("history-close").onclick=closeLayer;return;
  }
  const rows=Array.isArray(result.history)?result.history:[];
  const groups=new Map();
  rows.forEach(row=>{
    const round=Number(row.roundNo)||1;
    if(!groups.has(round)) groups.set(round,[]);
    groups.get(round).push(Number(row.number));
  });
  const rounds=[...groups.entries()].sort((a,b)=>b[0]-a[0]);
  const body=rounds.length?rounds.map(([round,parts])=>`
    <section class="history-round">
      <h4>الختمة ${ar(round)}</h4>
      <div class="history-parts">${parts.sort((a,b)=>a-b).map(n=>`<span class="history-part" title="الجزء ${n}">${ar(n)}</span>`).join("")}</div>
    </section>`).join(""):
    `<p class="hint" style="padding:1rem 0">لم يُسجّل لك جزء مقروء بعد.</p>`;
  modal(`<div class="display" style="font-size:1.4rem">سجلي في هذه الختمة</div>
    <p class="hint" style="margin:.5rem 0 .2rem">الأجزاء التي قرأتها، لتختار غيرها.</p>
    <div class="history-rounds">${body}</div>
    <div class="actions"><button class="btn quiet" id="history-close">إغلاق</button></div>`);
  document.getElementById("history-close").onclick=closeLayer;
}

/* ===================== اسمي في الختمة =====================
   اسم العضو اسمُ حسابه ويتبعه، إلا إن اختار هنا اسمًا لهذه الختمة وحدها. والفارغ يعيده إلى اسم حسابه. */
export function renameDialog(){
  const me=appState.viewer;if(!me) return;
  const custom=!!(appState.state.me&&appState.state.me.nameCustom);
  modal(`<div class="display" style="font-size:1.4rem">اسمك في هذه الختمة</div>
    <p class="hint" style="margin:.6rem 0 1rem">يراه المشاركون بجانب أجزائك. ${custom?"اتركه فارغًا ليعود اسم حسابك.":"هو اسم حسابك، ولك أن تختار غيره لهذه الختمة وحدها."}</p>
    <div class="field-row"><input id="rn-name" class="field" maxlength="80" value="${esc(me.name)}" autocomplete="off"></div>
    <div class="actions"><button class="btn gold" id="rn-go">حفظ</button>
      <button class="btn quiet" id="rn-no">إلغاء</button></div>`);
  const field=document.getElementById("rn-name"),go=document.getElementById("rn-go");
  document.getElementById("rn-no").onclick=closeLayer;
  const save=async()=>{
    const name=norm(field.value);
    if(name===me.name) return closeLayer();
    let r;
    try{ r=await khatmahCall("khatmah_rename",{p_code:appState.code,p_mid:me.id,p_name:name},go); }
    catch(e){ return toast(khatmahError(e)); }
    if(!r||!r.ok) return toast(khatmahError(r));
    closeLayer(); await refresh(); toast(name?"حُفظ اسمك في الختمة":"عاد اسم حسابك");
  };
  go.onclick=save;
  field.onkeydown=e=>{ if(e.key==="Enter") save(); };
  field.focus();field.select();
}

/* ===================== التذكير في الختمة =====================
   وقت الختمة، أو وقت يختاره العضو لنفسه، أو بلا تذكير. وطريقة الوصول من «حسابي» لأنها لكل ختماته. */
export function reminderDialog(){
  const st=appState.state,me=st.me||{},ch=appState.channel;
  const {h,m,own}=myReminderTime();
  const mode=me.exempt?"off":own?"own":"default";
  const opt=(val,label,sub="")=>`<label class="access-option"><input type="radio" name="rm-mode" value="${val}"${mode===val?" checked":""}>
    <span class="access-option-body"><b>${label}</b>${sub?`<small>${sub}</small>`:""}</span></label>`;
  const via=ch&&ch.channel?(ch.channel==="push"?"إشعارات التطبيق":"تيليغرام"):"";
  modal(`<div class="display" style="font-size:1.4rem">التذكير في هذه الختمة</div>
    <p class="hint" style="margin:.6rem 0 .9rem">يصلك مرة كل يوم ما دام لك جزء لم تُتمّه، بتوقيت بلدك.</p>
    <div class="access-options rm-options">
      ${opt("default",`وقت الختمة، ${fmtTime(st.reminderHour,st.reminderMinute??0)}`)}
      ${opt("own","وقت أختاره")}
      <div class="rm-own" id="rm-own"${mode==="own"?"":" hidden"}>${hourPicker("rm",own?h:st.reminderHour,own?m:0)}</div>
      ${opt("off","بلا تذكير","تتابع أجزاءك من التطبيق")}
    </div>
    <p class="hint rm-via">${via?`يصلك على ${via}.`:"لم تختر بعد طريقة يصلك بها التذكير."}
      <button class="kremind-btn" id="rm-via" type="button">${via?"غيّرها":"اختر"}</button></p>
    <div class="actions"><button class="btn gold" id="rm-go">حفظ</button>
      <button class="btn quiet" id="rm-no">إلغاء</button></div>`);
  const pick=()=>document.querySelector('input[name="rm-mode"]:checked')?.value||"default";
  document.querySelectorAll('input[name="rm-mode"]').forEach(x=>x.onchange=()=>{ document.getElementById("rm-own").hidden=pick()!=="own"; });
  document.getElementById("rm-no").onclick=closeLayer;
  document.getElementById("rm-via").onclick=()=>{ closeLayer(); if(via) openMyAccount(); else startChannel(); };
  document.getElementById("rm-go").onclick=async e=>{
    const v=pick();
    const args={p_code:appState.code,p_wants:v!=="off",p_hour:null,p_minute:null};
    if(v==="own"){ args.p_hour=+document.getElementById("rm-hour").value; args.p_minute=+document.getElementById("rm-min").value; }
    let r;
    try{ r=await khatmahCall("khatmah_my_reminder",args,e.currentTarget); }
    catch(err){ return toast(khatmahError(err)); }
    if(!r||!r.ok) return toast(khatmahError(r));
    closeLayer(); await refresh(); toast(v==="off"?"لن يصلك تذكير في هذه الختمة":"حُفظ وقت التذكير");
  };
}

/* ===================== مغادرة الختمة ===================== */
export function leaveDialog(){
  const mine=appState.state.juz.filter(j=>j.ownerId===appState.viewer.id);
  const done=mine.filter(j=>j.status==="done").length;
  const open=mine.length-done;
  modal(`<div class="display" style="font-size:1.4rem">مغادرة الختمة</div>
    <p class="hint" style="margin:.7rem 0 .9rem;line-height:2">
      ستخرج من «${esc(appState.state.title)}» ويتوقّف تذكيرك فيها.</p>
    ${open?`<p class="warnbox">${arCount(open,"جزء لم تُتمّه سيعود متاحًا","جزءان لم تُتمّهما سيعودان متاحين","أجزاء لم تُتمّها ستعود متاحة","جزءًا لم تُتمّها ستعود متاحة")} لغيرك.</p>`:""}
    ${done?`<p class="hint" style="margin:0 0 .9rem">وما أتممتَه (${ar(done)} ${done===1?"جزء":"أجزاء"}) يبقى محسوبًا للختمة باسمك.</p>`:""}
    <p class="hint" style="margin:0 0 1.1rem">ولك أن تعود متى شئت من رابطها، فتجد سجلّك كما تركته.</p>
    <div class="actions">
      <button class="btn danger" id="lv-go">غادر الختمة</button>
      <button class="btn quiet spacer" id="lv-no">بقاء</button></div>`);
  document.getElementById("lv-no").onclick=closeLayer;
  document.getElementById("lv-go").onclick=async e=>{
    let r;
    try{ r=await khatmahCall("khatmah_leave",{p_code:appState.code},e.currentTarget); }
    catch(err){ return toast(khatmahError(err)); }
    if(!r||!r.ok) return toast(khatmahError(r));
    mineForget(appState.code);
    activeKhatmahForget(appState.code);
    toast(r.freed?`غادرتَ الختمة، وتحرّرت ${ar(r.freed)} ${r.freed===1?"جزء":"أجزاء"}`:"غادرتَ الختمة");
    goHome();
  };
}
