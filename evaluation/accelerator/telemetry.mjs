// The worker has no credentials. Rebuild SDK v2 items from the original
// clocks and IDs, and send only approved attributes via the local transport.
import {getClient,SDK_VERSION} from '@sentry/node'
import pkg from '../../package.json' with {type:'json'}

const agents=['Scene observer','Object tracking','Audio description director',
 'Object recheck','Action review','Action continuity']
const words=list=>new Set(list.trim().split(/\s+/))
const models=new Map([['Qwen3-VL-4B-Instruct-Q4_K_M','primary'],['Qwen3.5-9B-Q4_K_M','review']])
const tools=words(`
 build_visual_memory check_appearance check_contact check_continuity check_continuity_rules
 check_free_motion check_manipulation check_relation check_sequence choose_contact_view
 compare_accounts compare_body_positions compare_draft_to_film compare_heights compare_holders compare_holders_at_endpoints
 compare_postures describe_contact describe_trajectory distinguish_actor focus_active_subject
 follow_across_cut follow_hands follow_holder follow_work identify_held_item identify_participants
 inspect_approach inspect_change inspect_correction inspect_dispute inspect_extension inspect_lift inspect_possession
 inspect_departure inspect_exchange
 inspect_posture inspect_reach inspect_trajectory locate_motion locate_movement match_active_person
 narrate_action observe_implement plan_action read_independent read_preparation read_trajectory recover_action
 request_review scan_motion stay_quiet track_contact verify_action verify_revision`)
const stages=new Set([...tools,'change','direct','revise','read_opening_posture'])
const metrics=words(`
 accepted action_descriptions actions_match agreed alternate_checks alternate_confirmed checked
 complete confirmed continued deferred during_speech error evidence_frame evidence_ms frames
 has_context history inspected late lead_ins line_changed linked memory memory_events memory_from
 memory_warnings motion motion_written movement_checks named object_checks object_rechecks
 observed observed_speech path_checks path_failed path_verified posture_retained previous_shot
 proposed readings reads reconsidered reordered revised sampling_failed shot shots silent
 speaker_checks speakers_distinguished track_count valid_format verified version`)
const roles=words('primary review'),movement=words('approach lift posture')
const states=words('USE LIFT EXTEND SHARE TRANSFER NONE UNCLEAR INVALID')
const disputes=words('missing_observer different_item different_state different_implement unsupported_line no_movement unconfirmed_release')
const enums={
 review_result:words('keep quiet defer malformed protected unsupported edit'),
 stage:stages,role:roles,writer:roles,line_source:words('primary review motion_review'),
 decision:words('HOLD QUIET PROPOSE'),priority:words('main detail none'),memory_view:words('HANDS POSTURE CONTEXT none'),
 contact:states,state:states,inspection:words('exchange extension inventory'),dispute:disputes,
 choice:words('inspect_extension abstain'),field:words('item action'),movement,phase:movement,
 action:words('POUR SCOOP STIR CUT APPLY POSITION OTHER UNKNOWN LIFT_EXTEND EXTEND TRANSFER APPROACH SIT STAND CROUCH LIFT'),
 path:words('flight vertical'),path_action:words('AIRBORNE LANDED FALL PICKUP LOWER LIFT STILL UNCLEAR UNKNOWN TRACK'),
 reason:new Set([...disputes,...words(`agent_choice brief incidental incomplete invalid_draft invalid_choice
  invalid_review incomplete_review inference_unavailable missing_evidence no_review not_confirmed protected_or_invalid
  recovered repeated review_unavailable reviewer_edit revision_limit second_view unavailable uncertain verified_draft verified_reach`)]),
 rule:words(`camera_only cosmetic_revision different_object incidental_motion minor_movement opening_posture
  posture_only posture_unconfirmed repeated_transfer same_object single_view speech_only transfer_unconfirmed
  unconfirmed_prop unconfirmed_subject unlinked_approach`)
}

const valid=new WeakSet()
const requireValid=value=>{if(!value)throw Error('Invalid GPU trace data')}
const id=(value,len)=>typeof value==='string'&&value.length===len&&/^[0-9a-f]+$/.test(value)&&!/^0+$/.test(value)
const attr=value=>Object.freeze({type:typeof value==='number'?Number.isInteger(value)?'integer':'double':typeof value,value})
function sanitize(item,root,agent,run){
 const {name,span_id,trace_id,parent_span_id,start_timestamp,end_timestamp,is_segment,status,attributes}=item
 requireValid(id(span_id,16)&&typeof name==='string'&&typeof is_segment==='boolean'&&
  (is_segment?parent_span_id===undefined:id(parent_span_id,16))&&['ok','error'].includes(status))
 requireValid(Number.isFinite(start_timestamp)&&Number.isFinite(end_timestamp)&&start_timestamp>=1_600_000_000&&
  end_timestamp<=Date.now()/1000+300&&end_timestamp>=start_timestamp&&end_timestamp-start_timestamp<=3600)
 const value=k=>attributes?.[k]?.value
 const op=value('sentry.op')
 requireValid(value('sentry.segment.id')===root.span_id&&value('sentry.segment.name')===root.name)
 const fields={
  'sentry.op':attr(op),'sentry.origin':attr('manual'),'sentry.trace_lifecycle':attr('stream'),
  'sentry.segment.id':attr(root.span_id),'sentry.segment.name':attr(root.name),
  'story.compute':attr('kaggle')
 }
 for(const [k,v] of Object.entries({'sentry.sdk.name':'sentry.javascript.node','sentry.sdk.version':SDK_VERSION,
  'sentry.release':'unspoiled@'+pkg.version,'sentry.environment':'unspoiled-dev'})){
  if(value(k)===v)fields[k]=attr(v)
 }
 for(const k of metrics){
  const v=value('story.'+k)
  if(typeof v==='boolean'||Number.isFinite(v)&&Math.abs(v)<=1e7)fields['story.'+k]=attr(v)
 }
 for(const [k,allowed] of Object.entries(enums)){
  const v=value('story.'+k)
  if(allowed.has(v))fields['story.'+k]=attr(v)
 }
 const steps=value('story.steps')
 if(typeof steps==='string'&&steps.length<256&&(!steps||steps.split(',').every(step=>tools.has(step))))
  fields['story.steps']=attr(steps)
 if(is_segment){
  requireValid(name==='invoke_agent '+agent&&op==='gen_ai.invoke_agent'&&value('gen_ai.agent.name')===agent&&
   value('gen_ai.operation.name')==='invoke_agent'&&value('story.run')===run)
  fields['gen_ai.agent.name']=attr(agent)
  fields['gen_ai.operation.name']=attr('invoke_agent')
  fields['story.run']=attr(run)
 }else if(op==='gen_ai.execute_tool'){
  const tool=value('gen_ai.tool.name')
  requireValid(tools.has(tool)&&name==='execute_tool '+tool)
  fields['gen_ai.tool.name']=attr(tool)
  // The hosted CLI can omit custom booleans. Derive a second, bounded
  // text field exclusively from the checked tool's original boolean.
  const check=tool==='inspect_exchange'?'story.verified':tool==='inspect_departure'?'story.actions_match':null
  if(check&&typeof value(check)==='boolean'){
   const states=tool==='inspect_exchange'?['unverified','verified']:['disagree','agree']
   fields['story.evidence_result']=attr(states[Number(value(check))])
  }
 }else if(op==='gen_ai.chat'){
  const model=value('gen_ai.request.model')
  requireValid(models.has(model)&&name==='chat '+model&&value('gen_ai.operation.name')==='chat'&&
   value('gen_ai.provider.name')==='llama.cpp'&&fields['story.stage']&&value('story.role')===models.get(model))
  fields['gen_ai.request.model']=attr(model)
  fields['gen_ai.operation.name']=attr('chat')
  fields['gen_ai.provider.name']=attr('llama.cpp')
  for(const k of ['gen_ai.usage.input_tokens','gen_ai.usage.output_tokens']){
   const count=value(k)
   if(status==='error'&&count===undefined)continue
   requireValid(Number.isInteger(count)&&count>=(status==='ok'?1:0)&&count<=1e6)
   fields[k]=attr(count)
  }
 }else{
  requireValid(op==='cache.get'&&value('cache.hit')===true&&fields['story.stage']&&name==='Reuse '+value('story.stage'))
  fields['cache.hit']=attr(true)
 }
 return Object.freeze({name,span_id,trace_id,...(is_segment?{}:{parent_span_id}),start_timestamp,end_timestamp,
  is_segment,status,attributes:Object.freeze(fields)})
}

export function validateSpans(spans,traces,run){
 requireValid(Array.isArray(spans)&&spans.length>=6&&spans.length<=6000&&Array.isArray(traces)&&
  traces.length===agents.length&&new Set(traces).size===traces.length&&traces.every(t=>id(t,32))&&
  typeof run==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(run))
 const clean=[]
 for(const [index,tid] of traces.entries()){
  const group=spans.filter(s=>s?.trace_id===tid)
  const roots=group.filter(s=>s.is_segment)
  const byId=new Map(group.map(s=>[s.span_id,s]))
  requireValid(roots.length===1&&byId.size===group.length)
  for(const item of group){
   clean.push(sanitize(item,roots[0],agents[index],run))
   // Require a path to this trace's single root. Allow minor clock jitter.
   let current=item,depth=0
   while(current!==roots[0]){
    const parent=byId.get(current.parent_span_id)
    requireValid(parent&&++depth<=32&&current.start_timestamp>=parent.start_timestamp-.1&&
     current.end_timestamp<=parent.end_timestamp+.1)
    current=parent
   }
  }
 }
 requireValid(clean.length===spans.length)
 valid.add(clean)
 return Object.freeze(clean)
}

export async function forwardSpans(cleanItems){
 requireValid(valid.has(cleanItems))
 const client=getClient(),transport=client?.getTransport(),publicKey=client?.getDsn()?.publicKey
 if(!transport||!publicKey)throw Error('Sentry transport unavailable')
 const roots=cleanItems.filter(s=>s.is_segment)
 for(const root of roots){
  const group=cleanItems.filter(s=>s.trace_id===root.trace_id)
  for(let i=0;i<group.length;i+=100){
   const items=group.slice(i,i+100)
   const header={sent_at:new Date().toISOString(),sdk:{name:'sentry.javascript.node',version:SDK_VERSION},
    trace:{trace_id:root.trace_id,public_key:publicKey,transaction:root.name,sampled:'true',sample_rate:'1'}}
   const response=await transport.send([header,[[{
    type:'span',item_count:items.length,content_type:'application/vnd.sentry.items.span.v2+json'
   },{version:2,items}]]])
   if(!(response?.statusCode>=200&&response.statusCode<300))throw Error('Sentry did not accept the GPU traces')
  }
 }
 return cleanItems.length
}
