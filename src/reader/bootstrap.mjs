

/* إحصاءات الاستعمال (src/shared/usage.mjs): الظاهر من الفهرس أو المشغّل أو المصحف،
   فكلاهما يُضاف إلى body ويُزال منه، وثواني الاستماع ومنها ثواني «ما تيسّر». */
import { ayahElements } from "./ayah-marks.mjs";
import { resolveReciter } from "./riwaya-player.mjs";
import { juzStartPage, openQuranIndex, prepareSurahFromDeepLink, pruneRetiredAudioPackages } from "./library.mjs";
import { openListenPage } from "./listen.mjs";
import { buildPageShells, ensurePage, getVersePage, loadQcfMeta, prefetchAround, trimPageDom, validateMetadataConsistency, validateStaticData } from "./mushaf.mjs";
import { playback } from "./player-state.mjs";
import { TOTAL_PAGES } from "./quran-structure.mjs";
import { SURAH_HEADER_GLYPHS } from "./reader-config.mjs";
import { audio, loading } from "./reader-dom.mjs";
import { reading } from "./reader-state.mjs";
import { archivePreviousVisit, ayahFromHash, readerEntryParams, saveLastPosition, saveReaderSurface, selectVerse, updatePage } from "./reading-tools.mjs";
import { defaultReciter, isSurahOnly, RECITERS } from "./reciters.mjs";
import { STORAGE_KEYS, storageGet, storageJsonGet, storageJsonSet, storageSet } from "./storage.mjs";
import { loadTafsirIndex } from "./tafsir.mjs";
import { tayassur } from "./tayassar.mjs";
import { riwaya } from "./riwaya.mjs";
import { zuCurrentSurface, zuFeature, zuOnSurface, zuSurface, zuTrackAudio } from "../shared/usage.mjs";
function readerUsageSurface(){
  return document.querySelector(".zad-listen")?"listen":document.querySelector(".quran-index")?"quran":"reader";
}

/* ربط الأزرار والأحداث، يستدعيه app.js في موضع هذا القسم القديم فلا يتغيّر ترتيب الإقلاع. */
export function initBootstrap(){
  /* ---------- init ---------- */
  (async()=>{
    try{
      validateStaticData();
      buildPageShells();
      const early=readerEntryParams();
      const passiveDirectEntry=early.direct&&(early.listen||early.home);
      /* فتح الفهرس (تبويب «القرآن العظيم») لا يحتاج خطوط صفحات المصحف: أسماء السور
         بخط الرقعة، والبيانات محفوظة على الجهاز. فيظهر فورًا، ويكمل الإقلاع خلفه. */
      let earlyIndexOpened=false;
      {
        const stored=storageJsonGet(STORAGE_KEYS.lastSurface,null);
        const plainHome=!ayahFromHash()&&!early.page&&!early.juz&&!early.surah&&(early.home||!early.direct&&(early.listen||stored?.surface!=="reader"));
        if(early.listen&&(early.direct||plainHome)){
          await loadQcfMeta();
          validateMetadataConsistency();
          const saved=Number(storageJsonGet(STORAGE_KEYS.lastPosition,null)?.page);
          if(saved>=1&&saved<=TOTAL_PAGES)reading.currentPage=saved;
          loading.classList.add("hide");
          if(early.surah)playback.listenTarget={surah:early.surah,reciter:await resolveReciter(early.qari)||playback.reciter};
          openListenPage();
          earlyIndexOpened=true;
        }else if(plainHome){
          await loadQcfMeta();
          validateMetadataConsistency();
          const saved=Number(storageJsonGet(STORAGE_KEYS.lastPosition,null)?.page);
          if(saved>=1&&saved<=TOTAL_PAGES)reading.currentPage=saved;
          const tab=stored?.surface==="quran-home"&&["s","j","m"].includes(stored?.tab)?stored.tab:"s";
          loading.classList.add("hide");
          openQuranIndex(tab,{home:true});
          earlyIndexOpened=true;
        }
      }
      await Promise.all([
        document.fonts.load('48px "QCF4_QBSML"'),
        document.fonts.load('48px "QCF4_Hafs_01"')
      ]);
      try{
        await document.fonts.load('64px "QUL_SurahHeader"',SURAH_HEADER_GLYPHS[1]);
        reading.surahHeaderReady=true;
      }catch(_){reading.surahHeaderReady=false}
      await loadQcfMeta();
      validateMetadataConsistency();
      reading.currentPage=1;let previousVisit=null;
      const m=storageJsonGet(STORAGE_KEYS.lastPosition,null),savedPage=Number(m?.page);
      if(savedPage>=1&&savedPage<=TOTAL_PAGES){reading.currentPage=savedPage;previousVisit={...m,page:savedPage}}
      if(!passiveDirectEntry)archivePreviousVisit(previousVisit);

      /* Integration deep links. Specific ayah wins, then page, then juz, then saved position. */
      const entry=early;
      if(entry.qari&&!entry.direct){
        playback.reciter=RECITERS.find(r=>r.id===entry.qari)||defaultReciter();
        storageJsonSet(STORAGE_KEYS.qari,playback.reciter);
      }
      let deepLinkedAyah=entry.direct?null:ayahFromHash();
      if(entry.direct==="read"&&entry.surah){
        const max=Number(reading.chapterMap.get(entry.surah)?.verses_count||0);
        deepLinkedAyah=`${entry.surah}:${entry.ayah&&entry.ayah<=max?entry.ayah:1}`;
      }else if(!entry.direct&&!deepLinkedAyah&&entry.surah&&entry.ayah){
        const max=Number(reading.chapterMap.get(entry.surah)?.verses_count||0);
        if(entry.ayah<=max)deepLinkedAyah=`${entry.surah}:${entry.ayah}`;
      }
      const noDeepTarget=!deepLinkedAyah&&!entry.page&&!entry.juz&&!entry.surah;
      const storedSurface=storageJsonGet(STORAGE_KEYS.lastSurface,null);
      const wantsHome=entry.home||entry.listen||(!entry.direct&&noDeepTarget&&storedSurface?.surface!=="reader");
      if(!noDeepTarget&&!entry.home){reading.readerReturnToQuranHome=false;storageSet(STORAGE_KEYS.readerParent,"")}
      else if(noDeepTarget&&storedSurface?.surface==="reader"&&storageGet(STORAGE_KEYS.readerParent,"")==="quran-home")reading.readerReturnToQuranHome=true;
      if(deepLinkedAyah){
        let p=await getVersePage(deepLinkedAyah);
        if(!p&&entry.direct==="read"){
          if(deepLinkedAyah.endsWith(":1"))p=Number(reading.chapterMap.get(entry.surah)?.pages?.[0]);
          if(!p)throw Error("Reading target unavailable");
        }
        if(p)reading.currentPage=p;
      }else if(entry.page){
        reading.currentPage=entry.page;
      }else if(entry.juz){
        reading.currentPage=juzStartPage(entry.juz);
      }
      await ensurePage(reading.currentPage);
      updatePage(false,false);
      if(!passiveDirectEntry)saveLastPosition();
      if(!wantsHome)saveReaderSurface("reader");
      if(!reading.readerGoPending)loading.classList.add("hide");
      if(deepLinkedAyah){
        const anchor=ayahElements(deepLinkedAyah,document.querySelector(`.page[data-page="${reading.currentPage}"]`)||document)[0];
        if(anchor)selectVerse(deepLinkedAyah,anchor,true);
      }
      if(!entry.direct&&entry.autoplay&&entry.surah)prepareSurahFromDeepLink(entry.surah);
      prefetchAround(reading.currentPage).then(()=>trimPageDom(reading.currentPage));
      loadTafsirIndex().catch(err=>console.warn("tafsir index unavailable",err));
      pruneRetiredAudioPackages().catch(err=>console.warn("retired audio cleanup failed",err));
      reading.readerBootDone();
      if(wantsHome&&!earlyIndexOpened){
        const restoredTab=storedSurface?.surface==="quran-home"&&["s","j","m"].includes(storedSurface?.tab)?storedSurface.tab:"s";
        requestAnimationFrame(()=>entry.listen?openListenPage():openQuranIndex(restoredTab,{home:true}));
      }
    }catch(e){
      console.error(e);
      reading.readerBootDone();
      document.querySelector(".quran-index")?.remove();
      loading.classList.remove("hide");
      /* دون اتصال ولم يُنزَّل المصحف: يُقال ذلك صراحة، مع الطريق إليه. */
      loading.innerHTML=`<div class="loading-error"><div>${navigator.onLine?"تعذّر تحميل بيانات المصحف. تحقق من الاتصال ثم أعد المحاولة.":"المصحف غير منزّل على هذا الجهاز، ولا يوجد اتصال الآن. اتصل بالإنترنت ليعمل مباشرة، ونزّله من «التنزيل للقراءة دون اتصال» في خيارات الفهرس ليعمل دون اتصال متى شئت."}</div><button class="loading-retry" type="button">إعادة المحاولة</button></div>`;
      loading.querySelector(".loading-retry")?.addEventListener("click",()=>location.reload());
    }
  })();
  new MutationObserver(()=>zuSurface(readerUsageSurface())).observe(document.body,{childList:true});
  /* ميزات الحافظ: كل فتح للمصحف يُعدّ بروايته، وبالتجويد إن كان مفعّلًا (لحفص وحده)؛
     وتغيير الرواية والمصحف ظاهر فتحٌ بالرواية الجديدة. */
  zuOnSurface(name=>{
    if(name!=="reader")return;
    const r=riwaya();
    zuFeature("riwaya."+r);
    if(r==="hafs"&&document.documentElement.dataset.tajweed==="on")zuFeature("tajweed");
  });
  document.addEventListener("zad:riwaya",e=>{if(zuCurrentSurface()==="reader")zuFeature("riwaya."+e.detail)});
  zuSurface(readerUsageSurface());
  /* فحص بلا أثر: tayassurActive() تُنهي الوضع حين تراه منتهيًا، والإحصاء لا يغيّر شيئًا.
     وتلاوة الرواية (غير حفص) تُعدّ ثوانيها باسم روايتها أيضًا. */
  zuTrackAudio(audio,()=>!!tayassur&&playback.continuousStopRef===tayassur.stop&&!isSurahOnly(),
    ()=>playback.reciter?.riwaya?"riwaya_listen."+playback.reciter.riwaya:null);
}
