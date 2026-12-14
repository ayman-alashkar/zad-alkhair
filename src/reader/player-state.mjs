/* حالة مشغّل التلاوة التي تتشاركها أقسامه (التشغيل والأزرار والقائمة والاستماع و«ما تيسّر»).
   كانت متغيرات عامة في state.js يعدّلها أي ملف؛ صارت حقولًا في كائن واحد، فيظهر في كل سطر
   أنه يقرأ حالة المشغّل أو يغيّرها (playback.play.current). القيم الأولى المحفوظة على الجهاز
   (القارئ المختار، والتلاوة المتصلة، وقائمة التشغيل) يضعها state.js عند الإقلاع. */
/* نقاط ربط لما يبني فوق المشغّل دون أن يعرفه المشغّل (جلسة التحفيظ في memorize.mjs):
   afterAyah(): بعد انتهاء آية وقبل التالية؛ وعدٌ يُنتظر (السكتة)، وإن أعاد false توقّف الانتقال.
   rangeEnd(): انتهى المقطع (من الآية إلى الآية بتكراره) وتوقفت التلاوة. */
export const playbackHooks = { afterAyah: null, rangeEnd: null };

export const playback = {
  reciter: null,        /* القارئ المختار */
  /* المقطع الجاري: السورة، ومن آية إلى آية، والآية الحالية، والتكرار، والسرعة */
  play: { surah: 1, from: 1, to: 1, current: 1, repeatAyah: 1, repeatAyahLeft: 1, repeatGroup: 1, repeatGroupLeft: 1, repeatSurah: 1, repeatSurahLeft: 1, speed: 1 },
  continuousMode: false, /* التلاوة المتصلة إلى ما بعد المقطع */
  continuousStopRef: null,
  repeatMode: "off",

  /* التلاوات المؤقتة (ملف للسورة وتوقيت لكل آية) */
  activeSegment: null,
  activeTimingRows: null,
  activeTimingSurah: 0,
  segmentAdvancing: false,
  mp3ReadsPromise: null,

  /* طلب التشغيل الجاري وإعادة المحاولة عند تعثّر الملف */
  playbackRequestId: 0,
  playbackWanted: false,
  audioRetryTimer: null,
  audioRetryKey: "",
  audioRetryCount: 0,
  resumeAt: 0,
  lastPlayingAt: 0,

  /* ما يُهيَّأ مسبقًا للآية أو السورة التالية، والبسملة قبل السورة */
  primedEveryAyahSrc: "",
  primedTimedSurahSrc: "",
  pendingSurahBasmala: false,
  basmalaFallbackTarget: null,

  /* مؤقت النوم */
  sleepTimerId: null,
  sleepDeadline: 0,
  sleepAfterSurah: false,

  /* شريط التقدّم يُسحب الآن (لا يُحدَّث من الصوت أثناء السحب) */
  progressSeeking: false,

  /* رواية غير حفص: ملفات الآيات الباقية من المقطع، وأول ملف فيه */
  riwayaRest: [],
  riwayaFirst: "",

  /* صفحة الاستماع: ما يُشغَّل بعد تحميل القارئ، والموضع الذي يُنتقل إليه بعد تحميل الملف،
     والسورة أو المقطع المطلوب من الرابط */
  listenPending: null,
  listenSeekAfterLoad: null,
  listenTarget: null,

  /* سورة شُغّلت من «المفضلة» أو «المنزّلة»: تتبعها التي بعدها في ترتيب المستخدم (اقتراح أيمن).
     seqKind: "f" أو "d"، للوسم فوق اسم السورة ورسائل الأطراف. */
  seqList: null,
  seqKind: "",
  /* قائمة التشغيل */
  playbackQueue: [],
  queueActive: false,
  queueIndex: -1,
};
