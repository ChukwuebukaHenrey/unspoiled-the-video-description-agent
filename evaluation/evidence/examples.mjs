// Render illustrative takes with the real mixer. Do not feed their timings back into the benchmark.
import fs from 'node:fs'
import {evaluate} from '../../pipeline.mjs'
import {cues} from '../../policy.mjs'
import cases from './charade.json' with {type:'json'}
import {flush} from '@sentry/node'

fs.mkdirSync('data/examples',{recursive:true})
for(const n of [1,2,5,6]){
 const [scene,line]=cases[n-1]
 const result=await evaluate(cues.find(c=>c.id==='V'+scene),line,false,'heart')
 if(!Object.values(result.checks).every(Boolean))throw Error('Demo exceeds policy')
 fs.copyFileSync('.local/'+result.trace+'.mp4','data/examples/C'+n+'.mp4')
 console.log('C'+n,result.seconds,'s spoken')
}
await flush(5000)
