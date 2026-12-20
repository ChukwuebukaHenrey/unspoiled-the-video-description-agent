const $=s=>document.querySelector(s)
const status=$('#status'),form=$('#upload-clip'),review=$('#review'),film=$('#film')
const make=$('#make'),message=$('#message')
const output=$('#output'),retry=$('#retry-progress')
const compute=$('#compute-option'),gpu=$('#gpu'),remoteNote=$('#remote-note')
const samples=$('#samples'),exampleButtons=[...samples.querySelectorAll('[data-example]')]
const receiptForm=$('#receipt-form'),archive=$('#archive'),receiptMessage=$('#receipt-message')
let id,loaded=false,timer,end,shotButton,rendering=false,pollRevision=0
const base=()=>'/stories/'+id
const json=async(path,options,allowEmptyAccepted=false)=>{
 const response=await fetch(path,options).catch(()=>{throw Error('Could not reach the workspace. Check your connection and try again.')})
 if(allowEmptyAccepted&&response.status===202)return
 const data=await response.json().catch(()=>null)
 if(!response.ok||!data)throw Object.assign(Error(data?.error||'Clip unavailable. Try again.'),{status:response.status})
 return data
}
// Permission applies to one upload. Never persist or restore it with the
// listening preferences, including on a browser back/forward restoration.
function clearCompute(){
 gpu.checked=false
 gpu.disabled=compute.hidden||!$('#file').files.length||form.querySelector('button').disabled
}
$('#file').addEventListener('change',clearCompute)
window.addEventListener('pageshow',clearCompute)
json('/stories/compute').then(config=>{
 compute.hidden=config.kaggle!==true
 clearCompute()
 for(const button of exampleButtons)
  button.hidden=!Array.isArray(config.samples)||!config.samples.includes(button.dataset.example)
 samples.hidden=!!id||exampleButtons.every(button=>button.hidden)
}).catch(()=>{}) // Optional service. CPU analysis stays available.
function busy(value){
 form.querySelector('button').disabled=value
 for(const button of exampleButtons)button.disabled=value
 clearCompute()
}
for(const button of exampleButtons)button.onclick=async()=>{
 if(id||button.disabled||button.hidden)return
 busy(true)
 samples.after(status)
 status.textContent='Opening the saved example…'
 try{
  const data=await json('/stories/example/'+button.dataset.example,
   {method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
  history.replaceState(null,'','#'+data.id)
  open(data.id)
 }catch(e){status.textContent=e.message;busy(false)}
}
for(const [field,key] of [['#mode','unspoiled.mode'],['#voice','unspoiled.narrator']]){
 const el=$(field)
 try{const saved=localStorage.getItem(key);if([...el.options].some(o=>o.value===saved))el.value=saved}catch{}
 el.onchange=()=>{try{localStorage.setItem(key,el.value)}catch{}}
}
const fragment=id=>$(id).content.firstElementChild.cloneNode(true)
let cueNumber=0
function insert(section,e,blank=false,lead=false){
 const row=fragment('#cue'),time=row.querySelector('.seen'),line=row.querySelector('.line')
 const check=row.querySelector('[type=checkbox]')
 const action=lead?'approach':e.lead&&!blank?'handoff':'action '+(section.querySelectorAll('.cue').length+1)
 const label='Shot '+(e.index+1)+', '+action
 row.setAttribute('aria-label',label)
 check.setAttribute('aria-label','I checked this line, '+label)
 row.dataset.index=e.index
 if(lead)row.dataset.phase='lead'
 else if(e.lead&&!blank)row.dataset.phase='handoff'
 if(row.dataset.phase)row.querySelector('.line-label').textContent=lead?'Approach description':'Handoff description'
 time.min=e.begin
 time.max=(e.end-.001).toFixed(3)
 time.value=blank?e.begin:e.seen
 line.value=blank?'':e.line||''
 const side=row.querySelector('.side-check')
 side.id='side-check-'+(++cueNumber)
 const flagSide=()=>{
  const warn=/\b(?:left|right)[ -](?:hand(?:ed)?|arm|palm|wrist|fingers?|fist|glove|elbow)\b|\b(?:switches|changes) hands\b|\b(?:other|opposite) hand\b/i.test(line.value)
  side.hidden=!warn
  for(const control of [line,check]){
   if(warn)control.setAttribute('aria-describedby',side.id)
   else control.removeAttribute('aria-describedby')
  }
 }
 flagSide()
 row.querySelector('.priority').value=e.priority||'main'
 for(const input of row.querySelectorAll('input:not([type=checkbox]),select'))input.oninput=()=>{
  if(input===line)flagSide()
  line.setCustomValidity('')
  if(check.checked)message.textContent=label+' changed. Check the line again to include it.'
  check.checked=false
 }
 section.querySelector('.add').before(row)
 if(blank)line.focus()
}
const checked=()=>[...review.querySelectorAll('[type=checkbox]:checked')].map(el=>el.closest('.cue'))
function entries(rows){
 return rows.map(c=>({
  index:Number(c.dataset.index),line:c.querySelector('.line').value.trim(),seen:c.querySelector('.seen').valueAsNumber,
  priority:c.querySelector('.priority').value,approved:true,phase:c.dataset.phase
 }))
}
function update(){
 const count=checked().length
 make.disabled=rendering||!count
 make.textContent=rendering?'Mixing…':'Mix checked lines ('+count+')'
}
review.oninput=e=>{
 if(e.target.type==='checkbox'&&!rendering)message.textContent=''
 update()
}
film.onplay=()=>output.pause()
output.onplay=()=>film.pause()
film.onerror=()=>{status.textContent='The original clip could not play. Check your connection before reviewing.'}
output.onerror=()=>{$('#summary').textContent='The preview could not play. Try the downloads below.'}
film.ontimeupdate=()=>{
 if(film.currentTime>=end){
  film.pause()
  end=undefined
  if(document.activeElement===film)shotButton.focus()
 }
}
function showEvents(events){
 for(const e of events){
  const card=fragment('#shot')
  card.querySelector('h3').textContent='Shot '+(e.index+1)+' · '+e.begin.toFixed(2)+'–'+e.end.toFixed(2)+' s'
  const seek=card.querySelector('.seek')
  seek.setAttribute('aria-label','Play shot '+(e.index+1))
  card.querySelector('.add').setAttribute('aria-label','Add another action to shot '+(e.index+1))
  seek.onclick=()=>{
   shotButton=seek
   film.currentTime=e.begin
   end=e.end
   film.focus()
   film.play().catch(()=>{status.textContent='Press play to review the scene.'})
  }
  const label={PROPOSE:'Suggested line. Check the action before mixing.',QUIET:'The agent chose silence.',HOLD:'Needs review. No line selected.'}
  const reason={
   verified_fact:'Check the object and the direction it moves.',
   not_confirmed:'The second view could not verify the draft.',
   agent_choice:'The agent did not find a clear enough action.',
   trajectory_uncertain:'The views did not establish the movement clearly enough to describe it.',
   speech_only:'The only reported action was speaking.',
   unverified_work:'The views did not confirm how the object was used.',
   observed_contact:'Check which person holds the item at the end.',
   observed_work:'Check the tool, what it acts on and the direction of the movement.',
   observed_participants:'Check who started the action and who still holds the object.',
   observed_posture:'Check when the new posture becomes visible.',
   observed_lift:'Check that the object rises before the holder extends it.',
   missing_observer:'There was no usable second view of this object.',
   unconfirmed_release:'Check whether the first person let go.',
   repeated_transfer:'Check whether the same exchange is shown twice.',
   no_movement:'The reviewers could not confirm a new action.',
   verified_possession:'Both views show who holds the item. Check how it got there.',
   verified_reach:'Check who reaches for the item and what stays in the other person’s hands.',
   unconfirmed_subject:'The views did not agree on who or what was in the shot.',
   different_state:'The views disagree on whether the item changed hands.',
   unsupported_line:'The object description needs a second look.',
   different_implement:'Check which object was used and which was held.',
   single_view:'Only one model could read the shot. Please check the film.',
   camera_only:'Only a camera movement was reported.',
   cosmetic_revision:'The second view repeated an unverified claim.',
   different_object:'The offered object differs from what is received in the next shot.',
   transfer_unconfirmed:'The models disagree on what changed hands.',
   posture_unconfirmed:'Check whether the person completed the movement.',
   incidental_motion:'A small movement during dialogue was left quiet.',
   opening_posture:'The opening frame already shows the pose.',
   unconfirmed_prop:'The object being held may have changed. Verify its identity.',
   posture_only:'The body movement was kept without an uncertain second action.',
   review_unavailable:'The visual reviewer was unavailable.'
  }[e.reason]||''
  const action=card.querySelector('.action')
  action.textContent=label[e.decision]+' '+reason
  if(e.steps?.length){
   const details=document.createElement('details')
   const summary=document.createElement('summary')
   summary.textContent='How the agent checked shot '+(e.index+1)
   const tools=document.createElement('ol')
   for(const step of e.steps){
    const item=document.createElement('li')
    item.textContent=step.replaceAll('_',' ')
    tools.append(item)
   }
   details.append(summary,tools)
   action.after(details)
  }
  if(e.lead){
   card.querySelector('.action').textContent+=' Review the approach and handoff separately.'
   insert(card,e.lead,false,true)
  }
  insert(card,e)
  card.querySelector('.add').onclick=()=>insert(card,e,true)
  $('#events').append(card)
 }
 loaded=true
}
function showMix(mix){
 $('#result').hidden=false
 const skipped=mix.skipped.map(s=>(s.index+1)+(s.phase==='lead'?' (approach)':''))
 $('#summary').textContent=mix.mode+' · '+mix.voice+' · '+mix.count+(mix.count===1?' line':' lines')+' · '+(mix.extra/24).toFixed(2)+' seconds added.'+
  (skipped.length?' No safe space in shot'+(skipped.length===1?' ':'s ')+skipped.join(', ')+'.':'')
 output.hidden=$('.downloads').hidden=!mix.key
 if(!mix.key){
  output.pause()
  output.removeAttribute('src')
  output.load()
  for(const link of document.querySelectorAll('[data-type]'))link.removeAttribute('href')
  return
 }
 const url=base()+'/'+mix.key
 if(output.getAttribute('src')!==url+'.mp4')output.src=url+'.mp4'
 for(const link of document.querySelectorAll('[data-type]')){
  link.href=url+'.'+link.dataset.type
  link.download='Unspoiled-'+mix.mode+'.'+link.dataset.type
 }
}
function showReceipt(receipt){
 // Only an authenticated owner can retrieve the archive. The server
 // provides numeric identifiers, never the origin or full URL.
 const {run,artifact}=receipt||{}
 const valid=[run,artifact].every(value=>Number.isSafeInteger(value)&&value>0)
 const url=valid?'https://github.com/ChukwuebukaHenrey/unspoiled-gpu/actions/runs/'+run+'/artifacts/'+artifact:null
 const link=$('#receipt-link')
 if(link.getAttribute('href')===url)return
 receiptForm.reset()
 receiptMessage.textContent=''
 receiptForm.hidden=!valid
 if(valid)link.href=url
 else link.removeAttribute('href')
}
archive.onchange=()=>{receiptMessage.textContent=''}
receiptForm.onsubmit=async e=>{
 e.preventDefault()
 const button=receiptForm.querySelector('button'),file=archive.files[0],current=id
 if(!current||button.disabled||receiptForm.hidden)return
 if(!file?.size||file.size>4500000||!(/\.zip$/i.test(file.name))){
  receiptMessage.textContent='Choose the original nonempty result ZIP up to 4.5 MB.'
  archive.focus()
  return
 }
 // A pending progress request may still have the previous stage. Avoid
 // replacing a new review with that older result after this upload.
 clearTimeout(timer)
 pollRevision++
 retry.hidden=true
 button.disabled=archive.disabled=true
 receiptMessage.textContent='Checking the result ZIP…'
 try{
  await json(base()+'/result',{method:'POST',headers:{'Content-Type':'application/zip'},body:file},true)
  if(current!==id)return
  receiptMessage.textContent='Result received. Checking progress…'
  poll()
 }catch(e){
  if(current!==id)return
  receiptMessage.textContent=e.message
  timer=setTimeout(poll,2400)
 }finally{button.disabled=archive.disabled=false}
}
async function poll(){
 const current=id,revision=++pollRevision
 clearTimeout(timer)
 retry.hidden=true
 try{
  const state=await json(base())
  if(current!==id||pollRevision!==revision)return
  if(!film.hasAttribute('src'))film.src=base()+'/film.mp4'
  $('#project').hidden=false
  const {stage,current:i,total:n,error,traces}=state
  $('#sample-note').hidden=state.sample!==true
  const example=state.sample===true&&exampleButtons.find(button=>button.dataset.example===state.example)
  $('#clip-title').textContent=example?.textContent||'Original clip'
  for(const credit of document.querySelectorAll('[data-credit]'))credit.hidden=!!example&&credit.dataset.credit!==state.example
  remoteNote.hidden=state.sample===true||state.compute!=='kaggle'
  showReceipt(stage==='gpu_result'&&!remoteNote.hidden?state.receipt:null)
  if(remoteNote.hidden)$('#erase').removeAttribute('aria-describedby')
  else $('#erase').setAttribute('aria-describedby','remote-note')
  const delivery=state.sample===true?'':state.traceDelivery==='incomplete'?'Some traces may be missing from Sentry.':
   state.traceDelivery==='local'?'Local timing only. These traces stay in this workspace.':''
  $('#trace-delivery').hidden=!delivery
  $('#trace-delivery').textContent=delivery
  $('#traces').textContent=(traces||[]).join(' · ')
  const mixing=rendering
  rendering=stage==='render'
  const empty=stage==='ready'&&!state.output&&!state.events?.some(e=>e.line||e.lead?.line)
  const progress={scan:'Looking for movement…',observe:'Inspecting shot '+(i+1)+' of '+n+'…',
   gpu_prepare:'Preparing the clip for Kaggle…',
   gpu_queue:'Requesting a private Kaggle GPU job…',
   gpu_collect:'Waiting for Kaggle to finish. This can take several minutes.',
   gpu_result:'Kaggle finished. Import the private result to continue.',
   gpu_verify:'Checking the clip and GPU results before review…',
   track:'Tracking objects, view '+(i+1)+' of '+n+'…',resolve:'Checking who holds each item, view '+(i+1)+' of '+n+'…',
   direct:'Choosing tools for shot '+(i+1)+' of '+n+'…',
   ready:empty?'The agent suggested no lines. Play a shot to add your own description or leave it quiet.':'Review the suggestions before mixing.',
   check:'Checking draft against film, shot '+(i+1)+' of '+n+'…',render:'Measuring speech and mixing descriptions…',failed:error}[stage]
  if(status.textContent!==progress)status.textContent=progress
  update()
  if(stage==='ready'){
   if(!loaded)showEvents(state.events)
   review.hidden=false
   if(state.output)showMix(state.output)
   message.textContent=error||(state.output?.key?'Mix complete. Results follow.':state.output?'No lines fit. Try a shorter line or Extended mode.':'')
   if(mixing&&document.activeElement===document.body)(error?message:$('#result h2')).focus()
   return
  }
  if(stage==='failed'){
   output.pause()
   review.hidden=$('#result').hidden=true
   return
  }
  timer=setTimeout(poll,2400)
 }catch(e){
  if(current!==id||pollRevision!==revision)return
  if(e.status===404)return unavailable()
  const notice=loaded?message:status
  notice.textContent='Could not check progress. Check again without reloading to keep your edits.'
  notice.after(retry)
  retry.hidden=false
 }
}
retry.onclick=poll
function unavailable(){
 clearTimeout(timer)
 id=null
 history.replaceState(null,'','/story')
 for(const video of [film,output]){
  video.pause()
  video.removeAttribute('src')
  video.load()
 }
 rendering=loaded=false
 $('#events').replaceChildren()
 for(const link of document.querySelectorAll('[data-type]'))link.removeAttribute('href')
 $('#traces').textContent=message.textContent=$('#summary').textContent=''
 $('#project').hidden=review.hidden=$('#result').hidden=retry.hidden=true
 showReceipt(null)
 form.hidden=false
 samples.hidden=exampleButtons.every(button=>button.hidden)
 busy(false)
 form.before(status)
 status.textContent='This clip is no longer available. Choose another MP4 to start again.'
 status.focus()
}
function open(job){
 id=job
 form.hidden=samples.hidden=true
 status.textContent='Checking progress…'
 poll()
}
const protectedName=$('#protected'),reveal=$('#reveal')
protectedName.oninput=reveal.oninput=()=>protectedName.setCustomValidity('')
protectedName.oninvalid=reveal.oninvalid=()=>{form.querySelector('details').open=true}
form.onsubmit=async e=>{
 e.preventDefault()
 form.after(status)
 const policy={name:protectedName.value.trim(),reveal:reveal.valueAsNumber}
 if(!policy.name&&Number.isFinite(policy.reveal)){
  form.querySelector('details').open=true
  protectedName.setCustomValidity('Enter the name to protect or clear the first safe time.')
  protectedName.reportValidity()
  return
 }
 const file=$('#file').files[0]
 if(file.size>40*1024*1024||!file.size||!(/\.mp4$/i.test(file.name)||file.type==='video/mp4')){
  status.textContent='Choose a nonempty MP4 up to 40 MiB with audio.'
  $('#file').focus()
  return
 }
 const button=form.querySelector('button')
 if(button.disabled)return
 const useGpu=!compute.hidden&&!gpu.disabled&&gpu.checked
 const headers={'Content-Type':'video/mp4','X-Policy':encodeURIComponent(JSON.stringify(policy))}
 if(useGpu)headers['X-Compute']='kaggle'
 busy(true)
 status.textContent='Checking clip and dialogue…'
 try{
  const data=await json('/stories',{method:'POST',headers,body:file})
  history.replaceState(null,'','#'+data.id)
  open(data.id)
 }catch(e){
  const notice=e.status&&e.status<500?' Select Kaggle again to retry with a GPU.':
   ' A Kaggle job may already be running. Check Kaggle before trying again.'
  status.textContent=e.message+(useGpu?notice:'')
  busy(false)
 }
}
review.onsubmit=async e=>{
 e.preventDefault()
 if(rendering)return
 // An unfinished, unchecked draft must not block approved lines.
 const rows=checked()
 if(!rows.length||rows.length>24){
  message.textContent='Check between 1 and 24 lines.'
  return
 }
 for(const row of rows){
  const line=row.querySelector('.line'),time=row.querySelector('.seen')
  const text=line.value.trim()
  line.setCustomValidity(/[\p{L}\p{N}]/u.test(text)&&/[.!?]$/.test(text)?'':'Write a description ending in a period, question mark or exclamation mark.')
  if(!line.reportValidity()||!time.reportValidity())return
 }
 rendering=true
 update()
 message.textContent='Mixing checked lines…'
 try{
  const body=JSON.stringify({rows:entries(rows),mode:$('#mode').value,voice:$('#voice').value})
  await json(base()+'/render',{method:'POST',headers:{'Content-Type':'application/json'},body})
  poll()
 }catch(e){
  if(e.status===404)return unavailable()
  rendering=false
  update()
  message.textContent=e.message
 }
}
$('#erase').onclick=async()=>{
 const warning=remoteNote.hidden?'':' This will not cancel a submitted Kaggle job or remove copies from GitHub or Kaggle.'
 if(!confirm('Delete this clip, its descriptions and all mixes from the workspace?'+warning))return
 try{
  await json(base(),{method:'DELETE'})
  clearTimeout(timer)
  id=null
  history.replaceState(null,'','/story')
  location.reload()
 }catch(e){
  if(e.status===404)return unavailable()
  status.textContent='Could not delete this clip. Try again.'
 }
}
const projectInLink=()=>/^#[a-f0-9]{32}$/.test(location.hash)?location.hash.slice(1):null
if(projectInLink())open(projectInLink())
// Following another private link in the same tab changes only the fragment.
// Start with a fresh form instead of leaving the previous clip on screen.
window.addEventListener('hashchange',()=>{if(projectInLink()!==(id||null))location.reload()})
