// Reuse only the five completed evidence stages and exact image-request
// cache entries. A fresh private directory isolates subsequent decisions.
import fs from 'node:fs'
import {randomBytes} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'

const base='.local/continuity'
const stages=['input','observed','detail','contacts','recheck']
const media=/^(?:film\.mp4|source\.json|survey\.json|(?:frame|detail)-[0-9]+\.jpg|observation-[0-9a-f]{64}\.json)$/
const requireInput=ok=>{if(!ok)throw Error('Invalid warm input')}
const regular=file=>requireInput(fs.lstatSync(file).isFile())
const folder=dir=>requireInput(fs.lstatSync(dir).isDirectory())
function read(file){
 regular(file)
 return JSON.parse(fs.readFileSync(file,'utf8'))
}
function inspect(key){
 const dir=base+'/movement/'+key
 folder(dir)
 const data={}
 for(const name of stages){
  data[name]=read(dir+'/'+name+'.json')
  const hosted=read(dir+'/hosted-'+name+'.json')
  requireInput(/^[a-f0-9]{32}$/.test(data[name].trace)&&hosted.traceId===data[name].trace)
 }
 const {input,observed,detail,contacts,recheck}=data
 requireInput(/^[a-f0-9]{32}$/.test(input.id)&&/^[a-f0-9]{64}$/.test(input.digest)&&
  /^[a-f0-9-]{36}$/.test(input.run))
 requireInput(contacts.survey===observed.trace&&recheck.ledger===contacts.trace&&
  detail.frames===observed.frames&&observed.shots.length>0&&contacts.records.length===recheck.records.length)
 const project='.local/'+input.id
 folder(project)
 const files=fs.readdirSync(project).filter(name=>media.test(name))
 for(const name of files)regular(project+'/'+name)
 requireInput(files.includes('film.mp4')&&files.includes('source.json')&&
  isDeepStrictEqual(read(project+'/survey.json'),observed))
 for(const shot of observed.shots){
  requireInput(shot.frames.length&&shot.frames.every(n=>files.includes('frame-'+n+'.jpg')&&files.includes('detail-'+n+'.jpg')))
 }
 return {key,dir,project,files,input}
}
function copy(from,to,name){
 regular(from+'/'+name)
 fs.copyFileSync(from+'/'+name,to+'/'+name,fs.constants.COPYFILE_EXCL)
 fs.chmodSync(to+'/'+name,0o600)
}
function clone(dest,{key,dir,project,files,input}){
 const id=randomBytes(16).toString('hex')
 const target='.local/'+id,trial=dest+'/'+key
 fs.mkdirSync(trial,{mode:0o700})
 fs.mkdirSync(target,{mode:0o700})
 for(const name of files)copy(project,target,name)
 for(const name of stages){
  if(name!=='input')copy(dir,trial,name+'.json')
  copy(dir,trial,'hosted-'+name+'.json')
 }
 // The retained hosted stages belong to the original run tag.
 const {trace,run,digest}=input
 fs.writeFileSync(trial+'/input.json',JSON.stringify({id,trace,run,digest}),{mode:0o600,flag:'wx'})
 console.log(key,'prepared',files.filter(name=>name.startsWith('observation-')).length,'cached image requests')
}
try{
 const name=(process.argv[2]??'delivery').replace(/^\.local\/continuity\//,'')
 requireInput(process.argv.length<=3&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(name))
 const dest=base+'/'+name
 for(const dir of ['.local',base,base+'/movement'])folder(dir)
 const inputs=['a','b','c'].map(inspect)
 fs.mkdirSync(dest,{mode:0o700})
 for(const input of inputs)clone(dest,input)
}catch(error){
 // Filesystem exceptions can include the project access key in a path.
 console.error(error.code==='EEXIST'?'Destination already exists. Choose an unused trial name.':
  'Unable to prepare inputs. Check the trial name, saved movement evidence and local permissions.')
 process.exitCode=1
}
