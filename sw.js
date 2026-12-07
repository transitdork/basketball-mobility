const SHELL = 'boomers-mobility-shell-v25';
const MEDIA = 'boomers-mobility-media-v4';
const root = new URL(self.registration.scope);
const shell = ['./','./index.html','./styles.css?v=25','./app.js?v=25','./timing.mjs','./library.json','./hero-full-body.jpg','./mobility-icon-80.png','./mobility-icon-180.png','./mobility-icon-192.png','./mobility-icon-512.png','./manifest.webmanifest'];
const relative = url => url.origin === root.origin && url.pathname.startsWith(root.pathname) ? url.pathname.slice(root.pathname.length) : '';
const allowedMedia = path => /^(production\/M\d{3}(?:-side-hold|-top-hold|-panel3|-frames-9-to-3|-planted-pivot|-five-frames)?\.gif|holds\/M\d{3}(?:-side-hold|-other-side|-panel3|-frame-6)?\.png|storyboards\/M\d{3}\.(png|jpg|webp))$/.test(path);
self.addEventListener('install',event=>event.waitUntil(caches.open(SHELL).then(cache=>cache.addAll(shell.map(path=>new Request(new URL(path,root),{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(Promise.all([
  caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('boomers-mobility-')&&![SHELL,MEDIA].includes(key)).map(key=>caches.delete(key)))),
  self.clients.claim()
])));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const url=new URL(event.request.url);
  const path=relative(url);
  if(event.request.mode==='navigate'&&event.request.url.startsWith(root.href)) {
    event.respondWith(caches.open(SHELL).then(async cache=>await cache.match('./index.html') || fetch(event.request)));
  } else if(allowedMedia(path)) {
    event.respondWith((async()=>{
      const cache=await caches.open(MEDIA);
      const cached=await cache.match(event.request);
      if(cached) return cached;
      const response=await fetch(event.request);
      if(response.ok && response.headers.get('Content-Type')?.includes('image/')) await cache.put(event.request,response.clone());
      return response;
    })());
  } else if(path&&shell.includes('./'+path+url.search)) {
    event.respondWith(caches.open(SHELL).then(async cache=>await cache.match(event.request)||fetch(event.request)));
  }
});
self.addEventListener('message',event=>{
  if(event.data?.type!=='save'||!event.ports[0])return;
  const port=event.ports[0];
  event.waitUntil((async()=>{
    try {
      const paths=event.data.paths;
      if(!Array.isArray(paths)||paths.length>162||!paths.every(allowedMedia)) throw Error('Invalid media list');
      const cache=await caches.open(MEDIA);
      await Promise.all([...new Set(paths)].map(async path=>{
        if(await cache.match(path))return;
        const response=await fetch(path);
        if(!response.ok||!response.headers.get('Content-Type')?.includes('image/'))throw Error('Missing asset');
        await cache.put(path,response);
      }));
      port.postMessage({ok:true});
    } catch {port.postMessage({ok:false});}
  })());
});
