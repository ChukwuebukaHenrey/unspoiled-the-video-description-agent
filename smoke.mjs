// Self-hosted smoke, default configuration only.
import assert from 'node:assert/strict'
const url=new URL(process.env.APP_URL||'http://127.0.0.1:4317')
assert(['127.0.0.1','localhost','[::1]'].includes(url.hostname))
const get=path=>fetch(new URL(path,url))
for(const path of ['/','/watch','/studio','/style.css','/app.js','/export.js','/transfer-policy.js']){
 assert.equal((await get(path)).status,200,path)
}
for(const path of ['/data/windows.json','/V0.jpg','/V9.mp4','/home/scene3.webp','/cues']){
 assert.equal((await get(path)).status,404,path)
}
assert.deepEqual(await (await get('/transfer-policy')).json(),{uploads:false})
for(const path of ['/upload','/stories','/progressive/start','/progressive/data']){
 assert.equal((await fetch(new URL(path,url),{method:'POST',headers:{'X-Unspoiled-Upload':'allow'}})).status,403,path)
}
const clip=await fetch(new URL('/sample/original.mp4',url),{headers:{Range:'bytes=0-31'}})
assert.equal(clip.status,206)
assert.equal((await clip.arrayBuffer()).byteLength,32)
console.log('Self-hosted routes, closed uploads and original movie range passed')
