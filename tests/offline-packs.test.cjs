"use strict";
/* «التنزيل للقراءة دون اتصال»: لا تنزيل دون موافقة المستخدم، وحزم واضحة الحجم والمضمون. */
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const ROOT=path.join(__dirname,"..");
const read=f=>fs.readFileSync(path.join(ROOT,f),"utf8");

test("opening the reader or the player never starts a download by itself",()=>{
  const offline=read("src/reader/offline.mjs");
  assert.ok(!/ENSURE_OFFLINE_LIBRARY/.test(offline.replace(/\/\*[\s\S]*?\*\//g,"")),"offline.js must not ask the worker for the whole library");
  const sw=read("sw.js");
  const shell=sw.slice(sw.indexOf("async function ensureOfflineShell"),sw.indexOf("\n}\n",sw.indexOf("async function ensureOfflineShell")));
  assert.ok(!/ensureOfflineLibrary\(/.test(shell),"installing the app shell must not download the mushaf");
  assert.match(sw,/PACKS_DOWNLOAD/);
});

test("the packs are the base plus optional qiraat, Saadi, Baghawi and Qurtubi, and every file exists",()=>{
  const M=JSON.parse(read("data/offline-packs.json"));
  assert.deepEqual(M.packs.map(p=>[p.id,p.optional]),[["base",false],["qiraat",true],["saadi",true],["baghawi",true],["qurtubi",true]]);
  const base=new Set(M.packs[0].files.map(f=>f[0].replace(/\?.*$/,"")));
  for(const f of ["/fonts/qcf-v4/p1.woff2","/data/tafsir/al-mukhtasar/001.json","/data/tafsir/al-wajeez/001.json","/data/words/pages/001.json","/data/words/roots.json","/data/qiraat/pages/001.json"])assert.ok(base.has(f),f);
  for(const p of M.packs)for(const [url] of p.files)assert.ok(fs.existsSync(path.join(ROOT,url.slice(1).replace(/\?.*$/,""))),url);
  const mb=id=>M.packs.find(p=>p.id===id).bytes/1048576;
  assert.ok(mb("base")>40&&mb("base")<90,`base ${mb("base")}`);
  assert.ok(mb("qurtubi")<12);
});

test("pack JSON is stored gzipped by the service worker and unpacked on read; on-device size equals download size",()=>{
  const sw=read("sw.js");
  const put=sw.slice(sw.indexOf("async function putPackFile"),sw.indexOf("\n}\n",sw.indexOf("async function putPackFile")));
  assert.match(put,/packedResponse\(/,"pack files are stored compressed");
  assert.match(sw,/const hit=unpacked\(await caches\.match\(request\)\)/,"cache reads unpack gzipped JSON");
  assert.match(sw,/compactPackCaches\(\)/,"packs downloaded before compression are compacted in place");
  const M=JSON.parse(read("data/offline-packs.json"));
  for(const p of M.packs)assert.equal(p.disk,p.bytes,p.id);
});
