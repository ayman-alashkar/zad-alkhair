/* حبر QCF4 يتجاوز صندوق سطره صعودًا ونزولًا: الشدّة والمدّة تعلوان الصندوق،
   وأرقام الآيات وعلامات الوقف تنزل تحته. وقياس الصناديق لا يرى هذا الحبر،
   فتُحجز له حاشيةٌ في طرفَي الصفحة، مقدارها جزء من ارتفاع السطر الواحد.
   ولمّا كانت الحاشية تُضاف إلى قيد الارتفاع وحده، فهي لا تمسّ صفحةً يحكمها
   العرض — وهي عامّة الصفحات. أثرها محصور في الصفحات المزدحمة بالعناوين. */
import { renderSurahHeaderCanvas, surahGlyphAspect } from "./mushaf.mjs";
import { afterPageFit } from "./reading-tools.mjs";
const INK_GUARD=.45;

/* أدنى حجم يُقبل به للسطر القرآني، بالبكسل المنطقي، قبل أن تُفتح الصفحة
   للتمرير. اجعله 0 لتعطيل الأرضية والعودة إلى الملاءمة الهندسية المحضة،
   وارفعه إن آثرتَ خطًّا أكبر مع تمرير على صفحةٍ كاملة بخطٍّ أصغر. */
const MIN_LINE_PX=24;

/* الصفحة لا تُكسر من أجل الأرضية إلا إذا كان المكسب معتبرًا. كسرُها لتربح
   جزءًا من بكسل صفقةٌ خاسرة: تخسر الصفحةَ كاملةً وتكسب ما لا يكاد يُرى. */
const FLOOR_TOLERANCE=.90;

// Reserve readable space before choosing the font scale. This is separate
// from the Surah banner's own height and from the page-edge ink guard.
const MIN_LINE_GAP=6;

const pageFitJobs=new WeakMap();
/* يعيد وعدًا يتم حين تُضبط الصفحة. والصفحة المرسومة تبقى مخفية حتى ذلك (data-fit في styles.css)؛
   فكل خروج من هنا يُظهرها، ولو لم يكن فيها ما يُضبط، لئلا تبقى مخفية. */
/* {now:true}: يُضبط في الحال بدل الإطار التالي، وهو ما يفعله رسم الصفحة (renderPage): القياس يُلزم المتصفح
   بالترتيب فورًا، فلا حاجة إلى انتظار إطار، ولا يتعلّق الانتقال إلى الصفحة بإطار قد يتأخر. */
export function fitPage(p,{now=false}={}){
  const root=document.querySelector(`.page[data-page="${p}"]`);
  if(!root)return Promise.resolve();
  const shown=()=>{root.dataset.fit="1"};
  const stage=root.querySelector(".page-stage"),host=root.querySelector(".mushaf");
  if(!stage||!host){shown();return Promise.resolve()}
  const normal=[...host.querySelectorAll(".line-inner:not(.surah-line):not(.bismillah-line)")];
  if(!normal.length){shown();return Promise.resolve()}

  // Preserve the stable QCF4 composition first. Surah banners are overlays and
  // are deliberately excluded from the Quran text fit; they can never shrink ayat.
  const base=p<=2?112:104;
  const surahBase=p<=2?116:108;
  const basBase=p<=2?102:96;

  const surahs=[...host.querySelectorAll(".surah-line")];
  const bases=[...host.querySelectorAll(".bismillah-line")];
  const job={};
  pageFitJobs.set(root,job);
  const isCurrent=()=>pageFitJobs.get(root)===job&&root.isConnected&&root.querySelector(".mushaf")===host;

  /* الصفحة تظهر بعد الضبط أيًّا كانت نهايته، ولو تعذّر القياس لخطأ: لا تبقى صفحة مخفية.
     إلا ضبطًا حلّ محلّه ضبطٌ أحدث، فذاك هو الذي يُظهرها. */
  const run=now?fn=>fn():requestAnimationFrame;
  return new Promise(resolve=>run(()=>{try{
    if(!isCurrent())return;
    /* القارئ مخفي (خلف مشغّل التلاوة): لا يُقاس، ويُضبط عند العودة (readerAfterListen). */
    if(stage.clientWidth<=0||stage.clientHeight<=0)return;
    const scrollTop=stage.scrollTop;
    // Reset and measure in the same frame. Superseded fits must never measure
    // a previous fit's scaled text as though it still had the base font size.
    normal.forEach(x=>x.style.fontSize=base+"px");
    surahs.forEach(x=>x.style.fontSize=surahBase+"px");
    bases.forEach(x=>x.style.fontSize=basBase+"px");
    // Always measure from a neutral layout: no scrollbar stealing width, no
    // gap calculated by a previous fit, and no reserved banner height left
    // over from one. Otherwise an earlier result pollutes rawH and the Quran
    // text shrinks a little after repeated resizes.
    stage.classList.remove("scrolls");
    host.style.justifyContent="center";
    host.style.gap="0px";
    host.style.paddingTop="";
    host.style.paddingBottom="";
    surahs.forEach(x=>x.style.minHeight="");

    // Measure the responsive Mushaf column rather than imposing a second,
    // fixed desktop width on tablets. Keep space for ink at either edge.
    const targetW=Math.min(stage.clientWidth*.985,host.clientWidth*.995);
    const widthFit=getComputedStyle(host).getPropertyValue("--mushaf-fit-width").trim()==="1";
    // In the neutral grid, the middle cell is exactly the reading area left
    // between the page heading and footer. Both join the flow when scrolling.
    const readingH=host.clientHeight;
    const targetH=readingH*.955;
    const maxW=Math.max(...normal.map(x=>x.getBoundingClientRect().width),1);

    // Measure the actual Quran rows, not mushaf.scrollHeight. The Mushaf host is
    // deliberately height:100%, so scrollHeight mostly mirrors the viewport and
    // cannot detect when a window is wide but too short.
    const rows=[...host.children];
    const rawH=Math.max(rows.reduce((sum,row)=>{
      const inner=row.querySelector(".line-inner");
      if(!inner)return sum;
      const box=inner.getBoundingClientRect(),cs=getComputedStyle(inner);
      return sum+box.height+(parseFloat(cs.marginTop)||0)+(parseFloat(cs.marginBottom)||0);
    },0),1);

    // عنوان السورة طبقة عائمة فوق سطره، فارتفاعه الحقيقي لا يدخل في صندوق
    // ذلك السطر ولا في rawH. وهو أطول من الصندوق، لأن نسبة الإطار الجاهز
    // ليست نسبة صندوق QCF4. فإن تُرك بلا حساب وقع أمران معًا: غطّى العنوانُ
    // السطر الذي قبله، وجاءت الصفحة أطول ممّا قيس فطلبت تمريرًا لا موجب له.
    // ولمّا كان عرض الإطار متناسبًا مع المقياس، كان فائضه متناسبًا معه أيضًا،
    // فيُحسب مرة واحدة عند المقياس ١ ويُضاف إلى الارتفاع قبل حلّ المعادلة.
    const banners=[];
    let bannerExtra=0;
    surahs.forEach(line=>{
      const banner=line.querySelector("canvas.surah-banner");
      if(!banner)return;
      const aspect=surahGlyphAspect(banner.dataset.glyph);
      if(!(aspect>0))return;
      const widthAtBase=maxW*.965;
      banners.push({line,banner,aspect});
      bannerExtra+=Math.max(0,widthAtBase/aspect-line.getBoundingClientRect().height);
    });
    const inkGuard=INK_GUARD*(normal[0].getBoundingClientRect().height||base*1.33);
    const pageH=rawH+bannerExtra+inkGuard;
    // قيد العرض لا يُخرق: تجاوزه يقصّ السطر القرآني. في أفقي اللمس يتبع
    // المقاس العرض وحده. وفي بقية الأوضاع تُحفظ الصفحة كاملةً، إلا حين
    // ينزل الخط عن الحد المقروء نزولًا معتبرًا فتُفتح للتمرير.
    const wScale=widthFit?targetW/maxW:Math.min(1,targetW/maxW);
    const floorScale=Math.min(MIN_LINE_PX/base,wScale);
    // Comfortable portrait pages keep their existing size and spacing. A
    // short reading area, or a page that already needs scrolling, reserves
    // breathing room before the scale is solved. Opening pages stay intact
    // outside the explicit landscape width-reading mode.
    const needsSpacing=widthFit||stage.clientWidth>readingH||targetH/pageH<floorScale*FLOOR_TOLERANCE;
    const minGap=(p>=3||widthFit)&&rows.length>1&&needsSpacing?(widthFit?Math.max(MIN_LINE_GAP,base*wScale*.15):MIN_LINE_GAP):0;
    const gapHeight=minGap*Math.max(0,rows.length-1);
    const hScale=Math.max(0,(targetH-gapHeight)/pageH);
    const scale=widthFit?wScale:hScale<floorScale*FLOOR_TOLERANCE?floorScale:Math.min(wScale,hScale);
    const overflows=scale>hScale+1e-4;

    // Exactly the same page scale is applied to Quran lines, QCF title metrics,
    // and basmala. The decorative banner itself is fitted only afterwards.
    normal.forEach(x=>x.style.fontSize=(base*scale)+"px");
    surahs.forEach(x=>x.style.fontSize=(surahBase*scale)+"px");
    bases.forEach(x=>x.style.fontSize=(basBase*scale)+"px");

    // كل عنوان يحجز ارتفاعه على سطره، فلا يبقى تراكبٌ ممكنًا بحال.
    banners.forEach(({line,banner,aspect})=>{
      const w=Math.min(maxW*scale*.965,host.clientWidth*.96);
      banner.style.width=w+"px";
      line.style.minHeight=(w/aspect)+"px";
    });

    // مركزةُ محتوًى فائضٍ تجعل أعلاه غير قابل للوصول، فيبدأ من الأعلى حينئذٍ.
    // وعند الخروج من التمرير الطارئ يُصفَّر الموضع صراحةً: المسرح يعود إلى
    // overflow:hidden وهو لا يزال حاوية تمرير برمجيًّا، فقد يبقى فيه إزاحةٌ
    // لا سبيل للقارئ إلى ردّها. ولا يُمسّ الموضع ما دامت الصفحة في التمرير،
    // فلا يُقذف القارئ إلى أوّلها كلّما غُيّر حجم النافذة.
    stage.classList.toggle("scrolls",overflows);
    host.style.justifyContent=overflows?"flex-start":"center";
    host.style.gap=minGap+"px";
    if(widthFit&&overflows){
      // The original ink guard grows with the enlarged glyphs, so the first
      // diacritics and the last verse marker remain inside the scroll area.
      host.style.paddingTop=Math.ceil(Math.max(10,inkGuard*scale/2))+"px";
      host.style.paddingBottom=Math.ceil(Math.max(26,inkGuard*scale))+"px";
    }

    // The line spacing is set in this same frame. Setting it one frame later let
    // the browser paint the page once with no spacing (lines drawn together)
    // and once spread out: a visible jump on every refit, e.g. when the share
    // sheet or the keyboard changed the window size for a moment.
    if(p>=3&&!overflows&&rows.length>1){
      const rowHeight=rows.reduce((sum,row)=>sum+row.getBoundingClientRect().height,0);
      const usable=readingH*.955;
      const spare=Math.max(0,usable-rowHeight);
      const gap=Math.max(minGap,Math.min(18,spare/(rows.length-1)));
      host.style.gap=gap.toFixed(2)+"px";
    }
    // Resetting to the measuring grid can clamp the old offset. Restore it
    // only after the scrolling content has its final height and spacing.
    stage.scrollTop=overflows?scrollTop:0;
    shown();
    // Reading tools may be waiting for this page's final height (see revealVerse).
    if(typeof afterPageFit==="function")afterPageFit(root);

    requestAnimationFrame(()=>{
      if(!isCurrent())return;
      // Render the *visible ink* of the ready-made QUL glyph, then crop the
      // canvas to that ink. This avoids the large internal font metrics that
      // can make the decorative header look tiny. Its CSS width is
      // independent of the QCF4 line box and therefore never shrinks ayat.
      // Drawing into the canvas does not change the layout set above.
      banners.forEach(({banner})=>renderSurahHeaderCanvas(banner,banner.dataset.glyph));
    });
  }finally{if(pageFitJobs.get(root)===job)shown();resolve()}}));
}
