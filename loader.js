// Apollo Redline (web) start page: signs in, fetches the app for this account, unpacks it onto the device, opens it.
// The app's own files are sealed (AES-256-GCM); the key is handed out by Apollo Cloud to an account in good standing.
// (a stand-in server can be named only when the page itself is served from this computer, for tests)
const CLOUD = (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).get('cloud')) || 'https://mmaqwemqbxwngqxtnsug.supabase.co', KEY = 'sb_publishable_bTwWDA1-4Ef3sXb8huQ2cg_JNpMFfqa'
const ROOT = new URL('./', location.href).pathname, LIC = 'apr-lic', BUN = 'apr-web-bundle'
const $ = s => document.querySelector(s), msg = (t, err) => { const m = $('#msg'); m.textContent = t || ''; m.className = err ? 'err' : '' }
const bar = f => { $('#bar').hidden = f == null; if (f != null) $('#bar i').style.width = Math.round(f * 100) + '%' }
const lic = () => { try { return JSON.parse(localStorage.getItem(LIC) || 'null') } catch { return null } }
const bun = () => { try { return JSON.parse(localStorage.getItem(BUN) || 'null') } catch { return null } }
const MIME = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', svg: 'image/svg+xml', ico: 'image/x-icon', wasm: 'application/wasm', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf', txt: 'text/plain', gz: 'application/gzip', pdf: 'application/pdf', webmanifest: 'application/manifest+json', map: 'application/json', bcmap: 'application/octet-stream', pfb: 'application/octet-stream' }
const mime = p => MIME[(p.split('.').pop() || '').toLowerCase()] || 'application/octet-stream'

async function auth(path, body) {
  const r = await fetch(`${CLOUD}/auth/v1/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: KEY }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error_description || j.msg || j.message || `Sign-in failed (${r.status})`), { status: r.status }); return j
}
async function fn(name, action, body, token) {
  const r = await fetch(`${CLOUD}/functions/v1/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: KEY, authorization: `Bearer ${token}` }, body: JSON.stringify({ action, ...body }) })
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || `Apollo Cloud error ${r.status}`), { status: r.status, locked: !!j.locked, auth: !!j.auth }); return j
}
const keep = (s, name) => { const o = lic() || {}; localStorage.setItem(LIC, JSON.stringify({ ...o, session: { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600) }, user: { id: s.user?.id || o.user?.id, email: s.user?.email || o.user?.email, name: name ?? o.user?.name ?? s.user?.user_metadata?.full_name ?? '' }, lastOnline: Date.now(), maxSeen: Date.now() })) }
/** a fresh access token from the kept session, or null when there is none / it has expired */
async function token() {
  const o = lic(); if (!o?.session?.refresh_token) return null
  if (o.session.expires_at && o.session.expires_at * 1000 - Date.now() > 120e3) return o.session.access_token
  try { const s = await auth('token?grant_type=refresh_token', { refresh_token: o.session.refresh_token }); keep(s); return s.access_token }
  catch (e) { if (e.status >= 400 && e.status < 500) { localStorage.removeItem(LIC); return null } throw e }
}

// ── the form ───────────────────────────────────────────────────────────────────────────────────────────────────────
let mode = 'in'
function form(m, note) {
  mode = m; $('#form').hidden = false; bar(null); msg(note || '', !!note)
  $('#fName').hidden = m === 'in' || m === 'reset'; $('#fPass').hidden = m === 'name' || m === 'reset'; $('#fEmail').hidden = m === 'name'
  $('#go').textContent = m === 'in' ? 'Sign in' : m === 'up' ? 'Start the 14-day trial' : m === 'reset' ? 'Email me a reset link' : 'Continue'
  $('#alt').textContent = m === 'in' ? 'New here? Create an account' : 'Have an account? Sign in'; $('#alt').hidden = m === 'name'
  $('#forgot').hidden = m !== 'in'
  $('#title').textContent = m === 'up' ? 'Create your account' : m === 'name' ? 'Your name' : m === 'reset' ? 'Reset your password' : 'Sign in'
}
async function submit(ev) {
  ev.preventDefault(); const email = $('#email').value.trim(), pass = $('#pass').value, name = $('#name').value.trim()
  $('#go').disabled = true; msg('')
  try {
    if (mode === 'reset') { await auth('recover', { email }); form('in'); msg('Check your email for the reset link.'); return }
    if (mode === 'in') keep(await auth('token?grant_type=password', { email, password: pass }))
    else if (mode === 'up') {
      if (name.length < 2) throw new Error('Enter your full name.')
      const s = await auth('signup', { email, password: pass, data: { full_name: name } })
      if (!s.access_token) { form('in'); msg('Check your email to confirm the account, then sign in.'); return }
      keep(s, name); await fn('redline-session', 'profile', { name }, s.access_token)
    } else if (mode === 'name') { if (name.length < 2) throw new Error('Enter your full name.'); const t = await token(); await fn('redline-session', 'profile', { name }, t); const o = lic(); o.user.name = name; localStorage.setItem(LIC, JSON.stringify(o)) }
    $('#form').hidden = true; await start()
  } catch (e) { msg(/Invalid login/i.test(e.message) ? 'That email and password don’t match.' : e.message, true) }
  finally { $('#go').disabled = false }
}

// ── the bundle ─────────────────────────────────────────────────────────────────────────────────────────────────────
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
async function download(url, size) {
  const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw new Error(`Download failed (${r.status})`)
  const total = +r.headers.get('content-length') || size || 0, rd = r.body.getReader(), parts = []; let got = 0
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; if (total) bar(Math.min(1, got / total) * 0.8) }
  const out = new Uint8Array(got); let o = 0; for (const p of parts) { out.set(p, o); o += p.length } return out
}
async function install(L, key) {
  msg(`Getting Apollo Redline™ ${L.version}…`); bar(0)
  const raw = await download(ROOT + 'b/' + L.file, L.size)
  if (hex(await crypto.subtle.digest('SHA-256', raw)) !== L.sha256) throw new Error('The download did not arrive whole. Try again.')
  // APRW1 | iv(12) | AES-256-GCM(gzip(container))
  const k = await crypto.subtle.importKey('raw', Uint8Array.from(atob(key), c => c.charCodeAt(0)), 'AES-GCM', false, ['decrypt'])
  const gz = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.subarray(5, 17) }, k, raw.subarray(17))
  bar(0.86)
  const buf = new Uint8Array(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  const n = new DataView(buf.buffer).getUint32(0, true), index = JSON.parse(new TextDecoder().decode(buf.subarray(4, 4 + n))), base = 4 + n
  const name = 'apr-app-' + L.file, c = await caches.open(name)
  let i = 0
  for (const f of index) { await c.put(ROOT + '_f/' + f.p, new Response(buf.subarray(base + f.o, base + f.o + f.n), { headers: { 'content-type': mime(f.p), 'content-length': String(f.n) } })); if (++i % 40 === 0) bar(0.86 + 0.1 * i / index.length) }
  // the libraries the app cannot open without (the rest are fetched when first used)
  const lib = await caches.open('apr-lib'), need = (L.core || []).filter(Boolean)
  await Promise.all(need.map(async p => { const u = ROOT + 'app/' + p; if (await lib.match(u)) return; const r = await fetch(u); if (r.ok) await lib.put(u, r) }))
  await (await caches.open('apr-meta')).put(ROOT + '_current', new Response(name))
  localStorage.setItem(BUN, JSON.stringify({ version: L.version, file: L.file, at: Date.now() }))
  for (const k2 of await caches.keys()) if (k2.startsWith('apr-app-') && k2 !== name) await caches.delete(k2)
  bar(1)
}
const have = async b => !!b && !!(await caches.has('apr-app-' + b.file)) && !!(await (await caches.open('apr-meta')).match(ROOT + '_current'))
const open = () => location.replace(ROOT + 'app/index.html' + (location.hash || ''))

async function start() {
  msg('Starting…')
  if (!('serviceWorker' in navigator) || !window.caches || !crypto.subtle || !window.DecompressionStream) return msg('This browser is too old for Apollo Redline™. Update iPadOS / the browser and try again.', true)
  await navigator.serviceWorker.register(ROOT + 'sw.js', { scope: ROOT })
  await navigator.serviceWorker.ready
  if (!navigator.serviceWorker.controller) await new Promise(r => { navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }); setTimeout(r, 2500) })
  const cur = bun(), ok = await have(cur)
  let L = null
  try { const r = await fetch(ROOT + 'b/latest.json', { cache: 'no-store' }); if (r.ok) L = await r.json() } catch { /* offline */ }
  if (!L) { if (ok) return open(); return msg('No connection. Apollo Redline™ needs one the first time it opens on this device.', true) }
  if (ok && cur.file === L.file) return open()
  // a new version (or the first): the key comes from Apollo Cloud for a signed-in account in good standing
  let t = null
  try { t = await token() } catch { if (ok) return open(); return msg('No connection to Apollo Cloud. Try again in a moment.', true) }
  if (!t) return form('in')
  let k
  try { k = await fn('redline-web', 'bundle', { file: L.file }, t) }
  catch (e) {
    if (e.auth && /setting up/i.test(e.message)) return form('name')
    if (e.status === 401) { localStorage.removeItem(LIC); return form('in', 'Your sign-in expired. Sign in again.') }
    if (e.locked) { $('#out').hidden = false; return msg(e.message, true) }
    if (ok) return open()
    $('#retry').hidden = false; return msg(e.message, true)
  }
  try { await install(L, k.key) } catch (e) { if (ok) return open(); $('#retry').hidden = false; bar(null); return msg(e.message || String(e), true) }
  open()
}
$('#form').addEventListener('submit', submit)
$('#alt').addEventListener('click', () => form(mode === 'in' ? 'up' : 'in'))
$('#forgot').addEventListener('click', () => form('reset'))
$('#retry').addEventListener('click', () => { $('#retry').hidden = true; start() })
$('#out').addEventListener('click', () => { localStorage.removeItem(LIC); $('#out').hidden = true; form('in') })
start().catch(e => { $('#retry').hidden = false; msg(e.message || String(e), true) })
