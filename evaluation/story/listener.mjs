import fs from 'node:fs'
import * as S from '@sentry/node'
import '../../pipeline.mjs'
import {read,save} from '../../story-tools.mjs'
import {makeTrack} from '../../story-render.mjs'
import {modes} from '../../story-timing.mjs'
const edits=read('evaluation/story/edited.json')
const credits={
 fire:'Sintel (2010), Blender Foundation | https://archive.org/details/Sintel',
 phone:'Elephants Dream (2006), Orange Open Movie Project Studio | https://archive.org/details/ElephantsDream'
}
const folder='data/sample/modes'
fs.mkdirSync(folder,{recursive:true})
const manifest={}
try{
 for(const [film,data] of Object.entries(edits)){
  const path='.local/story/'+film
  const dir='.local/'+read(path+'/upload.json').id
  const input=film==='fire'?'data/sample/original.mp4':dir+'/film.mp4'
  const credit=credits[film]+' | https://creativecommons.org/licenses/by/3.0/ | Trimmed, resized and mixed with edited audio descriptions and optional pauses by Unspoiled.'
  const events=data.map(([seen,priority,line],index)=>({index,seen,priority,line,approved:true}))
  for(const voice of film==='fire'?['heart','michael']:['heart']){
   for(const mode of modes){
    const key=mode+'-'+voice
    const out=(film==='fire'?folder:path)+'/'+key
    const plan=await makeTrack(dir,events,{input,credit,mode,voice,out,origin:'edited_sample'})
    save(path+'/'+key+'.json',plan)
    const holds=plan.cues.filter(c=>c.pause).map(({at,pause,holdAt})=>[(holdAt??at)/24,pause/24])
    if(film==='fire')manifest[key]=holds
    console.log(film,key,plan.trace,plan.duration,plan.cues.map(c=>c.index+(c.pause?'!':'')).join(' '),plan.skipped)
   }
  }
  if(film==='fire')save(folder+'/index.json',manifest)
 }
}finally{await S.flush(8000)}
