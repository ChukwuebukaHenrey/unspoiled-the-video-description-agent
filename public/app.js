import {time,descriptions} from './export.js'
const $=s=>document.querySelector(s)
const project=/^#[a-f0-9]{32}$/.test(location.hash)?location.hash.slice(1):''
const media=project?'/projects/'+project+'/':'/'
const library=JSON.parse(localStorage.getItem('unspoiled.library')||'{}')
function persist(){localStorage.setItem('unspoiled.library',JSON.stringify(library))}
const response=await fetch(project?media.slice(0,-1):'/cues')
if(project&&response.status===404){
 delete library[project]
 persist()
 location.replace('/')
 throw Error('Upload missing')
}
const {cues,hosted,protectedName}=await response.json()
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
$('#projects').hidden=!project&&!Object.keys(library).length
for(const [id,title] of Object.entries(library)){
 if(!/^[a-f0-9]{32}$/.test(id)||id===project)continue
 const link=document.createElement('a')
 link.textContent=title
 link.href='#'+id
 $('#history').append(link)
}
if(project){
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
  location.href='/'
 }
}
const approvals=JSON.parse(localStorage.getItem(key)||'{}')
const video=$('video'),line=$('#line'),take=$('#take'),message=$('#message')
let index=0,cue,version=0,result
const buttons=cues.map((c,i)=>{
 const button=document.createElement('button')
 button.title=c.title
 button.onclick=()=>select(i)
 const image=new Image()
 image.src=media+c.id+'.jpg'
 image.alt=c.title
 button.append(image,document.createElement('span'))
 $('.strip').append(button)
 return button
})
function refresh(){
 const count=Object.keys(approvals).length
 $('#progress').textContent=count+' / '+cues.length+' approved'
 $('#export').disabled=!count
 $('#undo').hidden=!approvals[cue.id]
 buttons.forEach((button,i)=>{
  button.setAttribute('aria-current',i===index)
  button.lastChild.textContent=(approvals[cues[i].id]?'✓ ':'')+String(i+1).padStart(2,'0')
 })
}
let visualState='pending',canPlay=false,agentState='idle'
function canApprove(){
 return !!result&&canPlay&&Object.values(result.checks).every(Boolean)&&
  visualState!=='pending'&&agentState!=='pending'&&
  ((visualState==='supported'&&agentState!=='warning')||$('#override').checked)
}
function updateApproval(){
 $('#approve').disabled=!canApprove()
 $('#confirm').hidden=visualState==='pending'||agentState==='pending'||(visualState==='supported'&&agentState!=='warning')
}
const toolNames={limits:'Checked protected names and available time',motion:'Examined changes across frames',detail:'Inspected poses and objects'}
const adviceText={
 KEEP:'Keep the line for human review.',
 REDACT:'Remove the early name.',
 SHORTEN:'Shorten the line to fit the pause.',
 REWRITE:'Check the action and rewrite the line.',
 HOLD:'Evidence is incomplete. Review the clip manually.'
}
async function consultAgent(){
 if(!result||agentState==='pending'||visualState==='pending')return
 const current=version
 const note=$('#agent-message'),button=$('#ask-agent')
 agentState='pending'
 button.disabled=true
 $('#override').checked=false
 note.textContent='Choosing checks and reviewing the draft…'
 $('#tool-list').replaceChildren()
 updateApproval()
 try{
  const r=await fetch('/agent',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({project,id:cue.id,text:result.text,trace:result.trace})})
  if(!r.ok)throw Error()
  const advice=await r.json()
  if(current!==version)return
  for(const step of advice.steps){
   const item=document.createElement('li')
   item.textContent=toolNames[step]
   $('#tool-list').append(item)
  }
  const needsReview=advice.action==='KEEP'&&visualState!=='supported'
  note.textContent=needsReview
   ? 'The agent would keep this line. The visual check still requires your confirmation.'
   : (advice.overridden?'Safety check changed the recommendation. ':'')+adviceText[advice.action]
  agentState=advice.action==='KEEP'?'clear':'warning'
  $('#trace').textContent+=' · Agent review '+advice.trace+' · Proposed '+advice.proposed+' · Final '+advice.action
 }catch{
  if(current!==version)return
  agentState='warning'
  note.textContent='Agent unavailable. Check the local model and render again, or verify the clip manually.'
  button.disabled=false
 }
 if(current===version)updateApproval()
}
$('#ask-agent').onclick=consultAgent
$('#override').onchange=updateApproval
async function verify(current,text,live){
 const card=$('#evidence')
 card.hidden=false
 $('#samples').replaceChildren(...[0,1,2].map(i=>{
  const img=new Image()
  img.alt=['Beginning','Middle','End'][i]+' of the selected cue'
  img.src='/evidence/'+(project?project+'/':'')+cue.id+'-'+i+'.jpg'
  return img
 }))
 $('#visual-state').textContent='CHECKING…'
 $('#explanation').textContent='Comparing the narration with a separate reading of these frames.'
 let data
 try{
  const r=await fetch('/review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({project,id:cue.id,text})})
  if(!r.ok)throw Error()
  data=await r.json()
 }catch{data={status:'unavailable'}}
 if(current!==version)return
 visualState=data.status
 const [title,reason]={
  supported:['MATCH','The model found support in the frames. Check the full clip before approving.'],
  conflict:['CHECK ACTION','The description conflicts with the model’s frame notes. Check the movement and any objects mentioned.'],
  uncertain:['UNCERTAIN','These samples do not establish the full action. Watch the clip to decide.'],
  unavailable:['OFFLINE','No visual result. Review the footage manually or render again to retry.']
 }[visualState]
 $('#visual-state').textContent=title
 $('#explanation').textContent=data.contextMatch
  ? 'The wider scene supports this line. The first check flagged it, so verify the full clip.'
  : reason+(data.contextUnavailable?' The second check was unavailable.':'')
 if(data.trace)$('#trace').textContent+=' · Visual review '+data.trace
 $('#agent').hidden=false
 $('#ask-agent').disabled=false
 $('#agent-message').textContent='Let the model choose which checks to run.'
 if(data.suggestion){
  $('#suggested').textContent=data.suggestion
  $('#replacement').hidden=false
  $('#apply').onclick=()=>{
   if(current!==version)return
   take.value='custom'
   line.value=data.suggestion
   change()
   render(false,true)
  }
 }
 if(live)consultAgent()
 updateApproval()
}

function invalidate(){
 visualState='pending'
 agentState='idle'
 $('#agent').hidden=true
 $('#agent-message').textContent=''
 $('#tool-list').replaceChildren()
 canPlay=false
 $('#override').checked=false
 $('#confirm').hidden=$('#replacement').hidden=$('#evidence').hidden=true
 version++
 result=null
 video.onerror=video.oncanplay=null
 video.pause()
 video.removeAttribute('src')
 video.load()
 $('#approve').disabled=true
 $('#results').replaceChildren()
 $('#trace').textContent=''
 message.textContent='Render this draft to check it.'
 $('#generate').disabled=$('#render').disabled=false
}
function select(i){
 index=i
 cue=cues[i]
 $('#scene').textContent=cue.title
 $('#position').textContent='CUE '+(i+1)+'  /  '+time(cue.start)+'  ·  '+cue.gap.toFixed(2)+'s'
 $('#prev').disabled=!i
 $('#next').disabled=i===cues.length-1
 video.poster=media+cue.id+'.jpg'
 take.value=approvals[cue.id]?'custom':'short'
 line.value=approvals[cue.id]?.text??cue.takes.short??''
 refresh()
 const b=buttons[i]
 $('.strip').scrollLeft=b.offsetLeft-buttons[0].offsetLeft-100
 if(project&&!line.value){
  invalidate()
  message.textContent='Play the original or generate a description.'
  video.src=media+cue.id+'.mp4'
 }else render(false,false)
}
function change(){
 if(approvals[cue.id]){
  delete approvals[cue.id]
  save()
 }
 invalidate()
}
function save(){
 localStorage.setItem(key,JSON.stringify(approvals))
 refresh()
}
line.oninput=()=>{take.value='custom';change()}
take.onchange=()=>{line.value=cue.takes[take.value];change();render(false,false)}
$('#prev').onclick=()=>select(index-1)
$('#next').onclick=()=>select(index+1)
$('#render').onclick=()=>render(false,true)
$('#generate').onclick=()=>{change();render(true,false)}
async function render(live,play){
 invalidate()
 const current=version
 $('#generate').disabled=$('#render').disabled=true
 message.textContent=live?'Generating from three film frames…':'Mixing preview…'
 try{
  const response=await fetch('/evaluate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({project,id:cue.id,text:line.value.trim(),live})})
  if(!response.ok)throw Error(response.status===400?'Use one plain-text line with no brackets.':live?'Live generation failed. Check the local model or choose a saved take.':'Render failed. Check the voice service and retry.')
  const data=await response.json()
  if(current!==version)return
  result=data
  if(live)take.value='live'
  line.value=data.text
  const ok=Object.values(data.checks).every(Boolean)
  message.textContent=(data.first?'Rewritten from '+data.first.seconds+'s. ':'')+(ok?'Listen and verify the action.':'Held for correction.')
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
  verify(current,data.text,live)
  video.onerror=()=>{if(current===version){canPlay=false;message.textContent='Preview unavailable.';$('#approve').disabled=true}}
  if(play)video.play().catch(()=>{if(current===version)message.textContent='Press play on the video to listen.'})
 }catch(e){if(current===version)message.textContent=e.message}
 finally{if(current===version)$('#generate').disabled=$('#render').disabled=false}
}
$('#approve').onclick=()=>{
 if(!canApprove()||result.text!==line.value)return
 approvals[cue.id]={text:result.text,seconds:result.seconds}
 save()
 message.textContent='Approved and saved in this browser.'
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
