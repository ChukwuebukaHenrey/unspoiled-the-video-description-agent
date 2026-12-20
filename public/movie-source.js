// Only the opted-in File object can supply bytes. Neither a filename nor a
// device path is submitted. A seek can withdraw a block while it is in flight.
export const blockSize=512*1024
const token=value=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value)
export async function serveMovie(file,id,signal,request=fetch){
 if(!token(id)||!(file instanceof Blob)||!signal)throw Error('Invalid movie session')
 let attempts=0
 while(!signal.aborted){
  try{
   const poll=await request('/progressive/read',{method:'POST',headers:{'Content-Type':'application/json'},
    redirect:'error',body:JSON.stringify({id}),signal})
   if(!poll.ok)throw Error('Read session lost')
   const part=await poll.json()
   if(signal.aborted)return
   if(!part){attempts=0;continue}
   const {start,end,request:key}=part
   if(!token(key)||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||
      end>file.size||end-start>blockSize)throw new RangeError('Invalid range')
   const sent=await request('/progressive/data',{method:'POST',redirect:'error',
    headers:{'Content-Type':'application/octet-stream','x-session':id,'x-request':key},
    body:file.slice(start,end),signal})
   if(!sent.ok&&sent.status!==409)throw Error('Transfer failed')
   attempts=0
  }catch(error){
   if(signal.aborted)return
   if(error instanceof RangeError||++attempts>3)throw error
   await new Promise(resolve=>setTimeout(resolve,attempts*350))
  }
 }
}
