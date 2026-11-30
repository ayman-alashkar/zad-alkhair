/* PWA / offline. لا ينزل شيء من المصحف أو التفسير أو البيانات إلا بموافقة المستخدم من صفحة
   «التنزيل للقراءة دون اتصال» (offline-packs.mjs)؛ فتح القراءة أو الاستماع لا يبدأ أي تنزيل.
   والتلاوات لها ذاكرة منفصلة تُنزَّل لكل سورة بزرها. */
import { audioDownloadJobs, putAudioOfflinePackage, refreshAudioDownloadButton, setAudioDownloadButton } from "./library.mjs";
import { listenOnDownloaded } from "./listen.mjs";
import { showToast } from "./mushaf.mjs";
import { initOfflinePacks, maybeFirstNotice, packsMessage } from "./offline-packs.mjs";
import { sheet } from "./reading-tools.mjs";
import { ar } from "./util.mjs";
import { zuPackFresh } from "../shared/usage.mjs";
const OFFLINE_LIBRARY_KEY="zad:offline-library-v1";
function rememberOfflineLibrary(ready){
  try{
    if(ready)localStorage.setItem(OFFLINE_LIBRARY_KEY,"1");
    else localStorage.removeItem(OFFLINE_LIBRARY_KEY);
    localStorage.removeItem("zad:quran-offline-v1");
  }catch(_){ }
}
async function requestPersistentStorage(){
  try{if(navigator.storage?.persist)await navigator.storage.persist()}catch(_){ }
}
function postOfflineLibrary(type){
  postToWorker({type});
}
function postToWorker(message){
  navigator.serviceWorker?.ready?.then(reg=>(reg.active||reg.waiting||reg.installing)?.postMessage(message)).catch(()=>{});
}

/* ربط الأزرار والأحداث، يستدعيه app.js في موضع هذا القسم القديم فلا يتغيّر ترتيب الإقلاع. */
export function initOffline(){
  initOfflinePacks({sheet,showToast,post:postToWorker});
  if("serviceWorker" in navigator){
    const offlineSetup=document.getElementById("offlineSetup");
    const offlineSetupFill=document.getElementById("offlineSetupFill");
    const offlineSetupPercent=document.getElementById("offlineSetupPercent");
    const offlineSetupTrack=document.getElementById("offlineSetupTrack");
    const offlineSetupTitle=document.getElementById("offlineSetupTitle");
    let offlineHideTimer=null,lastOfflinePercent=0;
    function paintOfflineProgress(done,total){
      const safeTotal=Math.max(1,Number(total)||1);
      const pct=Math.max(0,Math.min(100,Math.round((Number(done)||0)*100/safeTotal)));
      lastOfflinePercent=pct;
      if(offlineSetupFill)offlineSetupFill.style.width=`${pct}%`;
      if(offlineSetupPercent)offlineSetupPercent.textContent=`${ar(pct)}٪`;
      if(offlineSetupTrack)offlineSetupTrack.setAttribute("aria-valuenow",String(pct));
      if(offlineSetupTitle)offlineSetupTitle.textContent="جارٍ إتمام ملفات القرآن الكريم والتفسير اللازمة للعمل دون اتصال";
      offlineSetup?.classList.add("show");
    }
    function hideOfflineProgress(delay=0){
      clearTimeout(offlineHideTimer);
      offlineHideTimer=setTimeout(()=>offlineSetup?.classList.remove("show"),delay);
    }
    navigator.serviceWorker.addEventListener("message",event=>{
      const data=event.data||{};
      if(data.type==="PACKS_STATUS"||data.type==="PACKS_PROGRESS"||data.type==="PACKS_DONE"){
        packsMessage(data);
        if(data.type==="PACKS_PROGRESS"){
          paintOfflineProgress(data.done,data.total);
          if(offlineSetupTitle)offlineSetupTitle.textContent="جارٍ تنزيل ما اخترته للقراءة دون اتصال";
        }else if(data.type==="PACKS_DONE"){
          if(data.ok){paintOfflineProgress(100,100);if(offlineSetupTitle)offlineSetupTitle.textContent="اكتمل التنزيل للقراءة دون اتصال";hideOfflineProgress(900)}
          else hideOfflineProgress(0);
        }else if(data.type==="PACKS_STATUS")maybeFirstNotice();
        return;
      }
      if(data.type==="OFFLINE_LIBRARY_READY"){
        rememberOfflineLibrary(true);requestPersistentStorage();
        if(offlineSetup?.classList.contains("show")){
          paintOfflineProgress(100,100);
          if(offlineSetupTitle)offlineSetupTitle.textContent="اكتمل التجهيز للعمل دون اتصال";
          hideOfflineProgress(900);
        }else{
          hideOfflineProgress(0);
        }
      }else if(data.type==="OFFLINE_LIBRARY_INCOMPLETE"){
        rememberOfflineLibrary(false);
        if(!navigator.onLine||Number(data.failed)>0){
          hideOfflineProgress(0);
          if(lastOfflinePercent>0||Number(data.failed)>0)showToast("لم يكتمل التجهيز؛ ستُستكمل الملفات الناقصة عند المحاولة مجدداً");
        }
      }else if(data.type==="OFFLINE_LIBRARY_PROGRESS"){
        if(data.kind==="library"&&data.fresh===true&&Number(data.done)===0)zuPackFresh();
        paintOfflineProgress(data.done,data.total);
      }else if(data.type==="AUDIO_OFFLINE_PROGRESS"){
        const job=audioDownloadJobs.get(String(data.tag||""));
        if(job){const pct=Math.round((Number(data.done)||0)*100/Math.max(1,Number(data.total)||1));setAudioDownloadButton(job.btn,"downloading",pct)}
      }else if(data.type==="AUDIO_OFFLINE_DONE"){
        const tag=String(data.tag||""),job=audioDownloadJobs.get(tag);if(!job)return;
        audioDownloadJobs.delete(tag);
        if(Number(data.failed)===0){putAudioOfflinePackage(job.pkg);setAudioDownloadButton(job.btn,"downloaded");listenOnDownloaded(job.pkg);showToast("أصبحت السورة متاحة للتشغيل دون اتصال")}
        else{refreshAudioDownloadButton(job.btn,job.s).catch(()=>setAudioDownloadButton(job.btn,"available"));showToast("تعذّر تنزيل السورة كاملة، حاول مرة أخرى")}
      }
    });
    const prepareReaderServiceWorker=()=>navigator.serviceWorker.register("/sw.js",{updateViaCache:"none"}).then(reg=>reg.update().catch(()=>reg)).then(()=>navigator.serviceWorker.ready).then(reg=>{
      const worker=reg.active||reg.waiting||reg.installing;
      if(navigator.onLine)worker?.postMessage({type:"ENSURE_OFFLINE_SHELL"});
      /* الحالة فقط؛ ومع الاتصال يُحدَّث ما نزّله المستخدم من قبل إن تغيّرت ملفاته بعد تحديث. */
      worker?.postMessage({type:"PACKS_STATUS",refresh:navigator.onLine});
    }).catch(()=>{});
    if(document.prerendering)document.addEventListener("prerenderingchange",prepareReaderServiceWorker,{once:true});
    else prepareReaderServiceWorker();
    window.addEventListener("online",()=>postToWorker({type:"PACKS_STATUS",refresh:true}));
    window.addEventListener("offline",()=>packsMessage({type:"PACKS_REFRESH"}));
    navigator.serviceWorker.addEventListener("controllerchange",()=>postToWorker({type:"PACKS_STATUS",refresh:navigator.onLine}));
  }
}
