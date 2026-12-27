// Service worker: offline app shell + push notifications.
// Bump VERSION whenever app files change so phones pick up the new copy (and APP_VERSION in js/config.js to match).
// GitHub Pages lets phones reuse a file for 10 minutes without asking, so every request here says "check first":
// otherwise a phone that updates right after a release gets a mix of new and old files.
const VERSION = 'gob-v0.97.1';
const SHELL = [
  './', 'index.html', 'manifest.json', 'css/app.css', 'css/soft.css',
  'js/main.js', 'js/config.js', 'js/supa.js', 'js/camera.js', 'js/ui.js', 'js/push.js', 'js/tracker.js', 'js/exercises.js', 'js/i18n.js', 'js/icons.js', 'js/me.js', 'js/ranks.js', 'js/plan.js', 'js/importer.js', 'js/exsheet.js', 'js/coach.js', 'js/timer.js', 'js/score.js', 'js/scheme.js', 'js/cardio.js', 'js/review.js', 'js/motion.js', 'js/custom.js', 'js/chat.js', 'js/story.js', 'js/emoji.js', 'js/history.js', 'js/pixel.js', 'js/gym.js', 'js/rewards.js', 'js/boss.js', 'js/battle.js', 'js/pets.js', 'js/groups.js', 'js/quests.js', 'js/season.js', 'js/pixel-icons.js', 'js/pixel-dec.js', 'js/xmas.js', 'js/moreex.js', 'js/gamestate.js', 'js/game.js', 'js/chart.js', 'js/trend.js', 'js/progress.js', 'js/export.js', 'js/progression.js', 'js/stats.js', 'js/food.js', 'js/fooddata.js', 'js/chartfx.js', 'js/theme.js', 'js/gemini.js', 'js/energy.js', 'js/foodcam.js', 'js/pxswap.js', 'assets/art/hero-banner-960.webp',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Only the app's own files are cached. Supabase calls and photos always go to the network.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then(res => { const copy = res.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('index.html')))
  );
});

// Buzz pattern for older Android phones. From Android 8 on, sound and vibration follow the phone's
// notification settings for the app (its notification channel), and the page can't change them.
const BUZZ = [200, 100, 200];

// The server sends {title, body, url}; chat messages also carry {tag, chat, line}.
// Chat works like WhatsApp: nothing pops up if you're looking at that chat right now, and
// messages from one group stack into one notification (last 5 lines, with a count).
self.addEventListener('push', e => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { data = { body: e.data && e.data.text() }; }
  e.waitUntil((async () => {
    if (data.chat) {
      const wins = await clients.matchAll({ type: 'window', includeUncontrolled: true });
      const watching = wins.find(c => c.visibilityState === 'visible' && new URL(c.url).hash.startsWith(`#/c/${data.chat}`));
      if (watching) { watching.postMessage({ type: 'chat', chat: data.chat }); return; }
      const old = await self.registration.getNotifications({ tag: data.tag });
      const lines = [...(old[0]?.data?.lines || []), data.line || data.body].slice(-5);
      const count = (old[0]?.data?.count || 0) + 1;
      old.forEach(n => n.close());
      return self.registration.showNotification(count > 1 ? `${data.title} (${count})` : data.title, {
        body: lines.join('\n'), tag: data.tag, renotify: true, silent: false, vibrate: BUZZ,
        icon: 'icons/icon-192.png', badge: 'icons/icon-monochrome-512.png',
        data: { url: data.url || './', lines, count }
      });
    }
    return self.registration.showNotification(data.title || 'Gym or Bitch', {
      body: data.body || 'Someone is at the gym. Are you?', silent: false, vibrate: BUZZ,
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-monochrome-512.png',
      data: { url: data.url || './' }
    });
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const target = new URL(e.notification.data.url, self.location.href).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if (c.url.startsWith(self.registration.scope)) { c.navigate(target); return c.focus(); }
    return clients.openWindow(target);
  }));
});
