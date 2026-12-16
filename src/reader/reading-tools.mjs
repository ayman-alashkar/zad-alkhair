/* أدوات القراءة: التحديد، والقائمة العائمة، والتنقل بين الصفحات، والعلامات.
   الضغطات على الكلمات في gestures.mjs، والتقليب بالسحب في bindPageSwipe هنا. */
import { nextAyahRef, previousAyahRef, startSelected } from "./audio-playback.mjs";
import { ayahAt, ayahElements, clearAyahHighlight, highlightAyah } from "./ayah-marks.mjs";
import { hasMutashabihat, wordText } from "./card/index.mjs";
import { bindGestures, onGesture } from "./gestures.mjs";
import { HIGHLIGHTS, markOf, setHighlight, setNote } from "./hafiz.mjs";
import { openQuranSearch } from "./library.mjs";
import { ensurePage, getPageData, getVersePage, hideTools, prefetchAround, showNotice, showToast, showToolsFor, trimPageDom } from "./mushaf.mjs";
import { explainBlocked, offlineBlocked } from "./offline-packs.mjs";
import { JUZ_PAGES, pageMilestoneLabel, TOTAL_PAGES, verseParts } from "./quran-structure.mjs";
import { loading, menu, track } from "./reader-dom.mjs";
import { reading } from "./reader-state.mjs";
import { isSurahOnly, RECITERS } from "./reciters.mjs";
import { shownAyah } from "./riwaya-player.mjs";
import { riwaya } from "./riwaya.mjs";
import { STORAGE_KEYS, storageJsonGet, storageJsonSet, storageSet } from "./storage.mjs";
import { setStopMark, stopMark } from "./stop-mark.mjs";
import { reciteCovers, toggleRecitedAyah } from "./recite.mjs";
import { initScrollView, isScrollView, showPage } from "./scroll-view.mjs";
import { GHARIB_SOURCE, gharibAt, gharibOfPage } from "./gharib.mjs";
import { tafsirAyahRecord, tafsirFadlForSurah } from "./tafsir.mjs";
import { cleanSimpleQuranText, uthmaniLoad, uthmaniVerse, uthmaniVerseNow } from "./uthmani.mjs";
import { ar, escapeHtml } from "./util.mjs";
import { openCard, reportTarget, reportToggle } from "./card/index.mjs";

function clearVerseContext(){
  const context=document.getElementById("readerContext");if(!context)return;
  clearTimeout(context._t);context.classList.remove("show");context.replaceChildren();context.removeAttribute("title");
}
function showVerseContext(v){
  const context=document.getElementById("readerContext");if(!context)return;
  clearTimeout(context._t);
  const shown=shownAyah(v.s,v.a);
  context.innerHTML=`<span class="context-surah">سورة ${escapeHtml(v.sname)}</span> <span class="context-ayah">الآية ${ar(shown)}</span>`;
  context.title=`سورة ${v.sname} · الآية ${ar(shown)}`;
  context.classList.add("show");showToolsFor(5400);
  context._t=setTimeout(clearVerseContext,5000);
}
export function clearVerseSelection(){
  closeGharibPop();
  clearVerseContext();
  clearAyahHighlight();
  reading.selectedKey=null;reading.selectedAnchor=null;pendingReveal=null;closeMenu();
}
/* Choose once per tap; do not move a control while that tap is in progress. */
export function placeReaderToolbar(anchor=null,point=null){
  const toolbar=document.querySelector(".bottom"),header=document.querySelector(".topbar");
  document.body.classList.remove("reader-tools-top");
  if(!toolbar||!header)return;
  const rect=anchor?.getBoundingClientRect();
  const target=point||(rect?{x:rect.left+rect.width/2,y:rect.top+rect.height/2}:null);
  if(!target)return;
  // offsetTop excludes the toolbar's hide/show translation. Measuring its
  // normal position also respects the phone, tablet and desktop dock sizes.
  const bounds=toolbar.getBoundingClientRect(),bottomTop=toolbar.offsetTop;
  const top=header.offsetTop+header.offsetHeight+4;
  const overlaps=target.x>=bounds.left-8&&target.x<=bounds.right+8&&
    target.y>=bottomTop-8&&target.y<=bottomTop+toolbar.offsetHeight+8;
  if(overlaps&&target.y>top+toolbar.offsetHeight+8){
    toolbar.style.setProperty("--reader-tools-top",top+"px");
    document.body.classList.add("reader-tools-top");
  }
}
/* When a page is taller than the screen (landscape, tablets), a verse chosen
   by a link, bookmark, index or the recitation may sit below the fold. Scroll
   its page so the verse rests in the upper third, clear of the bottom tools.
   A tapped verse is already on screen, so taps never scroll.
   The page is often still being fitted when the verse is chosen (it cannot
   scroll yet), so the request waits in pendingReveal; fitPage() applies it
   once the page has its final height. */
let pendingReveal=null;
export function revealVerse(anchor){
  pendingReveal=anchor||null;
  applyPendingReveal();
}
export function afterPageFit(root){
  if(pendingReveal&&root.contains(pendingReveal))applyPendingReveal();
}
function applyPendingReveal(){
  const anchor=pendingReveal;
  if(!anchor?.isConnected){pendingReveal=null;return}
  const stage=anchor.closest(".page-stage");
  if(!stage||!stage.classList.contains("scrolls"))return; // not fitted yet, or the page fits the screen
  pendingReveal=null;
  const header=document.querySelector(".topbar");
  const view=stage.getBoundingClientRect(),verse=anchor.getBoundingClientRect();
  const visibleTop=Math.max(view.top,header?header.getBoundingClientRect().bottom:view.top);
  const visibleBottom=view.bottom-(document.querySelector(".bottom")?.offsetHeight||0);
  if(verse.top>=visibleTop&&verse.bottom<=visibleBottom)return;
  // At the start of a surah, show its name banner and basmala above the verse
  // too, as long as the verse itself still fits on screen.
  let start=verse.top,line=anchor.closest(".line");
  for(let i=0;i<2&&(line=line?.previousElementSibling);i++){
    if(!line.querySelector(".surah-line,.bismillah-line"))break;
    start=line.getBoundingClientRect().top;
  }
  const room=visibleBottom-visibleTop;
  stage.scrollTop+=start<verse.top&&verse.bottom-start+8<=room
    ?start-visibleTop-4
    :verse.top-visibleTop-room/3;
  // The tools were placed against the verse's old position; place them again.
  if(reading.selectedAnchor===anchor)placeReaderToolbar(anchor);
}
export function selectVerse(k,anchor,force=false,point=null){
  if(!force && reading.selectedKey===k){
    clearVerseSelection();
    hideTools();
    return false;
  }
  reading.selectedKey=k;reading.selectedAnchor=anchor||reading.selectedAnchor;
  uthmaniLoad(verseParts(k).s);
  clearAyahHighlight();
  highlightAyah(k);
  if(point)pendingReveal=null;else revealVerse(reading.selectedAnchor);
  placeReaderToolbar(reading.selectedAnchor,point);
  const v=verseParts(k);showVerseContext(v);
  return true;
}
function clearWordPick(){document.querySelectorAll(".word-picked").forEach(e=>e.classList.remove("word-picked"))}
function pickWord(ayah,anchor,gi,point){
  selectVerse(ayah,anchor,true,point);
  const el=wordElement(pageOfElement(anchor),gi)||anchor?.closest?.("[data-gi]");
  if(!el)return;
  if(el.classList.contains("word")){ensureGoldFilter();el.dataset.ink=el.textContent}
  el.classList.add("word-picked");
}
/* مرشّح يملأ شكل الحروف بلون واحد: ذهبي زاد الخير نهارًا (--gold) وليلًا (--gold-hi). */
function ensureGoldFilter(){
  if(document.getElementById("zk-gold"))return;
  const box=document.createElement("div");
  box.setAttribute("aria-hidden","true");
  box.style.cssText="position:absolute;width:0;height:0;overflow:hidden";
  box.innerHTML=`<svg width="0" height="0"><filter id="zk-gold" color-interpolation-filters="sRGB"><feFlood flood-color="#C59A4A"/><feComposite in2="SourceAlpha" operator="in"/></filter><filter id="zk-gold-d" color-interpolation-filters="sRGB"><feFlood flood-color="#E4C980"/><feComposite in2="SourceAlpha" operator="in"/></filter></svg>`;
  document.body.appendChild(box);
}
function pageOfElement(el){return Number(el?.closest?.(".page")?.dataset.page)||reading.currentPage}
function wordElement(page,gi){return document.querySelector(`.page[data-page="${page}"] [data-gi="${gi}"]`)}
function openWordCard(gi,anchor,section,extra={}){
  closeMenu();
  /* دون اتصال ولم يُنزَّل الأساس: لا بيانات للنافذة، فيُشرح ما يفعله المستخدم. */
  if(offlineBlocked("base")){explainBlocked("base");return}
  return openCard({page:pageOfElement(anchor),gi,riwaya:riwaya(),...extra},{
    section,
    toast:showToast,
    onNavigate:(page,g)=>go(page).then(()=>{
      const el=wordElement(page,g),at=el&&ayahAt(el);
      if(at)selectVerse(at.ayah,at.anchor,true);
    }),
  });
}
/* علامة الآية: في مصحف الرواية بياناتها على العلامة نفسها (digitalkhatt.mjs)، وفي حفص رقمها رقم الآية.
   الكلمة المرجع آخر كلمة في الآية قبل العلامة. */
function openMarkerCard(end,ayah){
  const page=pageOfElement(end);
  if(end.dataset.head!=null){
    const nr=Number(end.dataset.nr||0),nh=Number(end.dataset.nh||0);
    openWordCard(Number(end.dataset.head),end,"ayah-count",{marker:{nr,nh,ty:end.dataset.ty||""}});return true;
  }
  const a=Number(String(ayah).split(":")[1]),root=end.closest(".page");
  const words=root?[...root.querySelectorAll(`[data-ayah="${ayah}"] [data-gi],[data-ayah="${ayah}"][data-gi]`)]:[];
  if(!words.length||!a)return false;
  openWordCard(Number(words[words.length-1].dataset.gi),end,"ayah-count",{marker:{nr:a,nh:a,ty:""}});return true;
}
/* التفسير (زر الشريط وقائمة الآية): نافذة التفسير للآية المختارة، أو أول آية في الصفحة. */
function openAyahCard(){
  const page=reading.currentPage,root=document.querySelector(`.page[data-page="${page}"]`);
  const el=reading.selectedKey?root?.querySelector(`[data-ayah="${reading.selectedKey}"][data-gi]`):root?.querySelector("[data-gi]");
  if(!el)return openTafsir();
  return openWordCard(Number(el.dataset.gi),el,"tafsir");
}

/* ---------- تظليل الكلمة وتعليقها (hafiz.mjs) ---------- */
async function markMeta(gi,anchor){
  const page=pageOfElement(anchor),el=wordElement(page,gi)||anchor,at=el&&ayahAt(el);
  return {p:page,k:at?.ayah||reading.selectedKey||"",w:await wordText(page,gi).catch(()=>"")};
}
function openHighlightPicker(gi,anchor){
  const cur=markOf(gi)?.c||0;
  menu.classList.remove("word");
  menu.innerHTML=HIGHLIGHTS.map(h=>`<button type="button" class="menu-btn hz-pick${cur===h.id?" on":""}" data-hz="${h.id}" aria-label="تظليل ${h.name}"><i class="hz-sw hz-c${h.id}"></i><span class="menu-label">${h.name}</span></button>`).join("")+
    (cur?`<button type="button" class="menu-btn" data-hz="0"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg><span class="menu-label">إزالة</span></button>`:"");
  menu.querySelectorAll("[data-hz]").forEach(b=>b.onclick=async()=>{closeMenu();setHighlight(gi,Number(b.dataset.hz),await markMeta(gi,anchor))});
  placeMenu(anchor);
}
/* نافذة التعليق: الكلمة وموضعها، ولون التظليل، والتعليق. بأسلوب نوافذ زاد الخير، وتُحفظ معًا. */
export function openNote(gi,anchor){
  closeMenu();
  const page=pageOfElement(anchor),m=markOf(gi)||{},el=wordElement(page,gi)||anchor,at=el&&ayahAt(el);
  let color=m.c||0;
  const k=at?.ayah||m.k||reading.selectedKey||"",v=k?verseParts(k):null;
  const when=m.t&&m.n?new Intl.DateTimeFormat("ar",{day:"numeric",month:"long",year:"numeric"}).format(new Date(m.t)):"";
  const sw=(id,label)=>`<button type="button" class="hz-swatch${color===id?" on":""}" data-c="${id}" aria-label="${label}" aria-pressed="${color===id}">${id?`<i class="hz-sw hz-c${id}"></i>`:'<i class="hz-sw hz-none"></i>'}<span>${label}</span></button>`;
  const b=sheet(m.n?"تعليقك":"تعليق جديد",`<div class="hz-note-view">
    <div class="hz-note-head"><div class="hz-note-word"></div>${v?`<div class="ref">سورة ${escapeHtml(v.sname)} · الآية ${ar(shownAyah(v.s,v.a))}</div>`:""}</div>
    <div class="hz-label">التظليل</div>
    <div class="hz-swatches">${sw(0,"بلا")}${HIGHLIGHTS.map(h=>sw(h.id,h.name)).join("")}</div>
    <div class="hz-label">التعليق</div>
    <textarea class="hz-note-text" rows="6" maxlength="2000" placeholder="ما تريد أن تتذكره عند هذه الكلمة: خطأ تكرر، أو متشابه، أو فائدة…">${escapeHtml(m.n||"")}</textarea>
    <div class="hz-note-meta"><span class="hz-count"></span>${when?`<span>آخر تعديل: ${when}</span>`:""}</div>
    <div class="hz-note-actions"><button type="button" class="hz-note-save">حفظ</button><button type="button" class="hz-note-cancel">إلغاء</button>${m.n||m.c?`<button type="button" class="hz-note-del">حذف</button>`:""}</div>
    <div class="hz-note-hint">محفوظ في هذا المتصفح، ويظهر في «تظليلاتي وتعليقاتي» من الفهرس.</div></div>`);
  wordText(page,gi).then(t=>{const w=b.querySelector(".hz-note-word");if(w)w.textContent=t});
  const ta=b.querySelector("textarea"),count=b.querySelector(".hz-count");
  const upd=()=>{count.textContent=`${ar(ta.value.length)} / ${ar(2000)}`};upd();ta.addEventListener("input",upd);
  b.querySelectorAll("[data-c]").forEach(x=>x.onclick=()=>{color=Number(x.dataset.c);b.querySelectorAll("[data-c]").forEach(y=>{const on=y===x;y.classList.toggle("on",on);y.setAttribute("aria-pressed",String(on))})});
  b.querySelector(".hz-note-save").onclick=async()=>{
    const text=ta.value,meta=await markMeta(gi,anchor);b.remove();
    setHighlight(gi,color,meta);setNote(gi,text,meta);
    showToast(text.trim()?"حُفظ التعليق":color?"حُفظ التظليل":"أُزيل التعليق");
  };
  b.querySelector(".hz-note-cancel").onclick=()=>b.remove();
  const del=b.querySelector(".hz-note-del");if(del)del.onclick=()=>{b.remove();setNote(gi,"");setHighlight(gi,0);showToast("حُذف")};
  if(!m.n)setTimeout(()=>ta.focus(),60);
}

/* ---------- paging: exactly one page per gesture ---------- */
export function loadList(key){
  const x=storageJsonGet(key,[]);return Array.isArray(x)?x:[];
}
function saveList(key,list){return storageJsonSet(key,list)}
export const RECENT_VISITS_LIMIT=5;
/* «آخر الزيارات» في الفهرس: الموضع الذي تُرك، عند فتح القارئ (موضع الجلسة السابقة) وعند كل
   قفزة إلى موضع بعيد (من الفهرس أو البحث أو العلامات) دون إعادة تحميل. الصفحة الواحدة مرة
   واحدة، بأحدث زيارة. */
export function archivePreviousVisit(item){
  if(!item||!Number.isFinite(+item.page))return;
  const key=STORAGE_KEYS.recentVisits,list=loadList(key).filter(x=>Number(x?.page)!==+item.page);
  list.unshift({page:+item.page,savedAt:+item.savedAt||Date.now()});
  saveList(key,list.slice(0,RECENT_VISITS_LIMIT));
}
export function saveLastPosition(){
  storageJsonSet(STORAGE_KEYS.lastPosition,{page:reading.currentPage,savedAt:Date.now()});
  recordJuzProgress(reading.currentPage);
  recordKahfVisit(reading.currentPage);
}
/* ── تقدّم المستخدم في أجزائه من الختمة ──
   الرئيسية تحفظ ملخص الختمة النشطة (رمزها وأجزاء المستخدم). هنا يُحفظ أبعد صفحة
   بلغها القارئ داخل كل جزء من أجزائه غير المكتملة؛ أي صفحة خارجها لا تؤثر.
   رابط الختمة (?code=…&juz=…) يُحسب أيضًا، لمن فتح جزءه قبل أن يمر بالرئيسية. */
const JUZ_PROGRESS_KEY="zad:juz-progress-v1";
const juzProgressEntry=(()=>{try{const e=readerEntryParams();return e.code&&e.juz?{code:e.code,juz:e.juz}:null}catch(_){return null}})();
/* صفحات سورة الكهف التي فُتحت، بوقت آخر فتح لكلٍّ منها. تعدّها بطاقة الجمعة في
   الرئيسية (friday-wird.js) لما بين مغرب الخميس ومغرب الجمعة. */
function recordKahfVisit(page){
  const p=Number(page);
  if(!(p>=293&&p<=304))return;
  const visits=storageJsonGet("zad:kahf-pages-v1",{})||{};
  visits[p]=Date.now();
  storageJsonSet("zad:kahf-pages-v1",visits);
}
function recordJuzProgress(page){
  const p=Number(page);
  if(!Number.isInteger(p))return;
  const tracked=[];
  const summary=storageJsonGet("zad:today-khatmah-v1",null);
  if(summary&&summary.code&&Array.isArray(summary.mine))
    for(const j of summary.mine)if(j&&!j.done)tracked.push([summary.code,Number(j.n)]);
  if(juzProgressEntry)tracked.push([juzProgressEntry.code,juzProgressEntry.juz]);
  if(!tracked.length)return;
  const progress=storageJsonGet(JUZ_PROGRESS_KEY,{})||{};
  let changed=false;
  for(const [code,n] of tracked){
    const range=JUZ_PAGES[n-1];
    if(!range||p<range[0]||p>range[1])continue;
    const byCode=progress[code]||(progress[code]={});
    if(!(Number(byCode[n])>=p)){byCode[n]=p;changed=true}
  }
  if(!changed)return;
  /* Only the khatmahs still in play are kept, so the record never grows without bound. */
  const keep=new Set(tracked.map(([code])=>code));
  for(const code of Object.keys(progress))if(!keep.has(code))delete progress[code];
  storageJsonSet(JUZ_PROGRESS_KEY,progress);
}
export function saveReaderSurface(surface,extra={}){
  storageJsonSet(STORAGE_KEYS.lastSurface,{surface,page:reading.currentPage,savedAt:Date.now(),...extra});
}
function cleanConsumedReaderTarget(){
  try{
    const url=new URL(location.href);
    for(const key of ["home","listen","juz","page","surah","ayah"])url.searchParams.delete(key);
    const direct=directQuranPath();
    if(direct?.mode==="read"&&!direct.surah)url.searchParams.set("page",String(reading.currentPage));
    if(/^#ayah=/i.test(url.hash))url.hash="";
    history.replaceState(history.state,"",url.href);
  }catch(_){ }
}
export function enterReaderSurface({consumeTarget=true,fromHome=false}={}){
  saveLastPosition();
  saveReaderSurface("reader");
  /* go() يمرّ هنا مع كل صفحة، والتلاوة تقلب الصفحات وحدها؛ فلا يُنسى أن المصحف فُتح من
     مشغّل التلاوة إلا إذا فُتح من الفهرس. */
  if(fromHome){reading.readerReturnToListen=false;reading.readerReturnToQuranHome=true;storageSet(STORAGE_KEYS.readerParent,"quran-home")}
  if(consumeTarget)cleanConsumedReaderTarget();
}
/* إظهار الصفحة الحالية ثم ما يتبع تغيّرها. الإظهار يختلف بالعرض: الأفقي يحرّك المسار، والشاقولي يمرّر
   إليها (scroll-view.mjs). وما يتبع التغيّر واحد في العرضين (pageChanged). */
export function updatePage(animate=true,savePosition=true){
  placeCurrentPage(animate);
  pageChanged(savePosition);
}
function placeCurrentPage(animate){
  if(isScrollView()){showPage(reading.currentPage,animate);return}
  track.style.transition=animate?"transform .31s cubic-bezier(.2,.78,.2,1)":"none";
  track.style.transform=`translateX(${-(TOTAL_PAGES-reading.currentPage)*100}vw)`;
}
function pageChanged(savePosition){
  document.dispatchEvent(new CustomEvent("zad:page-changed",{detail:reading.currentPage}));   // للتلميحات وغيرها
  document.getElementById("prevBtn").disabled=reading.currentPage===1;
  document.getElementById("nextBtn").disabled=reading.currentPage===TOTAL_PAGES;
  document.getElementById("desktopPrevBtn").disabled=reading.currentPage===1;
  document.getElementById("desktopNextBtn").disabled=reading.currentPage===TOTAL_PAGES;
  closeMenu();
  syncPageBookmarkButton();
  if(savePosition)saveLastPosition();
  const milestone=pageMilestoneLabel(reading.currentPage);
  if(milestone)showNotice(milestone);
}
const PREFETCH_AFTER_TURN_MS=350;
export async function go(p){
  /* لا ننتقل قبل اكتمال الإقلاع وخطوطه؛ وتبقى شاشة التحميل حتى نبلغ الصفحة المطلوبة. */
  if(!reading.readerBooted){reading.readerGoPending=true;await reading.readerBootReady}
  const target=Math.max(1,Math.min(TOTAL_PAGES,Number(p)||1));
  if(reading.navigationBusy||target===reading.currentPage){if(reading.readerGoPending){reading.readerGoPending=false;loading.classList.add("hide")}return}
  reading.navigationBusy=true;
  try{
    await ensurePage(target);
    clearVerseSelection();
    /* قفزة لا تقليب: الموضع المتروك يُحفظ في «آخر الزيارات». */
    const from=reading.currentPage,jump=reading.readerBooted&&Math.abs(target-from)>2;
    if(jump)archivePreviousVisit({page:from,savedAt:Date.now()});
    reading.currentPage=target;
    noteReturnPoint(from,target,jump);updatePage(true);enterReaderSurface({consumeTarget:true});
    /* لا يعود التمرير معلّقًا على نوع المؤشّر: أي صفحة قد تصير قابلة للتمرير،
       فتُفتح من أعلاها دائمًا. وهو بلا أثر على الصفحات التي تكتمل. */
    requestAnimationFrame(()=>{
      const s=document.querySelector(`.page[data-page="${target}"] .page-stage`);
      if(s)s.scrollTop=0;
    });
    /* الجارتان بعد انتهاء حركة التقليب: إضافة خطّ صفحة إلى المستند تعيد ترتيب الصفحات المرسومة، فلا تقع في وسط الحركة. */
    setTimeout(()=>prefetchAround(target).then(()=>trimPageDom(target)),PREFETCH_AFTER_TURN_MS);
  }catch(e){console.error("QCF page load failed",target,e);showToast("تعذّر تحميل الصفحة "+ar(target))}
  finally{reading.navigationBusy=false;if(reading.readerGoPending){reading.readerGoPending=false;loading.classList.add("hide")}}
}

/* ---------- التقليب بالسحب ----------
   الصفحة تتبع الإصبع لحظة بلحظة (كتقليب الورق)، ثم تكمل إلى الصفحة المجاورة إن تجاوز السحب
   خُمس الشاشة أو كان سريعًا، وإلا ترتد إلى مكانها. الاتجاه يُحسم من أول ١٠ بكسل: الأفقي تقليب،
   والرأسي يبقى لتمرير الصفحات الطويلة (touch-action: pan-y على المسار). الصفحتان المجاورتان
   محمّلتان مسبقًا (prefetchAround)، فلا فراغ خلف الصفحة المسحوبة.
   كتاب عربي: السحب إلى اليمين يُظهر الصفحة التالية من اليسار. */
const SWIPE_DECIDE_PX=10;      // قبلها لا نعرف أهو سحب أفقي أم رأسي أم ضغطة
const SWIPE_COMMIT_RATIO=.2;   // نسبة عرض الشاشة التي تكفي لإكمال التقليب
const SWIPE_FLICK=.45;         // سرعة (بكسل/ملّي ثانية) تكفي لإكماله وإن كان السحب قصيرًا
const trackBase=()=>-(TOTAL_PAGES-reading.currentPage)*100;
function snapBack(){
  track.style.transition="transform .26s cubic-bezier(.2,.78,.2,1)";
  track.style.transform=`translateX(${trackBase()}vw)`;
}
function bindPageSwipe(){
  let s=null;   // {id, x, y, dx, horiz, recent:[{x,t}]}
  track.addEventListener("pointerdown",e=>{
    if(s||isScrollView()||document.documentElement.classList.contains("guide-on")||(e.pointerType==="mouse"&&e.button!==0))return;   // في العرض الشاقولي وفي دليل الاستخدام لا تقليب بالسحب
    s={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,horiz:null,recent:[{x:e.clientX,t:e.timeStamp}]};
  });
  track.addEventListener("pointermove",e=>{
    if(!s||e.pointerId!==s.id)return;
    const dx=e.clientX-s.x,dy=e.clientY-s.y;
    if(s.horiz===null){
      if(Math.hypot(dx,dy)<SWIPE_DECIDE_PX)return;
      s.horiz=Math.abs(dx)>Math.abs(dy)*1.15&&!reading.navigationBusy;
      if(!s.horiz)return;
      /* يبدأ تتبع الصفحة من هذه النقطة، فلا تقفز بمقدار عتبة الحسم. */
      s.x=e.clientX;
      track.style.transition="none";
      try{track.setPointerCapture(e.pointerId)}catch(_){}
      closeMenu();
      return;
    }
    if(!s.horiz)return;
    /* عند أول المصحف وآخره تقاوم الصفحة السحب ولا تنتقل. */
    const edge=(dx>0&&reading.currentPage>=TOTAL_PAGES)||(dx<0&&reading.currentPage<=1);
    s.dx=edge?dx/3:dx;
    s.recent.push({x:e.clientX,t:e.timeStamp});if(s.recent.length>5)s.recent.shift();
    track.style.transform=`translateX(calc(${trackBase()}vw + ${s.dx}px))`;
  });
  const end=e=>{
    if(!s||e.pointerId!==s.id)return;
    const st=s;s=null;
    if(!st.horiz)return;
    const a=st.recent[0],b=st.recent[st.recent.length-1];
    /* إصبع توقف ثم رُفع ليس دفعة سريعة، وإن كان قد أسرع قبل توقفه. */
    const v=b.t>a.t&&e.timeStamp-b.t<90?(b.x-a.x)/(b.t-a.t):0;
    const dir=Math.sign(st.dx),target=reading.currentPage+dir;
    const far=Math.abs(st.dx)>innerWidth*SWIPE_COMMIT_RATIO;
    const flick=Math.abs(v)>SWIPE_FLICK&&Math.sign(v)===dir&&Math.abs(st.dx)>24;
    if(e.type==="pointercancel"||!dir||!(far||flick)||target<1||target>TOTAL_PAGES){snapBack();return}
    const before=reading.currentPage;
    go(target).then(()=>{if(reading.currentPage===before)snapBack()});
  };
  track.addEventListener("pointerup",end);
  track.addEventListener("pointercancel",end);
}

/* ---------- «الرجوع إلى موضع القراءة» ----------
   بعد أي قفزة لأكثر من صفحتين (التصفّح، الفهرس، البحث، العلامة، رابط) يخرج من حافة الشاشة زر
   فيه رقم الصفحة المتروكة، فيستكشف القارئ دون أن يضيع موضعه. بعد ثوانٍ ينطوي إلى لسان صغير على
   الحافة، ولمس اللسان يُخرجه ثانية. يختفي كليًّا بالضغط عليه (فيرجع)، أو على ×، أو حين يرجع
   القارئ بنفسه، أو بعد ثلاث صفحات متتالية من الموضع الجديد (بدأ القراءة هنا). */
const RETURN_AFTER_TURNS=3,RETURN_OPEN_MS=5000;
let returnPoint=null,returnBtn=null,returningNow=false;
function returnPill(){
  if(returnBtn)return returnBtn;
  returnBtn=document.createElement("div");
  returnBtn.className="zk-return";
  returnBtn.innerHTML=`<button type="button" class="zk-return-tab" aria-label="الرجوع إلى موضع القراءة"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button><div class="zk-return-more"><button type="button" class="zk-return-go"><span>الرجوع إلى</span><b></b></button><button type="button" class="zk-return-x" aria-label="إخفاء"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`;
  returnBtn.querySelector(".zk-return-tab").onclick=()=>returnBtn.classList.contains("open")?foldReturnPill():openReturnPill();
  returnBtn.querySelector(".zk-return-go").onclick=()=>{
    const p=returnPoint?.page;hideReturnPill();
    if(p){returningNow=true;go(p).finally(()=>{returningNow=false})}
  };
  returnBtn.querySelector(".zk-return-x").onclick=hideReturnPill;
  document.body.append(returnBtn);
  return returnBtn;
}
function openReturnPill(){
  const el=returnPill();
  clearTimeout(el._t);
  el.classList.add("show","open");
  el._t=setTimeout(foldReturnPill,RETURN_OPEN_MS);
}
function foldReturnPill(){if(returnBtn){clearTimeout(returnBtn._t);returnBtn.classList.remove("open")}}
function hideReturnPill(){returnPoint=null;if(returnBtn){clearTimeout(returnBtn._t);returnBtn.classList.remove("show","open")}}
function noteReturnPoint(from,to,jump){
  if(jump&&!returningNow){
    /* قفزة ثانية قبل الرجوع: يبقى الرجوع إلى الموضع الأول الذي بدأ منه الاستكشاف. */
    const page=returnPoint?.page||from;
    if(page===to){hideReturnPill();return}
    returnPoint={page,turns:0};
    const el=returnPill(),bottom=document.querySelector(".bottom");
    if(bottom)document.documentElement.style.setProperty("--reader-bottom-h",bottom.offsetHeight+"px");
    el.querySelector(".zk-return-go b").textContent=ar(page);
    el.querySelector(".zk-return-go").setAttribute("aria-label",`الرجوع إلى الصفحة ${ar(page)}`);
    requestAnimationFrame(openReturnPill);
    return;
  }
  if(!returnPoint)return;
  if(to===returnPoint.page||++returnPoint.turns>=RETURN_AFTER_TURNS)hideReturnPill();
}

/* ---------- غريب الكلمة (gharib.mjs) ----------
   لمسة على كلمة ذهبية: فقاعة تحتها فيها العبارة ومعناها فقط، ومعها في هامش التذييل «جميع معاني الصفحة».
   والفقاعة مفتوحة، اللمسة التالية تغلقها مع الزر ولا تفعل غير ذلك (لا تحدد آية)، إلا لمسة على كلمة غريبة
   أخرى فتفتح معناها مباشرة. وتُغلق كذلك بالانتقال إلى صفحة أخرى. */
let ghPop=null,ghAll=null,ghPage=0,ghDismiss=null;
export function closeGharibPop(){
  ghPop?.remove();ghPop=null;ghDismiss=null;
  if(ghAll){clearTimeout(ghAll._t);ghAll.classList.remove("show")}
}
function showGharibAll(page){
  ghPage=page;
  const bottom=document.querySelector(".bottom");
  if(bottom)document.documentElement.style.setProperty("--reader-bottom-h",bottom.offsetHeight+"px");
  if(!ghAll){
    ghAll=document.createElement("button");
    ghAll.type="button";ghAll.className="gh-all";ghAll.textContent="جميع معاني الصفحة";
    ghAll.onclick=()=>{ghAll.classList.remove("show");closeGharibPop();openGharibSheet(ghPage)};
    document.body.append(ghAll);
  }
  clearTimeout(ghAll._t);
  requestAnimationFrame(()=>ghAll.classList.add("show"));
}
function openGharibPop(g,word,page){
  clearVerseSelection();
  const el=document.createElement("div");
  el.className="gh-pop";el.setAttribute("role","dialog");el.setAttribute("aria-label","معنى الكلمة");
  el.dataset.from=String(g.from);   // العبارة كلها: لمس أي كلمة منها ثانيةً يغلقها
  el.innerHTML=`<p><b></b><span class="gh-sep">:</span><span class="gh-m"></span></p>`;
  el.querySelector("b").textContent=g.text;
  el.querySelector(".gh-m").textContent=g.meaning;
  document.body.append(el);
  /* تحت الكلمة، وفوقها إن لم يتسع ما تحتها؛ والسهم يشير إلى الكلمة. */
  const r=word.getBoundingClientRect(),w=el.offsetWidth,h=el.offsetHeight;
  const x=Math.max(10,Math.min(innerWidth-w-10,r.left+r.width/2-w/2));
  const below=r.bottom+10+h<innerHeight-60;
  el.style.left=x+"px";el.style.top=(below?r.bottom+10:r.top-10-h)+"px";
  el.style.setProperty("--ax",Math.max(16,Math.min(w-16,r.left+r.width/2-x))+"px");
  el.classList.add(below?"below":"above");
  requestAnimationFrame(()=>el.classList.add("in"));
  ghPop=el;
  showGharibAll(page);
}
async function openGharibSheet(page){
  const items=await gharibOfPage(page);
  /* كل معنى قابل للإبلاغ (card/report.mjs) كما في البطاقة: زر «الإبلاغ عن خطأ» بجانب المصدر يُظهر علامة
     بجانب كل معنى، والبلاغ يحمل الصفحة والآية وأول كلمة في العبارة. */
  const rows=items.map(it=>{
    const v=verseParts(it.ayah);
    return `<div class="gh-row" data-report="${escapeHtml(`غريب الصفحة ${page}، الآية ${it.ayah}: ${it.text}`)}" data-ayah="${escapeHtml(it.ayah)}" data-gi="${it.from}"><i aria-label="الآية ${ar(v.a)}">${ar(v.a)}</i><p><b>${escapeHtml(it.text)}</b><span class="gh-sep">:</span>${escapeHtml(it.meaning)}</p></div>`;
  }).join("")||'<p class="gh-none">لا غريب في هذه الصفحة</p>';
  const b=sheet(`معاني الصفحة ${ar(page)}`,`<div class="gh-list">${rows}</div><div class="source zc-source"><div class="source-line"><span>المصدر: ${escapeHtml(GHARIB_SOURCE)}</span></div></div>`);
  if(items.length)b.querySelector(".zc-source").appendChild(reportToggle(b.querySelector(".gh-list"),{id:"gharib"},row=>{
    const v=verseParts(row.dataset.ayah);
    return {page,gi:Number(row.dataset.gi),surah:v.s,ayah:v.a,riwaya:"hafs"};
  }));
}

/* ---------- floating ayah menu ---------- */
/* القائمة لا تغطي الآية: فوقها إن اتسع ما فوقها، وإلا تحتها (.below)، وإن لم يتسع هذا ولا ذاك (آية أطول
   من الشاشة) فحول الكلمة المضغوطة. حدود الآية من كل أجزائها في الصفحة، لا من الكلمة وحدها. */
function placeMenu(anchor){
  const r=anchor.getBoundingClientRect();
  menu.classList.add("show");
  menu.classList.remove("below");
  const key=anchor.dataset?.ayah||anchor.closest?.("[data-ayah]")?.dataset.ayah,page=anchor.closest?.(".page");
  let top=r.top,bottom=r.bottom;
  if(key&&page)for(const el of page.querySelectorAll(`[data-ayah="${String(key).replace(/[^0-9:]/g,"")}"]`)){const b=el.getBoundingClientRect();if(b.height){top=Math.min(top,b.top);bottom=Math.max(bottom,b.bottom)}}
  const half=Math.max(128,menu.offsetWidth/2+8),need=menu.offsetHeight*1.16+14;
  const x=Math.max(half,Math.min(innerWidth-half,r.left+r.width/2));
  let y,below=false;
  if(top>=need)y=top;
  else if(innerHeight-bottom>=need){y=bottom;below=true}
  else if(r.top>=need)y=r.top;
  else{y=r.bottom;below=true}
  menu.classList.toggle("below",below);
  menu.style.left=x+"px";menu.style.top=y+"px";
}
export function closeMenu(){menu.classList.remove("show","word");if(!document.body.classList.contains("hidden-tools"))showToolsFor(2800)}
const WORD_ICONS={
  qiraat:'<path d="M4 6h16M4 12h10M4 18h7"/><circle cx="18" cy="16" r="3"/>',
  meaning:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
  mutashabihat:'<rect x="3" y="5" width="10" height="6" rx="1.5"/><rect x="11" y="13" width="10" height="6" rx="1.5"/>',
  highlight:'<path d="M9 15l-4 4h6l1-1"/><path d="M8.5 14.5l8-8 3 3-8 8z"/>',
  note:'<path d="M5 5h14v10H9l-4 4z"/>',
  more:'<rect x="4" y="4" width="7" height="7" rx="1.6"/><rect x="13" y="4" width="7" height="7" rx="1.6"/><rect x="4" y="13" width="7" height="7" rx="1.6"/><rect x="13" y="13" width="7" height="7" rx="1.6"/>',
};
function openPrimaryMenu(anchor,gi=null){
  const ayahRow=`<div class="menu-row">
    <button type="button" class="menu-btn play" data-act="listen"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7Z"/></svg><span class="menu-label">${isSurahOnly()?"استماع للسورة":"استماع"}</span></button>
    <button type="button" class="menu-btn" data-act="tafsir"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"><path d="M5.333 3c2.46-.003 4.836.887 6.667 2.5V21a10.07 10.07 0 0 0-6.667-2.5c-1.562 0-2.343 0-2.688-.22a1.160 1.160 0 0 1-.424-.425C2 17.51 2 16.895 2 15.663v-9.26c0-1.428 0-2.141.549-2.72c.548-.579 1.11-.609 2.234-.668Q5.056 3 5.333 3m13.334 0A10.07 10.07 0 0 0 12 5.5V21a10.07 10.07 0 0 1 6.667-2.5c1.562 0 2.343 0 2.688-.22c.207-.133.291-.218.424-.425c.221-.345.221-.96.221-2.192v-9.26c0-1.428 0-2.141-.549-2.72s-1.11-.609-2.234-.668Q18.944 3 18.667 3"/></g></svg><span class="menu-label">التفسير</span></button>
    <button type="button" class="menu-btn" data-act="share"><svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="2.4"/><circle cx="6" cy="12" r="2.4"/><circle cx="18" cy="19" r="2.4"/><path d="M8.2 10.9l7.6-4.7M8.2 13.1l7.6 4.7"/></svg><span class="menu-label">مشاركة</span></button></div>`;
  const wordBtn=(k,label)=>`<button type="button" class="menu-btn" data-word="${k}"><svg viewBox="0 0 24 24">${WORD_ICONS[k]}</svg><span class="menu-label">${label}</span></button>`;
  /* لا زر «القراءات» هنا: في الروايات تفتحها لمسة الكلمة الملوّنة، وفي حفص هي في «المزيد». */
  const wordRow=gi==null?"":`<div class="menu-row word-row">${wordBtn("meaning","المعنى")}${wordBtn("highlight","تظليل")}${wordBtn("note","تعليق")}${wordBtn("more","المزيد")}</div>`;
  menu.classList.toggle("word",gi!=null);
  menu.classList.toggle("op-off",offlineBlocked("base"));
  /* الكلمة الغريبة (حفص): معناها تحت أفعال الآية، كما في «مصحف المدينة». */
  const gh=gi!=null?gharibAt(pageOfElement(anchor),gi):null;
  const meanRow=gh?`<div class="menu-mean"><b>${escapeHtml(gh.text)}</b><span class="gh-sep">:</span>${escapeHtml(gh.meaning)}</div>`:"";
  menu.classList.toggle("has-mean",!!gh);
  menu.innerHTML=ayahRow+wordRow+meanRow;
  bindPrimaryMenu();
  menu.querySelectorAll("[data-word]").forEach(b=>b.onclick=()=>{
    const k=b.dataset.word;
    if(k==="highlight")return openHighlightPicker(gi,anchor);
    if(k==="note")return openNote(gi,anchor);
    openWordCard(gi,anchor,k==="more"?null:k);
  });
  placeMenu(anchor);
  /* المتشابهات زر خامس حين تكون الكلمة في عبارة متشابهة. */
  if(gi!=null)hasMutashabihat(gi).then(yes=>{
    const row=menu.querySelector(".word-row");
    if(!yes||!row||!menu.classList.contains("show"))return;
    row.querySelector('[data-word="meaning"]').insertAdjacentHTML("afterend",wordBtn("mutashabihat","متشابهات"));
    const nb=row.querySelector('[data-word="mutashabihat"]');nb.onclick=()=>openWordCard(gi,anchor,"mutashabihat");
  });
}
function openShareMenu(){
  menu.classList.remove("word");
  menu.innerHTML=`
    <button type="button" class="menu-btn" data-share="share"><svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.1.1l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1"/><path d="M14 11a5 5 0 0 0-7.1-.1l-2 2A5 5 0 0 0 12 20l1.1-1.1"/></svg><span class="menu-label">رابط</span></button>
    <button type="button" class="menu-btn" data-share="copy"><svg viewBox="0 0 24 24"><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg><span class="menu-label">نسخ</span></button>`;
  menu.querySelectorAll("[data-share]").forEach(b=>b.onclick=()=>doShare(b.dataset.share));
  if(reading.selectedAnchor)placeMenu(reading.selectedAnchor);
}
function bindPrimaryMenu(){
  menu.querySelectorAll("[data-act]").forEach(b=>b.onclick=()=>{
    const a=b.dataset.act;
    if(a==="share"){openShareMenu();return}
    closeMenu();
    if(a==="listen")startSelected();
    if(a==="tafsir")openAyahCard();
  });
}

/* ---------- Quran text from page JSON ---------- */
function verseTextCached(k){
  const out=[];
  for(const data of reading.pages.values())for(const line of data.lines||[])for(const w of line.words||[])
    if(w.verse_key===k&&w.type==="word"&&w.text)out.push(w.text);
  return out.join(" ");
}
function collectVerseWords(data,k,out){
  let found=false;
  for(const line of data?.lines||[])for(const w of line.words||[]){
    if(w.verse_key===k&&w.type==="word"&&w.text){out.push(w.text);found=true}
  }
  return found;
}
/* نص الآية للنسخ والمشاركة: بالرسم العثماني (uthmani.js)، ومن صفحات المصحف إن تعذّر. */
async function verseTextFull(k,pageHint=null){
  const uthmani=uthmaniVerseNow(k)||await uthmaniVerse(k);
  if(uthmani)return uthmani;
  return cleanSimpleQuranText(await verseTextFromPages(k,pageHint));
}
async function verseTextFromPages(k,pageHint=null){
  const out=[];
  const hinted=Number(pageHint);
  let start=null;
  if(hinted>=1&&hinted<=TOTAL_PAGES)start=Math.max(1,hinted-1);
  else{
    const indexedStart=await getVersePage(k).catch(()=>null);
    start=indexedStart||Math.max(1,reading.currentPage-1);
  }
  // A verse can cross a Mushaf page boundary. With a page hint we also inspect
  // the previous page so copying/bookmarks still work if the selected segment
  // is a continuation and the global verse index is unavailable offline.
  let seen=false;
  for(let p=start;p<=Math.min(TOTAL_PAGES,start+3);p++){
    try{
      const data=await getPageData(p),found=collectVerseWords(data,k,out);
      if(seen&&!found)break;
      seen=seen||found;
    }catch(_){break}
  }
  return out.length?out.join(" "):verseTextCached(k);
}
function directQuranSurah(s){
  return (document.querySelector('meta[name="zk-direct-reader"]')?.content||"").split(",").includes(String(s));
}
export function directQuranPath(){
  const m=/^\/quran-(read|listen)(?:\/([1-9]\d{0,2}))?\/?$/.exec(location.pathname);
  if(!m||m[2]&&!directQuranSurah(m[2]))return null;
  return {mode:m[1],surah:m[2]?Number(m[2]):null};
}
export function publicSurahUrl(s,ayah=null){
  const n=Number(s),u=new URL(`/quran-read/${n}/`,location.origin);
  const a=Number(ayah);
  if(Number.isInteger(a)&&a>=1)u.searchParams.set("ayah",String(a));
  return u.href;
}
export function publicJuzUrl(j){
  const n=Number(j);
  return new URL(`/quran-read/?juz=${n}`,location.origin).href;
}
function linkFor(k){
  const [s,a]=String(k||"").split(":").map(Number);
  return publicSurahUrl(s,a);
}
export function ayahFromHash(){
  const m=location.hash.match(/^#ayah=(\d{1,3}):(\d{1,3})$/);
  if(!m)return null;
  const s=Number(m[1]),a=Number(m[2]),max=Number(reading.chapterMap.get(s)?.verses_count||0);
  return s>=1&&s<=114&&a>=1&&a<=max?`${s}:${a}`:null;
}
export function readerEntryParams(){
  const q=new URLSearchParams(location.search);
  const direct=directQuranPath();
  const rawCode=String(q.get("code")||"").trim().toUpperCase();
  const code=rawCode.slice(0,4);
  const rawJuz=Number(q.get("juz")),rawPage=Number(q.get("page"));
  const juz=Number.isInteger(rawJuz)&&rawJuz>=1&&rawJuz<=30?rawJuz:null;
  const page=Number.isInteger(rawPage)&&rawPage>=1&&rawPage<=TOTAL_PAGES?rawPage:null;
  const surah=direct?direct.surah:Number(q.get("surah")),ayah=Number(q.get("ayah")),fromZad=q.get("from")==="zad";
  const home=direct?direct.mode==="read"&&!surah&&!page&&!juz:q.get("home")==="1";
  const listen=direct?direct.mode==="listen":q.get("listen")==="1";
  const qari=String(q.get("qari")||"").trim();
  return {
    code,
    juz,page,
    surah:Number.isInteger(surah)&&surah>=1&&surah<=114?surah:null,
    ayah:Number.isInteger(ayah)&&ayah>=1?ayah:null,
    qari:RECITERS.some(r=>r.id===qari)?qari:null,
    autoplay:q.get("play")==="1",
    home,listen,fromZad,direct:direct?.mode||""
  };
}
export function zadReturnUrl(){
  const {code}=readerEntryParams();
  return code?`/#${encodeURIComponent(code)}`:"/?zad=1";
}
export async function copyText(t,msg="تم النسخ"){
  try{
    if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(t);
    else{
      const box=document.createElement("textarea");box.value=t;box.setAttribute("readonly","");box.style.cssText="position:fixed;opacity:0;pointer-events:none";
      document.body.appendChild(box);box.select();const ok=document.execCommand("copy");box.remove();if(!ok)throw new Error("copy unavailable");
    }
    showToast(msg);
  }catch(_){showToast("تعذّر النسخ من هذا المتصفح")}
}
/* Copy and share use one text format:
   ﴿نص الآية﴾
   سورة …، الآية …
   (+ the surah link on its own line when sharing)
   The link lives inside `text`, not in `url`, because receiving apps place a
   separate url wherever they like (before, after, or instead of the text). */
function ayahShareText(k,text,withLink=false){
  const v=verseParts(k),lines=[`﴿${text}﴾`,`سورة ${v.sname}، الآية ${ar(v.a)}`];
  if(withLink)lines.push(linkFor(k));
  return lines.join("\n");
}
async function doShare(kind){
  if(!reading.selectedKey)return;
  const key=reading.selectedKey,text=await verseTextFull(key,reading.currentPage);
  try{
    if(kind==="copy"){await copyText(ayahShareText(key,text));closeMenu();return}
    const message=ayahShareText(key,text,true);
    if(navigator.share)await navigator.share({text:message});
    else await copyText(message,"تم نسخ المحتوى للمشاركة");
  }catch(e){if(e?.name!=="AbortError")showToast("تعذّرت المشاركة الآن")}
  closeMenu();
}
/* ثلاث علامات، لكل منها موضع واحد يتنقّل مع القارئ (اقتراح أيمن): القراءة بلونها المعتاد،
   والحفظ بالذهبي، والمراجعة بالأخضر. تُحفظ في المفتاح القديم نفسه، وما حُفظ قبل ذلك بلا نوع علامةُ قراءة. */
export const MARK_KINDS=[["read","علامة القراءة","القراءة"],["hifz","علامة الحفظ","الحفظ"],["review","علامة المراجعة","المراجعة"]];
const markKind=x=>MARK_KINDS.some(([k])=>k===x?.kind)?x.kind:"read";
export function loadPageBookmarks(){
  const list=loadList(STORAGE_KEYS.pageBookmarks),best=new Map();
  for(const item of list){
    const page=Number(item?.page);
    if(!Number.isInteger(page)||page<1||page>TOTAL_PAGES)continue;
    const k=markKind(item),cur=best.get(k);
    if(!cur||(Number(item.savedAt)||0)>(Number(cur.savedAt)||0))best.set(k,{page,savedAt:Number(item.savedAt)||0,kind:k});
  }
  const result=MARK_KINDS.map(([k])=>best.get(k)).filter(Boolean);
  if(list.length!==result.length||list.some(x=>!x?.kind))saveList(STORAGE_KEYS.pageBookmarks,result);
  return result;
}
function marksOnPage(page=reading.currentPage){
  return loadPageBookmarks().filter(x=>Number(x.page)===Number(page));
}
function syncPageBookmarkButton(){
  const btn=document.getElementById("bookmarkBtn"),here=marksOnPage(),marked=here.length>0;
  btn.classList.toggle("marked",marked);
  btn.dataset.kind=marked?here[0].kind:"";
  btn.setAttribute("aria-pressed",String(marked));
  btn.setAttribute("aria-label","العلامات");
  btn.title=marked?MARK_KINDS.find(([k])=>k===here[0].kind)[1]:"أضف علامة";
  btn.querySelector(".bookmark-label").textContent=btn.title;
}
/** marked: يضع علامة النوع kind على الصفحة (فتنتقل إليها من موضعها السابق)، أو يزيلها. */
export function setPageBookmark(page,marked,kind="read"){
  const p=Number(page);
  if(!Number.isInteger(p)||p<1||p>TOTAL_PAGES)return false;
  const others=loadPageBookmarks().filter(x=>x.kind!==kind);
  const kept=marked?others:loadPageBookmarks().filter(x=>!(x.kind===kind&&Number(x.page)===p));
  const list=marked?[...others,{page:p,savedAt:Date.now(),kind}]:kept;
  if(!saveList(STORAGE_KEYS.pageBookmarks,list)){showToast("تعذّر حفظ التغيير على هذا الجهاز");return false}
  refreshPageBookmarks();return true;
}
const ribbon=kind=>`<svg class="mk-ribbon mk-${kind}" viewBox="0 0 24 32" aria-hidden="true"><path d="M3 0h18v30l-9-6-9 6Z"/></svg>`;
/* زر العلامة: الأنواع الثلاثة، ولكل نوع موضعه الحالي، والضغط يضعه هنا أو يزيله إن كان هنا. */
function openMarksPicker(){
  const marks=loadPageBookmarks(),page=reading.currentPage;
  const b=sheet("العلامات",`<div class="mk-list">${MARK_KINDS.map(([k,label])=>{
    const m=marks.find(x=>x.kind===k),here=m&&Number(m.page)===Number(page);
    const where=!m?"لم تُضف بعد":here?"على هذه الصفحة":`الآن على الصفحة ${ar(m.page)}`;
    return `<button type="button" class="mk-row${here?" on":""}" data-kind="${k}">${ribbon(k)}<span><b>${label}</b><small>${where}</small></span><em>${here?"إزالة":m?"انقلها إلى هنا":"ضعها هنا"}</em></button>`;
  }).join("")}</div>`);
  b.querySelectorAll(".mk-row").forEach(r=>r.onclick=()=>{
    const k=r.dataset.kind,here=r.classList.contains("on"),label=MARK_KINDS.find(([x])=>x===k)[1];
    b.remove();
    /* التراجع يعيد قائمة العلامات كما كانت قبل الضغطة (موضع العلامة السابق أو غيابها). */
    const before=loadPageBookmarks();
    if(setPageBookmark(page,!here,k))showToast(here?`أُزيلت ${label}`:`${label} على الصفحة ${ar(page)}`,{action:"تراجع",run:()=>{
      if(saveList(STORAGE_KEYS.pageBookmarks,before))refreshPageBookmarks();
    }});
  });
}
function togglePageBookmark(){openMarksPicker()}
/* شريط لكل علامة على الصفحة، بلون نوعها، في الهامش العلوي. */
export function renderPageBookmark(root){
  const here=marksOnPage(root.dataset.page),meta=root.querySelector(".page-meta");
  root.querySelectorAll(".page-bookmark").forEach(x=>x.remove());
  here.forEach((m,i)=>{
    const pin=document.createElement("span");
    pin.className=`page-bookmark mk-${m.kind}`;pin.setAttribute("role","img");
    pin.style.setProperty("--mk-i",i);
    pin.innerHTML='<svg viewBox="0 0 24 32" aria-hidden="true"><path d="M3 0h18v30l-9-6-9 6Z"/></svg>';
    pin.setAttribute("aria-label",`${MARK_KINDS.find(([k])=>k===m.kind)[1]} على الصفحة ${ar(root.dataset.page)}`);
    meta?.appendChild(pin);
  });
}
function refreshPageBookmarks(){
  document.querySelectorAll('.page[data-loaded="1"]').forEach(renderPageBookmark);
  syncPageBookmarkButton();
}
/* «الانتقال إلى العلامة»: علامة واحدة يُنتقل إليها مباشرة، وأكثر يُختار منها. */
/* كلمة فيها حرف ملوّن بخلاف القراءات (محرّك DigitalKhatt، الروايات غير حفص). */
function isQiraatWord(word){
  const r=document.documentElement.dataset.riwaya;
  return !!(r&&r!=="hafs"&&word?.querySelector?.('[class^="dk-c"],[class*=" dk-c"]'));
}
/* علامة التوقف (stop-mark.mjs): لمسة على رقم الآية تضعها أو تزيلها، ومعها «تراجع». */
function toggleStopMark(k,page){
  const before=stopMark(),here=before?.ayah===k;
  if(!setStopMark(here?null:{page,ayah:k})){showToast("تعذّر حفظ التغيير على هذا الجهاز");return}
  const v=verseParts(k);
  showToast(here?"أُزيلت علامة التوقف":`علامة التوقف عند الآية ${ar(shownAyah(v.s,v.a))}`,{action:"تراجع",run:()=>setStopMark(before)});
}
export const stopRing='<svg class="mk-ribbon mk-stop" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.2"/></svg>';
/** يفتح صفحة علامة التوقف ويحدد آيتها (من «الانتقال إلى العلامة» ومن تبويب «الانتقال إلى» في الفهرس). */
export async function openStopMark(){
  const st=stopMark();if(!st)return;
  await go(Number(st.page));showToolsFor(5400);
  const a=ayahElements(st.ayah,document.querySelector(`.page[data-page="${Number(st.page)}"]`))[0];
  if(a)selectVerse(st.ayah,a,true);
}
async function jumpToPageBookmark(){
  const st=stopMark(),marks=[...(st?[{stop:true,page:Number(st.page),ayah:st.ayah}]:[]),...loadPageBookmarks()];
  if(!marks.length){showToast("لحفظ موضعك، اضغط «أضف علامة» من أدوات القراءة، أو المس رقم الآية");return}
  const goMark=async m=>{if(m.stop)return openStopMark();await go(m.page);showToolsFor(5400)};
  if(marks.length===1)return goMark(marks[0]);
  const row=(m,i)=>{
    if(m.stop){const v=verseParts(m.ayah);return `<button type="button" class="mk-row" data-i="${i}">${stopRing}<span><b>علامة التوقف</b><small>الصفحة ${ar(m.page)} · سورة ${escapeHtml(v.sname)} · الآية ${ar(shownAyah(v.s,v.a))}</small></span></button>`}
    return `<button type="button" class="mk-row" data-i="${i}">${ribbon(m.kind)}<span><b>${MARK_KINDS.find(([k])=>k===m.kind)[1]}</b><small>الصفحة ${ar(m.page)}</small></span></button>`;
  };
  const b=sheet("الانتقال إلى العلامة",`<div class="mk-list">${marks.map(row).join("")}</div>`);
  b.querySelectorAll(".mk-row").forEach(r=>r.onclick=()=>{b.remove();goMark(marks[Number(r.dataset.i)])});
}

/* ---------- sheets ---------- */
export function sheet(title,inner){
  const b=document.createElement("div");b.className="backdrop";
  b.innerHTML=`<section class="sheet"><div class="sheethead"><h3>${escapeHtml(title)}</h3><button type="button" class="close-sheet">إغلاق</button></div>${inner}</section>`;
  b.onclick=e=>{if(e.target===b||e.target.closest(".close-sheet"))b.remove()};
  document.body.appendChild(b);return b;
}
function openAuthorInfo(){
  sheet("عن د. وهبة الزحيلي",`<div class="author-bio">
    د. وهبة الزحيلي عالم وفقيه سوري وأستاذ جامعي، عُرف بمؤلفاته في الفقه وأصوله والتفسير. ومن كتبه «التفسير الوجيز»، الذي يقدّم معاني الآيات بأسلوب مختصر وواضح.
  </div><div class="author-note">اعتمدنا في إعداد هذا النص على النسخة المصوَّرة المتاحة من الكتاب، إذ لا تتوفر نسخة رقمية رسمية منشورة على الإنترنت. وقد نُقِّح النص بعناية قدر الإمكان، لكن الخطأ وارد، وجلَّ من لا يخطئ.</div>`);
}
async function focusVerseForTafsir(key){
  const p=await getVersePage(key).catch(()=>null);
  if(p){
    await ensurePage(p);
    if(p!==reading.currentPage){
      reading.currentPage=p;updatePage(true);
      prefetchAround(p).then(()=>trimPageDom(p));
    }
  }
  const pageRoot=document.querySelector(`.page[data-page="${p||reading.currentPage}"]`);
  let matches=pageRoot?ayahElements(key,pageRoot):[];
  if(!matches.length)matches=ayahElements(key);
  clearAyahHighlight();
  matches.forEach(x=>x.classList.add("selected"));
  reading.selectedKey=key;reading.selectedAnchor=matches[0]||null;
}
async function openTafsir(){
  if(!reading.selectedKey){showToast("اختر آية أولًا");return}
  const b=sheet("التفسير الوجيز",`<div class="tafsir-view"></div>`);
  const view=b.querySelector(".tafsir-view");
  let renderRequest=0;

  async function render(key){
    const request=++renderRequest,v=verseParts(key);
    try{
      const record=await tafsirAyahRecord(key);
      if(request!==renderRequest||!b.isConnected)return;
      if(!record){showToast("لم يُعثر على تفسير هذه الآية");return}
      let fadl=null;try{fadl=await tafsirFadlForSurah(v.s)}catch(fadlErr){console.warn("tafsir fadl unavailable",fadlErr)}
      if(request!==renderRequest||!b.isConnected)return;
      const fadlHtml=fadl?`<details class="tafsir-fadl">
        <summary>${escapeHtml("فضل سورة "+v.sname)}</summary>
        <div class="tafsir-fadl-text">${escapeHtml(fadl.text||"")}</div>
      </details>`:"";
      const prev=previousAyahRef(v.s,v.a),next=nextAyahRef(v.s,v.a);
      view.innerHTML=`<div class="ref">سورة ${escapeHtml(v.sname)} · الآية ${ar(v.a)}</div>
        <div class="tafsir">${escapeHtml(record.text)}</div>
        ${fadlHtml}
        <div class="tafsir-nav">
          <button class="tafsir-nav-btn" type="button" data-tafsir-nav="prev" ${prev?"":"disabled"}>‹ الآية السابقة</button>
          <button class="tafsir-nav-btn" type="button" data-tafsir-nav="next" ${next?"":"disabled"}>الآية التالية ›</button>
        </div>
        <div class="source"><div class="source-line"><span>د. وهبة الزحيلي</span><button class="tafsir-more" type="button">اقرأ المزيد</button></div></div>`;
      const sheetEl=b.querySelector(".sheet");if(sheetEl)sheetEl.scrollTop=0;
      view.querySelector(".tafsir-more").onclick=()=>{b.remove();openAuthorInfo()};
      view.querySelectorAll("[data-tafsir-nav]").forEach(btn=>btn.onclick=async()=>{
        const ref=btn.dataset.tafsirNav==="prev"?previousAyahRef(v.s,v.a):nextAyahRef(v.s,v.a);
        if(!ref||!b.isConnected)return;
        const nextKey=`${ref.s}:${ref.a}`;
        view.querySelectorAll("[data-tafsir-nav]").forEach(x=>x.disabled=true);
        try{
          await focusVerseForTafsir(nextKey);
          if(b.isConnected)await render(nextKey);
        }catch(err){console.error(err);showToast("تعذر الانتقال إلى الآية")}
      });
    }catch(err){
      console.error(err);
      if(b.isConnected)showToast("تعذر فتح التفسير");
    }
  }

  await render(reading.selectedKey);
}
const zadReturnBtn=document.getElementById("backBtn");
let zadReturnHoldTimer=null,zadReturnHeld=false;
function cancelZadReturnHold(){clearTimeout(zadReturnHoldTimer);zadReturnHoldTimer=null}

/* ربط الأزرار والأحداث، يستدعيه app.js في موضع هذا القسم القديم فلا يتغيّر ترتيب الإقلاع. */
export function initReadingTools(){
  /* ضغطة قصيرة: تحدد الآية أو تلغي تحديدها؛ وعلى كلمة لها تعليق تفتح التعليق مباشرة.
     ضغطة مطوّلة: القائمة العائمة، وفيها سطر للآية (استماع، تفسير، مشاركة) وسطر للكلمة التي تحت
     الإصبع (القراءات، المعنى، تظليل، تعليق، والمتشابهات إن وُجدت). كل زر يفتح نافذة لموضوعه،
     وفي كل نافذة «المزيد» لبقية الأقسام (src/reader/card). */
  onGesture("tap",({ayah,anchor,gi,point,target,word})=>{
    clearWordPick();
    /* لمسة أغلقت فقاعة المعنى: لا تفعل غير الإغلاق، إلا على كلمة غريبة أخرى فتفتح معناها. */
    const dismissed=ghDismiss&&performance.now()-ghDismiss.t<1200?ghDismiss:null;ghDismiss=null;
    if(dismissed&&!reciteCovers(ayah)){
      const other=gharibAt(pageOfElement(anchor),gi);
      if(other&&String(other.from)!==dismissed.from)openGharibPop(other,word||anchor,pageOfElement(anchor));
      return;
    }
    /* التسميع: اللمسة تكشف الآية أو تخفيها، ولا شيء غير ذلك (recite.mjs). */
    if(reciteCovers(ayah)){toggleRecitedAyah(ayah);return}
    /* لمسة على رقم الآية في حفص: علامة التوقف عندها، أو إزالتها إن كانت هنا. في الروايات تحدد الآية كبقية اللمسات. */
    if(target?.closest?.(".word.end")){toggleStopMark(ayah,pageOfElement(anchor));return}
    if(gi!=null&&markOf(gi)?.n){openNote(gi,anchor);return}
    /* كلمة غريبة ملوّنة: معناها في فقاعة، بدل تحديد الآية. */
    const gh=gharibAt(pageOfElement(anchor),gi);
    if(gh){openGharibPop(gh,word||anchor,pageOfElement(anchor));return}

    /* رواية غير حفص: كلمة ملوّنة بالخلاف تفتح بطاقة القراءات، كما تفتح الكلمة الغريبة معناها. */
    if(gi!=null&&isQiraatWord(word)){openWordCard(gi,anchor,"qiraat");return}
    /* غير ذلك: اللمسة تحدد الآية وتُظهر الأدوات، ولمسة ثانية تلغي التحديد. */
    const on=selectVerse(ayah,anchor,false,point);if(on)showToolsFor(2800);
  });
  onGesture("longPress",({ayah,anchor,gi,point,target})=>{
    /* في التسميع لا أثر للضغطة المطوّلة: القارئ يسمّع فقط، واللمسة تكشف الآية (recite.mjs). */
    if(reciteCovers(ayah))return;
    clearTimeout(reading.toolsTimer);clearWordPick();
    /* على علامة الآية: نافذة رقمها في عدّ الرواية وسبب اختلافه عن حفص. */
    const end=target?.closest?.(".dk-end,.word.end");
    if(end){selectVerse(ayah,anchor,true,point);if(openMarkerCard(end,ayah))return}
    /* على كلمة: تتحدد الآية كلها كما في الضغطة القصيرة، والكلمة نفسها بذهبي زاد الخير. */
    else if(gi!=null)pickWord(ayah,anchor,gi,point);
    else selectVerse(ayah,anchor,true,point);
    openPrimaryMenu(anchor,gi);
  });
  window.addEventListener("zad:tafsir-author",()=>openAuthorInfo());
  window.addEventListener("online",()=>reportTarget.flush());
  bindGestures(track);
  bindPageSwipe();
  /* العرض الشاقولي: التمرير يبلغ صفحة جديدة فتُعامَل كالتقليب (حفظ الموضع والعلامة ودورات الرجوع). */
  initScrollView({
    onPage:p=>{const from=reading.currentPage;reading.currentPage=p;noteReturnPoint(from,p,false);pageChanged(true)},
    reposition:()=>{placeCurrentPage(false);if(!isScrollView())track.scrollTop=0}
  });
  document.addEventListener?.("pointerdown",e=>{
    if(!ghPop||e.target.closest?.(".gh-pop,.gh-all"))return;
    const from=ghPop.dataset.from;
    closeGharibPop();
    ghDismiss={from,t:performance.now()};   // تقرؤها اللمسة التي تتبع هذا الضغط (بعد الإغلاق، الذي يمحو القديمة)
  },{capture:true});
  document.getElementById("prevBtn").onclick=()=>go(reading.currentPage-1);
  document.getElementById("nextBtn").onclick=()=>go(reading.currentPage+1);
  document.getElementById("desktopPrevBtn").onclick=()=>go(reading.currentPage-1);
  document.getElementById("desktopNextBtn").onclick=()=>go(reading.currentPage+1);
  window.addEventListener("storage",e=>{if(e.key===STORAGE_KEYS.pageBookmarks||e.key===null)refreshPageBookmarks()});
  document.getElementById("tafsirBtn").onclick=openAyahCard;
  document.getElementById("bookmarkBtn").onclick=togglePageBookmark;
  document.getElementById("readerSearchBtn").onclick=()=>openQuranSearch();
  document.getElementById("jumpBookmarkBtn").onclick=jumpToPageBookmark;
  zadReturnBtn.addEventListener("pointerdown",e=>{
    if(e.pointerType==="mouse"&&e.button!==0)return;
    zadReturnHeld=false;cancelZadReturnHold();
    zadReturnHoldTimer=setTimeout(()=>{zadReturnHeld=true;showToast("الصفحة الرئيسية");try{navigator.vibrate?.(18)}catch(_){ }},560);
  });
  ["pointercancel","pointerleave"].forEach(type=>zadReturnBtn.addEventListener(type,cancelZadReturnHold));
  zadReturnBtn.addEventListener("pointerup",e=>{
    cancelZadReturnHold();
    if(zadReturnHeld){zadReturnHeld=false;e.preventDefault();return}
    /* سهم العودة يقود دائمًا إلى الصفحة الرئيسية لزاد الخير، حتى لو فُتح القارئ من ختمة. */
    location.href="/";
  });
  zadReturnBtn.addEventListener("contextmenu",e=>e.preventDefault());
}
