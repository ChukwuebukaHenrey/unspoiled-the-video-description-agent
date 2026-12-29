// Strict offline replay. No hosted traces or server calls, even if an SDK is configured.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import {cues} from '../../policy.mjs'

delete process.env.SENTRY_DSN
delete process.env.UNSPOILED_AGENT_MODEL
delete process.env.NODE_ENV
const {agentReview}=await import('../../pipeline.mjs')
const {flush}=await import('@sentry/node')
const {report,inputs,names}=JSON.parse(fs.readFileSync(0,'utf8'))
const hash=obj=>createHash('sha256').update(JSON.stringify(obj)).digest('hex')
// The historical request fingerprints remain immutable. Without the
// withdrawn pixels, independently verify the request structure with slots.
const retired=[report['9B'].warmup,report['4B'].warmup,...report['4B'].trials.slice(0,8)]
assert.equal(hash(retired.map(row=>[row.id,row.fingerprint,row.calls.map(c=>c.request)])),
 'be266b66aa30b0a5f5346714b8e197493db775f60955e389e0affc554f2187af','changed archived input or request fingerprint')
const slotChecks=[]
const reviewed=[]
for(const [n,r] of [report['9B'].warmup,report['4B'].warmup,...report['4B'].trials].entries()){
 const {id,scene,line,seconds,gap}=inputs.cases[Math.max(n-1,0)]
 assert.equal(r.id,id)
 const cue=id.startsWith('H')?{id,project:'holdout',start:0,reveal:gap,gap,name:''}:cues.find(c=>c.id==='V'+scene)
 const hasFrames=id.startsWith('H')
 const images=()=>hasFrames?inputs.frames[scene].map(im=>({type:'image_url',image_url:{url:'data:image/jpeg;base64,'+im}})):
  [0,1,2].map(index=>({type:'image_url',image_url:{url:'slot:'+scene+'-'+index}}))
 const identity=hash([cue.id,cue.gap,cue.start,cue.reveal,line,seconds,images()])
 if(hasFrames)assert.equal(r.fingerprint,identity,id)
 else slotChecks.push([id,identity])
 const modelName=n===0?names['9B']:names['4B']
 assert.equal(r.modelName,modelName)
 const replies=[...r.calls]
 const inference=async(req,name,port)=>{
  const call=replies.shift()
  assert.ok(call,id+' missing recorded response')
  assert.equal(call.stage,req.stage,id)
  if(!hasFrames&&req.images)slotChecks.push([id,call.stage,hash(req)])
  else assert.equal(call.request,hash(req),id+' altered model request')
  assert.equal(call.modelName,name,id+' wrong model')
  assert.equal(port,name===names['4B']?18821:18742)
  if(req.choices)assert.ok(req.choices.includes(call.output),id+' unexpected choice')
  if(req.images){
   assert.ok(!req.prompt.includes(line),id+' leaked draft')
   assert.deepEqual(req.images.filter(i=>i.type==='image_url'),images())
  }
  assert.ok(call.usage.prompt_tokens>0&&call.usage.completion_tokens>0)
  assert.equal(call.usage.total_tokens,call.usage.prompt_tokens+call.usage.completion_tokens)
  return {value:call.output,usage:call.usage,ms:call.ms}
 }
 const {trace,...result}=await agentReview(cue,line,seconds,{port:n===0?18742:18821,modelName,hybrid:n>1,
  images,inference,source:'offline-replay'})
 assert.equal(replies.length,0,id+' unused recorded replies')
 for(const [k,v] of Object.entries(result))assert.deepEqual(v,r[k],id+' '+k)
 if(n>1)reviewed.push({...r,trace,case:n-1})
}
assert.equal(hash(slotChecks),'bf919e6286452b4caae217aee9ff906274bc1176bce46dd50b284bc5e34e86dc','changed request structure or frame order')
assert.equal(reviewed.length,16)
assert.ok(await flush(10000))
fs.writeFileSync(process.argv[2],JSON.stringify(reviewed))
console.log('Verified 16 editor decisions, both warm-ups, model routing, requests and token counts')
