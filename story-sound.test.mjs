import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {schedule,scheduleProposals,modes} from './story-timing.mjs'
import {makeTrack} from './story-render.mjs'

const shots=[{start:0,end:72},{start:72,end:144}]
const clip={frames:144,shots,speech:[]}
const crossing={index:0,approved:true,seen:67/24,end:3,seconds:45/24,priority:'main',
 line:'She turns the key.',bounded:true,fact:{verified:true}}
const last={index:1,approved:true,seen:139.5/24,end:6,seconds:45/24,priority:'main',
 line:'A door opens.',bounded:true}

test('A short verified line starts in its shot and finishes in one clear adjacent shot',()=>{
 for(const mode of modes){
  const plan=schedule(clip,[crossing],mode)
  assert.equal(plan.extra,0)
  assert.equal(plan.cues[0].start,crossing.seen)
  const {approved,...event}=crossing
  assert.deepEqual(scheduleProposals(clip,[{...event,decision:'PROPOSE'}],mode),plan)
 }
 // Without the extra six-frame allowance these need a hold or omission.
 const blocked=(event={},source={},next=[])=>{
  const plan=schedule({...clip,...source},[{...crossing,...event},...next])
  assert(!plan.cues.some(c=>c.index===0&&!c.pause))
 }
 for(const edit of [{fact:undefined},{phase:'lead'},{priority:'detail'},{seen:69/24},{seconds:2}])blocked(edit)
 blocked({}, {shots:undefined})
 blocked({}, {shots:[shots[0],{start:72,end:104},{start:104,end:144}]})
 blocked({}, {shots:[shots[0],{start:73,end:144}]})
 blocked({}, {speech:[[4.8,5.3]]})
 for(const priority of ['main','detail'])blocked({}, {},[{...last,seen:4,priority}])
})

test('A final hold starts after the last original frame and never moves disclosure earlier',()=>{
 const plan=schedule(clip,[last])
 const [cue]=plan.cues
 assert.equal(cue.at,140)
 assert.equal(cue.holdAt,144)
 assert.equal(cue.start,140/24)
 assert.equal(plan.extra,45-4+3)
 assert(Math.abs(plan.duration-cue.end-.125)<1e-9)
 const earlier={...crossing,fact:undefined}
 const [first,second]=schedule(clip,[earlier,last]).cues
 assert(first.pause>0&&!first.holdAt)
 assert.equal(second.start,(140+first.pause)/24)
 assert(second.start>=first.end)
 const detail={...last,priority:'detail'}
 assert(!schedule(clip,[last],'standard').cues.length)
 assert(!schedule(clip,[detail]).cues.length)
 assert.equal(schedule(clip,[detail],'extended').cues[0].holdAt,144)
 assert(!schedule({...clip,speech:[[5.8,6]]},[last]).cues.length)
 const guarded=schedule({...clip,speech:[[5.75,6]]},[{...last,seen:5.25}]).cues[0]
 assert(guarded.pause&&!guarded.holdAt&&guarded.end<=5.75+guarded.pause/24)
 for(const edit of [{seen:4.9},{phase:'lead'},{index:0},{end:5.95}]){
  assert(!schedule(clip,[{...last,...edit}]).cues.some(c=>c.holdAt))
 }
})

test('Decoded audio keeps dialogue level, reduces loud music and plays each voice once',{timeout:30000},async t=>{
 const dir=fs.mkdtempSync(join(tmpdir(),'story-sound-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const exec=promisify(execFile)
 const ff=async(...args)=>(await exec('ffmpeg',['-nostdin','-v','error',...args],{encoding:'buffer'})).stdout
 fs.writeFileSync(dir+'/source.json',JSON.stringify({speech:[[1,2.5],[5,5.6]]}))
 fs.writeFileSync(dir+'/survey.json',JSON.stringify(clip))
 // The 300 Hz signal represents film sound. It gets quieter near the
 // last line. Separate frequencies make shifted or repeated takes audible.
 await ff('-f','lavfi','-i','color=s=160x90:r=24:d=6','-f','lavfi','-i',
  "aevalsrc='if(lt(t,5),0.45,0.02)*sin(2*PI*300*t)':s=48000:d=6",
  '-c:v','libx264','-threads','1','-c:a','aac',dir+'/film.mp4')
 for(const [event,hz] of [[crossing,880],[last,1320]]){
  const digest=createHash('sha256').update(JSON.stringify(['heart',event.line])).digest('hex')
  const path=dir+'/speech-'+digest+'.wav'
  await ff('-f','lavfi','-i','sine=f='+hz+':r=24000:d='+event.seconds,'-bitexact',path)
  assert.equal(fs.statSync(path).size,44+event.seconds*48000)
 }
 const out=dir+'/test'
 const plan=await makeTrack(dir,[crossing,last],{out})
 assert.deepEqual(plan.cues.map(c=>c.pause),[0,44])
 const decode=file=>ff('-i',file+'.m4a','-vn','-ac','1','-ar','24000','-f','s16le','pipe:1')
 let pcm=await decode(out)
 // Measure each frequency in a 100 ms window, exactly whole cycles.
 const level=(hz,time)=>{
  let x=0,y=0
  for(let i=0;i<2400;i++){
   const n=pcm.readInt16LE(2*(Math.round(time*24000)+i))
   const a=2*Math.PI*hz*i/24000
   x+=n*Math.cos(a)
   y+=n*Math.sin(a)
  }
  return Math.hypot(x,y)/1200
 }
 const film=level(300,1.4)
 assert(film>8000&&Math.abs(level(300,2.4)/film-1)<.05)
 assert(level(300,3.2)/film>.14&&level(300,3.2)/film<.24)
 assert(Math.abs(level(300,5.85)/level(300,5.2)-1)<.08)
 assert(level(300,7.6)<40)
 for(const [hz,cue] of [[880,plan.cues[0]],[1320,plan.cues[1]]]){
  for(let t=0;t+.1<plan.duration;t+=.1){
   if(t>cue.start+.01&&t+.11<cue.end)assert(level(hz,t)>900)
   if(t+.11<cue.start||t>cue.end+.01)assert(level(hz,t)<150)
  }
 }
 // A 28-frame hold contains 25 frames of narration. Only the final
 // 20 frames play over film. Using the full take would duck too long.
 const partial=dir+'/partial'
 const event={...crossing,index:1,seen:3,end:4,fact:undefined}
 const [cue]=(await makeTrack(dir,[event],{out:partial})).cues
 assert.equal(cue.pause,28)
 pcm=await decode(partial)
 const resume=(cue.at+cue.pause)/24
 assert(Math.abs(level(300,2.4)/film-1)<.05)
 assert(level(300,resume-.25)<40)
 assert(level(300,resume+.1)/film>.14&&level(300,resume+.1)/film<.24)
 assert(level(880,resume+.1)>900)
 assert(Math.abs(level(300,cue.end+.2)/film-1)<.05)
 assert(level(880,cue.end+.2)<150)
 // A take with only recording noise past the pause must not lower music.
 const hash=createHash('sha256').update(JSON.stringify(['heart',event.line])).digest('hex')
 const path=dir+'/speech-'+hash+'.wav',take=fs.readFileSync(path)
 for(let i=44+25*2000;i<take.length;i+=2)take.writeInt16LE(take.readInt16LE(i)>>8,i)
 fs.writeFileSync(path,take)
 await makeTrack(dir,[event],{out:dir+'/quiet'})
 pcm=await decode(dir+'/quiet')
 assert(Math.abs(level(300,resume+.1)/film-1)<.05)
})
