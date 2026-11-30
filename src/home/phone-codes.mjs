/* رموز الاتصال الدولية لخانة الهاتف في «حسابي»: الدول العربية أولًا، ثم الدول التي يكثر
   فيها العرب، ثم البقية بالترتيب الأبجدي. والرمز المختار أولًا يُقدَّر من منطقة الجهاز الزمنية. */
export const PHONE_CODES=[
  ["SY","سوريا","963"],["SA","السعودية","966"],["EG","مصر","20"],["JO","الأردن","962"],["LB","لبنان","961"],
  ["PS","فلسطين","970"],["IQ","العراق","964"],["AE","الإمارات","971"],["KW","الكويت","965"],["QA","قطر","974"],
  ["BH","البحرين","973"],["OM","عُمان","968"],["YE","اليمن","967"],["LY","ليبيا","218"],["TN","تونس","216"],
  ["DZ","الجزائر","213"],["MA","المغرب","212"],["SD","السودان","249"],["MR","موريتانيا","222"],["SO","الصومال","252"],
  ["DJ","جيبوتي","253"],["KM","جزر القمر","269"],
  ["TR","تركيا","90"],["DE","ألمانيا","49"],["SE","السويد","46"],["NL","هولندا","31"],["FR","فرنسا","33"],
  ["GB","المملكة المتحدة","44"],["US","الولايات المتحدة","1"],["CA","كندا","1"],["JP","اليابان","81"],
  ["MY","ماليزيا","60"],["ID","إندونيسيا","62"],["PK","باكستان","92"],["IN","الهند","91"],["BD","بنغلاديش","880"],
  ["AT","النمسا","43"],["BE","بلجيكا","32"],["CH","سويسرا","41"],["DK","الدنمارك","45"],["NO","النرويج","47"],
  ["FI","فنلندا","358"],["IT","إيطاليا","39"],["ES","إسبانيا","34"],["GR","اليونان","30"],["CY","قبرص","357"],
  ["IE","أيرلندا","353"],["AU","أستراليا","61"],["NZ","نيوزيلندا","64"],["BR","البرازيل","55"],["AR","الأرجنتين","54"],
  ["CN","الصين","86"],["KR","كوريا الجنوبية","82"],["SG","سنغافورة","65"],["IR","إيران","98"],["AF","أفغانستان","93"],
  ["AZ","أذربيجان","994"],["KZ","كازاخستان","7"],["RU","روسيا","7"],["UA","أوكرانيا","380"],["NG","نيجيريا","234"],
  ["SN","السنغال","221"],["TD","تشاد","235"],["ER","إريتريا","291"],["ET","إثيوبيا","251"],["KE","كينيا","254"],
  ["ZA","جنوب أفريقيا","27"]
];

const ZONE_COUNTRY={
  "Asia/Damascus":"SY","Asia/Riyadh":"SA","Africa/Cairo":"EG","Asia/Amman":"JO","Asia/Beirut":"LB","Asia/Gaza":"PS",
  "Asia/Hebron":"PS","Asia/Baghdad":"IQ","Asia/Dubai":"AE","Asia/Kuwait":"KW","Asia/Qatar":"QA","Asia/Bahrain":"BH",
  "Asia/Muscat":"OM","Asia/Aden":"YE","Africa/Tripoli":"LY","Africa/Tunis":"TN","Africa/Algiers":"DZ",
  "Africa/Casablanca":"MA","Africa/Khartoum":"SD","Africa/Nouakchott":"MR","Europe/Istanbul":"TR","Europe/Berlin":"DE",
  "Europe/Stockholm":"SE","Europe/Amsterdam":"NL","Europe/Paris":"FR","Europe/London":"GB","Asia/Tokyo":"JP",
  "Asia/Kuala_Lumpur":"MY","Asia/Jakarta":"ID","Asia/Karachi":"PK","Asia/Kolkata":"IN","Asia/Dhaka":"BD",
  "Europe/Vienna":"AT","Europe/Brussels":"BE","Europe/Zurich":"CH","Europe/Copenhagen":"DK","Europe/Oslo":"NO",
  "Europe/Rome":"IT","Europe/Madrid":"ES","Australia/Sydney":"AU","America/Toronto":"CA","America/New_York":"US"
};
export function guessCountry(){
  try{
    const zone=Intl.DateTimeFormat().resolvedOptions().timeZone||"";
    if(ZONE_COUNTRY[zone]) return ZONE_COUNTRY[zone];
    if(zone.startsWith("America/")) return "US";
  }catch(_){ }
  return "SY";
}
/* ‎+963944000111‎ ← ["SY","944000111"]؛ أطول رمز مطابق يغلب، والدولة المحفوظة قبل غيرها إن تساوى الرمز. */
export function splitPhone(phone,preferred){
  const digits=String(phone||"").replace(/^\+/,"");
  let best=null;
  for(const [iso,,code] of PHONE_CODES){
    if(!digits.startsWith(code)) continue;
    if(!best||code.length>best[2].length||(code.length===best[2].length&&iso===preferred)) best=[iso,,code];
  }
  return best?[best[0],digits.slice(best[2].length)]:[preferred||guessCountry(),""];
}
/* الرقم المكتوب ← الصيغة الدولية، أو "" إن لم يصلح. تُقبل الأرقام العربية، ويُحذف الصفر في أوله. */
export function joinPhone(iso,local){
  const entry=PHONE_CODES.find(c=>c[0]===iso);
  if(!entry) return "";
  const digits=String(local||"").replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-0x660)).replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-0x6F0))
    .replace(/\D/g,"").replace(/^0+/,"");
  const full=entry[2]+digits;
  return digits.length>=6&&full.length<=15?"+"+full:"";
}
