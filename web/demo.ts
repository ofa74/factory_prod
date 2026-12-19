/*
 * وضع التجربة: البرنامج كله شغال من غير أي سيرفر.
 * البيانات بتتحفظ في المتصفح على نفس الجهاز (localStorage)، ومن غير صور ولا ذكاء اصطناعي ولا تسجيل دخول.
 * بيتفعّل لما public/app-config.json يكون فيه "mode": "demo".
 */
import { loginPage } from "./login";

type Data = Record<string, unknown>;
type Snap = { id: string; exists: boolean; data: () => Data | undefined; metadata: { fromCache: boolean } };

export async function startDemo() {
  // صفحة دخول للتجربة: مفيش حسابات، زرار واحد بيدخلك
  const IN = "qa-demo-in";
  if (!localStorage.getItem(IN)) {
    const page = loginPage(`
      <h2 id="agT">النسخة التجريبية</h2>
      <p>دي نسخة للتجربة: البيانات بتتحفظ على الجهاز ده بس، ومن غير صور ولا مساعد ذكي. في النسخة الكاملة هتدخل بحساب Google أو برابط على الإيميل.</p>
      <button class="btn" id="dIn" type="button">ادخل على النسخة التجريبية</button>`);
    const put = () => document.body.append(page);
    document.body ? put() : addEventListener("DOMContentLoaded", put);
    await new Promise<void>((r) =>
      page.querySelector("#dIn")!.addEventListener("click", () => {
        localStorage.setItem(IN, "1");
        page.remove();
        r();
      }),
    );
  }
  const KEY = (col: string) => "qa-demo:" + col;
  const read = (col: string): Record<string, Data> => {
    try {
      return JSON.parse(localStorage.getItem(KEY(col)) || "{}");
    } catch {
      return {};
    }
  };
  const subs = new Map<string, Set<() => void>>();
  const notify = (col: string) => setTimeout(() => subs.get(col)?.forEach((f) => f()), 0);
  const listen = (col: string, f: () => void) => {
    if (!subs.has(col)) subs.set(col, new Set());
    subs.get(col)!.add(f);
    setTimeout(f, 0);
    return () => subs.get(col)!.delete(f);
  };
  // تعديل من تاب تانية على نفس الجهاز
  addEventListener("storage", (e) => e.key?.startsWith("qa-demo:") && notify(e.key.slice(8)));

  // سجل تعديلات محلي، بنفس شكل سجل السيرفر
  function logAudit(col: string, id: string, before: Data | undefined, after: Data) {
    const skip = new Set(["updatedAt", "history"]);
    const changed = before
      ? Object.keys({ ...before, ...after }).filter((k) => !skip.has(k) && JSON.stringify(before[k]) !== JSON.stringify(after[k]))
      : [];
    if (before && !changed.length) return;
    const hist = Array.isArray(after.history) ? (after.history as Array<{ act?: string }>) : [];
    const list = JSON.parse(localStorage.getItem("qa-demo-audit") || "[]");
    list.unshift({
      at: Date.now(), col, id, label: String(after.code || after.recordCode || after.name || id),
      action: !before ? "create" : after.deleted && !before.deleted ? "delete" : "update",
      act: hist[hist.length - 1]?.act || null, changed,
      before: before ? Object.fromEntries(changed.map((k) => [k, before[k] ?? null])) : null,
      by: me.email, data: after,
    });
    localStorage.setItem("qa-demo-audit", JSON.stringify(list.slice(0, 2000)));
  }
  const snap = (id: string, d: Data | undefined): Snap => ({
    id,
    exists: d !== undefined,
    data: () => (d === undefined ? undefined : structuredClone(d)),
    metadata: { fromCache: false },
  });
  const docRef = (col: string, id: string) => ({
    id,
    set: async (data: object) => {
      const all = read(col);
      const before = all[id];
      all[id] = JSON.parse(JSON.stringify(data));
      logAudit(col, id, before, all[id]);
      try {
        localStorage.setItem(KEY(col), JSON.stringify(all));
      } catch {
        throw Object.assign(new Error("مساحة المتصفح خلصت"), { code: "quota" });
      }
      notify(col);
    },
    onSnapshot: (cb: (s: Snap) => void) => listen(col, () => cb(snap(id, read(col)[id]))),
  });
  const db = {
    collection: (col: string) => ({
      doc: (id: string) => docRef(col, id),
      onSnapshot: (cb: (s: { docs: Snap[]; metadata: { fromCache: boolean } }) => void) =>
        listen(col, () =>
          cb({ docs: Object.entries(read(col)).map(([id, d]) => snap(id, d)), metadata: { fromCache: false } }),
        ),
    }),
    doc: (path: string) => {
      const [col, id] = String(path).split("/");
      return docRef(col, id);
    },
  };

  const me = { email: "demo@example.com", name: "مستخدم تجريبي", role: "admin" as const, aiEnabled: false };
  const user = {
    id: async () => me.email,
    canEdit: async () => true,
    role: async () => me.role,
    profiles: async (ids: string[]) => { const by = Object.fromEntries(users().map((u) => [u.email, u.name])); return Object.fromEntries(ids.map((id) => [id, { name: by[id] || id }])); },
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

  const bar = document.createElement("div");
  bar.setAttribute("role", "status");
  bar.className = "demo-bar";
  bar.textContent = "نسخة تجريبية: البيانات بتتحفظ على الجهاز ده بس، ومن غير صور ولا مساعد ذكي.";
  const put = () => document.body.prepend(bar);
  document.body ? put() : addEventListener("DOMContentLoaded", put);

  const users = () => {
    const u = read("users");
    if (!u[me.email]) u[me.email] = { name: me.name, role: "admin", active: true };
    return Object.entries(u).map(([email, d]) => ({ email, ...(d as object) })) as Array<{ email: string; name: string; role: string; active: boolean }>;
  };
  const admin = {
    listUsers: async () => users(),
    saveUser: async (u: { email: string; name: string; role: string; active: boolean }) => {
      const email = u.email.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("إيميل غير صالح");
      await docRef("users", email).set({ name: u.name.trim() || email.split("@")[0], role: u.role, active: !!u.active });
    },
    audit: async (before?: number, n = 100) =>
      (JSON.parse(localStorage.getItem("qa-demo-audit") || "[]") as Array<{ at: number }>).filter((r) => !before || r.at < before).slice(0, n),
    exportAll: async () => {
      const out: Record<string, unknown> = { exportedAt: new Date().toISOString(), demo: true };
      for (const c of ["records", "ncs", "approvals", "settings"]) out[c] = Object.entries(read(c)).map(([id, d]) => ({ id, ...d }));
      out.users = users();
      return out;
    },
  };
  (window as any).platform = {
    me: async () => me,
    admin,
    signOut: () => {
      localStorage.removeItem(IN);
      location.reload();
    },
    downloads,
    mode: "demo",
    uploadNote: "النسخة التجريبية من غير صور: سجّل بيانات النموذج بإيدك.",
  };
  const caps: Record<string, unknown> = { db, user, downloads };
  return { use: async (name: string) => caps[name] ?? null };
}
