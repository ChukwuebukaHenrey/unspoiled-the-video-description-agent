// Private runner. Only the shared, deterministic renderer writes event text.
// Sentry replay is performed outside Kaggle from these redacted UTC records.
import {randomBytes,randomUUID,createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {createProgressiveAgent} from '../../progressive-agent.mjs'

const names={'4B':'Qwen3VL-4B-Instruct-Q4_K_M','9B':'Qwen3.5-9B-Q4_K_M'}
const ports={'4B':18821,'9B':18742}
const hex=length=>randomBytes(length).toString('hex')
const now=()=>(performance.timeOrigin+performance.now())/1000

export async function benchmark(source,{transport=fetch,progress=()=>{}}={}){
  if(!Array.isArray(source)||source.length<6||source.length>662||source.some(({start,end,frames},i)=>
    start!==8*i||!Number.isFinite(end)||end<=start+2||end>start+8||i<source.length-1&&end!==start+8||
    frames?.length!==(end>start+4?3:2)||
    frames.some((f,j)=>f.at!==start+2*j||typeof f.image!=='string'||!f.image)))throw Error('Invalid film windows')
  const spans=[],traces=[],windows=[]
  let index=0,parent,trace_id
  // The agent is serial. Restore the enclosing tool or window after every child.
  async function record(op,name,attributes,fn){
    const span={op,name,trace_id,span_id:hex(8),start_timestamp:now(),attributes}
    const previous=parent
    if(parent){
      span.parent_span_id=parent.span_id
      attributes['progressive.window']=index
    }
    spans.push(span)
    parent=span
    try{return await fn(attributes)}
    catch(error){attributes['progressive.failed']=true;throw error}
    finally{span.end_timestamp=now();parent=previous}
  }
  const tool=(name,fn)=>record('gen_ai.execute_tool','execute_tool '+name,
    {'gen_ai.operation.name':'execute_tool','gen_ai.tool.name':name},()=>fn())
  const infer=({model,stage,prompt,images,responseGrammar,maxTokens})=>{
    const name=names[model]
    if(!name||!Object.hasOwn(ports,model))throw Error('Unknown local model')
    return record('gen_ai.chat','chat '+name,{
      'gen_ai.provider.name':'llama.cpp','gen_ai.operation.name':'chat','gen_ai.request.model':name,
      'story.role':model==='4B'?'primary':'review','story.stage':stage
    },async attrs=>{
      const content=[{type:'text',text:prompt},...images.map(image=>({
        type:'image_url',image_url:{url:'data:image/jpeg;base64,'+image}
      }))]
      // Allow for cold starts. First-use CUDA initialization on a cold T4
      // took 102–107 seconds in earlier runs (evaluation/next/REPORT.md).
      const response=await transport('http://127.0.0.1:'+ports[model]+'/v1/chat/completions',{
        method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(180000),
        body:JSON.stringify({model:name,messages:[{role:'user',content}],grammar:responseGrammar,
          temperature:0,seed:42,max_tokens:maxTokens,cache_prompt:false,chat_template_kwargs:{enable_thinking:false}})
      })
      if(!response.ok)throw Error('GPU inference failed')
      const {choices:[first],usage}=await response.json()
      if(![usage.prompt_tokens,usage.completion_tokens].every(v=>Number.isSafeInteger(v)&&v>=0))
        throw Error('Missing token counters')
      attrs['gen_ai.usage.input_tokens']=usage.prompt_tokens
      attrs['gen_ai.usage.output_tokens']=usage.completion_tokens
      return first.finish_reason==='stop'?first.message.content?.trim():null
    })
  }

  const agent=createProgressiveAgent({infer,review:infer,tool})
  const began=now()
  // Six trace segments per job as required by the private collector. Keep a
  // single agent, clock, and history throughout all six consecutive segments.
  for(let part=0;part<6;part++){
    trace_id=hex(16)
    traces.push(trace_id)
    await record('gen_ai.invoke_agent','invoke_agent Progressive description',
      {'gen_ai.operation.name':'invoke_agent','gen_ai.agent.name':'Progressive description',
       'progressive.segment':part},async()=>{
        const limit=Math.floor(source.length*(part+1)/6)
        for(;index<limit;index++){
          const {start,end,frames}=source[index]
          const begun=now()
          const result=await record('progressive.window','Analyze movie window',{},async attrs=>{
            const result=await agent.processChunk({frames})
            attrs['progressive.action']=result.action
            attrs['progressive.reason']=result.reason
            attrs['progressive.reviewed']=result.reviewed
            return result
          })
          // Conservative warm playback deadline at window start, after 16s
          // prebuffer. No artificial sleeps or simulated model responses.
          const done=now(),deadline=start+16,readyAt=done-began
          windows.push({index,start,end,deadline,readyAt,lateBy:Math.max(0,readyAt-deadline),
            seconds:done-begun,...result,snapshot:agent.snapshot()})
          progress(index)
        }
      })
  }
  return {index:0,run:randomUUID(),seconds:now()-began,traces,spans,windows}
}

if(import.meta.main){
  const bytes=readFileSync('windows.json')
  const job=await benchmark(JSON.parse(bytes),{progress:i=>console.log('Analysis window',i)})
  if(!job.spans.some(s=>s.op==='gen_ai.chat'&&s.attributes['gen_ai.usage.input_tokens']>0))
    throw Error('No successful model responses')
  job.digest=createHash('sha256').update(bytes).digest('hex')
  writeFileSync('result.json',JSON.stringify({protocol:'unspoiled-story-1',benchmark:'progressive-v1',jobs:[job]}),
    {flag:'wx',mode:0o600})
  console.log('Analysis complete',job.windows.length)
}
