// Run from the checkout root after capturing the real upload. The guide voice
// is local Kokoro Michael. The film and its narration come from complete files.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {execFileSync,spawnSync}=require('node:child_process')
const {createHash}=require('node:crypto')
const {createCanvas,loadImage}=require('@napi-rs/canvas')
const {studio}=require('./cards.cjs')
const {resolve,join}=path
const updating=process.argv[2]==='update'
const action=updating?'render':process.argv[2]
assert(['draft','check','voice','render','finish'].includes(action),'Choose draft, check, voice, render, update or finish.')
const testOnly=action==='check'||action==='draft'
const root=resolve('.local/walkthrough')
const part=join(root,testOnly?'rehearsal':updating?'updated':'parts'),voice=join(root,'voice')
for(const dir of [part,voice])fs.mkdirSync(dir,{recursive:true})
const src=join(root,'Elephants-Dream.mp4')
const mix=join(root,'review/result.mp4')
const file=testOnly?join(part,'timing-check.mp4'):resolve(process.env.WALKTHROUGH||join(root,updating?'updated.mp4':'walkthrough.mp4'))
const credit='Elephants Dream © copyright 2006, Blender Foundation / Netherlands Media Art Institute / www.elephantsdream.org. CC BY 2.5 https://creativecommons.org/licenses/by/2.5/. Unspoiled trimmed and resized the excerpt and added synthetic narration and pauses.'
const sha=x=>createHash('sha256').update(x).digest('hex')
const frames=24
const ff=args=>execFileSync('ffmpeg',['-nostdin','-v','error','-y','-filter_complex_threads','1','-filter_threads','1','-threads','2',...args],{stdio:'inherit'})
const probe=f=>JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries','stream=codec_type,duration,nb_frames,avg_frame_rate,sample_rate','-of','json',f])).streams
const cuts=[],captions=[]
let total=0
function clock(t){
 const ms=Math.round(t*1000)
 return new Date(ms).toISOString().slice(11,-1)
}
function say(key,text){
 const spoken=text.replaceAll('Qwen','Quen').replaceAll('4B','four B').replaceAll('9B','nine B')
 const wav=join(voice,key+'-'+sha(spoken).slice(0,10)+'.wav')
 if(!fs.existsSync(wav)&&!testOnly){
  console.log('Guide',key)
  execFileSync('python',['-B','natural.py',wav,spoken,'michael'],{env:{PATH:process.env.PATH,PYTHONPATH:'.deps',OPENBLAS_NUM_THREADS:'1'}})
 }
 const duration=fs.existsSync(wav)?(fs.statSync(wav).size-44)/48000:text.split(' ').length/2.65
 return {wav,duration}
}
function words(t,text,duration,lead){
 // Prefer natural phrase boundaries to fit the optional caption track.
 const parts=text.split(/(?<=[?!.,])\s+(?=[A-Z])|\s+\|\s+/).reduce((a,s)=>{
  if(a.length&&a.at(-1).length+s.length<60)a[a.length-1]+=' '+s
  else a.push(s)
  return a
 },[])
 const chars=parts.reduce((n,s)=>n+s.length,0)
 let start=t+lead
 for(const p of parts){
  const end=start+duration*p.length/chars
  captions.push([start,end,p])
  start=end
 }
}
function chapter(key,{length,pictures,audio,film=false}){
 cuts.push({key,length,pictures,audio,film,start:total})
 total+=length
}
const capture=(kind,name)=>join(root,kind,name+'.png')
function actions(pictures,length){
 // Preserve the keyboard focus changes, button press and scrolls between
 // recorded milestones. Hold the matching high-resolution PNG during pauses.
 const seen=new Map(pictures.map(p=>[p.at,p]))
 for(const [i,a] of pictures.entries()){
  const b=pictures[i+1]
  if(!b||!a.right||path.dirname(a.right)!==path.dirname(b.right))continue
  const dir=path.dirname(a.right),kind=path.basename(dir)
  if(!['capture','review','preview'].includes(kind))continue
  const marks=JSON.parse(fs.readFileSync(join(dir,'marks.json')))
  const start=marks.find(m=>capture(kind,m.name)===a.right)?.ms
  const stop=marks.find(m=>capture(kind,m.name)===b.right)?.ms
  if(!start||!stop||stop<=start||stop-start>5500)continue
  const frames=JSON.parse(fs.readFileSync(join(dir,'frames.json')))
  for(const {file,ms} of frames){
   if(ms<start+80||ms>=stop-90)continue
   const at=a.at+Math.round((b.at-a.at)*(ms-start)/(stop-start))
   if(at>a.at&&at<b.at&&at<length)seen.set(at,{...a,right:join(dir,file),at})
  }
 }
 return Array.from(seen.values()).sort((a,b)=>a.at-b.at)
}
function guide(key,text,graphic,{screens=[],lead=.24,pad=.42,min=0}={}){
 const audio=say(key,text)
 const length=Math.ceil(Math.max(min,audio.duration+lead+pad)*frames)
 const pictures=screens.length?screens.map(([right,at,left=graphic])=>({left,right,at:Math.round(at*length)})):[{left:graphic,at:0}]
 words(total/frames,text,audio.duration,lead)
 chapter(key,{length,pictures:actions(pictures,length),audio:{src:audio.wav,lead}})
}
function sourceCaptions(duration){
 return [[0,1.66,'…phone.  [Telephone rings]'],[1.66,4.42,'Emo, look. I mean, listen.'],[4.42,duration,'[Muffled voices]']]
}
function film(s,key,src,heading,movieCues){
 const streams=probe(src),v=streams.find(s=>s.codec_type==='video')
 assert.equal(v.avg_frame_rate,'24/1')
 const length=Number(v.nb_frames)
 const pictures=[]
 let last=''
 for(const [start,end,text] of movieCues){
  assert(start>=0&&end<=length/frames+.012)
  const at=Math.round(start*frames)
  const left=s.cinema(key+'-'+at,heading,text,'ELEPHANTS DREAM')
  last=left
  pictures.push({left,at})
  captions.push([total/frames+start,total/frames+end,text])
 }
 assert(last)
 chapter(key,{length,pictures,audio:{src},film:true})
}
function traces(s){
 const entries=[
  ['before','The missing\nlift.','An earlier description left out the lift. Sentry showed the agent had detected it. Both writers ran. Neither sentence passed.','EARLIER RUN   /   15-SECOND CLIP'],
  ['diagnostic','Two verbs,\none object.','Replaying just those calls exposed a grammar bug. Our check rejected “lifts and holds out” because the verbs share one object.','EARLIER RUN   /   WRITER CHECK'],
  ['after','The fix.','We fixed the rule and reran both writers. Sentry confirmed the primary writer passed. The rerun reused eight cached observations.','EARLIER RUN   /   CACHED REVIEW']
 ]
 for(const [name,title,text,note] of entries){
  const panel=s.editorial(name,{kicker:'Sentry   /   Agent tracing',title,text,note,theme:'trace'})
  guide(name,text,panel,{screens:[[s.evidencePanel(name),0]],pad:.7})
 }
}
function comparison(s){
 const project='.local/continuity/delivery/b/agent'
 const archive=fs.existsSync(project+'.mp4')?project:'data/sample/agent/telephone'
 assert.equal(sha(fs.readFileSync(archive+'.mp4')),'3f2b37e97ea7ce9a2d1bb29fd2adb699ada8d3bdd9fbc22573e9d3e650450019','Check which version of the automatic test mix is installed.')
 const [first,last]=fs.readFileSync(archive+'.vtt','utf8').trim().split(/\n\n/).slice(1).map(cue=>{
  const [times,line]=cue.split('\n')
  return [...times.split(' --> ').map(t=>t.split(':').reduce((s,n)=>s*60+Number(n),0)),line]
 })
 const text='Here’s a separate test on the longer scene. The agent reused earlier observations. Listen to the full mix, with both lines unedited.'
 guide('comparison',text,s.comparison(text),{lead:.4,pad:.65})
 film(s,'result',archive+'.mp4','SAVED TEST   /   ADAPTIVE MIX',[
  [0,3.55,'[Telephone rings]'],[3.55,4.99,'You’re not paying attention!'],
  [4.99,6.69,'[Telephone rings]'],[6.69,first[0],'I just want to answer the phone.'],
  first,[13.19,15.82,'Emo, look. I mean, listen.'],
  [15.82,last[0],'[Muffled voices]'],last,[last[1],521/24,'[Chattering grows louder]']
 ])
}
function epilogue(s){
 const dir=join(root,'direction'),clip=join(dir,'agent.mp4')
 const read=name=>JSON.parse(fs.readFileSync(join(dir,name+'.json')))
 const report=read('summary'),plan=read('mix')
 const history=JSON.parse(fs.readFileSync(join(__dirname,'traces.json')))
 assert.equal(report.baseline,history.find(r=>r.stage==='invoke_agent Action review').trace)
 assert.equal(report.source,sha(fs.readFileSync(src)))
 assert.equal(report.edits,0)
 assert.equal(report.cues.length,1)
 assert.equal(report.hashes['.mp4'],sha(fs.readFileSync(clip)))
 assert.equal(plan.origin,'agent_audition')
 assert.equal(plan.voice,'heart')
 assert.equal(plan.trace,report.traces.mix)
 assert.equal(plan.frames,127)
 assert.deepEqual(report.cues,plan.cues)
 const [{index,line,start,end}]=plan.cues
 const event=report.decisions.find(d=>d.index===index)
 assert.equal(index,1)
 assert.equal(line,event.line)
 assert.equal(event.decision,'PROPOSE')
 const review=read('review').events[index]
 assert.equal(event.reason,'observed_lift')
 assert.equal(review.motion.verified,true)
 assert.equal(review.contact.action,'LIFT_EXTEND')
 assert.equal(review.recovery.accepted,true)
 assert.equal(review.speaker.verified,true)
 assert.equal(review.line,line)
 assert.match(line,/\b(lifts?|raises?)\b/i)
 assert.match(line,/\b(holds? out|extends?)\b/i)
 assert(start>=event.seen&&start>4.42&&end>start&&end<=plan.duration)
 const text='Second retry. Same five seconds. The agent reused earlier observations to check for a lift.'
 guide('recheck',text,s.comparison(text,plan.duration),{lead:.36,pad:.45})
 film(s,'retry',clip,'SHORT RECHECK   /   UNEDITED MIX',[...sourceCaptions(start),[start,end,line]])
}
async function assemble(cut){
 const {key,pictures,audio,length,film}=cut
 const dir=join(part,key)
 fs.mkdirSync(dir,{recursive:true})
 // Keep the complete original chapters and the original deliverable intact.
 if(updating&&!['recheck','retry'].includes(key)){
  const old=join(root,'parts',key,'part.mov'),copy=join(dir,'part.mov')
  const [video,sound]=probe(old)
  assert.equal(Number(video.nb_frames),length)
  assert.equal(Number(sound.nb_frames),length*2000)
  fs.copyFileSync(old,copy)
  return copy
 }
 const images=[]
 for(const [i,{left,right,at}] of pictures.entries()){
  assert(i===0?at===0:at>pictures[i-1].at)
  const duration=(pictures[i+1]?.at??length)-at
  assert(duration>0)
  let file=left
  if(right){
   const frame=createCanvas(1920,1080),g=frame.getContext('2d')
   g.imageSmoothingQuality='high'
   g.drawImage(await loadImage(left),0,0)
   g.drawImage(await loadImage(right),690,0,1230,1080)
   file=join(dir,'frame-'+i+'.png')
   fs.writeFileSync(file,frame.toBuffer('image/png'))
  }
  images.push({file,duration})
 }
 if(action!=='render'&&action!=='check')return
 const manifest=join(dir,'frames.ffconcat')
 const framePath=f=>'file '+JSON.stringify(f).replaceAll('"',"'")+'\noption framerate 24\n'
 fs.writeFileSync(manifest,'ffconcat version 1.0\n'+images.map(({file,duration})=>framePath(file)+'duration '+(duration/24).toFixed(9)+'\n').join('')+framePath(images.at(-1).file))
 const outfile=join(dir,'part.mov')
 const mute=testOnly&&!film
 const input=mute?['-f','lavfi','-i','anullsrc=cl=stereo:r=48000:d=1']:['-i',audio.src]
 const signature=sha(JSON.stringify([fs.readFileSync(__filename,'utf8'),cut,images.map(row=>sha(fs.readFileSync(row.file))),mute?null:sha(fs.readFileSync(audio.src))]))
 if(fs.existsSync(outfile)&&fs.existsSync(join(dir,'signature'))&&fs.readFileSync(join(dir,'signature'),'utf8')===signature)return outfile
 const samples=length*2000
 const base='[0:v]fps=24,trim=end_frame='+length+',setpts=N/(24*TB),format=yuv420p'
 const video=film?base+'[card];[1:v]scale=1536:864:flags=lanczos,setsar=1,format=yuv420p[clip];[card][clip]overlay=192:80:shortest=1[image]':base+'[image]'
 const speech=film?'':',volume=-5.5dB,adelay='+Math.round(audio.lead*48000)+'S:all=1'
 const audioFilter='[1:a]aresample=48000,aformat=channel_layouts=stereo'+speech+',apad=whole_len='+samples+',atrim=end_sample='+samples+',asetpts=PTS-STARTPTS[sound]'
 console.log(key,(length/24).toFixed(2),'s')
 ff(['-f','concat','-safe','0','-i',manifest,...input,'-filter_complex',video+';'+audioFilter,
  '-map','[image]','-map','[sound]','-c:v','libx264','-threads',testOnly?'1':'2','-crf','16','-preset',testOnly?'ultrafast':'veryfast',
  '-r','24','-video_track_timescale','24000','-movie_timescale','48000','-c:a','pcm_s16le','-map_metadata','-1',outfile])
 const streams=probe(outfile)
 assert.equal(Number(streams[0].nb_frames),length,key)
 assert.equal(Number(streams[1].nb_frames),samples,key)
 fs.writeFileSync(join(dir,'signature'),signature)
 return outfile
}
async function render(){
 const vtt=join(part,'walkthrough.vtt')
 const stamp=captions.map(([a,b,text])=>clock(a)+' --> '+clock(b)+'\n'+text).join('\n\n')
 fs.writeFileSync(vtt,'WEBVTT\n\n'+stamp+'\n')
 const ranges=cuts.map(c=>[clock(c.start/24),c.key,c.length])
 console.log(ranges,'Total',clock(total/24))
 fs.writeFileSync(join(part,'chapters.json'),JSON.stringify(ranges,null,2))
 const parts=[]
 for(const c of cuts){
  const name=await assemble(c)
  if(name)parts.push("file '"+name+"'\nduration "+(c.length/24).toFixed(9))
 }
 if(action!=='render'&&action!=='check')return
 const manifest=join(part,'movie.ffconcat')
 fs.writeFileSync(manifest,'ffconcat version 1.0\n'+parts.join('\n')+'\n')
 finish()
}
function finish(){
 const ranges=JSON.parse(fs.readFileSync(join(part,'chapters.json')))
 const total=ranges.reduce((s,[,,frames])=>s+frames,0)
 const vtt=join(part,'walkthrough.vtt')
 const inputs=['-f','concat','-safe','0','-i',join(part,'movie.ffconcat'),'-i',vtt]
 const filters=[]
 // Measure each PCM guide take and match its loudness to the soundtrack.
 // Film sections stay at unity gain. Concatenate on sample boundaries.
 for(const [i,[,key]] of ranges.entries()){
  const chunk=join(part,key,'part.mov')
  inputs.push('-i',chunk)
  let gain=0
  if(!testOnly&&!['source','result','retry'].includes(key)){
   const reading=spawnSync('ffmpeg',['-hide_banner','-i',chunk,'-vn','-af','ebur128=peak=true','-f','null','-'],{encoding:'utf8'})
   assert.equal(reading.status,0)
   const loudness=Number(reading.stderr.match(/\n\s+I:\s+(-?[\d.]+) LUFS/)[1])
   const peak=Number(reading.stderr.match(/\n\s+Peak:\s+(-?[\d.]+) dBFS/)[1])
   gain=Math.min(7,-24-loudness,-3-peak)
   console.log(key,loudness,'LUFS, adjustment',gain.toFixed(1),'dB')
  }
  filters.push('['+(i+2)+':a]'+(gain?'volume='+gain.toFixed(1)+'dB':'anull')+'[a'+i+']')
 }
 filters.push(ranges.map((_,i)=>'[a'+i+']').join('')+'concat=n='+ranges.length+':v=0:a=1[sound]')
 ff([...inputs,'-filter_complex',filters.join(';'),'-map','0:v','-map','[sound]','-map','1:s','-map_metadata','-1',
  '-c:v','copy','-c:a','aac','-b:a','192k','-c:s','mov_text','-disposition:s:0','0','-metadata:s:s:0','language=eng',
  '-metadata:s:a:0','language=eng','-metadata','title=Unspoiled | Listen first','-metadata','comment='+credit,
  '-movflags','+faststart','-movie_timescale','48000',file])
 require('./optional-captions.cjs')(file)
 const results=probe(file)
 assert.equal(Number(results[0].nb_frames),total)
 assert(Math.abs(Number(results[1].duration)-total/24)<.005)
 assert.equal(results[2].codec_type,'subtitle')
 if(!testOnly)fs.copyFileSync(vtt,join(__dirname,updating?'updated.vtt':'walkthrough.vtt'))
 console.log(file,results)
}
async function main(){
 const s=await studio()
 const intro='Without looking, what does the man do while he speaks?'
 guide('intro',intro,s.intro(intro),{lead:.4,pad:.8})
 film(s,'source',src,'ORIGINAL SOUND',sourceCaptions(127/24))
 const real=fs.existsSync(capture('capture','upload'))
 const screens=(kind,items)=>items.map(([name,at])=>[capture(kind,name),at])
 function app(key,kicker,title,text,note,shots,opts={}){
  const panel=s.editorial(key,{kicker,title,text,note,theme:opts.theme})
  guide(key,text,panel,{screens:shots,...opts})
 }
 app('upload','01   /   Upload','Follow the\naction.','Unspoiled drafts audio descriptions for blind and low-vision listeners. Here we upload those five seconds of film.','LOCAL APP   /   ELEPHANTS DREAM',
  screens(real?'capture':'preview',[['form',0],['chosen',.33],['submit',.59],...(real?[['upload',.83]]:[])]))
 if(testOnly&&!real){
  traces(s)
  const close='A hand holds the receiver out. We still can’t tell if anyone takes it.'
  guide('credits',close,s.credits(close),{min:7})
  return render()
 }
 assert(real,'No upload captured.')
 const evidence=name=>JSON.parse(fs.readFileSync(join(root,'capture',name+'.json')))
 const marks=evidence('marks'),rows=evidence('rows')
 const elapsed=Math.round((marks.find(m=>m.name==='ready').ms-marks.find(m=>m.name==='posted').ms)/1000)
 const display=Math.floor(elapsed/60)+' MIN '+elapsed%60+' S'
 const stages=evidence('stages').filter(s=>!s.status.startsWith('Review the suggestions'))
 const titles={'Inspecting shot':'Scan the\nframes.','Tracking objects':'Track the\nobject.','Choosing tools':'Choose\ntools.',
  'Checking who':'Check the\ngrip.','Checking draft':'Check the\ndraft.'}
 const text='The agent scans for motion during speech. Two local Qwen models compare frames to check who holds what.'
 const times=stages.map(({name,status},i)=>{
  const key=Object.keys(titles).find(k=>status.startsWith(k))
  const title=titles[key]||'Scan the\nframes.'
  const left=s.editorial('analyse-'+i,{kicker:'02   /   Analysis',title,text,note:'WAITS SHORTENED   /   '+display})
  return [capture('capture',name),i/stages.length,left]
 })
 guide('analyse',text,times[0][2],{screens:times,min:stages.length*1.4})
 if(rows.length===2&&rows.every(r=>!r.line)){
  const summary=JSON.parse(fs.readFileSync(join(__dirname,'traces.json')))
  const calls=summary.reduce((n,r)=>n+Object.values(r.models).reduce((a,b)=>a+b,0),0)
  const holds=summary.find(r=>r.stage==='invoke_agent Action review').decisions
  assert.deepEqual(holds.map(h=>h['story.reason']),['not_confirmed','missing_observer'])
  app('inspect','03   /   Review','Two shots.\nNo lines.','Sentry recorded two holds. The first action went unconfirmed. For the second, one model gave no usable answer, even on retry.',
   'LOCAL RUN   /   '+summary.length+' TRACES   /   '+calls+' MODEL CALLS',
   screens('capture',[['ready',0],['played',.11],['suggestion-0',.38],['suggestion-1',.69]]),{min:9.2})
  traces(s)
  comparison(s)
  if(updating)epilogue(s)
  const close='We hear who holds out the receiver. We still can’t tell if anyone takes it.'
  guide('credits',close,s.credits(close),{min:7})
  return render()
 }
 assert(!updating,'The update requires the original two HOLD decisions.')
 app('inspect','03   /   Review','Check the\nsuggestion.','An editor can replay each shot. Look at the man’s hand. He raises the receiver, then holds it out.','LOCAL APP   /   SHOT REVIEW',
  screens('capture',[['ready',0],...rows.map((_,i)=>['suggestion-'+i,(i+1)/(rows.length+1)])]))
 traces(s)
 const vtt=fs.readFileSync(join(root,'review','result.vtt'),'utf8').trim().split(/\n+/)
 const ts=t=>t.split(':').reduce((a,n)=>a*60+Number(n),0)
 const line=vtt[2],index=rows.findIndex(r=>r.line===line)
 assert(index>=0&&vtt.length===3,'Review this new rendition before rebuilding the historical edit.')
 const [start,end]=vtt[1].split(' --> ').map(ts)
 assert(start>4.5&&end>start,'Check the timing of the new movie dialogue and descriptions.')
 app('mix','04   /   Mix','Hear the\nresult.','Back in our short upload, we select one suggestion unchanged. Adaptive playback holds a frame so the description can fit after the dialogue.','LOCAL APP   /   WAITS SHORTENED',
  screens('review',[['line-'+index,0],['checked-'+index,.2],['before-mix',.4],['mixing',.58],['ready',.74]]),{theme:'mix'})
 film(s,'result',mix,'ADAPTIVE MIX   /   UNEDITED LINE',[...sourceCaptions(start),[start,end,line]])
 const close='A hand holds the receiver out. We still can’t tell if anyone takes it.'
 guide('credits',close,s.credits(close),{min:7})
 await render()
}
if(action==='finish')finish()
else main().catch(e=>{console.error(e);process.exitCode=1})
