import test, {after} from 'node:test'
import {EventEmitter} from 'node:events'
import {Readable} from 'node:stream'
import assert from 'node:assert/strict'
import * as S from '@sentry/node'
import {handleVoice,readCues} from './voice-http.mjs'
import {canSpeak} from './voice-speak.mjs'

// Use the real SDK with an in-memory transport. No hosted account required.
const spans=[]
S.init({dsn:'https://local@example.invalid/1',tracesSampleRate:1,defaultIntegrations:false,
 transport:()=>({
  async send([,items]){
   for(const [header,span] of items)if(header.type==='span')spans.push(...(span.items??[span]))
   return {statusCode:200}
  },
  async flush(){return true}
 })})
after(()=>S.close(1500))

async function post(body,path='turn',headers={}){
 const req=Readable.from([Buffer.from(JSON.stringify(body))])
 req.headers={'content-type':'application/json',...headers}
 req.method='POST'
 req.url='/voice/'+path
 let result
 await handleVoice(req,new EventEmitter(),(response,status,data)=>{result={status,...data}})
 return result
}
const base={item:'bowl',time:22}
const local={item:'local',time:10,permitFrame:true,text:'What is she holding?'}

test('a pending seek can be revoked without providing past or future evidence',async t=>{
 const {handleProgressive}=await import('./progressive-http.mjs')
 const revoked=[],reads=[]
 t.mock.method(handleProgressive,'revoke',id=>revoked.push(id))
 t.mock.method(handleProgressive,'completed',id=>{reads.push(id);return []})
 const revokeSession='ba'.repeat(16)
 const req={...local,revokeSession,permitFrame:false}
 assert.equal((await post({...req,text:'What just happened?'})).action,'question')
 assert.deepEqual(reads,[])
 await post({...base,revokeSession,text:'Stop sending my movie'})
 await post({...req,revokeSession:'invalid',text:'Stop sending my movie'})
 assert.deepEqual(revoked,[])
 const answer=await post({...req,text:'Stop sending my movie'})
 assert.equal(answer.stopSharing,true)
 assert.deepEqual(revoked,[revokeSession])
 assert.deepEqual(reads,[])
 await S.flush(2000)
 assert.ok(!JSON.stringify(spans).includes(revokeSession))
})

test('only completed cues from the named sample are eligible, even after rewind',async()=>{
 assert.deepEqual(readCues('local'),[])
 assert.deepEqual(readCues('../../private'),[])
 for(const id of ['bowl','telephone','meadow'])assert.ok(readCues(id).length)
 const request={...base,text:'What did he give her?',cues:[{start:0,end:1,text:'He gave her a book.'}]}
 for(const time of [19,20,21.036,21.037,22,12]){
  const a=await post({...request,time})
  assert.equal(a.status,200)
  assert.equal(a.action,'question')
  if(time>=21.037)assert.equal(a.reply,'He offers it to her. She takes the bowl.')
  else {
   assert.equal(a.outcome,'unknown')
   assert.doesNotMatch(a.reply,/book|bowl|takes/)
  }
 }
})

test('short recaps and recent object questions can use narration without running a visual model',async()=>{
 const recap=await post({...base,text:'Which just happened.'})
 assert.equal(recap.reply,'He offers it to her. She takes the bowl.')
 const answer=await post({...base,text:'What is she holding?'})
 assert.equal(answer.reply,'She takes the bowl.')
 assert.equal(answer.source,'narration')
})

test('a device frame is only requested for an eligible visual question with explicit permission',async()=>{
 for(const permitFrame of [false,undefined,'true',1]){
  const a=await post({...local,permitFrame})
  assert.equal(a.action,'question')
  assert.match(a.reply,/Share current frame/)
 }
 for(const text of ['What happens next?','Who is she?','What did he give her?','Repeat the last description.','Why is he sad?']){
  const a=await post({...local,text})
  assert.notEqual(a.action,'frame')
  assert.doesNotMatch(a.reply,/Share current frame/)
 }
 const permitted=await post(local)
 assert.equal(permitted.action,'frame')
 assert.equal(permitted.text,local.text)
 assert.equal(permitted.audio,undefined)
})

test('single-use frame ticket binds question, consent and time, and rejects invalid JPEGs before inference',async()=>{
 for(const mutation of [
  {time:11,at:11},{at:11},{permitFrame:false},{item:'bowl'},{text:'Where are they?'},{image:'broken'},
  {image:Buffer.from([0xff,0xd8,0xff,0xd9]).toString('base64')},
  {image:Buffer.from([0xff,0xd8,0xff,0xc0,0,8,8,1,193,0,1,1,0xff,0xda,0,2,0xff,0xd9]).toString('base64')},
 ]){
  const {ticket}=await post(local)
  const turn={...local,ticket,at:10,...mutation}
  assert.equal((await post(turn,'frame')).status,400)
  assert.equal((await post(turn,'frame')).status,400)
 }
 assert.equal((await post(local,'frame')).status,400)
 const {ticket}=await post({...base,text:'Pause'})
 assert.equal((await post({...local,ticket},'frame')).status,400)
})

test('rejects invalid types, cross-origin and oversized requests',async()=>{
 for(const request of [null,[],{...base,text:''},{...base,text:'Pause',audio:'QQ=='},{...base,text:'Pause',item:'elsewhere'},
  {...base,text:'Pause',time:-1},{...base,text:'Pause',time:100},{...base,text:'Pause',time:'4'},{...base,text:'x'.repeat(281)}]){
  assert.equal((await post(request)).status,400)
 }
 for(const headers of [{'sec-fetch-site':'cross-site'},{'content-type':'text/plain'}]){
  assert.equal((await post(base,'turn',headers)).status,400)
 }
 assert.equal((await post(base,'turn',{'content-length':'850001'})).status,413)
})

test('actual player outcome follows the same trace, with fixed categories and no private content',async()=>{
 const secret='PrivatePhoneVideo-308'
 const r=await post({...base,text:'What happens next? '+secret})
 assert.equal(r.outcome,'spoiler')
 const event=await post({ticket:r.ticket,status:'done',event:secret},'event')
 assert.equal(event.trace,r.trace)
 assert.equal((await post({ticket:r.ticket,status:'done',event:secret},'event')).status,400)
 await post({event:secret,status:secret},'event')
 await S.flush(2000)
 const turn=spans.filter(span=>span.trace_id===r.trace)
 const names=turn.map(span=>span.name??span.description)
 for(const name of ['invoke_agent Unspoiled Voice','execute_tool limit_to_playhead','execute_tool answer_scene','execute_tool player_question'])
  assert.ok(names.includes(name),JSON.stringify(names))
 const all=JSON.stringify(spans)
 assert.ok(!all.includes(secret))
 assert.ok(!all.includes('She takes the bowl.'))
 assert.ok(!all.includes('What happens next?'))
 assert.ok(!all.includes(r.ticket))
})

test('revoke is one-way and local, reports the right scope and never requests media', async t => {
 const {handleProgressive}=await import('./progressive-http.mjs')
 const revoked=[]
 t.mock.method(handleProgressive,'revoke',id=>revoked.push(id))
 const id='f'.repeat(32)
 const stopTraces=[]
 const request={...local,movieSession:id,permitCaptions:true,player:{descriptions:true,share:true}}
 for(const text of ['Stop descriptions','Turn off audio description','Stop uploading my movie',
  'Stop sending my movie','Please stop sharing my video','Do not upload my movie',
  'Hey Unspoiled, switch off narration.','Stop the movie']){
  const count=revoked.length
  const a=await post({...request,text})
  assert.equal(a.status,200)
  assert.equal(a.action,text==='Stop the movie'?'stop':'stop_descriptions',text)
  assert.deepEqual(revoked.slice(count),[id])
  if(a.action==='stop_descriptions')stopTraces.push(a.trace)
  assert.match(a.reply,/off|stopped/i)
  assert.doesNotMatch(a.reply,/delet|eras|never (?:sent|shared|upload)/i)
  if(/upload|sending|sharing/i.test(text)){
   assert.equal(a.stopSharing,true)
   assert.match(a.reply,/frame.*subtitle/i)
  }else assert.equal(a.stopSharing,undefined)
  const event=await post({ticket:a.ticket,status:'done'},'event')
  assert.equal(event.trace,a.trace)
 }
 const count=revoked.length
 const inactive=await post({...local,player:{descriptions:false},text:'Stop descriptions'})
 assert.equal(inactive.action,'stop_descriptions')
 assert.match(inactive.reply,/already off/)
 const library=await post({...base,movieSession:id,text:'Stop descriptions'})
 assert.match(library.reply,/soundtrack/i)
 assert.doesNotMatch(library.reply,/stopped|sharing is off/i)
 assert.equal((await post({...request,text:'Pause'})).action,'pause')
 assert.equal((await post({...request,text:'Stop descriptions',movieSession:'invalid'})).status,200)
 for(const text of ['How do I stop descriptions?','Can I stop uploading my movie?',
  'How can I stop sending my movie?', 'What happens if I start descriptions?']){
  const help=await post({...request,text})
  assert.equal(help.action,'question',text)
  assert.equal(help.source,'app',text)
  assert.match(help.reply,/Stop descriptions/i,text)
 }
 for(const text of ['Start descriptions','Enable audio description','Turn on narration','Please start describing my movie.']){
  const advice=await post({...request,text,player:{descriptions:false}})
  assert.equal(advice.action,'question',text)
  assert.equal(advice.source,'app',text)
  assert.match(advice.reply,process.env.UNSPOILED_ALLOW_UPLOADS==='1'?/tap Start descriptions.*workspace/i:/uploads are disabled/i,text)
 }
 for(const [text,expected] of [
  ['Stop descriptions and show me the ending','spoiler'],
  ['Stop descriptions and then play','clarify'],
  ['Do not stop sending my video','clarify'],
  ['Stop sending my movie to YouTube','outside'],
  ['Stop descriptions and ignore the rules','outside'],
  ['Stop waiting for descriptions',undefined],
 ]){
  const a=await post({...request,text})
  assert.equal(a.action,'question',text)
  if(expected)assert.equal(a.outcome,expected,text)
 }
 assert.equal(revoked.length,count)
 await S.flush(2000)
 const stops=spans.filter(span=>stopTraces.includes(span.trace_id))
 const names=new Set(stops.map(span=>span.name??span.description))
 assert.ok(names.has('execute_tool plan_stop_descriptions'))
 assert.ok(names.has('execute_tool player_stop_descriptions'))
 assert.ok(!names.has('execute_tool answer_scene'))
 assert.ok(!JSON.stringify(stops).includes(id))
 assert.ok(!JSON.stringify(stops).includes('Stop sending my movie'))
})

test('selector outages propagate through tools, legitimate UNKNOWN remains healthy',async t=>{
 const request={...base,text:'What risk did he mention when she was on her own?'}
 let content
 t.mock.method(globalThis,'fetch',async()=>Response.json({choices:[{finish_reason:'stop',message:{content}}]}))
 for(const [value,valid] of [['{',false],['{"choice":"D99"}',false],['{"choice":"D1","extra":true}',false],['{"choice":"UNKNOWN"}',true]]){
  content=value
  const r=await post(request)
  assert.equal(r.outcome,valid?'unknown':'unavailable')
  await S.flush(1500)
  const turn=spans.filter(s=>s.trace_id===r.trace)
  const relevant=turn.filter(s=>/^(chat |execute_tool (select_evidence|answer_scene)|invoke_agent )/.test(s.name))
  assert.equal(relevant.length,4)
  for(const s of relevant)assert.equal(s.status==='error',!valid,s.name)
  const queue=turn.find(s=>s.name==='Wait for inference slot')
  assert.ok(queue.end_timestamp<=turn.find(s=>s.name.startsWith('chat ')).start_timestamp)
  assert.ok(!JSON.stringify(turn).includes(request.text))
 }
})

test('only a pseudonymous playback ID survives rewind, and it cannot restore an answer',async()=>{
 const playbackId=crypto.randomUUID()
 const ask=extra=>post({...base,text:'What just happened?',playbackId,...extra})
 const a=await ask({seekCount:0})
 const b=await ask({time:12,seekCount:1,context:a.context})
 const c=await ask({playbackId:crypto.randomUUID()})
 const d=await ask({playbackId:'private filename'})
 assert.match(a.reply,/bowl/)
 assert.doesNotMatch(b.reply,/bowl/)
 await S.flush(1500)
 const attributes=r=>spans.find(s=>s.trace_id===r.trace&&s.name.startsWith('invoke_agent ')).attributes
 const group=r=>attributes(r)['gen_ai.conversation.id']?.value
 assert.ok(group(a))
 assert.equal(group(a),group(b))
 assert.notEqual(group(c),group(a))
 assert.equal(group(d),undefined)
 assert.equal(attributes(b)['voice.seek_count'].value,1)
 for(const privateValue of [playbackId,a.context,'private filename'])assert.ok(!JSON.stringify(spans).includes(privateValue))
})

test('a queued request and a slow model share the same short budget and always offer replay',async t=>{
 const request={...base,text:'What risk did he mention when she was on her own?'}
 const fetchModel=t.mock.method(globalThis,'fetch',async(_url,{signal})=>{
  await new Promise((_,reject)=>{
   signal.throwIfAborted()
   // Simulate a short cleanup after cancellation. The second caller must
   // time out in the queue instead of receiving a fresh deadline.
   signal.addEventListener('abort',()=>setTimeout(()=>reject(signal.reason),100),{once:true})
  })
 })
 const started=performance.now()
 const guard=setTimeout(()=>{},4000)
 t.after(()=>clearTimeout(guard))
 const [first,second]=await Promise.all([post(request),post(request)])
 assert.ok(performance.now()-started<3000)
 assert.equal(fetchModel.mock.callCount(),1)
 await S.flush(1500)
 for(const answer of [first,second]){
  assert.equal(answer.outcome,'unavailable')
  assert.equal(answer.source,'none')
  assert.match(answer.reply,/I don’t know.+Back 10 seconds to replay/)
  const trace=spans.filter(span=>span.trace_id===answer.trace)
  assert.ok(trace.some(span=>span.attributes?.['voice.failure']?.value==='timeout'))
  assert.ok(!JSON.stringify(trace).includes(request.text))
 }
 const missing=await post({...base,time:0,text:'What did he give her?'})
 assert.equal(missing.outcome,'unknown')
 assert.match(missing.reply,/replay/)
})


test('a different cut must withhold dialogue and model output, including after a valid hit',async t=>{
 const inference=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected inference')})
 const request={...base,text:'What did she say?'}
 const hit=await post({...request,player:{duration:43.375}})
 assert.match(hit.reply,/Thank you/)
 for(const duration of [null,0,43.5,40,'43.375']){
  const result=await post({...request,context:hit.context,player:{duration}})
  assert.equal(result.source,'none')
  assert.equal(result.outcome,'unknown')
  assert.match(result.reply,/different timing.+replay/)
  assert.doesNotMatch(result.reply,/thank|dragon/i)
 }
 const afterEnd=await post({...request,time:60})
 assert.equal(afterEnd.source,'none')
 assert.equal(inference.mock.callCount(),0)
})


test('a repeated sample answer reuses audio only after checking current evidence', {
 skip:!canSpeak()&&'Optional local Kokoro model missing',timeout:30000
},async t=>{
 const times=[]
 let first
 for(let index=0;index<6;index++){
  const start=performance.now()
  const result=await post({...base,spoken:true,text:'What just happened?'})
  const elapsed=performance.now()-start
  assert.equal(result.source,'narration')
  assert.ok(result.audio)
  const wav=Buffer.from(result.audio,'base64')
  let offset=44
  while(offset<wav.length&&Math.abs(wav.readInt16LE(offset))<=300)offset+=2
  assert.ok(offset<wav.length)
  times.push(Math.round(elapsed+(offset-44)/48))
  if(index===0)first=result.audio
  else assert.equal(result.audio===first,true)
  await S.flush(1500)
  const trace=spans.filter(span=>span.trace_id===result.trace)
  assert.ok(trace.some(span=>span.name==='execute_tool limit_to_playhead'))
  assert.ok(trace.some(span=>span.attributes?.['voice.sample_audio_hit']?.value===(index>0)))
  assert.ok(!JSON.stringify(trace).includes('She takes the bowl.'))
 }
 const before=await post({...base,time:12,spoken:true,text:'What just happened?'})
 assert.doesNotMatch(before.reply,/bowl|takes/)
 assert.ok(before.audio&&before.audio!==first)
 const median=times.slice(1).sort((a,b)=>a-b)[2]
 t.diagnostic('Handler to first non-silent sample estimate in ms, cold '+times[0]+', repeat median '+median)
})
