import http from 'node:http'
import {randomBytes} from 'node:crypto'
import {once} from 'node:events'
import {blockSize} from './public/movie-source.js'
export {blockSize}

// A private read-only loopback input for FFmpeg. A bounded block cache allows
// independent metadata, video and audio seeks without staging the whole film.
export async function createMovieSource(size){
 if(!Number.isSafeInteger(size)||size<=0)throw Error('Invalid size')
 const path='/'+randomBytes(24).toString('hex')+'.mp4'
 const cache=new Map(),requests=new Map(),pending=new Map()
 let closed=false,bytes=0,waiting
 function settle(req,data){
  clearTimeout(req.timer)
  pending.delete(req.start)
  requests.delete(req.request)
  if(!data){req.reject(Error('Media unavailable'));return}
  cache.set(req.start,data)
  if(cache.size>48)cache.delete(cache.keys().next().value)
  bytes+=data.length
  req.resolve(data)
 }
 function read(offset){
  const start=offset-offset%blockSize
  if(cache.has(start)){
   // Probes and each FFmpeg seek revisit the MP4 index. Keep it warm as
   // the sequential scan evicts older video blocks.
   const cached=cache.get(start)
   cache.delete(start)
   cache.set(start,cached)
   return cached
  }
  if(pending.has(start))return pending.get(start).promise
  if(closed||pending.size>=10)throw Error('Closed')
  const req={...Promise.withResolvers(),request:randomBytes(16).toString('hex'),start,end:Math.min(start+blockSize,size)}
  pending.set(start,req);requests.set(req.request,req)
  req.timer=setTimeout(()=>settle(req),35000)
  waiting?.()
  return req.promise
 }
 const server=http.createServer(async(req,res)=>{
  const deny=code=>{res.writeHead(code);res.end()}
  if(closed||req.url!==path||!['GET','HEAD'].includes(req.method))return deny(404)
  const range=req.headers.range
  const match=range?.match(/^bytes=(\d+)-(\d*)$/)
  const start=match?Number(match[1]):0,end=match?.[2]?Math.min(size,Number(match[2])+1):size
  if((range&&!match)||start>=end||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)){
   res.setHeader('Content-Range','bytes */'+size)
   return deny(416)
  }
  res.setHeader('Content-Type','video/mp4')
  res.setHeader('Content-Length',end-start)
  res.setHeader('Accept-Ranges','bytes')
  if(range)res.setHeader('Content-Range','bytes '+start+'-'+(end-1)+'/'+size)
  res.statusCode=range?206:200
  if(req.method==='HEAD')return res.end()
  const cancel=new AbortController()
  res.on('close',()=>cancel.abort())
  try{
   for(let p=start;p<end&&!res.destroyed;){
    const block=await read(p)
    if(res.destroyed||closed)break
    const offset=p%blockSize
    const piece=block.subarray(offset,offset+end-p)
    p+=piece.length
    if(!res.write(piece))await once(res,'drain',{signal:cancel.signal})
   }
   res.end()
  }catch{res.destroy()}
 })
 server.maxConnections=8
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 const next=()=>[...requests.values()].find(r=>!r.sent||Date.now()-r.sent>4000)
 function interrupt(){
  server.closeAllConnections()
  for(const req of requests.values())settle(req)
  waiting?.()
 }
 return {
  url:'http://127.0.0.1:'+server.address().port+path,
  stats:()=>({bytes,cached:cache.size}),
  async poll(){
   if(!closed&&!next()){
    waiting?.()
    await new Promise(resolve=>{
     const finish=()=>{clearTimeout(timer);if(waiting===finish)waiting=undefined;resolve()}
     const timer=setTimeout(finish,4500)
     waiting=finish
    })
   }
   const req=next()
   if(!req||closed)return null
   req.sent=Date.now()
   return {request:req.request,start:req.start,end:req.end}
  },
  accept(key,data){
   const req=requests.get(key)
   if(!req||!Buffer.isBuffer(data)||data.length!==req.end-req.start)return false
   settle(req,data)
   return true
  },
  interrupt,
  close(){
   if(closed)return
   closed=true
   interrupt()
   cache.clear()
   server.close()
  }
 }
}
