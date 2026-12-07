/* ============================================================
   send-completions — عامل طابور إشعارات اكتمال الختمة. يستدعيه cron
   (وتستدعيه القاعدة فور الاكتمال)، فيرسل ما حُجز في notification_deliveries.
   ============================================================ */

import { inboxText } from "../_shared/text.ts";
import { CRON_SECRET } from "../_shared/config.ts";
import { donePush, doneText } from "../_shared/completion.ts";
import { deliver } from "../_shared/deliver.ts";
import { navRows } from "../_shared/links.ts";
import { loginToken, rpc } from "../_shared/supabase.ts";
import { pause, sendMessage } from "../_shared/telegram.ts";

/* رسالة بزرّي «افتح زاد الخير» (على الختمة) و«افتح المصحف» */
async function send(chat: number, text: string, code?: string) {
  return sendMessage(chat, text, navRows(code, await loginToken(chat)));
}

Deno.serve(async (req) => {
  if (!CRON_SECRET || req.headers.get("x-cron-secret") !== CRON_SECRET)
    return new Response("forbidden", { status: 403 });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  let jobs;
  try { jobs = await rpc("claim_completion_notifications"); }
  catch (error) {
    console.error("completion claim failed", String(error));
    return Response.json({ok:false,error:"claim failed"}, {status:503});
  }
  let sent=0, blocked=0, failed=0;
  for (const job of jobs ?? []) {
    const result = await deliver(job, chat => send(chat, doneText(job), job.code), donePush(job, job.code), "",
      { kind: "done_khatmah", code: job.code, body: inboxText(doneText(job)), key: `delivery:${job.deliveryId}` });
    if (result.ok) sent++;
    else if (result.permanent) blocked++;
    else failed++;
    try {
      await rpc("notification_finish", {
        p_delivery:job.deliveryId, p_ok:result.ok, p_permanent:result.permanent
      });
    } catch { failed++; }
    await pause(60);
  }
  console.log("completion deliveries", {sent,blocked,failed});
  return Response.json({ok:failed===0,sent,blocked,failed}, {status:failed?503:200});
});
