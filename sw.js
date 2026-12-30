// Service worker: cache SÓ da casca do app (HTML/CSS/JS/ícones/manifest).
// NUNCA guarda mensagens, anexos, áudio, login ou resposta do Supabase:
// qualquer pedido para outro domínio (supabase.co, CDN) vai direto à rede.
const CACHE = 'chat-loja-casca-v12';
const CASCA = ['./', 'index.html', 'style.css?v=12', 'js/app.js?v=12',
  'js/utils.js?v=12', 'js/config.js?v=12', 'js/imagem.js?v=12', 'manifest.webmanifest', 'icons/icon.svg',
];
const OPCIONAIS = ['f2e30d26-f081-4435-a977-0d5b37a580ae.png']; // logo PNG 192 na raiz do repo

self.addEventListener('install', ev => {
  ev.waitUntil(caches.open(CACHE).then(async c => { await c.addAll(CASCA); await Promise.allSettled(OPCIONAIS.map(a => c.add(a))); }).then(() => self.skipWaiting()));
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
  const caminho = url.pathname.replace(/.*\//, '') + url.search;
  const ehCasca = [...CASCA, ...OPCIONAIS].some(a => a === caminho || url.pathname.endsWith('/' + a.replace('./', '')))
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

// --- Web Push: notificação com o app fechado ---
// O payload vem da Edge Function chat-push (só p/ quem pode ver a
// mensagem). Nada é guardado em cache aqui.
self.addEventListener('push', ev => {
  let dados = {};
  try { dados = ev.data ? ev.data.json() : {}; } catch { dados = {}; }
  const titulo = dados.titulo || 'Chat Interno da Loja';
  ev.waitUntil(self.registration.showNotification(titulo, {
    body: dados.corpo || 'Nova mensagem',
    icon: 'f2e30d26-f081-4435-a977-0d5b37a580ae.png',
    badge: 'f2e30d26-f081-4435-a977-0d5b37a580ae.png',
    tag: dados.tag || 'chat-loja',
    data: { conversa: dados.conversa || null, url: dados.url || './' },
  }));
});
self.addEventListener('notificationclick', ev => {
  ev.notification.close();
  const { conversa, url } = ev.notification.data || {};
  ev.waitUntil((async () => {
    const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const janela of janelas) {
      if (new URL(janela.url).origin === self.location.origin) {
        await janela.focus();
        janela.postMessage({ tipo: 'abrir-conversa', conversa });
        return;
      }
    }
    await self.clients.openWindow(url || './');
  })());
});
