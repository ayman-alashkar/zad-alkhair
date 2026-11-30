"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const root=path.join(__dirname,"..");
const read=relative=>fs.readFileSync(path.join(root,relative),"utf8");

test("surah map matches the catalogue and names the right surah for a page",async()=>{
  // وحدة ES حقيقية: تُستورد كما يستوردها التطبيق
  const ctx=await import(path.join(root,"src/home/quran-map.mjs"));
  const catalog=JSON.parse(read("src/discovery/catalog.json")).surahs.map(s=>s.name);
  assert.deepEqual([...ctx.SURAH_NAMES],catalog);
  const pages=[...ctx.SURAH_START_PAGES];
  assert.equal(pages.length,114);assert.equal(pages[0],1);assert.equal(pages[113],604);
  assert.ok(pages.every((p,i)=>i===0||p>=pages[i-1]));
  for(const [page,name] of [[1,"الفاتحة"],[2,"البقرة"],[50,"آل عمران"],[294,"الكهف"],[582,"النبأ"],[604,"الإخلاص"]])
    assert.equal(ctx.surahForPage(page).name,name,`page ${page}`);
});

test("home screen keeps the shared theme, real crawlable tabs and offline pattern",()=>{
  const home=read("index.html"),today=read("src/home/today.mjs"),sw=read("sw.js");
  assert.match(today,/const ZT_THEME_KEY="zad:qcf4:theme";/);
  assert.equal((home.match(/class="zk-tab"/g)||[]).length,5);
  assert.match(home,/<nav class="zk-tabs" id="zk-tabs" aria-label="الأقسام">/);
  assert.match(sw,/"\.\/icons\/zad-rosette\.svg"/);
  assert.ok(fs.existsSync(path.join(root,"icons/zad-rosette.svg")));
  // The Today screen reads the open khatmah; it must never change the app's shared state.
  assert.doesNotMatch(today,/appState\.(code|viewer|state|screen)\s*=[^=]/);
  // Opening and closing the home screen keeps the tabs and browser colour in step.
  assert.equal((read("src/home/bootstrap.mjs").match(/ztOnLaunchChange\(\);/g)||[]).length,2);
});

test("midday prayers read as ظهرًا, not عصرًا",async()=>{
  const ctx=await import(path.join(root,"src/home/format.mjs"));
  assert.match(ctx.fmtTime(12,19),/ظهرًا$/);assert.match(ctx.fmtTime(15,18),/عصرًا$/);
  assert.match(ctx.fmtTime(5,31),/صباحًا$/);assert.match(ctx.fmtTime(19,1),/مساءً$/);
});

test("khatmah screens rely on the bottom tabs: no duplicate brand, Quran link or prayer button",()=>{
  const home=read("index.html");
  assert.doesNotMatch(home,/class="tb-brand"|class="tb-reader"/);
  // The old floating prayer button is gone from the source, not merely hidden.
  assert.doesNotMatch(read("src/home/prayer.mjs")+read("src/home/views.mjs"),/prayer-fab|btn-prayer/);
  assert.match(read("src/home/views.mjs"),/data-home>صفحة الختمات<\/button>/);
  assert.doesNotMatch(read("src/home/views.mjs"),/data-home>الصفحة الرئيسية</);
  // One pattern everywhere: the rosette, never the old hexagonal lattice on top.
  assert.match(read("src/home/styles.css"),/body::before\{inset:[^}]*zad-rosette\.svg/);
});

test("juz page ranges on the home screen match the reader's",()=>{
  const grab=(file)=>{const m=read(file).match(/const JUZ_PAGES=(\[\[.*?\]\]);/);assert.ok(m,file);return JSON.parse(m[1])};
  assert.deepEqual(grab("src/home/quran-map.mjs"),grab("src/reader/quran-structure.mjs"));
});

test("the reader records the furthest page only inside the user's unfinished juz",()=>{
  const src=read("src/reader/reading-tools.mjs").replace(/^export /gm,"");
  const start=src.indexOf("const JUZ_PROGRESS_KEY"),end=src.indexOf("function saveReaderSurface");
  const store=new Map();
  const ctx={JUZ_PAGES:JSON.parse(read("src/reader/quran-structure.mjs").match(/const JUZ_PAGES=(\[\[.*?\]\]);/)[1]),
    readerEntryParams:()=>({code:"",juz:null}),
    storageJsonGet:(k,f)=>store.has(k)?JSON.parse(store.get(k)):f,
    storageJsonSet:(k,v)=>store.set(k,JSON.stringify(v))};
  vm.createContext(ctx);vm.runInContext(src.slice(start,end)+";this.record=recordJuzProgress",ctx);
  store.set("zad:today-khatmah-v1",JSON.stringify({code:"ABCD",mine:[{n:23,done:false},{n:25,done:true}]}));
  for(const page of [100,442,446,444,470,490])ctx.record(page);   // 100, 470: outside juz 23; 490: juz 25 is done
  assert.deepEqual(JSON.parse(store.get("zad:juz-progress-v1")),{ABCD:{"23":446}});   // furthest, never moves back
});

/* ── Prayer-times screen ── */
/* وحدة شاشة المواقيت تُشغَّل في vm بعد حذف import وexport، فيُختبر جزء منها دون متصفح. */
const asScript=src=>src.replace(/^import .*;\n/gm,"").replace(/^export /gm,"");
function loadHijri(official,adj){
  const src=asScript(read("src/home/prayer-screen.mjs"));
  const ctx={Intl,Date,Math,Number,String,Object,JSON,ar:v=>String(v),
    localStorage:{getItem:k=>k==="zad:hijri-adjust"?String(adj||0):null}};
  vm.createContext(ctx);
  vm.runInContext(src.slice(0,src.indexOf("/* ── حالة الشاشة ── */"))+";this.setOfficial=v=>{zpOfficialMonths=v};this.hijri=zpHijri;this.valid=zpValidOfficial",ctx);
  ctx.setOfficial(official||{});
  return ctx;
}
const noon=(y,m,d)=>Date.UTC(y,m-1,d,12);
const ymd=h=>`${h.y}-${h.m}-${h.d}`;

test("official month starts override the built-in Umm al-Qura table, later or earlier",()=>{
  const plain=loadHijri({});
  const at=d=>noon(2026,3,d);
  /* The file's own entry: Eid al-Fitr 1447 fell on Friday 20 March 2026. */
  const file=loadHijri({});file.setOfficial(file.valid(JSON.parse(read("data/hijri-adjustments.json"))));
  assert.equal(ymd(file.hijri(at(19))),"1447-9-30");
  assert.equal(ymd(file.hijri(at(20))),"1447-10-1");
  /* Announced a day later than the table: Ramadan gains a day. */
  const later=loadHijri({"1447-10":"2026-03-21"});
  assert.equal(ymd(later.hijri(at(20))),"1447-9-"+(plain.hijri(at(19)).d+1));
  assert.equal(ymd(later.hijri(at(21))),"1447-10-1");
  assert.equal(ymd(later.hijri(at(25))),"1447-10-5");
  /* Announced a day earlier: the last table day of Ramadan becomes 1 Shawwal. */
  const earlier=loadHijri({"1447-10":"2026-03-19"});
  assert.equal(ymd(earlier.hijri(at(18))),ymd(plain.hijri(at(18))));
  assert.equal(ymd(earlier.hijri(at(19))),"1447-10-1");
  assert.equal(ymd(earlier.hijri(at(20))),"1447-10-2");
});
test("the reader's own Hijri offset shifts the date and stays within ±2 days",()=>{
  assert.equal(ymd(loadHijri({},1).hijri(noon(2026,11,3))),"1448-5-24");
  assert.equal(ymd(loadHijri({},-9).hijri(noon(2026,11,3))),"1448-5-21");
});
test("the adjustments file is well formed and fetched past the service worker cache",()=>{
  const ctx=loadHijri({});
  const months=ctx.valid(JSON.parse(read("data/hijri-adjustments.json")));
  assert.ok(Object.keys(months).length>0);
  assert.deepEqual(Object.keys(ctx.valid({months:{"1447-13":"2026-01-01","1447-9":"bad"}})),[]);
  assert.match(read("sw.js"),/hijri-adjustments\\\.json\$\/\.test\(url\.pathname\)\)return;/);
});
test("the prayer tab opens the in-app prayer screen, not the old dialog",()=>{
  const boot=read("src/home/bootstrap.mjs"),html=read("src/home/index.html");
  assert.match(html,/id="zt-prayer-page" hidden/);
  assert.match(boot,/zk-launch-prayer"\)\?\.addEventListener\("click",\(\)=>\{\s*if\(!zkLaunchVisible\(\)\)zkShowLaunch\(\);\s*ztSetView\("prayer"\)/);
  assert.match(boot,/if\(ztView!=="today"\)\{ztSetView\("today"\)/);
  assert.match(read("src/home/today.mjs"),/import \{[^}]*\bzpRender\b[^}]*\} from "\.\/prayer-screen\.mjs"/);
});
test("calendar occasions: nights sit on the evening before, ranges list once",()=>{
  const src=asScript(read("src/home/prayer-screen.mjs"));
  const ctx={};vm.createContext(ctx);
  vm.runInContext(src.slice(src.indexOf("const ZP_EVENTS"),src.indexOf("const ZP_WEEKDAYS"))+";this.on=zpEventsOn",ctx);
  const names=(m,d)=>[...ctx.on({m,d}).map(e=>e[2])];
  assert.deepEqual(names(1,10),["يوم عاشوراء"]);
  assert.deepEqual(names(7,27),["الإسراء والمعراج"]);
  assert.deepEqual(names(8,14),["ليلة النصف من شعبان"]);
  assert.match(names(9,26).join(),/ليلة القدر/);
  assert.deepEqual(names(12,9),["يوم عرفة","العشر الأوائل من ذي الحجة"]);
  assert.deepEqual(names(12,12),["أيام التشريق"]);
  assert.deepEqual(names(3,12),["المولد النبوي"]);
  assert.deepEqual(names(3,13),[]);
});

test("the support address is offered in the home menu and the about page; tafsir errors go through the report button",()=>{
  const mail='href="mailto:support@zad-alkhair.net"';
  assert.ok(read("index.html").includes(mail)&&read("index.html").includes("<span>تواصل معنا</span>"));
  assert.ok(read("about/index.html").includes(mail));
  assert.ok(!read("src/reader/reading-tools.mjs").includes("فنرجو تنبيهنا"));
});

test("guide pages carry the home menu beside the theme button, sharing the install link",()=>{
  for(const page of ["about/index.html","khatmahs/index.html","quran-index/index.html","install/index.html"]){
    const html=read(page);
    assert.match(html,/id="guideTheme"[^>]*><\/button><div class="guide-menu-wrap">/,page);
    assert.ok(html.includes('href="mailto:support@zad-alkhair.net"')&&html.includes('href="/?help"')&&html.includes("data-share-app"),page);
    assert.doesNotMatch(html,/footer-actions/,page);
  }
  assert.match(read("seo-install.js"),/url=location\.origin\+'\/install\/'/);
  assert.match(read("src/home/today.mjs"),/new URL\("\/install\/",location\.origin\)/);
  assert.match(read("src/home/bootstrap.mjs"),/zkArmRootGuard\(\);\n\/\* «تعليمات»/);
});

test("name matching finds the same name written with or without diacritics and hamzas",async()=>{
  const {nameScore,similarTo}=await import(path.join(root,"src/home/name-matching.mjs"));
  assert.equal(nameScore("أيمن الأشقر","ايمن الاشقر"),1);
  assert.deepEqual(similarTo("محمد",[{id:"a",name:"محمّد"},{id:"b",name:"سالم"}]).map(m=>m.id),["a"]);
  assert.deepEqual(similarTo("خالد",[{id:"b",name:"سالم"}]),[]);
});
