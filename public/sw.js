/* =========================================================================
 * Service Worker: NFSystem PWA
 * Finalidade: Cache estritamente restrito a assets estáticos (App Shell).
 * SEGURANÇA MÁXIMA: NUNCA intercepta nem armazena chamadas do Supabase,
 * dados clínicos, financeiros, rotas privadas ou de autenticação.
 * ========================================================================= */

const CACHE_NAME = 'nfsystem-static-v1.0.0';

// Arquivos base pré-cacheados para abertura instantânea do App Shell
const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192x192.png',
  '/icons/icon-512x512.png',
  '/icons/icon-maskable-192x192.png',
  '/icons/icon-maskable-512x512.png',
  '/icons/apple-touch-icon.png'
];

// Instalação do Service Worker
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_ASSETS);
    }).then(() => self.skipWaiting())
  );
});

// Ativação e limpeza de caches antigos
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Interceptação segura de requisições
self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // 1. Somente métodos GET são passíveis de cache
  if (req.method !== 'GET') {
    return;
  }

  // 2. REGRA DE SEGURANÇA: NUNCA interceptar ou cachear requisições ao Supabase
  if (url.hostname.includes('supabase.co')) {
    return;
  }

  // 3. REGRA DE SEGURANÇA: Ignorar chamadas de API, autenticação e dados dinâmicos
  if (
    url.pathname.includes('/rest/v1') ||
    url.pathname.includes('/storage/v1') ||
    url.pathname.includes('/auth/v1') ||
    url.pathname.startsWith('/api/') ||
    req.headers.has('Authorization') ||
    req.headers.has('apikey')
  ) {
    return;
  }

  // 4. Ignorar extensões de navegador ou esquemas não-http(s) (ex: chrome-extension)
  if (!url.protocol.startsWith('http')) {
    return;
  }

  // 5. Navegações de página (SPA - HTML): Estratégia Network-First com fallback para /index.html
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() => {
        return caches.match('/index.html');
      })
    );
    return;
  }

  // 6. Assets Estáticos da mesma origem (/assets/*, fontes, imagens locais, css, js)
  if (url.origin === self.location.origin) {
    const isStaticAsset =
      url.pathname.startsWith('/assets/') ||
      url.pathname.startsWith('/icons/') ||
      /\.(js|css|png|jpg|jpeg|svg|webp|woff|woff2|ico|webmanifest)$/i.test(url.pathname);

    if (isStaticAsset) {
      // Estratégia Stale-While-Revalidate para assets
      event.respondWith(
        caches.match(req).then((cachedResponse) => {
          const fetchPromise = fetch(req)
            .then((networkResponse) => {
              if (networkResponse && networkResponse.status === 200) {
                const responseClone = networkResponse.clone();
                caches.open(CACHE_NAME).then((cache) => cache.put(req, responseClone));
              }
              return networkResponse;
            })
            .catch(() => cachedResponse);

          return cachedResponse || fetchPromise;
        })
      );
      return;
    }
  }

  // Qualquer outra requisição segue direto pela rede sem interferência
});

// Listener para atualização sob demanda
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// =========================================================================
// Web Push Notifications
// =========================================================================

self.addEventListener('push', (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch {
      data = { title: 'NFSystem', body: event.data.text() };
    }
  }

  const title = data.title || data.titulo || 'NFSystem';
  const options = {
    body: data.body || data.mensagem || 'Você tem uma nova notificação.',
    icon: data.icon || '/icons/icon-192x192.png',
    badge: data.badge || '/icons/icon-192x192.png',
    vibrate: [100, 50, 100],
    data: {
      url: data.url || data.url_destino || '/app',
      dateOfArrival: Date.now(),
      primaryKey: data.id || 1,
    },
    actions: data.actions || [],
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const targetUrl = event.notification.data?.url || '/app';

  // Se for link externo (ex: Google Maps, Waze, etc.), abre diretamente em nova janela
  if (targetUrl.startsWith('http://') || targetUrl.startsWith('https://')) {
    event.waitUntil(
      clients.openWindow(targetUrl)
    );
    return;
  }

  // Se for rota interna do app (ex: /app/agenda)
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      // Procura uma janela aberta que pertença à mesma origem
      for (const client of windowClients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          if ('navigate' in client) {
            return client.navigate(targetUrl).then((c) => c?.focus());
          }
          return client.focus();
        }
      }
      // Se não houver janela aberta, abre uma nova
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});

