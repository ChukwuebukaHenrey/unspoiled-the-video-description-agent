import * as S from '@sentry/node'
import '../../pipeline.mjs'
import {read,save} from '../../story-tools.mjs'
import {makeTrack} from '../../story-render.mjs'
import {modes} from '../../story-timing.mjs'
for(const film of ['fire','phone']){
 const path='.local/story/'+film
 const dir='.local/'+read(path+'/upload.json').id
 for(const version of ['v1','v2']){
  const {events}=read(path+'/plan-'+version+'.json')
  // Counterfactual placement only. Nothing here is published as a track.
  const drafts=events.filter(e=>e.decision==='PROPOSE').map(e=>({...e,approved:true}))
  for(const mode of modes){
   const result=await makeTrack(dir,drafts,{mode,origin:'dry_run'})
   save(path+'/dry-'+version+'-'+mode+'.json',result)
   console.log(film,version,mode,drafts.length,result.cues.length,result.extra)
  }
 }
}
await S.flush(8000)
