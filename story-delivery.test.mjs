// Run the real server on an ephemeral loopback port. Only model boundaries
// are fixtures. Every filesystem write, including telemetry, goes to a new cwd.
import assert from 'node:assert/strict'
import {execFileSync,fork,spawnSync} from 'node:child_process'
import {once} from 'node:events'
import fs from 'node:fs'
import http from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import test from 'node:test'

async function serve(){
 const listen=http.Server.prototype.listen
 http.Server.prototype.listen=function(...args){
  this.once('listening',()=>process.send(this.address().port))
  return listen.apply(this,args)
 }
 globalThis.fetch=async(_url,{body,signal})=>{
  if(fs.existsSync('pause'))await new Promise((_,reject)=>{
   signal.throwIfAborted()
   signal.addEventListener('abort',()=>{
    fs.writeFileSync('cancelled','')
    reject(signal.reason)
   },{once:true})
   fs.writeFileSync('pending','')
  })
  const prompt=JSON.parse(body).messages[0].content[0].text
  const content=prompt.startsWith('Three consecutive')?'FIRST: A door.\nLAST: A doorway.\nACTION: A door opens.':
   prompt.startsWith('Read the ordered frames')?'VISIBLE: door\nACTION: A door opens.':
   prompt.startsWith('Choose the most informative')?'DRAFT':
   prompt.startsWith('You direct')?'MAIN: A door opens.':prompt.startsWith('Do these')?'YES':'KEEP'
  return Response.json({choices:[{message:{content},finish_reason:'stop'}],usage:{prompt_tokens:20,completion_tokens:10}})
 }
 await import('./server.mjs')
 process.on('message',async()=>{
  const sentry=await import('@sentry/node')
  process.send(await sentry.flush(5000))
 })
}
function fixtures(root){
 fs.symlinkSync(join(import.meta.dirname,'public'),join(root,'public'),'dir')
 fs.writeFileSync(join(root,'detect.py'),`
from pathlib import Path
print('[[0.9,0.5]]' if Path('bad-detector').exists() else '[[0,0.45],[1.35,2.35]]')
`)
 fs.writeFileSync(join(root,'scan_story.py'),`
import json, sys
from pathlib import Path
frames = [3, 18, 36, 54, 68]
for n in frames:
    (Path(sys.argv[1]) / f'frame-{n}.jpg').write_bytes(b'fixture-image')
print(json.dumps(dict(frames=72, shots=[dict(index=0,start=0,end=72,frames=frames,peak=30,change=.02)])))
`)
 fs.writeFileSync(join(root,'natural.py'),`
import math, struct, sys, wave
from pathlib import Path
path, line, voice = sys.argv[1:]
if line == 'Private failure.':
    Path(path).write_bytes(b'partial')
    raise ValueError('private sound error')
with wave.open(path, 'wb') as wav:
    wav.setparams((1, 2, 24000, 0, 'NONE', ''))
    samples = 9600 if voice == 'heart' else 21600
    wav.writeframes(b''.join(struct.pack('<h', int(12000*math.sin(math.tau*880*i/24000))) for i in range(samples)))
`)
 const film=join(root,'source.mp4')
 // The 220 Hz bursts mark the detector intervals. The simulated narrator
 // uses 880 Hz. A hold must move the second burst without clipping either.
 const bursts="aevalsrc='0.12*sin(2*PI*220*t)*(lt(t,0.45)+between(t,1.35,2.35))':s=48000:d=3"
 execFileSync('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','color=c=teal:s=160x90:r=24:d=3',
  '-f','lavfi','-i',bursts,'-c:v','libx264','-threads','1','-c:a','aac',
  '-metadata','title=PrivateFixture','-metadata:s:a:0','handler_name=PRIVATE_NAME',film])
 return fs.readFileSync(film)
}
async function until(check){
 for(let i=0;i<200;i++){
  const result=await check()
  if(result)return result
  await delay(50)
 }
 throw Error('Timed out waiting for the fixture server')
}

if(process.argv[2]==='fixture-server')await serve()
else test('Private story upload, review, rendering, replacement, failure and deletion',{timeout:60000},async t=>{
 const probeServer=http.createServer()
 try{
  probeServer.listen(0,'127.0.0.1')
  await once(probeServer,'listening')
 }catch(e){
  if(['EPERM','EACCES'].includes(e.code))return t.skip('Loopback servers unavailable in this environment')
  throw e
 }finally{probeServer.close()}
 for(const binary of ['python','ffmpeg','ffprobe']){
  if(spawnSync(binary,[binary==='python'?'--version':'-version']).status!==0)return t.skip('Missing '+binary)
 }
 const root=fs.mkdtempSync(join(tmpdir(),'unspoiled-delivery-'))
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const body=fixtures(root)
 const server=fork(import.meta.filename,['fixture-server'],{
  cwd:root,env:{PATH:process.env.PATH,UNSPOILED_ALLOW_UPLOADS:'1',PORT:'0',HOST:'127.0.0.1'}
 })
 t.after(async()=>{
  if(server.exitCode===null&&server.signalCode===null){
   server.kill()
   await once(server,'exit')
  }
 })
 const [port]=await once(server,'message')
 const request=(path,opt)=>fetch('http://127.0.0.1:'+port+path,opt)
 const folders=()=>fs.readdirSync(join(root,'.local')).filter(n=>/^[a-f0-9]{32}$/.test(n))
 const upload=(data=body,policy={name:'Élise',reveal:2})=>request('/stories',{method:'POST',body:data,
  headers:{'X-Unspoiled-Upload':'allow','Content-Type':'video/mp4','X-Policy':encodeURIComponent(JSON.stringify(policy))}})
 assert.equal((await request('/story')).status,200)
 assert.deepEqual(await (await request('/transfer-policy')).json(),{uploads:true})
 for(const path of ['/stories','/upload','/progressive/start','/progressive/data','/stories/'+'a'.repeat(32)+'/result']){
  assert.equal((await request(path,{method:'POST',body})).status,403)
 }
 assert.equal((await request('/stories',{method:'POST',headers:{'X-Unspoiled-Upload':'allow'},body})).status,415)
 const noAudio=join(root,'no-audio.mp4')
 execFileSync('ffmpeg',['-nostdin','-v','error','-i',join(root,'source.mp4'),'-an','-c:v','copy',noAudio])
 for(const [clip,policy] of [[Buffer.from('invalid'),{}],[body,{reveal:-1}],[fs.readFileSync(noAudio),{}]]){
  const response=await upload(clip,policy)
  assert.equal(response.status,422)
  assert.doesNotMatch(await response.text(),/ffprobe|\.local|Error:/)
  assert.deepEqual(folders(),[])
 }
 const detector=join(root,'bad-detector')
 fs.writeFileSync(detector,'')
 const badSpeech=await upload()
 assert.equal(badSpeech.status,422)
 assert.match((await badSpeech.json()).error,/Speech analysis/)
 assert.deepEqual(folders(),[])
 fs.unlinkSync(detector)
 const accepted=await upload()
 assert.equal(accepted.status,202)
 const {id}=await accepted.json()
 assert.match(id,/^[0-9a-f]{32}$/)
 const url='/stories/'+id
 const dir=join(root,'.local',id)
 const state=async()=>(await request(url)).json()
 const ready=()=>until(async()=>{
  const result=await state()
  assert.notEqual(result.stage,'failed',result.error)
  return result.stage==='ready'&&result
 })
 const result=await ready()
 assert.equal(result.events[0].line,'A door opens.')
 assert.equal(result.events[0].approved,undefined)
 assert.doesNotMatch(JSON.stringify(result),/[EÉ]lise|fixture-image|FIRST:/)
 assert(!fs.existsSync(join(dir,'input.mp4')))
 for(const hidden of ['source.json','story.json','survey.json','suggestions.json','frame-3.jpg','input.mp4']){
  assert.equal((await request(url+'/'+hidden)).status,404)
 }
 const file=async(path,mime)=>{
  const response=await request(path,{headers:{Range:'bytes=0-9'}})
  assert.equal(response.status,206)
  assert.equal(response.headers.get('Content-Type'),mime)
  assert.equal(response.headers.get('Cache-Control'),'no-store')
  assert.equal(response.headers.get('Referrer-Policy'),'no-referrer')
  assert.equal((await response.arrayBuffer()).byteLength,10)
 }
 await file(url+'/film.mp4','video/mp4')
 const row={index:0,seen:.7,line:'The door swings & closes.',priority:'main',approved:true}
 const render=(rows=[row],mode='standard',voice='heart')=>request(url+'/render',{
  method:'POST',headers:{'Content-Type':'application/json; charset=utf-8'},body:JSON.stringify({rows,mode,voice})})
 assert.equal((await render([row],'unknown')).status,400)
 assert.equal((await render([row],'standard','unknown')).status,400)
 assert.equal((await render([{...row,line:'é'.repeat(17000)}])).status,413)
 for(const submissions of [[],[{...row,approved:false}],[{...row,line:'ELISE appears.'}],
  [{...row,seen:3}],[row,row],[{...row,line:''}]]){
  assert.equal((await render(submissions)).status,400)
  assert.equal((await state()).output,undefined)
 }
 assert.equal((await render()).status,202)
 const first=(await ready()).output
 assert.equal(first.count,1)
 assert.equal(first.extra,0)
 const previous=url+'/'+first.key
 for(const [suffix,mime] of [['.mp4','video/mp4'],['.m4a','audio/mp4'],['.vtt','text/vtt']]){
  await file(previous+suffix,mime)
 }
 const vtt=await (await request(previous+'.vtt')).text()
 assert.equal(vtt,'WEBVTT\n\n00:00:00.708 --> 00:00:01.108\nThe door swings &amp; closes.\n')
 const probe=file=>JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries',
  'stream=codec_type,nb_frames,duration:stream_tags:format_tags','-of','json',join(dir,file)]))
 for(const file of ['film.mp4',first.key+'.mp4',first.key+'.m4a']){
  const data=probe(file)
  assert.doesNotMatch(JSON.stringify(data),/PrivateFixture|PRIVATE_NAME/)
  assert(data.streams.every(s=>Math.abs(Number(s.duration)-3)<.01))
 }
 assert.equal((await render([row],'adaptive','michael')).status,202)
 const next=(await ready()).output
 assert.equal(next.count,1)
 assert(next.extra>0)
 assert.notEqual(first.key,next.key)
 assert.match(await (await request(url+'/'+next.key+'.vtt')).text(),/00:00:00\.833 --> 00:00:01\.733/)
 for(const suffix of ['.mp4','.m4a','.vtt']){
  assert.equal((await request(previous+suffix)).status,404)
  assert(!fs.existsSync(join(dir,first.key+suffix)))
 }
 const extended=probe(next.key+'.mp4').streams
 assert.equal(Number(extended.find(s=>s.codec_type==='video').nb_frames),72+next.extra)
 assert(extended.every(s=>Math.abs(Number(s.duration)-next.duration)<.01))
 const pcm=execFileSync('ffmpeg',['-nostdin','-v','error','-i',join(dir,next.key+'.m4a'),'-ac','1','-ar','24000','-f','s16le','pipe:1'])
 const samples=new Int16Array(pcm.buffer,pcm.byteOffset,pcm.byteLength/2)
 const after=time=>samples.findIndex((n,i)=>i>=24000*time&&Math.abs(n)>500)/24000
 const beforeTime=time=>samples.findLastIndex((n,i)=>i<24000*time&&Math.abs(n)>500)/24000
 const onset=after(.6),offset=beforeTime(1.9)
 assert(Math.abs(beforeTime(.6)-.45)<.01)
 assert(Math.abs(onset-(17+3)/24)<.01)
 assert(Math.abs(offset-(onset+.9))<.01)
 assert(offset<=1.35+next.extra/24-.2)
 assert(Math.abs(after(1.9)-(1.35+next.extra/24))<.01)
 assert(Math.abs(beforeTime(next.duration)-(2.35+next.extra/24))<.01)
 assert.equal((await render([{...row,line:'Private failure.'}])).status,202)
 const failed=await ready()
 assert.match(failed.error,/could not be rendered/)
 assert.doesNotMatch(JSON.stringify(failed),/private failure|private sound error|\.local|natural.py/i)
 assert.equal(failed.output.key,next.key)
 assert(!fs.readdirSync(dir).some(f=>f.endsWith('.tmp')))
 const survey=join(dir,'survey.json')
 const before=fs.readFileSync(survey)
 fs.writeFileSync(survey,JSON.stringify({...JSON.parse(before),frames:73}))
 assert.equal((await render()).status,202)
 assert((await ready()).error)
 fs.writeFileSync(survey,before)
 assert.deepEqual(fs.readdirSync(dir).filter(f=>f.endsWith('.mp4')).sort(),[next.key+'.mp4','film.mp4'].sort())
 await file(url+'/'+next.key+'.mp4','video/mp4')
 const manifest=join(dir,'story.json')
 const valid=fs.readFileSync(manifest)
 fs.writeFileSync(manifest,'invalid JSON')
 assert.equal((await request(url+'/'+next.key+'.mp4')).status,404)
 const unreadable=await state()
 assert.equal(unreadable.stage,'failed')
 assert.match(unreadable.error,/Delete/)
 assert.equal(unreadable.events,undefined)
 fs.writeFileSync(manifest,valid)
 const detail={...row,priority:'detail',seen:1.9,line:'A window slides open.'}
 assert.equal((await render([row,detail],'extended','michael')).status,202)
 const extendedDetail=(await ready()).output
 assert.equal(extendedDetail.count,2)
 assert(extendedDetail.extra>next.extra)
 assert.equal((await render([row],'standard','michael')).status,202)
 const quiet=(await ready()).output
 assert.equal(quiet.key,null)
 assert.equal(quiet.count,0)
 assert.equal(quiet.skipped.length,1)
 assert.equal((await request(url+'/'+next.key+'.mp4')).status,404)
 assert.equal((await request(url+'/'+extendedDetail.key+'.mp4')).status,404)
 assert.equal((await request(url,{method:'DELETE'})).status,200)
 for(const resource of [url,url+'/film.mp4',previous+'.vtt',url+'/'+next.key+'.m4a']){
  assert.equal((await request(resource)).status,404)
 }
 assert.deepEqual(folders(),[])
 server.send('flush')
 assert.equal((await once(server,'message'))[0],true)
 const traces=fs.readFileSync(join(root,'.local','traces.jsonl'),'utf8')
 assert(traces.includes('Narration timing'))
 for(const value of [id,first.key,next.key,'Elise','Élise',row.line,'A door opens.','fixture-image','private sound error','Private failure.']){
  assert(!traces.includes(value),'Private content in traces')
 }
 // Wait until the model request really starts. An unobserved cancellation
 // would leave the next project's call stuck behind it in the queue.
 fs.writeFileSync(join(root,'pause'),'')
 const pending=await (await upload()).json()
 const active='/stories/'+pending.id
 await until(()=>fs.existsSync(join(root,'pending')))
 assert.equal((await upload()).status,429)
 assert([200,202].includes((await request(active,{method:'DELETE'})).status))
 assert.equal((await request(active+'/film.mp4')).status,404)
 assert.deepEqual(folders(),[],'Deletion must survive a restart during processing')
 await until(()=>fs.existsSync(join(root,'cancelled')))
 fs.unlinkSync(join(root,'pause'))
 const retry=await upload()
 assert.equal(retry.status,202)
 const replacement=await retry.json()
 const fresh=await until(async()=>{
  const result=await (await request('/stories/'+replacement.id)).json()
  assert.notEqual(result.stage,'failed',result.error)
  return result.stage==='ready'&&result
 })
 assert.equal(fresh.events[0].line,'A door opens.')
 assert.equal((await request('/stories/'+replacement.id,{method:'DELETE'})).status,200)
 assert.deepEqual(folders(),[])
})
