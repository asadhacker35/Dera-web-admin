/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-afac4cd2'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([
  {
    "url": "sw-notifications.js",
    "revision": "465aaca6f0a80b8b6c9da700af040815"
  },
  {
    "url": "registerSW.js",
    "revision": "402b66900e731ca748771b6fc5e7a068"
  },
  {
    "url": "pwa-maskable-512x512.png",
    "revision": "1a0aca3f3cf93f93676f3cd386d69e0c"
  },
  {
    "url": "pwa-512x512.png",
    "revision": "a73745c3740746d0c9dbd3d1a49ddaca"
  },
  {
    "url": "pwa-192x192.png",
    "revision": "440e2e78ab842130e34568a05dbd8799"
  },
  {
    "url": "index.html",
    "revision": "5746a10447364b1d9aca7b0d0f3f8f8b"
  },
  {
    "url": "firebase-messaging-sw.js",
    "revision": "9327b398507f31c1625a572cf451a00f"
  },
  {
    "url": "apple-touch-icon.png",
    "revision": "4d2f889994fa1f65d701bd27fff0cc91"
  },
  {
    "url": "favicon.ico",
    "revision": "ae7fc8b7743cad63321b840d2914d51d"
  },
  {
    "url": "js/admin.js",
    "revision": "aaee16d64897fc98ed653e8b63b4a5df"
  },
  {
    "url": "css/styles.css",
    "revision": "c20b226646df833f2fdee50d1ea926f4"
  },
  {
    "url": "css/premium-3d-theme.css",
    "revision": "619f6d840a5cc3e66e8333f4a765e19c"
  },
  {
    "url": "branding/admin/apple-touch-icon.png",
    "revision": "4d2f889994fa1f65d701bd27fff0cc91"
  },
  {
    "url": "branding/admin/admin-icon-192.png",
    "revision": "440e2e78ab842130e34568a05dbd8799"
  },
  {
    "url": "branding/admin/admin-icon-512.png",
    "revision": "a73745c3740746d0c9dbd3d1a49ddaca"
  },
  {
    "url": "branding/admin/admin-maskable-512.png",
    "revision": "1a0aca3f3cf93f93676f3cd386d69e0c"
  },
  {
    "url": "branding/admin/favicon.png",
    "revision": "c6381a69b66476aa988f7de853bb00b1"
  },
  {
    "url": "manifest.webmanifest",
    "revision": "d0027b11028e74a9a3199ad1d547b2de"
  }
], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html")));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 15,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 25,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/botline-media\.s3\.ap-southeast-1\.amazonaws\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "dera-menu-images",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 300,
      maxAgeSeconds: 5184000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
