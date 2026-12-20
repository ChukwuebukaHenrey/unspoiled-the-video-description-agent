import test, {after} from 'node:test'
import {EventEmitter} from 'node:events'
import {Readable} from 'node:stream'
import assert from 'node:assert/strict'
import * as S from '@sentry/node'
import {handleVoice,readCues} from './voice-http.mjs'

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
  assert.match(advice.reply,/tap Start descriptions.*workspace/i,text)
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
