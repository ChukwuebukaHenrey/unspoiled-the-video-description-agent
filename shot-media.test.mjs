import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,mkdtempSync,rmSync} from 'node:fs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {probeMedia} from './progressive-media.mjs'
import {prepareShotWindow,checkPresentationTimes} from './shot-media.mjs'

async function fixture(t,rate,still=false){
  const folder=mkdtempSync(join(tmpdir(),'unspoiled-shots-'))
  t.after(()=>rmSync(folder,{recursive:true,force:true}))
  const movie=join(folder,'test.mp4')
  const source='nullsrc=s=128x72:r='+rate+':d=16,geq=lum='+(still?'64':'32+N/6')+':cb=128:cr=128'
  await promisify(execFile)('ffmpeg',['-nostdin','-v','error','-filter_threads','1','-f','lavfi','-i',source,
    '-c:v','mpeg4','-q:v','3','-threads','1',movie])
  return movie
}

test('rejects discontinuous, shifted, duplicated, reordered and malformed decoded frame times',()=>{
  const metadata=pts=>Buffer.from(pts.map((v,i)=>'frame:'+i+' pts:'+v+' pts_time:0\nselected=1\n').join(''))
  const check=pts=>checkPresentationTimes(metadata(pts),{first:1,rate:25,count:3,ticks:1000})
  assert.doesNotThrow(()=>check([1000,1040,1080]))
  for(const pts of [[1000,1041,1080],[1000,1040],[1000,1000,1080],[1000,1080,1040],
    [960,1000,1040],[1000,1040,1080,1120],[1000,'N/A',1080],[]])assert.throws(()=>check(pts))
})

test('24, 25 and 30 fps retain chronological native JPEG timestamps and the early decision floor',async t=>{
  for(const rate of [24,25,30]){
    const movie=await fixture(t,rate)
    const media=await probeMedia(movie)
    const window=await prepareShotWindow(movie,{media,start:8,end:16})
    assert.equal(window.observedThrough,10)
    assert.equal(window.frames[0].at,6)
    assert.equal(window.frames.at(-1).at,10)
    assert.equal(window.frames.length,3)
    assert.deepEqual(window.gaps,[{start:8,end:16}])
    assert.equal(window.cut,false)
    for(const [i,frame] of window.frames.entries()){
      assert.ok(i===0||window.frames[i-1].at<frame.at)
      const image=Buffer.from(frame.image,'base64')
      assert.equal(image.readUInt16BE(0),0xffd8)
      assert.equal(image.readUInt16BE(image.length-2),0xffd9)
    }
  }
})
test('seek floors remove earlier candidates, including the first fraction of a second',async t=>{
  const movie=await fixture(t,24)
  const window=await prepareShotWindow(movie,{start:8,end:16,seekFloor:9.1})
  assert.equal(window.observedThrough,13)
  assert.ok(window.frames.length>=2)
  assert.ok(window.frames.every(f=>f.at>=9.1&&f.at<=13))
  const late=await prepareShotWindow(movie,{start:8,end:16,seekFloor:14.5})
  assert.deepEqual(late.frames,[])
})

test('unsupported rates and short endings use timestamp-filtered ordinary samples',async t=>{
  const movie=await fixture(t,12)
  const standard=await prepareShotWindow(movie,{start:8,end:16,seekFloor:9.5})
  assert.deepEqual(standard.frames.map(f=>f.at),[10,12])
  assert.equal(standard.observedThrough,12)
  const short=await prepareShotWindow(await fixture(t,30),{start:13,end:16})
  assert.deepEqual(short.frames.map(f=>f.at),[13,15])
  assert.equal(short.observedThrough,15)
})
test('static groups abstain and invalid paths, clocks and canceled operations fail safely',async t=>{
  const movie=await fixture(t,25,true)
  const window=await prepareShotWindow(movie,{start:0,end:8})
  assert.deepEqual(window.frames,[])
  assert.equal(window.observedThrough,5)
  await assert.rejects(prepareShotWindow('https://invalid.test/film.mp4',{start:0,end:8}))
  for(const seekFloor of [-1,NaN,Infinity])await assert.rejects(prepareShotWindow(movie,{start:0,end:8,seekFloor}))
  await assert.rejects(prepareShotWindow(movie,{start:0,end:8,signal:AbortSignal.abort()}),{name:'AbortError'})
})

const film='.local/transfer/sintel.mp4'
test('the motion baseline can warm up ahead of the roof approach without selecting the warmup image',
  {skip:!existsSync(film)||!existsSync('.deps/vad.onnx')},async()=>{
    const row=await prepareShotWindow(film,{start:200,end:208})
    assert.deepEqual(row.frames.map(f=>f.at),[198,200,202])
    assert.equal(row.observedThrough,202)
  })
test('Sintel shared bowl, release and sitting are sampled without crossing into her next close-up',
  {skip:!existsSync(film)||!existsSync('.deps/vad.onnx')},async()=>{
    const media=await probeMedia(film)
    for(const [start,expected] of [[120,[124,125]],[128,[127,129,130]]]){
      const row=await prepareShotWindow(film,{start,end:start+8,media})
      assert.deepEqual(row.frames.map(f=>f.at),expected)
      assert.equal(row.observedThrough,expected.at(-1))
      assert.equal(row.cut,true)
      assert.ok(row.gaps.some(g=>g.end>row.observedThrough))
    }
  })
