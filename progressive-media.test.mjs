import assert from 'node:assert/strict'
import test from 'node:test'
import {existsSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {canSpeak} from './voice-speak.mjs'
import {probeMedia,prepareWindow,fitSpeech} from './progressive-media.mjs'

const run=promisify(execFile)
const original = 'data/sample/original.mp4'
const vad = existsSync('.deps/vad.onnx')
test('probe the licensed source without normalizing the whole movie',async()=>{
  const info=await probeMedia(original)
  assert.equal(info.duration,40)
  assert.equal(info.hasAudio,true)
  assert.equal(info.width,960)
  assert.equal(info.height,410)
})

test('rejects untrusted URLs, invalid boundaries, and canceled work',async()=>{
  for(const path of ['https://example.org/test.mp4','file:///etc/passwd','http://127.0.0.1:3000/test.mp4',
    'http://127.0.0.1:65536/'+'0'.repeat(48)+'.mp4','http://127.0.0.1:1/'+'0'.repeat(48)+'.mp4?a=1',
    'concat:foo|bar', 'data/sample/modes/adaptive-heart.vtt']) await assert.rejects(probeMedia(path))
  for (const [start,end] of [[NaN,2],[null,1],[4,4],[0,100],[0,8.1],[0,Infinity],[-1,1],[42,43]])
    await assert.rejects(prepareWindow(original,{start,end}))
  for (const fn of [()=>probeMedia(original,{signal:AbortSignal.abort()}),
    ()=>prepareWindow(original,{start:0,end:8,signal:AbortSignal.abort()}),
    ()=>fitSpeech({text:'He rises.',at:1,gaps:[{start:1,end:6}],signal:AbortSignal.abort()})])
    await assert.rejects(fn(),{name:'AbortError'})
})

test('first and later windows have source timestamps and dialogue-free absolute gaps',{skip:!vad},async()=>{
  const media=await probeMedia(original)
  for(const [start,end] of [[0,8],[16,24],[32,40]]) {
    const result=await prepareWindow(original,{start,end,media})
    assert.deepEqual(result.frames.map(frame=>frame.at),[start,start+2,start+4])
    for(const {image} of result.frames) {
      const jpeg=Buffer.from(image,'base64')
      assert.equal(jpeg.readUInt16BE(0),0xffd8)
      assert.equal(jpeg.readUInt16BE(jpeg.length-2),0xffd9)
    }
    assert.ok(result.speech.length>0)
    assert.ok(result.gaps.length>0)
    for(const span of [...result.gaps,...result.speech])assert.ok(start<=span.start&&span.start<span.end&&span.end<=end)
    for(const gap of result.gaps)assert.equal(result.speech.some(s=>gap.start<s.end&&gap.end>s.start),false)
    if(start===0)assert.ok(result.speech.some(s=>s.start<1.6&&s.end>2.1))
  }
})

test('partial windows never invent or misdate a source frame',{skip:!vad},async()=>{
  for(const [start,end] of [[7.111,10.4],[39.01,40],[11.111,11.112]]){
    const result=await prepareWindow(original,{start,end})
    for(const {at} of result.frames){
      assert.ok(start<=at&&at<end)
      const native=Math.floor(at*24+1e-8)/24
      assert.ok(at>=native&&at-native<.001)
    }
    if(end-start>.5)assert.ok(result.frames.length>0)
  }
})

test('Kokoro playback fits after evidence or drops the entire sentence',{skip:!canSpeak()},async()=>{
  const text='He sits.'
  const cue=await fitSpeech({text,at:13.21,gaps:[{start:10,end:12},{start:13,end:13.3},{start:14,end:16}]})
  assert.equal(cue.text,text)
  assert.ok(cue.start>=14&&cue.end<=16)
  const bytes=Buffer.from(cue.audio,'base64')
  assert.equal(bytes.toString('ascii',0,4),'RIFF')
  assert.equal(cue.duration,bytes.readUInt32LE(40)/48000)
  assert.ok(cue.end-cue.start+.000001>=cue.duration)
  assert.equal(await fitSpeech({text,at:14,gaps:[{start:10,end:13.99},{start:14,end:14.04}]}),null)
})

test('the private range bridge probes and seeks a licensed movie by bytes',{skip:!vad},async()=>{
  const {createMovieSource}=await import('./movie-source.mjs')
  const {readFileSync}=await import('node:fs')
  const file=readFileSync(original)
  const source=await createMovieSource(file.length)
  let closed=false
  const serving=(async()=>{
    while(!closed){
      const part=await source.poll()
      if(part)assert.ok(source.accept(part.request,file.subarray(part.start,part.end)))
    }
  })()
  try{
    const media=await probeMedia(source.url)
    assert.equal(media.duration,40)
    const window=await prepareWindow(source.url,{start:24,end:32,media})
    assert.deepEqual(window.frames.map(f=>f.at),[24,26,28])
    assert.ok(window.speech.length)
    assert.ok(source.stats().bytes>0 && source.stats().bytes<=file.length)
  }finally{
    closed=true
    source.close()
    await serving
  }
})

async function fixture(t,options,extraInput=[]){
  mkdirSync('.local',{recursive:true})
  const directory=mkdtempSync('.local/verify-tracks-')
  t.after(()=>rmSync(directory,{recursive:true,force:true}))
  const path=directory+'/sample.mp4'
  await run('ffmpeg',['-nostdin','-v','error','-threads','1','-i',original,...extraInput,'-t','1.5',...options,path])
  return path
}

test('rejects multiple audio tracks even when the second one is the default',async t=>{
  // A silent first track would incorrectly make the entire dialogue track
  // available for narration when the player chooses the second stream.
  const path=await fixture(t,['-map','0:v:0','-map','1:a:0','-map','0:a:0','-c:v','copy',
    '-c:a:0','aac','-c:a:1','copy','-disposition:a:0','0','-disposition:a:1','default'],
    ['-f','lavfi','-i','anullsrc=sample_rate=48000:channel_layout=stereo'])
  await assert.rejects(probeMedia(path),/unsupported movie/i)
})

test('rejects multiple playable video tracks before sampling',async t=>{
  const path=await fixture(t,['-map','0:v:0','-map','0:v:0','-map','0:a:0','-c','copy'])
  await assert.rejects(probeMedia(path),/unsupported movie/i)
})

test('a video with an attached cover still samples the single movie track',async t=>{
  const path=await fixture(t,['-map','0:v:0','-map','1:v:0','-c:v:0','copy','-c:v:1','mjpeg',
    '-threads:v:1','1','-disposition:v:1','attached_pic'],
    ['-f','lavfi','-i','color=red:size=96x96:duration=0.04'])
  const {stdout}=await run('ffprobe',['-v','error','-show_entries',
    'stream_disposition=attached_pic','-of','json',path])
  const {streams}=JSON.parse(stdout)
  assert.deepEqual(streams.map(s=>s.disposition.attached_pic),[0,1])
  const media=await probeMedia(path)
  assert.equal(media.width,960)
  assert.equal(media.height,410)
  const sample=await prepareWindow(path,{start:0,end:1,media})
  assert.equal(sample.frames[0].at,0)
})

test('a video-only MP4 has no artificial speech and can use its whole window',async t=>{
  const path=await fixture(t,['-map','0:v:0','-c:v','copy'])
  const media=await probeMedia(path)
  assert.equal(media.hasAudio,false)
  const win=await prepareWindow(path,{start:0,end:1,media})
  assert.deepEqual(win.gaps,[{start:0,end:1}])
  assert.deepEqual(win.speech,[])
  assert.equal(win.frames[0].at,0)
})
