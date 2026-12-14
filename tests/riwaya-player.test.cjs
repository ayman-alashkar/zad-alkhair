/* قرّاء الروايات: معرّفهم riwaya:<الرواية>، وأرقام الآيات وعددها في المشغّل بعدّ الرواية. */
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const {readerScript}=require("./helpers/reader-script.cjs");
const data=JSON.parse(fs.readFileSync(path.join(__dirname,"../data/riwaya-audio.json"),"utf8"));
const strip=name=>fs.readFileSync(path.join(__dirname,`../src/reader/${name}.mjs`),"utf8").replace(/^import [^\n]*;\n/gm,"").replace(/^export /gm,"");
function fixture(){
  const ctx=vm.createContext({
    RECITERS:[{id:"Husary_128kbps",name:"فضيلة الشيخ محمود خليل الحصري",provider:"mp3quran-timed"}],
    defaultReciter:()=>({id:"Husary_128kbps"}),playback:{reciter:{id:"Husary_128kbps"}},
    riwayaName:r=>({warsh:"ورش",qalun:"قالون",bazzi:"البزي"})[r]||"حفص",riwaya:()=>"hafs",
    storageJsonGet:()=>null,STORAGE_KEYS:{},location:{pathname:"/quran-read/"},
    document:{addEventListener(){},body:{classList:{contains:()=>false}}},
  });
  vm.runInContext(strip("riwaya-audio"),ctx);
  ctx.loadRiwayaAudio=async()=>data;  // بدل جلب الملف
  vm.runInContext(readerScript("riwaya-player").replace(/;if\(typeof initRiwayaPlayer[^\n]*\n/,""),ctx);
  return s=>vm.runInContext(s,ctx);
}
test("riwaya reciters resolve by id, and the player counts ayahs as the riwaya does",async()=>{
  const run=fixture();
  assert.equal(run('findReciter("riwaya:warsh")'),null,"not before the data loads");
  const w=await run('resolveReciter("riwaya:warsh")');
  assert.equal(w.id,"riwaya:warsh");assert.equal(w.riwaya,"warsh");assert.match(w.name,/برواية ورش$/);
  assert.equal(run('findReciter("riwaya:warsh")'),w,"one object per riwaya");
  assert.equal(run('reciterRiwaya(findReciter("Husary_128kbps"))'),"hafs");
  assert.equal(run('surahAyahTotal(2,286,findReciter("Husary_128kbps"))'),286);
  assert.equal(run('surahAyahTotal(2,286,findReciter("riwaya:warsh"))'),285,"al-Baqarah in the Madani count");
  assert.equal(run('surahAyahTotal(1,7,findReciter("riwaya:warsh"))'),7);
  await run('resolveReciter("riwaya:bazzi")');
  assert.deepEqual(Array.from(run('missingSurahs(findReciter("riwaya:bazzi"))')),data.reciters.bazzi.missing);
  assert.equal(run('findReciter("riwaya:nope")'),null);
});
