import {time,descriptions,repeatsNearby} from './export.js'
const $=s=>document.querySelector(s)
const project=/^#[a-f0-9]{32}$/.test(location.hash)?location.hash.slice(1):''
const phoneDemo=location.hash==='#telephone'
const media=project?'/projects/'+project+'/':'/'
const library=JSON.parse(localStorage.getItem('unspoiled.library')||'{}')
function persist(){localStorage.setItem('unspoiled.library',JSON.stringify(library))}
const response=await fetch(project?media.slice(0,-1):'/cues')
if(project&&response.status===404){
 delete library[project]
 persist()
 location.replace('/studio')
 throw Error('Upload missing')
}
const {cues:allCues,hosted,protectedName,voices,defaultVoice}=await response.json()
const voice=$('#voice')
const options=voices.filter(v=>v!=='classic'||voices.length===1)
const labels={heart:'Heart',michael:'Michael',classic:'Classic'}
for(const v of options)voice.add(new Option(labels[v],v))
const preference=localStorage.getItem('unspoiled.narrator')
let selectedVoice=options.includes(preference)?preference:defaultVoice||options[0]
$('.skip').onclick=e=>{e.preventDefault();$('#line').focus()}
const cues=phoneDemo?allCues.filter(c=>c.id==='V9'):allCues
const key='unspoiled.'+(project||'charade')+'.v1'
window.onhashchange=()=>location.reload()
const dialog=$('dialog')
$('#upload').onclick=()=>dialog.showModal()
$('#close').onclick=()=>dialog.close()
$('#import').onsubmit=async e=>{
 e.preventDefault()
 const file=$('#file').files[0],status=$('#status')
 if(file.size>40*1024*1024){status.textContent='File exceeds 40 MiB.';return}
 const name=$('#protected').value.trim(),reveal=$('#reveal').value
 if(reveal&&!name){status.textContent='Enter a name to use a reveal time.';return}
 $('#analyze').disabled=$('#close').disabled=true
 dialog.oncancel=e=>e.preventDefault()
 status.textContent='Uploading and checking the soundtrack…'
 try{
  const r=await fetch('/upload',{method:'POST',headers:{'Content-Type':'video/mp4',
   'X-Policy':encodeURIComponent(JSON.stringify({name,reveal:reveal?Number(reveal):null}))},body:file})
  const data=await r.json()
  if(!r.ok)throw Error(data.error||'Upload failed.')
  library[data.id]=file.name.replace(/\.mp4$/i,'')||'My video'
  persist()
  location.hash=data.id
 }catch(err){status.textContent=err.message}
 finally{$('#analyze').disabled=$('#close').disabled=false;dialog.oncancel=null}
}
$('#projects').hidden=phoneDemo||(!project&&!Object.keys(library).length)
for(const [id,title] of Object.entries(library)){
 if(!/^[a-f0-9]{32}$/.test(id)||id===project)continue
 const link=document.createElement('a')
 link.textContent=title
 link.href='#'+id
 $('#history').append(link)
}
if(project){
 $('#examples').hidden=true
 $('#workspace').textContent='Uploaded clip'
 $('#source').hidden=true
 $('h1').textContent=library[project]||'My video'
 document.title='Unspoiled · '+$('h1').textContent
 $('#take').hidden=$('label[for=take]').hidden=true
 $('#line').placeholder='Write a short sentence or choose Generate live.'
 $('footer').textContent='Pauses are estimated from speech detection. Confirm the action and listen before approving. '+(protectedName?'Name protection is enabled.':'No protected name supplied.')
 $('#remove').hidden=false
 $('#remove').onclick=async()=>{
  if(!confirm('Delete these clips, previews and approvals?'))return
  if(!(await fetch(media.slice(0,-1),{method:'DELETE'})).ok)return alert('Could not delete this video.')
  localStorage.removeItem(key)
  delete library[project]
  persist()
  location.href='/studio'
 }
}
// Trying a draft in the demo must never change or export an editor's approvals.
const approvals=phoneDemo?{}:JSON.parse(localStorage.getItem(key)||'{}')
// Keep the text from older drafts, but never export a timestamp that was
// measured with a different narrator as if it belonged to the new voice.
const recheck={}
for(const [id,a] of Object.entries(approvals)){
 if(options.includes(a.voice??'classic'))continue
 recheck[id]=a
 delete approvals[id]
}
const video=$('video'),line=$('#line'),take=$('#take'),message=$('#message')
const previewPlay=$('#preview-play'),previewRestart=$('#preview-restart')
function updatePlayback(){
 const ready=video.readyState>=1&&!video.error&&!!video.getAttribute('src')
 previewPlay.disabled=previewRestart.disabled=!ready
 previewRestart.hidden=!ready||document.activeElement!==previewRestart&&(video.ended||video.paused&&!video.currentTime)
 const action=!video.paused&&!video.ended?'Pause preview':video.ended?'Replay preview':video.currentTime>0?'Resume preview':'Play preview'
 if(previewPlay.textContent!==action)previewPlay.textContent=action
}
previewRestart.onblur=updatePlayback
for(const event of ['loadedmetadata','loadeddata','canplay','play','pause','ended','emptied','error','seeked'])video.addEventListener(event,updatePlayback)
async function playPreview(){
 const current=version
 try{await video.play()}
 catch(error){
  if(current!==version||error.name==='AbortError')return
  message.textContent='Preview could not play. Render the draft again to retry.'
  updatePlayback()
 }
}
previewPlay.onclick=()=>{
 if(!video.paused&&!video.ended)video.pause()
 else{if(video.ended)video.currentTime=0;playPreview()}
}
previewRestart.onclick=()=>{video.currentTime=0;playPreview()}
const drafts=phoneDemo?[...document.querySelectorAll('#phone-drafts button')]:[]
if(phoneDemo){
 document.title='Telephone demo · Unspoiled'
 $('#workspace').textContent='Telephone demo'
 document.body.classList.add('telephone')
 $('#phone-demo').textContent='Open full editor'
 $('#phone-demo').href='/studio'
 $('#phone-demo').removeAttribute('aria-label')
 $('#phone-demo').removeAttribute('target')
 $('#phone-drafts').hidden=false
 $('.editor').prepend($('#agent'))
 for(const selector of ['#upload','#export','#take','label[for=take]','#prev','#next','.strip','.timeline','#source'])$(selector).hidden=true
 $('footer').textContent='Approvals last until you leave this demo. Your saved work stays in the full editor.'
 for(const button of drafts)button.onclick=()=>{
  line.value=button.lastElementChild.textContent
  take.value='custom'
  change()
  render(false,false)
 }
}
function updateDrafts(){
 for(const button of drafts)button.setAttribute('aria-pressed',button.lastElementChild.textContent===line.value)
}
let index=0,cue,version=0,result
$('#cue-count').textContent=cues.length
const buttons=cues.map((c,i)=>{
 const button=document.createElement('button')
 button.title=c.title
 button.onclick=()=>select(i)
 const image=new Image()
 image.src=media+c.id+'.jpg'
 image.alt=''
 button.append(image,document.createElement('span'))
 $('.strip').append(button)
 return button
})
function refresh(){
 const count=Object.keys(approvals).length
 $('#progress').textContent=count+' / '+cues.length+' approved'
 $('#export').disabled=!count
 $('#undo').hidden=!approvals[cue.id]
 $('#show-review').hidden=!!approvals[cue.id]||!result
 buttons.forEach((button,i)=>{
  button.setAttribute('aria-current',i===index)
  button.dataset.approved=!!approvals[cues[i].id]
  const number=String(i+1).padStart(2,'0')
  button.setAttribute('aria-label','Scene '+number+', '+cues[i].title+', '+cues[i].gap.toFixed(2)+' seconds'+(approvals[cues[i].id]?', approved':''))
  button.lastChild.textContent=number
  if(approvals[cues[i].id]){
   const check=document.createElement('b')
   check.setAttribute('aria-hidden','true')
   check.textContent='✓ '
   button.lastChild.prepend(check)
  }
 })
}
const renderedLines=new Map()
let repeated=false
let visualState='pending',canPlay=false,agentState='idle'
const passesChecks=checks=>['identity','timing','dialogue','sentence'].every(k=>checks[k]===true)
function canApprove(){
 return !!result&&canPlay&&passesChecks(result.checks)&&
  visualState!=='pending'&&agentState!=='pending'&&agentState!=='blocked'&&
  ((visualState==='supported'&&agentState!=='warning'&&!repeated)||$('#override').checked)
}
function updateApproval(){
 $('#approve').disabled=!canApprove()
 $('#confirm').hidden=visualState==='pending'||visualState==='blocked'||agentState==='pending'||agentState==='blocked'||(visualState==='supported'&&agentState!=='warning'&&!repeated)
 const jump=$('#show-review')
 jump.hidden=!!approvals[cue.id]||!result||visualState==='blocked'
 const checking=agentState==='pending'||visualState==='pending'
 jump.textContent=checking?'Checking…':!$('#confirm').hidden&&!$('#override').checked?'Check footage':'View checks'
 jump.dataset.warning=!checking&&!$('#confirm').hidden&&!$('#override').checked
 jump.setAttribute('aria-controls',agentState==='pending'?'agent':'evidence')
}
$('#show-review').onclick=()=>{
 const target=$('#'+$('#show-review').getAttribute('aria-controls'))
 target.focus({preventScroll:true})
 target.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'})
}
const toolNames={limits:'Checked protected names and available time',motion:'Examined changes across frames',detail:'Inspected poses and objects',
 wide:'4B checked the whole shot',second_opinion:'Requested an independent 9B review',
 track_object:'4B checked the object and its movement separately',track_opinion:'9B followed the object from start to end',
 track_people:'4B checked each person’s posture',posture_opinion:'9B checked who moved in the shot',
 measure_height:'Measured vertical motion after compensating for camera movement'}
const adviceText={
 KEEP:'The observations support this line. Check the clip before approving.',
 REDACT:'Remove the early name.',
 SHORTEN:'Shorten the line to fit the pause.',
 REWRITE:'The agent found a mismatch. Watch the action before rewriting.',
 HOLD:'Evidence is incomplete. Review the clip manually.'
}
const inspectionLabels={motion:'Movement',detail:'Visual detail',wide:'4B · Whole shot',second_opinion:'9B · Second opinion',
 track_object:'4B · Object and motion',track_opinion:'9B · Object in context',
 track_people:'4B · People in the shot',posture_opinion:'9B · Who moved'}
const movementLabels={LOWER:'Lowered',HIGHER:'Raised',RECEIVES:'Received',GIVES:'Given away',SAME:'No change',UNCLEAR:'Unclear'}
const verdictLabels={YES:'Supports draft',NO:'Conflicts with draft',UNKNOWN:'Uncertain'}
const evidenceLabels={YES:'Supported',NO:'Conflict',UNKNOWN:'Unverified'}
const scopeLabels={STILL:'Check a still detail',SEQUENCE:'Check the movement'}
function showInspections(inspections){
 if(!inspections?.length)return
 const root=$('#inspections')
 const warning=document.createElement('p')
 warning.textContent='Model observations can be wrong. Compare them with the clip.'+
  (inspections.some(i=>['track_opinion','posture_opinion'].includes(i.tool))?' The extra checks used frames closer to the start and end of this pause.':
   inspections.some(i=>i.tool==='second_opinion')?' 9B read the same frames independently.':'')
 root.append(warning)
 for(const inspection of inspections){
  const card=document.createElement('section'),title=document.createElement('h3')
  const verdict=document.createElement('span'),list=document.createElement('dl')
  verdict.dataset.verdict=inspection.verdict
  verdict.textContent=['track_object','track_people'].includes(inspection.tool)?'Observation':verdictLabels[inspection.verdict]||'Uncertain'
  title.append(inspectionLabels[inspection.tool]||'Inspection',verdict)
  for(const [key,label] of [['object','Object'],['movement','Movement'],['first','Start'],['last','End'],['action','Action'],
   ['screen',inspection.tool==='detail'?'Pose check':'First check'],['sequence','Movement'],
   ['scope','Evidence needed'],['event','Action check'],['qualifiers','Detail check']]){
   if(!Object.hasOwn(inspection,key))continue
   const term=document.createElement('dt'),value=document.createElement('dd')
   term.textContent=label
   value.textContent=key==='movement'?movementLabels[inspection[key]]||'Unclear':key==='scope'?scopeLabels[inspection[key]]:['screen','sequence','event','qualifiers'].includes(key)?
    evidenceLabels[inspection[key]]||'Unverified':inspection[key]||'Unclear'
   list.append(term,value)
  }
  card.append(title,list)
  if(inspection.height){
   const {direction,pixels,tracked,frames}=inspection.height
   const note=document.createElement('p')
   note.textContent=direction==='UNCLEAR'?'No consistent movement could be measured.':
    'The height labels matched, so the agent checked the footage. A central edge moved '+
    (direction==='LOWER'?'down':'up')+' '+pixels+' pixels across '+tracked+' of '+frames+' frames after camera correction.'
   card.append(note)
  }
  if(inspection.direction){
   const direction=document.createElement('p')
   direction.textContent={OPPOSITE:'The movement appears reversed.',COMPATIBLE:'The direction fits, but the object is unverified.',UNCLEAR:'The direction is unclear.'}[inspection.direction]
   card.append(direction)
  }
  if(inspection.objectUnclear){
   const note=document.createElement('p')
   note.textContent='The first reviewer could not identify the object. Check who has it at the end.'
   card.append(note)
  }
  root.append(card)
 }
}
async function consultAgent(){
 if(!result||agentState==='pending'||visualState==='pending')return
 const current=version
 const note=$('#agent-message'),button=$('#ask-agent')
 agentState='pending'
 button.disabled=true
 button.hidden=phoneDemo
 $('#override').checked=false
 note.textContent='Choosing checks and reviewing the draft…'
 $('#tool-list').replaceChildren()
 $('#inspections').replaceChildren()
 updateApproval()
 try{
  const r=await fetch('/agent',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({project,id:cue.id,text:result.text,trace:result.trace})})
  if(!r.ok)throw Error()
  const advice=await r.json()
  if(current!==version)return
  if(!Object.hasOwn(adviceText,advice.action))throw Error()
  const last=advice.inspections?.at(-1)
  const still=advice.inspections?.some(i=>i.scope==='STILL')
  const tracked=advice.steps.includes('track_object')
  if(advice.action==='KEEP'&&(last?.verdict!=='YES'||
   advice.inspections.some(i=>i.verdict==='NO'||i.event==='NO')||
   (advice.steps.includes('track_people')&&(!advice.steps.includes('posture_opinion')||last.tool!=='posture_opinion'||
    last.event!=='YES'||!advice.inspections.some(i=>i.tool==='track_people'&&i.event==='YES')))||
   (tracked&&(!advice.steps.includes('track_opinion')||last.tool!=='track_opinion'||
    (advice.steps.includes('measure_height')&&(!['HIGHER','LOWER'].includes(last.height?.direction)||
     last.height.direction!==advice.inspections.find(i=>i.tool==='track_object')?.movement))||
    !advice.inspections.some(i=>i.tool==='track_object'&&i.object&&['LOWER','HIGHER','RECEIVES','GIVES'].includes(i.movement))))||
   (still&&(!advice.inspections.some(i=>i.tool==='detail'&&i.screen==='YES')||!advice.steps.includes('second_opinion')))||
   (advice.steps.includes('second_opinion')&&
    (last.tool!=='second_opinion'||last.event!=='YES'||last.qualifiers!=='YES'))))throw Error()
  const blocked=['identity','timing','sentence'].includes(advice.reason)||['REDACT','SHORTEN'].includes(advice.action)
  const needsReview=advice.action==='KEEP'&&visualState!=='supported'
  for(const step of advice.steps){
   const item=document.createElement('li')
   item.textContent=toolNames[step]
   $('#tool-list').append(item)
  }
  showInspections(advice.inspections)
  const recommendation=advice.reason==='sentence'?'Finish the sentence and render it again.':adviceText[advice.action]
  if(advice.proposed==='NOT_RUN')note.textContent=recommendation+' The agent stopped before visual inspection.'
  else if(advice.reason==='unavailable'){
   note.textContent=tracked?'Object tracking is unavailable. Retry or check the clip manually.':
    '9B is unavailable. Try again or review the clip manually before approving.'
   button.hidden=button.disabled=false
  }
  else if(last?.event==='YES'&&last.qualifiers&&last.qualifiers!=='YES')
   note.textContent='The action is supported. Check the descriptive details before approving.'
  else if(needsReview)note.textContent='The agent would keep this line. The visual check still requires your confirmation.'
  else note.textContent=(advice.overridden?'Safety check changed the recommendation. ':'')+recommendation
  agentState=blocked?'blocked':advice.action==='KEEP'?'clear':'warning'
  const proposal=advice.proposed==='NOT_RUN'?'No model call':'Proposed '+advice.proposed
  $('#trace').textContent+=' · Agent review '+advice.trace+' · '+proposal+' · Final '+advice.action
 }catch{
  if(current!==version)return
  agentState='warning'
  note.textContent=visualState==='blocked'?'Agent unavailable. Correct the flagged items and render again.':
   'Agent unavailable. Check the local model and render again, or verify the clip manually.'
  button.hidden=button.disabled=false
 }
 if(current===version)updateApproval()
}
$('#ask-agent').onclick=consultAgent
$('#override').onchange=updateApproval
function showFrames(tracked){
 $('#samples').replaceChildren(...[0,1,2].map(i=>{
  const img=new Image()
  img.alt=['Beginning','Middle','End'][i]+' of the selected cue'+(tracked?', enhanced brightness':'')
  img.src='/evidence/'+(project?project+'/':'')+cue.id+(tracked?'-track':'')+'-'+i+'.jpg'
  return img
 }))
 $('#switch-frames').setAttribute('aria-pressed',tracked)
 $('#switch-frames').onclick=()=>showFrames(!tracked)
}
async function verify(current,text,live,eligible){
 if(phoneDemo&&eligible){
  $('#agent').hidden=false
  $('#ask-agent').hidden=$('#ask-agent').disabled=true
  $('#agent-message').textContent='Checking the clip before asking the agent…'
 }
 const card=$('#evidence')
 card.hidden=false
 $('#switch-frames').hidden=true
 showFrames(false)
 // The agent can explain a failed policy check without giving the draft to a model.
 let data={status:'blocked'}
 if(eligible){
  $('#visual-state').textContent='CHECKING…'
  $('#explanation').textContent='Comparing the narration with a separate reading of these frames.'+
   (project?' A second look at the action can take a few minutes.':'')
  try{
   const r=await fetch('/review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({project,id:cue.id,text})})
   if(!r.ok)throw Error()
   data=await r.json()
  }catch{data={status:'unavailable'}}
 }
 if(current!==version)return
 visualState=data.status
 const [title,reason]={
  blocked:['CORRECTION NEEDED','Visual review is paused. Correct the flagged items and render again to check the action.'],
  supported:['MATCH','The model found support in the frames. Check the full clip before approving.'],
  conflict:['CHECK ACTION','The description conflicts with the model’s frame notes. Check the movement and any objects mentioned.'],
  uncertain:['UNCERTAIN','These samples do not establish the full action. Watch the clip to decide.'],
  unavailable:['OFFLINE','No visual result. Review the footage manually or render again to retry.']
 }[visualState]
 $('#visual-state').textContent=title
 if(data.tracked&&!data.trackingUnavailable&&project){
  $('#switch-frames').hidden=false
  showFrames(true)
 }
 $('#explanation').textContent=data.trackingUnavailable?'The extra check could not finish. Watch the full clip before approving.':
  data.people&&data.status==='supported'?'Both readings support the posture of the person described. Check the full clip before approving.':
  data.people&&data.status==='conflict'?'Check which person moved. Both readings disagree with the description.':
  data.tracked&&data.status==='supported'?'The extra frames support the object and its movement. Check the full clip before approving.':
  data.tracked&&data.status==='conflict'?'Check the object and which way it moves. The new frames show a different action or object.':
  data.contextMatch
  ? 'The wider scene supports this line. The first check flagged it, so verify the full clip.'
  : reason+(data.contextUnavailable?' The second check was unavailable.':'')+(data.withheld?' A suggested rewrite could not be verified within this pause.':'')
 if(data.trace)$('#trace').textContent+=' · Visual review '+data.trace
 $('#agent').hidden=false
 $('#ask-agent').disabled=false
 $('#agent-message').textContent=eligible?'Let the model choose which checks to run.':'Ask the agent to explain why this draft is blocked.'
 if(data.suggestion){
  $('#suggested').textContent=data.suggestion
  $('#replacement').hidden=false
  $('#apply').onclick=()=>{
   if(current!==version)return
   take.value='custom'
   line.value=data.suggestion
   change()
   render(false,true,true)
  }
 }
 if(live||phoneDemo)consultAgent()
 updateApproval()
}

function invalidate(){
 repeated=false
 $('#duplicate').hidden=true
 visualState='pending'
 agentState='idle'
 $('#agent').hidden=true
 $('#agent-message').textContent=''
 $('#tool-list').replaceChildren()
 $('#inspections').replaceChildren()
 updateDrafts()
 canPlay=false
 $('#override').checked=false
 $('#confirm').hidden=$('#replacement').hidden=$('#evidence').hidden=true
 version++
 result=null
 video.onerror=video.oncanplay=null
 video.pause()
 video.removeAttribute('src')
 video.load()
 updatePlayback()
 $('#approve').disabled=true
 $('#show-review').hidden=true
 $('#results').replaceChildren()
 $('#trace').textContent=''
 message.textContent='Render this draft to check it.'
 $('#generate').disabled=$('#render').disabled=false
}
function select(i){
 const navigationFocus=document.activeElement
 index=i
 cue=cues[i]
 $('#scene').textContent=cue.title
 video.setAttribute('aria-label',cue.title+', film excerpt with narration')
 $('#number').textContent=String(i+1).padStart(2,'0')
 $('#position').textContent=time(cue.start).slice(0,8)+'  ·  '+cue.gap.toFixed(2)+'s pause'
 $('#position').title=cue.trimmed?'Adjusted for a camera cut':'Pause start and available time'
 voice.value=approvals[cue.id]?.voice??selectedVoice
 $('#prev').disabled=!i
 $('#next').disabled=i===cues.length-1
 video.poster=media+cue.id+'.jpg'
 const saved=approvals[cue.id]??recheck[cue.id]
 take.value=saved?'custom':'short'
 line.value=saved?.text??cue.takes.short??''
 refresh()
 const b=buttons[i]
 $('.strip').scrollLeft=b.offsetLeft-buttons[0].offsetLeft-100
 if(navigationFocus?.matches('#prev:disabled, #next:disabled'))b.focus({preventScroll:true})
 if(project&&!line.value){
  invalidate()
  message.textContent='Play the original or generate a description.'
  video.src=media+cue.id+'.mp4'
 }else render(false,false)
}
function change(){
 renderedLines.delete(cue.id)
 if(approvals[cue.id]||recheck[cue.id]){
  delete approvals[cue.id]
  delete recheck[cue.id]
  save()
 }
 invalidate()
}
function save(){
 if(!phoneDemo)localStorage.setItem(key,JSON.stringify({...recheck,...approvals}))
 refresh()
}
voice.onchange=()=>{
 selectedVoice=voice.value
 if(!phoneDemo)localStorage.setItem('unspoiled.narrator',selectedVoice)
 change()
 if(line.value.trim())render(false,false)
 else video.src=media+cue.id+'.mp4'
}
line.oninput=()=>{take.value='custom';change()}
take.onchange=()=>{line.value=cue.takes[take.value];change();render(false,false)}
$('#prev').onclick=()=>select(index-1)
$('#next').onclick=()=>select(index+1)
$('#render').onclick=()=>render(false,true)
$('#generate').onclick=()=>{change();render(true,false)}
async function render(live,play,repeatReview=false){
 invalidate()
 const current=version
 $('#generate').disabled=$('#render').disabled=true
 message.textContent=live?'Generating from three film frames…':'Mixing preview…'
 try{
  const response=await fetch('/evaluate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({project,id:cue.id,text:line.value.trim(),live,voice:voice.value})})
  if(!response.ok)throw Error(response.status===400?'Use one plain-text line with no brackets.':live?'Live generation failed. Check the local model or choose a saved take.':'Render failed. Check the voice service and retry.')
  const data=await response.json()
  if(current!==version)return
  result=data
  repeated=project&&repeatsNearby(cues,index,data.text,id=>approvals[id]?.text??renderedLines.get(id))
  $('#duplicate').hidden=!repeated
  if(passesChecks(data.checks))renderedLines.set(cue.id,data.text)
  if(live)take.value='live'
  line.value=data.text
  updateDrafts()
  const ok=passesChecks(data.checks)
  message.textContent=(data.first?'Rewritten from '+data.first.seconds+'s. ':'')+
   (ok?(recheck[cue.id]?'New voice. Listen again before approving.':'Listen and verify the action.'):'Held for correction. Original audio only.')
  const labels={identity:['Protected names',project&&!protectedName?'None set':'Clear','Early name'],timing:['Voice / window',data.seconds.toFixed(2)+'s / '+cue.gap.toFixed(2)+'s'],dialogue:['Speech overlap','None detected','Possible overlap'],sentence:['Ending','Punctuated','Check sentence']}
  for(const [k,passed] of Object.entries(data.checks)){
   const row=document.createElement('div'),value=document.createElement('b')
   const [name,good,bad]=labels[k]
   value.textContent=passed?good:bad||good
   if(!passed)value.className='bad'
   row.append(name,value)
   $('#results').append(row)
  }
  $('#trace').textContent=(hosted?'Sentry configured':'Local SDK')+' · '+data.trace+(data.first?' · First attempt — '+data.first.text:'')
  video.src=media+data.trace+'.mp4'
  video.oncanplay=()=>{if(current===version){canPlay=true;updateApproval()}}
  verify(current,data.text,live||repeatReview,ok)
  video.onerror=()=>{if(current===version){canPlay=false;message.textContent='Preview unavailable.';$('#approve').disabled=true}}
  if(play&&ok)video.play().catch(()=>{if(current===version)message.textContent='Press play on the video to listen.'})
 }catch(e){if(current===version)message.textContent=e.message}
 finally{if(current===version)$('#generate').disabled=$('#render').disabled=false}
}
$('#approve').onclick=()=>{
 if(!canApprove()||result.text!==line.value||result.voice!==voice.value)return
 delete recheck[cue.id]
 approvals[cue.id]={text:result.text,seconds:result.seconds,voice:result.voice}
 save()
 message.textContent=phoneDemo?'Approved for this demo only.':'Approved and saved in this browser.'
}
$('#undo').onclick=()=>{delete approvals[cue.id];save();message.textContent='Approval removed.'}
$('#export').onclick=()=>{
 const out=descriptions(cues,approvals)
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([out],{type:'text/vtt'}))
 a.download=project?'descriptions.vtt':'charade-descriptions.vtt'
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
select(0)
