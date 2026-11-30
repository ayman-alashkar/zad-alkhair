const {withPlayback}=require('./helpers/playback-context.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=name=>fs.readFileSync(__dirname+"/../src/reader/"+name+".js","utf8");
function fixture(){
  const ctx=vm.createContext(withPlayback({pad3:n=>String(n).padStart(3,'0'),normalizeArabic:s=>s,storageJsonGet:()=>null,STORAGE_KEYS:{searchIndex:"search"},reading:{chapterMap:new Map(),currentPage:1,pages:new Map(),selectedKey:null},listenIsOpen:()=>false,listenPaint:()=>{},document:{getElementById:()=>({})},window:{addEventListener(){}},fetch:()=>{throw Error('unexpected fetch')}}));
  for(const name of ["reciters","audio-sources","library","player-ui"])vm.runInContext(source(name),ctx);
  return {ctx,run:s=>vm.runInContext(s,ctx)};
}
test('new reciters pass source validation and preserve the existing explicit default',()=>{
  const f=fixture();f.run('validateReciterConfig()');
  assert.equal(f.run('defaultReciter().id'),'Husary_128kbps');
  assert.equal(f.run('RECITERS.slice(0,3).map(r=>r.id).join(",")'),'Ayman_Sowaid_64kbps,SaadAlGhamdi_Hafs,AbdulRashidSufi_Hafs');
  assert.equal(f.run('RECITERS.find(r=>r.id==="AliJaber_Hafs").provider'),'mp3quran-timed');
  assert.equal(f.run('isSurahOnly(RECITERS.find(r=>r.id==="MahmoudAlHamoud_Surah"))'),true);
});
test('Saad Al-Ghamdi uses the same Hafs audio and timings for playback and offline',async()=>{
  const f=fixture();
  const audioBase='https://cdn.mp3quran.net/audio/saad-ghamdi/r1/';
  const timingUrl='https://mp3quran.net/api/v3/ayat_timing?surah=114&read=30';
  Object.assign(f.ctx,{
    mp3ReadsPromise:Promise.resolve([
      {id:999,name:'سعد الغامدي',rewaya:'شعبة عن عاصم',soar_count:114},
      {id:30,name:'سعد الغامدي',rewaya:'حفص عن عاصم',soar_count:114,folder_url:audioBase}
    ]),
    timedReadCache:new Map(),mp3TimingCache:new Map(),play:{surah:114,current:2},
    fetch:async url=>{
      assert.equal(url,timingUrl);
      return {ok:true,json:async()=>[{ayah:2,start_time:9080,end_time:12420}]};
    }
  });
  f.ctx.reciter=f.run('RECITERS.find(r=>r.id==="SaadAlGhamdi_Hafs")');
  const playback=await f.run('resolveGaplessForCurrentSurah()');
  assert.equal(playback.src,audioBase+'114.mp3');
  assert.equal(playback.t.start_time,9080);
  const pkg=await f.run('buildSurahAudioPackage(114,reciter)');
  assert.equal(pkg.key,'SaadAlGhamdi_Hafs:114');
  assert.ok(pkg.urls.includes(timingUrl));
  assert.ok(pkg.urls.includes(playback.src));
});
test('Ali Jaber resolves only the matching Hafs recording',async()=>{
  const f=fixture();Object.assign(f.ctx,{mp3ReadsPromise:Promise.resolve([{id:99,name:'علي حجاج السويسي',rewaya:'حفص عن عاصم'},{id:76,name:'علي جابر',rewaya:'حفص عن عاصم',soar_count:114}]),timedReadCache:new Map()});
  const r=await f.run('resolveMp3Read(RECITERS.find(r=>r.id==="AliJaber_Hafs"))');assert.equal(r.id,76);
});
test('Alafasy resolves Hafs, rejects other readings and retains the matching offline audio and timings',async()=>{
  const f=fixture();
  Object.assign(f.ctx,{mp3ReadsPromise:Promise.resolve([
    {id:1,name:'مشاري العفاسي',rewaya:'ورش عن نافع',soar_count:114},
    {id:123,name:'مشاري العفاسي',rewaya:'حفص عن عاصم',soar_count:114,folder_url:'https://cdn.mp3quran.net/audio/mishary-alafasy/r1/'},
    {id:2,name:'علي جابر',rewaya:'حفص عن عاصم',soar_count:114}
  ]),timedReadCache:new Map()});
  const qari=f.run('RECITERS.find(r=>r.id==="MisharyAlafasy_Hafs")');
  const read=await f.run('resolveMp3Read(RECITERS.find(r=>r.id==="MisharyAlafasy_Hafs"))');
  assert.equal(read.id,123);
  Object.assign(f.ctx,{ayahAudioSourceId:()=>'',audioPackageKey:(s,r)=>r.id+':'+s,MP3QURAN_READS_URL:'https://mp3quran.net/api/v3/ayat_timing/reads',getMp3Timing:async()=>({read})});
  f.ctx.alafasy=qari;
  const pkg=await f.run('buildSurahAudioPackage(114,alafasy)');
  assert.ok(pkg.urls.includes('https://cdn.mp3quran.net/audio/mishary-alafasy/r1/114.mp3'));
  assert.ok(pkg.urls.includes('https://mp3quran.net/api/v3/ayat_timing?surah=114&read=123'));
  assert.equal(pkg.key,'MisharyAlafasy_Hafs:114');
});
test('offline packages for whole-surah and timed reciters retain independent resources',async()=>{
  const f=fixture();Object.assign(f.ctx,{ayahAudioSourceId:()=>'',audioPackageKey:(s,r)=>r.id+':'+s,MP3QURAN_READS_URL:'https://mp3quran.net/api/v3/ayat_timing/reads',getMp3Timing:async()=>({read:{id:76,folder_url:'https://cdn.mp3quran.net/audio/ali-jaber/r1/'}})});
  const a=await f.run('buildSurahAudioPackage(114,RECITERS.find(r=>r.id==="MahmoudAlHamoud_Surah"))');
  assert.equal(a.resources.length,1);assert.match(a.urls[0],/mahmoud-fayyad-al-hamoud\/hafs-an-asim\/114\.mp3$/);assert.equal(a.resources[0].kind,'audio');
  const b=await f.run('buildSurahAudioPackage(114,RECITERS.find(r=>r.id==="AliJaber_Hafs"))');
  assert.equal(b.resources.length,3);assert.ok(b.urls.some(u=>u.includes('read=76')));assert.notEqual(a.key,b.key);
});
test('whole-surah selection never schedules an ayah highlight or a partial juz playback',async()=>{
  const f=fixture();Object.assign(f.ctx,{reciter:{provider:'surah'},play:{surah:112,current:1},playbackRequestId:7,cleared:0});
  f.run('function clearVerseSelection(){cleared++}');
  await f.run('syncPlaybackSelection(7)');assert.equal(f.ctx.cleared,1);
  await f.run('syncPlaybackSelection(6)');assert.equal(f.ctx.cleared,1);
  f.ctx.showToast=()=>{};f.ctx.closed=false;
  await f.run('playJuzFromHub(2,()=>{closed=true})');assert.equal(f.ctx.closed,false);
});
test('whole-surah playback opens the surah page without selecting a fabricated verse',async()=>{
  const f=fixture();Object.assign(f.ctx,{reciter:{provider:'surah'},play:{surah:112,current:1},playbackRequestId:2,cleared:0,ensured:[],pageUpdates:0,ensurePage:async p=>f.ctx.ensured.push(p),prefetchAround:async()=>{},trimPageDom(){}});
  Object.assign(f.ctx.reading,{chapterMap:new Map([[112,{pages:[604,604]}]]),currentPage:1});
  f.run('function clearVerseSelection(){cleared++} function updatePage(){pageUpdates++}');
  await f.run('syncPlaybackSelection(2)');assert.equal(f.ctx.reading.currentPage,604);assert.equal(f.ctx.pageUpdates,1);assert.equal(f.ctx.cleared,1);assert.deepEqual(f.ctx.ensured,[604]);
});
test('Hudhaifi uses the verified per-ayah recording and independently caches its surah and basmala',async()=>{
  const f=fixture();f.ctx.reciter=f.run('RECITERS.find(r=>r.id==="Hudhaify_128kbps")');
  assert.equal(f.ctx.reciter.provider,'ayah');assert.equal(f.ctx.reciter.everyAyahId,'Hudhaify_128kbps');assert.equal(f.ctx.reciter.ayahBasmalaPrelude,true);
  f.ctx.reading.chapterMap=new Map([[112,{verses_count:4}]]);Object.assign(f.ctx,{audioPackageKey:(s,r)=>r.id+':'+s,getMp3Timing:()=>{throw Error('no timestamp substitution')}});
  assert.equal(f.run('audioUrl(112,4)'),'https://everyayah.com/data/Hudhaify_128kbps/112004.mp3');
  const pkg=await f.run('buildSurahAudioPackage(112,reciter)');assert.equal(pkg.ownedUrls.length,4);assert.equal(pkg.sharedUrls.length,1);
  assert.ok(pkg.resources.every(x=>x.url.startsWith('https://everyayah.com/data/Hudhaify_128kbps/')));
  assert.equal(pkg.sharedUrls[0],'https://everyayah.com/data/Hudhaify_128kbps/001001.mp3');
});
