// Private end-to-end evaluation only. No editorial text or approval is accepted.
import fs from 'node:fs'
import {flush} from '@sentry/node'
import {hosted} from '../../pipeline.mjs'
import {read,save,withRun} from '../../story-tools.mjs'
import {auditionAgent} from '../../story-render.mjs'
import {checkBatch,acceptResult} from './results.mjs'
const sources={
 '69bc169276c6d64e39ae8ec47088d35dee16405e220bae3915cb63a9facf0c79':
  ['Elephants Dream (2006) © Blender Foundation / Netherlands Media Art Institute / www.elephantsdream.org | https://archive.org/details/ElephantsDream','2.5'],
 '10b05a9d4c8e117e5dcb10295e1c054ac9dfda86bd952a1c134866cb9b030ce2':
  ['Caminandes 3 – Llamigos (2016) © Blender Foundation | https://archive.org/details/CaminandesLlamigos','4.0'],
 'c655e5b37a27f996019e22235ee4f40c8bb4354d49cabb291ff6d859fd166602':
  ['Sprite Fright (2021) © Blender Foundation / Blender Studio | https://studio.blender.org/films/sprite-fright/ | https://archive.org/details/sprite-fright-2021','4.0']
}
const folder=process.argv[2]
if(!/^\.local\/[a-z0-9-]+$/.test(folder)||!hosted)throw Error('Use a private job directory and a configured Sentry project.')
const report=read(folder+'/unspoiled-results.json')
const inputs=report.jobs.map((_,index)=>read(folder+'/'+index+'/input.json'))
for(const input of inputs)if(!/^[a-f0-9]{32}$/.test(input.id)||!Object.hasOwn(sources,input.digest))throw Error('Unregistered clip.')
const results=checkBatch(report,inputs.map(input=>'.local/'+input.id))
try{
 for(const result of results){
  const {job,dir}=result
  const dest=folder+'/'+job.index
  const info=inputs[job.index]
  if(info.run&&info.run!==job.run)throw Error('Use a fresh project per attempt.')
  if(!info.forwarded){
   if(!await acceptResult(result))throw Error('Sentry delivery incomplete')
   save(dest+'/input.json',{...info,run:job.run,forwarded:true})
  }
  console.log('Verified',job.index,job.seconds.toFixed(1),'seconds of GPU analysis,',job.spans.length,'spans')
  if(fs.existsSync(dest+'/mix.json'))continue
  const [name,version]=sources[info.digest]
  const credit=name+' | CC BY '+version+' | https://creativecommons.org/licenses/by/'+version+'/ | Trimmed, resized, automatically described and mixed by Unspoiled.'
  const start=performance.now()
  const mix=await withRun(job.run,()=>auditionAgent(dir,dest+'/agent',credit))
  save(dest+'/mix.json',{...mix,renderSeconds:(performance.now()-start)/1000})
  console.log('Mix',mix.trace,mix.cues.map(c=>c.line),mix.skipped.length,'skipped')
 }
}finally{await flush(10000)}
