/* حالة التطبيق التي تتشاركها أقسامه.
   كانت متغيرات عامة يعدّلها أي ملف؛ صارت حقولًا في كائن واحد، فيظهر في كل سطر أنه
   يقرأ الحالة المشتركة أو يغيّرها (appState.code)، ويُعرف من يملك ماذا. */
export const appState = {
  /* الختمة المفتوحة */
  code: "",          /* رمزها، كما في #ABCD */
  peekId: "",        /* أو معرّفها العام حين تُتصفَّح ختمة خاصة من بطاقتها دون رمزها (#p:<id>) */
  state: null,       /* بياناتها كما أعادتها khatmah_view */
  viewer: null,      /* عضوية صاحب الحساب فيها {id, name}، أو null للزائر */
  selected: null,    /* الجزء المحدد في الحوار */
  screen: "boot",    /* boot | home | create | share | main | notfound */
  mine: null,        /* «ختماتي» من الخادم (session.mjs، loadMine) */
  channel: undefined,/* قناة تذكير صاحب الحساب (my_channel)، تُسأل مرة لكل فتح للختمة */

  /* الختمات العامة في شاشة البداية */
  publicKhatmahs: [],
  publicKhatmahsLoaded: false,
  publicKhatmahsLoading: false,
  publicKhatmahsError: false,

  /* اختيارات الصفحة الرئيسية للختمة، تبقى كما هي حين يُعاد رسمها بعد كل تحديث */
  juzFilter: "all",
  peopleOpen: false,
};
