// Independent CPU-only evaluation of the shared, opt-in sampler.
// Build a tiny stream once from the original 24 fps Sintel file. Example command
// ffmpeg -n -threads 3 -i .local/transfer/sintel.mp4 -map 0:v:0 -an -vf 'scale=32:14:flags=fast_bilinear,format=gray' -threads 1 -f rawvideo .local/progressive-gpu/continuity-gray.bin
// node evaluation/progressive/continuity-sampling.mjs .local/progressive-gpu/continuity-gray.bin
import {readFileSync} from 'node:fs'
import {sintel} from './continuity-labels.mjs'

import {summarize,selectAdaptive,selectShot} from '../../shot-sampler.mjs'
export {summarize,selectAdaptive,selectShot}

const pixels=32*14
const delta=(a,b)=>a.reduce((d,p,i)=>d+Math.abs(p-b[i]),0)/pixels

// Separate experiment, never part of selectAdaptive. Thresholds chosen on
// the first two sets. A low mean or large relative jump can also reject
// real motion, so count the additional silences as well as the edits.
export function veto(raw,times){
  if(times.length<2)return 'abstained'
  const frame=n=>raw.subarray(n*pixels,(n+1)*pixels)
  const mean=row=>row.reduce((sum,pixel)=>sum+pixel,0)/pixels
  if(times.some(at=>mean(frame(at*24))<5))return 'dark'
  let previous=frame(times[0]*24)
  for(let n=times[0]*24+1;n<=times.at(-1)*24;n++){
    const current=frame(n)
    if(delta(current,previous)>0.2*(mean(current)+mean(previous)+16))return 'jump'
    previous=current
  }
  return null
}

// Manual 1 Hz contact sheets from t−3 to t+5. Entries give the start of
// each new view, including reverse angles and fades. They never drive picks.
const references=[
  // At 1 Hz the turn at 53 appeared to be an edit. Frame-by-frame review
  // (52.5 through 53.125) confirmed one continuous moving shot.
  [16,[]],[32,[32]],[48,[46,48,49]],[96,[]],[112,[110,116]],
  [120,[119,121,124]],[128,[127,131]],[200,[198,204,205]],
  [400,[]],[440,[443,445]],[464,[463,467]],[560,[558,559,560,561,562]],
  [688,[688]],[704,[]],[720,[]],[792,[]]
]
const additional=[
  [24,[]],[72,[70,75]],[152,[151,156]],[168,[]],[192,[190,192,195,197]],
  [280,[279,284]],[296,[298]],[344,[343]],[392,[393,394,397]],[504,[503,506,509]],
  [576,[577]],[656,[655,660]],[672,[672,674,676]],[728,[]]
]
const heldOut=[
  [8,[]],[56,[54,55,56,58,59,60,61]],[64,[63,65,66,69]],[88,[86,89]],
  [136,[135,139,141]],[184,[182,185,187]],[224,[225]],[304,[303,304,309]],
  [328,[327,329,331,333]],[384,[386]],[416,[416,420]],[456,[455,457,459,461]],
  [488,[488,491]],[520,[524]],[592,[590,594,596]],[608,[607,610,612]],[712,[711]],[736,[]]
]
const crosses=(times,changes)=>changes.some(at=>times[0]<at&&times.at(-1)>=at)
export function compare(frames,delay,reference=references,raw=null){
  const picks=sintel.map(({start})=>delay==='adaptive'?selectAdaptive(frames,start):selectShot(frames,start+delay))
  const sample=reference.map(([start,changes])=>{
    const times=picks[start/8].times
    return {start,times,before:crosses([start,start+2,start+4],changes),after:crosses(times,changes),
      veto:raw?veto(raw,times):null}
  })
  return {delay,minimumAvailableSpeech:delay==='adaptive'?3:8-delay,
    earlyExit:picks.filter((p,i)=>p.observedThrough===8*i+2).length,
    fullMovieCandidates:picks.filter(p=>p.times.length).length,
    fullMovieImages:picks.reduce((n,p)=>n+p.times.length,0),
    sampleCount:sample.length,beforeCrossing:sample.filter(s=>s.before).length,
    afterCrossing:sample.filter(s=>s.after).length,
    remainingCrossings:sample.filter(s=>s.after&&!s.veto).length,
    vetoed:sample.filter(s=>s.times.length&&s.veto).length,
    skipped:sample.filter(s=>!s.times.length).length,sample}
}
if(import.meta.main){
  const path=process.argv[2]
  if(!path)throw Error('Pass the path to the 32×14, 24 fps Sintel luminance stream')
  const raw=readFileSync(path)
  if(raw.length!==888*24*pixels)throw Error('Expected 888 seconds of 24 fps source')
  const decoded=performance.now()
  const frames=summarize(raw)
  const results=Object.fromEntries(Object.entries({initial:references,additional,heldOut})
    .map(([name,set])=>[name,[4,5,'adaptive'].map(delay=>compare(frames,delay,set,raw))]))
  console.log(JSON.stringify({evaluateSeconds:(performance.now()-decoded)/1000,results},null,2))
}
