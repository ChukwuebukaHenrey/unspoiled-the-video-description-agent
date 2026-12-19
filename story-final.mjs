import {read,save,trace,tool} from './story-tools.mjs'
import {reconcileScene} from './story-continuity.mjs'
import {buildVisualMemory} from './story-memory.mjs'

export async function finalizeStory(dir,survey,drafts,review){
 return trace('Action continuity',async root=>{
  const result=tool('check_sequence',()=>reconcileScene(survey,drafts,review,read(dir+'/source.json')))
  result.memory=tool('build_visual_memory',()=>buildVisualMemory(result.events,read(dir+'/source.json')))
  root.setAttributes({'story.memory_events':result.memory.timeline.length,'story.memory_warnings':result.memory.flags.length})
  for(const c of result.changes)tool('check_continuity_rules',()=>{},{
   'story.shot':c.index,'story.rule':c.rule,'story.decision':result.events[c.index].decision})
  result.trace=root.spanContext().traceId
  result.review=review.trace
  root.setAttributes({'story.reconsidered':result.changes.length,'story.proposed':result.events.filter(e=>e.line).length})
  save(dir+'/suggestions.json',result)
  return result
 })
}
