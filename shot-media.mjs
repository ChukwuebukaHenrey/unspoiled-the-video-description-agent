// QA-only path. The normal audio track and its dialogue gaps stay untouched.
import {collect,source,probeMedia,mediaClock,readFrames,prepareWindow,possibleSlots} from './progressive-media.mjs'
import {summarize,selectAdaptive} from './shot-sampler.mjs'

const invalid=()=>new Error('Movie frame timing could not be verified.')
const pixels=32*14

// Never substitute an assumed frame number for a missing source timestamp.
// Both streams retain the native time base through FFmpeg's scale filters.
export function checkPresentationTimes(metadata,{first,rate,count,ticks}){
  const step=ticks/rate
  if(!Number.isSafeInteger(step)||step<=0||!Number.isSafeInteger(first*ticks)||
    !Number.isSafeInteger(count)||count<1||count>241)throw invalid()
  const lines=metadata.toString('ascii').split(/\r?\n/).filter(line=>line.startsWith('frame:'))
  if(lines.length!==count)throw invalid()
  for(const [i,line] of lines.entries()){
    const m=/^frame:\s*(\d+)\s+pts:\s*(-?\d+)\s+pts_time:/.exec(line)
    if(!m||Number(m[1])!==i||Number(m[2])!==first*ticks+i*step)throw invalid()
  }
}

async function decodeCandidates(path,{first,grayStart,last,signal,fps,ticks}){
  const seconds=last-first
  const count=(last-grayStart)*fps+1
  const annotate=pipe=>[
    'metadata=mode=add:key=selected:value=1',
    "metadata=mode=print:key=selected:file='pipe\\:"+pipe+"'"
  ]
  const gray=['scale=32:14:flags=fast_bilinear','format=gray',...annotate(4)].join(',')
  const jpg=["select='gte(pts,"+(first*ticks)+")*not(mod(pts,"+ticks+"))'",
    'scale=448:448:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=fast_bilinear',
    ...annotate(5)].join(',')
  // Native clocks as coarse as 1/24 round an exact half frame down.
  // Allow over half a frame, still stopping short of the next frame.
  const args=['-nostdin','-v','error','-max_alloc','134217728','-xerror','-threads','2','-filter_threads','1',
    '-copyts','-start_at_zero','-ss',String(grayStart),'-t',String(last-grayStart+0.9/fps),...await source(path),
    '-map','0:v:0','-vf',jpg,'-fps_mode','passthrough','-threads','1','-pix_fmt','yuvj420p',
    '-c:v','mjpeg','-q:v','4','-f','image2pipe','pipe:1',
    '-map','0:v:0','-vf',gray,'-fps_mode','passthrough','-threads','1','-pix_fmt','gray',
    '-c:v','rawvideo','-f','rawvideo','pipe:3']
  const [images,,raw,grayPts,jpgPts]=await collect('ffmpeg',args,{
    signal,limits:[(seconds+1)*240000,0,count*pixels,32768,4096]
  })
  if(raw.length!==count*pixels)throw invalid()
  checkPresentationTimes(grayPts,{first:grayStart,rate:fps,count,ticks})
  checkPresentationTimes(jpgPts,{first,rate:1,count:seconds+1,ticks})
  const candidates=readFrames(images,jpgPts,[1,ticks],first,last+1,seconds+1)
  if(candidates.length!==seconds+1)throw invalid()
  return {candidates,raw}
}

export async function prepareShotWindow(path,{start,end,signal,media,seekFloor=0}={}){
  signal?.throwIfAborted()
  if(!Number.isFinite(seekFloor)||seekFloor<0||seekFloor>=end)throw invalid()
  if(!mediaClock(path,media))media=await probeMedia(path,{signal})
  const win=await prepareWindow(path,{start,end,signal,media})
  const {fps,nominal,ticks}=mediaClock(path,media)
  const first=Math.max(0,Math.ceil(seekFloor),start-2),last=start+5
  if(![24,25,30].includes(fps)||nominal!==fps||!Number.isSafeInteger(ticks/fps)||
    !Number.isInteger(start)||last>=end||first>=last||!possibleSlots(win.gaps,start+2).length){
    const frames=win.frames.filter(f=>f.at>=seekFloor)
    return {...win,frames,cut:false,observedThrough:frames.at(-1)?.at??Math.max(start,seekFloor)}
  }
  // Warm the motion baseline with up to one second of earlier luminance.
  // No JPEG before first is encoded, even for the warmup.
  const grayStart=Math.max(Math.ceil(seekFloor),first-1)
  const {candidates,raw}=await decodeCandidates(path,{first,grayStart,last,signal,fps,ticks})
  signal?.throwIfAborted()
  // Prefetched images beyond the early decision are never sent to the model.
  // Only compute motion through the prefix unless that decision needs more.
  const prefix=raw.subarray(0,Math.max(0,(start+2-grayStart)*fps+1)*pixels)
  let choice=selectAdaptive(summarize(prefix,fps,grayStart),start,seekFloor)
  if(choice.observedThrough>start+2)choice=selectAdaptive(summarize(raw,fps,grayStart),start,seekFloor)
  const {times,observedThrough,cut}=choice
  const frames=times.map(at=>candidates[at-first])
  if(frames.some((f,i)=>!f||f.at!==times[i]||f.at<seekFloor||f.at>observedThrough))throw invalid()
  return {...win,frames,observedThrough,cut}
}
