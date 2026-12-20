// Only an operator can select media for a private GPU experiment.
// Keep project keys and the original uploads outside the notebook.
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {flush} from '@sentry/node'
import {importProject} from '../../pipeline.mjs'
import {save} from '../../story-tools.mjs'

const args=process.argv.slice(2)
const reference=args[0]==='--match'?args.splice(0,2)[1]:null
if(reference&&!/^\.local\/[a-z0-9-]+$/.test(reference))throw Error('Choose a private comparison folder.')
const [dest,...paths]=args
if(!/^\.local\/[a-z0-9-]+$/.test(dest)||!paths.length||paths.length>8||fs.existsSync(dest))throw Error('Choose a fresh private folder and one to eight MP4 clips.')
fs.mkdirSync(dest,{mode:0o700})
const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')
try{
 for(const [i,path] of paths.entries()){
  const t=performance.now()
  const req=fs.createReadStream(path)
  req.headers={}
  const {id,trace}=await importProject(req,true)
  const folder=dest+'/'+i
  fs.mkdirSync(folder,{mode:0o700})
  const film='.local/'+id+'/film.mp4'
  for(const name of ['film.mp4','source.json'])fs.linkSync('.local/'+id+'/'+name,folder+'/'+name)
  const seconds=(performance.now()-t)/1000
  const input={id,trace,digest:hash(path),normalized:hash(film),seconds}
  if(reference){
   const src=reference+'/'+i
   const baseline=JSON.parse(fs.readFileSync(src+'/input.json'))
   if(baseline.digest!==input.digest||baseline.normalized!==hash(src+'/film.mp4')||
      hash(src+'/source.json')!==hash(folder+'/source.json'))throw Error('Comparison inputs must match')
   if(input.normalized!==baseline.normalized){
    // H.264 output can vary across imports. Preserve the fresh import but
    // present identical decoded pixels and audio on each scored comparison.
    fs.copyFileSync(film,folder+'/new-encode.mp4')
    fs.copyFileSync(src+'/film.mp4',film)
    input.repeatedImportNormalized=input.normalized
    input.normalized=baseline.normalized
    input.reuseNormalizedForComparison=true
   }
  }
  save(folder+'/input.json',input)
  console.log('Prepared',i,fs.statSync(film).size,'bytes in',seconds.toFixed(1),'seconds.')
 }
}finally{await flush(10000)}
