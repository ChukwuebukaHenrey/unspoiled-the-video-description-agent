import {spawn,execFile} from 'node:child_process'
import {stat} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import {speakReply} from './voice-speak.mjs'

const root = fileURLToPath(new URL('.', import.meta.url))
const run = promisify(execFile)
const sampleRate = 16000
const probes = new WeakMap()
const invalid = () => new Error('Invalid or unsupported movie.')
const bridge = /^http:\/\/127\.0\.0\.1:(\d{1,5})\/[a-f0-9]{48}\.mp4$/u
const controls = ['-v','error','-max_alloc','134217728']
const ratio = text => {
  const [n,d] = String(text).split('/').map(Number)
  return n/d
}

export async function source(path) {
  if (typeof path !== 'string' || !path || /[\x00-\x1f]/u.test(path)) throw invalid()
  const match = bridge.exec(path)
  if (match) {
    if (Number(match[1]) < 1 || Number(match[1]) > 65535) throw invalid()
  } else {
    if (/^[a-z][a-z0-9+.-]*:/iu.test(path) || path.startsWith('//')) throw invalid()
    path = resolve(path)
    const file = await stat(path).catch(()=>null)
    if (!file?.isFile() || !file.size) throw invalid()
  }
  // No auto-detection of playlists, external data references or remote assets.
  return ['-protocol_whitelist', match ? 'http,tcp' : 'file',
    ...(match ? ['-rw_timeout','15000000'] : []),
    '-max_pixels','8847360','-f','mov','-enable_drefs','0','-use_absolute_path','0','-i',path]
}

export async function probeMedia(path,{signal}={}) {
  signal?.throwIfAborted()
  const input = await source(path)
  const fields = 'format=duration:stream=codec_type,width,height,time_base,duration,avg_frame_rate,r_frame_rate,channels,sample_rate:stream_disposition=attached_pic'
  try {
    const {stdout} = await run('ffprobe',[...controls,...input,'-show_entries',fields,'-of','json'],
      {maxBuffer:128*1024,timeout:20000,killSignal:'SIGKILL',signal})
    const {format,streams} = JSON.parse(stdout)
    if (!Array.isArray(streams) || streams.length>32) throw invalid()
    // Both samplers map 0:v:0 and 0:a:0. A browser can play a different
    // track, so an alternate could put narration over dialogue or describe
    // the wrong picture. Only non-playable cover art may follow the video.
    const [v,...otherVideo] = streams.filter(stream=>stream.codec_type==='video')
    const [a,...otherAudio] = streams.filter(stream=>stream.codec_type==='audio')
    if (!v || v.disposition?.attached_pic || otherAudio.length ||
        otherVideo.some(stream=>stream.disposition?.attached_pic!==1)) throw invalid()
    const duration = Number(v?.duration||format.duration)
    const {width,height} = v
    const fps = ratio(v.avg_frame_rate)
    const clock = ratio(v.time_base)
    if (!Number.isFinite(duration) || duration<=0 || duration>86400 ||
        Number(format.duration)>86400 ||
        ![width,height].every(n=>Number.isInteger(n)&&n>0&&n<=4096) || width*height>4096*2160 ||
        !(fps>0&&fps<=240) || !(clock>0&&clock<=1) ||
        (a && (!(a.channels>=1&&a.channels<=16) || !(Number(a.sample_rate)>0&&Number(a.sample_rate)<=384000)))) throw invalid()
    const media = Object.freeze({duration,width,height,hasAudio:Boolean(a)})
    probes.set(media,{path,input,base:v.time_base.split('/').map(Number),fps,nominal:ratio(v.r_frame_rate)})
    return media
  } catch {
    signal?.throwIfAborted()
    throw invalid()
  }
}

// Keep path and FFmpeg arguments private. Only clocks from a matching
// server-side probe can opt in to strict constant-rate sampling.
export function mediaClock(path,media) {
  const probe=probes.get(media)
  if(!probe||probe.path!==path)return null
  const {base,fps,nominal}=probe
  return {ticks:base[1]/base[0],fps,nominal}
}

// Each stream is bounded independently. One input seek serves both audio and
// video, and a separate metadata pipe carries only presentation timestamps.
export function collect(program,args,{signal,limits,stdin,env}) {
  return new Promise((resolve,reject)=>{
    signal?.throwIfAborted()
    const child = spawn(program,args,{
      stdio:[stdin?'pipe':'ignore',...limits.map(n=>n?'pipe':'ignore')],
      env,signal,timeout:30000,killSignal:'SIGKILL'
    })
    const buffers = limits.map(()=>[])
    const fail = () => {
      child.kill('SIGKILL')
      reject(signal?.aborted ? signal.reason : new Error('Movie window could not be processed.'))
    }
    child.once('error',fail)
    limits.forEach((limit,i)=>{
      if (!limit) return
      let remaining = limit
      const stream=child.stdio[i+1]
      stream.once('error',fail)
      stream.on('data',chunk=>{
        remaining-=chunk.length
        if (remaining<0) return fail()
        buffers[i].push(chunk)
      })
    })
    if (stdin) {
      child.stdin.once('error',fail)
      child.stdin.end(stdin)
    }
    child.once('close',code=>{
      if(code!==0 || signal?.aborted) return fail()
      resolve(buffers.map(chunks=>Buffer.concat(chunks)))
    })
  })
}

export function readFrames(jpegs,metadata,base,start,end,limit=3) {
  const frames=[]
  let offset=0
  for(const [,stamp] of metadata.toString('ascii').matchAll(/^frame:\d+\s+pts:\s*(-?\d+)\s/guim)){
    const at=Number(stamp)*base[0]/base[1]
    const stop=jpegs.indexOf(Buffer.from([255,217]),offset)
    if (at<start || at>=end || frames.length>=limit || !(at>(frames.at(-1)?.at??-1)) ||
        stop<=offset || jpegs.readUInt16BE(offset)!==0xffd8) throw invalid()
    frames.push({at,image:jpegs.subarray(offset,stop+2).toString('base64')})
    offset=stop+2
  }
  if(offset!==jpegs.length)throw invalid()
  return frames
}

async function speechTrack(pcm,offset,start,end,signal) {
  if(!pcm.length)throw new Error('Missing audio in the selected window.')
  const [data] = await collect('python3',['-B',join(root,'progressive-media.py')],{
    signal,limits:[32768],stdin:pcm,
    env:{PATH:process.env.PATH,PYTHONPATH:join(root,'.deps'),OPENBLAS_NUM_THREADS:'1'}
  })
  const ranges=JSON.parse(data)
  const speech=[]
  for(const [a,b] of ranges){
    if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<=a||b>pcm.length/2+512)throw invalid()
    const left=Math.max(start,offset+a/sampleRate)
    const right=Math.min(end,offset+b/sampleRate)
    if(left<right)speech.push({start:left,end:right})
  }
  // Missing trailing audio cannot be assumed to be silence.
  const scanned=offset+pcm.length/2/sampleRate
  if(scanned<end-.05)speech.push({start:Math.max(start,scanned),end})
  return speech
}

function pauses(speech,start,end) {
  let cursor=start
  const gaps=[]
  for(const line of speech){
    const before=line.start-.20
    if(before>cursor)gaps.push({start:cursor,end:before})
    cursor=Math.max(cursor,line.end+.20)
  }
  if(cursor<end)gaps.push({start:cursor,end})
  return gaps
}

export async function prepareWindow(path,{start,end,signal,media}={}) {
  signal?.throwIfAborted()
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||end-start>8.000001)throw invalid()
  if(probes.get(media)?.path!==path)media=await probeMedia(path,{signal})
  if(end>media.duration+.000001)throw invalid()
  const {input,base}=probes.get(media)
  // Warm up the detector with a half-second of earlier sound at seek points.
  const offset=Math.max(0,Math.floor(start*sampleRate)-8192)/sampleRate
  const tick=t=>Math.ceil(t*base[1]/base[0]-1e-8)
  const cuts=[tick(start+2),tick(start+4)]
  const crosses=cuts.map(t=>'gte(pts,'+t+')*lt(prev_selected_pts,'+t+')').join('+')
  const filter=[
    "select='gte(pts,"+tick(start)+")*lt(pts,"+tick(Math.min(end,start+6))+")*if(isnan(prev_selected_pts),1,"+crosses+")'",
    'scale=448:448:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=fast_bilinear',
    'metadata=mode=add:key=selected:value=1',
    "metadata=mode=print:key=selected:file='pipe\\:4'"
  ].join(',')
  const args=['-nostdin',...controls,'-xerror','-threads','2','-filter_threads','1',
    '-copyts','-start_at_zero','-ss',String(offset),'-t',String(end-offset),...input,
    '-map','0:v:0','-vf',filter,'-fps_mode','passthrough','-threads','1','-pix_fmt','yuvj420p','-c:v','mjpeg',
    '-q:v','4','-f','image2pipe','pipe:1']
  if(media.hasAudio)args.push('-map','0:a:0','-af','asetpts=PTS-'+offset+'/TB,aresample=16000:async=1:first_pts=0,atrim=end_sample='+Math.floor((end-offset)*sampleRate),
    '-ac','1','-ar','16000','-c:a','pcm_s16le','-f','s16le','pipe:3')
  const [jpg,,pcm,pts]=await collect('ffmpeg',args,{signal,limits:[720000,0,320000,4096]})
  const frames=readFrames(jpg,pts,base,start,end)
  const speech=media.hasAudio?await speechTrack(pcm,offset,start,end,signal):[]
  return {start,end,frames,speech,gaps:pauses(speech,start,end)}
}

// A candidate cannot begin until all the visual evidence has appeared.
// This minimum is also the synthesis preflight, so skipping here cannot
// remove any utterance that would have survived the speech fitter.
export function possibleSlots(gaps,at){
  return gaps.filter(g=>Number.isFinite(g?.start)&&Number.isFinite(g.end)&&g.start>=0&&g.end-Math.max(at,g.start)>=.25)
}

export async function fitSpeech({text,at,gaps,signal},synthesize=speakReply) {
  signal?.throwIfAborted()
  if(!Number.isFinite(at)||at<0||typeof text!=='string'||!text.trim()||text.length>160||!Array.isArray(gaps))return null
  const slots=possibleSlots(gaps,at).sort((a,b)=>a.start-b.start)
  if(!slots.length)return null
  const wav=await synthesize(text,{signal})
  signal?.throwIfAborted()
  const duration=wav.readUInt32LE(40)/48000
  for(const slot of slots) {
    const start=Math.ceil(Math.max(at,slot.start)*1000)/1000
    const end=Math.ceil((start+duration)*1000)/1000
    if(end<=slot.end)return {start,end,duration,text,audio:wav.toString('base64')}
  }
  return null
}
