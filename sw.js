const SHELL = "frz-shell-v7", AUDIO = "frz-audio-v1";
const FILES = ["/", "/index.html", "/style.css", "/app.js?v=5", "/config.js", "/pip.js", "/offline.js", "/cover.js", "/hub.js", "/logo.jpg", "/favicon.png", "/icon-192.png", "/icon-512.png", "/manifest.webmanifest"];
const CDN = /(^|\.)(fonts\.googleapis\.com|fonts\.gstatic\.com|drive\.google\.com|googleusercontent\.com)$/;

addEventListener("install", e => {
  skipWaiting();
  e.waitUntil(caches.open(SHELL).then(c => Promise.allSettled(FILES.map(f => c.add(f)))));
});
addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== SHELL && k !== AUDIO) await caches.delete(k);
  await clients.claim();
})()));

// Saved songs come from the cache, with Range support so seeking works.
async function audio(req, u) {
  const hit = await (await caches.open(AUDIO)).match(u.pathname);
  if (!hit) return new Response("", { status: 404 });
  const b = await hit.blob(), size = b.size, type = hit.headers.get("content-type") || "audio/mpeg";
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get("range") || "");
  if (!m) return new Response(b, { headers: { "Content-Type": type, "Content-Length": size, "Accept-Ranges": "bytes" } });
  const start = m[1] === "" ? Math.max(0, size - +m[2]) : +m[1];
  const end = m[1] === "" || m[2] === "" ? size - 1 : Math.min(+m[2], size - 1);
  if (start >= size) return new Response("", { status: 416, headers: { "Content-Range": "bytes */" + size } });
  return new Response(b.slice(start, end + 1), { status: 206, headers: { "Content-Type": type, "Content-Length": end - start + 1, "Content-Range": `bytes ${start}-${end}/${size}`, "Accept-Ranges": "bytes" } });
}
// Own files: network first so updates show up, cache when offline.
async function network(req) {
  const c = await caches.open(SHELL);
  try {
    const r = await fetch(req);
    if (r.ok && r.type === "basic") c.put(req, r.clone());
    return r;
  } catch (err) {
    return (await c.match(req)) || (req.mode === "navigate" && (await c.match("/index.html"))) || Response.error();
  }
}
// Fonts and cover art: show the cached copy, refresh it in the background.
async function swr(req) {
  const c = await caches.open(SHELL), old = await c.match(req);
  const fresh = fetch(req).then(r => { if (r.ok || r.type === "opaque") c.put(req, r.clone()); return r }).catch(() => old);
  return old || fresh;
}
addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET") return;
  if (u.origin === location.origin) e.respondWith(u.pathname.startsWith("/_offline/") ? audio(r, u) : network(r));
  else if (CDN.test(u.hostname) && !u.pathname.startsWith("/drive/v3")) e.respondWith(swr(r));
});
