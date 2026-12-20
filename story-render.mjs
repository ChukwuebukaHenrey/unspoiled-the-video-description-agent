import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {promisify} from 'node:util'
import {execFile} from 'node:child_process'
import {time} from './public/export.js'
import {schedule,scheduleProposals,modes} from './story-timing.mjs'
import {tool,trace,python,read} from './story-tools.mjs'
import {permitted} from './story-agent.mjs'
import {actionBeats} from './story-movement.mjs'
const exec=promisify(execFile)
const ff=(...args)=>exec('ffmpeg',['-nostdin','-v','error','-y','-filter_complex_threads','1',...args],{timeout:120000})
const audio=(dir,voice,line)=>dir+'/speech-'+createHash('sha256').update(JSON.stringify([voice,line])).digest('hex')+'.wav'

function waveLength(wav){
 // Kokoro writes a canonical 24 kHz mono PCM wave. Use sample count, not
 // rounded milliseconds or the number of words, for the dialogue check.
 const buf=fs.readFileSync(wav)
 if(buf.length<=44||buf.length%2||buf.toString('ascii',0,4)!=='RIFF'||buf.toString('ascii',8,16)!=='WAVEfmt '||
    buf.readUInt16LE(20)!==1||buf.readUInt16LE(22)!==1||buf.readUInt32LE(24)!==24000||buf.readUInt16LE(34)!==16||
    buf.toString('ascii',36,40)!=='data'||buf.readUInt32LE(40)!==buf.length-44)throw Error('Bad narration')
 return (buf.length-44)/48000
}
async function measure(dir,line,voice){
 const wav=audio(dir,voice,line),tmp=wav+'.tmp'
 if(fs.existsSync(wav)){
  try{return waveLength(wav)}
  catch{fs.rmSync(wav,{force:true})}
 }
 try{
  await python('natural.py',tmp,line,voice)
  const seconds=waveLength(tmp)
  fs.renameSync(tmp,wav)
  return seconds
 }finally{fs.rmSync(tmp,{force:true})}
}

function rms(pcm){
 let energy=0
 for(let i=0;i<pcm.length;i+=2)energy+=pcm.readInt16LE(i)**2
 return pcm.length?Math.sqrt(energy/(pcm.length/2)):0
}

// A voice that fits in a gap can still be buried in music. Measure the
// original stereo track once, on the source clock. A mid-film hold starts
// three frames before the voice. Only its remaining suffix meets the film.
async function scoreFilter(input,dir,{frames,cues,voice}){
 const windows=[]
 for(const cue of cues){
  // One frame is 2,000 bytes of 24 kHz mono PCM. A hold at the end
  // comes after the original sound so it never offsets the take.
  const skip=cue.pause&&cue.holdAt!==frames?(cue.pause-3)*2000:0
  if(skip<Math.round(cue.seconds*48000))windows.push({cue,skip})
 }
 if(!windows.length)return ''
 const {stdout}=await exec('ffmpeg',['-nostdin','-v','error','-i',input,'-vn',
  '-ar','24000','-ac','2','-t',String(frames/24),'-f','s16le','pipe:1'],
  {encoding:'buffer',maxBuffer:6*1024*1024,timeout:15000})
 let envelope=''
 for(const {cue:c,skip} of windows){
  const take=fs.readFileSync(audio(dir,voice,c.line)).subarray(44+skip)
  // At 24 kHz a stereo source frame occupies 4,000 bytes. Account for
  // the -6 dB narration mix, mono-to-stereo pan and 3 dB of headroom.
  const offset=c.at*4000
  const level=rms(stdout.subarray(offset,offset+2*take.length))
  const speech=rms(take)
  // Some takes end in a few milliseconds of recording noise. Avoid
  // turning the score down for a suffix below about -60 dBFS.
  if(speech<32||level<=.25*speech)continue
  const gain=Math.max(.18,.25*speech/level)
  // The scheduler uses a 200 ms speech guard for every audible suffix.
  // Keep ramps within 150 ms and never stack adjacent attenuation.
  const a=c.at*2000,b=a+take.length
  const ramp=gain+'+'+(1-gain)+'*clip(max('+a+'-n,n-'+b+')/7200,0,1)'
  envelope=envelope?'min('+envelope+','+ramp+')':ramp
 }
 return envelope?",aeval=exprs='val(ch)*("+envelope+")':c=same":''
}

export function makeTrack(dir,events,options={}){
 return buildTrack(dir,events.filter(e=>e.approved===true),options,false)
}

// Offline research only, no HTTP route. The caller cannot pass an edited
// script, a list of shot IDs, an alternate soundtrack or hand-set timings.
export function auditionAgent(dir,out,credit){
 const events=actionBeats(read(dir+'/suggestions.json').events)
 if(events.some(e=>'approved' in e))throw Error('Edited events cannot enter a raw audition')
 return buildTrack(dir,events.filter(e=>e.decision==='PROPOSE'),{out,credit,origin:'agent_audition'},true)
}

async function buildTrack(dir,events,{mode='adaptive',voice='heart',out,credit='',input=dir+'/film.mp4',stop=()=>false,origin='editor'},raw){
 if(!modes.includes(mode)||!['heart','michael'].includes(voice))throw Error('Unknown preference')
 const source=read(dir+'/source.json')
 const {frames,shots}=read(dir+'/survey.json')
 const check=()=>{if(stop())throw Error('Stopped')}
 return trace('Narration timing',async root=>{
  const measured=[]
  for(const e of events){
   check()
   if(!permitted(source,e.line,e.seen))throw Error('Invalid or protected description')
   const seconds=await tool('measure_voice',()=>measure(dir,e.line,voice))
   measured.push({...e,seconds})
  }
  const plan=await tool('find_gaps',()=>(raw?scheduleProposals:schedule)({frames,shots,speech:source.speech},measured,mode))
  plan.origin=origin
  plan.trace=root.spanContext().traceId
  plan.voice=voice
  for(const cue of plan.cues){
   tool(cue.pause?'extend_pause':'use_gap',()=>{},{
    'story.index':cue.index,'story.phase':cue.phase||'main','story.priority':cue.priority,'story.pause_frames':cue.pause,
    'story.at_frame':cue.at,...(cue.pause?{'story.hold_frame':cue.holdAt??cue.at}:{})})
  }
  for(const item of plan.skipped)tool('leave_quiet',()=>{},{'story.index':item.index,'story.reason':item.reason})
  root.setAttributes({'story.mode':mode,'story.voice':voice,'story.origin':origin,'story.lines':plan.cues.length,
   'story.skipped':plan.skipped.length,'story.added_frames':plan.extra,'story.render':!!out})
  check()
  if(out&&plan.cues.length)await tool('render_track',()=>render(input,dir,plan,out,credit,raw))
  return plan
 })
}

async function render(input,dir,{frames,cues,voice,extra},out,credit,raw){
 const args=['-i',input],filters=[],pieces=[],sounds=[],vtt=[]
 const holds=[]
 for(const cue of cues){
  const {pause}=cue,at=cue.holdAt??cue.at
  if(!pause)continue
  if(holds.at(-1)?.at===at)holds.at(-1).pause+=pause
  else holds.push({at,pause})
 }
 // A hold at film end already includes the last piece of the source.
 const segments=holds.at(-1)?.at===frames?holds:[...holds,{at:frames,pause:0}]
 const parts=segments.length
 const split=(kind)=>Array.from({length:parts},(_,i)=>'['+kind+i+']').join('')
 const gain=await scoreFilter(input,dir,{frames,cues,voice})
 const audioFormat='aresample=48000,aformat=channel_layouts=stereo,apad=whole_len='+(frames*2000)+gain
 if(holds.length){
  filters.push('[0:v]split='+parts+split('v'),'[0:a]'+audioFormat+',asplit='+parts+split('a'))
  let start=0
  for(const [i,{at,pause}] of segments.entries()){
   filters.push('[v'+i+']trim=start_frame='+start+':end_frame='+at+',setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop='+pause+'[pic'+i+']')
   // Suppress a click at each inserted break. Fades are eight ms wide
   // and the scheduler keeps both edges away from detected words.
   const ramp=Math.min(384,(at-start)*1000)
   const fadeIn=i?',afade=t=in:ss=0:ns='+ramp:''
   const fadeOut=pause?',afade=t=out:ss='+((at-start)*2000-ramp)+':ns='+ramp:''
   filters.push('[a'+i+']atrim=start_sample='+start*2000+':end_sample='+at*2000+',asetpts=PTS-STARTPTS'+fadeIn+fadeOut+',apad=pad_len='+pause*2000+'[snd'+i+']')
   pieces.push(i)
   start=at
  }
  filters.push(pieces.map(i=>'[pic'+i+']').join('')+'concat=n='+parts+':v=1:a=0,settb=1/24,setpts=N[video]',
   pieces.map(i=>'[snd'+i+']').join('')+'concat=n='+parts+':v=0:a=1[film]')
 }else filters.push('[0:a]'+audioFormat+',atrim=end_sample='+frames*2000+'[film]')
 for(const [i,c] of cues.entries()){
  args.push('-i',audio(dir,voice,c.line))
  filters.push('['+(i+1)+':a]aresample=48000,volume=-6dB,adelay='+Math.round(c.start*48000)+'S:all=1[line'+i+']')
  sounds.push('[line'+i+']')
  vtt.push(time(c.start)+' --> '+time(c.end)+'\n'+c.line.replaceAll('&','&amp;'))
 }
 filters.push('[film]'+sounds.join('')+'amix=duration=first:normalize=0:inputs='+(sounds.length+1)+',alimiter=limit=0.90:level=false:latency=1[mix]')
 const media=['-map_metadata','-1','-metadata','comment='+credit,'-movflags','+faststart']
 const video=holds.length?['-map','[video]','-c:v','libx264','-threads','2','-preset','veryfast','-crf','19','-r','24']:['-map','0:v','-c:v','copy']
 await ff(...args,'-filter_complex',filters.join(';'),...video,'-map','[mix]','-c:a','aac','-b:a','160k',...media,out+'.mp4')
 const {stdout}=await exec('ffprobe',['-v','error','-show_entries','stream=codec_type,nb_frames,duration','-of','json',out+'.mp4'])
 const {streams}=JSON.parse(stdout)
 if(Number(streams.find(s=>s.codec_type==='video')?.nb_frames)!==frames+extra||
   !(Math.abs(Number(streams.find(s=>s.codec_type==='audio')?.duration)-(frames+extra)/24)<.01))throw Error('Render length mismatch')
 await ff('-i',out+'.mp4','-vn','-c:a','copy',...media,out+'.m4a')
 if(raw){
  // Isolate the same measured takes on the listening clock. Nothing is
  // re-synthesized or moved relative to playback in the movie.
  const tracks=cues.map((c,i)=>'['+(i+1)+':a]aresample=48000,volume=-6dB,adelay='+Math.round(c.start*48000)+'S:all=1[cue'+i+']')
  tracks.push('[0:a]'+cues.map((_,i)=>'[cue'+i+']').join('')+'amix=duration=first:normalize=0:inputs='+(cues.length+1)+'[voice]')
  await ff('-f','lavfi','-i','anullsrc=r=48000:cl=mono:d='+(frames+extra)/24,...args.slice(2),
    '-filter_complex',tracks.join(';'),'-map','[voice]','-c:a','aac','-b:a','96k',...media,out+'-voice.m4a')
 }
 fs.writeFileSync(out+'.vtt','WEBVTT\n\n'+vtt.join('\n\n')+'\n')
}
