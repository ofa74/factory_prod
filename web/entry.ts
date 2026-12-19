import { start } from "./platform";
import { startLocal } from "./local";

// public/app-config.json بيحدد البرنامج شغال إزاي: local (على الجهاز) أو lite (Firebase مجاني) أو full (Blaze)
const ready = fetch("/app-config.json", { cache: "no-store" })
  .then((r) => (r.ok ? r.json() : {}))
  .catch(() => ({}))
  .then((c: { mode?: string }) => (c.mode === "local" || c.mode === "demo" ? startLocal() : start(c.mode === "lite" ? "lite" : "full")))
  .catch((e) => {
    console.error(e);
    document.body.insertAdjacentHTML(
      "afterbegin",
      `<p style="position:fixed;inset:0 0 auto;z-index:200;margin:0;padding:12px;background:#b42318;color:#fff;text-align:center">تعذّر اتصال البرنامج بـ Firebase. حدّث الصفحة، وإن استمرت المشكلة فتواصل مع مسؤول البرنامج.</p>`,
    );
    return { use: async (_: string) => null };
  });

(window as any).claude = Object.freeze({ use: (name: string) => ready.then((p) => p.use(name)) });
