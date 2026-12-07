/* معرّف هذا المتصفح (لطلب الدخول بتيليغرام فقط)، والمشرف والعضو في الختمة المفتوحة.
   الهوية في الختمات هي الحساب: الخادم يعرف صاحب الجلسة، ولا شيء يُحفظ في الجهاز لكل ختمة. */
import { appState } from "./app-state.mjs";

/* معرّف عشوائي ثابت لهذا المتصفح: يربط طلب الدخول بتيليغرام بالمتصفح الذي بدأه. */
export function deviceId(){
  let d=localStorage.getItem("zad:device");
  if(!d){
    d=(crypto.randomUUID?crypto.randomUUID():
       Date.now().toString(36)+Math.random().toString(36).slice(2,12));
    localStorage.setItem("zad:device",d);
  }
  return d;
}

/* المشرف: مالك الختمة، كما يقوله الخادم في عضوية صاحب الجلسة. */
export const isOrganizer=()=>!!(appState.viewer&&appState.state&&appState.state.me&&appState.state.me.organizer);
export const memberOf=id=>((appState.state&&appState.state.members)||[]).find(m=>m.id===id);
