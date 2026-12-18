// Optional local demo entry point. No model download or external inference.
import fs from 'node:fs'
import {spawn} from 'node:child_process'
import {setTimeout as sleep} from 'node:timers/promises'

const base='.local/demo-model/'
const runtime=base+'runtime/llama-server'
const weights=base+'Qwen3VL-4B-Instruct-Q4_K_M.gguf'
const vision=base+'mmproj-Qwen3VL-4B-Instruct-Q8_0.gguf'
async function online(){
 try{
  const r=await fetch('http://127.0.0.1:18821/health',{signal:AbortSignal.timeout(1000)})
  return r.ok&&(await r.json()).status==='ok'
 }catch{return false}
}
if(!await online()&&[runtime,weights,vision].every(f=>fs.existsSync(f))){
 const args=['-m',weights,'--mmproj',vision,'--host','127.0.0.1','--port','18821',
  '-ngl','0','-c','4096','-np','1','-t','4','--reasoning','off','--no-cache-prompt',
  '--image-min-tokens','48','--image-max-tokens','96']
 const child=spawn(runtime,args,{stdio:'ignore',env:{PATH:process.env.PATH}})
 let stopped=false
 const down=()=>{stopped=true;console.warn('Local model unavailable. Recorded examples remain available.')}
 child.once('error',down)
 child.once('exit',down)
 process.on('exit',()=>{if(!stopped)child.kill()})
 for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>process.exit(0))
 for(let i=0;i<60&&!stopped&&!await online();i++)await sleep(300)
}
await import('./server.mjs')
