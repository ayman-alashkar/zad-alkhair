/* صاحب الجلسة: يتحقق من رمز Supabase في Authorization ويعيد معرّف المستخدم، أو null.
   المفتاح العام (anon) ليس جلسة، فيُرفض كأي رمز غير صالح. */
import { SB_KEY, SB_URL } from "./config.ts";

export async function sessionUser(req: Request, fetcher: typeof fetch = fetch): Promise<string | null> {
  const auth = req.headers.get("authorization") ?? "";
  if (!/^Bearer \S+$/.test(auth)) return null;
  try {
    const me = await fetcher(`${SB_URL}/auth/v1/user`, { headers: { apikey: SB_KEY, Authorization: auth } });
    if (!me.ok) return null;
    const { id } = await me.json() as { id?: unknown };
    return typeof id === "string" && id ? id : null;
  } catch {
    return null;
  }
}
