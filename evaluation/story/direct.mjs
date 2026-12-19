import {flush} from '@sentry/node'
import '../../pipeline.mjs'
import {read,save,survey} from '../../story-tools.mjs'
import {direct} from '../../story.mjs'
const [folder,version='v1']=process.argv.slice(2)
const dir='.local/'+read(folder+'/upload.json').id
try{
 const shots=await survey(dir)
 save(folder+'/survey-'+version+'.json',shots)
 const result=await direct(dir,shots,{onEvent:(event,partial)=>{
  save(folder+'/plan-'+version+'.json',partial)
  console.log(event.index,event.steps.join(','),event.line||event.reason)
 }})
 console.log('Director',result.trace)
}finally{await flush(10000)}
