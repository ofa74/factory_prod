import { start } from "./platform";
import { startDemo } from "./demo";

// public/app-config.json بيحدد البرنامج شغال إزاي: demo أو lite (مجاني) أو full (Blaze)
const ready = fetch("/app-config.json", { cache: "no-store" })
  .then((r) => (r.ok ? r.json() : {}))
  .catch(() => ({}))
  .then((c: { mode?: string }) => (c.mode === "demo" ? startDemo() : start(c.mode === "lite" ? "lite" : "full")))
  .catch((e) => {
    console.error(e);
    document.body.insertAdjacentHTML(
      "afterbegin",
      `<p style="position:fixed;inset:0 0 auto;z-index:200;margin:0;padding:12px;background:#b42318;color:#fff;text-align:center">البرنامج مقدرش يتصل بـ Firebase. حدّث الصفحة، ولو المشكلة فضلت كلّم مسؤول البرنامج.</p>`,
    );
    return { use: async (_: string) => null };
  });

(window as any).claude = Object.freeze({ use: (name: string) => ready.then((p) => p.use(name)) });
