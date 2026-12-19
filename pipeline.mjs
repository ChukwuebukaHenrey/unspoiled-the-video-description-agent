import {decide,complete} from './agent.mjs'
import {frames,model} from './visual.mjs'
import {review} from './review.mjs'
import * as S from '@sentry/node'
import pkg from './package.json' with {type:'json'}
import fs from 'node:fs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {context,check} from './policy.mjs'
const run=promisify(execFile)
const dir='.local'
fs.mkdirSync(dir,{recursive:true})
export const hosted=!!process.env.SENTRY_DSN
const production=process.env.NODE_ENV==='production'
S.init({dsn:process.env.SENTRY_DSN||'https://local@example.invalid/1',environment:production?'production':'unspoiled-dev',
 release:process.env.SENTRY_RELEASE||'unspoiled@'+pkg.version,
 integrations:[S.contextLinesIntegration({frameContextLines:3})],
 tracesSampleRate:production?0.1:1,defaultIntegrations:false,sendDefaultPii:false,dataCollection:{genAI:{inputs:false,outputs:false}},
 transport:options=>{
  const upstream=hosted?S.makeNodeTransport(options):null
  return {async send([header,items]){
   const spans=items.filter(([m])=>m.type==='span')
   if(spans.length)fs.appendFileSync(dir+'/traces.jsonl',JSON.stringify([header,spans])+'\n')
   const allowed=items.filter(([m])=>m.type==='span'||m.type==='event')
   if(!upstream||!allowed.length)return {statusCode:200}
   const record=status=>{
    const trace=header.trace?.trace_id
    fs.appendFileSync(dir+'/transport.jsonl',JSON.stringify({time:Date.now(),trace,status})+'\n')
   }
   try{
    const res=await upstream.send([header,allowed])
    record(res.statusCode??'no_status')
    return res
   }catch(err){
    record(/^[A-Z_0-9]+$/.test(err.code)?err.code:'failed')
    throw err
   }
  },flush:ms=>upstream?.flush(ms)??Promise.resolve(true)}
 }})
const tool=(name,fn)=>S.startSpan({op:'gen_ai.execute_tool',name:'execute_tool '+name,attributes:{'gen_ai.tool.name':name}},fn)
export function valid(text){
 return typeof text==='string'&&text.trim().length>0&&text.length<=360&&!/[\x00-\x1f<>\[\]]/.test(text)
}
async function generate(c,draft){
 const content=draft?[{type:'text',text:'Shorten to at most '+Math.floor(c.gap*2)+' words. Keep only the visible action. '+draft}]:
 [{type:'text',text:JSON.stringify(context(c))},...[0,1,2].map(i=>({type:'image_url',image_url:{
 url:'data:image/jpeg;base64,'+fs.readFileSync((c.project?dir+'/'+c.project+'/'+c.id:'data/frames/'+c.id.slice(1))+'-'+i+'.jpg','base64')}}))]
 return S.startSpan({op:'gen_ai.chat',name:'chat '+model,attributes:{'gen_ai.operation.name':'chat','gen_ai.provider.name':'llama.cpp','gen_ai.request.model':model,'cue.retry':!!draft}},async s=>{
 const r=await fetch('http://127.0.0.1:18821/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(90000),
 body:JSON.stringify({model,temperature:0,max_tokens:64,messages:[{role:'system',content:'Write one concise present-tense audio description sentence. Describe visible action only. No speculation or unsupported names. Only output the sentence.'},{role:'user',content}]})})
 if(!r.ok)throw Error('Model failed')
 const {choices:[choice],usage}=await r.json()
 s.setAttributes({'gen_ai.usage.input_tokens':usage.prompt_tokens,'gen_ai.usage.output_tokens':usage.completion_tokens})
 const text=choice.message.content.trim()
 if(!valid(text)||choice.finish_reason!=='stop')throw Error('Incomplete model result')
 return text
 })
}
export async function evaluate(c,text,live=false){
 return S.startNewTrace(()=>S.startSpan({name:'invoke_agent Unspoiled',op:'gen_ai.invoke_agent',attributes:{
 'gen_ai.agent.name':'Unspoiled','gen_ai.operation.name':'invoke_agent','cue.id':c.id,'cue.source':live?'model':Object.values(c.takes).includes(text)?'example':'edit','cue.window':c.gap}},async root=>{
 const trace=root.spanContext().traceId
 const base=(c.project?dir+'/'+c.project:dir)+'/'+trace
 const measure=async line=>{
  const seconds=await tool('synthesize',async()=>Number((await run('python',['voice.py',base+'.wav',line],{env:{PATH:process.env.PATH,PYTHONPATH:'.deps'},timeout:8000})).stdout))
  return tool('validate',s=>{
   const checks=check(c,line,seconds)
   s.setAttributes({'cue.seconds':seconds,...Object.fromEntries(Object.entries(checks).map(([k,v])=>['cue.'+k,v]))})
   return {text:line,seconds,checks}
  })
 }
 try{
  if(live)text=await generate(c)
  if(!valid(text))throw Error('Invalid input')
  const initial=await measure(text)
  const retry=live&&initial.checks.identity&&!initial.checks.timing
  const final=retry?await measure(await generate(c,text)):initial
  root.setAttributes({'cue.retry':retry,'cue.held':!Object.values(final.checks).every(Boolean)})
  await tool('mix',()=>run('ffmpeg',['-nostdin','-v','error','-i',(c.project?dir+'/'+c.project:'data/clips')+'/'+c.id+'.mp4','-i',base+'.wav','-filter_complex','[0:a]volume=0.5[film];[film][1:a]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.94[a]','-map','0:v','-map','[a]','-c:v','copy','-c:a','aac','-movflags','+faststart',base+'.mp4'],{timeout:15000}))
  return {...final,trace,first:retry?initial:null}
 }finally{fs.rmSync(base+'.wav',{force:true})}
 }))
}

// Separate trace keeps the editor responsive while the model checks the rendered take.
export async function verifyVisual(c,line){
 return S.startNewTrace(()=>S.startSpan({name:'invoke_agent Visual review',op:'gen_ai.invoke_agent',
  attributes:{'gen_ai.agent.name':'Visual review','cue.id':c.id}},async root=>{
  const assessment=await review(c,line,(name,fn)=>tool('visual_'+name,async span=>{
   const r=await fn()
   span.setAttribute('visual.cached',!!r.cached)
   if(!r.cached)span.setAttributes({'gen_ai.request.model':model,'gen_ai.usage.input_tokens':r.usage.prompt_tokens,'gen_ai.usage.output_tokens':r.usage.completion_tokens})
   return r
  }))
  root.setAttributes({'visual.status':assessment.status,'visual.suggestion':!!assessment.suggestion})
  return {...assessment,trace:root.spanContext().traceId}
 }))
}

// Never report raw child-process messages: command arguments can contain dialogue.
export function reportFailure(operation,error){
 if(!hosted)return
 const safe=new Error('Unspoiled '+operation+' failed')
 const stack=error?.stack?.split('\n').filter(frame=>/^ +at /.test(frame))
 if(stack?.length)safe.stack='Error: '+safe.message+'\n'+stack.join('\n')
 return S.captureException(safe)
}


// Calls and observations stay local. Only enums, timing and usage go to the SDK.
const reviewerMode=process.env.UNSPOILED_AGENT_MODEL||'hybrid'
const largerReviewer=reviewerMode==='9B'
const secondaryName='Qwen3.5-9B-Q4_K_M'
export async function agentReview(cue,line,seconds,{
 port=largerReviewer?18742:18821,
 modelName=largerReviewer?secondaryName:model,
 source='editor',onCall=()=>{},controller=decide,images=()=>frames(cue),
 hybrid=controller===decide&&reviewerMode==='hybrid',secondaryPort=18742,inference=complete
}={}){
 return S.startNewTrace(()=>S.startSpan({name:'invoke_agent Narration reviewer',op:'gen_ai.invoke_agent',
  attributes:{'gen_ai.agent.name':'Narration reviewer','gen_ai.operation.name':'invoke_agent','cue.id':cue.id,
   'cue.source':source,'gen_ai.request.model':modelName}},async root=>{
   const client=(name,endpoint,role)=>req=>S.startSpan({op:'gen_ai.chat',name:'chat '+name,
    attributes:{'gen_ai.operation.name':'chat','gen_ai.provider.name':'llama.cpp','gen_ai.request.model':name,
     'review.role':role,'review.stage':req.stage}},async span=>{
     const started=performance.now()
     const meta={stage:req.stage,role,modelName:name}
     let reply
     try{
      reply=await inference(req,name,endpoint)
     }catch(err){
      if(err.name==='TimeoutError'){
       span.setAttribute('review.timeout',true)
       onCall({...meta,ms:Math.round(performance.now()-started),usage:null,output:null,timeout:true})
      }else if(role==='secondary'){
       span.setAttribute('review.unavailable',true)
       onCall({...meta,ms:Math.round(performance.now()-started),usage:null,output:null,unavailable:true})
       throw Error('Reviewer unavailable')
      }
      throw err
     }
     const {value,usage,ms}=reply
     span.setAttributes({'gen_ai.usage.input_tokens':usage.prompt_tokens,'gen_ai.usage.output_tokens':usage.completion_tokens})
     onCall({...meta,ms,usage,output:value})
     if(!value)throw Error('Incomplete agent response')
     return value
   })
   const chat=client(modelName,port,'primary')
   const secondOpinion=hybrid?client(secondaryName,secondaryPort,'secondary'):undefined
   const invoked=[]
   const runTool=(name,fn)=>{
    if(name!=='safety_check')invoked.push(name)
    return tool(name,fn)
   }
   let result
   try{
    result=await controller({cue,line,seconds,chat,secondOpinion,images,runTool})
   }catch(err){
    const offline=err.message==='Reviewer unavailable'
    if(err.name!=='TimeoutError'&&err.message!=='Incomplete agent response'&&!offline)throw err
    if(err.name==='TimeoutError')root.setAttribute('review.timeout',true)
    root.setAttribute('review.incomplete',true)
    result={steps:invoked,inspections:[],proposed:'HOLD',reason:offline?'unavailable':'incomplete',overridden:false,
     action:await tool('safety_check',()=> 'HOLD')}
   }
   root.setAttributes({'review.steps':result.steps.join(','),'review.proposed':result.proposed,
    'review.action':result.action,'review.overridden':result.overridden,
    'review.protocol':hybrid?'hybrid':controller===decide?'evidence':'original','review.reason':result.reason??'original',
    'review.escalated':invoked.includes('second_opinion'),
    'review.scope':result.inspections?.find(i=>i.scope)?.scope||'none',
    'review.events':result.inspections?.map(i=>i.event).filter(Boolean).join(',')||'none',
    'review.qualifiers':result.inspections?.at(-1)?.qualifiers||'none',
    'review.verdicts':result.inspections?.map(i=>i.verdict).join(',')||'none'})
   return {...result,trace:root.spanContext().traceId}
 }))
}
