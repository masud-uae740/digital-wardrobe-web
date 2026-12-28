/* 没信号也能打开：把网页程序存一份在这台设备里，打开时先用存好的。
   有信号时悄悄看一眼 files.json（每个文件的指纹），有新版就把变了的下载齐、核对好，下次打开整套一起换。
   衣服和照片不归这里管，它们在 store.js 的本机数据库里。抠图模型由 seg-worker.js 自己存。 */
'use strict';
const HERE = new URL('./', self.location).href, NAME = 'closet-', BOOK = NAME + 'book', PAGE = 'index.html';
const hash = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 16);
const read = async () => { const r = await (await caches.open(BOOK)).match(HERE + 'book'); return r ? r.json() : {}; };
const write = async s => (await caches.open(BOOK)).put(HERE + 'book', new Response(JSON.stringify(s)));
async function sweep(s) { const live = [BOOK, s.now && NAME + s.now.v, s.next && NAME + s.next.v]; for (const n of await caches.keys()) if (n.startsWith(NAME) && !live.includes(n)) await caches.delete(n); }

async function update() {
  const r = await fetch(HERE + 'files.json', { cache: 'no-store' }); if (!r.ok) return;
  const text = await r.text(), files = JSON.parse(text), v = await hash(new TextEncoder().encode(text)), s = await read();
  if (s.now && s.now.v === v) { if (s.next) { delete s.next; await write(s); await sweep(s); } return; } if (s.next && s.next.v === v) return;
  const box = await caches.open(NAME + v), old = s.now && await caches.open(NAME + s.now.v);
  for (const f in files) {
    if (await box.match(HERE + f)) continue; let got = old && s.now.files[f] === files[f] && await old.match(HERE + f);
    if (!got) { const q = await fetch(HERE + f, { cache: 'no-cache' }); if (!q.ok) throw new Error(f); const b = await q.arrayBuffer(); if (await hash(b) !== files[f]) throw new Error('还没更新齐：' + f); got = new Response(b, { headers: { 'content-type': q.headers.get('content-type') || '' } }); }
    await box.put(HERE + f, got);
  }
  s[s.now ? 'next' : 'now'] = { v, files }; await write(s); await sweep(s);
}
/* 没信号、地方不够、网站正在换版，都先不管，下次打开再试 */
let busy = null; const refresh = () => busy = busy || update().catch(() => {}).finally(() => { busy = null; });

async function stored(f) { const s = await read(); return s.now && s.now.files[f] ? (await caches.open(NAME + s.now.v)).match(HERE + f) : null; }
async function page(req) { const s = await read(); if (s.next) { const n = { now: s.next }; await write(n); await sweep(n); } return await stored(PAGE) || fetch(req); }

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(refresh()); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = e.request.url.split(/[?#]/)[0]; if (e.request.method !== 'GET' || !u.startsWith(HERE)) return; const f = u.slice(HERE.length);
  if (e.request.mode === 'navigate') { if (f && f !== PAGE) return; const p = page(e.request); e.respondWith(p); e.waitUntil(p.then(refresh, refresh)); return; }
  if (/\.(m?js|wasm|woff2)$/.test(f)) e.respondWith(stored(f).then(r => r || fetch(e.request)));
});
