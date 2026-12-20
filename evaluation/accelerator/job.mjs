// Runs inside the private notebook. No credentials or network telemetry.
import fs from 'node:fs'
import {randomUUID,createHash} from 'node:crypto'
import * as S from '@sentry/node'
import pkg from '../../package.json' with {type:'json'}
import {withRun,save} from '../../story-tools.mjs'
import {analyzeStory} from '../../story-analysis.mjs'

const [input,out]=process.argv.slice(2)
const count=fs.readdirSync(input).length
if(!count||count>8||fs.existsSync(out))throw Error('Invalid job')
let spans=[]
S.init({dsn:'https://local@example.invalid/1',environment:'unspoiled-dev',
 release:'unspoiled@'+pkg.version,tracesSampleRate:1,defaultIntegrations:false,sendDefaultPii:false,
 dataCollection:{genAI:{inputs:false,outputs:false}},transport:()=>({
  async send([,items]){
   for(const [header,body] of items)if(header.type==='span'&&body.version===2)spans.push(...body.items)
   return {statusCode:200}
  },async flush(){return true}
 })})
const jobs=[]
for(let index=0;index<count;index++){
 const dir=input+'/'+index,run=randomUUID()
 const hash=name=>createHash('sha256').update(fs.readFileSync(dir+'/'+name)).digest('hex')
 const digest=hash('film.mp4'),policy=hash('source.json')
 spans=[]
 const start=performance.now()
 const data=await withRun(run,()=>analyzeStory(dir,{progress:(step,current,total)=>console.log('Analysis',index,step,current,total)}))
 const seconds=(performance.now()-start)/1000
 if(!await S.flush(15000)||!data.traces.every(id=>spans.some(item=>item.trace_id===id&&item.is_segment)))
  throw Error('Incomplete story traces')
 jobs.push({index,run,digest,policy,seconds,...data,spans})
 console.log('Analysis complete',index,seconds.toFixed(1),spans.length)
}
save(out,{protocol:'unspoiled-story-1',jobs})
