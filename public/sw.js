/*
 * Service Worker: بيخدم صور النماذج على المسار /_blob/<id>
 * بيجيب الصورة من Firebase Storage بتوكن المستخدم (قواعد الصلاحيات بتتطبق)،
 * ويحتفظ بنسخة على الجهاز علشان متتحملش تاني (الصور مابتتغيرش بعد الرفع).
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || !url.pathname.startsWith("/_blob/")) return;
  e.respondWith(blob(url.pathname.slice(7)));
});

async function blob(id) {
  if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) return new Response("not found", { status: 404 });
  const cache = await caches.open("qa-blobs");
  const key = "/_blob/" + id;
  const hit = await cache.match(key);
  if (hit) return hit;

  const t = await (await caches.open("qa-auth")).match("/__token");
  if (!t) return new Response("sign in required", { status: 401 });
  const { token, bucket, base } = await t.json();
  const src = `${base}/v0/b/${bucket}/o/${encodeURIComponent("files/" + id)}?alt=media`;
  const r = await fetch(src, { headers: { Authorization: "Firebase " + token } });
  if (!r.ok) return new Response("not available", { status: r.status });

  const res = new Response(r.body, {
    headers: {
      "content-type": r.headers.get("content-type") || "application/octet-stream",
      "x-content-type-options": "nosniff",
    },
  });
  await cache.put(key, res.clone());
  return res;
}
