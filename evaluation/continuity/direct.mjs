import {flush} from '@sentry/node'
import '../../pipeline.mjs'
import {read,save,withRun} from '../../story-tools.mjs'
import {direct} from '../../story.mjs'
const dest=process.argv[2]
const {id,run}=read(dest+'/input.json')
const observation=read(dest+'/observed.json')
try{
 const drafts=await withRun(run,()=>direct('.local/'+id,observation,{onEvent:(e,partial)=>{
  save(dest+'/drafts.json',partial)
  console.log(dest,e.index,e.steps.join(','),e.line||e.reason)
 }}))
 save(dest+'/drafts.json',drafts)
 console.log(drafts.trace)
}finally{await flush(10000)}
