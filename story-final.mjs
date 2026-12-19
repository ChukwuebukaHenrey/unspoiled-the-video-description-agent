import {read,save,trace,tool} from './story-tools.mjs'
import {reconcileScene} from './story-continuity.mjs'

export async function finalizeStory(dir,survey,drafts,review){
 return trace('Action continuity',async root=>{
  const result=tool('check_sequence',()=>reconcileScene(survey,drafts,review,read(dir+'/source.json')))
  for(const c of result.changes)tool('check_continuity_rules',()=>{},{
   'story.shot':c.index,'story.rule':c.rule,'story.decision':result.events[c.index].decision})
  result.trace=root.spanContext().traceId
  result.review=review.trace
  root.setAttributes({'story.reconsidered':result.changes.length,'story.proposed':result.events.filter(e=>e.line).length})
  save(dir+'/suggestions.json',result)
  return result
 })
}
