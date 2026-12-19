/*
 * نقطة البداية: بتعرّف window.claude فوراً (قبل كود البرنامج)، وFirebase بيكمّل تحميل في الخلفية.
 */
import { start } from "./platform";

const ready = start().catch((e) => {
  console.error(e);
  document.body.insertAdjacentHTML(
    "afterbegin",
    `<p style="position:fixed;inset:0 0 auto;z-index:200;margin:0;padding:12px;background:#b42318;color:#fff;text-align:center">البرنامج مقدرش يتصل بـ Firebase. حدّث الصفحة، ولو المشكلة فضلت كلم مسؤول البرنامج.</p>`,
  );
  return { use: async () => null };
});

(window as any).claude = Object.freeze({ use: (name: string) => ready.then((p) => p.use(name)) });
