/* جلسة الحساب العام على هذا الجهاز: رمز الجلسة واسم صاحبها، في zad:account.
   الرمز وحده يكفي للدخول إلى الحساب، فلا يُرسل إلا إلى دوال account_* في القاعدة.
   مشتركة بين الرئيسية والقارئ (المزامنة في الخطوة الثالثة تقرؤها من الاثنين). */
const ACCOUNT_KEY="zad:account";
/* إلى أن تعمل المزامنة لا يظهر «حسابي» إلا لمن فتح التطبيق بـ?account مرة (للتجربة)،
   أو لمن دخل فعلًا. ?noaccount يخفيه. */
const ACCOUNT_BETA_KEY="zad:account-beta";

export function accountSession(){
  try{
    const s=JSON.parse(localStorage.getItem(ACCOUNT_KEY)||"null");
    return s&&typeof s.token==="string"&&/^[0-9a-f]{64}$/.test(s.token)?s:null;
  }catch(_){ return null; }
}
export function accountSave(token,me){
  const s={token,first:me&&me.first_name||"",family:me&&me.family_name||"",providers:me&&me.providers||[],
    birth:me&&me.birth_date||"",gender:me&&me.gender||"",nationality:me&&me.nationality||"",phone:me&&me.phone||"",complete:!me||me.complete!==false};
  try{ localStorage.setItem(ACCOUNT_KEY,JSON.stringify(s)); }catch(_){ }
  return s;
}
export function accountClear(){
  try{ localStorage.removeItem(ACCOUNT_KEY); }catch(_){ }
}
export function accountVisible(){
  try{
    const q=new URLSearchParams(location.search);
    if(q.has("account")) localStorage.setItem(ACCOUNT_BETA_KEY,"1");
    else if(q.has("noaccount")) localStorage.removeItem(ACCOUNT_BETA_KEY);
    return !!accountSession()||localStorage.getItem(ACCOUNT_BETA_KEY)==="1";
  }catch(_){ return !!accountSession(); }
}
