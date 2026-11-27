/* =========================================================================
 * Service Worker: NFSystem PWA
 * Finalidade: Cache estritamente restrito a assets estáticos (App Shell).
 * SEGURANÇA MÁXIMA: NUNCA intercepta nem armazena chamadas do Supabase,
 * dados clínicos, financeiros, rotas privadas ou de autenticação.
 * ========================================================================= */

const CACHE_NAME = 'nfsystem-static-v1.0.3';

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
// Web Push Notifications (Otimizado para Mobile com App Fechado)
// =========================================================================

self.addEventListener('push', (event) => {
  const promiseChain = (async () => {
    let data = {};
    if (event.data) {
      try {
        data = event.data.json();
      } catch {
        try {
          data = { title: 'NFSystem', body: event.data.text() };
        } catch {
          data = { title: 'NFSystem', body: 'Você tem uma nova notificação.' };
        }
      }
    }

    const title = data.title || data.titulo || 'NFSystem';
    const body = data.body || data.mensagem || 'Você tem uma nova notificação no sistema.';
    const urlDestino = data.url || data.url_destino || '/app';

    // Cria URLs absolutas para ícones (obrigatório em alguns webviews móveis com app fechado)
    let iconUrl = '/icons/icon-192x192.png';
    let badgeUrl = '/icons/icon-192x192.png';
    try {
      iconUrl = new URL('/icons/icon-192x192.png', self.location.origin).href;
      badgeUrl = new URL('/icons/icon-192x192.png', self.location.origin).href;
    } catch {
      // fallback relativo seguro
    }

    const tag = data.tag || (data.tipo_evento ? `${data.tipo_evento}_${data.id || Date.now()}` : `notif_${Date.now()}`);

    // Botões de ação nativos (estilo Android / iOS com ações rápidas abaixo do card)
    let actions = Array.isArray(data.actions) && data.actions.length > 0 ? data.actions : [];
    if (actions.length === 0) {
      if (data.tipo_evento === 'coleta_escalada' || data.url_rota) {
        actions = [
          { action: 'rota', title: 'VER ROTA' },
          { action: 'abrir', title: 'ABRIR APP' },
        ];
      } else {
        actions = [
          { action: 'abrir', title: 'ABRIR APP' },
        ];
      }
    }

    const options = {
      body: body,
      icon: iconUrl,
      badge: badgeUrl,
      tag: tag,
      renotify: true,
      requireInteraction: true,
      vibrate: [250, 100, 250, 100, 250],
      timestamp: Date.now(),
      actions: actions,
      data: {
        url: urlDestino,
        url_rota: data.url_rota || (urlDestino.startsWith('http') ? urlDestino : undefined),
        url_app: data.url_app || '/app/agenda',
        dateOfArrival: Date.now(),
        primaryKey: data.id || 1,
      },
    };

    try {
      await self.registration.showNotification(title, options);
    } catch (err) {
      // Fallback sem ícone nem vibração caso o SO bloqueie recursos estáticos em modo suspenso
      try {
        await self.registration.showNotification(title, {
          body: body,
          data: { url: urlDestino },
        });
      } catch (innerErr) {
        console.warn('[SW Push] Não foi possível exibir notificação:', innerErr);
      }
    }
  })();

  event.waitUntil(promiseChain);
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const data = event.notification.data || {};
  let targetUrl = data.url || '/app';

  // Trata clique nos botões de ação nativos (VER ROTA / ABRIR APP)
  if (event.action === 'rota') {
    targetUrl = data.url_rota || data.url || '/app/agenda';
  } else if (event.action === 'abrir') {
    targetUrl = data.url_app || '/app/agenda';
  }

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

