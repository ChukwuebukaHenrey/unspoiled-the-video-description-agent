import fs from 'node:fs'
import {createConnection} from 'node:net'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {randomBytes,randomUUID,createHash} from 'node:crypto'
import {read,save} from './story-tools.mjs'
import {checkBatch,acceptResult,validateEvents} from './evaluation/accelerator/results.mjs'
const run=promisify(execFile)
const base='evaluation/accelerator/'
// Enable only in the owner's private workspace. Never enable this on a
// public demo server, where a stranger could consume the owner's quota.
export const socketPath='.local/kaggle-owner.sock'
export const directAccess=()=>!!(process.env.GH_TOKEN||process.env.GITHUB_TOKEN)
const available=()=>{
 try{
  const file=fs.lstatSync(socketPath)
  return file.isSocket()&&file.uid===process.getuid()&&!(file.mode&0o077)&&Date.now()-file.mtimeMs<30000
 }catch{return false}
}
export const enabled=()=>process.env.UNSPOILED_PRIVATE_GPU==='1'&&(directAccess()||available())
export const maxFilm=11*1024**2
export const maxZip=4500000
const samples='data/sample/gpu/'
const credits={
 telephone:'Elephants Dream (2006) © Blender Foundation / Netherlands Media Art Institute / www.elephantsdream.org | CC BY 2.5 | https://creativecommons.org/licenses/by/2.5/',
 llamigos:'Caminandes 3 – Llamigos (2016) © Blender Foundation | https://archive.org/details/CaminandesLlamigos | CC BY 4.0 | https://creativecommons.org/licenses/by/4.0/',
 holdout:'Sprite Fright (2021) © Blender Foundation / Blender Studio | https://studio.blender.org/films/sprite-fright/ | CC BY 4.0 | https://creativecommons.org/licenses/by/4.0/'
}
export const exampleCredit=name=>Object.hasOwn(credits,name)?credits[name]+' | Trimmed and resized with added audio description and timing changes.':''
export const examples=()=>Object.keys(credits).filter(k=>fs.existsSync(samples+k+'/example.json')&&fs.existsSync(samples+k+'/film.mp4'))
export function openExample(name){
 if(!examples().includes(name))return
 const src=samples+name
 const {source,survey,events,traces,sha256,attempt}=read(src+'/example.json')
 if(createHash('sha256').update(fs.readFileSync(src+'/film.mp4')).digest('hex')!==sha256)throw Error('Sample mismatch')
 validateEvents(source,survey,{events})
 const id=randomBytes(16).toString('hex'),dir='.local/'+id
 fs.mkdirSync(dir,{mode:0o700})
 try{
  fs.linkSync(src+'/film.mp4',dir+'/film.mp4')
  save(dir+'/source.json',source)
  save(dir+'/survey.json',survey)
  save(dir+'/suggestions.json',{events})
  save(dir+'/story.json',{stage:'ready',sample:true,example:name,attempt,traces,compute:'saved'})
  return {id}
 }catch(e){fs.rmSync(dir,{recursive:true,force:true});throw e}
}
export class GPUError extends Error{}
const ensureRunning=stop=>{if(stop())throw Error('Stopped')}
// The web process can only request processing of an existing local project.
// Credentials remain in the operator process. No shell commands, notebook
// code, arbitrary file paths or configuration arrive through this socket.
function requestJob(dir,progress,stop){
 return new Promise((resolve,reject)=>{
  const client=createConnection({path:socketPath,signal:stop.signal})
  const abort=()=>client.destroy()
  stop.signal.addEventListener('abort',abort,{once:true})
  client.setTimeout(3660000,abort)
  client.on('connect',()=>client.write(dir.slice(7)+'\n'))
  let buf=''
  client.on('data',chunk=>{
   buf+=chunk.toString()
   if(buf.length>128)return abort()
   while(buf.includes('\n')){
    const [state,next]=buf.split(/\n(.*)/s)
    buf=next
    if(state==='accepted'){
     try{progress('gpu_collect')}catch{abort()}
    }else if(state==='ready'||state==='archive'){
     resolve(state)
     client.end()
    }else abort()
   }
  })
  client.on('error',abort)
  client.on('close',()=>{
   stop.signal.removeEventListener('abort',abort)
   reject(new GPUError('The private GPU worker stopped. Check the run before retrying.'))
  })
 })
}
export async function dispatchJob(dir,progress,stop){
 const book=dir+'/run.ipynb'
 ensureRunning(stop)
 const args=['-B',base+'build.py',dir,'--output',book]
 if(fs.statSync(dir+'/film.mp4').size>500_000)args.push('--detached')
 // Credentials are limited to the process that actually needs them.
 await run('python',args,{signal:stop.signal,timeout:30000,env:{PATH:process.env.PATH}})
 ensureRunning(stop)
 // Separate new, explicitly authorized uploads from automatic retries.
 // Never embed an editor ID or provide the Kaggle worker any credentials.
 const data=read(book)
 data.metadata.request_id=randomUUID()
 save(book,data)
 const env=Object.fromEntries(['PATH','HOME','GH_CONFIG_DIR','GH_TOKEN','GITHUB_TOKEN','HTTPS_PROXY','HTTP_PROXY',
  'NO_PROXY','https_proxy','http_proxy','no_proxy','SSL_CERT_FILE'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]))
 const pending=run('python',['-B',base+'bridge.py',dir,'submit','--wait'],
  {signal:stop.signal,timeout:3650_000,env})
 pending.child.stdout.on('data',chunk=>{
  if(stop()||!String(chunk).includes('Private Kaggle submission accepted.'))return
  try{progress('gpu_collect')}catch{pending.child.kill()}
 })
 try{await pending}
 catch(error){
  if(error.code===3&&!stop())return 'archive'
  if(/free GPU|quota|CUDA device/i.test(error.stderr||''))throw new GPUError('Kaggle could not provide a free GPU. Check availability or use the workspace CPU.')
  throw new GPUError('Kaggle processing could not be confirmed. Check the private run before retrying.')
 }
 return 'ready'
}
export async function analyzeOnKaggle(dir,progress,stop,status){
 if(!enabled())throw new GPUError('Private GPU processing is unavailable.')
 progress('gpu_prepare')
 ensureRunning(stop)
 progress('gpu_queue')
 const delivery=await (directAccess()?dispatchJob:requestJob)(dir,progress,stop)
 ensureRunning(stop)
 if(delivery==='archive'){
  const {run,artifact}=read(dir+'/receipt.json')
  if(![run,artifact].every(n=>Number.isSafeInteger(n)&&n>0))throw new GPUError('Invalid private report receipt.')
  status.receipt={run,artifact}
  progress('gpu_result')
  return
 }
 return finishJob(dir,progress,stop,status)
}
export async function receiveArchive(dir,body){
 const file=dir+'/incoming.zip'
 fs.writeFileSync(file,body,{flag:'wx',mode:0o600})
 try{
  await run('python',['-B',base+'receive.py',dir,file],{timeout:15000,env:{PATH:process.env.PATH}})
 }finally{fs.rmSync(file,{force:true})}
}
export async function finishJob(dir,progress,stop,status){
 const book=dir+'/run.ipynb',report=dir+'/unspoiled-results.json'
 delete status.receipt
 ensureRunning(stop)
 progress('gpu_verify')
 const [result]=checkBatch(read(report),[dir])
 const sent=await acceptResult(result,{traces:status.traces,stop})
 if(!stop()){
  if(!sent)status.traceDelivery='incomplete'
  else if(!process.env.SENTRY_DSN)status.traceDelivery='local'
  for(const path of [book,report,dir+'/dispatch.json',dir+'/receipt.json'])fs.rmSync(path,{force:true})
 }
}
