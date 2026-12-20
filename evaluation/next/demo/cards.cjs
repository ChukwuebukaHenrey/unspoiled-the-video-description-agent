// Derived charts from the two real hosted calls. No reconstructed Sentry UI.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict')
const {createCanvas,loadImage,GlobalFonts}=require('@napi-rs/canvas')
const folder=path.join(__dirname,'build')
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'))
const stats=read('evaluation/next/hosted.json'), guide=read(path.join(__dirname,'guide.json'))
const gpu=stats.batches.short, scene=stats.clips.telephone, shot=scene.traces.observed
const detail=read('.local/gpu-short/0/hosted-observed.json')
const mix=read('.local/gpu-short/0/mix.json')
const clip=read('.local/gpu-short/unspoiled-results.json').jobs[0]
const ask=detail.spans.filter(row=>row.op==='gen_ai.chat').sort((a,b)=>a.start_timestamp-b.start_timestamp)
const times=ask.map(row=>(row.end_timestamp-row.start_timestamp).toFixed(2))
assert.equal(detail.traceId,shot.trace)
assert.equal(clip.survey.trace,shot.trace)
assert(Object.values(scene.traces).every(s=>s.remoteMatched&&s.cacheHits===0))
assert.equal(mix.trace,scene.traces.mix.trace)
assert.equal(mix.cues.length,1)
assert.equal(mix.origin,'agent_audition')
assert.equal(clip.suggestions.events[mix.cues[0].index].line,mix.cues[0].line)
assert.equal(mix.cues[0].line,'Bald man holds black object toward seated person.')
assert(ask.every(s=>s.data['story.compute']==='kaggle'&&s.data['gen_ai.request.model']==='Qwen3-VL-4B-Instruct-Q4_K_M'))
assert.deepEqual(times,['107.39','1.62'])
assert.equal(gpu.totalSeconds,366.658)
for(const w of [480,730])assert(GlobalFonts.registerFromPath('.local/walkthrough/dm-'+w+'.woff2','DM'+w))
const ink='#19191b',fg='#f8f8f5',base='#525255',lime='#d4e700',sky='#7acaff',grey='#c0bfbe',violet='#ccb8eb'
async function main(){
 const logo=await loadImage(Buffer.from(fs.readFileSync('public/skydive.svg','utf8').replace('<svg ','<svg width="720" height="720" ')))
 function card(name,tag,color,film=false){
  const c=createCanvas(1920,1080),ctx=c.getContext('2d')
  const box=(x,y,w,h,fill)=>{ctx.fillStyle=fill;ctx.fillRect(x,y,w,h)}
  const text=(s,x,y,size,fill=fg,bold=false,max=1822-x,tracking=-1,center=false)=>{
   ctx.textAlign=center?'center':'left'
   ctx.letterSpacing=tracking+'px'
   ctx.font=size+'px "DM'+(bold?730:480)+'"'
   ctx.fillStyle=fill
   const width=ctx.measureText(s).width
   assert(width<=max+1,name+' text overflow by '+Math.round(width-max)+'px '+s)
   ctx.fillText(s,x,y)
  }
  const save=()=>fs.writeFileSync(path.join(folder,name+'.png'),c.toBuffer('image/png'))
  box(0,0,1920,1080,film?'#100f10':ink)
  const size=film?52:70,x=film?62:94,y=film?16:64
  ctx.drawImage(logo,x,y,size,size)
  text('Unspoiled',x+size+10,y+.8*size,.8*size,fg,true,430,-1.8)
  if(film){
   text(tag,960,57,32,color,true,1000,1,true)
   text('ELEPHANTS DREAM',1512,57,29,grey,true,386,0)
  }else text(tag,98,235,32,color,true,1700,2)
  const speech=(key)=>{
   const lines=guide.find(a=>a[0]===key).slice(1)
   box(98,816,1724,2,base)
   lines.forEach((line,i)=>text(line,98,lines.length===2?908+i*63:951,51,fg,false,1724,-1))
  }
  return {text,box,save,speech,ctx}
 }
 {
  const {text,box,save,speech}=card('cold','FRESH GPU RUN   /   KAGGLE   /   TESLA T4',sky)
  text('A cold start.',88,432,152,fg,true,1718,-7)
  const setup=gpu.setupAndTeardownSeconds
  text(setup.toFixed(1)+' s',96,569,77,sky,true)
  text('Setup and shutdown',98,628,38,grey)
  text(gpu.jobSeconds.toFixed(1)+' s',1200,569,77,lime,true)
  text('Scene analysis job',1202,628,38,grey)
  const w=Math.round(1724*setup/gpu.totalSeconds)
  box(98,674,w-3,32,sky);box(98+w+3,674,1724-w-3,32,lime)
  text('Notebook total    '+gpu.totalSeconds.toFixed(2)+' s     /     Local import and voice rendering excluded',98,768,34,grey,false,1724,0)
  speech('cold');save()
 }
 {
  const {text,box,save,speech}=card('calls','SENTRY TRACE   /   SCENE OBSERVER   /   QWEN3-VL 4B',violet)
  text('Two calls to the same model.',89,371,102,fg,true,1740,-4.5)
  for(const [i,s] of ask.entries()){
   const d=s.data,y=464+i*155,accent=i?lime:sky
   text(i?'Next call':'First call',98,y,43,accent,true)
   text(d['gen_ai.usage.input_tokens']+' input tokens    /    '+d['gen_ai.usage.output_tokens']+' output tokens',420,y,36,grey,false,970,0)
   text(times[i]+' s',1480,y,60,fg,true,341,-2)
   box(98,y+30,1724,22,base);box(98,y+30,Math.round(1724*Number(times[i])/Number(times[0])),22,accent)
  }
  text('Measured call duration    /    Hosted trace '+shot.trace.slice(0,12)+'    /    No cache hits',98,772,34,grey,false,1724,0)
  speech('calls');save()
 }
 {
  const {text,save,speech}=card('listen','ELEPHANTS DREAM   /   ADAPTIVE PLAYBACK',sky)
  text('One line made it.',87,513,147,fg,true,1740,-7)
  text('The other had no safe gap in the dialogue.',97,662,55,grey)
  speech('listen');save()
 }
 const latest=read('.local/gpu-structured/unspoiled-results.json').jobs[0]
 const fixed=read('.local/gpu-structured/0/mix.json')
 const actual=latest.checked.events[1]
 assert.equal(latest.digest,clip.digest)
 assert.equal(fixed.origin,'agent_audition')
 assert.equal(fixed.cues.length,1)
 assert.equal(fixed.cues[0].line,latest.suggestions.events[1].line)
 assert.equal(actual.line,fixed.cues[0].line)
 assert.equal(actual.line,'The bald figure lifts and holds out the telephone receiver.')
 assert.equal(actual.contact.action,'LIFT_EXTEND')
 assert.equal(actual.motion.verified,true)
 assert.deepEqual(actual.motion.views.map(v=>v.action),['RAISED','RAISED'])
 assert(!latest.spans.some(s=>s.name.startsWith('Reuse ')))
 assert(actual.steps.includes('inspect_lift'))
 const views=latest.contacts.records[0].views
 assert.deepEqual(views.map(v=>[v.role,v.facts.state]),[['review','EXTEND'],['primary','LIFT']])
 assert(views.every(v=>v.facts.line.includes('telephone receiver')))
 assert(read('.local/gpu-structured/2/mix.json').cues.some(c=>c.line.includes('cage')))
 function cinema(name,heading,accent,cue){
 const words=[[0,'…phone.  [Telephone rings]'],[1.66,'Emo, look. I mean, listen.'],[4.42,'[Muffled voices]'],[cue.start,cue.line]]
 words.forEach(([,s],i)=>{
  const {text,save}=card(name+'-'+i,heading,accent,true)
  text(s,960,1022,44,fg,true,1780,-.5,true);save()
 })
 fs.writeFileSync(path.join(folder,name+'.json'),JSON.stringify(words.map(([s,t],i)=>[s,words[i+1]?.[0]??cue.end,t])))
 }
 cinema('clip','GPU TEST   /   UNEDITED MIX',sky,mix.cues[0])
 cinema('rerun','FRESH GPU RERUN   /   UNEDITED MIX',lime,fixed.cues[0])
 {
  const {text,save,speech}=card('review','ACTION REVIEW   /   WHAT CHANGED',lime)
  text('The lift disappeared.',90,418,128,fg,true,1740,-6)
  text('4B DRAFT',100,523,30,sky,true,1720,2)
  text('“'+clip.planned.events[1].line+'”',99,596,53)
  text('9B REVISION   /   SPOKEN',100,681,30,violet,true,1720,2)
  text('“'+mix.cues[0].line+'”',99,752,53)
  speech('review');save()
 }
 {
  const {text,box,save,speech}=card('recovered','FRESH GPU RERUN   /   SAME FIVE SECONDS',lime)
  text('Check the motion again.',89,382,118,fg,true,1740,-5)
  text('4B    /    LIFT',100,480,32,sky,true,1720,2)
  text('“'+views[1].facts.line+'”',99,550,50)
  text('9B    /    EXTEND',100,632,32,violet,true,1720,2)
  text('“'+views[0].facts.line+'”',99,701,50)
  text('Three frames rechecked    /    Both models confirmed the lift',98,773,34,lime,true,1724,0)
  speech('recovered');save()
 }
 {
  const {text,box,save}=card('credits','EDITOR REVIEW',lime)
  text('The lift is back.',94,379,100,fg,true,1730,-4)
  text('In another film, the agent invented a cage.',98,474,57,fg,false,1720,-1.2)
  text('An editor must approve each line before export.',98,555,57,fg,false,1720,-1.2)
  box(98,623,1724,2,base)
  text('Elephants Dream',98,715,48,fg,true)
  text('© copyright 2006, Blender Foundation / Netherlands Media Art Institute / www.elephantsdream.org',98,788,33)
  text('CC BY 2.5   •   https://creativecommons.org/licenses/by/2.5/',98,852,32,sky)
  text('Unspoiled trimmed and resized the clip and added pauses and synthetic narration.',98,916,33)
  text('Kokoro voices   /   Michael guides the demo. Heart describes the film.',98,995,30,grey)
  save()
 }
}
main().catch(e=>{console.error(e);process.exitCode=1})
