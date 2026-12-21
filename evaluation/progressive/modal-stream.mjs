// Run the agent here. Only one selected model request at a time crosses
// the private pipe to the Modal client. No HTTP listener or public endpoint.
import {createInterface} from 'node:readline'
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {benchmark} from './kaggle.mjs'

const targets=new Map([['http://127.0.0.1:18821/v1/chat/completions','4B'],
  ['http://127.0.0.1:18742/v1/chat/completions','9B']])

export async function stream(bytes,send){
 const job=await benchmark(JSON.parse(bytes),{transport:async(url,{body,method,signal})=>{
  const model=targets.get(url)
  if(!model||method!=='POST')throw Error('Unexpected model route')
  const reply=await send({model,body})
  signal.throwIfAborted()
  if(!reply?.ok)throw Error('Modal request failed')
  return Response.json(reply.value)
 }})
 if(!job.spans.some(s=>s.op==='gen_ai.chat'&&s.attributes['gen_ai.usage.input_tokens']>0))
  throw Error('No successful model responses')
 job.digest=createHash('sha256').update(bytes).digest('hex')
 return {protocol:'unspoiled-story-1',benchmark:'progressive-v1',jobs:[job]}
}

if(import.meta.main){
 const input=createInterface({input:process.stdin,crlfDelay:Infinity})
 const lines=input[Symbol.asyncIterator]()
 try{
  const report=await stream(readFileSync('windows.json'),async request=>{
   process.stdout.write(JSON.stringify(request)+'\n')
   const {value,done}=await lines.next()
   if(done)throw Error('Inference stream ended')
   return JSON.parse(value)
  })
  writeFileSync('result.json',JSON.stringify(report),{flag:'wx',mode:0o600})
 }finally{input.close()}
}
