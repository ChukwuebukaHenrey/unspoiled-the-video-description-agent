// Local owner review only. The standard app has no review directory configured.
import {join,resolve,isAbsolute} from 'node:path'
const names=new Set(['Review.html','Unspoiled.mp4','Unspoiled.srt','Unspoiled.vtt','Transcript.txt',
 'DEV.md','README.md','RECORDING.md','REPORT.md','observation.m4a','feature-listening.m4a','skydive.svg'])
for(const name of ['01-timeout','02-lookup','03-paraphrase','04-tokens','05-follow-up','06-progressive']){
 for(const ext of ['png','txt'])names.add('evidence/'+name+'.'+ext)
}
export function reviewFile(url,directory){
 if(!directory||!isAbsolute(directory)||!url.startsWith('/submission/'))return null
 const name=url.slice('/submission/'.length)
 if(name==='Unspoiled-submission.zip')return resolve(directory)+'.zip'
 return names.has(name)?join(directory,name):null
}
