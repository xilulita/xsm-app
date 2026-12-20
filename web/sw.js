/* 小书苗 Service Worker
 * 策略：页面导航 network-first（在线永远拿最新，离线回退缓存）；
 *       图标/manifest 等静态资源 stale-while-revalidate（先出缓存、后台更新）。
 * 维护：改动 index.html 后，如想让离线缓存也彻底刷新，可把 VERSION 加一。
 */
const VERSION = 'xm-v46';
const CORE = [
  './index.html',
  './kd-reads.js',
  './kd-stories.js',
  './audio/manifest.js',
  './audio/books-data.js',
  './audio/kd-manifest.js',
  './install.html',
  './dl.html',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) =>
      // 逐个缓存，单个资源缺失不影响其余资源安装
      Promise.all(CORE.map((u) => cache.add(u).catch((e) => console.warn('[SW] skip', u, e))))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 仅处理同源资源，跨域直接放行

  // APK 安装包不经过 SW 缓存（体积大、仅用于下载），直接交给浏览器下载，避免占用缓存配额
  if (/\.apk($|[?#])/i.test(url.pathname)) return;

  // 页面导航：网络优先，保证学生每次打开都是最新版；离线时回退到缓存的首页
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put('./index.html', copy));
          return res;
        })
        .catch(() =>
          caches.match(req).then((r) => r || caches.match('./index.html'))
        )
    );
    return;
  }

  // 其他同源静态资源：stale-while-revalidate
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});

