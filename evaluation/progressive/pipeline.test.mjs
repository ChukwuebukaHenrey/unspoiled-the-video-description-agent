import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:http'
import test from 'node:test'
import {setTimeout as sleep} from 'node:timers/promises'
import {progressiveHandler} from '../../progressive-http.mjs'
import {fitSpeech,prepareWindow,probeMedia} from '../../progressive-media.mjs'
import {blockSize,serveMovie} from '../../public/movie-source.js'

// Two eight-second windows of moving test patterns, with no audio stream.
// Fragmented MP4 keeps the fixture entirely in memory and seekable by FFmpeg.
function movie(){
  const bytes=execFileSync('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','testsrc2=s=320x180:r=8:d=16',
    '-an','-c:v','libx264','-threads','1','-preset','ultrafast','-crf','15','-g','8',
    '-movflags','frag_keyframe+empty_moov+default_base_moof','-f','mp4','pipe:1'],{maxBuffer:4*1024*1024})
  return new File([bytes],'private-fixture.mp4',{type:'video/mp4'})
}

// Match the speech service's mono 24 kHz 16-bit PCM format. A half-second
// tone gives exact, testable start and end boundaries in the real fitter.
function tone(){
  const wav=Buffer.alloc(44+24000)
  wav.write('RIFF',0)
  wav.writeUInt32LE(wav.length-8,4)
  wav.write('WAVEfmt ',8)
  wav.writeUInt32LE(16,16)
  wav.writeUInt16LE(1,20)
  wav.writeUInt16LE(1,22)
  wav.writeUInt32LE(24000,24)
  wav.writeUInt32LE(48000,28)
  wav.writeUInt16LE(2,32)
  wav.writeUInt16LE(16,34)
  wav.write('data',36)
  wav.writeUInt32LE(wav.length-44,40)
  for(let i=0;i<12000;i++)wav.writeInt16LE(Math.round(1500*Math.sin(i*Math.PI/30)),44+i*2)
  return wav
}

test('local movie POSTs deliver timed speech, respect the scene cutoff and forget on seek and stop',async t=>{
  const observations=[],spoken=[],blocks=[]
  const wave=tone()
  const synthesize=async(text,{signal})=>{
    signal.throwIfAborted()
    spoken.push(text)
    return wave
  }
  const handler=progressiveHandler({media:{
    probeMedia,prepareWindow,fitSpeech:params=>fitSpeech(params,synthesize),
    async infer({model,stage,images,signal}){
      signal.throwIfAborted()
      observations.push({model,stage,images})
      const action=images[0]===observations[0].images[0]?'moves':'falls'
      return {decision:'say',actor:'object',action,object:'none'}
    }
  }})
  const server=createServer((req,res)=>handler(req,res,(out,status,data)=>{
    out.writeHead(status,{'content-type':'application/json'})
    out.end(JSON.stringify(data))
  }))
  try{
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
  }catch(error){
    if(['EPERM','EACCES'].includes(error.code))return t.skip('Loopback sockets unavailable')
    throw error
  }
  t.after(()=>{server.close();server.closeAllConnections()})
  const origin='http://127.0.0.1:'+server.address().port
  const file=movie()
  assert.ok(file.size>blockSize)
  async function post(route,body,expected=200){
    const response=await fetch(origin+'/progressive/'+route,{method:'POST',redirect:'error',
      headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(5000)})
    assert.equal(response.status,expected,route)
    return response.json()
  }
  const {id,trace}=await post('start',{size:file.size,duration:16,time:0},201)
  const transfer=new AbortController()
  let transferError
  const serving=serveMovie(file,id,transfer.signal,(path,options)=>{
    assert.ok(path==='/progressive/read'||path==='/progressive/data')
    if(path==='/progressive/data')blocks.push(options.body.size)
    return fetch(origin+path,options)
  }).catch(error=>{transferError=error})
  const status=(time,extra)=>post('status',{id,time,playing:false,...extra})
  async function finished(time){
    const deadline=Date.now()+15000
    do{
      if(transferError)throw transferError
      const result=await status(time)
      assert.notEqual(result.state,'error',result.error)
      if(result.state==='ended')return result
      await sleep(25)
    }while(Date.now()<deadline)
    assert.fail('Movie processing did not finish')
  }
  const first={start:4,end:4.5,text:'An object moves.'}
  const second={start:12,end:12.5,text:'An object falls.'}
  const strip=({start,end,text})=>({start,end,text})
  try{
    assert.match(trace,/^[a-f0-9]{32}$/)
    const initial=await finished(0)
    assert.equal(initial.through,16)
    assert.equal(initial.windows,2)
    assert.deepEqual(initial.lines.map(strip),[first,second])
    const known=initial.lines.map(line=>line.id)
    assert.equal(new Set(known).size,2)
    for(const line of initial.lines)assert.ok(Buffer.from(line.audio,'base64').equals(wave))
    assert.deepEqual((await status(0,{known})).lines,[])
    // The server has already prepared both lines. Neither may be used in
    // an answer until its entire spoken interval has elapsed.
    assert.deepEqual(handler.completed(id,4.499),[])
    assert.deepEqual(handler.completed(id,4.5),[first])
    assert.deepEqual((await status(6)).lines.map(strip),[second])
    assert.deepEqual(handler.completed(id,12.499),[first])
    assert.deepEqual(handler.completed(id,12.5),[first,second])

    const seek=await status(8,{seek:true})
    assert.deepEqual(seek.lines,[])
    assert.equal(seek.through,8)
    assert.deepEqual(handler.completed(id,8),[])
    const replay=await finished(8)
    assert.deepEqual(replay.lines.map(strip),[second])
    assert.ok(!known.includes(replay.lines[0].id))
    assert.deepEqual(handler.completed(id,12.499),[])
    assert.deepEqual(handler.completed(id,12.5),[second])
    assert.deepEqual(spoken,[first.text,second.text,second.text])
    assert.equal(observations.length,3)
    for(const {model,stage,images} of observations){
      assert.equal(model,'4B')
      assert.equal(stage,'observe')
      assert.equal(new Set(images).size,3)
      for(const image of images)assert.equal(Buffer.from(image,'base64').readUInt16BE(0),0xffd8)
    }
    assert.ok(blocks.every(n=>n>0&&n<=blockSize))
    assert.equal(blocks.reduce((sum,n)=>sum+n,0),file.size)
  }finally{
    transfer.abort()
    await post('stop',{id})
    await serving
  }
  if(transferError)throw transferError
  assert.deepEqual(handler.completed(id,16),[])
  await post('status',{id,time:0},404)
  await post('read',{id},404)
})
