const version='pizza-terminal-v1';
const shell=['/offline/terminal.html','/offline/core.js','/offline/terminal.js','/offline/terminal.css','/pos.webmanifest','/offline/192.png','/offline/512.png'];
self.addEventListener('install',event=>event.waitUntil((async()=>{
    const cache=await caches.open(version);
    await cache.addAll(shell);
    await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
    const req=event.request,url=new URL(req.url);
    if(req.method!=='GET'||url.origin!==self.location.origin||url.search||!shell.includes(url.pathname))return;
    event.respondWith(caches.open(version).then(async cache=>await cache.match(url.pathname)||fetch(req)));
});
