/**
 * سيرفر أرشيف نماذج الجودة على Firebase Cloud Functions
 *
 * - ensureUser: أول دخول للمدير (من ADMIN_EMAILS) + معرفة حالة المستخدم.
 * - ai: الذكاء الاصطناعي (Claude API). المفتاح سري على السيرفر ومش بيوصل للمتصفح.
 * - audit*: سجل تدقيق ثابت لكل تعديل (مين ومتى وإيه اتكتب).
 */
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { setGlobalOptions } from "firebase-functions/v2";
import { onDocumentWrittenWithAuthContext } from "firebase-functions/v2/firestore";
import { CallableRequest, HttpsError, onCall } from "firebase-functions/v2/https";
import { defineSecret, defineString } from "firebase-functions/params";
import Anthropic from "@anthropic-ai/sdk";

setGlobalOptions({ region: "us-central1", maxInstances: 10 });
initializeApp();
const db = getFirestore();

const ANTHROPIC_API_KEY = defineSecret("ANTHROPIC_API_KEY");
const ADMIN_EMAILS = defineString("ADMIN_EMAILS", { default: "" });
const AI_MODEL = defineString("AI_MODEL", { default: "claude-opus-5-5" });
const AI_DAILY_LIMIT = defineString("AI_DAILY_LIMIT", { default: "300" });

// الموديلات اللي بتدعم التحويل التلقائي لموديل تاني لو الطلب اترفض
const FALLBACK_MODELS = new Set([
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-sonnet-5-5",
  "claude-fable-5-2",
  "claude-fable-5-1",
]);

const fail = (status: ConstructorParameters<typeof HttpsError>[0], message: string, code: string): never => {
  throw new HttpsError(status, message, { code });
};

function verifiedEmail(req: CallableRequest): string {
  const t = req.auth?.token;
  if (!t?.email || !t.email_verified) return fail("unauthenticated", "يجب تسجيل الدخول", "session_expired");
  return String(t.email).toLowerCase();
}

async function caller(req: CallableRequest): Promise<{ email: string; role: string }> {
  const email = verifiedEmail(req);
  const u = await db.doc(`users/${email}`).get();
  if (!u.exists || !u.get("active")) return fail("permission-denied", "حسابك غير مسجّل أو موقوف", "not_granted");
  return { email, role: String(u.get("role")) };
}

/* ------------------------------------------------------------------ */

const aiOn = () => {
  const k = ANTHROPIC_API_KEY.value();
  return !!k && k !== "none";
};
export const ensureUser = onCall({ secrets: [ANTHROPIC_API_KEY] }, async (req) => {
  const email = verifiedEmail(req);
  const ref = db.doc(`users/${email}`);
  const snap = await ref.get();
  if (snap.exists) return { registered: true, email, ...snap.data(), aiEnabled: aiOn() };

  const admins = ADMIN_EMAILS.value()
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (!admins.includes(email)) return { registered: false, email };

  const doc = {
    name: String(req.auth?.token.name || email.split("@")[0]),
    role: "admin",
    active: true,
    createdAt: Date.now(),
    createdBy: "system",
  };
  await ref.create(doc).catch(() => undefined); // لو اتعمل في نفس اللحظة من طلب تاني
  return { registered: true, email, ...doc, aiEnabled: aiOn() };
});

/* مدير البرنامج بيعمل حساب دخول (إيميل وكلمة سر) لمستخدم، أو بيغيّر كلمة سره */
export const setUserPassword = onCall(async (req) => {
  const caller = verifiedEmail(req);
  const me = (await db.doc(`users/${caller}`).get()).data();
  if (!me || me.role !== "admin" || me.active === false) fail("permission-denied", "إدارة المستخدمين لمدير البرنامج فقط", "not_granted");
  const email = String(req.data?.email || "").trim().toLowerCase();
  const password = String(req.data?.password || "");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail("invalid-argument", "بريد إلكتروني غير صالح", "bad_request");
  if (password.length < 6 || password.length > 128) fail("invalid-argument", "يجب أن تتراوح كلمة المرور بين 6 و128 حرفًا", "bad_request");
  if (!(await db.doc(`users/${email}`).get()).exists) fail("failed-precondition", "أضف المستخدم أولًا ثم عيّن له كلمة مرور", "bad_request");
  const auth = getAuth();
  try {
    const u = await auth.getUserByEmail(email);
    await auth.updateUser(u.uid, { password });
  } catch (e) {
    if ((e as { code?: string }).code !== "auth/user-not-found") throw e;
    await auth.createUser({ email, password, emailVerified: true });
  }
  return { ok: true };
});

/* إعداد أول مرة: أول من يسجّل يصبح مدير البرنامج، ثم يُغلق الإعداد نهائيًا */
const SETUP = () => db.doc("meta/setup");
export const setupStatus = onCall(async () => ({ open: !(await SETUP().get()).exists }));
export const setupAdmin = onCall(async (req) => {
  const email = String(req.data?.email || "").trim().toLowerCase();
  const password = String(req.data?.password || "");
  const name = String(req.data?.name || "").trim().slice(0, 80);
  if (!name) fail("invalid-argument", "أدخل الاسم", "bad_request");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail("invalid-argument", "بريد إلكتروني غير صالح", "bad_request");
  if (password.length < 6 || password.length > 128) fail("invalid-argument", "يجب أن تتراوح كلمة المرور بين 6 و128 حرفًا", "bad_request");
  await db.runTransaction(async (t) => {
    if ((await t.get(SETUP())).exists) fail("failed-precondition", "تم إعداد البرنامج من قبل. سجّل الدخول بحسابك.", "already_setup");
    t.set(SETUP(), { at: Date.now(), by: email });
    t.set(db.doc(`users/${email}`), { name, role: "admin", active: true, createdAt: Date.now(), createdBy: "setup" });
  });
  const auth = getAuth();
  try {
    const u = await auth.getUserByEmail(email);
    await auth.updateUser(u.uid, { password, emailVerified: true, displayName: name });
  } catch (e) {
    if ((e as { code?: string }).code !== "auth/user-not-found") throw e;
    await auth.createUser({ email, password, emailVerified: true, displayName: name });
  }
  return { ok: true };
});

/* ------------------------------------------------------------------ */

type AiResponse = {
  content: unknown[];
  stop_reason: string | null;
  model: string;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_read_input_tokens?: number | null;
    cache_creation_input_tokens?: number | null;
  };
};

export const ai = onCall(
  { secrets: [ANTHROPIC_API_KEY], timeoutSeconds: 300, memory: "512MiB" },
  async (req) => {
    const user = await caller(req);
    if (user.role === "viewer") fail("permission-denied", "صلاحيتك للاطلاع فقط", "not_granted");
    const key = ANTHROPIC_API_KEY.value();
    if (!key || key === "none") fail("failed-precondition", "الذكاء الاصطناعي غير مفعّل", "sampling_disabled");

    const body = (req.data || {}) as { messages?: unknown; tools?: unknown };
    const messages = body.messages;
    if (!Array.isArray(messages) || !messages.length || messages.length > 80)
      fail("invalid-argument", "طلب غير صالح", "bad_request");
    const tools = Array.isArray(body.tools) ? (body.tools as Record<string, unknown>[]).slice(0, 20) : [];
    for (const t of tools)
      if (typeof t.name !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(t.name) || typeof t.input_schema !== "object")
        fail("invalid-argument", "أداة غير صالحة", "bad_request");

    // حد يومي لكل مستخدم
    const day = new Date().toISOString().slice(0, 10);
    const limit = Number(AI_DAILY_LIMIT.value()) || 300;
    const dailyRef = db.doc(`ai_daily/${day}__${user.email}`);
    await db.runTransaction(async (tx) => {
      const n = Number((await tx.get(dailyRef)).get("n") || 0);
      if (n >= limit) fail("resource-exhausted", "بلغت الحد اليومي للذكاء الاصطناعي", "rate_limited");
      tx.set(dailyRef, { n: n + 1, day, email: user.email }, { merge: true });
    });

    const model = AI_MODEL.value() || "claude-opus-5-5";
    const client = new Anthropic({ apiKey: key });
    const params: Record<string, unknown> = {
      model,
      max_tokens: 16000,
      messages,
      ...(tools.length ? { tools } : {}),
    };

    let resp: AiResponse;
    try {
      if (FALLBACK_MODELS.has(model)) {
        resp = (await client.beta.messages.create({
          ...params,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
        } as unknown as Anthropic.Beta.Messages.MessageCreateParamsNonStreaming)) as unknown as AiResponse;
      } else {
        resp = (await client.messages.create(
          params as unknown as Anthropic.MessageCreateParamsNonStreaming,
        )) as unknown as AiResponse;
      }
    } catch (e) {
      if (e instanceof Anthropic.RateLimitError)
        return fail("resource-exhausted", "الذكاء الاصطناعي مشغول، حاول بعد قليل", "rate_limited");
      if (e instanceof Anthropic.BadRequestError) {
        const msg = String(e.message || "");
        if (/image/i.test(msg)) return fail("invalid-argument", "الصورة غير مقبولة", "image_rejected");
        if (/too long|too large/i.test(msg)) return fail("invalid-argument", "الطلب كبير جدًا", "prompt_too_large");
        console.error("anthropic 400", msg);
        return fail("invalid-argument", "رفض الذكاء الاصطناعي الطلب", "bad_request");
      }
      if (e instanceof Anthropic.AuthenticationError)
        return fail("failed-precondition", "مفتاح الذكاء الاصطناعي غير صحيح", "sampling_disabled");
      if (e instanceof Anthropic.APIError) {
        console.error("anthropic", e.status, e.message);
        return fail("unavailable", "الذكاء الاصطناعي غير متاح حاليًا", "upstream");
      }
      throw e;
    }

    const u = resp.usage || {};
    const month = day.slice(0, 7);
    await db.doc(`ai_usage/${month}__${user.email}__${resp.model || model}`).set(
      {
        month,
        email: user.email,
        model: resp.model || model,
        requests: FieldValue.increment(1),
        input_tokens: FieldValue.increment(
          (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0),
        ),
        output_tokens: FieldValue.increment(u.output_tokens || 0),
      },
      { merge: true },
    );

    return { content: resp.content, stop_reason: resp.stop_reason, model: resp.model };
  },
);

/* ------------------------------------------------------------------ */
/* سجل التدقيق: نسخة من كل كتابة، بيكتبها السيرفر بس                    */
/* ------------------------------------------------------------------ */

const emailCache = new Map<string, string>();
async function emailOf(uid?: string): Promise<string | null> {
  if (!uid) return null;
  if (emailCache.has(uid)) return emailCache.get(uid)!;
  try {
    const e = (await getAuth().getUser(uid)).email || uid;
    emailCache.set(uid, e);
    return e;
  } catch {
    return uid;
  }
}

const IGNORE = new Set(["updatedAt", "history"]);
const auditOf = (col: string) =>
  onDocumentWrittenWithAuthContext(`${col}/{id}`, async (event) => {
    const b = event.data?.before;
    const a = event.data?.after;
    const before = b?.exists ? (b.data() as Record<string, unknown>) : null;
    const after = a?.exists ? (a.data() as Record<string, unknown>) : null;
    const action = !before ? "create" : !after ? "delete" : after.deleted && !before.deleted ? "delete" : "update";
    const changed =
      before && after
        ? Object.keys({ ...before, ...after }).filter(
            (k) => !IGNORE.has(k) && JSON.stringify(before[k]) !== JSON.stringify(after[k]),
          )
        : [];
    if (action === "update" && !changed.length) return; // مفيش تغيير حقيقي
    const cur = after || before || {};
    const hist = Array.isArray(cur.history) ? (cur.history as Array<{ act?: string }>) : [];
    await db.collection("audit").add({
      at: Date.now(),
      col,
      id: event.params.id,
      label: String(cur.code || cur.recordCode || cur.name || event.params.id),
      action,
      act: (after && hist.length && hist[hist.length - 1]?.act) || null,
      changed,
      before: before ? Object.fromEntries(changed.map((k) => [k, before[k] ?? null])) : null,
      by: (await emailOf(event.authId)) || event.authType,
      authType: event.authType,
      deleted: !after,
      data: after,
    });
  });

export const auditRecords = auditOf("records");
export const auditNcs = auditOf("ncs");
export const auditApprovals = auditOf("approvals");
export const auditSettings = auditOf("settings");
export const auditUsers = auditOf("users");
