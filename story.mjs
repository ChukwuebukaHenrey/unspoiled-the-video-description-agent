import {engine,ordered,save,read,trace,tool} from './story-tools.mjs'
import {directScene} from './story-agent.mjs'
export async function direct(dir,survey,{progress=()=>{},stop=()=>false,onEvent=()=>{}}={}){
 const source=read(dir+'/source.json')
 return trace('Audio description director',async root=>{
  const result={trace:root.spanContext().traceId,survey:survey.trace,events:[]}
  const ask=engine(dir,stop)
  result.events=await directScene({survey,source,ask,invoke:tool,progress,stop,images:frames=>ordered(dir,frames),
   onEvent:(event,events)=>{result.events=events;onEvent(event,result)}})
  root.setAttributes({'story.proposed':result.events.filter(e=>e.decision==='PROPOSE').length,
   'story.deferred':result.events.filter(e=>e.decision==='HOLD').length,
   'story.silent':result.events.filter(e=>e.decision==='QUIET').length})
  save(dir+'/proposals.json',result)
  return result
 })
}
