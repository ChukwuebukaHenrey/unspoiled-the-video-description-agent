// Naive control for the paired test. Assume the action is always visually valid.
// Only the existing deterministic policy can change KEEP. Never used for approval.
import fs from 'node:fs'
import {cues,check} from '../../policy.mjs'
const inputs=JSON.parse(fs.readFileSync(0,'utf8'))
const result=inputs.map(([scene,line,seconds])=>{
 const cue=cues.find(c=>c.id==='V'+scene)
 const checks=check(cue,line,seconds)
 if(!checks.identity)return 'REDACT'
 if(!checks.timing||!checks.dialogue)return 'SHORTEN'
 return checks.sentence?'KEEP':'HOLD'
})
console.log(JSON.stringify(result))
