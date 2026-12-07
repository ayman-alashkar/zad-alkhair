/* الرجوع إلى صفحة الختمات، وتنظيف رابط الدخول القديم من عنوان الصفحة. */
import { appState } from "./app-state.mjs";
import { closeLayer } from "./ui.mjs";
import { zkReplaceHash } from "./session.mjs";
import { loadPublicKhatmahs } from "./dialogs.mjs";
import { render } from "./views.mjs";

/* أزرار رسائل البوت القديمة تحمل رمز دخول للجهاز (?login=…). الهوية صارت الحساب، فيُحذف الرمز
   من العنوان دون أن يُستعمل، حتى لا يبقى ظاهرًا أو يُنسخ مع الرابط. */
export function dropLoginToken(){
  try{
    const url=new URL(location.href);
    if(!url.searchParams.has("login")) return;
    url.searchParams.delete("login");
    history.replaceState(history.state,"",url.href);
  }catch(_){ }
}

/* الرجوع إلى صفحة الختمات لا يغيّر الختمة النشطة: إن اختار القارئ «الختمات» لاحقًا رجع إليها. */
export function goHome(){
  closeLayer();
  zkReplaceHash("");appState.code="";appState.state=null;appState.viewer=null;appState.screen="home";render();
  loadPublicKhatmahs(true);
}
