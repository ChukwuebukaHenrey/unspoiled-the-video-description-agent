// Recompute each source timeline. Only immutable request-hash matches from the
// same public excerpt may be reused. No editor files or mixes cross the boundary.
import fs from 'node:fs'
import {createHash,randomUUID} from 'node:crypto'
import {flush} from '@sentry/node'
import {importProject} from '../../pipeline.mjs'
import {save,read,survey,withRun} from '../../story-tools.mjs'
import assert from 'node:assert/strict'
const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const inputs={a:'.local/transfer/fireside.mp4',b:'.local/story/receiver.mp4'}
try{
 for(const [which,path] of Object.entries(inputs)){
  if(process.argv[2]&&process.argv[2]!==which)continue
  const dest='.local/continuity/actions/'+which
  const prior=read('.local/continuity/'+which+'/input.json')
  const digest=hash(path)
  assert.equal(digest,prior.digest)
  assert.match(prior.id,/^[a-f0-9]{32}$/)
  assert(!fs.existsSync(dest)||!fs.readdirSync(dest).length)
  fs.mkdirSync(dest,{recursive:true,mode:0o700})
  const run=randomUUID(),stream=fs.createReadStream(path)
  stream.headers={}
  const input=await importProject(stream,true)
  const dir='.local/'+input.id,old='.local/'+prior.id
  console.log(which,'normalized bytes identical',hash(dir+'/film.mp4')===hash(old+'/film.mp4'))
  save(dest+'/input.json',{...input,run,digest})
  for(const file of fs.readdirSync(old)){
   if(/^observation-[0-9a-f]{64}\.json$/.test(file))fs.copyFileSync(old+'/'+file,dir+'/'+file)
  }
  const data=await withRun(run,()=>survey(dir))
  save(dest+'/observed.json',data)
  console.log(which,'source frames',data.frames,'shots',data.shots.length,'trace',data.trace)
 }
}finally{await flush(10000)}
