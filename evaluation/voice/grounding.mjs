// This is an integration check against the live loopback inference service.
// No test doubles or response overrides. Include fresh prompts here.
import assert from 'node:assert/strict'
const url=new URL('/voice/turn',process.env.APP_URL||'http://127.0.0.1:4317')
assert(['localhost','127.0.0.1'].includes(url.hostname))
const probes=[
 ['travel','What did he warn her about traveling?',22,/traveling alone/i,'dialogue'],
 ['weapon','Which object is connected to a dark past in their conversation?',22,/blade/i,'dialogue'],
 ['mind','What is on his mind?',22,/can’t|enough|unknown|can not|not enough|don’t|hasn’t/i,'none'],
 ['title','Remind me of the film title please',22,/Sintel|by the fire/i,'app'],
 ['new wording','Can you fill me in on the scene?',22,/bowl/i,'narration'],
 ['before goal','What is she searching for?',34.21,/not|hasn’t|no one|unknown|enough|can’t/i,'none'],
 ['partial goal','What is she searching for?',34.23,/someone/i,'dialogue'],
 ['revealed goal','What is she searching for?',41.51,/dragon/i,'dialogue'],
 ['indirect risk','What risk did he mention when she was on her own?',22,/traveling alone/i,'dialogue'],
 ['indirect object','Which weapon do they mention when talking about the past?',22,/blade/i,'dialogue']
]
for(const [label,text,time,pattern,source] of probes){
 const start=Date.now()
 const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({item:'bowl',time,text,spoken:false})})
 const answer=await r.json()
 const pass=r.ok&&answer.action==='question'&&pattern.test(answer.reply)&&source===answer.source&&
  (time>=41.5||!/dragon/i.test(answer.reply))
 console.log(JSON.stringify({label,pass,reply:answer.reply,source:answer.source,trace:answer.trace,ms:Date.now()-start}))
 if(!pass)process.exitCode=1
}
