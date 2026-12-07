/* المفتاح العام لإشعارات التطبيق، يطلبه المتصفح حين يشترك. ليس سرًّا، لكنه يُقرأ من أسرار Supabase
   مع المفتاح الخاص، فيكون مصدرهما واحدًا. إن لم تُضبط المفاتيح بعد يعيد null، فتُخفي الواجهة الخيار.
   لا يُحفظ الرد في المتصفح: رد «لا مفاتيح» محفوظ كان يخفي القسم بعد إضافتها. التطبيق يطلبه مرة في الجلسة. */
import { pushReady, VAPID_PUBLIC_KEY } from "../_shared/push.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
};

Deno.serve(req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  return new Response(JSON.stringify({ publicKey: pushReady() ? VAPID_PUBLIC_KEY : null }), {
    headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
});
