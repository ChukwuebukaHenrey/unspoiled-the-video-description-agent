import {flush} from '@sentry/node'
import '../../pipeline.mjs'
import {read,save} from '../../story-tools.mjs'
import {finalizeStory} from '../../story-final.mjs'
import {makeTrack} from '../../story-render.mjs'
import {modes} from '../../story-timing.mjs'
for(const film of ['fire','phone']){
 const path='.local/story/'+film
 const dir='.local/'+read(path+'/upload.json').id
 const survey=read(path+'/survey-v2.json'),drafts=read(path+'/plan-v2.json'),review=read(path+'/checked.json')
 if(survey.shots.length!==review.events.length)throw Error('Incomplete review')
 const final=await finalizeStory(dir,survey,drafts,review)
 save(path+'/final.json',final)
 console.log(film,final.trace,final.changes)
 for(const [version,list] of [['v2',drafts.events],['final',final.events]]){
  // Trial placement only. No unapproved script is exported.
  const events=list.filter(e=>e.decision==='PROPOSE').map(e=>({...e,approved:true}))
  for(const mode of modes){
   const plan=await makeTrack(dir,events,{mode,origin:'dry_run'})
   save(path+'/dry-'+version+'-'+mode+'.json',plan)
   console.log(version,mode,events.length,plan.cues.length,plan.extra)
  }
 }
}
await flush(8000)
