import {flush} from '@sentry/node'
import '../../pipeline.mjs'
import {read,save,withRun} from '../../story-tools.mjs'
import {reviewStory} from '../../story-review.mjs'
import {finalizeStory} from '../../story-final.mjs'
try{
 for(const dest of process.argv.slice(2)){
  const {id,run}=read(dest+'/input.json')
  const dir='.local/'+id
  const observed=read(dest+'/observed.json')
  const drafts=read(dest+'/drafts.json')
  const contacts=read(dest+'/recheck.json')
  if(contacts.records.length!==read(dest+'/contacts.json').records.length||
   drafts.events.length!==observed.shots.length)throw Error('Trial still running')
  await withRun(run,async()=>{
   const review=await reviewStory(dir,observed,drafts,{contacts,onEvent:(event,partial)=>{
    console.log(dest,event.index,event.reason,event.line||'-')
    save(dest+'/review.json',partial)
   }})
   save(dest+'/review.json',review)
   const result=await finalizeStory(dir,observed,drafts,review)
   save(dest+'/final.json',result)
   console.log('Final',result.trace,result.events.map(e=>e.line||e.reason))
  })
 }
}finally{await flush(10000)}
