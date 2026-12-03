const fs=require("node:fs");
const path=require("node:path");

const root=path.resolve(__dirname,"..");
const site="https://zad-alkhair.net";
const {indexPath,shareOrigin,readSurahPath,listenSurahPath}=require("./quran-routes.cjs");
const esc=value=>String(value).replace(/[&<>\"]/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[ch]));
const json=value=>JSON.stringify(value).replace(/</g,"\\u003c");
const arNum=value=>String(value).replace(/\d/g,d=>"٠١٢٣٤٥٦٧٨٩"[d]);

const {reciters,surahs,juz}=require("../src/discovery/catalog.json");
const reciterName=({display})=>display.replace(/^فضيلة الشيخ\s+/,"");
reciters.sort((a,b)=>reciterName(a).localeCompare(reciterName(b),"ar"));
const reciterDescription=reciters.map(r=>r.display).join("، و");
const check=process.argv.includes("--check");
// Guide assets are versioned by content: editing any of them changes the URL, so
// browsers and the service worker can never keep a stale copy next to new pages.
const assetVersion=require("node:crypto").createHash("sha256")
  .update(["seo-pages.css","seo-pages.js","seo-install.js"].map(f=>fs.readFileSync(path.join(root,f),"utf8")).join("\0"))
  .digest("hex").slice(0,10);
const changed=new Set();
function write(relative,content){
  const file=path.join(root,relative);
  if(fs.existsSync(file)&&fs.readFileSync(file,"utf8")===content)return;
  changed.add(relative);
  if(check)return;
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,content);
}

function head({title,description,shareDescription=description,canonical,image="/social/zad-alkhair-share-v2.jpg",type="website",jsonLd,extra="",socialOrigin=site}){
  const url=`${site}${canonical}`,imageUrl=`${socialOrigin}${image}`;
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#F5F0E4">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1">
<link rel="canonical" href="${url}">
<link rel="icon" href="/icons/zad-mark.svg" type="image/svg+xml">
<link rel="manifest" href="/manifest.json">
<script src="/seo-pages.js?v=${assetVersion}"></script>
<link rel="stylesheet" href="/seo-pages.css?v=${assetVersion}">
<script src="/seo-install.js?v=${assetVersion}" defer></script>
<meta property="og:type" content="${type}">
<meta property="og:locale" content="ar_AR">
<meta property="og:site_name" content="زاد الخير">
<meta property="og:url" content="${socialOrigin}${canonical}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(shareDescription)}">
<meta property="og:image" content="${imageUrl}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="675">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(shareDescription)}">
<meta name="twitter:image" content="${imageUrl}">
${extra}${jsonLd?`<script type="application/ld+json">${json(jsonLd)}</script>\n`:""}</head>`;
}
const brandLink=`<a class="guide-home" href="/" aria-label="الصفحة الرئيسية لزاد الخير"><img class="mark" src="/icons/zad-mark-reverse.svg" alt=""><div><div class="brand">زاد الخير</div><div class="motto">كلامُ الباري يجمعُنا</div></div></a>`;
const themeButton=`<button class="guide-theme" id="guideTheme" type="button" aria-label="تفعيل الوضع الليلي" aria-pressed="false" hidden></button>`;
const navIcon=path=>`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
const installIcon=navIcon('<path d="M12 3v11m-4-4 4 4 4-4M5 17v3h14v-3"/>');
// The menu stays hidden until seo-pages.js confirms the app is not already installed.
const installMenu=`<div class="install-menu" id="installMenu" hidden><button class="guide-install" id="guideInstall" type="button" aria-label="حمّل التطبيق" aria-haspopup="dialog" aria-expanded="false" aria-controls="installPanel">${installIcon}<span>حمّل التطبيق</span></button><div class="install-panel" id="installPanel" role="dialog" aria-label="تثبيت زاد الخير" tabindex="-1" hidden><div class="ip-head"><strong>أضف زاد الخير إلى جهازك</strong><button class="ip-close" type="button" aria-label="إغلاق">${navIcon('<path d="M6 6l12 12M18 6 6 18"/>')}</button></div><div class="ip-body"></div></div></div>`;
// قائمة «المزيد» كالتي في الرئيسية، بجانب زر الوضع؛ seo-install.js يفتحها ويغلقها ويشارك رابط التثبيت.
const guideMenuItem=(href,label,path)=>`<a href="${href}" role="menuitem">${navIcon(path)}<span>${label}</span></a>`;
const guideMenu=`<div class="guide-menu-wrap"><button class="guide-menu-btn" id="guideMenuBtn" type="button" aria-label="المزيد" aria-haspopup="menu" aria-expanded="false" aria-controls="guideMenu">${navIcon('<path d="M4 7h16M4 12h16M10 17h10"/>')}</button><div class="guide-menu" id="guideMenu" role="menu" aria-label="المزيد" hidden><div class="guide-menu-label">دليل زاد الخير</div>${
  guideMenuItem(indexPath,"الفهرس والقراء",'<path d="M12 6v15M3 4c4-1 6 0 9 2 3-2 5-3 9-2v15c-4-1-6 0-9 2-3-2-5-3-9-2Z"/>')}${
  guideMenuItem("/khatmahs/","كيف تعمل الختمات؟",'<circle cx="9" cy="8" r="3"/><path d="M3 21v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 5"/>')}${
  guideMenuItem("/about/","عن التطبيق",'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.01"/>')}<div class="guide-menu-sep" role="separator"></div>${
  guideMenuItem("/?help","تعليمات",'<circle cx="12" cy="12" r="9"/><path d="M9.4 9.3a2.7 2.7 0 0 1 5.2 1c0 1.9-2.6 2.2-2.6 3.9M12 17.3h.01"/>')}${
  guideMenuItem("mailto:support@zad-alkhair.net","تواصل معنا",'<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7 8 6 8-6"/>')}<button type="button" role="menuitem" data-share-app>${navIcon('<path d="M12 15V3m-4 4 4-4 4 4M6 11H5v10h14V11h-1"/>')}<span>شارك التطبيق</span></button></div></div>`;
const siteHead=`<header class="site-head">${brandLink}<div class="head-tools">${installMenu}${themeButton}${guideMenu}</div></header>`;
// /install/ shows the guide inline, so its header carries the theme control and the menu only.
const installSiteHead=`<header class="site-head">${brandLink}<div class="head-tools">${themeButton}${guideMenu}</div></header>`;
// The same three guide links as the «دليل زاد الخير» menu on the home screen; the brand link above leads home.
const footerLinks=[
[indexPath,"الفهرس والقراء",'<path d="M12 6v15M3 4c4-1 6 0 9 2 3-2 5-3 9-2v15c-4-1-6 0-9 2-3-2-5-3-9-2Z"/>'],
["/khatmahs/","كيف تعمل الختمات",'<circle cx="9" cy="8" r="3"/><path d="M3 21v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 5"/>'],
["/about/","عن التطبيق",'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.01"/>']
].map(([href,label,path])=>`<a href="${href}">${navIcon(path)}<span>${label}</span></a>`).join("");
// seo-install.js hides the install link once the app is installed. /install/ itself omits it.
const footerInstallLink=`<a class="footer-install-link" href="/install/" data-install-link>${installIcon}<span>تثبيت التطبيق</span></a>`;
const footerHtml=withInstall=>`<footer class="discovery-footer"><nav class="footer-links" aria-label="روابط زاد الخير">${footerLinks}${withInstall?footerInstallLink:""}</nav><p class="footer-motto">كلامُ الباري يجمعُنا</p></footer>`;
const footer=footerHtml(true);
const installFooter=footerHtml(false);
function crumbs(items){return `<nav class="breadcrumbs" aria-label="مسار الصفحة">${items.map((x,i)=>i===items.length-1?`<b>${esc(x[0])}</b>`:`<a href="${x[1]}">${esc(x[0])}</a><span>‹</span>`).join("")}</nav>`}

function juzPage(j){
  const title=`${j.title} من القرآن — قراءة واستماع | زاد الخير`,canonical=`/juz/${j.n}/`,image=`/social/juz/juz-${String(j.n).padStart(2,"0")}-v2.jpg`;
  const readerUrl=`/quran-read/?juz=${j.n}`;
  const description=j.desc.replace(/\.$/,"")+"، مع التفسير الوجيز والاستماع إلى تلاوات القراء.";
  const graph={"@context":"https://schema.org","@graph":[{"@type":"WebPage",name:title,url:`${site}${canonical}`,description,inLanguage:"ar",isPartOf:{"@id":`${site}/#website`}},{"@type":"BreadcrumbList",itemListElement:[{"@type":"ListItem",position:1,name:"زاد الخير",item:`${site}/`},{"@type":"ListItem",position:2,name:"الفهرس والقراء",item:`${site}${indexPath}`},{"@type":"ListItem",position:3,name:j.title,item:`${site}${canonical}`}]}]};
  return `${head({title,description,canonical,image,jsonLd:graph})}<body>${siteHead}${crumbs([["زاد الخير","/"],["الفهرس والقراء",indexPath],[j.title]])}<main><div class="eyebrow">الجزء رقم ${j.n} من 30</div><h1>${esc(j.title)} من القرآن العظيم</h1><p class="lead">${esc(j.desc)}</p><p>اقرأ الجزء في مصحف زاد الخير، واستعن بالتفسير الوجيز للدكتور وهبة الزحيلي، أو استمع إلى التلاوة بصوت القارئ الذي تختاره.</p><div class="actions"><a class="btn primary" id="openReader" href="${readerUrl}">قراءة ${esc(j.title)}</a><a class="btn secondary" href="${indexPath}#ajzaa">فهرس الأجزاء</a></div><h2>القراءة والاستماع دون اتصال</h2><p>يتيح زاد الخير تجهيز القرآن والتفسير للاستخدام دون إنترنت، وتنزيل تلاوات السور المطلوبة بصورة منفصلة.</p></main>${footer}<script>(()=>{const p=new URLSearchParams(location.search);if(!["code","open"].some(k=>p.has(k)))return;const u=new URL("${readerUrl}",location.href);if(p.get("code"))u.searchParams.set("code",p.get("code"));location.replace(u.href)})()</script></body></html>`;
}
function quranPage(surahs,juz){
  const title="القرآن العظيم | قراءة، تفسير واستماع | زاد الخير",canonical=indexPath;
  const description=`اقرأ القرآن العظيم مع التفسير الوجيز للدكتور وهبة الزحيلي، واستمع إلى التلاوات العطرة للقراء الأفاضل: ${reciterDescription}.`;
  const schema={"@context":"https://schema.org","@type":"CollectionPage",name:"القرآن العظيم في زاد الخير",url:`${site}${canonical}`,description,inLanguage:"ar",isPartOf:{"@id":`${site}/#website`}};
  const reciterCards=reciters.map(r=>`<a class="card link reciter-card" href="/quran/reciters/${r.slug}/"><strong>${esc(r.display)}</strong><small${r.surahOnly?' class="surah-only"':""}>${r.surahOnly?"الاستماع إلى السور كاملة":"القراءة ومتابعة الآيات"}</small></a>`).join("");
  const surahLinks=surahs.map(s=>`<a class="item" href="${readSurahPath(s.n)}"><span>سورة ${esc(s.name)}</span><small>آياتها: ${arNum(s.verses)}</small></a>`).join("");
  const juzLinks=juz.map(j=>`<a class="item" href="/juz/${j.n}/">${esc(j.title)}</a>`).join("");
  const shareDescription="اقرأ القرآن العظيم واستمع إليه بصوت نخبة من القراء، مع التفسير الوجيز للدكتور الزحيلي.";
  return `${head({title,description,shareDescription,canonical,image:"/social/zad-alkhair-reader-share-v2.jpg",jsonLd:schema,socialOrigin:shareOrigin})}<body>${siteHead}${crumbs([["زاد الخير","/"],["الفهرس والقراء"]])}<main><h1>القرآن العظيم في زاد الخير</h1><p class="lead">اقرأ القرآن العظيم في مصحف المدينة، مع التفسير الوجيز للدكتور وهبة الزحيلي، وإمكانية الاستماع إلى تلاوات نخبة من القراء.</p><div class="actions"><a class="btn primary" href="/quran-read/">افتح المصحف الشريف</a><a class="btn secondary" href="/quran-listen/">مشغّل التلاوة</a><a class="btn secondary" href="/quran/player-guide/">دليل مشغّل التلاوة</a></div><h2>الاستماع إلى القرآن بصوت القراء:</h2><div class="reciter-grid">${reciterCards}</div><h2 id="surahs">سور القرآن الكريم</h2><p>اختر سورة لقراءتها، أو الاستماع إليها، أو معرفة تفسير آياتها.</p><nav class="link-grid surah-grid" aria-label="فهرس سور القرآن">${surahLinks}</nav><h2 id="ajzaa">أجزاء القرآن الكريم</h2><nav class="link-grid" aria-label="فهرس أجزاء القرآن">${juzLinks}</nav><h2>القراءة والاستماع دون اتصال</h2><p>يمكن تنزيل القرآن الكريم والتفسير كاملين للقراءة دون اتصال، كما يمكن تنزيل التلاوات التي تختارها سورةً سورةً للاستماع إليها لاحقًا.</p></main>${footer}</body></html>`;
}
function reciterPage(r,surahs){
  const title=`القرآن الكريم بصوت ${r.display} — استماع وقراءة | زاد الخير`,canonical=`/quran/reciters/${r.slug}/`;
  const description=r.surahOnly?`استمع إلى سور القرآن الكريم كاملة بصوت ${r.display} في زاد الخير. متابعة الآيات وتحديد الأجزاء غير متاحين بهذا الصوت.`:`اختر سورة من القرآن الكريم للاستماع إليها بصوت ${r.display} وقراءتها مع التفسير الوجيز في زاد الخير.`;
  const schema={"@context":"https://schema.org","@type":"CollectionPage",name:`القرآن الكريم بصوت ${r.display}`,url:`${site}${canonical}`,description,inLanguage:"ar",isPartOf:{"@id":`${site}/#website`}};
  const links=surahs.map(s=>`<a class="item" href="${listenSurahPath(s.n,r.id)}" aria-label="سورة ${esc(s.name)} بصوت ${esc(r.display)}">سورة ${esc(s.name)}</a>`).join("");
  return `${head({title,description,canonical,image:"/social/zad-alkhair-reader-share.jpg",jsonLd:schema})}<body>${siteHead}${crumbs([["زاد الخير","/"],["الفهرس والقراء",indexPath],[r.display]])}<main><div class="eyebrow">تلاوات القرآن الكريم</div><h1>القرآن الكريم بصوت ${esc(r.display)}</h1><p class="note">اختر سورة من القائمة، لتسمعها بصوت ${esc(r.display)} وتقرأها في ذات الوقت.</p>${r.surahOnly?'<p class="note">هذا القارئ متاح للاستماع إلى السور كاملة، مع قائمة التشغيل والتكرار والمؤقت والتنزيل. متابعة الآيات وتحديد الأجزاء غير متاحين بهذا الصوت.</p>':""}<nav class="link-grid" aria-label="سور القرآن بصوت ${esc(r.display)}">${links}</nav><div class="actions"><a class="btn secondary" href="${indexPath}">العودة إلى فهرس القرآن</a></div></main>${footer}</body></html>`;
}

for(const j of juz)write(`juz/${j.n}/index.html`,juzPage(j));
write(`${indexPath.slice(1)}index.html`,quranPage(surahs,juz));
for(const r of reciters)write(`quran/reciters/${r.slug}/index.html`,reciterPage(r,surahs));
function installPage(){
  const title="تثبيت تطبيق زاد الخير",canonical="/install/";
  const description="ثبّت تطبيق زاد الخير على آيفون أو أندرويد أو الحاسب من موقع zad-alkhair.net، دون متجر تطبيقات.";
  const graph={"@context":"https://schema.org","@graph":[{"@type":"WebPage",name:title,url:`${site}${canonical}`,description,inLanguage:"ar",isPartOf:{"@id":`${site}/#website`}},{"@type":"BreadcrumbList",itemListElement:[{"@type":"ListItem",position:1,name:"زاد الخير",item:`${site}/`},{"@type":"ListItem",position:2,name:"تثبيت التطبيق",item:`${site}${canonical}`}]}]};
  return `${head({title,description,canonical,image:"/social/zad-alkhair-install-share-v2.jpg",jsonLd:graph})}<body>${installSiteHead}${crumbs([["زاد الخير","/"],["تثبيت التطبيق"]])}<main><h1>تثبيت تطبيق زاد الخير</h1><p class="lead">يعمل زاد الخير على الهاتف والحاسب كتطبيق ويب مستقل، يمكن تحميله من موقع zad-alkhair.net دون الحاجة لمتجر تطبيقات. حجمه صغير، ولا يزيد إلا بما تختار تنزيله من التلاوات، وتصله التحديثات تلقائيًا دون أي خطوة منك.</p><p class="note" id="installDone" hidden>زاد الخير مثبّت على هذا الجهاز. يمكنك فتحه من أيقونته، أو اتباع الخطوات لجهاز آخر.</p><section class="install-guide" id="installGuide" aria-label="خطوات التثبيت"></section><div class="actions"><button class="btn secondary install-share" id="installShare" type="button">${navIcon('<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.5M8.2 13.2l7.6 4.5"/>')}<span>مشاركة الصفحة</span></button><span class="share-status" id="installShareStatus" role="status" aria-live="polite"></span></div></main>${installFooter}<script>if("serviceWorker" in navigator)navigator.serviceWorker.register("/sw.js").catch(()=>{})</script></body></html>`;
}
write("install/index.html",installPage());
// Hand-written guide pages share the generated header, footer and asset version.
const assetTags=`<link rel="manifest" href="/manifest.json">\n<script src="/seo-pages.js?v=${assetVersion}"></script>\n<link rel="stylesheet" href="/seo-pages.css?v=${assetVersion}">\n<script src="/seo-install.js?v=${assetVersion}" defer></script>`;
function shareShell(html){
  return html.replace(/<header class="site-head">[\s\S]*?<\/header>/,siteHead)
    .replace(/<footer[^>]*>[\s\S]*?<\/footer>/,footer)
    .replace(/<meta name="theme-color" content="[^"]+">/,'<meta name="theme-color" content="#F5F0E4">')
    .replace(/<link rel="manifest" href="\/manifest\.json">\s*/g,"")
    .replace(/<script src="\/seo-(pages|install)\.js[^"]*"( defer)?><\/script>\s*/g,"")
    .replace(/<link rel="stylesheet" href="\/seo-pages\.css[^"]*">/,assetTags);
}
// روابط الأذكار: صفحات صغيرة تحمل صورة المشاركة ووصفها، وتفتح الرئيسية على القسم (adhkar.mjs).
for(const page of require("../src/home/adhkar-pages.json")){
  const target=`/?adhkar=${page.slug}`;
  write(`${page.path.slice(1)}index.html`,`${head({title:`${page.title} — زاد الخير`,description:page.description,canonical:page.path,image:`/social/adhkar/${page.slug}.jpg`,
    extra:`<meta http-equiv="refresh" content="0;url=${target}">\n<script>location.replace(${json(target)})</script>\n`})}
<body>
<main style="padding:24px;text-align:center"><a href="${target}">افتح ${esc(page.title)} في زاد الخير</a></main>
</body>
</html>
`);
}
write("quran/player-guide/index.html",shareShell(fs.readFileSync(path.join(root,"quran/player-guide/index.html"),"utf8")));
for(const relative of ["about/index.html","khatmahs/index.html","privacy/index.html"]){
  const html=shareShell(fs.readFileSync(path.join(root,"src/discovery",relative.replace("/index.html",".html")),"utf8"));
  write(relative,html);
}
const swSource=fs.readFileSync(path.join(root,"sw.js"),"utf8");
const swAssets=/"\.\/seo-pages\.css\?v=[^"]+","\.\/seo-pages\.js\?v=[^"]+","\.\/seo-install\.js\?v=[^"]+"/;
if(!swAssets.test(swSource))throw new Error("sw.js: guide asset list not found");
write("sw.js",swSource.replace(swAssets,`"./seo-pages.css?v=${assetVersion}","./seo-pages.js?v=${assetVersion}","./seo-install.js?v=${assetVersion}"`));
const urls=["/",indexPath,"/quran/player-guide/","/khatmahs/","/about/","/privacy/","/install/",...reciters.map(r=>`/quran/reciters/${r.slug}/`),...surahs.map(s=>readSurahPath(s.n)),...juz.map(j=>`/juz/${j.n}/`)];
// Preserve dates and ordering for unchanged pages; rebuilding alone is not a modification.
const previous=fs.existsSync(path.join(root,"sitemap.xml"))?fs.readFileSync(path.join(root,"sitemap.xml"),"utf8"):"";
const dates=new Map([...previous.matchAll(/<url><loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod><\/url>/g)].map(m=>[m[1],m[2]]));
const wanted=new Set(urls.map(u=>site+u));
const ordered=[...dates.keys()].filter(u=>wanted.has(u));
for(const u of wanted)if(!ordered.includes(u))ordered.push(u);
const today=new Date().toISOString().slice(0,10);
const lastmod=u=>changed.has(u===site+"/"?"index.html":u.slice(site.length+1)+"index.html")?today:dates.get(u)||today;
write("sitemap.xml",`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${ordered.map(u=>`  <url><loc>${u}</loc><lastmod>${lastmod(u)}</lastmod></url>`).join("\n")}\n</urlset>\n`);
write("robots.txt",`User-agent: *\nAllow: /\n\nSitemap: ${site}/sitemap.xml\n`);
if(check&&changed.size){
  console.error("Stale generated files; run npm run build:",...changed);
  process.exitCode=1;
}else console.log(`${check?"Checked":"Generated"} ${juz.length} juz pages, ${reciters.length} reciter pages and ${urls.length} sitemap URLs.`);
