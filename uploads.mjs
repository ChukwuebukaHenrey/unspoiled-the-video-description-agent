import {randomBytes} from 'node:crypto'
import fs from 'node:fs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
const exec=promisify(execFile)
const ff=(...args)=>exec('ffmpeg',['-nostdin','-v','error','-xerror','-threads','2',...args],{timeout:45000,killSignal:'SIGKILL'})
export const maxBytes=40*1024*1024
export const token=/^[0-9a-f]{32}$/
export function project(id){
 if(typeof id!=='string'||!token.test(id))return null
 const dir='.local/'+id
 if(!fs.existsSync(dir+'/project.json'))return null
 return JSON.parse(fs.readFileSync(dir+'/project.json'))
}
// Each selected pause describes a single continuous shot. Round the new
// start inwards so a line cannot be heard before a reveal at the cut.
export function withinShot(window,cuts){
 const end=window.start+window.gap
 const inside=cuts.filter(t=>t>window.start&&t<end)
 if(!inside.length)return window
 const edges=[window.start,...inside,end]
 let best
 for(let i=1;i<edges.length;i++){
  const start=Math.ceil(edges[i-1]*1000-1e-6)/1000
  const gap=Math.floor((edges[i]-start)*1000+1e-6)/1000
  if(gap<1.5||best&&gap<best.gap)continue
  const speech=window.speech===undefined?undefined:+(window.start+window.speech-start).toFixed(3)
  best={start,gap,speech,trimmed:true}
 }
 return best
}
export function gaps(duration,segments,cuts=[]){
 const result=[]
 let cursor=0
 for(const [a,b] of [...segments,[duration+.2,duration]]){
  const end=Math.min(duration,a-.2)
  while(end-cursor>=1.5 && result.length<12){
   const length=end-cursor
   const gap=Math.floor((length>6&&length<7.5?length/2:Math.min(6,length))*1000)/1000
   const window=withinShot({start:cursor,gap,speech:a>=duration?undefined:+(a-cursor).toFixed(3)},cuts)
   if(window)result.push(window)
   cursor=+(cursor+gap).toFixed(3)
  }
  cursor=Math.max(cursor,+(b+.2).toFixed(3))
 }
 return result
}
export class Invalid extends Error{}
function readPolicy(encoded){
 const invalid=()=>new Invalid('Check the protected name and reveal time.')
 let data
 try{data=JSON.parse(decodeURIComponent(encoded??'{}'))}
 catch{throw invalid()}
 if(!data||typeof data!=='object'||Array.isArray(data)||
    Object.keys(data).some(key=>key!=='name'&&key!=='reveal'))throw invalid()
 const {name:raw='',reveal=null}=data
 if(typeof raw!=='string'||raw.length>60)throw invalid()
 const name=raw.trim().normalize('NFC')
 if(name&&(!/\p{L}/u.test(name)||!/^[\p{L} .’'-]+$/u.test(name))||
    reveal!==null&&(!name||!Number.isFinite(reveal)||reveal<0||reveal>60))throw invalid()
 return {name,reveal}
}
function speechIntervals(text,duration){
 const intervals=JSON.parse(text)
 if(!Array.isArray(intervals)||intervals.some((pair,i)=>
  !Array.isArray(pair)||pair.length!==2||!pair.every(Number.isFinite)||
  pair[0]<(i?intervals[i-1][1]:0)||pair[1]<=pair[0]||pair[1]>duration+.25))
  throw Error('Invalid detector result')
 return intervals
}
export async function ingest(req,stage=(_name,fn)=>fn(),continuous=false){
 const {name,reveal}=readPolicy(req.headers['x-policy'])
 const id=randomBytes(16).toString('hex'),dir='.local/'+id
 const input=dir+'/input.mp4',normalized=dir+'/film.mp4'
 fs.mkdirSync(dir,{mode:0o700})
 try{
  let size=0
  const handle=await fs.promises.open(input,'wx')
  try{
   for await(const chunk of req){
    size+=chunk.length
    if(size>maxBytes)throw new Invalid('Choose a file under 40 MiB.')
    await handle.writeFile(chunk)
   }
  }finally{await handle.close()}
  const source=['-protocol_whitelist','file','-f','mov','-enable_drefs','0','-i',input]
  const {stdout}=await stage('inspect_media',()=>exec('ffprobe',['-v','error',...source,'-show_entries','format=duration:stream=codec_type,width,height,duration','-of','json'],{timeout:8000}))
  const {format,streams}=JSON.parse(stdout)
  const video=streams.find(x=>x.codec_type==='video')
  const duration=Number(video?.duration||format?.duration)
  if(!video||!streams.some(x=>x.codec_type==='audio'))throw new Invalid('Include both video and an audio track.')
  if(!(duration>=1.5&&duration<=60&&Number(format.duration)<=60.1))throw new Invalid('Choose a clip between 1.5 and 60 seconds.')
  if(video.width*video.height>2073600)throw new Invalid('Use 1080p or smaller.')
  await stage('normalize',()=>ff(...source,'-map','0:v:0','-map','0:a:0','-map_metadata','-1','-map_chapters','-1','-t',String(duration),
   '-vf','fps=24,scale=960:540:force_original_aspect_ratio=decrease,pad=960:540:(ow-iw)/2:(oh-ih)/2,setsar=1',
   '-c:v','libx264','-threads','2','-preset','veryfast','-pix_fmt','yuv420p','-af','aresample=async=1:first_pts=0,apad','-ac','2','-c:a','aac',normalized))
  fs.unlinkSync(input)
  const speech=await stage('detect_speech',async()=>{
   const {stdout}=await exec('python',['detect.py',normalized],{env:{PATH:process.env.PATH,PYTHONPATH:'.deps'},timeout:20000})
   return speechIntervals(stdout,duration)
  }).catch(()=>{throw new Invalid('Speech analysis is unavailable. Check the detector setup.')})
  const cuts=await stage('detect_cuts',async()=>{
   const {stdout}=await ff('-i',normalized,'-an','-vf',
    'scale=320:180,scdet=t=3.8,metadata=mode=print:key=lavfi.scd.time:file=-','-f','null','-')
   return Array.from(stdout.matchAll(/^lavfi\.scd\.time=([\d.]+)$/gm),m=>Number(m[1]))
  })
  if(continuous){
   // This explicitly selected mode needs the original timeline, including
   // dialogue. Only the normalized copy is retained until project deletion.
   fs.writeFileSync(dir+'/source.json',JSON.stringify({duration,speech,cuts,name,reveal:reveal??61}),{mode:0o600})
   return id
  }
  const windows=await stage('find_pauses',()=>gaps(duration,speech,cuts))
  if(!windows.length)throw new Invalid('No speech-free shot of 1.5 seconds found. Try a longer, quieter shot.')
  const cues=[]
  for(const [i,w] of windows.entries()){
   const base=dir+'/C'+i
   await stage('sample_pause',()=>ff('-ss',String(w.start),'-i',normalized,'-t',String(w.gap+3),'-map','0:v','-map','0:a','-c:a','aac',
    '-c:v','libx264','-threads','2','-preset','veryfast','-movflags','+faststart',base+'.mp4',
    '-vf','fps='+3/w.gap+',scale=320:180','-frames:v','3','-start_number','0',base+'-%d.jpg'))
   for(let j=0;j<3;j++)fs.accessSync(base+'-'+j+'.jpg')
   cues.push({...w,id:'C'+i,title:'Pause '+(i+1),appearance:'Describe the main visible action without guessing identities.',
     name,reveal:reveal??61,takes:{},project:id})
  }
  fs.unlinkSync(normalized)
  fs.writeFileSync(dir+'/project.json',JSON.stringify(cues))
  return id
 }catch(error){
  fs.rmSync(dir,{recursive:true,force:true})
  throw error
 }
}
