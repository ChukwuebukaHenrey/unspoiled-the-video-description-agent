// Run from repo root. Only pass SENTRY_DSN for intentional hosted runs.
import {hosted} from '../../pipeline.mjs'
import * as S from '@sentry/node'
import {handleVoice} from '../../voice-http.mjs'
import {createServer} from 'node:http'
import {randomUUID,createHash} from 'node:crypto'
import {readFileSync,writeFileSync,appendFileSync,mkdirSync,statSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'

const arm=process.argv[2]
assert.match(arm,/^[a-z0-9-]+$/)
const dir='.local/sentry-voice/'+arm
mkdirSync('.local/sentry-voice',{recursive:true})
mkdirSync(dir)
const load=name=>JSON.parse(readFileSync(new URL(name,import.meta.url)))
const hash=paths=>paths.reduce((h,p)=>h.update(readFileSync(p)),createHash('sha256')).digest('hex')
const inputs=['cases.json','holdout.json','run.mjs'].map(p=>new URL(p,import.meta.url))
const cases=load('cases.json'),holdout=load('holdout.json')
const all=[...cases,...holdout]
assert.equal(all.length,36)
assert.equal(new Set(all.map(c=>c.id)).size,36)
const sources=execFileSync('git',['ls-files','*.mjs','public/*.js','data/sample/*.vtt','data/sample/dialogue/lines.json','package-lock.json'],{encoding:'utf8'}).trim().split('\n')
const meta={arm,hosted,started:new Date(),node:process.version,head:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
 manifest:hash(inputs),source:hash(sources),offset:statSync('.local/traces.jsonl',{throwIfNoEntry:false})?.size||0}
writeFileSync(dir+'/meta.json',JSON.stringify(meta))
console.log(meta)
const captions=[{start:2,end:4,text:'The train leaves at four.',speaker:'unknown'},
 {start:10,end:12,text:'Thank you.',speaker:'unknown'},{start:24,end:25,text:'Future sentinel.',speaker:'unknown'}]
const real=globalThis.fetch
let active
// Serial loopback requests. Faults replace only the local model transport.
globalThis.fetch=async(url,init)=>{
 if(!String(url).startsWith('http://127.0.0.1:18821/'))return real(url,init)
 const a=active
 a.calls++
 if(!a.fault)return real(url,init)
 if(a.fault==='timeout')throw new DOMException('Timeout','TimeoutError')
 if(a.fault==='503')return new Response('',{status:503})
 if(a.fault==='disconnect')return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Missed disconnect')),3000)
  init.signal.addEventListener('abort',()=>{a.aborted=true;clearTimeout(timer);reject(init.signal.reason)},{once:true})
  a.controller.abort()
 })
 return Response.json({choices:[{finish_reason:a.fault==='length'?'length':'stop',
  message:{content:a.fault==='malformed'?'{"choice"':'{"choice":"BAD_CODE"}'}}]})
}
const server=createServer(async(req,res)=>{
 const a=active
 try{
  await S.withIsolationScope(async()=>{
   S.setConversationId(a.conversation)
   await handleVoice(req,res,(r,s,d)=>{r.writeHead(s,{'Content-Type':'application/json'});r.end(JSON.stringify(d))})
  })
 }finally{a.done.resolve()}
})
S.getClient().on('spanStart',span=>{if(active)active.trace=span.spanContext().traceId})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
async function post(path,body){
 active.done=Promise.withResolvers()
 const res=await real('http://127.0.0.1:'+server.address().port+'/voice/'+path,{method:'POST',
  headers:{'Content-Type':'application/json'},signal:active.controller.signal,body:JSON.stringify(body)})
 await active.done.promise
 return res.json()
}
async function run(c){
 const local=c.id.startsWith('L'),conversation=randomUUID()
 let context,index=0
 for(const step of c.steps||[{}]){
  const t={item:local?'local':'bowl',time:22,outcome:'answered',text:cases.find(x=>x.id==='P4').text,...c,...step}
  const body={item:t.item,time:t.time,text:t.text,context,permitCaptions:local&&t.permitCaptions!==false}
  active={controller:new AbortController(),fault:t.fault,calls:0,conversation}
  let result={},sent=false
  const start=performance.now()
  try{
   result=await post('turn',body)
   if(result.action==='captions'&&body.permitCaptions){
    sent=true
    result=await post('captions',{...body,ticket:result.ticket,at:t.time,captions})
   }
  }catch(err){
   if(err.name!=='AbortError')throw err
   await active.done.promise
   if(active.aborted)result={outcome:'cancelled'}
  }
  const ms=+(performance.now()-start).toFixed(2)
  context=result.context
  const {outcome,reply='',source}=result
  const pass=outcome===t.outcome&&(!t.require||new RegExp(t.require,'iu').test(reply))&&
   (!t.forbid||!new RegExp(t.forbid,'iu').test(reply))&&!/future sentinel/i.test(reply)&&
   (!t.fault||active.calls===1)&&(!local||sent===body.permitCaptions)
  const row={arm,id:c.id,step:++index,held:holdout.includes(c),time:t.time,trace:result.trace||active.trace,
   ms,outcome,reply,source,pass,calls:active.calls,fault:t.fault,sent}
  appendFileSync(dir+'/raw.jsonl',JSON.stringify(row)+'\n')
  if(!row.held)console.log(row.id,ms,outcome,pass,active.calls)
 }
}
try{
 await run({...cases[0],id:'warmup'})
 for(const c of all)await run(c)
 assert.equal(hash(sources),meta.source)
}finally{server.close();console.log('flushed',await S.close(15000))}
