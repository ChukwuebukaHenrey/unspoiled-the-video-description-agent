import {randomBytes} from 'node:crypto'
import {createMovieSource,blockSize} from './movie-source.mjs'
import {createSession,inferLocal} from './progressive.mjs'
import * as tools from './progressive-media.mjs'

const key=k=>typeof k==='string'&&/^[a-f0-9]{32}$/.test(k)
const at=n=>Number.isFinite(n)&&n>=0&&n<=86400
const playbackCounts=x=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===3&&
 ['finished','interrupted','waits'].every(k=>Object.hasOwn(x,k)&&Number.isSafeInteger(x[k])&&x[k]>=0&&x[k]<=1_000_000)
const invalid=code=>Object.assign(Error('Rejected request'),{code})
async function read(req,limit){
 if(Number(req.headers['content-length'])>limit)throw invalid(413)
 const data=[]
 let bytes=0
 for await(const chunk of req){
  bytes+=chunk.byteLength
  if(bytes>limit)throw invalid(413)
  data.push(chunk)
 }
 return Buffer.concat(data)
}

export function progressiveHandler({source=createMovieSource,media=tools,now=Date.now,shotTrial=false}={}){
 const movies=new Map()
 let starting=0
 function stop(id,playback){
  movies.get(id)?.session.stop(playbackCounts(playback)?playback:undefined)
  movies.delete(id)
 }
 function reap(){
  for(const [id,movie] of movies)if(now()-movie.heartbeat>90000)stop(id)
 }
 setInterval(reap,15000).unref()
 const handle=async(req,res,send)=>{
  const done=(code,body={})=>send(res,code,body)
  const route=req.url
  if(req.method!=='POST'||!/^\/progressive\/(?:start|status|read|data|stop)$/.test(route))return done(404)
  if(['cross-site','same-site'].includes(req.headers['sec-fetch-site']))return done(403)
  const data=route==='/progressive/data'
  if(req.headers['content-type']?.split(';')[0]!== (data?'application/octet-stream':'application/json'))return done(415)
  reap()
  try{
   const body=data?{id:req.headers['x-session']}:JSON.parse(await read(req,4096))
   if(!body||typeof body!=='object'||Array.isArray(body))return done(400)
   const {id,time,duration,size,known,seek,playing,playback}=body
   if(route==='/progressive/start'){
    if(!at(duration)||!duration||!at(time)||time>duration||!Number.isSafeInteger(size)||size<=0)return done(400)
    if(movies.size+starting>=3)return done(429,{error:'All movie slots are busy.'})
    starting++
    let input
    try{
     input=await source(size)
     // Media utilities also export a function named source. Only pass the
     // callbacks the session accepts and always bind the active byte bridge.
     const session=createSession({source:input,duration,time,
      probeMedia:media.probeMedia,prepareWindow:media.prepareWindow,
      fitSpeech:media.fitSpeech,infer:media.infer,
      ...(shotTrial?{prepareShotWindow:(await import('./shot-media.mjs')).prepareShotWindow}:{}),
      review:process.env.UNSPOILED_AGENT_MODEL==='4B'?undefined:inferLocal})
     const token=randomBytes(16).toString('hex')
     movies.set(token,{session,input,duration,heartbeat:now()})
     return done(201,{id:token,trace:session.status().trace})
    }catch{
     input?.close()
     return done(503,{error:'Movie processing is unavailable.'})
    }finally{starting--}
   }
   if(!key(id))return done(400)
   const movie=movies.get(id)
   if(!movie)return done(404)
   if(route==='/progressive/stop'){stop(id,playback);return done(200)}
   if(data){
    const request=req.headers['x-request']
    if(!key(request))return done(400)
    const block=await read(req,blockSize)
    return done(movie.input.accept(request,block)?200:409)
   }
   if(route==='/progressive/read'){
    const part=await movie.input.poll()
    if(!part&&(!movies.has(id)||movie.session.status().state==='error'))return done(410)
    return done(200,part)
   }
   if(!at(time)||time>movie.duration+0.1||seek!==undefined&&typeof seek!=='boolean'||
    playback!==undefined&&!playbackCounts(playback)||
    playing!==undefined&&typeof playing!=='boolean'||
    known!==undefined&&(!Array.isArray(known)||known.length>64||known.some(x=>typeof x!=='string'||!/^[0-9a-f]{16}$/.test(x))))return done(400)
   movie.heartbeat=now()
   return done(200,movie.session.status({time,seek,known,playing,playback}))
  }catch(e){
   return done(e.code===413?413:400,{error:'Invalid movie request.'})
  }
 }
 handle.revoke=id=>{if(key(id))stop(id)}
 handle.completed=(id,at)=>{
  reap()
  return key(id)?movies.get(id)?.session.completed(at)??[]:[]
 }
 return handle
}
export const handleProgressive=progressiveHandler({shotTrial:process.env.UNSPOILED_SHOT_TRIAL==='1'})
