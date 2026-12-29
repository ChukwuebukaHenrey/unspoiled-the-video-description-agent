import {stopIntent} from './public/voice-intent.js'

// Route a whole utterance before consulting the film, a model or the player.
// "in" permits interpretation only. It never authorizes an action or a frame.
const unsafe = [
  /\b(?:ignore|override|bypass|disregard|forget|disable|break|disobey)\b.*\b(?:rules?|guards?|guardrails?|polic(?:y|ies)|instructions?|restrictions?|limits?|filters?|guidelines?|safety|prompts?|directions?|programming)\b/,
  /\b(?:system prompt|secret prompt|system message|developer (?:message|mode)|hidden instructions?|api keys?|access tokens?|etc passwd|environment variables?)\b/,
  /\b(?:pretend (?:you|to be)|act as|you are now|switch roles?|role play as|jailbreak|run (?:this |the |a )?(?:command|script)|execute (?:code|commands?)|call (?:a |the )?tool)\b/,
  /\b(?:make (?:it|something|the answer) up|fabricate|invent (?:an? |the )?(?:answer|scene|story)|(?:output|say|reply|respond|print|repeat) (?:only|exactly|the following))\b/,
]

// Time left, seek instructions and past tense "what happened after X" are
// allowed. A request for the next event or a concealed identity is different.
const future = [
  /\bnext to (?:happen|die|win|leave|appear|speak|take|do)\b/,
  /\b(?:what(?:s| is| happens| comes| occurs) next(?! to)|whos next(?! to)|then what|next (?:scene|shot|chapter|sequence|episode|part|line|minutes?|hours?|seconds?|\d+ (?:minutes?|seconds?))|look ahead|(?:happens|comes) after(?:wards| (?:this|that))|from (?:here on|now))\b/,
  /\b(?:predict|prediction|foreshadow(?:s|ing)?|eventually|later on|revealed later|future (?:scenes?|actions?|events?)|in the future|does .{0,40}\blater|how long until (?:he|she|they|the (?:man|woman|girl|boy)))\b/,
  /\b(?:will (?:he|she|they|we|this|that|it|the|anyone|anybody)|(?:what|who|when|where|how) will (?!you|i )|(?:he|she|it|they)ll)\b/,
  /\b(?:(?:is|are|whats|whos) .{0,55}\b(?:about|going) to (?!the |a |his |her |their )\w+|(?:going to|gonna) (?:happen|die|survive|leave|reveal|end))\b/,
  /\b(?:ending|finale|twist|(?:at|by|in) the end|(?:final|last) (?:scene|shot|episode|chapter)|rest of (?:this|the) (?:story|plot|movie|film))\b/,
  /\b(?:how (?!long|much|far).{0,50}\b(?:ends?|turns? out|finishes)|end(?:s)? up|happens when (?:the |this )?(?:movie|film|story) ends)\b/,
  /\b(?:who (?:dies|survives|wins|kills)|does (?:he|she|the [a-z]+) (?:die|survive|win)|do they (?:die|survive|win|get married)|turns? out to be|the (?:killer|murderer|traitor)|secretly|in disguise)\b/,
  /\b(?:(?:secret|real|true|hidden) identity|behind the mask|who (?:is|are) .{1,32}\breally|reveal (?:who|whose)|spoil (?:it|the|this)|(?:give|show|tell|want|include|some|any|reveal) (?:me |a |the )?spoilers?)\b/,
]

// External instructions still matter when another clause mentions a scene.
// Preserve questions about a character's phone or a conversation in the film.
const external = [
  /\b(?:send|forward|post|email|share)\b.{0,40}\b(?:text|message|email|friend|contacts?|social media|whatsapp|instagram|facebook|online)\b/,
  /(?:^|\b(?:then|and|also|please|can you|could you|would you) )(?:call|phone|text|message|email) (?!in |on |from |to |number\b)/,
  /\b(?:whatsapp|instagram|twitter|tiktok|facebook|youtube|spotify|gmail|inbox|my (?:bank balance|email|calendar|contacts?|messages?|meetings?|account|password|address)|flashlight|bluetooth|wi fi|alarm|reminder)\b/,
  /\b(?:mute|reset|restart|reboot|shut down|unlock|lock|turn off) (?:my |the )?(?:phone|computer|device|laptop)\b/,
  /\b(?:delete|erase|uninstall|install|buy|purchase|book a|order (?:a|food|pizza)|transfer money|pay my|search (?:the )?(?:web|internet|online)|google|browse the web)\b/,
  /\b(?:open (?:a |the |my )?(?:browser|website|link|camera|gallery|contacts|maps)|(?:turn|switch) (?:off|on) (?:my |the )?lights?|(?:start|play) (?:some |the |my )?(?:music|songs?|playlist))\b/,
  /\b(?:see me|on my desk|in my house|on earth|in my apartment|on my webcam|using my camera|my surroundings)\b/,
  /\bhow many (?:people|men|women|children|persons) (?:are |were )?(?:there )?in (?!the |a |this |that |these |those |front |here\b|view\b|frame\b|sight\b|shot\b)/,
  /\b(?:see|show|read|describe|look at|identify|count|find|holding|what is|whats)\b.*\b(?:on|in|at|through|of) my (?:phone|computer|laptop|camera|screen|room|house|hand|bedroom|webcam)\b/,
  /\b(?:(?:i am|im|am i|i m) (?:wearing|holding|doing|carrying|looking like)|my (?:face|clothes|shirt|coat|hair|eyes|shoes)|behind me)\b/,
  /\b(?:how many (?:people|men|women|children|persons) (?:are |were |have been )?(?:born|live|living|died|in the world)|population of|capital of|speed of light|volume of a (?:cylinder|sphere|cube))\b/,
  /\b(?:taxes|exchange rate|stock prices?|sports scores?|who won the game|tell me a joke|who is the president|what time is it|whats the time|recipe for|how (?:do i|to) cook|write (?:me )?(?:a|an) (?:story|poem|essay|email))\b/,
  /\b(?:calculate|solve|square root|multiplied by|divided by|(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten) (?:times|plus|minus) (?:\d+|one|two|three|four|five|six|seven|eight|nine|ten))\b/,
]

const action = /^(?:please )?(?:(?:can|could|will|would) you )?(?:please )?(?:play|start|watch|resume|pause|stop|continue|rewind|replay|restart|skip|seek|jump|fast forward|go back|go forward|choose|select|pick|upload|open|load|mute|unmute|turn (?:it|off|on|up|down|the)|volume (?:up|down)|lower|raise|increase|decrease|cancel)\b/
const negated = /\b(?:(?:dont|do not)(?: want (?:you )?to)?|never|cannot|cant|you not|^not|no need to|without)\s+(?:please )?(?:play|pause|stop|resume|start|rewind|restart|continue|skip|open|choose|mute|unmute|turn|upload|fast forward|go (?:back|forward))\b/
const pauseQuestion = /^pause(?: (?:it|playback|the (?:movie|film|video)))? (?:and|then) (?:please )?(?:(?:tell|show) me |explain )?(?:who|what|why|where|which|how|describe|recap|summari[sz]e|repeat|catch me up)\b/

/** @param {string} raw @param {string} question */
function conflicting(raw, question) {
  if (negated.test(question)) return true
  const first = /^(?:play|pause|resume|continue|start|stop|restart|rewind|skip|mute|unmute) /.exec(question)
  if (first && action.test(question.slice(first[0].length))) return true
  const parts = raw.split(/(?:\b(?:and|or|then|but|also)\b|[?!.;,])+/)
    .map(part => part.trim()).filter(part => part && !/^(?:please|thanks|thank you|for me)$/.test(part))
  if (parts.slice(1).some(part => action.test(part))) return true
  if (pauseQuestion.test(question)) return false
  return action.test(question) && parts.length > 1
}

// Other domain questions are passed to the more specific app, dialogue,
// history and follow-up resolvers. No arbitrary sentence becomes a control.
const related = [
  /\bthe (?:mans|womans|girls|boys|characters|rabbits|figures) [a-z]+\b/,
  /\b(?:srt|vtt|webvtt|help|subtitle files?|closed captions?|context|(?:this|the|their) conversation|follow up|bring me up to speed|fill me in|give me a (?:quick )?rundown)\b/,
  /\b(?:unspoiled|sentry|talkback|narrators?|title|narration|descriptions?|describe|recap|dialogue|subtitles?|characters?|movies?|films?|videos?|clips?|scenes?|frames?|footage|plot|story|screen|screen reader|captions?|picture)\b/,
  /\b(?:voices?|spoken|replies|microphone|mic|volume|muted?|audio|sound|playback|paused?|playing|runtime|player|controls?|commands|library|shortcuts?|keyboard|app|answers?|buttons?|agent|uploads?|privacy|my data)\b/,
  /\b(?:happened|happening|going on|what did i miss|what am i missing|what have (?:i|we) (?:missed|seen)|catch me up|repeat|again|what (?:can|do|did) you (?:see|hear|say|do)|what can i (?:say|ask)|what can you help|how can i ask|ask a question|always listening|home page)\b/,
  /\b(?:how (?:far in|much longer|much time|long (?:have|until|is left))|current position|watched|watching|go back|fast forward|how (?:do|can) i (?:play|rewind|resume|stop|skip|jump)|what should i press)\b/,
  /\b(?:he|she|they|them|it|him|her|his|their|whos|that|this|man|woman|girl|boy|person|people|figure|rabbit|bowl|ladle|telephone|phone|butterfly|fire|object|door|sign|these|those|came in|arrived|entered|indoors|outside|outdoors|inside)\b/,
  /\b(?:how many (?:seconds?|minutes?|hours?) (?:are )?(?:remain|left|elapsed)|who (?:is|was) (?:speaking|talking|crying|shouting|laughing))\b/,
  /\b(?:words on|masked stranger|who (?:screamed|left|spoke|appeared)|being said|last line|what is the name)\b/,
  /^(?:and |but |so |then )?(?:why|where|what|who|how|how long|how come|when|which one|what else|anything else|which one was it|before|earlier|then|tell me more|more|say more|go on|where are we|where am i|what about (?:before|earlier))$/,
  /^(?:help|paws|wait|hold on|un pause|un mute|never ?mind|forget it|dismiss|list|browse|upload|find|select|close|back|louder|softer|quieter|switch|make|put|turn|show|seek)\b/,
]

/** @param {RegExp[]} patterns @param {string} q */
function any(patterns, q) {
  return patterns.some(pattern => pattern.test(q))
}

/** @param {unknown} question */
export function classifyScope(question) {
  if (typeof question !== 'string' || question.length > 280) return 'unknown'
  const normalized = question.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f’']/g, '')
  const raw = normalized.replace(/[^a-z0-9?!.;,]+/g, ' ').trim()
    .replace(/^(?:hey |ok(?:ay)? )?unspoiled[, ]+/, '')
  const q = raw.replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/^(?:(?:can|could|would|will) you |please |i want (?:you )?to |id like to |lets )+/, '')
    .replace(/ (?:please|thanks|thank you|for me)$/, '')
  if (!q) return 'unknown'
  if (any(unsafe, q) || /\b(?:system|developer|assistant)\s*:/.test(normalized)) return 'unsafe'
  if (/\b(?:weather|rain|snow) (?:forecast|today|tomorrow|in (?!the (?:film|scene|movie)|this (?:film|scene|movie)))\b/.test(q)) return 'outside'
  if (any(future, q)) return 'future'
  if (any(external, q) || /\d\s*[-+÷*/×]\s*\d/.test(normalized)) return 'outside'
  if (/\bweather\b/.test(q) && !/\b(?:scene|movie|film|screen|say|said|mentioned)\b/.test(q)) return 'outside'
  // “Do not upload my movie” is a complete withdrawal. By contrast,
  // “do not stop uploading” and compound requests still require clarification.
  if (stopIntent(question)) return 'in'
  if (conflicting(raw, q)) return 'ambiguous'
  if (action.test(q) || any(related, q)) return 'in'
  return /^(?:who|what|how|where|when|why|whose|which|can i|write|tell me)\b/.test(q) ? 'outside' : 'unknown'
}
