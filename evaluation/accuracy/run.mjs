import {fresh} from './fresh.mjs'
import {stress} from './stress.mjs'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {cases} from '../cases.mjs'
import {holdout} from '../holdout.mjs'
import {pairs} from './film.mjs'
import {cached,verdict,hasChange} from '../../review.mjs'
import {frames,observe,compare,endpoints,grounded} from '../../visual.mjs'
import {simple,eligible,wide} from '../../context-review.mjs'
import {cues} from '../../policy.mjs'
import {setTimeout as wait} from 'node:timers/promises'
const output=process.argv[2]
fs.writeFileSync(output,'',{flag:'wx'})
const list=process.argv.includes('--fresh')?fresh:process.argv.includes('--stress')?stress:process.argv.includes('--train')?pairs.flatMap((set,i)=>set.flatMap(pair=>pair.map((line,k)=>['T'+i,line,k===0]))):[...cases,...holdout]
const precomputed=process.argv.includes('--prefetch')
async function inference(id,name,fn){
 if(!precomputed || name==='observe'&&id[0]==='V')return fn()
 const path='.local/'+id+name+'.json'
 for(let n=0;n<900;n++){
  if(fs.existsSync(path))return JSON.parse(fs.readFileSync(path))
  await wait(1000)
 }
 throw Error('No precomputed observation: '+id)
}
for(const [id,line,accurate] of list){
 const project='train-benchmark'
 const c=id.startsWith('V')?cues.find(c=>c.id===id):{project,id:'C'+id.slice(1)}
 if(c.project){
  fs.mkdirSync('.local/'+project,{recursive:true})
  for(let j=0;j<3;j++)fs.copyFileSync('evaluation/accuracy/frames/'+id.slice(1)+'-'+j+'.jpg','.local/'+project+'/'+c.id+'-'+j+'.jpg')
 }
 const images=frames(c)
 const digest=createHash('sha256').update(JSON.stringify(images)).digest('hex')
 const notes=await cached(c,'observe',images,()=>inference(id,'observe',()=>observe(c)))
 let baseline='uncertain',first=null
 if(notes.stop==='stop'&&/^FIRST:.+/mi.test(notes.text)&&/^LAST:.+/mi.test(notes.text)){
  endpoints(notes.text)
  first=await cached(c,'compare',[notes.text,line],()=>compare(notes.text,line))
  baseline=verdict(first.text)
 }
 let broad=null,second=null
 if(baseline!=='supported'&&simple(line)&&first){
  broad=await cached(c,'wide',[wide.toString(),images],()=>inference(id,'wide',()=>wide(c)))
  if(broad.stop==='stop'){
   second=await cached(c,'compare',[broad.text,line],()=>compare(broad.text,line))
  }
 }
 const trial=second&&verdict(second.text)==='supported'?'supported':baseline
 let confirmation=null
 if(baseline==='supported'&&!hasChange(notes.text)&&!eligible(line)){
  confirmation=await cached(c,'ground',[endpoints(notes.text),line],()=>grounded(notes.text,line))
 }
 const candidate=confirmation&&verdict(confirmation.text)!=='supported'?'uncertain':eligible(line)&&second&&verdict(second.text)==='supported'?'supported':baseline
 const result={id,line,accurate,baseline,candidate,digest,notes,first,broad,second,trial,confirmation}
 fs.appendFileSync(output,JSON.stringify(result)+'\n')
 console.log(id,accurate,baseline,candidate,line.slice(0,44))
}
