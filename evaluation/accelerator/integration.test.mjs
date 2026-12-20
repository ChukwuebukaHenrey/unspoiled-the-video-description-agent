import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {randomBytes} from 'node:crypto'
import {once} from 'node:events'
import {createConnection} from 'node:net'
import {read,save} from '../../story-tools.mjs'
import {examples,openExample,exampleCredit} from '../../story-gpu.mjs'
import {validateEvents} from './results.mjs'
import {projectFor,serve} from './operator.mjs'

function project(t){
 const id=randomBytes(16).toString('hex'),dir='.local/'+id
 fs.mkdirSync(dir,{recursive:true,mode:0o700})
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 for(const name of ['source.json','film.mp4'])fs.writeFileSync(dir+'/'+name,'{}')
 save(dir+'/story.json',{stage:'gpu_queue',compute:'kaggle',traces:['import']})
 return {id,dir}
}
test('The local worker only takes fresh, opted-in jobs and no uploaded code',async t=>{
 const {id,dir}=project(t)
 assert.equal(projectFor(id),dir)
 for(const name of ['../'+id,id+'\n','missing','',id.toUpperCase()])assert.throws(()=>projectFor(name))
 for(const field of [{compute:'cpu'},{sample:true},{stage:'ready'},{traces:[]}]){
  save(dir+'/story.json',{stage:'gpu_queue',compute:'kaggle',traces:['import'],...field})
  assert.throws(()=>projectFor(id))
 }
 save(dir+'/story.json',{stage:'gpu_queue',compute:'kaggle',traces:['import']})
 fs.writeFileSync(dir+'/run.ipynb','untrusted')
 assert.throws(()=>projectFor(id))
})
test('The private socket requests a job by local ID only, with explicit result state',async t=>{
 const {id,dir}=project(t)
 const path=dir+'/test.sock'
 const calls=[]
 const worker=serve(async (d,progress)=>{calls.push(d);progress('gpu_collect');return 'archive'})
 worker.listen(path)
 await once(worker,'listening')
 t.after(()=>worker.close())
 const request=async body=>{
  const client=createConnection(path)
  let out=''
  client.on('data',data=>{out+=data})
  client.write(body+'\n')
  await once(client,'close')
  return out
 }
 assert.equal(await request('invalid'),'')
 assert.equal(await request(id),'accepted\narchive\n')
 assert.deepEqual(calls,[dir])
})
test('Saved examples are re-openable private copies with no silent editorial approval',t=>{
 assert.deepEqual(examples(),['telephone','llamigos','holdout'])
 assert.equal(openExample('../holdout'),undefined)
 for(const name of examples()){
  const {id}=openExample(name),dir='.local/'+id
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const state=read(dir+'/story.json')
  assert.equal(state.compute,'saved')
  assert.equal(state.sample,true)
  assert.equal(state.traces.length,7)
  assert.match(exampleCredit(name),/creativecommons.org/)
  const source=read(dir+'/source.json'),survey=read(dir+'/survey.json'),result=read(dir+'/suggestions.json')
  validateEvents(source,survey,result)
  for(const event of result.events)assert.equal('approved' in event,false)
  const entry=result.events[0]
  for(const danger of [{seen:entry.end},{approved:true},{steps:['<script>']},{index:9},{begin:-1}]){
   assert.throws(()=>validateEvents(source,survey,{events:[{...entry,...danger},...result.events.slice(1)]}))
  }
  const protectedSource={...source,name:'Tess',reveal:61}
  assert.throws(()=>validateEvents(protectedSource,survey,{events:[
   {...entry,decision:'PROPOSE',priority:'main',line:'Tess opens the window.'},...result.events.slice(1)]}))
 }
})
