"use strict";
/* وحدة الاتصال api.mjs: تكرار الطلب نفسه. ورسائل رفض دوال الختمة (khatmah-api.mjs). */
const test=require("node:test");
const assert=require("node:assert/strict");
const path=require("node:path");
const root=path.join(__dirname,"..");

const store=new Map();
globalThis.localStorage={getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
let replies=[];const calls=[];
globalThis.fetch=async(url,init)=>{
  calls.push({fn:String(url).split("/").pop(),body:JSON.parse(init.body)});
  const reply=replies.shift();
  return new Response(JSON.stringify(reply),{status:200,headers:{"Content-Type":"application/json"}});
};
const load=async()=>({
  api:await import(path.join(root,"src/home/api.mjs")),
  appState:(await import(path.join(root,"src/home/app-state.mjs"))).appState,
});
const reset=()=>{store.clear();calls.length=0;replies=[];};

test("the same rpc in flight is sent once",async()=>{
  const {api}=await load();reset();
  replies=[{ok:true}];
  const [a,b]=await Promise.all([api.rpc("get_state",{p_code:"ABCD"}),api.rpc("get_state",{p_code:"ABCD"})]);
  assert.deepEqual(a,{ok:true});assert.equal(a,b);assert.equal(calls.length,1);
});

test("a refusal from a khatmah function becomes a plain sentence, never a code",async()=>{
  const {khatmahError}=await import(path.join(root,"src/home/khatmah-api.mjs"));
  assert.equal(khatmahError({ok:false,error:"taken"}),"سبقك أحدهم إلى هذا الجزء، فاختر جزءًا آخر");
  assert.equal(khatmahError({ok:false,error:"owner_stays"}),"المشرف لا يغادر ختمته، فانقل الإشراف أولًا");
  assert.equal(khatmahError({ok:false,error:"something_new"}),"تعذّر التنفيذ الآن");
  assert.equal(khatmahError(new Error("signed-out")),"ادخل بحسابك أولًا");
  assert.equal(khatmahError(new TypeError("Failed to fetch")),"تعذّر الاتصال، حاول بعد قليل");
});
