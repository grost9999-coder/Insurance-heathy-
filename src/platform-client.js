import { googleStorage, callbackCode } from "./google-auth.js";
import { resolveRegion } from "../supabase/functions/_shared/region-geometry.mjs";
import { toDraft } from "../supabase/functions/policy-vision/extraction.mjs";
import { createClient } from "@supabase/supabase-js";
const REGIONS = [
  "臺北市",
  "新北市",
  "桃園市",
  "臺中市",
  "臺南市",
  "高雄市",
  "基隆市",
  "新竹市",
  "嘉義市",
  "新竹縣",
  "苗栗縣",
  "彰化縣",
  "南投縣",
  "雲林縣",
  "嘉義縣",
  "屏東縣",
  "宜蘭縣",
  "花蓮縣",
  "臺東縣",
  "澎湖縣",
  "金門縣",
  "連江縣",
];
function publicKey(key) {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return true;
  try {
    const body = JSON.parse(
      atob(key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")),
    );
    return body.role === "anon";
  } catch {
    return false;
  }
}
function checked(result) {
  if (result.error) throw Error(result.error.message || "連線失敗");
  return result.data;
}
class Platform {
  constructor(config) {
    if (
      !config?.enabled ||
      !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(config.url) ||
      !publicKey(config.publishableKey)
    )
      throw Error("會員平台尚未啟用");
    this.config = config;
    this.oauthStore = config.googleEnabled ? globalThis.sessionStorage : null;
    const oauthAuth = config.googleEnabled ? { persistSession: true, flowType: 'pkce', storage: googleStorage(this.oauthStore), storageKey: 'policy-member-auth-'+crypto.randomUUID() } : {};
    this.db = createClient(config.url, config.publishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        ...oauthAuth,
      },
    });
    this.user = null;
  }
  async startGoogle(native=false) {
    if (!this.config.googleEnabled || !this.oauthStore) throw Error('Google 登入尚未啟用');
    const redirectTo = native ? 'com.hanben.policycheckup://auth/callback' : this.config.oauthRedirectURL;
    if (!native && redirectTo !== 'https://policy-checkup-friends-hanben.grost9999.chatgpt.site/') throw Error('登入回跳網址尚未設定');
    this.oauthStore.setItem('policy-google-pending',JSON.stringify({redirectTo,expires:Date.now()+600000}));
    try {
      const data=checked(await this.db.auth.signInWithOAuth({provider:'google',options:{redirectTo,skipBrowserRedirect:true,scopes:'openid email profile',queryParams:{prompt:'select_account'}}}));
      const url=new URL(data.url);
      if(url.origin!==this.config.url||url.pathname!=='/auth/v1/authorize')throw Error('登入網址不符');
      return {url:url.href,redirectTo};
    } catch(error) { this.oauthStore.removeItem('policy-google-pending');throw error; }
  }
  async completeGoogle(raw) {
    let pending;try { pending=JSON.parse(this.oauthStore?.getItem('policy-google-pending')||'null'); } catch {}
    if(!pending||pending.expires<Date.now()){this.oauthStore?.removeItem('policy-google-pending');throw Error('登入已逾時，請重新按 Google 登入');}
    try {
      const code=callbackCode(raw,pending.redirectTo);
      const data=checked(await this.db.auth.exchangeCodeForSession(code));
      if(!data.user?.email_confirmed_at||data.user.is_anonymous)throw Error('Google 帳號尚未完成驗證');
      this.user=data.user;return this.user;
    } finally { this.oauthStore.removeItem('policy-google-pending');this.oauthStore.removeItem('policy-google-pkce:verifier'); }
  }
  async signIn(email, password) {
    const data = checked(
      await this.db.auth.signInWithPassword({ email, password }),
    );
    this.user = data.user;
    return this.user;
  }
  async register(email, password) {
    if (password.length < 12) throw Error("帳號密碼至少 12 個字元");
    const data = checked(await this.db.auth.signUp({ email, password }));
    this.user = data.session ? data.user : null;
    return data;
  }
  async sendCode(email) {
    checked(
      await this.db.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false },
      }),
    );
  }
  async resendRegistrationCode(email) {
    checked(await this.db.auth.resend({ type: "signup", email }));
  }
  async verifyCode(email, token) {
    if (!/^[0-9]{6,10}$/.test(token)) throw Error("請輸入信件中的完整數字驗證碼");
    const data = checked(
      await this.db.auth.verifyOtp({ email, token, type: "email" }),
    );
    this.user = data.user;
    return this.user;
  }
  async changeAccountPassword(password) {
    if (password.length < 12) throw Error("帳號密碼至少 12 個字元");
    checked(await this.db.auth.updateUser({ password }));
  }
  async signOut() {
    try {
      checked(await this.db.auth.signOut({ scope: "local" }));
    } finally {
      this.user = null;
      this.oauthStore?.removeItem('policy-google-pending');
      this.oauthStore?.removeItem('policy-google-pkce:verifier');
    }
  }
  uid() {
    if (!this.user) throw Error("請先登入會員");
    return this.user.id;
  }
  async visionJobs(request) {
    this.uid();
    // Consent belongs to each submission, never to account registration.
    if (request.action === 'submit' && (request.consent !== true || request.redacted !== true || request.retentionConsent !== true))
      throw Error('請先遮蔽個資，並同意這一頁的雲端辨識與最多 24 小時暫存');
    const out = await this.db.functions.invoke('policy-vision-jobs', { body: request });
    if (out.error) {
      let detail; try { detail = await out.error.context?.json(); } catch {}
      throw Error(detail?.error || '雲端任務連線失敗，請稍後更新狀態');
    }
    return out.data;
  }
  async entitlement() {
    this.uid();
    const [staff, ent] = await Promise.all([
      this.db.rpc("is_platform_staff"),
      this.db
        .from("advisor_entitlements")
        .select("verified,subscription_status,expires_at")
        .eq("user_id", this.uid())
        .maybeSingle(),
    ]);
    return {
      staff: checked(staff),
      entitlement: checked(ent),
      paid: checked(
        await this.db.rpc("is_paid_advisor", { target: this.uid() }),
      ),
    };
  }
  async questions(moderate = false) {
    this.uid();
    let q = this.db
      .from("insurance_questions")
      .select("id,title,body,author_id,status,created_at")
      .order("created_at", { ascending: false })
      .limit(50);
    if (moderate) q = q.eq("status", "pending");
    return checked(await q);
  }
  async ask(title, body, consent) {
    if (consent !== true) throw Error("請先確認公開發問");
    return checked(
      await this.db
        .from("insurance_questions")
        .insert({ author_id: this.uid(), title, body, public_consent: true })
        .select()
        .single(),
    );
  }
  async answers(id) {
    this.uid();
    return checked(
      await this.db
        .from("insurance_answers")
        .select("id,question_id,body,author_id,status,created_at")
        .eq("question_id", id)
        .order("created_at")
        .limit(100),
    );
  }
  async answer(question_id, body) {
    return checked(
      await this.db
        .from("insurance_answers")
        .insert({ question_id, author_id: this.uid(), body })
        .select()
        .single(),
    );
  }
  async moderate(kind, id, status) {
    this.uid();
    if (!["question", "answer", "report"].includes(kind))
      throw Error("不支援的項目");
    return checked(
      await this.db
        .from(
          kind === "question"
            ? "insurance_questions"
            : kind === "answer"
              ? "insurance_answers"
              : "platform_reports",
        )
        .update({ status })
        .eq("id", id)
        .select("id")
        .single(),
    );
  }
  async pendingAnswers() {
    this.uid();
    return checked(
      await this.db
        .from("insurance_answers")
        .select("id,body,question_id,author_id,status")
        .eq("status", "pending")
        .limit(50),
    );
  }
  async advisors(region) {
    this.uid();
    return checked(
      await this.db.rpc("public_advisors", { region_filter: region || null }),
    );
  }
  async preferences() {
    return checked(
      await this.db
        .from("member_preferences")
        .select("region")
        .eq("user_id", this.uid())
        .maybeSingle(),
    );
  }
  async savePreferences(region) {
    if (!REGIONS.includes(region)) throw Error("請選擇縣市");
    return checked(
      await this.db
        .from("member_preferences")
        .upsert({ user_id: this.uid(), region }),
    );
  }
  async advisor(target) {
    this.uid();
    return (
      checked(await this.db.rpc("public_advisor", { target }))?.[0] || null
    );
  }
  async profile() {
    return checked(
      await this.db
        .from("advisor_profiles")
        .select("*")
        .eq("user_id", this.uid())
        .maybeSingle(),
    );
  }
  async saveProfile({ display_name, region, bio, listed }) {
    if (!REGIONS.includes(region)) throw Error("請選擇服務縣市");
    return checked(
      await this.db
        .from("advisor_profiles")
        .upsert(
          { user_id: this.uid(), display_name, region, bio, listed },
          { onConflict: "user_id" },
        )
        .select()
        .single(),
    );
  }
  async startThread(advisor_id) {
    const user_id = this.uid();
    const existing = checked(
      await this.db
        .from("insurance_threads")
        .select("id")
        .eq("user_id", user_id)
        .eq("advisor_id", advisor_id)
        .maybeSingle(),
    );
    return (
      existing ||
      checked(
        await this.db
          .from("insurance_threads")
          .insert({ user_id, advisor_id })
          .select("id")
          .single(),
      )
    );
  }
  async threads() {
    this.uid();
    return checked(
      await this.db
        .from("insurance_threads")
        .select("id,user_id,advisor_id,created_at")
        .order("created_at", { ascending: false })
        .limit(100),
    );
  }
  async messages(thread_id) {
    this.uid();
    return checked(
      await this.db
        .from("insurance_messages")
        .select("id,thread_id,sender_id,body,created_at")
        .eq("thread_id", thread_id)
        .order("created_at", { ascending: false })
        .limit(100),
    );
  }
  async send(thread_id, body) {
    return checked(
      await this.db
        .from("insurance_messages")
        .insert({ thread_id, sender_id: this.uid(), body })
        .select()
        .single(),
    );
  }
  async block(subject_id) {
    return checked(
      await this.db
        .from("platform_blocks")
        .upsert(
          { owner_id: this.uid(), subject_id },
          { onConflict: "owner_id,subject_id", ignoreDuplicates: true },
        ),
    );
  }
  async blocks() {
    return checked(
      await this.db
        .from("platform_blocks")
        .select("subject_id")
        .eq("owner_id", this.uid()),
    );
  }
  async unblock(subject_id) {
    return checked(
      await this.db
        .from("platform_blocks")
        .delete()
        .eq("owner_id", this.uid())
        .eq("subject_id", subject_id),
    );
  }
  async report(target_kind, target_id, reason) {
    return checked(
      await this.db
        .from("platform_reports")
        .insert({ reporter_id: this.uid(), target_kind, target_id, reason }),
    );
  }
  async reports() {
    this.uid();
    return checked(
      await this.db
        .from("platform_reports")
        .select("id,target_kind,target_id,reason,status")
        .eq("status", "pending")
        .limit(50),
    );
  }
  async readVault() {
    return checked(
      await this.db
        .from("policy_vaults")
        .select("ciphertext,revision,updated_at,record_count")
        .eq("owner_id", this.uid())
        .maybeSingle(),
    );
  }
  async uploadVault(ciphertext, revision, record_count) {
    if (record_count > 5)
      throw Error("每個帳號最多 5 份健檢；請先匯出完整備份");
    const values = { ciphertext, revision: revision + 1, record_count };
    if (!revision)
      return checked(
        await this.db
          .from("policy_vaults")
          .insert({ ...values, owner_id: this.uid() })
          .select("revision")
          .single(),
      );
    return checked(
      await this.db
        .from("policy_vaults")
        .update(values)
        .eq("owner_id", this.uid())
        .eq("revision", revision)
        .select("revision")
        .single(),
    );
  }
  async deleteVault() {
    return checked(
      await this.db.from("policy_vaults").delete().eq("owner_id", this.uid()),
    );
  }
  async deleteAccount() {
    this.uid();
    return checked(
      await this.db.functions.invoke("delete-account", {
        body: { confirm: "DELETE_MY_ACCOUNT" },
      }),
    );
  }
  async removePost(kind, id) {
    this.uid();
    if (!["question", "answer"].includes(kind)) throw Error("不支援的項目");
    return checked(
      await this.db
        .from(kind === "question" ? "insurance_questions" : "insurance_answers")
        .delete()
        .eq("id", id)
        .select("id")
        .single(),
    );
  }
  async locateRegion() {
    const response = await fetch(
      new URL("county-boundaries.geojson", location.href),
    );
    if (!response.ok) throw Error("本機縣市界線未載入，請手動選擇");
    const boundaries = await response.json();
    const position = await new Promise((resolve, reject) =>
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 0,
      }),
    );
    const region = resolveRegion(
      position.coords.latitude,
      position.coords.longitude,
      boundaries,
    );
    if (!REGIONS.includes(region)) throw Error("未能確認縣市，請手動選擇");
    return region;
  }
}
globalThis.PolicyPlatform = { Platform, REGIONS, publicKey, visionToDraft: toDraft };
