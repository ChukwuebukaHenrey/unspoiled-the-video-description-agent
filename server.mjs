import http from 'node:http'
import fs from 'node:fs'
import {cues} from './policy.mjs'
import {evaluate,valid,hosted} from './pipeline.mjs'
const send=(res,code,data)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data))}
let busy=0
http.createServer(async(req,res)=>{
 res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'")
 res.setHeader('X-Content-Type-Options','nosniff')
 const path=req.url
 if(req.method==='GET'){
  if(path==='/cues')return send(res,200,{hosted,cues:cues.map(({name,reveal,appearance,...c})=>c)})
  let file
  if(['/','/app.js','/export.js','/style.css'].includes(path))file=path==='/'?'public/index.html':'public'+path
  if(/^\/V\d{1,2}\.jpg$/.test(path))file='data/frames/'+path.slice(2,-4)+'-1.jpg'
  if(/^\/[a-f0-9]{32}\.mp4$/.test(path))file='.local'+path
  if(!file||!fs.existsSync(file))return send(res,404,{})
  const bytes=fs.readFileSync(file)
  const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'')
  const start=range?Number(range[1]):0,end=Math.min(bytes.length-1,range?.[2]?Number(range[2]):Infinity)
  if(start>end)return send(res,416,{})
  if(range)res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+bytes.length)
  res.writeHead(range?206:200,{'Content-Type':{js:'text/javascript',css:'text/css',html:'text/html',jpg:'image/jpeg',mp4:'video/mp4'}[file.split('.').pop()],'Accept-Ranges':'bytes','Content-Length':end-start+1})
  return res.end(bytes.subarray(start,end+1))
 }
 if(path!='/evaluate'||req.method!=='POST'||req.headers['content-type']!=='application/json')return send(res,400,{})
 if(busy>=3)return send(res,429,{})
 busy++
 try{
  let body=''
  req.setEncoding('utf8')
  for await(const chunk of req){body+=chunk;if(body.length>3000)return send(res,413,{})}
  const {id,text,live}=JSON.parse(body)
  const cue=cues.find(c=>c.id===id)
  if(!cue||(!valid(text)&&live!==true))return send(res,400,{})
  const result=await evaluate(cue,text,live===true)
  send(res,200,result)
 }catch(e){send(res,e instanceof SyntaxError?400:503,{})}finally{busy--}
}).listen(4317,'127.0.0.1',()=>console.log('Unspoiled at http://127.0.0.1:4317'))
