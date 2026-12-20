// Preserve the frozen cold run. Only rerun review, continuity and mix
// with a new project and trace grouping, no suggested lines carried over
// from the final decision and no previous approvals.
import fs from 'node:fs'
import {randomBytes,randomUUID} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {read,save} from '../../story-tools.mjs'

const src='.local/continuity/delivery/d'
const name=process.argv[2]||'follow-d'
assert(/^[a-z][a-z0-9-]{1,30}$/.test(name))
const dest='.local/continuity/'+name
const original=read(src+'/input.json')
assert(/^[a-f0-9]{32}$/.test(original.id))
const id=randomBytes(16).toString('hex'),from='.local/'+original.id,dir='.local/'+id
fs.mkdirSync(dest,{mode:0o700})
fs.mkdirSync(dir,{mode:0o700})
save(dest+'/input.json',{id,digest:original.digest,run:randomUUID()})
for(const name of fs.readdirSync(from)){
 if(!/^(?:film\.mp4|source\.json|survey\.json|(?:frame|detail)-\d+\.jpg|observation-[a-f0-9]{64}\.json)$/.test(name))continue
 assert(fs.lstatSync(from+'/'+name).isFile())
 fs.copyFileSync(from+'/'+name,dir+'/'+name,fs.constants.COPYFILE_EXCL)
}
for(const stage of ['observed','drafts','contacts','recheck']){
 fs.copyFileSync(src+'/'+stage+'.json',dest+'/'+stage+'.json',fs.constants.COPYFILE_EXCL)
}
assert.deepEqual(read(dir+'/survey.json'),read(dest+'/observed.json'))
// Re-evaluate continuity without changing the result of a pixel read.
// The engine keys its image cache on role, prompt, pixels and model.
if(process.argv[3]){
 const previous=process.argv[3]
 assert(/^[a-z][a-z0-9-]{1,30}$/.test(previous)&&previous!==name)
 const input=read('.local/continuity/'+previous+'/input.json')
 assert(/^[a-f0-9]{32}$/.test(input.id)&&input.digest===original.digest)
 const cache='.local/'+input.id
 for(const name of fs.readdirSync(cache)){
  if(!/^observation-[a-f0-9]{64}\.json$/.test(name)||fs.existsSync(dir+'/'+name))continue
  assert(fs.lstatSync(cache+'/'+name).isFile())
  fs.copyFileSync(cache+'/'+name,dir+'/'+name,fs.constants.COPYFILE_EXCL)
 }
}
const options={stdio:'inherit',env:{...process.env,PYTHONPATH:'.deps',OPENBLAS_NUM_THREADS:'1'}}
for(const stage of ['review','audition']){
 execFileSync(process.execPath,['evaluation/continuity/'+stage+'.mjs',dest],options)
}
execFileSync('python',['-B','evaluation/continuity/check_audio.py',dest],options)
