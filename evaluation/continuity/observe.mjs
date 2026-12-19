// Use only the original MP4 supplied on stdin/path. Always import into a
// new private project so previous drafts, cached images and edited cues
// cannot enter a fresh run.
import fs from 'node:fs'
import {createHash,randomUUID} from 'node:crypto'
import {flush} from '@sentry/node'
import {importProject} from '../../pipeline.mjs'
import {save,survey,withRun} from '../../story-tools.mjs'

const [path,dest]=process.argv.slice(2)
if(!/^\.local\/continuity\/(?:[a-z0-9-]+|delivery\/d)$/.test(dest)||fs.existsSync(dest))throw Error('Choose a fresh directory')
fs.mkdirSync(dest,{recursive:true,mode:0o700})
const run=randomUUID()
try{
 const request=fs.createReadStream(path)
 request.headers={}
 const digest=createHash('sha256').update(fs.readFileSync(path)).digest('hex')
 const input=await importProject(request,true)
 save(dest+'/input.json',{...input,run,digest})
 const data=await withRun(run,()=>survey('.local/'+input.id,{progress:(_,i,n)=>console.log(dest,i+1,n)}))
 save(dest+'/observed.json',data)
 console.log('Observed',data.shots.length,'segments',data.trace)
}finally{await flush(10000)}
