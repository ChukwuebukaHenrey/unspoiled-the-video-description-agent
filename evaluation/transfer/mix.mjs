// Package the licensed evaluation excerpt from the editor's exported VTT.
// This is a test fixture builder, not an upload or a public rendering endpoint.
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import '../../pipeline.mjs'
import * as S from '@sentry/node'
import {check} from '../../policy.mjs'
import {project} from '../../uploads.mjs'
import {time} from '../../public/export.js'

const run=promisify(execFile)
const [input,exported,registration,voice='heart']=process.argv.slice(2)
assert.ok(['heart','michael'].includes(voice))
const alternate=voice==='michael'
const source=createHash('sha256').update(fs.readFileSync(input)).digest('hex')
assert.equal(source,'af65f4c9b1a694d5dfee3924da46f0aaf14b8e7db9c582725bdfdbf2bdc601df')
const cues=project(JSON.parse(fs.readFileSync(registration)).id)
const vtt=fs.readFileSync(exported,'utf8')
const [header,...blocks]=vtt.trim().split(/\r?\n\r?\n/)
assert.equal(header,'WEBVTT')
assert.equal(blocks.length,4)
const out='data/sample'
fs.mkdirSync(out,{recursive:true})
const temp=fs.mkdtempSync('.local/mix-')
const credit='Sintel (2010) CC BY 3.0 Blender Foundation | https://archive.org/details/Sintel | https://creativecommons.org/licenses/by/3.0/ | Excerpt, adjusted loudness and edited audio description by Unspoiled.'
const media=['-map_metadata','-1','-metadata','comment='+credit,'-movflags','+faststart']
const audio=['-c:a','aac','-b:a','160k','-ar','48000','-t','40']
const ff=(...argv)=>run('ffmpeg',['-nostdin','-loglevel','error','-y',...argv],{timeout:120000})
const stage=(name,fn)=>S.startSpan({op:'media.'+name,name},fn)
const python=async(...args)=>(await run('python',args,{env:{PATH:process.env.PATH,PYTHONPATH:'.deps'},timeout:30000})).stdout
try{
 await S.startNewTrace(()=>S.startSpan({name:'Export described sample',op:'media.export'},async root=>{
  const speech=await stage('check_dialogue',async()=>JSON.parse(await python('detect.py',input)))
  const args=[],filters=[],voices=[],timings=[]
  let last=0
  for(const [i,block] of blocks.entries()){
   const [range,line]=block.split(/\r?\n/)
   const [start,end]=range.split(' --> ')
   const cue=cues.find(c=>time(c.start)===start)
   assert(cue&&cue.start>=last)
   const path=temp+'/'+i+'.wav'
   const seconds=await stage('render_'+voice,async()=>Number(await python('natural.py',path,line,voice)))
   if(!alternate)assert.equal(time(cue.start+seconds),end)
   assert(Object.values(check(cue,line,seconds)).every(Boolean))
   last=cue.start+seconds
   timings.push(start+' --> '+time(last)+'\n'+line)
   assert(!speech.some(([a,b])=>b>cue.start&&a<last))
   args.push('-i',path)
   const delay=Math.round(cue.start*1000)
   filters.push('['+(i+1)+':a]aresample=48000,volume=-6dB,adelay='+delay+':all=1[v'+i+']')
   voices.push('[v'+i+']')
  }
  root.setAttributes({'media.cues':voices.length,'media.overlaps':0,'cue.voice':voice})
  if(alternate)fs.copyFileSync(out+'/original.mp4',temp+'/original.mp4')
  else await stage('prepare_original',()=>ff('-i',input,'-vf','scale=960:-2','-c:v','libx264','-threads','2','-preset','fast','-crf','19',
   '-af','volume=6dB,alimiter=limit=0.9:level=false:latency=1',...audio,...media,temp+'/original.mp4'))
  filters.push('[0:a]volume=6dB[film]')
  filters.push('[film]'+voices.join('')+'amix=duration=first:normalize=0:inputs='+(voices.length+1)+',alimiter=limit=0.9:level=false:latency=1[a]')
  await stage('mix_track',()=>ff('-i',input,...args,'-filter_complex',filters.join(';'),'-map','[a]',...audio,...media,temp+'/narrated.m4a'))
  await stage('mux_video',()=>ff('-i',temp+'/original.mp4','-i',temp+'/narrated.m4a','-map','0:v:0','-map','1:a:0','-c','copy',...media,temp+'/described.mp4'))
  await stage('verify_media',async()=>{
   for(const file of ['original.mp4','described.mp4','narrated.m4a']){
    const info=JSON.parse((await run('ffprobe',['-v','error','-of','json','-show_entries','format=duration:stream=codec_type',temp+'/'+file])).stdout)
    assert(Math.abs(Number(info.format.duration)-40)<.06)
    assert.equal(info.streams.length,file.endsWith('.mp4')?2:1)
    if(alternate&&file==='original.mp4')continue
    fs.copyFileSync(temp+'/'+file,out+'/'+(alternate?'michael.'+file.split('.')[1]:file))
   }
   fs.writeFileSync(out+'/'+(alternate?'michael':'descriptions')+'.vtt','WEBVTT\n\n'+timings.join('\n\n')+'\n')
  })
  console.log('Export',root.spanContext().traceId,voices.length,'cues, no detected speech overlap')
 }))
}finally{
 fs.rmSync(temp,{recursive:true,force:true})
 assert(await S.flush(8000))
}
