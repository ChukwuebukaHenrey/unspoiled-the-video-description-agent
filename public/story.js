const $=s=>document.querySelector(s)
const status=$('#status'),form=$('#upload-clip'),review=$('#review'),film=$('#film')
const make=$('#make'),message=$('#message')
let id,loaded=false,timer,end,rendering=false
const base=()=>'/stories/'+id
const json=async(path,options)=>{
 const response=await fetch(path,options)
 const data=await response.json()
 if(!response.ok)throw Error(data.error||'Clip unavailable.')
 return data
}
for(const [field,key] of [['#mode','unspoiled.mode'],['#voice','unspoiled.narrator']]){
 const el=$(field)
 try{const saved=localStorage.getItem(key);if([...el.options].some(o=>o.value===saved))el.value=saved}catch{}
 el.onchange=()=>{try{localStorage.setItem(key,el.value)}catch{}}
}
const fragment=id=>$(id).content.firstElementChild.cloneNode(true)
function insert(section,e,blank=false){
 const row=fragment('#cue'),time=row.querySelector('.seen'),line=row.querySelector('.line')
 row.dataset.index=e.index
 time.min=e.begin
 time.max=(e.end-.001).toFixed(3)
 time.value=blank?e.begin:e.seen
 line.value=blank?'':e.line||''
 row.querySelector('.priority').value=e.priority||'main'
 for(const input of row.querySelectorAll('input:not([type=checkbox]),select'))input.oninput=()=>{row.querySelector('input[type=checkbox]').checked=false}
 section.querySelector('.add').before(row)
 if(blank)line.focus()
}
function entries(){
 return [...review.querySelectorAll('.cue')].filter(c=>c.querySelector('[type=checkbox]').checked).map(c=>({
  index:Number(c.dataset.index),line:c.querySelector('.line').value.trim(),seen:c.querySelector('.seen').valueAsNumber,
  priority:c.querySelector('.priority').value,approved:true
 }))
}
function update(){
 const count=entries().length
 make.disabled=rendering||!count
 make.textContent=rendering?'Mixing…':'Mix checked lines ('+count+')'
}
review.oninput=update
film.ontimeupdate=()=>{if(film.currentTime>=end){film.pause();end=undefined}}
function showEvents(events){
 for(const e of events){
  const card=fragment('#shot')
  card.querySelector('h3').textContent='Shot '+(e.index+1)+' · '+e.begin.toFixed(2)+'–'+e.end.toFixed(2)+' s'
  card.querySelector('.seek').onclick=()=>{
   film.currentTime=e.begin
   end=e.end
   film.focus()
   film.play().catch(()=>{status.textContent='Press play to review the scene.'})
  }
  const label={PROPOSE:'Suggested line. Check the action before mixing.',QUIET:'The agent chose silence.',HOLD:'Needs review. No line selected.'}
  const reason={
   observed_contact:'Check which person holds the item at the end.',
   observed_work:'Check the tool, what it acts on and the direction of the movement.',
   observed_participants:'Check who started the action and who still holds the object.',
   observed_posture:'Check when the new posture becomes visible.',
   observed_lift:'Check that the object rises before the holder extends it.',
   missing_observer:'There was no usable second view of this object.',
   unconfirmed_release:'Check whether the first person let go.',
   repeated_transfer:'Check whether the same exchange is shown twice.',
   no_movement:'The reviewers could not confirm a new action.',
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
  const steps=e.steps.map(s=>s.replaceAll('_',' ')).join(', ')
  card.querySelector('.action').textContent=label[e.decision]+' '+reason+(steps?' Tools used — '+steps+'.':'')
  if(e.lead){
   card.querySelector('.action').textContent+=' Review the approach and handoff separately.'
   insert(card,e.lead)
  }
  insert(card,e)
  card.querySelector('.add').onclick=()=>insert(card,e,true)
  $('#events').append(card)
 }
 loaded=true
}
function showMix(mix){
 $('#result').hidden=false
 $('#summary').textContent=mix.mode+' · '+mix.voice+' · '+mix.count+' lines · '+(mix.extra/24).toFixed(2)+' seconds added.'+
  (mix.skipped.length?' No safe space for shots '+mix.skipped.map(s=>s.index+1).join(', ')+'.':'')
 const output=$('#output')
 output.hidden=$('.downloads').hidden=!mix.key
 if(!mix.key)return
 const url=base()+'/'+mix.key
 output.src=url+'.mp4'
 for(const link of document.querySelectorAll('[data-type]')){
  link.href=url+'.'+link.dataset.type
  link.download='Unspoiled-'+mix.mode+'.'+link.dataset.type
 }
}
async function poll(){
 const current=id
 try{
  const state=await json(base())
  if(current!==id)return
  const {stage,current:i,total:n,error,traces}=state
  $('#traces').textContent=(traces||[]).join(' · ')
  rendering=stage==='render'
  status.textContent={scan:'Looking for movement…',observe:'Inspecting shot '+(i+1)+' of '+n+'…',
   track:'Tracking objects, view '+(i+1)+' of '+n+'…',resolve:'Checking who holds each item, view '+(i+1)+' of '+n+'…',
   direct:'Choosing tools for shot '+(i+1)+' of '+n+'…',ready:'Review the suggestions before mixing.',
   check:'Checking draft against film, shot '+(i+1)+' of '+n+'…',render:'Measuring speech and mixing descriptions…',failed:error}[stage]
  update()
  if(stage==='ready'){
   if(!loaded)showEvents(state.events)
   review.hidden=false
   if(state.output)showMix(state.output)
   message.textContent=error||(state.output?'Mix complete. Results follow.':'')
   return
  }
  if(stage!=='failed')timer=setTimeout(poll,2400)
 }catch(e){if(id===current)status.textContent='Could not check progress. Reload to retry.'}
}
function open(job){
 id=job
 form.hidden=true
 $('#project').hidden=false
 film.src=base()+'/film.mp4'
 poll()
}
form.onsubmit=async e=>{
 e.preventDefault()
 const button=form.querySelector('button')
 button.disabled=true
 status.textContent='Checking clip and dialogue…'
 try{
  const policy={name:$('#protected').value.trim(),reveal:$('#reveal').valueAsNumber}
  const data=await json('/stories',{method:'POST',headers:{'Content-Type':'video/mp4','X-Policy':encodeURIComponent(JSON.stringify(policy))},body:$('#file').files[0]})
  history.replaceState(null,'','#'+data.id)
  open(data.id)
 }catch(e){status.textContent=e.message;button.disabled=false}
}
review.onsubmit=async e=>{
 e.preventDefault()
 rendering=true
 update()
 message.textContent='Mixing checked lines…'
 try{
  const body=JSON.stringify({rows:entries(),mode:$('#mode').value,voice:$('#voice').value})
  await json(base()+'/render',{method:'POST',headers:{'Content-Type':'application/json'},body})
  poll()
 }catch(e){rendering=false;update();message.textContent=e.message}
}
$('#erase').onclick=async()=>{
 if(!confirm('Delete this clip, its descriptions and all mixes?'))return
 try{
  clearTimeout(timer)
  await json(base(),{method:'DELETE'})
  id=null
  history.replaceState(null,'','/story')
  location.reload()
 }catch{status.textContent='Could not delete this clip. Try again.'}
}
if(/^#[a-f0-9]{32}$/.test(location.hash))open(location.hash.slice(1))
