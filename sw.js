/* 실시간 통역 자막 — 서비스 워커
   - 앱 화면(페이지·아이콘)을 저장해 두어 인터넷이 없어도 앱이 열린다 (통역 자체는 인터넷이 필요)
   - 페이지는 항상 네트워크 먼저: GitHub에 새 버전을 올리면 다음 실행 때 바로 반영된다
   - 다른 앱에서 '공유'로 보낸 음성·영상 파일을 받아 페이지로 넘긴다 (manifest의 share_target)
   - Gemini API 같은 다른 서버로 가는 요청과 WebSocket은 건드리지 않는다 */
const SHELL_CACHE = "lt-shell-v1";
const SHARE_CACHE = "lt-share";
const SHELL = ["./", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/maskable-512.png"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(SHELL_CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== SHELL_CACHE && k !== SHARE_CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function receiveShare(request) {
  try {
    const form = await request.formData();
    const file = form.get("audio");
    if (file && file.size) {
      const cache = await caches.open(SHARE_CACHE);
      await cache.put("./shared-file", new Response(file, { headers: {
        "Content-Type": file.type || "application/octet-stream",
        "X-File-Name": encodeURIComponent(file.name || "shared-audio") } }));
    }
  } catch (err) { /* 파일을 못 받아도 앱은 연다 */ }
  return Response.redirect(new URL("./?shared=1", self.registration.scope).href, 303);
}

self.addEventListener("fetch", event => {
  const req = event.request, url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.method === "POST" && url.pathname.endsWith("/share")) { event.respondWith(receiveShare(req)); return; }
  if (req.method !== "GET") return;
  if (req.mode === "navigate") { // 페이지: 네트워크 먼저, 안 되면 저장해 둔 화면
    event.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(SHELL_CACHE).then(cache => cache.put("./", copy)); }
      return res;
    }).catch(() => caches.match("./", { ignoreSearch: true })));
    return;
  }
  event.respondWith(caches.match(req).then(hit => hit || fetch(req))); // 아이콘·manifest: 저장본 먼저
});
