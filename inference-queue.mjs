import {AsyncLocalStorage} from 'node:async_hooks'
// Cancellation belongs to a running job, independent of its model inputs.
// Keep the signal out of cached requests and scoped to this async task.
const cancellation=new AsyncLocalStorage()
export function modelFetch(url,init){
 const signal=cancellation.getStore()
 if(!signal)return globalThis.fetch(url,init)
 signal.throwIfAborted()
 const combined=init?.signal?AbortSignal.any([init.signal,signal]):signal
 return globalThis.fetch(url,{...init,signal:combined})
}
// The two local model servers share the same CPU and memory. Start the
// inference timeout when a request gets a slot, not while it is waiting.
export function oneAtATime(){
 let tail=Promise.resolve()
 return async (task,signal)=>{
  const prior=tail
  let release
  tail=new Promise(resolve=>{release=resolve})
  try{
   await prior
   signal?.throwIfAborted()
   return await cancellation.run(signal,task)
  }finally{release()}
 }
}
export const runInference=oneAtATime()
