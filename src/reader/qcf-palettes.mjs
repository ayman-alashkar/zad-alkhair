/* ---------- ألوان مصحف QCF V4 ----------
   خط كل صفحة ملوّن (COLR/CPAL)، فلون الحرف من مجموعة ألوان الخط لا من color.
   مجموعات الألوان الست (التلاوة ولفظ الجلالة والتجويد، نهارًا وليلًا) مكتوبة في الخطوط نفسها
   (scripts/qcf-palettes.json وscripts/bake-qcf-palettes.py)، وهذا ترتيبها في جدول CPAL.
   تُختار المجموعة برقمها (base-palette) فقط: override-colors على خط ملوّن يُسقط Chromium على Windows
   (STATUS_BREAKPOINT) حين يتخلص المتصفح من الخط (٣٠ نوفمبر). */
import { showToast } from "./mushaf.mjs";
import { storageGet, storageSet } from "./storage.mjs";
import { zuFeature } from "../shared/usage.mjs";
const QCF_PALETTE_ORDER=["lt","la","lj","dt","da","dj"];
/* لكل خط صفحة عنصر <style> خاص باختيار مجموعاته، يُضاف عند تحميل الخط ويُحذف عند تحريره
   (releaseQcfFonts)، فلا يكبر عنصر واحد مع كل صفحة. */
const qcfPaletteStyles=new Map();
export function removeQcfPalettes(fam){
  qcfPaletteStyles.get(fam)?.remove();
  qcfPaletteStyles.delete(fam);
}
export function addQcfPalettes(fam){
  removeQcfPalettes(fam);
  const n=fam.slice(7),page=`.page[data-qfont="${fam}"]`,css=[];
  QCF_PALETTE_ORDER.forEach((key,index)=>css.push(`@font-palette-values --q${n}${key}{font-family:"${fam}";base-palette:${index}}`));
  css.push(
    `${page} .word{font-palette:--q${n}lt}`,
    `${page} .word.allah{font-palette:--q${n}la}`,
    `html[data-theme="dark"] ${page} .word{font-palette:--q${n}dt}`,
    `html[data-theme="dark"] ${page} .word.allah{font-palette:--q${n}da}`,
    /* التجويد يغلب لون لفظ الجلالة، كما في مصحف التجويد. */
    `html[data-tajweed="on"] ${page} .word,html[data-tajweed="on"] ${page} .word.allah{font-palette:--q${n}lj}`,
    `html[data-theme="dark"][data-tajweed="on"] ${page} .word,html[data-theme="dark"][data-tajweed="on"] ${page} .word.allah{font-palette:--q${n}dj}`
  );
  const style=document.createElement("style");
  style.dataset.qfont=fam;style.textContent=css.join("\n");
  document.head.appendChild(style);qcfPaletteStyles.set(fam,style);
}

/* ---------- وضع التجويد ----------
   الإظهار صنف على <html> فقط: تتبدّل مجموعة الألوان، دون إعادة رسم ولا تحميل، ودون تغيّر الكلمات. */
const TAJWEED_KEY="zad:mushaf-tajweed";
/* دليل الأحكام: بطاقة تظهر مع أدوات القراءة ما دام التجويد ظاهرًا.
   المسمّيات والألوان كما في دليل مصحف التجويد (دار المعرفة)، عمودان: المدود، ثم أحكام الحروف. */
const TAJWEED_LEGEND=[
  ["المدود",[["tj8","مدّ ٦ حركات لزوماً"],["tj7","مدّ واجب ٤ أو ٥ حركات"],["tj6","مدّ ٢ أو ٤ أو ٦ جوازاً"],["tj5","مدّ حركتان"]]],
  ["أحكام الحروف",[["tj1","إخفاء، ومواقع الغنّة (حركتان)"],["tj3","إدغام، وما لا يُلفظ"],["tj2","تفخيم"],["tj4","قلقلة"]]]
];
export function setTajweed(on,announce=false){
  document.documentElement.dataset.tajweed=on?"on":"off";
  storageSet(TAJWEED_KEY,on?"1":"0");
  const btn=document.getElementById("tajweedBtn");
  if(btn){btn.setAttribute("aria-pressed",String(on));btn.classList.toggle("active",on)}
  if(announce)showToast(on?"تم تفعيل وضع التجويد":"تم إيقاف وضع التجويد");
  /* تفعيله بالزر قراءةٌ بالتجويد (src/shared/usage.mjs)؛ وفتح المصحف وهو مفعّل يعدّه bootstrap.mjs. */
  if(announce&&on)zuFeature("tajweed");
}

/* ربط الأزرار والأحداث، يستدعيه app.js في موضع هذا القسم القديم فلا يتغيّر ترتيب الإقلاع. */
export function initQcfPalettes(){
  {
    const btn=document.getElementById("tajweedBtn");
    const strip=document.getElementById("tajweedStrip");
    if(strip)strip.innerHTML=TAJWEED_LEGEND.map(([title,items])=>`<div class="tj-col"><b>${title}</b>${items.map(([c,name])=>`<span><i class="tj-swatch ${c}"></i>${name}</span>`).join("")}</div>`).join("");
    /* التجويد لمصحف حفص وحده: في غيره يبقى الزر ظاهرًا معطّلًا، والضغط عليه يقول السبب. */
    if(btn){btn.hidden=false;btn.onclick=()=>{
      const r=document.documentElement.dataset.riwaya;
      if(r&&r!=="hafs"){showToast("ألوان التجويد لرواية حفص فقط");return}
      setTajweed(document.documentElement.dataset.tajweed!=="on",true)}}
    setTajweed(storageGet(TAJWEED_KEY,"0")==="1");
  }
}
