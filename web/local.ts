/*
 * التشغيل المحلي: البرنامج كله شغال من غير سيرفر، والبيانات محفوظة في المتصفح على الجهاز ده.
 * فيه حسابات حقيقية (إيميل وكلمة سر) وأدوار، والصلاحيات بتتطبق على كل عملية حفظ
 * بنفس قواعد النسخة الكاملة (firestore.rules).
 * بيتفعّل لما public/app-config.json يكون فيه "mode": "local".
 */
import { loginPage } from "./login";

type Data = Record<string, any>;
type Role = "admin" | "approver" | "inspector" | "viewer";
type Snap = { id: string; exists: boolean; data: () => Data | undefined; metadata: { fromCache: boolean } };
type Me = { email: string; name: string; role: Role; aiEnabled: boolean };
type UserRec = { name: string; role: Role; active: boolean; salt?: string; hash?: string; updatedAt?: number; updatedBy?: string };

const ROLES: Role[] = ["admin", "approver", "inspector", "viewer"];
const P = "qa-local:";
const SESSION = "qa-local-session";

/* ---------- التخزين ---------- */
const read = (col: string): Record<string, Data> => {
  try {
    return JSON.parse(localStorage.getItem(P + col) || "{}");
  } catch {
    return {};
  }
};
const write = (col: string, all: Record<string, Data>) => {
  try {
    localStorage.setItem(P + col, JSON.stringify(all));
  } catch {
    throw Object.assign(new Error("مساحة التخزين على الجهاز ممتلئة. نزّل نسخة احتياطية واحذف البيانات القديمة."), { code: "quota" });
  }
};
// نقل بيانات النسخة القديمة (qa-demo:) مرة واحدة
for (const c of ["records", "ncs", "approvals", "settings"]) {
  const old = localStorage.getItem("qa-demo:" + c);
  if (old && !localStorage.getItem(P + c)) localStorage.setItem(P + c, old);
}

/* ---------- كلمات السر ---------- */
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
async function hashPw(pw: string, salt: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: new TextEncoder().encode(salt), iterations: 120_000, hash: "SHA-256" },
    key,
    256,
  );
  return hex(bits);
}
const newSalt = () => hex(crypto.getRandomValues(new Uint8Array(16)).buffer);
const cleanEmail = (e: string) => String(e || "").trim().toLowerCase();
const validEmail = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
const denied = (msg: string) => Object.assign(new Error(msg), { code: "permission-denied" });

/* ---------- صفحة الدخول ---------- */
async function signIn(): Promise<string> {
  const users = read("users") as Record<string, UserRec>;
  const first = !Object.keys(users).length;
  const page = loginPage(
    first
      ? `<h2 id="agT">إعداد البرنامج لأول مرة</h2>
         <p>أنشئ حساب مدير البرنامج، ثم أضف المهندسين ورؤساء الأقسام من شاشة «المستخدمين».</p>
         <form id="lf">
           <label>الاسم<input class="inp" id="lN" required autocomplete="name"></label>
           <label>البريد الإلكتروني<input class="inp" id="lE" type="email" dir="ltr" required autocomplete="email" placeholder="name@company.com"></label>
           <label>كلمة المرور (6 أحرف على الأقل)<input class="inp" id="lP" type="password" minlength="6" required autocomplete="new-password"></label>
           <label>تأكيد كلمة المرور<input class="inp" id="lP2" type="password" minlength="6" required autocomplete="new-password"></label>
           <button class="btn" type="submit">إنشاء الحساب والدخول</button>
         </form>
         <p class="msg" id="lM" role="status"></p>`
      : `<h2 id="agT">تسجيل الدخول</h2>
         <p>سجّل الدخول بالبريد الإلكتروني وكلمة المرور اللذين أنشأهما لك مدير البرنامج.</p>
         <form id="lf">
           <label>البريد الإلكتروني<input class="inp" id="lE" type="email" dir="ltr" required autocomplete="username" placeholder="name@company.com"></label>
           <label>كلمة المرور<input class="inp" id="lP" type="password" required autocomplete="current-password"></label>
           <button class="btn" type="submit">دخول</button>
         </form>
         <p class="msg" id="lM" role="status"></p>
         <p class="fine">نسيت كلمة المرور؟ يستطيع مدير البرنامج تغييرها من شاشة «المستخدمين».</p>`,
  );
  const put = () => document.body.append(page);
  document.body ? put() : addEventListener("DOMContentLoaded", put);
  const $ = (s: string) => page.querySelector(s) as HTMLInputElement;
  return new Promise((done) => {
    $("#lf").addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = $("#lM");
      const email = cleanEmail($("#lE").value);
      const pw = $("#lP").value;
      const btn = page.querySelector("#lf button") as HTMLButtonElement;
      btn.disabled = true;
      try {
        if (first) {
          if (pw !== $("#lP2").value) throw new Error("كلمتا المرور غير متطابقتين.");
          if (!validEmail(email)) throw new Error("أدخل بريدًا إلكترونيًا صحيحًا.");
          const salt = newSalt();
          const all = read("users");
          all[email] = { name: $("#lN").value.trim(), role: "admin", active: true, salt, hash: await hashPw(pw, salt), updatedAt: Date.now(), updatedBy: email };
          write("users", all);
        } else {
          const u = (read("users") as Record<string, UserRec>)[email];
          if (!u || !u.hash || (await hashPw(pw, u.salt || "")) !== u.hash) throw new Error("البريد الإلكتروني أو كلمة المرور غير صحيحة.");
          if (!u.active) throw new Error("هذا الحساب موقوف. تواصل مع مدير البرنامج.");
        }
        localStorage.setItem(SESSION, email);
        page.remove();
        done(email);
      } catch (x) {
        msg.textContent = (x as Error).message;
        btn.disabled = false;
      }
    });
  });
}

/* ---------- البرنامج ---------- */
export async function startLocal() {
  let email = localStorage.getItem(SESSION) || "";
  let u = (read("users") as Record<string, UserRec>)[email];
  if (!u || !u.active) {
    email = await signIn();
    u = (read("users") as Record<string, UserRec>)[email];
  }
  const me: Me = { email, name: u.name || email.split("@")[0], role: u.role, aiEnabled: false };
  const isApprover = me.role === "admin" || me.role === "approver";
  const isWriter = me.role !== "viewer";

  /* إشعارات التغيير */
  const subs = new Map<string, Set<() => void>>();
  const notify = (col: string) => setTimeout(() => subs.get(col)?.forEach((f) => f()), 0);
  const listen = (col: string, f: () => void) => {
    if (!subs.has(col)) subs.set(col, new Set());
    subs.get(col)!.add(f);
    setTimeout(f, 0);
    return () => subs.get(col)!.delete(f);
  };
  addEventListener("storage", (e) => e.key?.startsWith(P) && notify(e.key.slice(P.length)));

  /* نفس قواعد firestore.rules */
  const approved = (id: string, rec: Data | undefined) => {
    const a = read("approvals")[id];
    return !!a && a.status === "معتمد" && a.forSubmit === (rec?.submittedAt ?? null);
  };
  function check(col: string, id: string, before: Data | undefined, after: Data) {
    if (!isWriter) throw denied("صلاحيتك للاطلاع فقط، ولا يُسمح لك بالتعديل.");
    if (col === "records" && before && !isApprover && approved(id, before))
      throw denied("النموذج معتمد ومقفل. التعديل لرئيس القسم فقط.");
    if (col === "approvals" && (!isApprover || after.by !== me.email)) throw denied("الاعتماد لرئيس القسم فقط.");
    if (col === "settings" && !isApprover) throw denied("تعديل القوائم لرئيس القسم فقط.");
    if (col === "users") throw denied("يُعدَّل المستخدمون من شاشة المستخدمين فقط.");
    if (!["records", "ncs", "approvals", "settings"].includes(col)) throw denied("غير مسموح.");
  }

  /* سجل التعديلات */
  function logAudit(col: string, id: string, before: Data | undefined, after: Data) {
    const skip = new Set(["updatedAt", "history", "hash", "salt"]);
    const changed = before
      ? Object.keys({ ...before, ...after }).filter((k) => !skip.has(k) && JSON.stringify(before[k]) !== JSON.stringify(after[k]))
      : [];
    if (before && !changed.length) return;
    const hist = Array.isArray(after.history) ? after.history : [];
    const strip = (d: Data | undefined) => (d ? Object.fromEntries(Object.entries(d).filter(([k]) => k !== "hash" && k !== "salt")) : d);
    const list = JSON.parse(localStorage.getItem(P + "audit") || "[]");
    list.unshift({
      at: Date.now(),
      col,
      id,
      label: String(after.code || after.recordCode || after.name || id),
      action: !before ? "create" : after.deleted && !before.deleted ? "delete" : "update",
      act: hist[hist.length - 1]?.act || null,
      changed,
      before: before ? Object.fromEntries(changed.map((k) => [k, before[k] ?? null])) : null,
      by: me.email,
      data: strip(after),
    });
    localStorage.setItem(P + "audit", JSON.stringify(list.slice(0, 3000)));
  }

  const snap = (id: string, d: Data | undefined): Snap => ({
    id,
    exists: d !== undefined,
    data: () => (d === undefined ? undefined : structuredClone(d)),
    metadata: { fromCache: false },
  });
  const save = (col: string, id: string, data: Data, skipCheck = false) => {
    const all = read(col);
    const before = all[id];
    const after = JSON.parse(JSON.stringify(data));
    if (!skipCheck) check(col, id, before, after);
    all[id] = after;
    write(col, all);
    logAudit(col, id, before, after);
    notify(col);
  };
  const docRef = (col: string, id: string) => ({
    id,
    set: async (data: object) => save(col, id, data as Data),
    onSnapshot: (cb: (s: Snap) => void) => listen(col, () => cb(snap(id, read(col)[id]))),
  });
  const db = {
    collection: (col: string) => ({
      doc: (id: string) => docRef(col, id),
      onSnapshot: (cb: (s: { docs: Snap[]; metadata: { fromCache: boolean } }) => void) =>
        listen(col, () => cb({ docs: Object.entries(read(col)).map(([id, d]) => snap(id, d)), metadata: { fromCache: false } })),
    }),
    doc: (path: string) => {
      const [col, id] = String(path).split("/");
      return docRef(col, id);
    },
  };

  const listUsers = () =>
    Object.entries(read("users") as Record<string, UserRec>).map(([e, d]) => ({
      email: e,
      name: d.name || e,
      role: d.role,
      active: d.active !== false,
    }));
  const user = {
    id: async () => me.email,
    canEdit: async () => isApprover,
    role: async () => me.role,
    profiles: async (ids: string[]) => {
      const by = Object.fromEntries(listUsers().map((x) => [x.email, x.name]));
      return Object.fromEntries(ids.map((id) => [id, { name: by[id] || id }]));
    },
  };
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

  const admin = {
    needsPassword: true,
    listUsers: async () => listUsers(),
    saveUser: async (x: { email: string; name: string; role: Role; active: boolean; password?: string }) => {
      if (me.role !== "admin") throw denied("إدارة المستخدمين لمدير البرنامج فقط.");
      const email = cleanEmail(x.email);
      if (!validEmail(email)) throw new Error("أدخل بريدًا إلكترونيًا صحيحًا.");
      if (!ROLES.includes(x.role)) throw new Error("صلاحية غير معروفة.");
      if (email === me.email && (x.role !== "admin" || !x.active)) throw new Error("لا يمكنك سحب صلاحية المدير من نفسك.");
      const all = read("users") as Record<string, UserRec>;
      const prev = all[email];
      if (!prev && !x.password) throw new Error("أدخل كلمة مرور للمستخدم الجديد.");
      if (x.password && x.password.length < 6) throw new Error("يجب ألا تقل كلمة المرور عن 6 أحرف.");
      const next: UserRec = { ...prev, name: x.name.trim() || email.split("@")[0], role: x.role, active: !!x.active, updatedAt: Date.now(), updatedBy: me.email };
      if (x.password) {
        next.salt = newSalt();
        next.hash = await hashPw(x.password, next.salt);
      }
      save("users", email, next as Data, true);
    },
    audit: async (before?: number, n = 100) =>
      (JSON.parse(localStorage.getItem(P + "audit") || "[]") as Array<{ at: number }>).filter((r) => !before || r.at < before).slice(0, n),
    exportAll: async () => {
      if (me.role !== "admin") throw denied("النسخة الاحتياطية لمدير البرنامج فقط.");
      const out: Record<string, unknown> = { exportedAt: new Date().toISOString(), exportedBy: me.email };
      for (const c of ["records", "ncs", "approvals", "settings"]) out[c] = Object.entries(read(c)).map(([id, d]) => ({ id, ...d }));
      out.users = listUsers();
      return out;
    },
  };

  (window as any).platform = {
    me: async () => me,
    admin: me.role === "admin" ? admin : undefined,
    signOut: () => {
      localStorage.removeItem(SESSION);
      location.reload();
    },
    downloads,
    mode: "local",
    storageNote: "البيانات محفوظة على هذا الجهاز",
    uploadNote: "رفع الصور يعمل بعد ربط البرنامج بالخادم. أدخل بيانات النموذج يدويًا.",
  };
  const caps: Record<string, unknown> = { db, user, downloads };
  return { use: async (name: string) => caps[name] ?? null };
}
