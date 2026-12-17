// Bump on each deployment to refresh all assets together.
const prefix='pip:'+self.registration.scope+':', version=prefix+'2';
const assets=['./','./index.html','./style.css','./app.js','./storage.js','./icons.js','./core.js',
  './fox.svg','./blossom.svg','./flowers.svg','./app.webmanifest','./icon-180.png','./icon-192.png','./icon-512.png'];
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(version);
  await cache.addAll(assets.map(path=>new Request(path,{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys()) if(key.startsWith(prefix)&&key!==version) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET') return;
  event.respondWith((async()=>{
    const cache=await caches.open(version);
    return await cache.match(event.request,{ignoreSearch:true}) || fetch(event.request);
  })());
});
