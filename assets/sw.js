/* App de Alunos e Treinos — service worker (PWA)
   Fica em assets/ porque só index.html e assets/ são servidos; por isso o
   escopo dele é assets/ e o app instalado abre assets/index.html (cópia
   idêntica da página, mesmos dados no localStorage da mesma origem).
   Estratégia: network-first no HTML (nunca fica preso numa versão velha),
   stale-while-revalidate no manifest e no jsPDF, cache-first nos ícones.
   Ao publicar uma versão nova do app, incremente a versão do cache. */
"use strict";

var CACHE = "alunos-treinos-v4";
var APP_SHELL = [
  "./index.html",
  "../index.html",
  "./manifest.webmanifest",
  "./icon-180.png",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable-512.png",
  "./jspdf.umd.min.js"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      /* Um arquivo que falhe não derruba a instalação inteira. */
      return Promise.all(APP_SHELL.map(function (url) {
        return cache.add(url).catch(function () { /* segue sem ele */ });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        return key === CACHE ? null : caches.delete(key);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

function putInCache(request, response) {
  if (response && response.ok) {
    var copy = response.clone();
    caches.open(CACHE).then(function (cache) { cache.put(request, copy); });
  }
  return response;
}

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;

  var url;
  try { url = new URL(request.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;

  var isHTML = request.mode === "navigate" ||
    /\.html?$/.test(url.pathname) || /\/$/.test(url.pathname);
  var isIcon = /\.(png|jpe?g|webp|gif|svg)$/.test(url.pathname);

  if (isHTML) {
    /* Network-first: versão nova sempre que houver internet;
       sem internet, abre a cópia guardada. */
    event.respondWith(
      fetch(request).then(function (response) {
        return putInCache(request, response);
      }).catch(function () {
        return caches.match(request, { ignoreSearch: true }).then(function (cached) {
          return cached || caches.match("./index.html");
        });
      })
    );
    return;
  }

  if (isIcon) {
    /* Cache-first: ícone não muda entre versões. */
    event.respondWith(
      caches.match(request).then(function (cached) {
        return cached || fetch(request).then(function (response) {
          return putInCache(request, response);
        });
      })
    );
    return;
  }

  /* Manifest, jsPDF e demais arquivos: responde do cache na hora
     (funciona offline) e atualiza em segundo plano. */
  event.respondWith(
    caches.match(request).then(function (cached) {
      var network = fetch(request).then(function (response) {
        return putInCache(request, response);
      }).catch(function () { return cached; });
      return cached || network;
    })
  );
});
