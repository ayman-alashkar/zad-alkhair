-- مستخدما Supabase Auth اللذان أنشأتهما تجربتا الدخول صباح ٣ ديسمبر (دخول تيليغرام الرسمي،
-- ثم زر البوت عبر telegram-idp)، قبل إطلاق الحساب، حتى يبدأ الحساب نظيفًا (طلب أيمن).
-- لا ملفات ولا بيانات لهما في private.profiles أو private.account_data.
delete from auth.users where id in (
  '49e92190-bb51-42db-9c6e-415a0ed0d114',
  '1be42bdb-0435-4f1f-8889-ef813699849b'
);
