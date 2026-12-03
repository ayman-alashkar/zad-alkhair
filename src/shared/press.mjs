/* التفاعل الموحّد للأزرار: أثر ضغطة واحد، وحالة انتظار لما يتصل بالخادم.

   أثر الضغطة: :active وحده لا يظهر على الهاتف في لمسة سريعة، فيُضاف الصنف zk-down عند
   اللمس ويبقى لحظة تُرى. الشكل نفسه في CSS، لكل الأزرار والروابط وخلايا الأجزاء.

   الانتظار: busy(زر، وعد) يعطّل الزر ويُظهر دائرة مكان نصه حتى يرجع الخادم، ثم يعيده كما كان.
   يُلفّ به طلب الخادم وحده، لا ما قبله: فإن سأل الزر تأكيدًا أولًا لا تدور الدائرة والسؤال مفتوح. */

const PRESS_TARGET='button,a,summary,[role="button"],.cell';
const PRESS_MS=220;

export function pressFx(el){
  el.classList.add("zk-down");
  clearTimeout(el._zkDown);
  el._zkDown=setTimeout(()=>el.classList.remove("zk-down"),PRESS_MS);
}

/* مرة واحدة لكل الصفحة: مستمع واحد يكفي لكل زر، حتى ما يُرسم لاحقًا. */
export function installPress(root=document){
  if(!root||root._zkPress) return;
  root._zkPress=true;
  root.addEventListener("pointerdown",e=>{
    const el=e.target&&e.target.closest&&e.target.closest(PRESS_TARGET);
    if(el&&!el.disabled&&el.getAttribute("aria-disabled")!=="true") pressFx(el);
  },{capture:true,passive:true});
}

/* يعطّل الزر ويُظهر الانتظار، ويعيد دالة ترجعه كما كان. لا يفعل شيئًا لزر غير موجود أو منتظر أصلًا. */
export function holdBusy(button){
  if(!button||!button.isConnected||button.classList.contains("zk-wait")) return ()=>{};
  const wasDisabled=button.disabled;
  button.classList.add("zk-wait");
  button.disabled=true;
  button.setAttribute("aria-busy","true");
  return ()=>{
    button.classList.remove("zk-wait");
    button.disabled=wasDisabled;
    button.removeAttribute("aria-busy");
  };
}

/* الزر منتظر ما دام الوعد قائمًا، ثم يُعاد الوعد نفسه بنتيجته أو خطئه. */
export async function busy(button,promise){
  const release=holdBusy(button);
  try{ return await promise; }
  finally{ release(); }
}

/* مثل busy، لكن لدالة كاملة. لما يكون الطلب كله اتصالًا بالخادم دون سؤال قبله. */
export function withPending(button,fn){
  return busy(button,Promise.resolve().then(fn));
}
