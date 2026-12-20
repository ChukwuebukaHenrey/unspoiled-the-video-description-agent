// Exercise the real ZIP import handler, using an existing single-clip
// artifact. A separate working directory prevents duplicate span delivery.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {Readable} from 'node:stream'
import {randomBytes} from 'node:crypto'
import {setTimeout as sleep} from 'node:timers/promises'
import {resolve} from 'node:path'

if(process.env.SENTRY_DSN)throw Error('This check runs offline without hosted telemetry.')
const root=process.cwd()
const fixture=resolve('.local/gpu-short')
const work=fs.mkdtempSync(resolve('.local/recovery-test-'))
const id=randomBytes(16).toString('hex')
try{
 process.chdir(work)
 fs.symlinkSync(resolve(root,'evaluation'),'evaluation','dir')
 const {handleStory}=await import('../../story-http.mjs')
 const {read,save}=await import('../../story-tools.mjs')
 const folder='.local/'+id
 fs.mkdirSync(folder,{mode:0o700})
 for(const f of ['film.mp4','source.json'])fs.copyFileSync(fixture+'/0/'+f,folder+'/'+f)
 const {run,artifact}=read(fixture+'/receipt.json')
 fs.copyFileSync(fixture+'/receipt.json',folder+'/receipt.json')
 save(folder+'/story.json',{stage:'gpu_result',compute:'kaggle',receipt:{run,artifact},traces:[]})
 const request=async(method,body)=>{
  const data=Readable.from(body?[body]:[])
  data.url='/stories/'+id+(body?'/result':'')
  data.method=method
  data.headers={'content-type':'application/zip','content-length':String(body?.length||0)}
  return handleStory(data,{},(_,status,out)=>({status,out}))
 }
 const raw=fs.readFileSync(fixture+'/archive.zip')
 const tampered=Buffer.from(raw)
 tampered[12]^=1
 assert.equal((await request('POST',tampered)).status,422)
 assert.equal((await request('GET')).out.stage,'gpu_result')
 assert.equal((await request('POST',raw)).status,202)
 let result
 for(let i=0;i<70;i++){
  await sleep(20)
  result=(await request('GET')).out
  if(result.stage==='ready')break
 }
 assert.equal(result.stage,'ready')
 assert.equal(result.events.length,2)
 assert.equal(result.traceDelivery,'local')
 assert.equal(result.traces.length,6)
 assert.equal(result.events.some(e=>e.approved),false)
 assert.equal((await request('POST',raw)).status,409)
 assert.equal((await request('DELETE')).status,200)
 assert.equal((await request('GET')).status,404)
 assert(!fs.existsSync(folder))
 console.log('Rejected a changed archive, accepted the original, verified two unchecked shots and deleted the test project.')
}finally{
 process.chdir(root)
 fs.rmSync(work,{recursive:true,force:true})
}
