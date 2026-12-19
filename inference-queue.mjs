// The two local model servers share the same CPU and memory. Start the
// inference timeout when a request gets a slot, not while it is waiting.
export function oneAtATime(){
 let tail=Promise.resolve()
 return async task=>{
  const prior=tail
  let release
  tail=new Promise(resolve=>{release=resolve})
  try{
   await prior
   return await task()
  }finally{release()}
 }
}
export const runInference=oneAtATime()
