"use strict";

/*
  Zad Al-Khair service worker — durable offline architecture.

  The Quran, Tafsir and audio caches are independent from the application shell.
  The shell itself is stable and updated transactionally: a fresh index/reader pair
  is staged first, the last known-good pair is kept as backup, and only then is the
  live shell replaced. A failed deployment or transient network error therefore
  cannot remove the reader that was already available offline.
*/
const SHELL_CACHE="zad-shell-stable-v1";
const SHELL_BACKUP_CACHE="zad-shell-backup-v1";
const SHELL_STAGE_CACHE="zad-shell-stage-v191";
/* حزمة QCF4 القديمة (من jsdelivr) على الأجهزة: تبقى حتى تكتمل حزمة المصحف الجديدة، ثم تُحذف (dropRetiredQuranPack). */
const RETIRED_QURAN_CACHE="zad-quran-core-v1";
const TAFSIR_CACHE="zad-tafsir-alwajeez-v1";
const AUDIO_CACHE="zad-audio-v1";
const RUNTIME_CACHE="zad-runtime-v146";
const LEGACY_QURAN_CACHE="zad-quran-v80";
const DIRECT_QURAN_PATHS=new Set(["/quran-read/","/quran-read/1/","/quran-read/2/","/quran-read/3/","/quran-read/4/","/quran-read/5/","/quran-read/6/","/quran-read/7/","/quran-read/8/","/quran-read/9/","/quran-read/10/","/quran-read/11/","/quran-read/12/","/quran-read/13/","/quran-read/14/","/quran-read/15/","/quran-read/16/","/quran-read/17/","/quran-read/18/","/quran-read/19/","/quran-read/20/","/quran-read/21/","/quran-read/22/","/quran-read/23/","/quran-read/24/","/quran-read/25/","/quran-read/26/","/quran-read/27/","/quran-read/28/","/quran-read/29/","/quran-read/30/","/quran-read/31/","/quran-read/32/","/quran-read/33/","/quran-read/34/","/quran-read/35/","/quran-read/36/","/quran-read/37/","/quran-read/38/","/quran-read/39/","/quran-read/40/","/quran-read/41/","/quran-read/42/","/quran-read/43/","/quran-read/44/","/quran-read/45/","/quran-read/46/","/quran-read/47/","/quran-read/48/","/quran-read/49/","/quran-read/50/","/quran-read/51/","/quran-read/52/","/quran-read/53/","/quran-read/54/","/quran-read/55/","/quran-read/56/","/quran-read/57/","/quran-read/58/","/quran-read/59/","/quran-read/60/","/quran-read/61/","/quran-read/62/","/quran-read/63/","/quran-read/64/","/quran-read/65/","/quran-read/66/","/quran-read/67/","/quran-read/68/","/quran-read/69/","/quran-read/70/","/quran-read/71/","/quran-read/72/","/quran-read/73/","/quran-read/74/","/quran-read/75/","/quran-read/76/","/quran-read/77/","/quran-read/78/","/quran-read/79/","/quran-read/80/","/quran-read/81/","/quran-read/82/","/quran-read/83/","/quran-read/84/","/quran-read/85/","/quran-read/86/","/quran-read/87/","/quran-read/88/","/quran-read/89/","/quran-read/90/","/quran-read/91/","/quran-read/92/","/quran-read/93/","/quran-read/94/","/quran-read/95/","/quran-read/96/","/quran-read/97/","/quran-read/98/","/quran-read/99/","/quran-read/100/","/quran-read/101/","/quran-read/102/","/quran-read/103/","/quran-read/104/","/quran-read/105/","/quran-read/106/","/quran-read/107/","/quran-read/108/","/quran-read/109/","/quran-read/110/","/quran-read/111/","/quran-read/112/","/quran-read/113/","/quran-read/114/","/quran-listen/","/quran-listen/1/","/quran-listen/2/","/quran-listen/3/","/quran-listen/4/","/quran-listen/5/","/quran-listen/6/","/quran-listen/7/","/quran-listen/8/","/quran-listen/9/","/quran-listen/10/","/quran-listen/11/","/quran-listen/12/","/quran-listen/13/","/quran-listen/14/","/quran-listen/15/","/quran-listen/16/","/quran-listen/17/","/quran-listen/18/","/quran-listen/19/","/quran-listen/20/","/quran-listen/21/","/quran-listen/22/","/quran-listen/23/","/quran-listen/24/","/quran-listen/25/","/quran-listen/26/","/quran-listen/27/","/quran-listen/28/","/quran-listen/29/","/quran-listen/30/","/quran-listen/31/","/quran-listen/32/","/quran-listen/33/","/quran-listen/34/","/quran-listen/35/","/quran-listen/36/","/quran-listen/37/","/quran-listen/38/","/quran-listen/39/","/quran-listen/40/","/quran-listen/41/","/quran-listen/42/","/quran-listen/43/","/quran-listen/44/","/quran-listen/45/","/quran-listen/46/","/quran-listen/47/","/quran-listen/48/","/quran-listen/49/","/quran-listen/50/","/quran-listen/51/","/quran-listen/52/","/quran-listen/53/","/quran-listen/54/","/quran-listen/55/","/quran-listen/56/","/quran-listen/57/","/quran-listen/58/","/quran-listen/59/","/quran-listen/60/","/quran-listen/61/","/quran-listen/62/","/quran-listen/63/","/quran-listen/64/","/quran-listen/65/","/quran-listen/66/","/quran-listen/67/","/quran-listen/68/","/quran-listen/69/","/quran-listen/70/","/quran-listen/71/","/quran-listen/72/","/quran-listen/73/","/quran-listen/74/","/quran-listen/75/","/quran-listen/76/","/quran-listen/77/","/quran-listen/78/","/quran-listen/79/","/quran-listen/80/","/quran-listen/81/","/quran-listen/82/","/quran-listen/83/","/quran-listen/84/","/quran-listen/85/","/quran-listen/86/","/quran-listen/87/","/quran-listen/88/","/quran-listen/89/","/quran-listen/90/","/quran-listen/91/","/quran-listen/92/","/quran-listen/93/","/quran-listen/94/","/quran-listen/95/","/quran-listen/96/","/quran-listen/97/","/quran-listen/98/","/quran-listen/99/","/quran-listen/100/","/quran-listen/101/","/quran-listen/102/","/quran-listen/103/","/quran-listen/104/","/quran-listen/105/","/quran-listen/106/","/quran-listen/107/","/quran-listen/108/","/quran-listen/109/","/quran-listen/110/","/quran-listen/111/","/quran-listen/112/","/quran-listen/113/","/quran-listen/114/"]);

const QCF_BASE="https://cdn.jsdelivr.net/npm/quran-qcf4@1.0.3/"; // القارئ السابق فقط، من حزمته المحفوظة
/* خط عناوين السور من زاد الخير نفسه (fonts/qul/README.md). */
const QUL_HEADER="./fonts/qul/QCF_SurahHeader_COLOR-Regular.ttf";

const READER_SHELL="./quran-read/";
const REQUIRED_SHELL=["./index.html",READER_SHELL];
const SHELL_FETCH_URLS={"./index.html":"./",[READER_SHELL]:READER_SHELL};
const SHELL_ALIASES={
  "./":"./index.html",
  "./quran-read":READER_SHELL
};
const OPTIONAL_SHELL=[
  "./quran-index/",
  "./seo-pages.css?v=6f11c7d554","./seo-pages.js?v=6f11c7d554","./seo-install.js?v=6f11c7d554",
  "./manifest.json","./migration.js","./vendor/adhan-4.4.4.umd.min.js",
  "./fonts/alexandria-arabic-400-800.woff2","./fonts/alexandria-latin-400-800.woff2",
  "./fonts/amiri-arabic-400.woff2","./fonts/amiri-latin-400.woff2","./fonts/amiri-arabic-700.woff2","./fonts/amiri-latin-700.woff2",
  "./fonts/aref-ruqaa-arabic-400.woff2","./fonts/aref-ruqaa-arabic-700.woff2",
  "./icons/icon-32.png","./icons/icon-180.png","./icons/icon-192.png","./icons/icon-512.png","./icons/icon-512-maskable.png","./icons/zad-mark.svg","./icons/zad-mark-reverse.svg","./icons/zad-rosette.svg","./icons/migration-ready-v115.svg","./icons/badge-96.png"
];

/* مصحف QCF V4 من زاد الخير نفسه: صفحاته (data/qcf-v4) وخط كل صفحة (fonts/qcf-v4) وخطّا العناوين
   والبسملة (fonts/qcf4) وخط عناوين السور. اسم المخزن يحمل بصمة الملفات (يكتبها scripts/build-app.cjs)،
   فيُنزَّل الجديد كاملًا إذا تغيّرت ويُحذف القديم. */
const MUSHAF_VERSION="efc0078fccf3";
const MUSHAF_Q="?v="+MUSHAF_VERSION;
const QURAN_CACHE="zad-qcfv4-"+MUSHAF_VERSION;
const QURAN_REQUIRED=[
  ...["index.json","verses.json",...Array.from({length:604},(_,i)=>`pages/${String(i+1).padStart(3,"0")}.json`)].map(f=>"./data/qcf-v4/"+f+MUSHAF_Q),
  ...Array.from({length:604},(_,i)=>`./fonts/qcf-v4/p${i+1}.${i+1===328?"woff":"woff2"}${MUSHAF_Q}`),
  "./fonts/qcf4/QCF4_QBSML.woff2","./fonts/qcf4/QCF4_Hafs_01_W.woff2",QUL_HEADER
];
const QURAN_LABEL="qcfv4-"+MUSHAF_VERSION;
/* حزمة التفسير تحمل معها نص المصحف العثماني (للنسخ ونتائج البحث). من اكتملت حزمته قبل إضافته
   تنقصه هذه الملفات وحدها، فتُنزَّل في التجهيز التالي دون إعادة التفسير. */
const UTHMANI_REQUIRED=Array.from({length:114},(_,i)=>`./data/quran-uthmani/${String(i+1).padStart(3,"0")}.json`);
const TAFSIR_REQUIRED=["./data/tafsir/al-wajeez/index.json","./data/tafsir/al-wajeez/fadl.json",...Array.from({length:114},(_,i)=>`./data/tafsir/al-wajeez/${String(i+1).padStart(3,"0")}.json`),...UTHMANI_REQUIRED];
const QURAN_MARKER="./__zad_qcfv4_ready__";
const TAFSIR_MARKER="./__zad_tafsir_alwajeez_v1_ready__";

function absoluteUrl(url){return new URL(url,self.registration.scope).href}
function requestFor(url,{reload=false}={}){
  const href=absoluteUrl(url);
  const sameOrigin=new URL(href).origin===self.location.origin;
  const init={credentials:sameOrigin?"same-origin":"omit"};
  if(reload&&sameOrigin)init.cache="reload";
  return new Request(href,init);
}
function cacheable(response){return !!response&&(response.ok||response.type==="opaque")}
async function allPresent(cache,urls){
  for(let i=0;i<urls.length;i+=32){
    const checks=await Promise.all(urls.slice(i,i+32).map(url=>cache.match(requestFor(url))));
    if(checks.some(item=>!item))return false;
  }
  return true;
}
async function notifyAll(message){
  const clients=await self.clients.matchAll({type:"window",includeUncontrolled:true});
  await Promise.all(clients.map(client=>client.postMessage(message)));
}
async function markReady(cache,marker,value){
  await cache.put(requestFor(marker),new Response(value,{headers:{"content-type":"text/plain"}}));
}

async function putOne(cache,url,{refresh=false}={}){
  const req=requestFor(url,{reload:refresh});
  if(!refresh){
    const hit=await cache.match(req);
    if(hit)return true;
  }
  try{
    const response=await fetch(req);
    if(!cacheable(response))return !!await cache.match(requestFor(url));
    await cache.put(requestFor(url),response.clone());
    return true;
  }catch(_){
    return !!await cache.match(requestFor(url));
  }
}

async function seedShellAliases(cache){
  for(const [alias,canonical] of Object.entries(SHELL_ALIASES)){
    const source=await cache.match(requestFor(canonical));
    if(source)await cache.put(requestFor(alias),source.clone());
  }
}
async function copyRequiredShell(source,target){
  for(const url of REQUIRED_SHELL){
    const hit=await source.match(requestFor(url));
    if(!hit)return false;
    await target.put(requestFor(url),hit.clone());
  }
  await seedShellAliases(target);
  return true;
}
async function restoreShellBackup(){
  const backup=await caches.open(SHELL_BACKUP_CACHE);
  if(!await allPresent(backup,REQUIRED_SHELL))return false;
  const stable=await caches.open(SHELL_CACHE);
  return copyRequiredShell(backup,stable);
}
/* نسخة reader.html المحفوظة من إصدار سابق تصلح بديلًا للقارئ دون اتصال،
   أما صفحة التحويل المتقاعدة بالاسم نفسه فلا: اعتمادها قارئًا يحوّل إلى
   /quran-read/ فيعود إليها بلا نهاية. */
async function savedLegacyReader(){
  const hit=await caches.match(requestFor("./reader.html"),{ignoreSearch:true});
  if(!hit)return null;
  return (await hit.clone().text()).includes('name="zk-retired-reader"')?null:hit;
}
async function migrateLegacyShell(){
  const stable=await caches.open(SHELL_CACHE);
  if(await allPresent(stable,REQUIRED_SHELL)){
    await seedShellAliases(stable);
    return true;
  }
  if(await restoreShellBackup())return true;

  for(const url of REQUIRED_SHELL){
    if(await stable.match(requestFor(url)))continue;
    const hit=await caches.match(requestFor(url),{ignoreSearch:true})||
      (url===READER_SHELL&&await savedLegacyReader());
    if(hit)await stable.put(requestFor(url),hit.clone());
  }
  const ready=await allPresent(stable,REQUIRED_SHELL);
  if(ready)await seedShellAliases(stable);
  return ready;
}

/* Fetch the critical documents into a temporary cache. Nothing in the live
   shell is changed unless both documents were fetched successfully. */
async function refreshRequiredShellAtomically(){
  await caches.delete(SHELL_STAGE_CACHE);
  const stage=await caches.open(SHELL_STAGE_CACHE);
  let staged=false;
  try{
    const results=await Promise.all(REQUIRED_SHELL.map(async url=>{
      const req=requestFor(SHELL_FETCH_URLS[url],{reload:true});
      try{
        const response=await fetch(req);
        if(!cacheable(response))return false;
        await stage.put(requestFor(url),response.clone());
        return true;
      }catch(_){return false}
    }));
    staged=results.every(Boolean)&&await allPresent(stage,REQUIRED_SHELL);
    if(!staged)return false;
    /* لا يُنزَّل المصحف مع التطبيق: كل شيء يعمل متصلًا، والمصحف وغيره لا ينزل إلا حين يختاره
       المستخدم من «التنزيل للقراءة دون اتصال» (حزم offline-packs). */

    const stable=await caches.open(SHELL_CACHE);
    if(await allPresent(stable,REQUIRED_SHELL)){
      const backup=await caches.open(SHELL_BACKUP_CACHE);
      await copyRequiredShell(stable,backup);
    }

    try{
      await copyRequiredShell(stage,stable);
      if(!await allPresent(stable,REQUIRED_SHELL))throw new Error("shell promotion incomplete");
      return true;
    }catch(error){
      await restoreShellBackup();
      throw error;
    }
  }finally{
    await caches.delete(SHELL_STAGE_CACHE);
  }
}

async function refreshOptionalShell(){
  const shell=await caches.open(SHELL_CACHE);
  const results=await Promise.all(OPTIONAL_SHELL.map(url=>putOne(shell,url,{refresh:true})));
  return results.filter(value=>!value).length;
}

let shellPromise=null;
async function ensureOfflineShell(){
  if(shellPromise)return shellPromise;
  shellPromise=(async()=>{
  await migrateLegacyShell();
  let refreshed=false;
  try{refreshed=await refreshRequiredShellAtomically()}catch(_){refreshed=false}

  const shell=await caches.open(SHELL_CACHE);
  let requiredReady=await allPresent(shell,REQUIRED_SHELL);
  if(!requiredReady){
    requiredReady=await restoreShellBackup();
  }
  if(!requiredReady){
    await notifyAll({type:"OFFLINE_SHELL_INCOMPLETE",required:true});
    return false;
  }

  await seedShellAliases(shell);
  const optionalFailed=await refreshOptionalShell();
  await notifyAll({type:"OFFLINE_SHELL_READY",optionalFailed,refreshed});
  return true;
  })();
  try{return await shellPromise}finally{shellPromise=null}
}

/* مخزن الإصدار 80 كان لخطوط QCF4 وتفسيره: يُنقل منه التفسير فقط، ولا يُحتاج شيء من مصحفه. */
async function migrateLegacyOfflinePack(){
  const names=await caches.keys();
  if(!names.includes(LEGACY_QURAN_CACHE))return;
  const legacy=await caches.open(LEGACY_QURAN_CACHE),tafsir=await caches.open(TAFSIR_CACHE);
  for(let i=0;i<TAFSIR_REQUIRED.length;i+=32){
    await Promise.all(TAFSIR_REQUIRED.slice(i,i+32).map(async url=>{
      const req=requestFor(url);
      if(await tafsir.match(req))return;
      const hit=await legacy.match(req);
      if(hit)await tafsir.put(req,hit.clone());
    }));
  }
  if(await allPresent(tafsir,TAFSIR_REQUIRED))await markReady(tafsir,TAFSIR_MARKER,"tafsir-alwajeez-v1");
}

async function cleanupOldCaches(){
  const keep=new Set([SHELL_CACHE,SHELL_BACKUP_CACHE,QURAN_CACHE,RETIRED_QURAN_CACHE,TAFSIR_CACHE,AUDIO_CACHE,RUNTIME_CACHE,PACK_META_CACHE]);
  for(const key of await caches.keys()){
    if(keep.has(key))continue;
    // zad-mushaf-*: حزمة المصحف المرسوم التي نُشرت مدة قصيرة (#136) ثم أُرجعت. تُحذف من الأجهزة التي نزّلتها.
    if(key===LEGACY_QURAN_CACHE||key.startsWith("zad-shell-v")||key.startsWith("zad-shell-stage-")||key.startsWith("zad-runtime-v")||key.startsWith("zad-mushaf-")||key.startsWith("zad-qcfv4-")){
      await caches.delete(key);
    }
  }
}

/* A historical export truncated 002.json. Repair only that invalid cached file;
   retain all valid Quran, Tafsir and audio downloads, including offline users. */
async function repairCachedBaqarah(){
  const cache=await caches.open(TAFSIR_CACHE);
  const request=requestFor("./data/tafsir/al-wajeez/002.json");
  const saved=await cache.match(request);
  if(!saved)return;
  async function valid(response){
    try{
      const data=await response.clone().json();
      return data.schema_version===1&&data.source_id==="wahba_al_zuhayli_al_wajeez"&&
        data.surah===2&&Object.keys(data.ayahs).length===286&&
        Array.from({length:286},(_,i)=>data.ayahs[i+1]).every(r=>typeof r?.text==="string"&&typeof r?.sha256==="string");
    }catch(_){return false}
  }
  if(await valid(saved))return;
  await cache.delete(request);
  await cache.delete(requestFor(TAFSIR_MARKER));
  try{
    const response=await fetch(request,{cache:"no-store"});
    if(response.ok&&await valid(response)){
      await cache.put(request,response);
      if(await allPresent(cache,TAFSIR_REQUIRED))await markReady(cache,TAFSIR_MARKER,"tafsir-alwajeez-v1");
    }
  }catch(_){/* The normal offline-library download can resume this one file. */}
}

self.addEventListener("install",event=>{
  event.waitUntil((async()=>{
    await migrateLegacyShell();
    if(!await ensureOfflineShell())throw new Error("Zad shell unavailable");
    await self.skipWaiting();
  })());
});

self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    await migrateLegacyShell();
    await migrateLegacyOfflinePack();
    await repairCachedBaqarah();
    await cleanupOldCaches();
    await self.clients.claim();
    compactPackCaches().catch(()=>{});
  })());
});

/* بيانات المصحف وخطوطه لا تُقرأ من ذاكرة المتصفح العامة ولا تُحفظ فيها: مكانها مخازن التطبيق
   وحدها (ما نزّله المستخدم، وما حُفظ أثناء القراءة). وإلا بقيت نسخة خفية تعمل دون اتصال بعد أن
   يحذف المستخدم ما نزّله، وتشغل مساحة لا يراها. */
function isAppData(request){
  const url=new URL(request.url);
  return url.origin===self.location.origin&&request.mode!=="navigate"&&/^\/(data|fonts)\//.test(url.pathname);
}
/* ملفات JSON في مخازن الحزم تُحفظ مضغوطة (gzip)، وتُفك عند تقديمها للتطبيق؛ فالتطبيق يرى JSON
   عاديًا كما كان، وما على الجهاز قريب من حجم التنزيل بدل أضعافه. المتصفح الذي لا يعرف
   CompressionStream (iOS قبل 16.4) يحفظها كما هي. */
const GZ_HEADER="x-zad-gz";
const canGzip=typeof CompressionStream==="function"&&typeof DecompressionStream==="function";
function isJsonUrl(url){return /\.json(\?|$)/.test(typeof url==="string"?url:url.url)}
async function packedResponse(url,response){
  if(!canGzip||!isJsonUrl(url)||response.headers.get(GZ_HEADER))return response;
  const body=await new Response(response.body.pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
  return new Response(body,{status:200,headers:{"content-type":"application/json; charset=utf-8",[GZ_HEADER]:"1"}});
}
function unpacked(hit){
  if(!hit||hit.headers.get(GZ_HEADER)!=="1")return hit;
  return new Response(hit.body.pipeThrough(new DecompressionStream("gzip")),{status:200,headers:{"content-type":"application/json; charset=utf-8"}});
}
/* من نزّل الحزم قبل الضغط: تُضغط ملفاته في مكانها مرة واحدة دون تنزيل جديد. */
async function compactPackCaches(){
  if(!canGzip)return;
  for(const name of await caches.keys()){
    if(!name.startsWith(PACK_CACHE_PREFIX)||name===PACK_META_CACHE)continue;
    const cache=await caches.open(name);
    for(const req of await cache.keys()){
      if(!isJsonUrl(req))continue;
      const hit=await cache.match(req);
      if(!hit||hit.headers.get(GZ_HEADER))continue;
      await cache.put(req,await packedResponse(req,hit));
    }
  }
}
async function cacheFirst(request,primaryCache){
  const hit=unpacked(await caches.match(request));
  if(hit)return hit;
  const response=await fetch(isAppData(request)?new Request(request,{cache:"no-store"}):request);
  if(cacheable(response)){
    const cache=await caches.open(primaryCache);
    await cache.put(request,response.clone());
  }
  return response;
}

function isDirectQuranPath(pathname){return DIRECT_QURAN_PATHS.has(pathname.endsWith("/")?pathname:pathname+"/")}
async function shellFallback(url){
  const key=shellKeyFor(url);
  if(!key)return null;
  for(const name of [SHELL_CACHE,SHELL_BACKUP_CACHE]){
    const cache=await caches.open(name);
    const hit=await cache.match(requestFor(key),{ignoreSearch:true});
    if(hit){
      // Older caches can contain a redirected response. Navigation requests
      // cannot use it directly, even when its final status is 200.
      if(hit.redirected)return new Response(hit.body,{status:hit.status,statusText:hit.statusText,headers:hit.headers});
      return hit;
    }
  }
  return null;
}
async function directQuranFallback(url){
  const reader=await shellFallback(new URL(READER_SHELL,self.registration.scope));
  if(!reader)return null;
  const supported=(await reader.clone().text()).match(/<meta name="zk-direct-reader" content="([\d,]*)">/);
  const surah=url.pathname.match(/\/(\d+)\/?$/)?.[1];
  return supported&&(!surah||supported[1].split(",").includes(surah))?reader:null;
}
async function cacheSuccessfulDocument(request,response){
  if(!cacheable(response))return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin)return;
  // صفحة التحويل المتقاعدة لا تُحفظ، كي لا تُعتمد يومًا بديلًا للقارئ.
  if(/^\/reader(?:\.html)?$/.test(url.pathname))return;
  const key=shellKeyFor(url);
  if(key){
    const shell=await caches.open(SHELL_CACHE);
    await shell.put(requestFor(key),response.clone());
    await seedShellAliases(shell);
    return;
  }
  const runtime=await caches.open(RUNTIME_CACHE);
  await runtime.put(request,response.clone());
}
async function networkFirstDocument(request){
  const url=new URL(request.url);
  const isShell=!!shellKeyFor(url);
  const direct=!isShell&&url.origin===self.location.origin&&isDirectQuranPath(url.pathname);
  const fallback=()=>direct?directQuranFallback(url):shellFallback(url);
  const controller=isShell||direct?new AbortController():null;
  const timer=controller?setTimeout(()=>controller.abort(),2000):null;
  try{
    const response=await fetch(request,controller?{signal:controller.signal}:undefined);
    if((isShell||direct)&&response.status>=500){
      const saved=await fallback();
      if(saved)return saved;
    }
    if(!direct)await cacheSuccessfulDocument(request,response);
    return response;
  }catch(error){
    const saved=await fallback();
    if(saved)return saved;
    const exact=await caches.match(request,{ignoreSearch:true});
    if(exact)return exact;
    throw error;
  }finally{
    if(timer)clearTimeout(timer);
  }
}

/* The app shell (index and reader) opens straight from the device; the server
   copy is checked in the background and used from the next opening on.
   Waiting for the network first made every move between the two pages pay a
   round trip, up to the 2 s timeout on a weak connection. The first visit,
   before anything is cached, still goes to the network. */
function shellKeyFor(url){
  if(url.origin!==self.location.origin)return null;
  if(url.pathname==="/quran-read/"||url.pathname==="/quran-read")return READER_SHELL;
  if(url.pathname==="/"||url.pathname==="/index.html")return "./index.html";
  return null;
}
async function revalidateShellDocument(key){
  const response=await fetch(requestFor(SHELL_FETCH_URLS[key]));
  // Only a complete page replaces the saved one: no errors, no redirects-in-flight.
  if(!response.ok||response.type==="opaqueredirect")return false;
  const shell=await caches.open(SHELL_CACHE);
  await shell.put(requestFor(key),response.clone());
  await seedShellAliases(shell);
  return true;
}
async function shellFirstDocument(request,event){
  // The user pressed Reload (the browser marks it "no-cache", or "reload" for a
  // hard reload): they asked for the latest page, so go to the network first,
  // with the saved copy still the fallback after 2 s or offline.
  if(request.cache==="no-cache"||request.cache==="reload")return networkFirstDocument(request);
  const url=new URL(request.url),key=shellKeyFor(url);
  const saved=key?await shellFallback(url):null;
  if(!saved)return networkFirstDocument(request);
  const update=revalidateShellDocument(key).catch(()=>false);
  if(event?.waitUntil)event.waitUntil(update);
  return saved;
}

function isAudioUrl(url,request){
  return request.destination==="audio"||/\.(?:mp3|m4a|ogg|aac)(?:$|\?)/i.test(url.pathname);
}
function isAudioSupportUrl(url){
  return url.hostname==="mp3quran.net"&&/^\/api\/v3\/ayat_timing(?:\/reads)?$/.test(url.pathname);
}
function fullAudioRequest(request){
  return new Request(request.url,{method:"GET",mode:request.mode,credentials:request.credentials,redirect:"follow"});
}
async function rangedResponse(response,rangeHeader){
  if(!rangeHeader||response.type==="opaque")return response;
  const match=/bytes=(\d*)-(\d*)/i.exec(rangeHeader);
  if(!match)return response;
  /* Blob لا arrayBuffer: الملف المحفوظ يبقى على القرص ويُقتطع منه الجزء المطلوب. المتصفح يطلب ملف
     السورة أجزاءً كثيرة، وقراءته كاملًا في الذاكرة لكل جزء (البقرة عشرات الميغابايتات) كانت تُثقل
     الهاتف والشاشة مطفأة حتى يُنهي النظام العامل، فينقطع التشغيل بخطأ. */
  const blob=await response.blob();
  const size=blob.size;
  let start=match[1]?Number(match[1]):0;
  let end=match[2]?Number(match[2]):size-1;
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||start>=size||end<start){
    return new Response(null,{status:416,headers:{"Content-Range":`bytes */${size}`}});
  }
  end=Math.min(end,size-1);
  const headers=new Headers(response.headers);
  headers.set("Accept-Ranges","bytes");
  headers.set("Content-Range",`bytes ${start}-${end}/${size}`);
  headers.set("Content-Length",String(end-start+1));
  return new Response(blob.slice(start,end+1),{status:206,statusText:"Partial Content",headers});
}
/* تلاوة من الإنترنت لا تمرّ بهذا العامل: يأخذها المتصفح من الشبكة مباشرة، فيعيد وصل ما انقطع منها بنفسه.
   فالعامل يُوقَف ويُستبدل متى شاء النظام (الشاشة مطفأة، أو نسخة جديدة)، ولو مرّت التلاوة به انقطعت معه
   وتوقف المشغّل بخطأ. لا يمرّ به إلا ما حُفظ للاستماع دون اتصال (cachedAudio: عناوينه، تُقرأ عند بدء
   العامل مع أول طلب تلاوة). وقبل أن تُقرأ: يمرّ به ما دام الجهاز غير متصل، ليجد المحفوظ إن وُجد. */
let cachedAudio=null,cachedAudioLoading=null;
function loadCachedAudio(){
  if(!cachedAudioLoading)cachedAudioLoading=caches.open(AUDIO_CACHE).then(c=>c.keys())
    .then(keys=>{cachedAudio=new Set(keys.map(r=>r.url))}).catch(()=>{cachedAudioLoading=null});
  return cachedAudioLoading;
}
function audioViaWorker(url){
  if(cachedAudio)return cachedAudio.has(url);
  loadCachedAudio();
  return self.navigator?.onLine===false;
}
async function audioFetch(request){
  const cache=await caches.open(AUDIO_CACHE);
  const full=fullAudioRequest(request);
  const hit=await cache.match(request.url,{ignoreVary:true})||await cache.match(full,{ignoreVary:true});
  if(hit)return rangedResponse(hit,request.headers.get("range"));
  cachedAudio?.delete(request.url);   // حُذف تنزيله من الصفحة: يعود إلى الشبكة مباشرة
  return fetch(request);
}
async function audioSupportFetch(request){
  const cache=await caches.open(AUDIO_CACHE);
  const hit=await cache.match(request.url,{ignoreVary:true});
  if(hit)return hit;
  return cacheFirst(request,RUNTIME_CACHE);
}

self.addEventListener("fetch",event=>{
  const request=event.request;
  if(request.method!=="GET")return;
  const url=new URL(request.url);

  // Guide movies are streamed only: never read or write the offline caches.
  if(request.destination==="video"||/\.(?:mp4|webm)$/i.test(url.pathname)){
    event.respondWith(fetch(request,{cache:"no-store"}));
    return;
  }
  if(isAudioUrl(url,request)){
    if(audioViaWorker(request.url))event.respondWith(audioFetch(request));
    return;
  }
  if(request.mode==="navigate"||request.destination==="document"){
    event.respondWith(shellFirstDocument(request,event));
    return;
  }
  if(url.origin===self.location.origin&&/^\/(data\/qcf-v4|fonts\/qcf-v4|fonts\/qcf4|fonts\/qul)\//.test(url.pathname)){
    event.respondWith(cacheFirst(request,QURAN_CACHE));
    return;
  }
  /* القارئ السابق (QCF4 من jsdelivr) يبقى صالحًا من حزمته المحفوظة حتى يحلّ محلّه الجديد. */
  if(url.href.startsWith(QCF_BASE)){
    event.respondWith(cacheFirst(request,RETIRED_QURAN_CACHE));
    return;
  }
  if(isAudioSupportUrl(url)){
    event.respondWith(audioSupportFetch(request));
    return;
  }
  /* تصحيحات التقويم الهجري: من الشبكة دائمًا، والصفحة تحفظ آخر نسخة بنفسها. */
  if(url.origin===self.location.origin&&/\/data\/hijri-adjustments\.json$/.test(url.pathname))return;
  if(url.origin===self.location.origin&&/\/data\/(?:tafsir\/al-wajeez|quran-uthmani)\//.test(url.pathname)){
    event.respondWith(cacheFirst(request,TAFSIR_CACHE));
    return;
  }
  if(url.origin===self.location.origin){
    event.respondWith(cacheFirst(request,RUNTIME_CACHE));
    return;
  }
  if(/mp3quran\.net|tarteel\.ai|jsdelivr\.net/.test(url.hostname)){
    event.respondWith(cacheFirst(request,RUNTIME_CACHE));
  }
});

async function packState(){
  const [quran,tafsir]=await Promise.all([caches.open(QURAN_CACHE),caches.open(TAFSIR_CACHE)]);
  const [qm,tm]=await Promise.all([quran.match(requestFor(QURAN_MARKER)),tafsir.match(requestFor(TAFSIR_MARKER))]);
  const quranReady=!!qm&&await allPresent(quran,QURAN_REQUIRED);
  const tafsirReady=!!tm&&await allPresent(tafsir,TAFSIR_REQUIRED);
  if(!quranReady&&qm)await quran.delete(requestFor(QURAN_MARKER));
  if(!tafsirReady&&tm)await tafsir.delete(requestFor(TAFSIR_MARKER));
  return {quranReady,tafsirReady,ready:quranReady&&tafsirReady};
}

let libraryPromise=null;
async function missingUrls(cache,urls){
  const missing=[];
  for(let i=0;i<urls.length;i+=32){
    const batch=urls.slice(i,i+32);
    const hits=await Promise.all(batch.map(url=>cache.match(requestFor(url))));
    batch.forEach((url,index)=>{if(!hits[index])missing.push(url)});
  }
  return missing;
}
/* ستة عشر طلبًا متوازيًا بلا انتظار بين الدفعات: كل طلب ينتهي يبدأ مكانه التالي، فلا يعطّل
   ملف بطيء غيره. والتقدم يُرسل كل ربع ثانية على الأكثر. */
async function cacheSet(cache,urls,kind,offset,total){
  let done=0,failed=0,next=0,lastNotify=0;
  const report=async(force=false)=>{
    const now=Date.now();
    if(!force&&now-lastNotify<250)return;
    lastNotify=now;
    await notifyAll({type:"OFFLINE_LIBRARY_PROGRESS",kind,done:offset+done,total});
  };
  const worker=async()=>{
    while(next<urls.length){
      const url=urls[next++];
      if(await putOne(cache,url))done++;else failed++;
      await report();
    }
  };
  await Promise.all(Array.from({length:Math.min(16,urls.length)},worker));
  await report(true);
  return {cache,failed};
}
async function ensureOfflineLibrary(){
  if(libraryPromise)return libraryPromise;
  libraryPromise=(async()=>{
    const initial=await packState();
    if(initial.ready){
      await notifyAll({type:"OFFLINE_LIBRARY_READY",quran:true,tafsir:true});
      return initial;
    }
    const [quran,tafsir]=await Promise.all([caches.open(QURAN_CACHE),caches.open(TAFSIR_CACHE)]);
    const [missingQuran,missingTafsir]=await Promise.all([
      initial.quranReady?[]:missingUrls(quran,QURAN_REQUIRED),
      initial.tafsirReady?[]:missingUrls(tafsir,TAFSIR_REQUIRED)
    ]);
    const total=missingQuran.length+missingTafsir.length;
    /* fresh: حزمة المصحف غائبة كلها، فهذا تنزيل من الصفر لا استكمال (للإحصاءات). */
    const fresh=missingQuran.length===QURAN_REQUIRED.length;
    if(total)await notifyAll({type:"OFFLINE_LIBRARY_PROGRESS",kind:"library",done:0,total,fresh});
    let offset=0,failed=0;
    if(!initial.quranReady){
      const result=await cacheSet(quran,missingQuran,"quran",offset,total);
      failed+=result.failed;offset+=missingQuran.length-result.failed;
      if(result.failed===0&&await allPresent(result.cache,QURAN_REQUIRED))await markReady(result.cache,QURAN_MARKER,QURAN_LABEL);
    }
    if(!initial.tafsirReady){
      const result=await cacheSet(tafsir,missingTafsir,"tafsir",offset,total);
      failed+=result.failed;offset+=missingTafsir.length-result.failed;
      if(result.failed===0&&await allPresent(result.cache,TAFSIR_REQUIRED))await markReady(result.cache,TAFSIR_MARKER,"tafsir-alwajeez-v1");
    }
    const final=await packState();
    if(final.quranReady)await dropRetiredQuranPack();
    if(final.ready)await notifyAll({type:"OFFLINE_LIBRARY_READY",quran:true,tafsir:true});
    else await notifyAll({type:"OFFLINE_LIBRARY_INCOMPLETE",...final,failed});
    return final;
  })().finally(()=>{libraryPromise=null});
  return libraryPromise;
}
/* حزمة QCF4 القديمة لا تُحذف إلا بعد اكتمال حزمة المصحف الجديدة، فلا يبقى جهاز بلا مصحف دون اتصال. */
async function dropRetiredQuranPack(){
  if((await caches.keys()).includes(RETIRED_QURAN_CACHE))await caches.delete(RETIRED_QURAN_CACHE);
}
async function checkOfflineLibrary(){
  const state=await packState();
  await notifyAll(state.ready
    ?{type:"OFFLINE_LIBRARY_READY",quran:true,tafsir:true}
    :{type:"OFFLINE_LIBRARY_INCOMPLETE",...state,failed:0});
  return state;
}

/* ---------- حزم «التنزيل للقراءة دون اتصال» (data/offline-packs.json) ----------
   لا ينزل شيء إلا حين يطلبه المستخدم من صفحة التنزيل في القارئ. لكل حزمة مخزن zad-pack-<id>،
   وعلامتها في zad-pack-meta: نسختها وبصمة كل ملف، ليُنزَّل بعد التحديث ما تغيّر وحده.
   ما سبق تنزيله في مخزن آخر (المصحف والوجيز القديمان، أو ما حُفظ أثناء التصفح) يُنسخ إلى مخزن
   الحزمة ولا يُعاد تنزيله. والقراءة تبحث في كل المخازن (cacheFirst)، فلا تتغير طرق الجلب. */
const PACK_META_CACHE="zad-pack-meta";
const PACKS_URL="./data/offline-packs.json";
const PACK_CACHE_PREFIX="zad-pack-";
const packCacheName=id=>PACK_CACHE_PREFIX+id;
const packMarker=id=>"./__zad_pack_"+id+"__";
async function packsManifest(){
  const meta=await caches.open(PACK_META_CACHE);
  try{
    const response=await fetch(requestFor(PACKS_URL),{cache:"no-store"});
    if(response.ok){await meta.put(requestFor(PACKS_URL),response.clone());return await response.json()}
  }catch(_){}
  const saved=await meta.match(requestFor(PACKS_URL));
  return saved?saved.json():null;
}
async function packMarkerOf(id){
  const hit=await (await caches.open(PACK_META_CACHE)).match(requestFor(packMarker(id)));
  try{return hit?await hit.json():null}catch(_){return null}
}
/* مخازن الحزمة نفسها: ما نزّله المستخدم منها. والأساس يشمل مخزني المصحف والوجيز القديمين.
   ما حُفظ أثناء التصفح (مخزن العمل) لا يُعدّ تنزيلًا، فلا تظهر الحزمة «منزّلة جزئيًا» لأن المستخدم قرأ صفحة. */
async function packOwnCaches(id){
  const list=[await caches.open(packCacheName(id))];
  /* مخزنا المصحف والوجيز القديمان يُعدّان فقط إن اكتمل تنزيلهما سابقًا (علامتهما)؛ فما يُحفظ فيهما
     أثناء القراءة لا يجعل الأساس «منزّلًا جزئيًا». */
  if(id==="base"){
    const [q,t]=await Promise.all([caches.open(QURAN_CACHE),caches.open(TAFSIR_CACHE)]);
    if(await q.match(requestFor(QURAN_MARKER)))list.push(q);
    if(await t.match(requestFor(TAFSIR_MARKER)))list.push(t);
  }
  return list;
}
async function inPack(own,url){
  for(const c of own){const hit=await c.match(requestFor(url));if(hit)return hit}
  return null;
}
async function packsStatus(){
  const M=await packsManifest();
  if(!M)return null;
  const packs={};
  for(const p of M.packs){
    const marker=await packMarkerOf(p.id),own=await packOwnCaches(p.id);
    let have=0,haveBytes=0;
    for(let i=0;i<p.files.length;i+=64){
      const batch=p.files.slice(i,i+64),hits=await Promise.all(batch.map(f=>inPack(own,f[0])));
      batch.forEach((f,k)=>{if(hits[k]){have++;haveBytes+=f[2]}});
    }
    const complete=have===p.files.length;
    const state=complete?(marker&&marker.version!==p.version?"update":"ready"):(have?"partial":"none");
    packs[p.id]={state,title:p.title,items:p.items,optional:p.optional,bytes:p.bytes,disk:p.disk||p.bytes,haveBytes,count:p.files.length,have,chosen:!!marker};
  }
  return {packs,pending:packsJob?null:await packsPending()};
}
/* تنزيل لم يكتمل: أوقفه المستخدم (reason:"user")، أو انقطع الاتصال ("offline")، أو أُغلق التطبيق
   في أثنائه (لا سبب). يُحفظ ليظهر في الصفحة متوقفًا مع زر «إكمال»، ويكمل وحده حين يعود الاتصال
   إلا ما أوقفه المستخدم بنفسه. */
const PACKS_PENDING="./__zad_packs_pending__";
async function packsPending(){
  const hit=await (await caches.open(PACK_META_CACHE)).match(requestFor(PACKS_PENDING));
  try{return hit?await hit.json():null}catch(_){return null}
}
async function setPacksPending(v){
  const meta=await caches.open(PACK_META_CACHE);
  if(v)await meta.put(requestFor(PACKS_PENDING),new Response(JSON.stringify(v),{headers:{"content-type":"application/json"}}));
  else await meta.delete(requestFor(PACKS_PENDING));
}
async function notifyPacksStatus({refresh=false}={}){
  const status=await packsStatus();
  if(!status)return null;
  await notifyAll({type:"PACKS_STATUS",...status});
  /* ما نزّله المستخدم يبقى مطابقًا للتطبيق: بعد تحديث يغيّر ملفاته يُنزَّل ما تغيّر وحده. */
  if(refresh&&!packsJob&&status.pending&&status.pending.reason!=="user"&&self.navigator.onLine){
    await downloadPacks(status.pending.ids);
    return status;
  }
  if(refresh){
    const ids=[];
    for(const [id,st] of Object.entries(status.packs))if(st.state!=="ready"&&await packMarkerOf(id))ids.push(id);
    if(ids.length)await downloadPacks(ids);
  }
  return status;
}
let packsJob=null,packsCtl=null;
/* إيقاف مؤقت: تُلغى الطلبات الجارية، ويبقى ما نزل. الإكمال تنزيل جديد لما نقص فقط. */
async function pausePacks(reason="user"){
  if(packsCtl&&!packsCtl.paused){packsCtl.paused=reason;packsCtl.abort.abort();return}
  const pending=await packsPending();
  if(pending){await setPacksPending({...pending,reason});await notifyPacksStatus()}
}
async function downloadPacks(ids){
  if(packsJob)return packsJob;
  const ctl=packsCtl={paused:null,abort:new AbortController()};
  packsJob=(async()=>{
    const M=await packsManifest();
    if(!M){await notifyAll({type:"PACKS_DONE",ok:false,failed:1});return}
    const chosen=M.packs.filter(p=>ids.includes(p.id));
    /* ما يُنزَّل: الغائب من كل المخازن، أو ما تغيّرت بصمته منذ آخر تنزيل للحزمة. */
    const jobs=[];
    for(const p of chosen){
      const marker=await packMarkerOf(p.id),cache=await caches.open(packCacheName(p.id));
      for(const f of p.files){
        const own=await cache.match(requestFor(f[0]));
        const stale=marker&&marker.files&&marker.files[f[0]]&&marker.files[f[0]]!==f[1];
        if(own&&!stale)continue;
        const elsewhere=!stale&&await caches.match(requestFor(f[0]));
        if(elsewhere){await cache.put(requestFor(f[0]),await packedResponse(f[0],elsewhere.clone()));continue}
        jobs.push({pack:p.id,cache,url:f[0],bytes:f[2],refresh:!!stale});
      }
    }
    /* التقدم على الحزم كلها، فيكمل الشريط بعد الإيقاف من حيث وقف. */
    const total=chosen.reduce((n,p)=>n+p.bytes,0)||1;
    let done=Math.max(0,total-jobs.reduce((n,j)=>n+j.bytes,0)),failed=0,next=0,last=0;
    await setPacksPending({ids,reason:null,done,total});
    const report=async(force=false)=>{const now=Date.now();if(!force&&now-last<250)return;last=now;await notifyAll({type:"PACKS_PROGRESS",done,total,ids})};
    await report(true);
    const worker=async()=>{
      while(next<jobs.length&&!ctl.paused){
        const j=jobs[next++];
        const r=await putPackFile(j.cache,j.url,ctl.abort.signal);
        if(r===true)done+=j.bytes;
        else if(r==="offline"){if(!ctl.paused){ctl.paused="offline";ctl.abort.abort()}}
        else if(r!=="paused")failed++;
        await report();
      }
    };
    await Promise.all(Array.from({length:Math.min(16,jobs.length)},worker));
    if(ctl.paused){
      await setPacksPending({ids,reason:ctl.paused,done,total});
      await notifyAll({type:"PACKS_DONE",ok:false,paused:ctl.paused,done,total,ids});
      return;
    }
    await report(true);
    const meta=await caches.open(PACK_META_CACHE);
    for(const p of chosen){
      const cache=await caches.open(packCacheName(p.id));
      const want=new Set(p.files.map(f=>absoluteUrl(f[0])));
      for(const req of await cache.keys())if(!want.has(req.url))await cache.delete(req);   // ملفات نسخة سابقة
      if(await allPresent(cache,p.files.map(f=>f[0]))){
        await meta.put(requestFor(packMarker(p.id)),new Response(JSON.stringify({version:p.version,files:Object.fromEntries(p.files.map(f=>[f[0],f[1]]))}),{headers:{"content-type":"application/json"}}));
      }
    }
    if(failed===0)await setPacksPending(null);
    else await setPacksPending({ids,reason:"user",done,total});   // ملفات فشلت بعد المحاولات: يكملها المستخدم
    await notifyAll({type:"PACKS_DONE",ok:failed===0,failed,ids});
    packsJob=null;
    await notifyPacksStatus();
  })().finally(()=>{packsJob=null;if(packsCtl===ctl)packsCtl=null});
  return packsJob;
}
/* ملف الحزمة يُجلب من الشبكة مباشرة ولا يُحفظ في ذاكرة المتصفح العامة (no-store)، فلا يبقى له
   نسخة ثانية خارج مخزن الحزمة: لا تتضاعف المساحة، ولا يبقى شيء بعد الحذف. */
/* لكل ملف مهلة (الشبكة البطيئة جدًا قد تعلّق طلبًا)، وثلاث محاولات. والنتيجة: true، أو "paused"
   (أوقفه المستخدم)، أو "offline" (انقطع الاتصال: يتوقف التنزيل كله مؤقتًا)، أو false (فشل). */
const PACK_FILE_TIMEOUT=45000;
async function putPackFile(cache,url,signal){
  for(let attempt=0;attempt<3;attempt++){
    if(signal&&signal.aborted)return "paused";
    const ctl=new AbortController(),stop=()=>ctl.abort();
    const timer=setTimeout(stop,PACK_FILE_TIMEOUT);
    signal&&signal.addEventListener("abort",stop,{once:true});
    try{
      const response=await fetch(new Request(absoluteUrl(url),{credentials:"same-origin",cache:"no-store",signal:ctl.signal}));
      if(cacheable(response)){
        await cache.put(requestFor(url),await packedResponse(url,response));
        return true;
      }
      if(response.status===404)return false;
    }catch(_){
      if(signal&&signal.aborted)return "paused";
      if(!self.navigator.onLine)return "offline";
    }finally{clearTimeout(timer);signal&&signal.removeEventListener("abort",stop)}
    await new Promise(r=>setTimeout(r,attempt?5000:1500));
  }
  return self.navigator.onLine?false:"offline";
}
/* حذف حزمة: مخزنها وعلامتها. والأساس يحذف معه مخزني المصحف والوجيز القديمين، فلا يبقى منه شيء. */
async function deletePacks(ids){
  if(packsCtl){await pausePacks("user");await packsJob?.catch(()=>{})}
  const pending=await packsPending();
  if(pending&&pending.ids.some(id=>ids.includes(id)))await setPacksPending(null);
  const meta=await caches.open(PACK_META_CACHE),M=await packsManifest();
  const runtime=await caches.open(RUNTIME_CACHE);
  for(const id of ids){
    await caches.delete(packCacheName(id));
    await meta.delete(requestFor(packMarker(id)));
    if(id==="base"){await caches.delete(QURAN_CACHE);await caches.delete(TAFSIR_CACHE);await caches.delete(RETIRED_QURAN_CACHE)}
    /* ونسخها المحفوظة أثناء التصفح أيضًا، فيعود ما حُذف كما لو لم ينزل قط. */
    const p=M&&M.packs.find(x=>x.id===id);
    if(p)for(const f of p.files)await runtime.delete(requestFor(f[0]));
  }
  await notifyPacksStatus();
}

let audioPackPromise=null;
function cleanAudioResources(resources){
  const out=[],seen=new Set();
  for(const item of Array.isArray(resources)?resources:[]){
    const url=String(typeof item==="string"?item:item?.url||"");
    const kind=typeof item==="object"&&item?.kind==="support"?"support":"audio";
    if(!/^https:\/\//i.test(url)||seen.has(url))continue;
    seen.add(url);out.push({url,kind});
  }
  return out;
}
async function fetchExplicitAudioResource(item){
  if(item.kind==="support"){
    const req=new Request(item.url,{method:"GET",mode:"cors",credentials:"omit",redirect:"follow"});
    const response=await fetch(req);
    if(!cacheable(response))throw new Error("support response");
    return {req,response};
  }
  try{
    const req=new Request(item.url,{method:"GET",mode:"cors",credentials:"omit",redirect:"follow"});
    const response=await fetch(req);
    if(cacheable(response))return {req,response};
  }catch(_){ }
  const req=new Request(item.url,{method:"GET",mode:"no-cors",credentials:"omit",redirect:"follow"});
  const response=await fetch(req);
  if(!cacheable(response))throw new Error("audio response");
  return {req,response};
}
async function cacheAudioResources(resources,tag=""){
  const clean=cleanAudioResources(resources);
  if(!clean.length)return {done:0,failed:0};
  if(audioPackPromise)return audioPackPromise;
  audioPackPromise=(async()=>{
    const cache=await caches.open(AUDIO_CACHE);let done=0,failed=0;
    for(const item of clean){
      try{
        const hit=await cache.match(item.url,{ignoreVary:true});
        if(!hit){
          const {req,response}=await fetchExplicitAudioResource(item);
          await cache.put(req,response.clone());
        }
        cachedAudio?.add(item.url);
      }catch(_){failed++}
      done++;
      await notifyAll({type:"AUDIO_OFFLINE_PROGRESS",tag,done,total:clean.length,failed});
    }
    await notifyAll({type:"AUDIO_OFFLINE_DONE",tag,done,total:clean.length,failed});
    return {done,failed};
  })().finally(()=>{audioPackPromise=null});
  return audioPackPromise;
}

self.addEventListener("message",event=>{
  const data=event.data||{};
  if(data.type==="ENSURE_OFFLINE_SHELL")event.waitUntil(ensureOfflineShell());
  if(data.type==="CHECK_OFFLINE_LIBRARY"||data.type==="CHECK_QURAN_OFFLINE")event.waitUntil(checkOfflineLibrary());
  if(data.type==="ENSURE_OFFLINE_LIBRARY"||data.type==="CACHE_QURAN_OFFLINE")event.waitUntil(ensureOfflineLibrary());
  if(data.type==="PACKS_STATUS")event.waitUntil(notifyPacksStatus({refresh:!!data.refresh}));
  if(data.type==="PACKS_DOWNLOAD")event.waitUntil(downloadPacks((data.ids||[]).map(String)));
  if(data.type==="PACKS_DELETE")event.waitUntil(deletePacks((data.ids||[]).map(String)));
  if(data.type==="PACKS_PAUSE")event.waitUntil(pausePacks("user"));
  if(data.type==="CACHE_AUDIO_PACKAGE")event.waitUntil(cacheAudioResources(data.resources,data.tag));
  if(data.type==="CACHE_AUDIO_URLS")event.waitUntil(cacheAudioResources((data.urls||[]).map(url=>({url,kind:"audio"})),data.tag));
});



/* إشعارات التطبيق (src/shared/push.mjs وsupabase/functions/_shared/push.ts): الخادم يرسل
   {title,body,url,tag} مشفّرًا لهذا الجهاز. tag واحد لكل ختمة، فيحلّ التذكير الأحدث محل الأقدم.
   الضغط على الإشعار يعيد نافذة التطبيق المفتوحة إلى الرابط، أو يفتح نافذة جديدة. */
self.addEventListener("push",event=>{
  let data={};
  try{ data=event.data?event.data.json():{}; }catch(_){ data={body:event.data?event.data.text():""}; }
  const title=typeof data.title==="string"&&data.title?data.title:"زاد الخير";
  event.waitUntil(self.registration.showNotification(title,{
    body:typeof data.body==="string"?data.body:"",
    tag:typeof data.tag==="string"&&data.tag?data.tag:undefined,
    renotify:!!data.tag,
    icon:"./icons/icon-192.png",
    /* أيقونة الزاوية: شكل بلون واحد على خلفية شفافة، وإلا رسمها أندرويد مربعًا مصمتًا. */
    badge:"./icons/badge-96.png",
    lang:"ar",dir:"rtl",
    data:{url:typeof data.url==="string"?data.url:"./"}
  }));
});
self.addEventListener("notificationclick",event=>{
  event.notification.close();
  let target;
  try{ target=new URL((event.notification.data&&event.notification.data.url)||"./",self.registration.scope); }
  catch(_){ target=new URL("./",self.registration.scope); }
  if(target.origin!==self.location.origin) target=new URL("./",self.registration.scope);
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:"window",includeUncontrolled:true});
    const open=windows.find(w=>new URL(w.url).origin===target.origin);
    if(open){
      await open.focus();
      /* الصفحة الرئيسية مفتوحة وإشعار من «الإشعارات»: تفتحه في مكانه دون إعادة تحميل (inbox.mjs). */
      const inbox=target.searchParams.get("inbox");
      if(inbox&&new URL(open.url).pathname===target.pathname){ open.postMessage({type:"zad:open-inbox",id:inbox}); return; }
      if(open.url!==target.href&&"navigate" in open) await open.navigate(target.href).catch(()=>{});
      return;
    }
    await self.clients.openWindow(target.href);
  })());
});
