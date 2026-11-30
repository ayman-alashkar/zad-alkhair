# مصادر بيانات البطاقة على مستوى الآية والصفحة والسورة

`center-ayah.json.gz`: جداول من قاعدة بيانات القرآن الكريم لمركز تفسير للدراسات القرآنية (`quran.db`، ترخيص CC BY 4.0، البصمة في الملف)، كما هي بلا تعديل:

| في اللقطة | الجدول والعمود | الناتج |
|---|---|---|
| `mukhtasar` | `QuranTafseer.Mukhtasarar` | `data/tafsir/al-mukhtasar/` |
| `saadi` | `tafsir_saadi.tafsir` | `data/tafsir/al-saadi/` |
| `irab` | `ayah_content_irab.irabAyah1` | `data/i3rab/markaz-tafsir/` |
| `nuzool` | `ayah_content_nozool.nozoolInfo` | `data/nuzool.json` (201 آية) |
| `fawaed` | `mokhtasar_fawaed.content` | `data/fawaed.json` (604 صفحة) |
| `goals` | `surah_content.surahGoals` | `data/surah-goals.json` |
| `baghawi` | `tafsir_baghawy.tafsir` | `data/tafsir/al-baghawi/` |

يبنيها `scripts/build-card-data.mjs` (ومعه `--check`)، على نمط `data/tafsir/al-wajeez`: ملف لكل سورة فيه نص كل آية وبصمته، ومعه `index.json` و`manifest.json`. النص حرفي؛ التغيير الوحيد توحيد نهايات الأسطر وحذف المسافات في الطرفين، وحذف «• » من أول كل فائدة. في المختصر علامات `_…_` حول الكلمات المفسَّرة، تبقى كما هي ويحوّلها العرض إلى إبراز.

التفسير الثالث في البطاقة هو «الوجيز»، الموجود أصلًا في `data/tafsir/al-wajeez`، ويُعرض باسمه نفسه.

**الإذن:** القاعدة منشورة من المركز بترخيص CC BY 4.0، والإذن بعرض هذه الكتب في زاد الخير متوفر (أيمن، 2026-11-26). الإسناد للمركز في كل بطاقة.

حجمها مضغوطًا: المختصر 0.9MB، السعدي 2.4MB، الإعراب 2.1MB، والملفات الصغيرة معًا نحو 0.3MB.

`qul-qurtubi.json.gz`: «الجامع لأحكام القرآن» للقرطبي من مكتبة QUL لترتيل (qul.tarteel.ai/resources/tafsir/23)، منقولًا من نسختها المنشورة في github.com/spa5k/tafsir_api (الإيداع 311a038b)، وطابقنا عيّنات منه بنص ترتيل الحالي. الإذن من ترتيل يشمل تفاسير QUL (أيمن، 2026-11-30). الناتج `data/tafsir/al-qurtubi/`. الحواشي فيه بين [[…]] تُعرض حاشية صغيرة.

في البغوي والقرطبي آيات يجمعها التفسير في نص واحد: النص مع أولاها، وفي البقية `{"same": رقم أولاها}`، وتذكر البطاقة أنه تفسير الآيات معًا.

حجمهما مضغوطًا: البغوي 3.9MB، القرطبي 8.0MB.
