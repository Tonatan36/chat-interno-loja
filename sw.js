// Service worker: cache SÓ da casca do app (HTML/CSS/JS/ícones/manifest).
// NUNCA guarda mensagens, anexos, áudio, login ou resposta do Supabase:
// qualquer pedido para outro domínio (supabase.co, CDN) vai direto à rede.
const CACHE = 'chat-loja-casca-v1';
const CASCA = ['./', 'index.html', 'style.css', 'js/app.js', 'js/utils.js',
  'js/config.js', 'manifest.webmanifest', 'icons/icon.svg'];

self.addEventListener('install', ev => {
  ev.waitUntil(caches.open(CACHE).then(c => c.addAll(CASCA)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', ev => {
  ev.waitUntil(caches.keys()
    .then(chaves => Promise.all(chaves.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', ev => {
  const url = new URL(ev.request.url);
  // Só GET do próprio site e só arquivo da casca. Resto: rede, sem cache.
  if (ev.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const caminho = url.pathname.replace(/.*\//, '');
  const ehCasca = CASCA.some(a => a === caminho || url.pathname.endsWith('/' + a.replace('./', '')))
    || ev.request.mode === 'navigate';
  if (!ehCasca) return;
  // Rede primeiro (pega versão nova), cache só como reserva offline da casca.
  ev.respondWith(fetch(ev.request).then(resp => {
    if (resp.ok) {
      const copia = resp.clone();
      caches.open(CACHE).then(c => c.put(ev.request, copia));
    }
    return resp;
  }).catch(() => caches.match(ev.request, { ignoreSearch: true })));
});
