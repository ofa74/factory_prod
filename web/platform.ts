/*
 * طبقة المنصة على Firebase: بتوفّر نفس واجهة claude.use(...) اللي البرنامج الأصلي كان بيستخدمها جوّه Claude،
 * فكود البرنامج (public/index.html) فضل زي ما هو تقريباً.
 *
 *   db        → Firestore (records / ncs / approvals / settings) بتحديثات لحظية
 *   assets    → Cloud Storage (صور النماذج)
 *   user      → المستخدم الحالي وصلاحيته (Firebase Auth + مجموعة users)
 *   sample    → الذكاء الاصطناعي عن طريق Cloud Function (المفتاح على السيرفر)
 *   downloads → تنزيل ملفات CSV
 *
 * الصور بتتعرض على المسار /_blob/<id> عن طريق Service Worker (public/sw.js)
 * بيجيبها من Storage بتوكن المستخدم، فقواعد الصلاحيات بتتطبق على الصور كمان.
 */
import { FirebaseOptions, initializeApp } from "firebase/app";
import { loginPage } from "./login";
import {
  connectAuthEmulator,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  User,
} from "firebase/auth";
import {
  collection,
  connectFirestoreEmulator,
  doc,
  getDocs,
  query,
  orderBy,
  where,
  limit,
  getDocFromServer,
  initializeFirestore,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  setDoc,
} from "firebase/firestore";
import { connectStorageEmulator, getStorage, ref, uploadBytes } from "firebase/storage";
import { connectFunctionsEmulator, getFunctions, httpsCallable } from "firebase/functions";

type Me = { email: string; name: string; role: "admin" | "approver" | "inspector" | "viewer"; aiEnabled: boolean };

// mode = "full": كل الخدمات (محتاج خطة Blaze)
// mode = "lite": الخطة المجانية Spark — بيانات وتسجيل دخول بس، من غير صور ولا ذكاء اصطناعي ولا سيرفر
export async function start(mode: "full" | "lite" = "full") {
const LITE = mode === "lite";
const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
const err = (code: string, message?: string, extra?: object) =>
  Object.assign(new Error(message || code), { code }, extra || {});

/* ---------------- تشغيل Firebase ---------------- */
// Firebase Hosting بيوفّر إعدادات المشروع تلقائياً على المسار ده
const config: FirebaseOptions = await fetch("/__/firebase/init.json").then((r) => r.json());
const app = initializeApp(config);
const auth = getAuth(app);
const fs = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});
const storage = getStorage(app);
const functions = getFunctions(app, "us-central1");
if (LOCAL) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(fs, "127.0.0.1", 8080);
  connectStorageEmulator(storage, "127.0.0.1", 9199);
  connectFunctionsEmulator(functions, "127.0.0.1", 5001);
}
const bucket = String(config.storageBucket || "");

/* ---------------- Service Worker للصور ---------------- */
async function publishToken(u: User | null) {
  const c = await caches.open("qa-auth");
  if (!u) {
    await caches.delete("qa-blobs"); // الصور المحفوظة على الجهاز تتمسح مع الخروج
    return c.delete("/__token");
  }
  const token = await u.getIdToken();
  const base = LOCAL ? "http://127.0.0.1:9199" : "https://firebasestorage.googleapis.com";
  await c.put("/__token", new Response(JSON.stringify({ token, bucket, base })));
}
async function swReady(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  if (navigator.serviceWorker.controller) return;
  await new Promise<void>((res) => {
    navigator.serviceWorker.addEventListener("controllerchange", () => res(), { once: true });
    setTimeout(res, 4000);
  });
}

/* ---------------- شاشة الدخول ---------------- */
const overlay = document.createElement("div");
overlay.id = "authGate";
overlay.innerHTML = "";
overlay.append(
  ...loginPage(`
  <h2 id="agT">تسجيل الدخول</h2>
  <p>سجّل الدخول بالبريد الإلكتروني وكلمة المرور اللذين أنشأهما لك مدير البرنامج، أو بحساب Google بالبريد نفسه.</p>
  <form id="agF">
    <label>البريد الإلكتروني<input class="inp" id="agE" type="email" dir="ltr" required placeholder="name@company.com" autocomplete="username"></label>
    <label>كلمة المرور<input class="inp" id="agP" type="password" required autocomplete="current-password"></label>
    <button class="btn" type="submit">دخول</button>
  </form>
  <div class="or">أو</div>
  <button class="btn sec" id="agG" type="button">الدخول بحساب Google</button>
  <p class="msg" id="agM" role="status"></p>
  <p class="fine" id="agR"><a href="#" id="agFp">نسيت كلمة المرور؟</a> سنرسل إليك رابطًا لتغييرها عبر البريد الإلكتروني.</p>
  <button class="btn sec" id="agO" type="button" hidden>تسجيل الخروج</button>
  <form id="agS" hidden>
    <label>الاسم<input class="inp" id="sN" required autocomplete="name"></label>
    <label>البريد الإلكتروني<input class="inp" id="sE" type="email" dir="ltr" required placeholder="name@company.com" autocomplete="username"></label>
    <label>كلمة المرور (6 أحرف على الأقل)<input class="inp" id="sP" type="password" required minlength="6" autocomplete="new-password"></label>
    <label>تأكيد كلمة المرور<input class="inp" id="sP2" type="password" required minlength="6" autocomplete="new-password"></label>
    <button class="btn" type="submit">إنشاء الحساب والدخول</button>
  </form>`).childNodes,
);
overlay.className = "login";
const gate = {
  show(msg = "", signedIn = false) {
    if (!overlay.isConnected) document.body.append(overlay);
    (overlay.querySelector("#agM") as HTMLElement).textContent = msg;
    (overlay.querySelector("#agO") as HTMLElement).hidden = !signedIn;
    for (const s of ["#agF", "#agG", ".or", "#agR"]) (overlay.querySelector(s) as HTMLElement).hidden = signedIn;
  },
  hide() {
    overlay.remove();
  },
};
function showSetup() {
  gate.show();
  (overlay.querySelector("#agT") as HTMLElement).textContent = "إعداد البرنامج لأول مرة";
  (overlay.querySelector("#agT + p") as HTMLElement).textContent = "أنشئ حساب مدير البرنامج، ثم أضف المهندسين ورؤساء الأقسام من شاشة «المستخدمين».";
  for (const s of ["#agF", "#agG", ".or", "#agR"]) (overlay.querySelector(s) as HTMLElement).hidden = true;
  (overlay.querySelector("#agS") as HTMLElement).hidden = false;
}
overlay.querySelector("#agS")!.addEventListener("submit", async (e) => {
  e.preventDefault();
  const v = (id: string) => (overlay.querySelector(id) as HTMLInputElement).value;
  const msg = overlay.querySelector("#agM") as HTMLElement;
  if (v("#sP") !== v("#sP2")) return void (msg.textContent = "كلمتا المرور غير متطابقتين.");
  const btn = overlay.querySelector("#agS button") as HTMLButtonElement;
  btn.disabled = true;
  try {
    const email = v("#sE").trim().toLowerCase();
    await httpsCallable(functions, "setupAdmin")({ name: v("#sN").trim(), email, password: v("#sP") });
    await signInWithEmailAndPassword(auth, email, v("#sP"));
  } catch (x) {
    msg.textContent = (x as Error).message || "تعذّر إنشاء الحساب.";
  } finally {
    btn.disabled = false;
  }
});
const AUTH_ERR: Record<string, string> = {
  "auth/invalid-credential": "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
  "auth/wrong-password": "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
  "auth/user-not-found": "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
  "auth/too-many-requests": "محاولات خاطئة كثيرة. انتظر قليلًا ثم حاول مجددًا، أو غيّر كلمة المرور.",
  "auth/user-disabled": "هذا الحساب موقوف. تواصل مع مدير البرنامج.",
  "auth/network-request-failed": "لا يوجد اتصال بالإنترنت. تحقق من الاتصال وحاول مجددًا.",
};
const authMsg = (x: unknown) => AUTH_ERR[(x as { code?: string }).code || ""] || "فشل تسجيل الدخول: " + ((x as Error).message || "");
overlay.querySelector("#agF")!.addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = overlay.querySelector("#agF button") as HTMLButtonElement;
  btn.disabled = true;
  try {
    await signInWithEmailAndPassword(
      auth,
      (overlay.querySelector("#agE") as HTMLInputElement).value.trim(),
      (overlay.querySelector("#agP") as HTMLInputElement).value,
    );
  } catch (x) {
    gate.show(authMsg(x));
  } finally {
    btn.disabled = false;
  }
});
overlay.querySelector("#agFp")!.addEventListener("click", async (e) => {
  e.preventDefault();
  const email = (overlay.querySelector("#agE") as HTMLInputElement).value.trim();
  if (!email) return gate.show("أدخل بريدك الإلكتروني أولًا، ثم اضغط «نسيت كلمة المرور».");
  try {
    await sendPasswordResetEmail(auth, email);
  } catch {
    /* منقولش إذا كان الإيميل موجود ولا لأ */
  }
  gate.show(`إن كان البريد الإلكتروني ${email} مسجّلًا لدينا، فسيصله رابط لتغيير كلمة المرور خلال دقائق. تحقق أيضًا من مجلد الرسائل غير المرغوب فيها.`);
});
overlay.querySelector("#agG")!.addEventListener("click", async () => {
  try {
    await signInWithPopup(auth, new GoogleAuthProvider());
  } catch (x) {
    if ((x as { code?: string }).code !== "auth/popup-closed-by-user") gate.show(authMsg(x));
  }
});
overlay.querySelector("#agO")!.addEventListener("click", () => signOut(auth).then(() => location.reload()));

/* ---------------- المستخدم ---------------- */
const ensureUser = httpsCallable<unknown, { registered: boolean; name?: string; role?: Me["role"]; active?: boolean; aiEnabled?: boolean }>(
  functions,
  "ensureUser",
);
// في الخطة المجانية مفيش سيرفر، فالمستخدم بيقرا ملفه بنفسه (القواعد بتسمح بده)
async function readOwnUser(email: string) {
  const s = await getDocFromServer(doc(fs, "users", email)).catch((x) => {
    if ((x as { code?: string }).code === "permission-denied") return null;
    throw x;
  });
  if (!s || !s.exists()) return { registered: false, active: false };
  const d = s.data() as { name?: string; role?: Me["role"]; active?: boolean };
  return { registered: true, name: d.name, role: d.role, active: d.active !== false };
}
let resolveMe!: (m: Me) => void;
const meP = new Promise<Me>((r) => (resolveMe = r));
let current: Me | null = null;

onAuthStateChanged(auth, async (u) => {
  if (!u) {
    await publishToken(null);
    if (current) location.reload();
    if (!LITE) {
      try {
        if ((await httpsCallable<unknown, { open: boolean }>(functions, "setupStatus")()).data.open) return showSetup();
      } catch { /* نعرض شاشة الدخول العادية */ }
    }
    gate.show();
    return;
  }
  try {
    const r = LITE ? await readOwnUser(String(u.email).toLowerCase()) : (await ensureUser()).data;
    if (!r.registered || !r.active) {
      gate.show(
        `البريد الإلكتروني ${u.email} ${r.registered ? "موقوف" : "غير مسجّل"} في البرنامج.\nاطلب من مسؤول البرنامج إضافتك، ثم حدّث الصفحة.`,
        true,
      );
      return;
    }
    if (!LITE) {
      await swReady();
      await publishToken(u);
      setInterval(() => publishToken(auth.currentUser), 10 * 60 * 1000);
    }
    current = { email: String(u.email).toLowerCase(), name: r.name || "", role: r.role!, aiEnabled: !LITE && (r as { aiEnabled?: boolean }).aiEnabled !== false };
    gate.hide();
    resolveMe(current);
  } catch (x) {
    gate.show("تعذّر التحقق من حسابك. تحقق من الاتصال بالإنترنت وحدّث الصفحة.\n" + ((x as Error).message || ""), true);
  }
});

const isApprover = (m: Me) => m.role === "admin" || m.role === "approver";
const canWrite = (m: Me) => m.role !== "viewer";

let usersCache: Promise<Array<{ email: string; name: string; role: string; active: boolean }>> | null = null;
function loadUsers(force = false) {
  if (!usersCache || force) {
    usersCache = getDocs(collection(fs, "users"))
      .then((s) => s.docs.map((d) => ({ email: d.id, ...(d.data() as { name: string; role: string; active: boolean }) })))
      .catch(() => []);
    setTimeout(() => (usersCache = null), 60000);
  }
  return usersCache;
}

const user = {
  id: async () => (await meP).email,
  canEdit: async () => isApprover(await meP),
  role: async () => (await meP).role,
  profiles: async (ids: string[]) => {
    const by = Object.fromEntries((await loadUsers()).map((u) => [u.email, u]));
    return Object.fromEntries(ids.map((id) => [id, { name: by[id]?.name || id }]));
  },
};

/* ---------------- قاعدة البيانات ---------------- */
type Snap = { id: string; exists: boolean; data: () => any; metadata: { fromCache: boolean } };
const clean = (v: unknown) => JSON.parse(JSON.stringify(v)); // Firestore مابيقبلش undefined

const docRef = (col: string, id: string) => {
  const r = doc(fs, col, id);
  return {
    id,
    set: (data: object) => setDoc(r, clean(data)),
    onSnapshot: (cb: (s: Snap) => void, e?: (x: unknown) => void) =>
      onSnapshot(
        r,
        (s) => cb({ id: s.id, exists: s.exists(), data: () => s.data(), metadata: { fromCache: s.metadata.fromCache } }),
        e,
      ),
  };
};
const db = {
  collection: (col: string) => ({
    doc: (id: string) => docRef(col, id),
    onSnapshot: (cb: (s: { docs: Snap[]; metadata: { fromCache: boolean } }) => void, e?: (x: unknown) => void) =>
      onSnapshot(
        collection(fs, col),
        (s) =>
          cb({
            docs: s.docs.map((d) => ({ id: d.id, exists: true, data: () => d.data(), metadata: { fromCache: false } })),
            metadata: { fromCache: s.metadata.fromCache },
          }),
        e,
      ),
  }),
  doc: (path: string) => {
    const [col, id] = String(path).split("/");
    return docRef(col, id);
  },
};

/* ---------------- الصور ---------------- */
const assets = {
  upload: async (blob: Blob) => {
    const id = crypto.randomUUID();
    const type = blob.type || "application/octet-stream";
    try {
      await uploadBytes(ref(storage, "files/" + id), blob, { contentType: type });
    } catch (x) {
      throw err("upload_failed", "فشل رفع الصورة: " + ((x as Error).message || ""));
    }
    return { id, url: "/_blob/" + id, sizeBytes: blob.size, contentType: type };
  },
};

/* ---------------- التنزيلات ---------------- */
const downloads = {
  save: async ({ filename, data }: { filename: string; data: Blob | string }) => {
    const b = data instanceof Blob ? data : new Blob([data], { type: "text/plain;charset=utf-8" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(b), download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  },
};

/* ---------------- الذكاء الاصطناعي ---------------- */
type Block = { type: string; text?: string; id?: string; name?: string; input?: unknown };
type AiResp = { content: Block[]; stop_reason: string | null; model: string };
const aiFn = httpsCallable<unknown, AiResp>(functions, "ai", { timeout: 300_000 });

async function callAI(messages: unknown[], tools: unknown[], signal?: AbortSignal): Promise<AiResp> {
  if (signal?.aborted) throw err("cancelled");
  const p = aiFn({ messages, tools }).then((r) => r.data);
  const aborted = new Promise<never>((_, rej) => signal?.addEventListener("abort", () => rej(err("cancelled")), { once: true }));
  try {
    return await Promise.race([p, aborted]);
  } catch (x) {
    const e = x as { code?: string; details?: { code?: string }; message?: string };
    if (e.code === "cancelled") throw x;
    throw err(e.details?.code || "upstream", e.message);
  }
}

const OK_IMG = /^image\/(jpeg|png|gif|webp)$/;
async function forClaude(blob: Blob): Promise<Blob> {
  // Claude بيقبل JPEG/PNG/GIF/WebP لحد 5 ميجا للصورة، وطلب السيرفر لحد 10 ميجا
  if (OK_IMG.test(blob.type) && blob.size < 1.8 * 1024 * 1024) return blob;
  const bm = await createImageBitmap(blob);
  const k = Math.min(1, 2000 / Math.max(bm.width, bm.height));
  const c = Object.assign(document.createElement("canvas"), {
    width: Math.round(bm.width * k),
    height: Math.round(bm.height * k),
  });
  c.getContext("2d")!.drawImage(bm, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob((b) => res(b!), "image/jpeg", 0.8));
}
const b64 = (blob: Blob) =>
  new Promise<string>((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result).split(",")[1]);
    fr.onerror = rej;
    fr.readAsDataURL(blob);
  });
const textOf = (content: Block[]) => (content || []).filter((b) => b.type === "text").map((b) => b.text).join("");

function normalize(msgs: Array<{ role: string; content: unknown }>) {
  const out: Array<{ role: string; content: unknown }> = [];
  for (const m of msgs) {
    const last = out[out.length - 1];
    if (last && last.role === m.role && typeof last.content === "string" && typeof m.content === "string")
      last.content += "\n\n" + m.content;
    else out.push({ role: m.role, content: m.content });
  }
  return out;
}

type Tool = { name: string; description?: string; inputSchema?: object; execute: (i: any) => unknown };
type SampleOpts = { tools?: Tool[]; signal?: AbortSignal; onText?: (x: { text: string }) => void };

async function sample(prompt: string | Array<{ role: string; content: unknown }>, o: SampleOpts = {}) {
  let messages: unknown[] = normalize(typeof prompt === "string" ? [{ role: "user", content: prompt }] : prompt);
  const defs = (o.tools || []).map((t) => ({
    name: t.name,
    description: t.description || "",
    input_schema: t.inputSchema || { type: "object", properties: {} },
  }));
  let all = "";
  for (let step = 0; step < 15; step++) {
    let resp: AiResp;
    try {
      resp = await callAI(messages, defs, o.signal);
    } catch (e) {
      throw Object.assign(e as object, { text: all });
    }
    const t = textOf(resp.content);
    if (t) {
      all += (all ? "\n\n" : "") + t;
      o.onText?.({ text: all });
    }
    if (resp.stop_reason === "refusal") throw err("refused", "تم رفض الطلب", { text: all });
    if (resp.stop_reason !== "tool_use") return { text: all, truncated: resp.stop_reason === "max_tokens" };

    // الأدوات بتشتغل هنا في المتصفح (بحث، تعديل…) والنتيجة بترجع للذكاء الاصطناعي
    messages = [...messages, { role: "assistant", content: resp.content }];
    const results = [];
    for (const b of resp.content) {
      if (b.type !== "tool_use") continue;
      const tool = (o.tools || []).find((x) => x.name === b.name);
      let content = "";
      let is_error = false;
      try {
        if (!tool) throw new Error("أداة غير معروفة");
        const out = await tool.execute(b.input || {});
        content = typeof out === "string" ? out : JSON.stringify(out ?? null);
      } catch (e) {
        content = String((e as Error)?.message || e);
        is_error = true;
      }
      results.push({ type: "tool_result", tool_use_id: b.id, content, is_error });
    }
    messages = [...messages, { role: "user", content: results }];
  }
  return { text: all, truncated: true };
}
sample.json = async (prompt: string, o: { images?: Blob[]; signal?: AbortSignal } = {}) => {
  const content: unknown[] = [];
  for (const img of (o.images || []).slice(0, 4)) {
    const b = await forClaude(img);
    content.push({ type: "image", source: { type: "base64", media_type: b.type, data: await b64(b) } });
  }
  content.push({ type: "text", text: prompt + "\n\nأعد JSON صالحًا فقط، دون أي نص قبله أو بعده." });
  const resp = await callAI([{ role: "user", content }], [], o.signal);
  if (resp.stop_reason === "refusal") throw err("refused");
  const t = textOf(resp.content);
  try {
    return JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
  } catch {
    throw err("invalid_json");
  }
};
sample.limits = async () => ({ images: { maxCount: 4 }, tools: { maxCount: 20 } });

/* ---------------- أدوات شاشة المدير ---------------- */
const admin = {
  listUsers: () => loadUsers(true),
  needsPassword: !LITE,
  passwordOptional: true,
  saveUser: async (u: { email: string; name: string; role: string; active: boolean; password?: string }) => {
    const email = u.email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw err("bad_request", "بريد إلكتروني غير صالح");
    const me = await meP;
    if (email === me.email && (u.role !== "admin" || !u.active)) throw err("bad_request", "لا يمكنك سحب صلاحية المدير من نفسك");
    await setDoc(
      doc(fs, "users", email),
      { name: u.name.trim() || email.split("@")[0], role: u.role, active: !!u.active, updatedBy: me.email, updatedAt: Date.now() },
      { merge: true },
    );
    if (u.password && !LITE) {
      if (u.password.length < 6) throw err("bad_request", "يجب ألا تقل كلمة المرور عن 6 أحرف");
      await httpsCallable(functions, "setUserPassword")({ email, password: u.password });
    }
  },
  // سجل التعديلات: الأحدث الأول، 100 في المرة، و"before" للصفحة اللي بعدها
  audit: async (before?: number, n = 100) => {
    const q = query(
      collection(fs, "audit"),
      orderBy("at", "desc"),
      ...(before ? [where("at", "<", before)] : []),
      limit(n),
    );
    return (await getDocs(q)).docs.map((d) => ({ _id: d.id, ...d.data() }));
  },
  usage: async () => (await getDocs(collection(fs, "ai_usage"))).docs.map((d) => d.data()),
  exportAll: async () => {
    const out: Record<string, unknown> = { exportedAt: new Date().toISOString(), exportedBy: (await meP).email };
    for (const c of ["records", "ncs", "approvals", "settings", "users"])
      out[c] = (await getDocs(collection(fs, c))).docs.map((d) => ({ id: d.id, ...d.data() }));
    return out;
  },
};

/* ---------------- claude.use ---------------- */
async function use(name: string) {
  const me = await meP;
  switch (name) {
    case "db":
      return db;
    case "assets":
      return !LITE && canWrite(me) ? assets : null;
    case "user":
      return user;
    case "sample":
      return me.aiEnabled && canWrite(me) ? sample : null;
    case "downloads":
      return downloads;
    default:
      return null;
  }
}

(window as any).platform = {
  me: () => meP,
  admin,
  downloads,
  mode,
  signOut: () => signOut(auth).then(() => location.reload()), uploadNote: LITE ? "النسخة المجانية لا تدعم الصور: أدخل بيانات النموذج يدويًا." : "" };
return { use };
}
