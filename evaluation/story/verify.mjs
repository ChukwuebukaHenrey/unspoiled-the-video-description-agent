import {flush} from '@sentry/node'
import '../../pipeline.mjs'
import {read,save} from '../../story-tools.mjs'
import {reviewStory} from '../../story-review.mjs'
for(const film of ['fire','phone']){
 const path='.local/story/'+film
 const dir='.local/'+read(path+'/upload.json').id
 const survey=read(path+'/survey-v2.json'),drafts=read(path+'/plan-v2.json')
 if(survey.shots.length!==drafts.events.length)throw Error('Incomplete director run')
 const plan=await reviewStory(dir,survey,drafts,{onEvent:(event,partial)=>{
  save(path+'/checked.json',partial)
  console.log(film,event.index,event.reason,event.line||'-')
 }})
 console.log(plan.trace)
}
await flush(10000)
