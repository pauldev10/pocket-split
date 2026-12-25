const prefix = "pocket-split:" + self.registration.scope + ":";
const version = prefix + "2027.13-LOCAL_BUILD";
const files = [
  "./",
  "index.html",
  "app.js",
  "calc.js",
  "manifest.webmanifest",
  "manrope.woff2",
  "icon.png",
  "FONT-LICENSE.txt",
];
const urls = files.map((path) => new URL(path, self.registration.scope).href);
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(version)
      .then((cache) =>
        cache.addAll(urls.map((url) => new Request(url, { cache: "reload" }))),
      ),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(prefix) && key !== version)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => clients.claim()),
  ),
);
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  url.search = "";
  if (event.request.method !== "GET" || !urls.includes(url.href)) return;
  event.respondWith(
    caches
      .open(version)
      .then((cache) => cache.match(url.href))
      .then((response) => response || fetch(event.request)),
  );
});
