// Minimal service worker so the app can be installed and opens with a friendly
// message when there is no internet. Pages always come fresh from the network.
const SW = `
const OFFLINE = '<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><body style="font-family:sans-serif;text-align:center;padding:40px;background:#fafaf9"><h2>No internet</h2><p>Arnvix Dinein needs an internet connection. Check Wi-Fi or mobile data and try again.</p><button onclick="location.reload()" style="padding:10px 18px;border:0;border-radius:8px;background:#ea580c;color:#fff;font-weight:700">Try again</button></body>';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request).catch(() => new Response(OFFLINE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
`;

export function GET() {
  return new Response(SW, { headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "no-cache", "Service-Worker-Allowed": "/" } });
}
