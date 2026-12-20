// Optional local demo entry point. No model download or external inference.
import fs from 'node:fs'
import {totalmem} from 'node:os'
import {spawn} from 'node:child_process'
import {setTimeout as sleep} from 'node:timers/promises'

const base='.local/demo-model/'
const runtime=base+'runtime/llama-server'
const children=new Set()
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,async()=>{
 try{
  // Let the last recommendation reach the configured trace transport.
  const {flush}=await import('@sentry/node')
  await flush(5000)
 }finally{process.exit(0)}
})
process.on('exit',()=>{for(const child of children)child.kill()})
async function online(port){
 try{
  const r=await fetch('http://127.0.0.1:'+port+'/health',{signal:AbortSignal.timeout(1000)})
  return r.ok&&(await r.json()).status==='ok'
 }catch{return false}
}
async function start(port,model,encoder){
 const weights=base+model+'.gguf',vision=base+encoder+'.gguf'
 if(![runtime,weights,vision].every(f=>fs.existsSync(f))||await online(port))return
 const args=['-m',weights,'--mmproj',vision,'--host','127.0.0.1','--port',String(port),
  '-ngl','0','-c','4096','-np','1','-t','4','--reasoning','off','--no-cache-prompt','--no-warmup',
  '--image-min-tokens','48','--image-max-tokens','96']
 const child=spawn(runtime,args,{stdio:'ignore',env:{PATH:process.env.PATH}})
 children.add(child)
 const down=()=>{children.delete(child);console.warn('Local model unavailable on port '+port+'. Recorded examples remain available.')}
 child.once('error',down)
 child.once('exit',down)
 for(let i=0;i<60&&children.has(child)&&!await online(port);i++)await sleep(300)
}
// Serve the player and recorded clips immediately on wake. Loading the
// optional model weights must not block the preview's HTTP listener.
await import('./server.mjs')

// Keep the editor usable on small CPU machines. Externally managed servers
// on either loopback port are always available to the reviewer.
const ram=Math.min(totalmem(),process.constrainedMemory?.()||Infinity)
const services=[start(18821,'Qwen3VL-4B-Instruct-Q4_K_M','mmproj-Qwen3VL-4B-Instruct-Q8_0')]
if(process.env.UNSPOILED_AGENT_MODEL!=='4B'&&ram>=14*2**30)
 services.push(start(18742,'Qwen3.5-9B-Q4_K_M','mmproj-F16'))
await Promise.all(services)
