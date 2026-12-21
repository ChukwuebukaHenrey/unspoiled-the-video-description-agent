// GPU notebook has no Sentry credentials. Rebuild typed SDK span envelopes
// locally from checked UTC clocks, fixed labels and bounded numeric counters.
import * as S from '@sentry/node'
import {readFileSync,writeFileSync,mkdirSync,existsSync,renameSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {createHash} from 'node:crypto'
import pkg from '../../package.json' with {type:'json'}

const models=['Qwen3VL-4B-Instruct-Q4_K_M','Qwen3.5-9B-Q4_K_M']
const reasons=['observed','quiet','cut','still','stale','invalid','invalid_frames','uncertain','duplicate','unavailable']
const need=condition=>{if(!condition)throw Error('Invalid progressive GPU trace')}
const isId=(s,n)=>typeof s==='string'&&s.length===n&&/^[a-f0-9]+$/.test(s)&&!/^(0+)$/.test(s)
const typed=value=>({type:typeof value==='number'?Number.isInteger(value)?'integer':'double':typeof value,value})

export const validProvider=provider=>['kaggle','modal','colab'].includes(provider)

// The original Kaggle runner predates provider tags. Only those reports
// can omit the tag. Never use a report-supplied value as a path or label.
export function verifyProvider({accelerator},provider='kaggle'){
 need(validProvider(provider)&&accelerator&&typeof accelerator==='object'&&!Array.isArray(accelerator)&&
  (accelerator.provider===provider||(provider==='kaggle'&&accelerator.provider===undefined)))
}

export function gpuFolders(job,provider='kaggle'){
 need(validProvider(provider)&&(['full','feature'].includes(job)||
  provider==='kaggle'&&['repeat','revision'].includes(job)))
 const media='.local/progressive-gpu/'+job
 return {media,output:provider==='kaggle'?media:'.local/progressive-'+provider+'/'+job}
}

export function gpuSegments({spans,windows,traces},provider='kaggle'){
 need(validProvider(provider))
 need(windows.length>=6&&windows.length<=662&&spans.length<=windows.length*6&&traces.length===6&&new Set(traces).size===6)
 const ids=new Set(),items=new Set()
 const segments=traces.map((trace_id,part)=>{
  need(isId(trace_id,32))
  const group=spans.filter(s=>s.trace_id===trace_id)
  const root=group[0], parents=new Map()
  need(root&&root.op==='gen_ai.invoke_agent'&&root.name==='invoke_agent Progressive description')
  return group.map(s=>{
   const {name,op,span_id,start_timestamp,end_timestamp,parent_span_id,attributes:a}=s
   need(!ids.has(span_id)&&isId(span_id,16)&&Number.isFinite(start_timestamp)&&Number.isFinite(end_timestamp)&&
    start_timestamp>1_700_000_000&&end_timestamp<Date.now()/1000+300&&start_timestamp<=end_timestamp&&end_timestamp-start_timestamp<=3600)
   const segment=root===s
   ids.add(span_id)
   const attrs={
    'sentry.op':op,'sentry.origin':'manual','sentry.trace_lifecycle':'stream',
    'sentry.segment.id':root.span_id,'sentry.segment.name':root.name,'sentry.environment':'unspoiled-dev',
    'sentry.sdk.name':'sentry.javascript.node','sentry.sdk.version':S.SDK_VERSION,
    'sentry.release':'unspoiled@'+pkg.version,'progressive.compute':provider
   }
   if(segment){
    need(parent_span_id===undefined&&a['progressive.segment']===part)
    Object.assign(attrs,{'gen_ai.operation.name':'invoke_agent','gen_ai.agent.name':'Progressive description',
     'progressive.segment':part})
   }else{
    const parent=parents.get(parent_span_id),i=a['progressive.window'],w=windows[i]
    need(parent&&parent.start_timestamp<=start_timestamp&&end_timestamp<=parent.end_timestamp&&Number.isInteger(i)&&
      w&&w.index===i&&w.start===8*i&&Number.isFinite(w.end)&&w.end>w.start+2&&w.end<=w.start+8&&
      (w.end===w.start+8||i===windows.length-1))
    attrs['progressive.window']=i
    if(op==='progressive.window'){
     need(name==='Analyze movie window'&&parent===root&&!items.has(i)&&['narrate','noop'].includes(w.action)&&
      w.action===a['progressive.action']&&reasons.includes(w.reason)&&w.reason===a['progressive.reason']&&
      typeof w.reviewed==='boolean'&&Number.isFinite(w.lateBy)&&w.lateBy>=0&&w.lateBy<=3600)
     items.add(i)
     Object.assign(attrs,{'progressive.start':w.start,'progressive.end':w.end,'progressive.reviewed':w.reviewed,
      'progressive.action':w.action,'progressive.reason':w.reason,'progressive.missed_deadline':w.lateBy>0,
      'progressive.late_ms':Math.round(w.lateBy*1000)})
    }else{
     need(parent.attributes['progressive.window']===i)
     if(op==='gen_ai.execute_tool'){
      const key=a['gen_ai.tool.name']
      need(parent.op==='progressive.window'&&['observe','inspect'].includes(key)&&name==='execute_tool '+key)
      Object.assign(attrs,{'gen_ai.operation.name':'execute_tool','gen_ai.tool.name':key})
     }else{
      const model=a['gen_ai.request.model']
      need(op==='gen_ai.chat'&&parent.op==='gen_ai.execute_tool'&&models.includes(model)&&name==='chat '+model)
      Object.assign(attrs,{'gen_ai.operation.name':'chat','gen_ai.request.model':model,'gen_ai.provider.name':'llama.cpp',
        'story.role':model===models[0]?'primary':'review'})
      for(const k of ['gen_ai.usage.input_tokens','gen_ai.usage.output_tokens']){
       if(a['progressive.failed']===true&&a[k]===undefined)continue
       need(Number.isSafeInteger(a[k])&&a[k]>=0&&a[k]<=1000000)
       attrs[k]=a[k]
      }
     }
    }
   }
   parents.set(span_id,s)
   return {trace_id,span_id,name,start_timestamp,end_timestamp,...(segment?{}:{parent_span_id}),is_segment:segment,
    status:a['progressive.failed']===true||a['progressive.reason']==='unavailable'?'error':'ok',
    attributes:Object.fromEntries(Object.entries(attrs).map(([key,value])=>[key,typed(value)]))}
  })
 })
 need(items.size===windows.length&&ids.size===spans.length)
 return segments
}

if(import.meta.main){
 const [file,check,provider='kaggle']=process.argv.slice(2)
 const result=JSON.parse(readFileSync(file))
 verifyProvider(result,provider)
 need(result.protocol==='unspoiled-story-1'&&result.jobs.length===1&&/T4|P100|L4|A100/i.test(result.accelerator?.gpu))
 const job=result.jobs[0]
 const notebook=JSON.parse(readFileSync(check))
 need(isId(job.digest,64)&&notebook.cells.some(cell=>cell.source.join('').includes(job.digest)))
 // Pin the exact returned job to the embedded inputs even if the notebook
 // includes other cells with model or software checksums.
 const input=notebook.metadata.unspoiled
 need(input.sha256===job.digest&&createHash('sha256').update(input.data).digest('hex')===job.digest)
 const source=JSON.parse(input.data)
 need(source.length===job.windows.length&&job.windows.every((w,i)=>w.start===source[i].start&&w.end===source[i].end))
 const segments=gpuSegments(job,provider)
 const {hosted}=await import('../../pipeline.mjs')
 need(hosted)
 const client=S.getClient(),transport=client.getTransport()
 const receipts=join(dirname(file),'telemetry')
 mkdirSync(receipts,{recursive:true,mode:0o700})
 const key=client.getDsn().publicKey
 for(const group of segments){
  const root=group[0]
  const header={sent_at:new Date().toISOString(),sdk:{name:'sentry.javascript.node',version:S.SDK_VERSION},
    trace:{trace_id:root.trace_id,public_key:key,transaction:root.name,sampled:'true',sample_rate:'1'}}
  for(let i=0;i<group.length;i+=75){
   const items=group.slice(i,i+75)
   // After any interruption, never blindly retransmit a batch. Reconcile
   // ambiguous sends with the project before retrying them.
   const batch=join(receipts,root.trace_id+'-'+i)
   const fingerprint=createHash('sha256').update(JSON.stringify(items)).digest('hex')
   if(existsSync(batch+'.sent')){
    need(readFileSync(batch+'.sent','utf8')===fingerprint)
    continue
   }
   writeFileSync(batch+'.pending',fingerprint,{flag:'wx',mode:0o600})
   const r=await transport.send([header,[[{type:'span',item_count:items.length,content_type:'application/vnd.sentry.items.span.v2+json'},{version:2,items}]]])
   need(r?.statusCode>=200&&r.statusCode<300)
   renameSync(batch+'.pending',batch+'.sent')
  }
  console.log(root.trace_id,group.length,'spans accepted')
 }
 need(await S.flush(12000))
}
