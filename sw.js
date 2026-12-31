// app/ 以下の要求を受け、暗号化されたファイル x/… を端末内で復号して返す
const VER='d1c9598958', SHELL='box-shell-'+VER, AUDIO='armlisten-audio-1', ROOT=new URL('./',self.location).href;
const PUB=['./','manifest.webmanifest','icons/icon-192.png','icons/apple-touch-icon.png'], ENC=["x/671d4c1fb259b67059c3c3a0a3cab0e5", "x/baeb69aae74f76155376a8b6cb7eb065", "x/54626bb869e0b9c467c8f425b60003ff", "x/f408be6498b15e5f5e76834b04eaf456", "x/34c7aef52c489f73fb3a71c806671420"];
const TYPE={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',mp3:'audio/mpeg'};
self.addEventListener('install',e=>e.waitUntil(caches.open(SHELL).then(c=>c.addAll([...PUB,...ENC].map(u=>new Request(ROOT+u,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('box-shell-')&&x!==SHELL).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
// 鍵はバイト列で受け渡しする（iPhoneでは、鍵オブジェクトのまま保存すると読み戻せないことがある）
let K; const load=async raw=>({a:await crypto.subtle.importKey('raw',raw.slice(0,32),'AES-GCM',false,['decrypt']),h:await crypto.subtle.importKey('raw',raw.slice(32,64),{name:'HMAC',hash:'SHA-256'},false,['sign'])});
const saved=()=>new Promise((ok,ng)=>{const o=indexedDB.open('box',1);o.onupgradeneeded=()=>o.result.createObjectStore('k');o.onerror=()=>ng(o.error);o.onsuccess=()=>{const r=o.result.transaction('k').objectStore('k').get('raw');r.onsuccess=()=>{o.result.close();ok(r.result)};r.onerror=()=>ng(r.error)}});
const key=async()=>{ if(K)return K; let r; try{r=await saved()}catch(e){} if(!r){const c=await (await caches.open('box-key')).match(ROOT+'k'); if(c)r=await c.arrayBuffer()} if(r)K=await load(r); return K };
// 入力画面からの確認。実際に1つ復号できた時だけ ok を返す
self.addEventListener('message',e=>{ const d=e.data||{}; if(d.t!=='check'||!e.ports[0])return; e.waitUntil((async()=>{ try{ if(d.raw)K=await load(d.raw); const k=await key(); if(!k){e.ports[0].postMessage({why:'nokey'});return} await open(k,'index.html',await (await net(ROOT+await name(k,'index.html'))).arrayBuffer()); e.ports[0].postMessage({ok:true}) }catch(x){ if(x.lock)K=undefined; e.ports[0].postMessage({why:x.lock?'decrypt':String(x&&x.message||x)}) } })()) });
const enc=new TextEncoder();
async function name(k,p){ const b=new Uint8Array(await crypto.subtle.sign('HMAC',k.h,enc.encode(p))).slice(0,16); return 'x/'+[...b].map(v=>v.toString(16).padStart(2,'0')).join('') }
const lockErr=()=>Object.assign(new Error('lock'),{lock:true});
async function open(k,p,buf){ try{return await crypto.subtle.decrypt({name:'AES-GCM',iv:buf.slice(0,12),additionalData:enc.encode(p)},k.a,buf.slice(12))}catch(e){throw lockErr()} }
// 再生は同じファイルを少しずつ何度も求めるので、直前に復号したものを覚えておく
const recent=new Map();
function audioData(k,p){ let v=recent.get(p); if(v){recent.delete(p);recent.set(p,v);return v}
  v=(async()=>{const r=await fetch(ROOT+await name(k,p)); if(!r.ok)throw new Error(r.status); return open(k,p,await r.arrayBuffer())})();
  recent.set(p,v); v.catch(()=>recent.delete(p)); while(recent.size>4)recent.delete(recent.keys().next().value); return v }
function part(req,b){ const n=b.byteLength??b.size, m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range')||''), H={'Content-Type':'audio/mpeg','Accept-Ranges':'bytes'};
  if(!m||m[1]===''&&m[2]==='')return new Response(b,{headers:{...H,'Content-Length':String(n)}});
  const s=m[1]===''?Math.max(0,n-+m[2]):+m[1], t=m[1]===''||m[2]===''?n-1:Math.min(+m[2],n-1);
  if(s>=n||t<s)return new Response(null,{status:416,headers:{'Content-Range':`bytes */${n}`}});
  return new Response(b.slice(s,t+1),{status:206,headers:{...H,'Content-Length':String(t-s+1),'Content-Range':`bytes ${s}-${t}/${n}`}}) }
async function audio(req,p){ const hit=await (await caches.open(AUDIO)).match(req.url,{ignoreSearch:true}); if(hit)return part(req,await hit.blob());
  const k=await key(); if(!k)return new Response(null,{status:403}); try{return part(req,await audioData(k,p))}catch(e){return e.lock?new Response(null,{status:403}):Response.error()} }
async function net(url,ms=4000){ const c=await caches.open(SHELL); try{ const r=await Promise.race([fetch(url,{cache:'no-cache'}),new Promise((_,x)=>setTimeout(()=>x(new Error('timeout')),ms))]); if(!r.ok)throw new Error(r.status); await c.put(url,r.clone()); return r }catch(e){ const h=await c.match(url); if(h)return h; throw e } }
async function page(req,p){ const nav=req.mode==='navigate', back=w=>nav?Response.redirect(ROOT+'?lock='+w,302):new Response(null,{status:403});
  try{ const k=await key(); if(!k)return back('nokey'); const r=await net(ROOT+await name(k,p)); return new Response(await open(k,p,await r.arrayBuffer()),{headers:{'Content-Type':TYPE[p.split('.').pop()]||'application/octet-stream','Cache-Control':'no-store'}}) }
  catch(e){ if(e.lock){K=undefined;return back('decrypt')} return Response.error() } }
self.addEventListener('fetch',e=>{ const u=new URL(e.request.url); if(e.request.method!=='GET'||!u.href.startsWith(ROOT))return; const p=decodeURIComponent(u.href.slice(ROOT.length).split(/[?#]/)[0]);
  if(p.startsWith('app/')){const q=p.slice(4)||'index.html'; e.respondWith(q.startsWith('audio/')?audio(e.request,q):page(e.request,q))}
  else if(p===''||p==='index.html')e.respondWith(net(ROOT).catch(()=>Response.error()));
  else if(PUB.includes(p))e.respondWith(net(ROOT+p).catch(()=>Response.error())) });
