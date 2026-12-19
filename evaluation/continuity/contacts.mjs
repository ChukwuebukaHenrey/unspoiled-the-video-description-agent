import {flush} from '@sentry/node'
import '../../pipeline.mjs'
import {read,save,python,tool,withRun,trace} from '../../story-tools.mjs'
import {inspectObjects} from '../../story-contact.mjs'
import assert from 'node:assert/strict'
const dest=process.argv[2]
const {id,run}=read(dest+'/input.json')
const dir='.local/'+id
const survey=read(dest+'/observed.json')
try{
 await withRun(run,async()=>{
  const scan=await trace('Detail extraction',async root=>{
   const result=JSON.parse(await tool('prepare_close_views',()=>python('scan_story.py',dir)))
   assert.deepEqual(result.shots.map(s=>s.frames),survey.shots.map(s=>s.frames))
   return {trace:root.spanContext().traceId,frames:result.frames}
  })
  save(dest+'/detail.json',scan)
  const ledger=await inspectObjects(dir,survey,{onEvent:(record,partial)=>{
   console.log('Inspection',record.index,record.kind,record.views.map(v=>v.facts||'missing'))
   save(dest+'/contacts.json',partial)
  }})
  save(dest+'/contacts.json',ledger)
 })
}finally{await flush(10000)}
