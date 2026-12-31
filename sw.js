const scope = self.registration.scope
const prefix = 'sidao-' + scope + '-'
const cacheName = prefix + 'winter-2027'
const images = ['avatar.png','apple-touch-icon.png','manifest.webmanifest']
const asset = /^assets\/index-[\w-]+\.(?:js|css)$/

// Registration happens after the initial page request. Install the complete
// public shell here so the very next visit can be offline.
async function install() {
  const page = await fetch(scope, {cache:'no-cache'})
  if (!page.ok) throw new Error('Shell unavailable')
  const html = await page.clone().text()
  const dependencies = [...html.matchAll(/(?:src|href)="\.\/([^"]+)"/g)]
    .map(match => match[1]).filter(file => asset.test(file))
  const cache = await caches.open(cacheName)
  await cache.addAll([...images,...dependencies].map(file => new Request(scope + file, {cache:'no-cache'})))
  await cache.put(scope, page)
  await self.skipWaiting()
}
self.addEventListener('install', event => event.waitUntil(install()))
self.addEventListener('activate', event => event.waitUntil((async () => {
  const names = await caches.keys()
  await Promise.all(names.filter(name => name.startsWith(prefix) && name !== cacheName)
    .map(name => caches.delete(name)))
  await self.clients.claim()
})()))

// Never persist API responses, credentials or room-specific URLs. Refresh the
// HTML from the network and cache each new hashed bundle at its own URL.
async function publicAsset(key) {
  let response
  try { response = await fetch(key, {cache:'no-cache'}) } catch {}
  if (response?.ok) {
    try {
      const cache = await caches.open(cacheName)
      await cache.put(key, response.clone())
    } catch { /* Storage restrictions should not block an online visit. */ }
    return response
  }
  return (await caches.match(key, {cacheName})) || response || Response.error()
}
self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return
  const url = new URL(request.url)
  url.search = url.hash = ''
  const file = url.href.slice(scope.length)
  if (request.mode === 'navigate' && (file === '' || file === 'index.html')) {
    event.respondWith(publicAsset(scope))
  } else if (asset.test(file) || images.includes(file)) {
    event.respondWith(publicAsset(url.href))
  }
})

self.addEventListener('push', event => event.waitUntil((async () => {
  const p = event.data?.json() || {}
  await self.registration.showNotification(p.title || 'Мумумуж ❤️', {
    icon:scope + 'avatar.png', body:p.body, tag:p.tag, data:{room:p.room}
  })
  await self.navigator.setAppBadge?.(1)
})()))
self.addEventListener('notificationclick', event => event.waitUntil((async () => {
  event.notification.close()
  const room = event.notification.data?.room === 'test' ? 'test' : 'live'
  const clients = await self.clients.matchAll({type:'window'})
  const guest = clients.find(client => {
    const url = new URL(client.url)
    return url.href.startsWith(scope) && url.searchParams.get('room') === room &&
      !url.searchParams.has('admin') && !url.hash.startsWith('#admin=')
  })
  if (!guest) return self.clients.openWindow(scope + '?room=' + room)
  guest.postMessage({type:'open-chat', room})
  return guest.focus()
})()))
