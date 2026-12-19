// Replay only the failed model requests from verified motion records.
// This process never modifies an agent suggestion, audio track or timing.
import {flush} from '@sentry/node'
import '../../pipeline.mjs'
import {read,save,engine,trace,withRun,tool} from '../../story-tools.mjs'
import {motionFacts,movementTask,resolvePoses} from '../../story-movement.mjs'
import {faithfulLine,actionRequest} from '../../story-actions.mjs'
const dir=process.argv[2]
const {id,run}=read(dir+'/input.json')
const ask=engine('.local/'+id)
const source=read('.local/'+id+'/source.json')
const events=read(dir+'/review.json').events
const {records}=read(dir+'/recheck.json')
try{
 const result=await withRun(run,()=>trace('Investigate rejected narration',async root=>{
  const rejected=[]
  for(const e of events){
   if(!e.motion?.verified||e.lead||e.bounded)continue
   const task=movementTask(e,events[e.index-1],records.find(r=>r.index===e.index))
   const facts=motionFacts(task,e.motion.views)||resolvePoses(task,e.motion.views,e.motion.focus?.views)
   if(!facts)throw Error('Cannot reproduce evidence')
   await tool('check_rejected_narration',async span=>{
    for(const role of ['review','primary']){
     const text=await ask(actionRequest(facts,role==='primary'),role)
     rejected.push({role,text,valid:faithfulLine(text,facts,source,e.seen)})
    }
    span.setAttributes({'story.rejected':rejected.filter(r=>!r.valid).length})
   })
  }
  return {trace:root.spanContext().traceId,rejected}
 }))
 save(dir+'/diagnose.json',result)
 console.log(result)
}finally{await flush(10000)}
