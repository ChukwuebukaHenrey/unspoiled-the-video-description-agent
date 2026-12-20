// Compare different selection timings on a licensed source only. These shadow
// observations do not alter user-facing descriptions or the Kaggle baseline.
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import * as S from '@sentry/node'
import {hosted} from '../../pipeline.mjs'
import {createProgressiveAgent} from '../../progressive-agent.mjs'
import {inferLocal,validSpeech} from '../../progressive.mjs'
import {probeMedia,prepareWindow,fitSpeech} from '../../progressive-media.mjs'
import {summarize,selectAdaptive} from './continuity-sampling.mjs'

const path='.local/transfer/sintel.mp4'
if(createHash('sha256').update(readFileSync(path)).digest('hex')!=='24820089e5882c604eec07d6a2382ab28d28a951909aea29b0ab63fb63d80299')throw Error('Unexpected source')
const frames=summarize(readFileSync('.local/progressive-gpu/continuity-gray.bin'))
const media=await probeMedia(path)
const signal=new AbortController().signal
const tool=(name,fn)=>S.startSpan({op:'gen_ai.execute_tool',name:'execute_tool '+name,attributes:{
 'gen_ai.operation.name':'execute_tool','gen_ai.tool.name':name}},fn)
const agent=createProgressiveAgent({signal,infer:inferLocal,review:inferLocal,tool})
function read(at){
 const image=execFileSync('ffmpeg',['-v','error','-nostdin','-ss',String(at),'-threads','2','-i',path,'-an',
  '-frames:v','1','-vf','scale=448:448:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=fast_bilinear',
  '-pix_fmt','yuvj420p','-threads','1','-c:v','mjpeg','-q:v','4','-f','image2pipe','pipe:1'])
 if(!image.length)throw Error('Missing observation')
 return {at,image:image.toString('base64')}
}
console.log(JSON.stringify({hosted,experiment:'shadow'}))
for(const start of [112,120,128]){
 await S.startNewTrace(()=>S.startSpan({op:'gen_ai.invoke_agent',name:'invoke_agent Shadow sampling',attributes:{
  'gen_ai.agent.name':'Shadow sampling','gen_ai.operation.name':'invoke_agent','progressive.start':start,
  'progressive.compute':'workspace','progressive.shadow':true}},async span=>{
  const began=performance.now()
  const {times,observedThrough,cut}=selectAdaptive(frames,start)
  if(times.some(n=>n>observedThrough)||observedThrough>=start+8||times.length<2)throw Error('Bad selection')
  const window=await tool('sample_movie',async()=>({
    ...await prepareWindow(path,{start,end:start+8,media,signal}),frames:times.map(read)
  }))
  const result=await agent.processChunk({frames:window.frames,cut})
  let spoken
  for(const event of result.events){
   const safe={...event,at:Math.max(event.at,observedThrough)}
   const line=await tool('fit_speech',()=>fitSpeech({...safe,gaps:window.gaps,signal}))
   if(validSpeech(line,safe,window))spoken={start:line.start,end:line.end,text:line.text}
  }
  span.setAttributes({'progressive.frames':times.length,'progressive.reason':result.reason,'progressive.reviewed':result.reviewed,
   'progressive.delivered':!!spoken,'progressive.observe_until':observedThrough})
  if(result.reason==='unavailable')span.setStatus({code:2,message:'internal_error'})
  console.log(JSON.stringify({trace:span.spanContext().traceId,start,times,observedThrough,result,spoken,seconds:(performance.now()-began)/1000}))
 }))
 await S.flush(5000)
}
