/* ═══════════ مزامنة الحساب العام ═══════════
   تقرأ ما على الجهاز (localStorage) وتدمجه مع ما في الحساب، دون أن تمسّ مواضع الحفظ في
   التطبيق: عند فتح الصفحة، وعند الرجوع إلى التبويب، وكل نصف دقيقة أثناء الاستعمال، وعند
   مغادرة الصفحة. تعمل في الرئيسية والقارئ معًا، فالتخزين واحد.

   كل مجموعة (المفاتيح في قيد account_data_key في القاعدة) تُحفظ في الحساب جدولًا من البنود:
   {معرّف: {v: القيمة أو null إن حُذف، t: وقت التغيير}}. التغيير يُعرف بالمقارنة مع آخر ما
   زُومن (الأساس، في zad:account-sync)، فما تغيّر على الجهاز بند جديد بوقته، وما حُذف منه
   بند null يحذفه من الأجهزة الأخرى ولا يعود. وعند التعارض يغلب الأحدث في كل بند وحده،
   إلا تقدّم الأجزاء فيغلب الأبعد.
   ما يكتبه الدمج على الجهاز يُعلَن بحدث storage، فتتحدّث الواجهات التي تستمع له. */
import { GONE_EVENT, accountClear, accountRpc, accountSession } from "./account-session.mjs";

const STATE_KEY="zad:account-sync";
const EVERY_MS=30000;
const TOMBSTONE_MS=120*24*3600*1000;

/* ── قراءة التخزين وكتابته ── */
const raw=k=>{ try{ return localStorage.getItem(k); }catch(_){ return null; } };
const json=(k,fallback)=>{ try{ const v=JSON.parse(raw(k)); return v??fallback; }catch(_){ return fallback; } };
function put(k,value){
  const before=raw(k);
  const after=value==null?null:typeof value==="string"?value:JSON.stringify(value);
  if(before===after) return false;
  try{ after==null?localStorage.removeItem(k):localStorage.setItem(k,after); }catch(_){ return false; }
  try{ window.dispatchEvent(new StorageEvent("storage",{key:k,oldValue:before,newValue:after,storageArea:localStorage})); }catch(_){ }
  return true;
}
const isObj=v=>v&&typeof v==="object"&&!Array.isArray(v);

/* تفضيلات تُحفظ كما هي (نصًّا)، كل مفتاح بند. */
const rawGroup=(key,keys)=>({
  key,
  local(){ const m={}; for(const k of keys){ const v=raw(k); if(v!==null) m[k]=v; } return m; },
  apply(m){ for(const k of keys) put(k,typeof m[k]==="string"?m[k]:null); }
});

/* ── المجموعات ── */
const PAGE_KINDS=["read","hifz","review"];
export const GROUPS=[
  { key:"reading.position",
    local(){ const p=json("zad:qcf4:last-position",null); return p&&Number(p.page)>0?{p}:{}; },
    time:v=>Number(v.savedAt)||0,
    apply(m){ if(isObj(m.p)) put("zad:qcf4:last-position",m.p); } },
  { key:"reading.juz-progress",
    local(){
      const out={},all=json("zad:juz-progress-v1",{});
      if(isObj(all)) for(const [code,byJuz] of Object.entries(all))
        if(isObj(byJuz)) for(const [n,page] of Object.entries(byJuz)) if(Number(page)>0) out[code+":"+n]=Number(page);
      return out;
    },
    pick:(a,b)=>Math.max(Number(a)||0,Number(b)||0)||null,
    apply(m){
      const all={};
      for(const [id,page] of Object.entries(m)){ const i=id.lastIndexOf(":"); (all[id.slice(0,i)]||(all[id.slice(0,i)]={}))[id.slice(i+1)]=page; }
      put("zad:juz-progress-v1",Object.keys(all).length?all:null);
    } },
  /* آخر الزيارات: بند لكل صفحة بوقت زيارتها، ولا حذف فيها: ما يخرج من الخمس على جهاز لأن
     زيارة أحدث دفعته لا يُحذف من غيره. يُبقى في الحساب أحدث عشر، ويُعرض أحدث خمس. */
  { key:"reading.recent",
    local(){
      const out={},list=json("zad:qcf4:recent-visits",[]);
      if(Array.isArray(list)) for(const v of list){ const p=Number(v&&v.page); if(p>0&&(!out[p]||(v.savedAt||0)>out[p].savedAt)) out[p]={savedAt:Number(v.savedAt)||0}; }
      return out;
    },
    time:v=>Number(v.savedAt)||0,
    noDeletes:true, keep:10,
    apply(m){
      const list=Object.entries(m).map(([page,v])=>({page:Number(page),savedAt:v.savedAt})).sort((a,b)=>b.savedAt-a.savedAt).slice(0,5);
      const now=json("zad:qcf4:recent-visits",[]);
      if(JSON.stringify(Array.isArray(now)?now.map(v=>[Number(v.page),Number(v.savedAt)||0]):[])!==JSON.stringify(list.map(v=>[v.page,v.savedAt])))
        put("zad:qcf4:recent-visits",list.length?list:null);
    } },
  { key:"bookmarks.pages",
    local(){
      const out={},list=json("zad:qcf4:page-bookmarks",[]);
      if(Array.isArray(list)) for(const b of list){
        const kind=PAGE_KINDS.includes(b&&b.kind)?b.kind:"read";
        if(Number(b&&b.page)>0&&(!out[kind]||(b.savedAt||0)>(out[kind].savedAt||0))) out[kind]={page:Number(b.page),savedAt:Number(b.savedAt)||0};
      }
      /* علامة التوقف (src/reader/stop-mark.mjs) بند رابع في المجموعة نفسها، ومفتاحها المحلي مستقل. */
      const st=json("zad:stop-mark",null);
      if(isObj(st)&&Number(st.page)>0&&typeof st.ayah==="string") out.stop={page:Number(st.page),ayah:st.ayah,savedAt:Number(st.savedAt)||0};
      return out;
    },
    time:v=>Number(v.savedAt)||0,
    apply(m){
      const list=PAGE_KINDS.filter(k=>isObj(m[k])).map(k=>({page:m[k].page,savedAt:m[k].savedAt,kind:k}));
      /* القارئ يرتّب القائمة حين يقرؤها، فلا يُعاد كتابتها إن لم يتغيّر مضمونها. */
      const {stop:nowStop,...now}=this.local();
      if(JSON.stringify(now)!==JSON.stringify(Object.fromEntries(list.map(b=>[b.kind,{page:b.page,savedAt:b.savedAt}]))))
        put("zad:qcf4:page-bookmarks",list.length?list:null);
      const st=isObj(m.stop)?{page:m.stop.page,ayah:m.stop.ayah,savedAt:m.stop.savedAt}:null;
      if(JSON.stringify(nowStop||null)!==JSON.stringify(st)) put("zad:stop-mark",st);
    } },
  { key:"hafiz.words",
    local(){ const m=json("zad:hafiz-words",{}); return isObj(m)?m:{}; },
    time:v=>Number(v.t)||0,
    apply(m){ put("zad:hafiz-words",Object.keys(m).length?m:null); } },
  { key:"listen.favorites",
    local(){ const out={},list=json("zad:listen:favorites-v1",[]); if(Array.isArray(list)) for(const n of list) if(n>=1&&n<=114) out[n]=1; return out; },
    /* ترتيب المفضّلة يختاره المستخدم بالسحب (listen.mjs) ويُحفظ في القائمة نفسها: يبقى ترتيب الجهاز،
       وما وصل من جهاز آخر يُضاف في آخرها، وما حُذف يُزال. الترتيب نفسه لا يُزامَن. */
    apply(m){
      const keep=new Set(Object.keys(m).map(Number).filter(n=>n>=1&&n<=114));
      const now=json("zad:listen:favorites-v1",[]);
      const head=(Array.isArray(now)?now.map(Number):[]).filter((n,i,a)=>keep.has(n)&&a.indexOf(n)===i);
      const list=[...head,...[...keep].filter(n=>!head.includes(n)).sort((a,b)=>a-b)];
      put("zad:listen:favorites-v1",list.length?list:null);
    } },
  { key:"listen.last",
    local(){ const l=json("zad:listen:last-v1",null); return isObj(l)&&l.s?{l}:{}; },
    time:v=>Number(v.at)||0,
    apply(m){ if(isObj(m.l)) put("zad:listen:last-v1",m.l); } },
  rawGroup("prefs.reader",["zad:qcf4:theme","zad:qcf4:qari","zad:qcf4:continuous","zad:mushaf-tajweed","zad:riwaya",
    "zad:qiraat-shade","zad:tafsir-book","zad:listen:tayassur-v1"]),
  rawGroup("prefs.prayer",["zad:prayer","zad:hijri-adjust"])
];

/* ── الدمج ── */
const same=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);
/* ما تغيّر على الجهاز منذ الأساس. في أول مزامنة على الجهاز يأخذ ما لا وقت له الوقت صفرًا،
   فيغلبه ما في الحساب: لا تمحو تفضيلات جهاز جديد (كالوضع الافتراضي) ما اختاره صاحبه. */
export function localChanges(group,local,base,first,now){
  const changes={};
  for(const id of new Set([...Object.keys(local),...Object.keys(base)])){
    const lv=id in local?local[id]:null, bv=base[id]?base[id].v:null;
    if(same(lv,bv)||(lv==null&&group.noDeletes)) continue;
    const t=lv!=null&&group.time?(group.time(lv)||now):first?0:now;
    changes[id]={v:lv,t};
  }
  return changes;
}
export function mergeMaps(group,remote,changes,now){
  const merged={...remote};
  for(const [id,c] of Object.entries(changes)){
    const r=merged[id];
    if(!r) merged[id]=c;
    else if(group.pick) merged[id]={v:group.pick(r.v,c.v),t:Math.max(r.t||0,c.t||0)};
    else if((c.t||0)>(r.t||0)) merged[id]=c;
  }
  for(const [id,e] of Object.entries(merged)) if(!isObj(e)||(e.v==null&&now-(e.t||0)>TOMBSTONE_MS)) delete merged[id];
  if(group.keep) Object.entries(merged).sort((a,b)=>(b[1].t||0)-(a[1].t||0)).slice(group.keep).forEach(([id])=>delete merged[id]);
  return merged;
}
const values=map=>{ const out={}; for(const [id,e] of Object.entries(map)) if(e.v!=null) out[id]=e.v; return out; };

/* ── الحالة: الأساس لكل مجموعة، ووقت آخر سحب، والحساب الذي تخصّه ── */
function stateFor(session){
  const s=json(STATE_KEY,null);
  const owner=session.user_id;
  return s&&s.owner===owner&&isObj(s.groups)?s:{owner,since:null,groups:{}};
}
const saveState=s=>{ try{ localStorage.setItem(STATE_KEY,JSON.stringify(s)); }catch(_){ } };
export function accountSyncReset(){ try{ localStorage.removeItem(STATE_KEY); }catch(_){ } }

/* الخروج من الحساب: ما يخص صاحبه (مواضع القراءة، وتقدّم الأجزاء، وآخر الزيارات، والعلامات، والتظليل،
   ومفضلة التلاوة وآخرها) يُمحى من الجهاز، ويبقى في حسابه ويعود حين يدخل. فالهاتف الذي تتشاركه
   العائلة لا يُدمج فيه ما لواحد في حساب من يدخل بعده. وتبقى إعدادات الجهاز (المظهر، والقارئ، والمدينة):
   أول مزامنة لحساب آخر يغلب فيها ما في حسابه. */
const PERSONAL_KEYS=["zad:qcf4:last-position","zad:juz-progress-v1","zad:qcf4:recent-visits","zad:qcf4:page-bookmarks","zad:stop-mark",
  "zad:hafiz-words","zad:listen:favorites-v1","zad:listen:last-v1"];
export function accountSyncForget(){
  for(const k of PERSONAL_KEYS) put(k,null);
  accountSyncReset();
}

const call=(fn,body,keepalive=false)=>accountRpc(fn,body,{keepalive});

/* ── دورة المزامنة ── */
let running=null,lastRun=0;
export function accountSyncNow(opts={}){
  if(running) return running;
  running=syncOnce(opts).catch(()=>false).finally(()=>{ running=null; lastRun=Date.now(); });
  return running;
}
async function syncOnce({keepalive=false}={}){
  const session=accountSession();
  if(!session||document.prerendering) return false;
  const state=stateFor(session),now=Date.now();
  /* بلا جلسة صالحة (خروج من كل الأجهزة، أو حذف الحساب) يرمي accountRpc، فلا مزامنة. */
  const pulled=await call("account_pull",{p_since:state.since},keepalive);
  if(!pulled) return false;
  /* حُذف الحساب من جهاز آخر: تُنسى الجلسة هنا، وتعلن «حسابي» ذلك (GONE_EVENT). */
  if(pulled.gone){ accountClear(); try{ window.dispatchEvent(new Event(GONE_EVENT)); }catch(_){ } return false; }
  const remoteOf={};
  for(const it of pulled.items||[]) if(isObj(it.value)) remoteOf[it.key]={map:it.value,at:it.updated_at};
  const plan=[];
  for(const g of GROUPS){
    const base=state.groups[g.key]||null;
    const remote=remoteOf[g.key]||base||{map:{},at:null};
    const changes=localChanges(g,g.local(),base?base.map:{},!base,now);
    const merged=mergeMaps(g,remote.map,changes,now);
    g.apply(values(merged));
    state.groups[g.key]={map:merged,at:remote.at};
    if(!same(merged,remote.map)) plan.push({g,changes,remote});
  }
  state.since=pulled.now;
  saveState(state);
  await pushPlan(session,state,plan,now,keepalive);
  return true;
}
/* الدفع: كل المجموعات المتغيّرة في طلب واحد. مفتاح تغيّر على الخادم منذ آخر سحب يعود بقيمة
   الخادم، فيُعاد الدمج عليه ويُدفع ثانية (حتى ثلاث مرات). */
async function pushPlan(session,state,plan,now,keepalive){
  for(let round=0;plan.length&&round<3;round++){
    const items=plan.map(({g,remote})=>({key:g.key,value:state.groups[g.key].map,base:remote.at}));
    let res=await call("account_push",{p_items:items},keepalive);
    if(res&&res.ok===false){
      /* مجموعة لا يقبلها الخادم (أكبر من الحد) لا تمنع البقية: تُدفع كل واحدة وحدها. */
      res={ok:true,items:[]};
      for(const item of items){
        const one=await call("account_push",{p_items:[item]},keepalive).catch(()=>null);
        if(one&&one.ok) res.items.push(...one.items);
      }
    }
    if(!res||!res.ok) return;
    const again=[];
    for(const it of res.items||[]){
      const step=plan.find(p=>p.g.key===it.key);
      if(!step) continue;
      if(!it.conflict){ state.groups[it.key].at=it.updated_at; continue; }
      const remote={map:isObj(it.value)?it.value:{},at:it.updated_at};
      const merged=mergeMaps(step.g,remote.map,step.changes,now);
      step.g.apply(values(merged));
      state.groups[it.key]={map:merged,at:remote.at};
      if(!same(merged,remote.map)) again.push({...step,remote});
    }
    saveState(state);
    plan=again;
  }
}

export function initAccountSync(){
  const start=()=>{
    setTimeout(()=>accountSyncNow(),1200);
    setInterval(()=>{ if(document.visibilityState==="visible"&&Date.now()-lastRun>EVERY_MS-1000) accountSyncNow(); },EVERY_MS);
    document.addEventListener("visibilitychange",()=>{
      if(document.visibilityState==="hidden") accountSyncNow({keepalive:true});
      else if(Date.now()-lastRun>5000) accountSyncNow();
    });
    window.addEventListener("online",()=>accountSyncNow());
    /* الدخول أو الخروج في تبويب آخر. */
    window.addEventListener("storage",e=>{ if(e.key==="zad:account"&&e.newValue) accountSyncNow(); });
  };
  if(document.prerendering) document.addEventListener("prerenderingchange",start,{once:true});
  else start();
}
