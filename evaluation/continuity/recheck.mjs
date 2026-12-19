import {flush} from '@sentry/node'
import '../../pipeline.mjs'
import {read,save,withRun} from '../../story-tools.mjs'
import {inspectDisputes} from '../../story-contact.mjs'
try{
 for(const dest of process.argv.slice(2)){
  const {id,run}=read(dest+'/input.json')
  const result=await withRun(run,()=>inspectDisputes('.local/'+id,read(dest+'/observed.json'),read(dest+'/contacts.json'),{
   onEvent:(record,partial)=>{
    save(dest+'/recheck.json',partial)
    console.log(dest,record.index,record.initialIssue,record.views.map(v=>v.facts))
   }
  }))
  save(dest+'/recheck.json',result)
 }
}finally{await flush(10000)}
