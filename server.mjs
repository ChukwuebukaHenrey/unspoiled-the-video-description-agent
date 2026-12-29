import {handleStory,storyFile} from './story-http.mjs'
import {handleVoice} from './voice-http.mjs'
import {handleProgressive} from './progressive-http.mjs'
import {reviewFile} from './submission/preview.mjs'
import http from 'node:http'
import fs from 'node:fs'
import {denyMovieTransfer} from './transfer-policy.mjs'
const uploads=process.env.UNSPOILED_ALLOW_UPLOADS==='1'
import {createHash} from 'node:crypto'
import {agentReview,reportFailure,evaluate,valid,hosted,verifyVisual,importProject,voices,defaultVoice} from './pipeline.mjs'
const send=(res,code,data)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data))}
import {project,Invalid,maxBytes} from './uploads.mjs'
let busy=0,importing=false
// Bind a recommendation to the actual measured render, never to a client duration.
// Keep no narration text or user-supplied filenames in this bounded index.
const renders=new Map()
const fingerprint=(cue,line)=>createHash('sha256').update(JSON.stringify([cue.project,cue.id,line])).digest('hex')
function manifest(list){
 return {hosted,voices,defaultVoice,protectedName:!!list[0].name,cues:list.map(({name,reveal,appearance,project,...c})=>c)}
}
http.createServer(async(req,res)=>{
 res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'")
 res.setHeader('X-Content-Type-Options','nosniff')
 const path=req.url
 res.setHeader('Cache-Control','no-store')
 if(path==='/transfer-policy'&&req.method==='GET')return send(res,200,{uploads})
 if(denyMovieTransfer(req,uploads))return send(res,403,{error:uploads?'Confirm the transfer on this site first.':'Movie uploads are disabled on this server.'})
 if(path.startsWith('/voice/'))return handleVoice(req,res,send)
 if(path.startsWith('/progressive/'))return handleProgressive(req,res,send)
 if(path==='/watch'){
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self'; script-src 'self'; media-src 'self' blob:; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
  res.setHeader('Permissions-Policy','microphone=(self), camera=(), geolocation=()')
  res.setHeader('Referrer-Policy','no-referrer')
 }
 if(path.startsWith('/stor'))res.setHeader('Referrer-Policy','no-referrer')
 if(path.startsWith('/stories')&&(req.method!=='GET'||!path.includes('.'))){
  try{return await handleStory(req,res,send)}
  catch{return send(res,503,{error:'Unable to process this clip.'})}
 }
 if(path==='/upload'&&req.method==='POST'&&req.headers['content-type']==='video/mp4'){
  if(importing)return send(res,429,{error:'Another video is processing. Try again shortly.'})
  if(Number(req.headers['content-length'])>maxBytes)return send(res,413,{error:'Choose a file under 40 MiB.'})
  importing=true
  try{return send(res,201,await importProject(req))}
  catch(e){return send(res,422,{error:e instanceof Invalid?e.message:'Cannot read this MP4. Try another video.'})}
  finally{importing=false}
 }
 const match=/^\/projects\/([a-f0-9]{32})(?:\/(C\d{1,2}\.jpg|(?:C\d{1,2}|[a-f0-9]{32})\.mp4))?$/.exec(path)
 if(match&&!match[2]){
  const list=project(match[1])
  if(!list)return send(res,404,{})
  if(req.method==='GET')return send(res,200,manifest(list))
  if(req.method==='DELETE'){
   fs.rmSync('.local/'+match[1],{recursive:true,force:true})
   return send(res,200,{})
  }
 }
 if(req.method==='GET'){
  let file=storyFile(path)
  if(path==='/story')file='public/story.html'
  if(['/story.js','/story.css'].includes(path))file='public'+path
  if(path==='/comparison')file='public/comparison.html'
  if(path==='/hybrid')file='public/hybrid.html'
  if(path==='/hybrid.css')file='public/hybrid.css'
  if(['/comparison.js','/comparison.css','/comparison.json'].includes(path))file='public'+path
  const still=/^\/stills\/([A-D]-[012]\.jpg)$/.exec(path)
  if(still)file='evaluation/evidence/holdout/'+still[1]
  const frame=/^\/evidence\/([a-f0-9]{32})\/(C\d{1,2}(?:-track)?)-([012])\.jpg$/.exec(path)
  if(frame&&project(frame[1]))file='.local/'+frame[1]+'/'+frame[2]+'-'+frame[3]+'.jpg'
  if(match&&match[2]&&project(match[1]))file='.local/'+match[1]+'/'+match[2].replace('.jpg','-1.jpg')
  if(path==='/')file='public/home.html'
  if(path==='/studio')file='public/index.html'
  if(path==='/listen')file='public/listen.html'
  if(path==='/watch')file='public/watch.html'
  const review=reviewFile(path,process.env.UNSPOILED_REVIEW_KIT)
  if(review){
   if(!fs.existsSync(review)||!fs.lstatSync(review).isFile())return send(res,404,{})
   res.setHeader('Referrer-Policy','no-referrer')
   if(review.endsWith('.zip'))res.setHeader('Content-Disposition','attachment; filename="Unspoiled-submission.zip"')
   file=review
  }
  if(['/movie-source.js','/progressive.js','/transfer-policy.js'].includes(path))file='public'+path
  if(['/watch.js','/watch.css','/voice-mic.js','/voice-intent.js','/voice-library.js','/voice-captions.js'].includes(path))file='public'+path
  if(path==='/agent-listen')file='data/sample/agent/listen.html'
  if(path==='/listen-check')file='data/sample/gpu/listen.html'
  if(path==='/listen-check.js')file='public/listen-check.js'
  if(/^\/sample\/gpu\/GPU-[123]\.m4a$/.test(path))file='data'+path
  if(['/agent-listen.js','/agent-listen.css'].includes(path))file='public'+path
  if(/^\/sample\/agent\/(?:bowl|telephone|meadow|llamigos|short|grip)(?:-voice\.m4a|\.(?:mp4|m4a|vtt))$/.test(path))file='data'+path
  if(path==='/visual-review'){
   file='public/visual-review.html'
   res.setHeader('Referrer-Policy','no-referrer')
   res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; frame-ancestors 'none'; base-uri 'none'")
  }
  if(['/listen.css','/listen.js'].includes(path))file='public'+path
  if(/^\/sample\/modes\/(?:index\.json|(?:adaptive|standard|extended)-(?:heart|michael)\.(?:mp4|m4a|vtt))$/.test(path))file='data'+path
  if(/^\/sample\/(?:original\.mp4|(?:described\.mp4|descriptions\.vtt|narrated\.m4a)|michael\.(?:mp4|m4a|vtt))$/.test(path))file='data'+path
  if(['/app.js','/export.js','/style.css','/home.css','/home.js','/skydive.svg','/legacy.js'].includes(path)||
     /^\/home\/[a-zA-Z0-9_-]+\.(?:woff2|svg|png|jpg|webp|mp4|avif)$/.test(path))file='public'+path
  if(!file||!fs.existsSync(file))return send(res,404,{})
  const bytes=fs.readFileSync(file)
  if(review?.endsWith('.html')){
   const script=bytes.toString().match(/<script>([\s\S]*?)<\/script>/)?.[1]
   if(!script)return send(res,404,{})
   const hash=createHash('sha256').update(script).digest('base64')
   res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-"+hash+"'; media-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
  }
  const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'')
  const start=range?Number(range[1]):0,end=Math.min(bytes.length-1,range?.[2]?Number(range[2]):Infinity)
  if(start>end)return send(res,416,{})
  if(range)res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+bytes.length)
  res.writeHead(range?206:200,{'Content-Type':{js:'text/javascript',json:'application/json',css:'text/css',html:'text/html',jpg:'image/jpeg',mp4:'video/mp4',woff2:'font/woff2',svg:'image/svg+xml',png:'image/png',webp:'image/webp',avif:'image/avif',vtt:'text/vtt',m4a:'audio/mp4',md:'text/plain; charset=utf-8',txt:'text/plain; charset=utf-8',srt:'application/x-subrip',zip:'application/zip'}[file.split('.').pop()],'Accept-Ranges':'bytes','Content-Length':end-start+1})
  return res.end(bytes.subarray(start,end+1))
 }
 if(!['/evaluate','/review','/agent'].includes(path)||req.method!=='POST'||req.headers['content-type']!=='application/json')return send(res,400,{})
 if(busy>=3)return send(res,429,{})
 busy++
 try{
  let body=''
  req.setEncoding('utf8')
  for await(const chunk of req){body+=chunk;if(body.length>3000)return send(res,413,{})}
  const {id,text,live,project:pid,trace,voice=defaultVoice}=JSON.parse(body)
  if(!voices.includes(voice))return send(res,400,{})
  const cue=typeof pid==='string'&&/^[a-f0-9]{32}$/.test(pid)&&project(pid)?.find(c=>c.id===id)
  if(!cue||(!valid(text)&&(live!==true||path!=='/evaluate')))return send(res,400,{})
  if(path==='/agent'){
   const render=renders.get(trace)
   if(!render||render.hash!==fingerprint(cue,text))return send(res,409,{})
   const advice=await agentReview(cue,text,render.seconds)
   return send(res,200,advice)
  }
  const result=path==='/review'?await verifyVisual(cue,text):await evaluate(cue,text,live===true,voice)
  if(path==='/evaluate'){
   renders.set(result.trace,{hash:fingerprint(cue,result.text),seconds:result.seconds})
   if(renders.size>128)renders.delete(renders.keys().next().value)
  }
  send(res,200,result)
 }catch(e){
  if(!(e instanceof SyntaxError))reportFailure(path==='/agent'?'agent review':path==='/review'?'visual review':'narration',e)
  send(res,e instanceof SyntaxError?400:503,{})
 }finally{busy--}
}).listen(Number(process.env.PORT||4317),process.env.HOST||'127.0.0.1',()=>console.log('Unspoiled ready'))
