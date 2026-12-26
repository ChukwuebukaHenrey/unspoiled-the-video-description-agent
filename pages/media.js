// Pages may serve a full 200 for a Range request. These short, bounded clips
// are seekable as local blobs, including in browsers that require 206 for MP4.
const cache=new Map()
export function movie(path){
 if(!path.startsWith('/sample/'))return Promise.resolve(path)
 if(!cache.has(path)){
  const pending=fetch(path).then(async r=>{
   if(!r.ok)throw Error('Film unavailable')
   const b=await r.blob()
   if(!b.size||b.size>3200000)throw Error('Invalid film size')
   return URL.createObjectURL(b)
  }).catch(e=>{cache.delete(path);throw e})
  cache.set(path,pending)
 }
 return cache.get(path)
}
