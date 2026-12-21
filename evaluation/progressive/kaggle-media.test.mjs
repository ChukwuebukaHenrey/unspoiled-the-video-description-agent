import assert from 'node:assert/strict'
import test from 'node:test'
import {projectPlayback,verifySpeechCheckpoint} from './kaggle-media.mjs'

test('speech timing resumes only from the same Colab run and media measurements',()=>{
  const checkpoint={provider:'colab',run:'run-1',trace:'media-1',rows:[{}]}
  const resume=(changes,provider='colab')=>verifySpeechCheckpoint({...checkpoint,...changes},provider,'run-1','media-1',1)
  assert.doesNotThrow(()=>resume({}))
  assert.throws(()=>resume({provider:'other'},'other'))
  for(const changes of [{provider:undefined},{provider:'modal'},{provider:'kaggle'},{run:'run-2'},{trace:'media-2'},{rows:[{},{}]}]){
    assert.throws(()=>resume(changes))
  }
  for(const legacy of ['kaggle','modal'])assert.doesNotThrow(()=>resume({provider:undefined},legacy))
})

const costs=Array.from({length:7},(_,i)=>({
  start:i*8,mediaSeconds:1,modelSeconds:2,fitSeconds:1,line:i*8+4
}))
test('project unpaced execution only until the 24s lookahead is full',()=>{
  const paced=projectPlayback(costs)
  assert.equal(paced.startup,8)
  assert.equal(paced.windows[0].ready,4)
  assert.equal(paced.windows[1].ready,8)
  assert.equal(paced.windows.at(-1).began,8+48-24)
  assert.equal(paced.lateLines,0)
  assert.equal(paced.deliverable,7)
  const fixed=projectPlayback(costs,16)
  assert.equal(fixed.windows[3].began,16)
  assert.equal(fixed.windows.at(-1).ready,16+48-24+4)
})
test('distinguish a missed window deadline from an actual late utterance',()=>{
  const late=projectPlayback([{...costs[0],modelSeconds:16},
    {...costs[1],modelSeconds:10},{...costs[2],line:null}],16)
  assert.equal(late.lateWindows,3)
  assert.equal(late.lateLines,1)
  assert.equal(late.deliverable,1)
  assert.throws(()=>projectPlayback([costs[1]]))
  assert.throws(()=>projectPlayback([{...costs[0],line:8}]))
  assert.throws(()=>projectPlayback([{...costs[0],modelSeconds:-1}]))
})

test('feature-length timing respects the final partial window and true frame clock',async()=>{
  const {movieWindow}=await import('./kaggle-media.mjs')
  assert.deepEqual(movieWindow(661,5291.84),{start:5288,end:5291.84,timestamps:[5288,5290]})
  assert.deepEqual(movieWindow(660,5291.84),{start:5280,end:5288,timestamps:[5280,5282,5284]})
  assert.throws(()=>movieWindow(662,5291.84))
  assert.throws(()=>projectPlayback([{...costs[0],end:3.84,line:4}]))
})

test('before speech, require the verified three-frame or final two-frame decision clock',async()=>{
  const {verifyWindow}=await import('./kaggle-media.mjs')
  const media={index:661,start:5288,end:5291.84,seconds:.4,timestamps:[5288,5290],gaps:[],speech:[]}
  const result={index:661,start:5288,end:5291.84,seconds:1.2,events:[{at:5290,text:'A man walks.'}]}
  assert.doesNotThrow(()=>verifyWindow(media,result,661,5291.84))
  for(const mutation of [{end:5296},{events:[{at:5292,text:'A man walks.'}]},
    {index:660},{seconds:NaN},{events:[{at:5290,text:''}]}]){
    assert.throws(()=>verifyWindow(media,{...result,...mutation},661,5291.84))
  }
})
