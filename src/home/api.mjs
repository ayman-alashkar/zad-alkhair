/* ===================== نداء قاعدة البيانات =====================
   الاتصال بالخادم بالمفتاح العام: postJSON وrpc وedge. أفعال الختمة بجلسة الحساب في
   khatmah-api.mjs. */
import { SUPABASE_KEY, SUPABASE_URL } from "./config.mjs";
import { busy } from "../shared/press.mjs";

const pendingRequests=new Map();

export async function postJSON(url,payload,options={}){
  const key=options.key||"";
  if(key&&pendingRequests.has(key)) return pendingRequests.get(key);

  const task=(async()=>{
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),options.timeout||15000);
    try{
      const r=await fetch(url,{
        method:"POST",
        headers:{"Content-Type":"application/json",...(options.headers||{})},
        body:JSON.stringify(payload||{}),
        signal:controller.signal,
        keepalive:!!options.keepalive
      });
      const text=await r.text();
      let data=null;
      if(text){
        try{ data=JSON.parse(text); }
        catch(e){ if(r.ok) throw new Error("Invalid JSON"); }
      }
      if(!r.ok){
        const err=new Error((data&&data.error)||text||("HTTP "+r.status));
        err.status=r.status;
        /* إن طلب الخادم الانتظار (خصوصًا 429) نحترم Retry-After. */
        const retryAfter=r.headers&&r.headers.get?r.headers.get("Retry-After"):null;
        if(retryAfter){
          const seconds=Number(retryAfter),at=Date.parse(retryAfter);
          err.retryAfter=Number.isFinite(seconds)
            ?Math.max(0,seconds*1000)
            :Number.isFinite(at)?Math.max(0,at-Date.now()):0;
        }
        throw err;
      }
      return data;
    }finally{ clearTimeout(timer); }
  })();

  if(key) pendingRequests.set(key,task);
  try{ return await task; }
  finally{ if(key&&pendingRequests.get(key)===task) pendingRequests.delete(key); }
}

const RPC_HEADERS={apikey:SUPABASE_KEY,Authorization:"Bearer "+SUPABASE_KEY};

export async function rpc(fn, args){
  const body=args||{};
  return postJSON(`${SUPABASE_URL}/rest/v1/rpc/${fn}`,body,{
    headers:RPC_HEADERS,
    key:`rpc:${fn}:${JSON.stringify(body)}`
  });
}

/* طلب يبدأ من زر: الزر منتظر حتى يرجع الخادم (src/shared/press.mjs). */
export const rpcFrom=(button,fn,args)=>busy(button,rpc(fn,args));

export const edge=(fn,body,options={})=>postJSON(
  `${SUPABASE_URL}/functions/v1/${fn}`,body,
  {...options,key:options.key||`edge:${fn}:${JSON.stringify(body||{})}`});

/* رسالة الخطأ للمستخدم: ما قاله الخادم إن ردّ برفض واضح، و«تعذّر الاتصال» إن لم يصل الطلب
   أو تعطل الخادم. */
export function requestError(e){
  if(e&&e.status>=400&&e.status<500&&e.message) return e.message;
  return "تعذّر الاتصال";
}
