/* الرجوع إلى صفحة الختمات، والدخول إلى الحساب بلا خطوات (رابط البوت، والانتقال من النظام القديم). */
import { SB_URL, accountSession } from "../shared/account-session.mjs";
import { appState } from "./app-state.mjs";
import { deviceId } from "./identity.mjs";
import { accountQuietSignIn } from "./my-account.mjs";
import { closeLayer, toast } from "./ui.mjs";
import { zkReplaceHash } from "./session.mjs";
import { loadPublicKhatmahs } from "./dialogs.mjs";
import { render } from "./views.mjs";

/* رمز الدخول في زر «افتح زاد الخير» برسالة البوت (?login=…): يُحذف من العنوان فورًا حتى لا يبقى
   ظاهرًا أو يُنسخ مع الرابط. */
export function takeLoginToken(){
  try{
    const url=new URL(location.href);
    const token=url.searchParams.get("login");
    if(token===null) return "";
    url.searchParams.delete("login");
    history.replaceState(history.state,"",url.href);
    return /^[0-9a-f]{36}$/.test(token)?token:"";
  }catch(_){ return ""; }
}

/* الدخول إلى الحساب بلا خطوات، عند فتح التطبيق بلا حساب:
   - من زر رسالة البوت: رابطه الشخصي يُدخل صاحبه حسابه.
   - من جهاز كان يدخل الختمات باسمه (فترة الانتقال): معرّفه المسجّل على عضوية مربوطة بتيليغرام
     يُدخل صاحبها حسابه، أو يُنشأ له، فيجد أجزاءه كما تركها. يُحاوَل مرة واحدة للجهاز.
   الخادم يتحقق ويصدر رمز هوية تيليغرام (telegram-idp)، والمتصفح يعطيه Supabase Auth. */
const LEGACY_DONE="zad:legacy-account";
function legacyCandidate(){
  try{
    if(localStorage.getItem(LEGACY_DONE)||!localStorage.getItem("zad:device")) return false;
    for(let i=0;i<localStorage.length;i++) if((localStorage.key(i)||"").startsWith("zad:viewer:")) return true;
  }catch(_){ }
  return false;
}
/* جهاز دخل صاحبه حسابه لا يُنقل بعد ذلك صامتًا: الخروج منه خروج، لا دخول بعضوية قديمة عليه. */
export function legacyDone(){ try{ localStorage.setItem(LEGACY_DONE,"1"); }catch(_){ } }
export async function quietAccount(token){
  if(accountSession()){ legacyDone(); return; }
  const path=token?"/link":legacyCandidate()?"/legacy":"";
  if(!path) return;
  let d=null;
  try{
    const r=await fetch(`${SB_URL}/functions/v1/telegram-idp${path}`,{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify(token?{token}:{device:deviceId()})});
    d=await r.json();
  }catch(_){ return; }
  const done=legacyDone;
  if(!d||!d.ok||!d.id_token){ if(path==="/legacy"&&d&&d.why!=="busy") done(); return; }
  try{ await accountQuietSignIn(d.id_token); }catch(_){ return; }
  if(path==="/legacy"){ done(); toast("صار لك حساب في زاد الخير، تجده في «حسابي»"); }
}

/* الرجوع إلى صفحة الختمات لا يغيّر الختمة النشطة: إن اختار القارئ «الختمات» لاحقًا رجع إليها. */
export function goHome(){
  closeLayer();
  zkReplaceHash("");appState.code="";appState.peekId="";appState.state=null;appState.viewer=null;appState.screen="home";render();
  loadPublicKhatmahs(true);
}
