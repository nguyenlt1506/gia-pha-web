// Keeps the app on the device so it opens without Internet. The published copy gets its
// VERSION and FILES from webapp-tools/build.mjs; a new VERSION replaces the stored files.
// Requests to the Google server are never stored.

const VERSION = "6ec8fbea42db";
const FILES = ["./","css/app.css","huong-dan.html","icons/apple-touch-icon.png","icons/favicon-32.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable-512.png","index.html","js/app.js","js/backup.js","js/books.js","js/config.js","js/dates.js","js/db.js","js/events.js","js/family.js","js/lunar.js","js/model.js","js/photos.js","js/reminders.js","js/sample.js","js/settings.js","js/sync.js","js/text.js","js/ui/books.js","js/ui/detail.js","js/ui/dom.js","js/ui/edit.js","js/ui/event.js","js/ui/gio.js","js/ui/join.js","js/ui/members.js","js/ui/picker.js","js/ui/settings.js","js/ui/tree.js","manifest.webmanifest","tao-gia-pha.html","vi-du-gia-pha.json"];
const CACHE = "giapha-" + VERSION;

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE)
      .then(function (cache) { return cache.addAll(FILES.length ? FILES : ["./"]); })
      .then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys
          .filter(function (k) { return k.indexOf("giapha-") === 0 && k !== CACHE; })
          .map(function (k) { return caches.delete(k); }));
      })
      .then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (event) {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (VERSION === "dev") {
    // While the app is being written: always the newest files, the stored ones only offline.
    event.respondWith(fetch(request).then(function (response) {
      const copy = response.clone();
      if (response.ok) caches.open(CACHE).then(function (cache) { cache.put(request, copy); });
      return response;
    }, function () {
      return caches.match(request, { ignoreSearch: true }).then(function (hit) {
        return hit || caches.match("./");
      });
    }));
    return;
  }

  event.respondWith(caches.match(request, { ignoreSearch: true }).then(function (hit) {
    if (hit) return hit;
    return fetch(request).catch(function () {
      if (request.mode === "navigate") return caches.match("./");
      throw new Error("offline");
    });
  }));
});
