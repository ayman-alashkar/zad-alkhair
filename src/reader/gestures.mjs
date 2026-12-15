/* الضغطات على كلمات الصفحة: تعلن ما حدث ولا تقرّر ما يُفعل به.
   onGesture(نوع، دالة) يسجّل من يستجيب. الأنواع:
     tap        ضغطة قصيرة
     doubleTap  ضغطتان سريعتان على الآية نفسها (لا تُعلن إلا إن سُجّل لها مستجيب؛
                وإلا فالثانية ضغطة قصيرة كما كانت)
     longPress  ضغطة مطوّلة
   تصل كل دالة بـ {ayah, gi, anchor, word, target, point, event}. ayah «سورة:آية»، وgi رقم
   الكلمة الثابت أو null، وanchor عنصر الآية للتظليل وتموضع الأدوات (ayah-marks.mjs)،
   وtarget العنصر الذي تحت الإصبع فعلًا (pointTarget). */
import { ayahAt } from "./ayah-marks.mjs";

const LONG_PRESS_MS=520;
const DOUBLE_TAP_MS=350;
const MOVE_TOLERANCE=10;

const listeners={tap:[],doubleTap:[],longPress:[]};
export function onGesture(type,fn){
  if(!listeners[type])throw new Error("unknown gesture "+type);
  listeners[type].push(fn);
}
function emit(type,detail){ for(const fn of listeners[type])fn(detail); }

/* العنصر الذي تحت نقطة الضغط. حروف خط المصحف في الشاشات الكبيرة ترتفع قليلًا فوق صندوق
   كلمتها، فتغطي أسفل كلمات السطر الذي فوقها، والمتصفح يعطي الضغطة لكلمة السطر الأدنى (كانت
   الضغطة على آية تحدد الآية التي تحتها). فإن لم يحوِ صندوقُ الكلمة المعلنة النقطةَ، تؤخذ الكلمة
   التي يحويها صندوقها من بين العناصر تحت النقطة. */
const wordOf=n=>n?.closest?.("[data-gi]")||n?.closest?.("[data-ayah]")||null;
function pointTarget(e){
  const t=e.target,word=wordOf(t);
  if(!word?.getBoundingClientRect||typeof document==="undefined"||!document.elementsFromPoint)return t;
  const holds=el=>{const r=el.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<r.right&&e.clientY>=r.top&&e.clientY<r.bottom};
  if(holds(word))return t;
  for(const el of document.elementsFromPoint(e.clientX,e.clientY)){
    const w=wordOf(el);
    if(w&&w!==word&&holds(w))return el;
  }
  return t;
}
/* يربط الضغطات بعنصر يحوي الصفحات (المسار)، مرة واحدة. */
export function bindGestures(root){
  let start=null,moved=false,longTriggered=false,longTimer=null,lastTap=null;
  const hit=(e,point)=>{const target=pointTarget(e),at=ayahAt(target);return at&&{...at,target,point,event:e}};
  root.addEventListener("pointerdown",e=>{
    const at=hit(e,{x:e.clientX,y:e.clientY});
    clearTimeout(longTimer);moved=false;longTriggered=false;start=at&&at.point;
    if(!at)return;
    longTimer=setTimeout(()=>{
      if(moved)return;
      longTriggered=true;emit("longPress",at);
    },LONG_PRESS_MS);
  });
  root.addEventListener("pointermove",e=>{
    if(start&&Math.hypot(e.clientX-start.x,e.clientY-start.y)>MOVE_TOLERANCE){moved=true;clearTimeout(longTimer)}
  });
  root.addEventListener("pointerup",()=>clearTimeout(longTimer));
  root.addEventListener("pointercancel",()=>clearTimeout(longTimer));
  root.addEventListener("click",e=>{
    // هدف الضغطة ثابت قبل ظهور الأدوات، فلا تصير الضغطة التي تحدد الآية ضغطًا على أداة جديدة.
    if(moved||longTriggered)return;
    const at=hit(e,{x:e.clientX,y:e.clientY});
    if(!at)return;
    const now=Date.now();
    if(listeners.doubleTap.length&&lastTap&&lastTap.ayah===at.ayah&&now-lastTap.at<DOUBLE_TAP_MS){
      lastTap=null;emit("doubleTap",at);return;
    }
    lastTap={ayah:at.ayah,at:now};
    emit("tap",at);
  });
}
