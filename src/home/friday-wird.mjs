/* ═══════════ الجمعة وسورة الكهف، و«وردك اليوم» ═══════════
   «وردك اليوم» يُفتح من صفحة الأذكار (adhkar.mjs).
   كلاهما على الجهاز وحده: لا يُرسل شيء منهما إلى الخادم ولا يرتبط بالختمة. */
import { ar } from "./format.mjs";
import { dateISOInZone, ptGet, ptReady, ptTimes } from "./prayer.mjs";
import { zaOnWirdClose } from "./adhkar.mjs";
import { zkArmRootGuard } from "./bootstrap-hooks.mjs";

/* ── يوم الجمعة: من مغرب الخميس إلى مغرب الجمعة ──
   بمواقيت المدينة المختارة وتوقيتها. وإن لم تُختر مدينة فاليوم كله بساعة الجهاز. */
const ZF_KAHF_PAGES=[293,304];               /* سورة الكهف في مصحف المدينة */
const ZF_KAHF_KEY="zad:kahf-pages-v1";       /* يكتبه القارئ: {صفحة: وقت آخر زيارة} */
function zfWeekday(at,tz){
  try{return new Intl.DateTimeFormat("en-US",{weekday:"short",timeZone:tz||undefined}).format(new Date(at))}catch(_){return ""}
}
export function zfFriday(now=Date.now()){
  const cfg=typeof ptGet==="function"&&typeof ptReady==="function"&&ptReady()?ptGet():null;
  if(cfg){
    try{
      const day=zfWeekday(now,cfg.tz),today=ptTimes(cfg,new Date(now)),DAY=864e5;
      if(day==="Fri"&&now<today.maghrib.getTime())
        return {active:true,start:ptTimes(cfg,new Date(now-DAY)).maghrib.getTime(),end:today.maghrib.getTime()};
      if(day==="Thu"&&now>=today.maghrib.getTime())
        return {active:true,start:today.maghrib.getTime(),end:ptTimes(cfg,new Date(now+DAY)).maghrib.getTime()};
      return {active:false};
    }catch(_){/* بلا مواقيت: اليوم كله أدناه */}
  }
  const d=new Date(now);
  if(d.getDay()!==5)return {active:false};
  const start=new Date(d.getFullYear(),d.getMonth(),d.getDate()).getTime();
  return {active:true,start,end:start+864e5};
}

/* ── بطاقة الكهف ── */
function zfKahfState(win){
  let visits={};
  try{visits=JSON.parse(localStorage.getItem(ZF_KAHF_KEY)||"{}")||{}}catch(_){}
  const [first,last]=ZF_KAHF_PAGES,total=last-first+1;
  /* كتابع قراءة الجزء: المتابعة من أبعد صفحة بلغها اليوم، لا من التي بعدها، لأنه قد يكون
     توقّف في وسطها. وما قبلها يُعدّ مقروءًا. وتكتمل السورة حين تُزار صفحاتها كلها. */
  let seen=0,reached=0;
  for(let p=first;p<=last;p++){
    const at=Number(visits[p]);
    if(at>=win.start&&at<win.end){seen++;reached=p}
  }
  const done=seen>=total;
  return {read:done?total:reached?reached-first:0,total,next:reached||first,started:reached>0,done};
}
export function zfKahfRender(){
  const host=document.getElementById("zt-kahf");
  if(!host)return;
  const win=zfFriday();
  let html="";
  if(win.active){
    const {read,total,next,started,done}=zfKahfState(win);
    const book=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v15M3 4c4-1 6 0 9 2 3-2 5-3 9-2v15c-4-1-6 0-9 2-3-2-5-3-9-2Z"/></svg>`;
    if(done){
      html=`<div class="zf-kahf done" role="status">
        <span class="zf-kahf-badge" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>
        <span class="zt-card-text"><span class="zt-eyebrow">سورة الكهف</span><span class="zf-kahf-title">قرأتها اليوم، تقبّل الله منك</span></span></div>`;
    }else if(!started){
      /* الحديث سببٌ للقراءة، والزر يقول بوضوح ماذا يحدث عند الضغط. */
      html=`<section class="zf-kahf" aria-label="سورة الكهف">
        <blockquote class="zf-kahf-hadith">«من قرأ سورة الكهف يوم الجمعة، أضاء له من النور ما بين الجمعتين»</blockquote>
        <div class="zf-kahf-row"><a class="zt-btn" href="/quran-read/18/?from=zad">${book}<span>اقرأ سورة الكهف</span></a>
          <span class="zt-sub">${ar(total)} صفحة</span></div></section>`;
    }else{
      const left=total-read;
      html=`<section class="zf-kahf" aria-label="سورة الكهف">
        <div class="zt-progress">
          <div class="zf-kahf-head"><span class="zf-kahf-title">سورة الكهف</span><span class="zt-sub">الصفحة ${ar(next)}</span></div>
          <span class="zf-kahf-count">قرأت ${ar(read)} من ${ar(total)} صفحة</span>
          <span class="zt-bar"><i style="width:${(read/total*100).toFixed(1)}%"></i></span></div>
        <a class="zt-btn" href="/quran-read/?page=${next}&amp;from=zad">${book}<span>تابع القراءة</span></a></section>`;
    }
  }
  if(host.dataset.zfHtml===html)return;
  host.dataset.zfHtml=html;
  host.innerHTML=html;
  host.hidden=!html;
}

/* ── «وردك اليوم» ──
   ثلاثة أذكار، مئة مرة لكلٍّ منها، ويتجدد العدّ بعد الفجر (أو منتصف الليل بلا مدينة). */
const ZW_KEY="zad:wird-v1";
export const ZW_GOAL=100;
const ZW_ITEMS=[
  {text:"أستغفر الله",tab:"أستغفر الله"},
  {text:"لا إله إلا الله",tab:"لا إله إلا الله"},
  {text:"اللهم صلّ على سيدنا محمد",tab:"الصلاة على النبي ﷺ"}
];
/* محيط الحلقة الصغيرة (r=34) والكبيرة (r=110) */
const ZW_RING=213.6;
export const ZW_BIG=691.15;
let zwActive=0;
export function zwDayKey(now=Date.now()){
  const cfg=typeof ptGet==="function"&&typeof ptReady==="function"&&ptReady()?ptGet():null;
  if(cfg){
    try{
      const fajr=ptTimes(cfg,new Date(now)).fajr.getTime();
      return dateISOInZone(new Date(now<fajr?now-864e5:now),cfg.tz);
    }catch(_){}
  }
  const d=new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}
export function zwLoad(){
  const day=zwDayKey();
  try{
    const saved=JSON.parse(localStorage.getItem(ZW_KEY)||"null");
    if(saved&&saved.day===day&&Array.isArray(saved.counts)&&saved.counts.length===ZW_ITEMS.length)
      return {day,counts:saved.counts.map(n=>Math.max(0,Math.min(ZW_GOAL,Number(n)||0)))};
  }catch(_){}
  return {day,counts:ZW_ITEMS.map(()=>0)};
}
function zwSave(wird){try{localStorage.setItem(ZW_KEY,JSON.stringify(wird))}catch(_){}}

/* ── شاشة العدّ ── */
export function zwOpen(i){
  zwActive=Math.max(0,Math.min(ZW_ITEMS.length-1,Number(i)||0));
  const screen=document.getElementById("zw-screen");
  if(!screen)return;
  screen.hidden=false;
  document.body.classList.add("zw-open");
  zwPaint();
  zkArmRootGuard();
  document.getElementById("zw-tap")?.focus({preventScroll:true});
}
export function zwClose(){
  const screen=document.getElementById("zw-screen");
  if(!screen||screen.hidden)return false;
  screen.hidden=true;
  document.body.classList.remove("zw-open");
  zaOnWirdClose();
  return true;
}
export function zwIsOpen(){return !!document.getElementById("zw-screen")&&!document.getElementById("zw-screen").hidden}
function zwPaint(){
  const {counts}=zwLoad(),n=counts[zwActive],done=n>=ZW_GOAL;
  const tabs=document.getElementById("zw-tabs");
  if(tabs)tabs.innerHTML=ZW_ITEMS.map((it,i)=>`<button type="button" role="tab" class="zw-tab" aria-selected="${i===zwActive}" data-zw-tab="${i}">
      <span>${it.tab}</span><small>${counts[i]>=ZW_GOAL?"اكتمل":ar(counts[i])+" / "+ar(ZW_GOAL)}</small></button>`).join("");
  tabs?.querySelectorAll("[data-zw-tab]").forEach(b=>b.onclick=()=>{zwActive=Number(b.dataset.zwTab);zwPaint()});
  document.getElementById("zw-text").textContent=ZW_ITEMS[zwActive].text;
  const tap=document.getElementById("zw-tap");
  tap.classList.toggle("done",done);
  tap.setAttribute("aria-label",done?"اكتمل الذكر مئة مرة":`اضغط للعدّ، ${ar(n)} من ${ar(ZW_GOAL)}`);
  document.getElementById("zw-arc").style.strokeDashoffset=(ZW_BIG*(1-n/ZW_GOAL)).toFixed(1);
  document.getElementById("zw-count").textContent=ar(n);
  document.getElementById("zw-hint").textContent=done?"تقبّل الله منك":"اضغط في أي مكان من الدائرة";
  const complete=document.getElementById("zw-complete");if(complete)complete.hidden=done;
}
function zwTap(){
  const wird=zwLoad(),n=wird.counts[zwActive];
  if(n>=ZW_GOAL)return;
  wird.counts[zwActive]=n+1;
  zwSave(wird);
  /* اهتزاز خفيف مع كل نقرة، وأوضح عند المئة (أندرويد؛ آيفون لا يتيحه للمواقع). */
  try{navigator.vibrate?.(n+1>=ZW_GOAL?[40,60,40]:8)}catch(_){}
  zwPaint();
}
/* قد يُقرأ الذكر خارج التطبيق: «أتممته» يكمله مرة واحدة بدل مئة نقرة، و«إعادة العدّ» تتراجع عنه. */
function zwComplete(){
  const wird=zwLoad();
  if(wird.counts[zwActive]>=ZW_GOAL)return;
  wird.counts[zwActive]=ZW_GOAL;
  zwSave(wird);
  try{navigator.vibrate?.([40,60,40])}catch(_){}
  zwPaint();
}
function zwReset(){
  const wird=zwLoad();
  wird.counts[zwActive]=0;
  zwSave(wird);
  zwPaint();
}
(function zwInit(){
  document.getElementById("zw-tap")?.addEventListener("click",zwTap);
  document.getElementById("zw-reset")?.addEventListener("click",zwReset);
  document.getElementById("zw-complete")?.addEventListener("click",zwComplete);
  document.getElementById("zw-back")?.addEventListener("click",()=>{if(zwClose())zkArmRootGuard()});
  document.addEventListener("keydown",event=>{if(event.key==="Escape"&&zwIsOpen())zwClose()});
})();
