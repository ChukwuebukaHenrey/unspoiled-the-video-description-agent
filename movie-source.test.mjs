import test from 'node:test'
import assert from 'node:assert/strict'
import {createMovieSource,blockSize} from './movie-source.mjs'
import {serveMovie} from './public/movie-source.js'

test('HTTP media bridge supports seeks beyond 4 GiB, coalesces reads and denies guessed paths',async t=>{
 const size=2**32+676
 const video=await createMovieSource(size)
 t.after(()=>video.close())
 const head=await fetch(video.url,{method:'HEAD'})
 assert.equal(Number(head.headers.get('content-length')),size)
 assert.equal((await fetch(video.url+'x')).status,404)
 const get=range=>fetch(video.url,{headers:{range:'bytes='+range}})
 assert.equal((await get(size+'-')).status,416)
 const first=get('4294967296-'),other=get('4294967299-4294967302')
 const {request,start,end}=await video.poll()
 assert.equal(start,2**32)
 assert.equal(end,size)
 assert.equal(video.accept(request,Buffer.alloc(1)),false)
 assert.ok(video.accept(request,Buffer.alloc(end-start,22)))
 assert.equal(video.accept(request,Buffer.alloc(end-start)),false)
 const res=await first
 assert.equal(res.status,206)
 assert.equal(res.headers.get('content-range'),'bytes 4294967296-4294967971/4294967972')
 assert.equal((await res.arrayBuffer()).byteLength,676)
 assert.deepEqual([...new Uint8Array(await (await other).arrayBuffer())],[22,22,22,22])
 assert.equal(video.stats().bytes,676)
})
test('cross-block requests, interrupted work and teardown never reuse a pending transfer',async t=>{
 const source=await createMovieSource(blockSize*4)
 t.after(()=>source.close())
 const r=fetch(source.url,{headers:{range:'bytes='+(blockSize-4)+'-'+(blockSize+3)}})
 for(let i=0;i<2;i++){
  const a=await source.poll()
  assert.equal(a.start,i*blockSize)
  assert.ok(source.accept(a.request,Buffer.alloc(blockSize,i)))
 }
 assert.deepEqual([...new Uint8Array(await (await r).arrayBuffer())],[0,0,0,0,1,1,1,1])
 const pending=fetch(source.url,{headers:{range:'bytes='+blockSize*2+'-'}}).then(r=>r.arrayBuffer()).catch(()=>null)
 const {request}=await source.poll()
 source.close()
 assert.equal(source.accept(request,Buffer.alloc(blockSize)),false)
 assert.equal(await pending,null)
 assert.equal(source.stats().cached,0)
})
test('the browser only serves bounded in-file slices, never the filename',async()=>{
 const file=new Blob(['abcdefghijk'])
 const id='a'.repeat(32), signal=AbortSignal.timeout(3000)
 for(const range of [{start:-1,end:4},{start:8,end:12},{start:9,end:3},{start:1.2,end:4}]){
  let calls=0
  await assert.rejects(serveMovie(file,id,signal,async url=>{
   calls++;assert.equal(url,'/progressive/read')
   return Response.json({...range,request:'b'.repeat(32)})
  }))
  assert.equal(calls,1)
 }
 const done=new AbortController()
 await serveMovie(file,id,done.signal,async (url,init)=>{
  if(url==='/progressive/read')return Response.json({start:1,end:5,request:'d'.repeat(32)})
  assert.equal(url,'/progressive/data')
  assert.equal(await init.body.text(),'bcde')
  assert.equal(init.headers['x-session'],id)
  done.abort()
  return Response.json({})
 })
})

test('movie header blocks read repeatedly survive a long sequential scan in a bounded cache',async t=>{
 const source=await createMovieSource(51*blockSize)
 t.after(()=>source.close())
 const get=i=>fetch(source.url,{headers:{range:'bytes='+i*blockSize+'-'+i*blockSize},
  signal:AbortSignal.timeout(3000)}).then(r=>r.arrayBuffer())
 const block=Buffer.alloc(blockSize,7)
 for(let i=0;i<51;i++){
  const res=get(i)
  const {request}=await source.poll()
  assert.ok(source.accept(request,block))
  await res
  if(i===45)await get(0)
 }
 assert.equal(source.stats().cached,48)
 assert.equal(new Uint8Array(await get(0))[0],7)
 assert.equal(source.stats().bytes,51*blockSize)
})
