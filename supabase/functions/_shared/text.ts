/* أدوات النص في الرسائل. */

const AR = "٠١٢٣٤٥٦٧٨٩";

/* الأرقام العربية الهندية */
export const ar = (value: number | string) =>
  String(value).replace(/\d/g, (digit) => AR[+digit]);

/* تهريب HTML لرسائل تيليغرام (parse_mode: HTML) */
export const esc = (value: unknown) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;");

const MONTHS = [
  "كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران",
  "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول",
];

/* تاريخ ميلادي ثم هجري (أم القرى): «١٢ آذار، ٢٢ رمضان» */
export function fmtDate(iso: string) {
  const date = new Date(`${iso}T12:00:00Z`);
  const gregorian = `${ar(date.getUTCDate())} ${MONTHS[date.getUTCMonth()]}`;
  let hijri = "";
  try {
    hijri = date.toLocaleDateString("ar-SA-u-ca-islamic-umalqura", {
      day: "numeric",
      month: "long",
      timeZone: "UTC",
    });
  } catch {
    /* التقويم الميلادي يبقى متاحًا. */
  }
  return hijri ? `${gregorian}، ${hijri}` : gregorian;
}

/* حدود الأجزاء الثلاثين */
export const JUZ = [
  "الفاتحة ١ – البقرة ١٤١", "البقرة ١٤٢ – ٢٥٢", "البقرة ٢٥٣ – آل عمران ٩٢", "آل عمران ٩٣ – النساء ٢٣",
  "النساء ٢٤ – ١٤٧", "النساء ١٤٨ – المائدة ٨١", "المائدة ٨٢ – الأنعام ١١٠", "الأنعام ١١١ – الأعراف ٨٧",
  "الأعراف ٨٨ – الأنفال ٤٠", "الأنفال ٤١ – التوبة ٩٢", "التوبة ٩٣ – هود ٥", "هود ٦ – يوسف ٥٢",
  "يوسف ٥٣ – إبراهيم ٥٢", "الحجر ١ – النحل ١٢٨", "الإسراء ١ – الكهف ٧٤", "الكهف ٧٥ – طه ١٣٥",
  "الأنبياء ١ – الحج ٧٨", "المؤمنون ١ – الفرقان ٢٠", "الفرقان ٢١ – النمل ٥٥", "النمل ٥٦ – العنكبوت ٤٥",
  "العنكبوت ٤٦ – الأحزاب ٣٠", "الأحزاب ٣١ – يس ٢٧", "يس ٢٨ – الزمر ٣١", "الزمر ٣٢ – فصلت ٤٦",
  "فصلت ٤٧ – الجاثية ٣٧", "الأحقاف ١ – الذاريات ٣٠", "الذاريات ٣١ – الحديد ٢٩", "المجادلة ١ – التحريم ١٢",
  "الملك ١ – المرسلات ٥٠", "النبأ ١ – الناس ٦",
];

/* نصّ رسالة تيليغرام كما يُحفظ في صفحة «الإشعارات»: بلا تنسيق، وبلا سطر «🕌 زاد الخير» الأول (الصفحة
   في التطبيق نفسه)، والروابط [[النص|الرابط]] تصير في الصفحة روابط داخل التطبيق.
   cut: ما بعده لا يُنقل (سؤال الخاطرة وزرّاه لا يعملان إلا في تيليغرام). */
export function inboxText(html: string, cut?: string) {
  let text = String(html ?? "");
  if (cut && text.includes(cut)) text = text.slice(0, text.indexOf(cut));
  text = text.replace(/^🕌[^\n]*\n+/, "")
    .replace(/<a\s+href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, (_, href, label) => `[[${label.replace(/<[^>]+>/g, "")}|${href}]]`)
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  return text.replace(/\n{3,}/g, "\n\n").trim();
}
