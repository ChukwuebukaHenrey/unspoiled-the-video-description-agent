// Optional, foreground, owner-only worker for a private web editor without
// GitHub credentials. Only accept a new, explicitly opted-in local upload.
import fs from 'node:fs'
import net from 'node:net'
import {directAccess,dispatchJob,socketPath,maxFilm} from '../../story-gpu.mjs'
import {read} from '../../story-tools.mjs'
import {pathToFileURL} from 'node:url'

export function projectFor(id){
 if(!/^[a-f0-9]{32}$/.test(id))throw Error('Invalid project')
 const dir='.local/'+id
 const file=fs.lstatSync(dir)
 if(!file.isDirectory()||file.uid!==process.getuid()||file.mode&0o077)throw Error('Not a private project')
 for(const name of ['film.mp4','source.json','story.json']){
  const stat=fs.lstatSync(dir+'/'+name)
  if(!stat.isFile()||stat.nlink!==1||stat.size>(name==='film.mp4'?maxFilm:100000))throw Error('Invalid input')
 }
 const state=read(dir+'/story.json')
 if(state.stage!=='gpu_queue'||state.compute!=='kaggle'||state.sample||state.traces?.length!==1||
   ['run.ipynb','dispatch.json','receipt.json','unspoiled-results.json'].some(name=>fs.existsSync(dir+'/'+name)))
  throw Error('Not a new upload')
 return dir
}

export function serve(worker=dispatchJob){
 let current
 const server=net.createServer(client=>{
  if(current)return client.destroy()
  const controller=new AbortController()
  client.once('close',()=>controller.abort())
  client.on('error',()=>client.destroy())
  client.setTimeout(4000,()=>client.destroy())
  let request=''
  client.on('data',async chunk=>{
   request+=chunk.toString()
   if(request.length>33||current)return client.destroy()
   if(!request.endsWith('\n'))return
   current=client
   try{
    const dir=projectFor(request.slice(0,-1))
    const stop=()=>controller.signal.aborted
    stop.signal=controller.signal
    client.setTimeout(3660000)
    const result=await worker(dir,()=>client.write('accepted\n'),stop)
    if(!stop())client.end(result+'\n')
   }catch{client.destroy()}
   finally{current=undefined}
  })
 })
 return server
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(!directAccess())throw Error('A private GitHub connection is required in the operator session.')
 process.umask(0o077)
 fs.mkdirSync('.local',{recursive:true,mode:0o700})
 const server=serve()
 server.listen(socketPath,()=>{
  fs.chmodSync(socketPath,0o600)
  const beat=setInterval(()=>fs.utimesSync(socketPath,new Date(),new Date()),10000)
  server.once('close',()=>clearInterval(beat))
  console.log('Private GPU worker ready. Only explicit submissions start jobs.')
 })
 for(const s of ['SIGINT','SIGTERM'])process.once(s,()=>server.close())
}
