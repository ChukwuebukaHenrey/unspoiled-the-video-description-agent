import {holdout} from './holdout.mjs'
// No telemetry or model service credentials required.
import {review} from '../review.mjs'
import {cases} from './cases.mjs'
import {cues,check} from '../policy.mjs'
import {promisify} from 'node:util'
import {execFile} from 'node:child_process'
import fs from 'node:fs'
const run=promisify(execFile)
const out=process.argv[2]||'.local/results.jsonl'
fs.writeFileSync(out,'',{flag:'wx'})
for(const [id,line,expected] of (process.argv.includes('--holdout')?holdout:cases)){
 const cue=cues.find(c=>c.id===id)
 const calls=[]
 const response=await review(cue,line,async(stage,fn)=>{
  const r=await fn()
  calls.push({stage,output:r.text,tokens:[r.usage.prompt_tokens,r.usage.completion_tokens],cached:!!r.cached})
  return r
 })
 const {suggestion}=response
 if(suggestion){
  const file='.local/test-'+id+'.wav'
  const {stdout}=await run('python',['voice.py',file,suggestion],{env:{PATH:process.env.PATH,PYTHONPATH:'.deps'}})
  fs.unlinkSync(file)
  response.seconds=Number(stdout)
  response.checks=check(cue,suggestion,response.seconds)
 }
 fs.appendFileSync(out,JSON.stringify({id,line,expected,...response,calls})+'\n')
 console.log(id,expected,response.status,suggestion,response.seconds)
}
