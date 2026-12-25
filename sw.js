// Apollo Redline (web): serves the app from what the start page unpacked onto this device, so it opens with or
// without a connection. Third-party libraries come from the site and are kept after first use.
const ROOT = new URL('./', self.location.href).pathname, APP = ROOT + 'app/'
const ORT = '1.31.0-dev.20260914-8d85527a0'   // the onnxruntime-web that vendor/transformers.min.js was built with (as main.js)
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
const current = async () => { const m = await caches.open('apr-meta'), r = await m.match(ROOT + '_current'); return r ? r.text() : null }
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url)
  if (u.origin !== self.location.origin || !u.pathname.startsWith(APP) || e.request.method !== 'GET') return
  e.respondWith((async () => {
    // voice: the speech model and its runtime, fetched once (Hugging Face / jsDelivr) and kept on this device; speech is
    // recognised here, nothing of it leaves the device
    if (u.pathname.startsWith(APP + 'voice-cache/')) {
      const rel = decodeURIComponent(u.pathname.slice((APP + 'voice-cache/').length)), [kind, ...rest] = rel.split('/')
      const src = kind === 'hf' ? `https://huggingface.co/${rest.slice(0, 2).join('/')}/resolve/main/${rest.slice(2).join('/')}` : `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT}/dist/${rest.join('/')}`
      const vc = await caches.open('apr-voice'), had = await vc.match(u.pathname); if (had) return had
      try { const r = await fetch(src); if (!r.ok) return new Response('Not found', { status: 404 }); const out = new Response(r.body, { headers: { 'content-type': /\.wasm$/.test(rel) ? 'application/wasm' : /\.m?js$/.test(rel) ? 'text/javascript' : /\.json$/.test(rel) ? 'application/json' : 'application/octet-stream' } }); vc.put(u.pathname, out.clone()); return out } catch { return new Response('Offline', { status: 504 }) }
    }
    const name = await current()
    let path = decodeURIComponent(u.pathname.slice(APP.length)) || 'index.html'; if (path.endsWith('/')) path += 'index.html'
    if (name) { const c = await caches.open(name), hit = await c.match(ROOT + '_f/' + path); if (hit) return hit }
    else if (e.request.mode === 'navigate') return Response.redirect(ROOT, 302)
    // a library file that is not in the sealed bundle: from the site, kept for next time
    const lib = await caches.open('apr-lib'), kept = await lib.match(u.pathname)
    if (kept) return kept
    try { const r = await fetch(e.request); if (r.ok) lib.put(u.pathname, r.clone()); return r } catch { return new Response('Offline, and this file has not been used on this device yet.', { status: 504 }) }
  })())
})
