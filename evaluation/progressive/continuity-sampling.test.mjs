import test from 'node:test'
import assert from 'node:assert/strict'
import {selectShot,selectAdaptive,summarize,veto} from './continuity-sampling.mjs'

const sequence=values=>values.map((value,at)=>({at,gray:Buffer.alloc(32*14,value),cut:false}))
test('a cut is never bridged and post-seek history never becomes a candidate',()=>{
  const frames=sequence([10,20,30,40,50,160,170,180])
  frames[5].cut=true
  const result=selectShot(frames,7)
  assert.deepEqual(result.times,[5,6,7])
  assert.equal(result.observedThrough,7)
  assert.equal(result.cut,true)
  assert.deepEqual(selectShot(frames,7,6).times,[6,7])
  assert.deepEqual(selectShot(frames,7,7).times,[])
})
test('an isolated final shot may only defer a recent action to the actual decision time',()=>{
  const frames=sequence([10,30,50,60,140,140,140,140])
  frames[4].cut=true
  const result=selectShot(frames,4)
  assert.ok(result.times.at(-1)<4)
  assert.equal(result.observedThrough,4)
  assert.deepEqual(selectShot(frames,7).times,[])
  assert.deepEqual(result,selectShot(frames.slice(0,5),4))
})
test('stable pictures, disconnected samples and one-frame flashes cannot masquerade as motion',()=>{
  const frames=sequence([10,10,10,10,10,10,10,10])
  assert.deepEqual(selectShot(frames,7).times,[])
  const motion=sequence([10,20,30,40,50])
  assert.deepEqual(selectShot([motion[1],motion[4]],4).times,[])
  const flash=sequence([10,10,210,10,10,10])
  flash[2].cut=flash[3].cut=true
  assert.deepEqual(selectShot(flash,5).times,[])
})
test('tiny luminance stream catches an edit between two 1 Hz samples',()=>{
  const gray=Buffer.concat(Array.from({length:72},(_,i)=>Buffer.alloc(32*14,i<40?24:50)))
  const frames=summarize(gray)
  assert.deepEqual(frames.map(f=>[f.at,f.cut]),[[0,false],[1,false],[2,true]])
})
test('early selection uses a stable four-frame prefix independently of later edits',()=>{
  const frames=sequence([0,0,0,0,0,0,10,15,20,30,50,150,170,180])
  frames[7].cut=frames[11].cut=true
  const result=selectAdaptive(frames,8)
  assert.equal(result.observedThrough,10)
  assert.equal(result.times[0],7)
  assert.equal(result.times.at(-1),10)
  assert.deepEqual(selectAdaptive(frames.slice(0,11),8),result)
  frames[9].cut=true
  assert.equal(selectAdaptive(frames,8).observedThrough,13)
  assert.deepEqual(selectAdaptive(frames,8,12).times,[12,13])
})
test('a separate veto flags fades and fast dark edits, without looking past the last selected image',()=>{
  const frames=values=>Buffer.concat(values.map(value=>Buffer.alloc(24*32*14,value)))
  assert.equal(veto(frames([50,51,52,1]),[0,1,2]),null)
  assert.equal(veto(frames([20,60,62]),[0,2]),'jump')
  assert.equal(veto(frames([0,60]),[0,1]),'dark')
  assert.equal(veto(frames([56,57]),[]),'abstained')
})
