// Receives only the three input columns from the original probe, never its key.
import {decide as controller} from '../agent/original.mjs'
import {agentReview} from '../../pipeline.mjs'
import {cues} from '../../policy.mjs'
import {flush} from '@sentry/node'
import fs from 'node:fs'

const [modelName,path]=process.argv.slice(2)
const inputs=JSON.parse(fs.readFileSync(0,'utf8'))
const runs=[]
for(const [i,[scene,line,seconds]] of inputs.entries()){
 const cue=cues.find(c=>c.id==='V'+scene)
 const calls=[]
 const start=performance.now()
 let decision
 try{
  decision=await agentReview(cue,line,seconds,{controller,port:18742,modelName,source:i?'benchmark':'warmup',onCall:c=>calls.push(c)})
 }catch(e){
  decision={proposed:'HOLD',action:'HOLD',steps:[],error:e.message}
 }
 const row={case:i,...decision,seconds:Math.round(performance.now()-start)/1000,calls}
 runs.push(row)
 fs.writeFileSync(path,JSON.stringify(runs,null,2))
 console.log(i,decision.steps.join(' > '),decision.proposed,decision.action,row.seconds,decision.error||'')
 if(!i&&decision.error){process.exitCode=1;break}
}
await flush(8000)
