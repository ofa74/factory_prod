/*
 * وضع التجربة: البرنامج كله شغال من غير أي سيرفر.
 * البيانات بتتحفظ في المتصفح على نفس الجهاز (localStorage)، ومن غير صور ولا ذكاء اصطناعي ولا تسجيل دخول.
 * بيتفعّل لما public/app-config.json يكون فيه "mode": "demo".
 */
type Data = Record<string, unknown>;
type Snap = { id: string; exists: boolean; data: () => Data | undefined; metadata: { fromCache: boolean } };

export async function startDemo() {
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
      all[id] = JSON.parse(JSON.stringify(data));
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

  const me = { email: "تجربة", name: "مستخدم تجريبي", role: "approver" as const, aiEnabled: false };
  const user = {
    id: async () => me.email,
    canEdit: async () => true,
    role: async () => me.role,
    profiles: async (ids: string[]) => Object.fromEntries(ids.map((id) => [id, { name: id === me.email ? me.name : id }])),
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
  bar.style.cssText =
    "position:sticky;top:0;z-index:150;background:#fff4d6;color:#5c4400;border-bottom:1px solid #e8c766;padding:6px 12px;font-size:14px;text-align:center";
  bar.textContent = "نسخة تجريبية: البيانات بتتحفظ على الجهاز ده بس، ومن غير صور ولا مساعد ذكي.";
  const put = () => document.body.prepend(bar);
  document.body ? put() : addEventListener("DOMContentLoaded", put);

  (window as any).platform = {
    me: async () => me,
    downloads,
    mode: "demo",
    uploadNote: "النسخة التجريبية من غير صور: سجّل بيانات النموذج بإيدك.",
  };
  const caps: Record<string, unknown> = { db, user, downloads };
  return { use: async (name: string) => caps[name] ?? null };
}
