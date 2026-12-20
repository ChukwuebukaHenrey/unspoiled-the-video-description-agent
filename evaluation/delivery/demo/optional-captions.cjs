// FFmpeg can mark the only mov_text track as enabled even when its requested
// disposition is zero. The guide already has open captions. Keep the matching
// transcript selectable without covering them on players that honor defaults.
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const fs=require('node:fs')

module.exports=function optionalCaptions(file){
 const tracks=()=>JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries',
  'stream=codec_name:stream_disposition=default,forced','-of','json',file])).streams
 const before=tracks()
 assert.deepEqual(before.map(t=>t.codec_name),['h264','aac','mov_text'])
 assert.equal(before[2].disposition.forced,0)
 if(before[2].disposition.default===0)return

 // Only handle the small, unfragmented MP4 written by this walkthrough.
 // In ISO BMFF the low bit of the tkhd flags is track_enabled.
 const data=fs.readFileSync(file)
 function boxes({start,end},type){
  const hits=[]
  for(let i=start;i<end;){
   const n=data.readUInt32BE(i)
   assert(n>=8&&i+n<=end,'Unexpected MP4 box size')
   if(data.toString('ascii',i+4,i+8)===type)hits.push({start:i+8,end:i+n})
   i+=n
  }
  return hits
 }
 function only(parent,type){
  const found=boxes(parent,type)
  assert.equal(found.length,1,'Expected one '+type)
  return found[0]
 }
 const movie=only({start:0,end:data.length},'moov')
 const list=boxes(movie,'trak')
 const handlers=list.map(track=>{
  const {start,end}=only(only(track,'mdia'),'hdlr')
  assert(end>=start+12)
  return data.toString('ascii',start+8,start+12)
 })
 assert.deepEqual(handlers,['vide','soun','sbtl'])
 const header=only(list[2],'tkhd')
 assert(header.end>=header.start+4)
 const at=header.start+3
 assert.equal(data[at]&1,1)
 const fh=fs.openSync(file,'r+')
 try{
  assert.equal(fs.writeSync(fh,Buffer.from([data[at]&0xfe]),0,1,at),1)
  before[2].disposition.default=0
  assert.deepEqual(tracks(),before)
 }catch(error){
  fs.writeSync(fh,data,at,1,at)
  throw error
 }finally{
  fs.closeSync(fh)
 }
}
