// Service role exists only in the managed function environment, never the app.
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
const reply = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers });
Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("", { headers });
  if (request.method !== "POST") return reply(405, { error: "method" });
  const url = Deno.env.get("SUPABASE_URL")!,
    anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const auth = createClient(url, anon, {
    global: {
      headers: { Authorization: request.headers.get("Authorization") || "" },
    },
    auth: { persistSession: false },
  });
  const {
    data: { user },
    error,
  } = await auth.auth.getUser();
  if (error || !user) return reply(401, { error: "請先登入" });
  // Reauthenticate before destructive deletion, not just a refreshed old session.
  if (
    !user.last_sign_in_at ||
    Date.now() - Date.parse(user.last_sign_in_at) > 10 * 60 * 1000
  )
    return reply(403, { error: "請重新登入後，在 10 分鐘內完成刪除" });
  if (Number(request.headers.get("content-length") || 0) > 100)
    return reply(413, { error: "request too large" });
  const raw = await request.text();
  if (raw.length > 100) return reply(413, { error: "request too large" });
  try {
    if (JSON.parse(raw).confirm !== "DELETE_MY_ACCOUNT")
      return reply(400, { error: "請確認刪除帳號" });
  } catch {
    return reply(400, { error: "format" });
  }
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const jwt = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const revoked = await admin.auth.admin.signOut(jwt, "global");
  if (revoked.error) return reply(500, { error: "登出其他裝置未完成，請稍後重試" });
  const result = await admin.auth.admin.deleteUser(user.id);
  if (result.error) return reply(500, { error: "刪除未完成，請聯絡客服" });
  return reply(200, { deleted: true });
});
