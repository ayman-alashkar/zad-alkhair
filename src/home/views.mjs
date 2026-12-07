/* ===================== الشمسة ===================== */
import { appState } from "./app-state.mjs";
import { JUZ } from "./content.mjs";
import { ar, daysLeft, esc, fmtTime, hourOptions, norm, plusDays, todayISO } from "./format.mjs";
import { hasAccount } from "./khatmah-api.mjs";
import { isOrganizer, memberOf } from "./identity.mjs";
import { onPrayerSettingsChange } from "./prayer.mjs";
import { JUZ_PAGES } from "./quran-map.mjs";
import { readerLink } from "./reader-links.mjs";
import { ZT_JUZ_PROGRESS, ztJuzOrder, ztReadJson } from "./reading-progress.mjs";
import { linkFor } from "./session.mjs";
import { bind } from "./ui-bindings.mjs";
import { BOOK_ICON, rule } from "./ui.mjs";
/* للعرض فقط: الذهبي لما تمّت قراءته، والأخضر الداكن للمحجوز، والإطار وحده للمتاح.
   النقطة الذهبية خارج الحلقة تدلّ على أجزائك. الألوان نفسها في شبكة الأجزاء. */
const myId=()=>appState.viewer?appState.viewer.id:null;
function shamsa(){
  const cx=100,cy=100,r1=66,r2=90,step=12,gap=1.6;
  const pt=(r,d)=>{const a=d*Math.PI/180;return[(cx+r*Math.cos(a)).toFixed(2),(cy+r*Math.sin(a)).toFixed(2)];};
  let w="",dots="";
  appState.state.juz.forEach((j,i)=>{
    const a1=-90+i*step+gap/2,a2=-90+(i+1)*step-gap/2;
    const[x1,y1]=pt(r2,a1),[x2,y2]=pt(r2,a2),[x3,y3]=pt(r1,a2),[x4,y4]=pt(r1,a1);
    const cls=j.status==="done"?"done":j.status==="taken"?"taken":"free";
    w+=`<path class="kw ${cls}" style="animation-delay:${i*18}ms" d="M${x1} ${y1}A${r2} ${r2} 0 0 1 ${x2} ${y2}L${x3} ${y3}A${r1} ${r1} 0 0 0 ${x4} ${y4}Z"/>`;
    if(j.ownerId&&j.ownerId===myId()){const[x,y]=pt(97,-90+(i+.5)*step);dots+=`<circle class="kdot" cx="${x}" cy="${y}" r="2.8"/>`;}
  });
  const done=appState.state.juz.filter(j=>j.status==="done").length;
  return `<svg class="shamsa" viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" role="img"
      aria-label="تمّت قراءة ${ar(done)} من ثلاثين جزءًا">
    <defs><linearGradient id="kgold" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#E9CF8C"/><stop offset="1" stop-color="#C59A4A"/></linearGradient></defs>
    <circle cx="100" cy="100" r="62" fill="#FFFCF4" stroke="#C59A4A" stroke-opacity=".35"/>
    ${w}${dots}
  </svg>`;
}

/* لوحة التقدّم: الشمسة ومفتاح ألوانها، وتحتها الوقت المتبقّي (يحدّثه zTick). */
function khatmahProgress(){
  const n=s=>appState.state.juz.filter(s).length;
  const done=n(j=>j.status==="done"),free=n(j=>j.status==="free"),mine=n(j=>!!j.ownerId&&j.ownerId===myId());
  return `<div class="kp">
    <div class="kp-row">
      <div class="kp-ring">${shamsa()}
        <div class="kp-center" aria-hidden="true"><b>${ar(done)}</b><span>من ٣٠ جزءًا</span></div>
      </div>
      <div class="kp-legend">
        <span class="kp-eyebrow">تقدّم الختمة</span>
        <span class="kp-item"><i class="k-done"></i><span>تمّت قراءته</span><b>${ar(done)}</b></span>
        <span class="kp-item"><i class="k-take"></i><span>قيد القراءة</span><b>${ar(30-done-free)}</b></span>
        <span class="kp-item"><i class="k-free"></i><span>متاح</span><b>${ar(free)}</b></span>
        ${mine?`<span class="kp-item"><i class="k-mine"></i><span>أجزاؤك</span><b>${ar(mine)}</b></span>`:""}
      </div>
    </div>
    <button class="kp-left deadline-trigger" id="deadline-trigger" type="button" aria-haspopup="dialog">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/></svg>
      <span class="kp-lab" id="cd-lab">الوقت المتبقّي لقراءة جزءك</span>
      <b class="kp-time"><span id="cd-days"></span> <bdi dir="ltr" id="cd-hms">—</bdi></b>
    </button>
  </div>`;
}

/* ===================== أجزاؤك ===================== */
const juzCountWord=n=>n===1?"جزء واحد":n===2?"جزءان":n<=10?`${ar(n)} أجزاء`:`${ar(n)} جزءًا`;
function juzBadge(n,done,big=false){
  return `<span class="jbadge ${done?"done":"taken"}${big?" big":""}" aria-hidden="true"><b>${ar(n)}</b></span>`;
}
/* أبعد صفحة بلغها القارئ داخل الجزء، كما يحفظها القارئ نفسه (recordJuzProgress). */
function juzReading(n){
  const [first,last]=JUZ_PAGES[n-1],total=last-first+1;
  const reached=Number((ztReadJson(ZT_JUZ_PROGRESS)||{})[appState.code]?.[n]);
  const started=reached>=first&&reached<=last;
  return {total,reached,started,read:started?reached-first:0,atEnd:started&&reached===last};
}
function myJuzCard(){
  const mine=appState.state.juz.map((j,i)=>({i,n:i+1,done:j.status==="done",own:j.ownerId===appState.viewer.id})).filter(x=>x.own);
  const head=(sub)=>`<div class="sec-head"><h2 class="sec">أجزاؤك</h2>${sub?`<span class="myjuz-sub">${sub}</span>`:""}</div>`;
  if(!mine.length) return `<section class="frame myjuz">${head("")}
      <div class="myjuz-empty"><span class="jbadge free big" aria-hidden="true"><b>+</b></span>
        <div><strong>لم تحجز جزءًا بعد</strong><span>اختر جزءًا متاحًا من الأجزاء الثلاثين</span></div></div></section>`;
  const doneCount=mine.filter(x=>x.done).length;
  const sub=`${juzCountWord(mine.length)} · أتممت ${ar(doneCount)}`;
  const pending=mine.filter(x=>!x.done);
  if(!pending.length) return `<section class="frame myjuz all-done">${head(sub)}
      <div class="myjuz-empty"><span class="jbadge done big" aria-hidden="true"><b>✓</b></span>
        <div><strong>أتممت أجزاءك، تقبّل الله منك</strong><span>${mine.length===1?"الجزء":"الأجزاء"} ${mine.map(x=>ar(x.n)).join(" و")}</span></div></div></section>`;
  const cur=pending[0],r=juzReading(cur.n);
  const href=readerLink(cur.n,appState.code,r.started?r.reached:null);
  const readLabel=!r.started?"اقرأ جزءك":r.atEnd?"راجع جزءك":"تابع القراءة";
  const order=mine.length>1?`<span class="myjuz-order">${ztJuzOrder(doneCount+1,mine.length)}</span>`:"";
  const rows=mine.filter(x=>x!==cur).map(x=>{
    const rr=juzReading(x.n);
    const note=x.done?"":rr.started?` · قرأت ${ar(rr.read)} من ${ar(rr.total)} صفحة`:" · لم تبدأه بعد";
    return `<div class="myjuz-row">
      <button class="myjuz-open" type="button" data-sheet="${x.i}">${juzBadge(x.n,x.done)}
        <span class="myjuz-text"><strong>الجزء ${ar(x.n)}</strong><span>${JUZ[x.i]}${note}</span></span></button>
      ${x.done?`<span class="myjuz-pill">تمّت قراءته ✓</span>`:`<a class="myjuz-read" href="${readerLink(x.n)}">اقرأ</a>`}
    </div>`;}).join("");
  return `<section class="frame myjuz">${head(sub)}
    <button class="myjuz-cur" type="button" data-sheet="${cur.i}">${juzBadge(cur.n,false,true)}
      <span class="myjuz-text">${order}<strong class="myjuz-title">الجزء ${ar(cur.n)}</strong><span class="myjuz-range">${JUZ[cur.i]}</span></span>
    </button>
    <div class="myjuz-progress">
      <div><span>${r.atEnd?"وصلت إلى آخر صفحة في جزئك":`قرأت ${ar(r.read)} من ${ar(r.total)} صفحة`}</span><span>${r.started?`الصفحة ${ar(r.reached)}`:""}</span></div>
      <span class="myjuz-bar"><i style="width:${(r.atEnd?100:r.read/r.total*100).toFixed(1)}%"></i></span>
    </div>
    <div class="myjuz-actions">
      <a class="btn${r.atEnd?" quiet":""}" href="${href}">${BOOK_ICON}<span>${readLabel}</span></a>
      <button class="btn ${r.atEnd?"gold":"quiet"}" type="button" data-complete="${cur.i}">أتممت الجزء</button>
    </div>
    ${rows?`<div class="myjuz-rows">${rows}</div>`:""}
  </section>`;
}

function cardShamsa(done,reserved){
  let rays="";
  for(let i=0;i<30;i++){
    const color=i<done?"#C59A4A":i<reserved?"#2C8B6C":"#8CB5C0";
    const opacity=i<reserved?1:.42;
    rays+=`<path d="M60 10V24" transform="rotate(${i*12} 60 60)"
      stroke="${color}" stroke-opacity="${opacity}" stroke-width="4.2" stroke-linecap="round"/>`;
  }
  return `<svg class="card-shamsa" viewBox="0 0 120 120" aria-hidden="true">
    <circle cx="60" cy="60" r="55" fill="#FFFCF4" stroke="#C59A4A" stroke-opacity=".26"/>
    ${rays}
    <circle cx="60" cy="60" r="27" fill="#0A473E" stroke="#E4C980" stroke-width="1.4"/>
    <text x="60" y="66" text-anchor="middle" font-family="Amiri,serif" font-size="23" fill="#FFF9EA">${ar(done)}</text>
  </svg>`;
}

function participantWord(n){
  if(n===1) return "مشارك";
  if(n===2) return "مشاركان";
  if(n>=3&&n<=10) return "مشاركين";
  return "مشاركًا";
}

const pct=n=>Math.max(0,Math.min(100,(Number(n)||0)/30*100));
/* «ختماتي» من الخادم (khatmah_mine): كل ختمة لصاحب الحساب، في أي جهاز يدخله. */
const mineList=()=>Array.isArray(appState.mine)?appState.mine:[];
export const mineByPublicId=id=>id?mineList().find(x=>x.publicId===id)||null:null;
function mineNote(x){
  const mine=Array.isArray(x.mine)?x.mine:[];
  if(mine.length) return mine.length===1?`جزؤك ${ar(mine[0])}`:`أجزاؤك ${mine.map(n=>ar(n)).join("، ")}`;
  return `تمّ ${ar(Number(x.doneCount)||0)} من ٣٠`;
}
function mineStrip(){
  const list=mineList();
  if(!list.length) return "";
  return `<section class="mine-strip" aria-labelledby="mine-title">
    <h2 class="mine-title" id="mine-title">ختماتي</h2>
    <div class="mine-row">${list.map(x=>`
      <button class="mine-card" data-mine="${esc(x.code)}">
        <b>${esc(x.title||"ختمة")}</b>
        <span>${esc(mineNote(x))}</span>
        ${x.organizer?'<span class="tag">المشرف</span>':""}
      </button>`).join("")}</div>
  </section>`;
}

function khatmahCardsGroup(accessType,title,note){
  const items=appState.publicKhatmahs.filter(k=>
    (k.accessType==="public"?"public":"private")===accessType);
  const cards=items.length?`<div class="khatmah-cards">${items.map(k=>{
    const done=Number(k.doneCount)||0,reserved=Number(k.reservedCount)||0;
    const people=Number(k.participantCount)||0,overdue=daysLeft(k.endDate)<0;
    const isPublic=accessType==="public";
    const label=mineByPublicId(k.publicId)?"افتح الختمة":isPublic?"شاهد وانضم":"تصفّح الختمة";
    return `<article class="khatmah-card">
      ${cardShamsa(done,reserved)}
      <div class="card-khatmah-body">
        <h3 class="card-khatmah-title">${esc(k.title||"زاد الخير")}</h3>
        <div class="card-khatmah-stats">
          <span><b>${ar(people)}</b> ${participantWord(people)}</span>
          <span><b>${ar(done)}</b> من ٣٠ مقروء${overdue?" · تجاوزت الموعد":""}</span>
        </div>
        <div class="card-progress" role="img"
             aria-label="محجوز ${reserved} من 30، ومقروء ${done}">
          <i class="p-res" style="width:${pct(reserved)}%"></i>
          <i class="p-done" style="width:${pct(done)}%"></i>
        </div>
        <p class="card-slots ${reserved>=30?"full":""}">${reserved>=30
          ? "جميع الأجزاء الثلاثين محجوزة"
          : `<b>${ar(30-reserved)}</b> ${30-reserved===1?"جزء متاح":"جزءًا متاحًا"} · محجوز ${ar(reserved)} من ٣٠`}</p>
        <button class="btn gold card-join" data-khatmah-card="${esc(k.publicId)}">${label}</button>
      </div>
    </article>`;
  }).join("")}</div>`:
    `<div class="cards-empty">${accessType==="public"
      ?"لا توجد ختمة عامة جارية الآن."
      :"لا توجد ختمة خاصة جارية الآن."}</div>`;
  return `<section class="khatmah-kind" aria-label="${esc(title)}">
    <div class="khatmah-kind-head">
      <h3 class="khatmah-kind-title">${esc(title)}</h3>
      <span class="khatmah-kind-note">${esc(note)}</span>
    </div>
    ${cards}
  </section>`;
}

function publicCardsMarkup(){
  if(appState.publicKhatmahsLoading&&!appState.publicKhatmahsLoaded){
    return `<div class="khatmah-cards cards-loading">${Array.from({length:4},()=>'<div class="khatmah-card" aria-hidden="true"></div>').join("")}</div>`;
  }
  if(appState.publicKhatmahsError&&!appState.publicKhatmahs.length){
    return `<div class="cards-empty">تعذّر تحميل الختمات الجارية الآن.</div>`;
  }
  return `<div class="khatmah-kinds">
    ${khatmahCardsGroup("public","الختمات العامة","مفتوحة لكل من يرغب في المشاركة")}
    ${khatmahCardsGroup("private","الختمات الخاصة","تحتاج إلى رمز الختمة من منظّمها")}
  </div>`;
}

/* ===================== الشاشات ===================== */
export function closeTopMenu(){
  const menu=document.getElementById("tb-popover"),btn=document.getElementById("tb-user");
  if(menu){menu.hidden=true;menu.innerHTML="";}
  if(btn) btn.setAttribute("aria-expanded","false");
}
function topMineMarkup(withBack=false){
  const list=mineList();
  return `${withBack?'<button class="tb-menu-item tb-menu-back" data-top-action="account">‹ رجوع</button>':""}
    ${list.length?list.map(x=>`<button class="tb-menu-item" data-top-mine="${esc(x.code)}">
      <span>${esc(x.title||"ختمة")}</span><small>${esc(mineNote(x))}</small></button>`).join(""):
      '<div class="tb-menu-empty">لم تنضم إلى ختمة بعد.</div>'}`;
}
/* قائمة الختمة لعضوها: اسمه فيها، ثم ما يخصّه هو. والمشرف يجد فيها «إدارة الختمة». */
function topAccountMarkup(){
  const head=appState.viewer?`<div class="tb-menu-head"><b>${esc(appState.viewer.name)}</b>
      ${isOrganizer()?'<span class="tag">المشرف</span>':""}</div>`:"";
  return `${head}
    ${isOrganizer()?'<button class="tb-menu-item" data-top-action="manage">إدارة الختمة</button>':""}
    <button class="tb-menu-item" data-top-action="mine">ختماتي</button>
    <button class="tb-menu-item" data-top-action="history">سجلي في الختمة</button>
    <button class="tb-menu-item" data-top-action="rename">اسمي في الختمة</button>
    <button class="tb-menu-item" data-top-action="reminder">التذكير</button>
    ${isOrganizer()?"":'<button class="tb-menu-item danger" data-top-action="leave">مغادرة الختمة</button>'}`;
}
export function showTopMenu(kind,mineBack=(kind==="mine"&&appState.screen==="main")){
  const menu=document.getElementById("tb-popover"),btn=document.getElementById("tb-user");
  if(!menu||!btn) return;
  menu.innerHTML=kind==="mine"?topMineMarkup(mineBack):topAccountMarkup();
  menu.hidden=false;btn.setAttribute("aria-expanded","true");
}
export function toggleTopMenu(){
  const menu=document.getElementById("tb-popover"),btn=document.getElementById("tb-user");
  if(!menu||!btn||!btn.textContent.trim()) return;
  if(!menu.hidden){closeTopMenu();return;}
  showTopMenu(appState.screen==="home"?"mine":"account");
}
/* قائمة الختمات وشاشة الختمة لهما رأس كبقية التبويبات: «الختمات الجماعية» يمينًا،
   وزرّ بأيقونة شخص يسارًا: «ختماتي» في قائمة الختمات، وقائمة العضو داخل الختمة.
   النص المخفي في الزر يبقى، فـ toggleTopMenu تفتح القائمة متى كان للزر نص. */
const TOP_USER_ICON=`<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.6"/><path d="M5 20.5c.8-3.8 3.6-5.8 7-5.8s6.2 2 7 5.8"/></svg>`;
function syncTopUser(){
  const topUser=document.getElementById("tb-user");
  if(!topUser) return;
  closeTopMenu();
  const inMain=!!(appState.viewer&&appState.screen==="main");
  document.body.classList.remove("show-top-user","show-home-mine");
  document.body.classList.toggle("kh-head",appState.screen==="home"||appState.screen==="main");
  topUser.textContent="";
  topUser.removeAttribute("aria-label");
  topUser.disabled=true;

  if(appState.screen==="home"&&mineList().length){
    topUser.innerHTML=`${TOP_USER_ICON}<span class="tb-sr">ختماتي</span>`;
    topUser.setAttribute("aria-label","ختماتي");topUser.disabled=false;
    document.body.classList.add("show-home-mine");
  }else if(inMain){
    topUser.innerHTML=`${TOP_USER_ICON}<span class="tb-sr">${esc(appState.viewer.name)}</span>`;
    topUser.setAttribute("aria-label",`قائمتي في الختمة: ${appState.viewer.name}`);topUser.disabled=false;
    document.body.classList.add("show-top-user");
  }
  document.body.classList.toggle("k-visitor",appState.screen==="main"&&!appState.viewer);
}

/* The khatmah screen is drawn from the saved state first and again when the
   server answers (and after every action). A redraw of identical content is
   skipped; a redraw of the same screen with new content does not replay the
   entry animations (the juz cells rising, the progress ring). */
let lastRendered={screen:"",html:""};
/* حفظ إعداد المواقيت أو حذفه (prayer.mjs) يعيد رسم الرئيسية. */
onPrayerSettingsChange(()=>render());
export function render(){
  const v={boot:viewBoot,home:viewHome,create:viewSetup,share:viewShare,
           main:viewMain,notfound:viewNotFound}[appState.screen]||viewBoot;
  const app=document.getElementById("app"),html=v();
  const sameScreen=lastRendered.screen===appState.screen;
  if(sameScreen&&lastRendered.html===html&&app.firstChild){requestAnimationFrame(syncTopUser);return}
  lastRendered={screen: appState.screen,html};
  app.classList.toggle("no-intro",sameScreen);
  app.innerHTML=html;
  bind();
  requestAnimationFrame(syncTopUser);
}

const viewBoot=()=>`<div class="gate"><p class="lede">جارٍ التحميل…</p></div>`;

function viewHome(){
  return `<div class="gate home-gate">
    <div class="brand">كلام الباري يجمعنا</div>
    ${rule()}
    <p class="lede">بتوفيق الله وهمّة بعضنا البعض، نبقى على تماس مع كلام الرحمن.</p>
    ${mineStrip()}
    <div class="frame card" style="margin-top:1.7rem">
      <button class="btn gold wide" id="btn-new">أنشئ ختمة جديدة</button>
      <div class="rule" style="margin:1.3rem 0 1.1rem"><i>أو</i></div>
      <div class="field-row" style="margin-bottom:.7rem">
        <label for="f-join">افتح ختمة برمزها</label>
        <input id="f-join" class="field codebox" maxlength="4" autocomplete="off"
               placeholder="ABCD" inputmode="text"></div>
      <button class="btn wide" id="btn-join">افتح الختمة</button>
      <p class="hint">الرمز أربعة محارف تجدها في رابط الختمة أو تأخذها من مشرفها.</p>
    </div>
    <section class="public-khatmahs" aria-labelledby="active-khatmahs-title">
      <div class="public-khatmahs-head">
        <h2 id="active-khatmahs-title">الختمات الجارية</h2>
      </div>
      ${publicCardsMarkup()}
    </section>
  </div>`;
}

function viewNotFound(){
  return `<div class="gate">
    <div class="display">لا توجد ختمة بهذا الرمز</div>
    ${rule()}
    <p class="lede">تأكّد من الرمز <b>${esc(appState.code)}</b>، أو اطلب الرابط من مشرف الختمة من جديد.</p>
    <button class="btn gold wide" data-home style="margin-top:1.2rem">رجوع</button>
  </div>`;
}

/* أوقات التذكير بربع الساعة: الساعة من القائمة، والدقيقة ٠ أو ١٥ أو ٣٠ أو ٤٥. */
export function minuteOptions(sel){
  return [0,15,30,45].map(m=>`<option value="${m}" ${m===sel?"selected":""}>${ar(String(m).padStart(2,"0"))}</option>`).join("");
}
export function hourPicker(prefix,h,m){
  return `<div class="time-pick"><select id="${prefix}-hour" class="field" aria-label="الساعة">${hourOptions(h)}</select>
    <select id="${prefix}-min" class="field" aria-label="الدقيقة">${minuteOptions(m)}</select></div>`;
}

/* إنشاء ختمة: يصل إليه صاحب حساب مكتمل له قناة تذكير (khatmah-join.mjs). لا اسم للمنظّم ولا رمز. */
function viewSetup(){
  return `<div class="gate" style="max-width:46ch">
    <div class="display">ختمة جديدة</div>
    ${rule()}
    <div class="frame card">
      <div class="field-row"><label for="f-title">اسم الختمة</label>
        <input id="f-title" class="field" maxlength="120" placeholder="مثل: ختمة العائلة"></div>
      <div class="field-row"><label for="f-ded">على نية (اختياري)</label>
        <input id="f-ded" class="field" maxlength="500"></div>
      <fieldset class="access-picker">
        <legend>من يراها</legend>
        <div class="access-options">
          <label class="access-option">
            <input type="radio" name="f-access" value="private" checked>
            <span class="access-option-body"><b>خاصة</b>
              <small>لا يصلها إلا من معه رابطها، لأهل بيت أو حلقة.</small></span>
          </label>
          <label class="access-option">
            <input type="radio" name="f-access" value="public">
            <span class="access-option-body"><b>عامة</b>
              <small>تظهر في «الختمات الجارية»، وينضم إليها من يشاء.</small></span>
          </label>
        </div>
      </fieldset>
      <div class="dtgrid">
        <div class="dtcell"><label for="f-end">تنتهي في</label>
          <input id="f-end" class="field" type="date" value="${plusDays(7)}" min="${todayISO()}">
          <p class="dtprev" id="p-fend"></p></div>
        <div class="dtcell"><label for="f-hour">التذكير اليومي</label>
          ${hourPicker("f",20,0)}
          <p class="dtprev">بتوقيت كل مشارك في بلده</p></div>
      </div>
      <button class="btn gold wide" id="btn-create">أنشئ الختمة</button>
      <button class="btn quiet wide" data-home style="margin-top:.5rem">رجوع</button>
    </div>
  </div>`;
}

function viewShare(){
  const canShare=typeof navigator.share==="function";
  return `<div class="gate" style="max-width:44ch">
    <div class="display">أُنشئت الختمة</div>
    ${rule()}
    <p class="lede">أرسل رابطها إلى المجموعة: من يفتحه يرى الختمة، وينضم بضغطة، ويحجز جزءه.</p>
    <div class="frame card">
      <div class="linkbox">${esc(linkFor(appState.code))}</div>
      <div class="pairbtn" style="margin-top:.9rem">
        ${canShare?'<button class="btn gold" id="btn-native-share">شارك الرابط</button>':""}
        <button class="btn${canShare?"":" gold"}" id="btn-copy">نسخ الرابط</button>
      </div>
      <button class="btn quiet wide" id="btn-enter" style="margin-top:.6rem">ادخل إلى الختمة</button>
    </div>
  </div>`;
}

/* من يفتح الرابط بلا عضوية: عضو قديم كان يدخل باسمه من هذا الجهاز، أم زائر. */
const legacyMember=()=>{ try{ return !!localStorage.getItem("zad:viewer:"+appState.code); }catch(_){ return false; } };
function joinBar(){
  if(appState.peekId) return `<div class="kjoin" role="region" aria-label="الانضمام">
      <button class="btn gold wide" id="btn-k-code">انضم برمز الختمة</button>
      <p class="kjoin-sub">ختمة خاصة: الانضمام برمزها، تأخذه من مشرفها</p></div>`;
  if(!hasAccount()&&legacyMember()) return `<div class="kjoin" role="region" aria-label="الانضمام">
      <button class="btn gold wide" id="btn-k-signin">ادخل بحسابك لتكمل</button>
      <p class="kjoin-sub">تجد أجزاءك وسجلّك كما تركتها</p></div>`;
  return `<div class="kjoin" role="region" aria-label="الانضمام">
      <button class="btn gold wide" id="btn-k-join">انضم إلى الختمة</button>
      ${hasAccount()?"":'<button class="kjoin-link" id="btn-k-signin" type="button">مشارك من قبل؟ ادخل بحسابك</button>'}</div>`;
}

const BELL=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>`;
/* وقت تذكير العضو في الختمة: وقته الخاص إن اختاره، وإلا وقت الختمة. */
export function myReminderTime(){
  const st=appState.state,me=st&&st.me||{};
  const h=me.reminderHour??st.reminderHour,m=me.reminderHour!=null?(me.reminderMinute??0):(st.reminderMinute??0);
  return {h,m,own:me.reminderHour!=null};
}
/* سطر التذكير تحت «أجزاؤك»: متى يصل وأين، و«تغيير». ومن لا قناة له يرى تنبيهًا يدلّه على اختيارها. */
function reminderLine(){
  const st=appState.state,me=st.me||{},ch=appState.channel;
  const {h,m}=myReminderTime();
  if(me.exempt) return `<p class="kremind">${BELL}<span>لا يصلك تذكير في هذه الختمة</span><button class="kremind-btn" id="btn-remind" type="button">تغيير</button></p>`;
  if(ch&&!ch.channel) return `<p class="kremind warn">${BELL}<span>لن يصلك التذكير: اختر طريقة لوصوله</span><button class="kremind-btn" id="btn-channel" type="button">اختر</button></p>`;
  const via=!ch?"":ch.channel==="push"?" بإشعارات التطبيق":" على تيليغرام";
  return `<p class="kremind">${BELL}<span>يصلك التذكير${via} الساعة ${fmtTime(h,m)}</span><button class="kremind-btn" id="btn-remind" type="button">تغيير</button></p>`;
}

function viewMain(){
  const st=appState.state;
  const done=st.juz.filter(j=>j.status==="done").length;
  const free=st.juz.filter(j=>j.status==="free").length;
  const dl=daysLeft(st.endDate);
  const member=!!appState.viewer,org=isOrganizer();

  const cells=st.juz.map((j,i)=>{
    const cls=j.status==="done"?"done":j.status==="taken"?"taken":"";
    const mine=j.ownerId&&j.ownerId===myId()?" mine":"";
    const o=j.ownerId?memberOf(j.ownerId):null;
    return `<button class="cell ${cls}${mine}" data-i="${i}" style="animation-delay:${i*14}ms" aria-label="الجزء ${i+1}">
      <span class="num">${ar(i+1)}</span>
      <span class="range">${JUZ[i]}</span>
      <span class="who">${o?esc(o.name):j.status==="done"?"مقروء":j.status==="taken"?"محجوز":"متاح"}</span></button>`;
  }).join("");

  const sortedMembers=[...(st.members||[])].sort((a,b)=>
    norm(a.name).localeCompare(norm(b.name),"ar",{sensitivity:"base"}));
  const roster=sortedMembers.map(m=>{
    const n=st.juz.filter(j=>j.ownerId===m.id).length;
    const d=st.juz.filter(j=>j.ownerId===m.id&&j.status==="done").length;
    /* وسم واحد للحال: الاسم الذي تديره لا يصله تذكير بطبيعته، فلا يُكرَّر. */
    const tags=m.id===st.organizerId?'<span class="tag">المشرف</span>'
      :!org?"":m.kind==="managed"?'<span class="tag ex">تديره أنت</span>':m.quiet?'<span class="tag warn">لا يصله تذكير</span>':"";
    return `<div class="roster-row">
      <span class="avatar">${esc(norm(m.name).charAt(0)||"؟")}</span>
      <span class="rwho"><span class="rname">${esc(m.name)}</span></span>
      <span class="rtag">${tags}</span>
      <span class="n">${n?`${ar(d)} / ${ar(n)}`:"—"}</span>
      ${org?(m.id!==myId()
            ? `<button class="btn quiet sm dots" data-member="${esc(m.id)}" aria-label="خيارات ${esc(m.name)}">⋯</button>`
            : `<span class="dots-gap" aria-hidden="true"></span>`):""}
    </div>`;
  }).join("");
  return `<div class="khatma-shell${member?"":" k-guest"}">
  <div class="frame hero">
    <div class="hero-intro">
      <div class="display">${esc(st.title)}</div>
      ${st.dedication?`<div class="dedication">على نية: ${esc(st.dedication)}</div>`:""}
    </div>
    ${khatmahProgress()}
  </div>
  ${member?myJuzCard()+reminderLine():""}
  ${done===30?viewKhatm():dl===0?viewOverdue():""}

  <div class="main-layout">
    <section class="juz-panel">
      <div class="sec-head"><h2 class="sec">الأجزاء الثلاثون</h2>
        ${free?`<div class="jfilter" role="group" aria-label="عرض الأجزاء">
          <button type="button" data-jf="all" aria-pressed="${appState.juzFilter!=="free"}">الكل</button>
          <button type="button" data-jf="free" aria-pressed="${appState.juzFilter==="free"}">المتاحة ${ar(free)}</button>
        </div>`:""}
        <div class="legend"><b class="lg-free">متاح</b><b class="lg-take">محجوز</b><b class="lg-done">تمّت قراءته</b></div>
      </div>
      <div class="grid${free&&appState.juzFilter==="free"?" only-free":""}" id="juz-grid">${cells}</div>
    </section>

    <details class="people-panel" id="people-panel"${appState.peopleOpen?" open":""}>
      <summary class="sec-head"><h2 class="sec">المشاركون</h2>
        <span class="people-count">${ar(st.memberCount??(st.members||[]).length)}</span>
        <svg class="people-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary>
      <div class="frame roster-list">${appState.peekId?'<p class="hint roster-note">أسماء المشاركين يراها أهل الختمة.</p>':roster}</div>
    </details>
  </div>

  <div class="toolbar">
    <button class="btn quiet k-back" data-home><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg><span>كل الختمات</span></button>
    ${appState.peekId?"":`<button class="btn" id="btn-share">${member?"ادعُ إلى الختمة":"شارك الختمة"}</button>`}
    ${org?'<button class="btn gold" id="btn-manage">إدارة الختمة</button>':""}
  </div>
  </div>${member?"":joinBar()}`;
}

function viewOverdue(){
  const left=appState.state.juz.filter(j=>j.status!=="done").length;
  return `<div class="frame overdue">
    <h2>انقضى الموعد</h2>
    <p>بقي ${ar(left)} ${left===1?"جزء لم يُقرأ":"أجزاء لم تُقرأ"}. لا يُلغى شيء، والتذكير يستمر أسبوعًا بعد الموعد.</p>
    ${isOrganizer()
      ?`<button class="btn gold" id="btn-extend">مدّد الموعد</button>`
      :`<p class="hint">باب الخير مفتوح، فأتمّ جزءك متى تيسّر.</p>`}
  </div>`;
}

function viewKhatm(){
  return `<div class="frame khatm">
    <h2>تمّت الختمة</h2>
    <p>اللهم ارحمنا بالقرآن، واجعله لنا إمامًا ونورًا وهدًى ورحمة.</p>
    ${isOrganizer()
      ?`<button class="btn gold" id="btn-next">ابدأ ختمة جديدة</button>
        <p class="hint">يبقى المشاركون كما هم، وتُفتح الأجزاء الثلاثون من جديد.</p>`
      :`<p class="hint">ينتظر المشاركون أن يبدأ المشرف ختمة جديدة.</p>`}
  </div>`;
}
