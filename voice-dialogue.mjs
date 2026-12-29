// Quote only completed dialogue or permitted, unattributed device subtitles.
// Never use narration as a speech track.
import tracks from './data/sample/dialogue/lines.json' with {type:'json'}

/** @typedef {{start:number,end:number,text:string,speaker:string}} Line */
/** @type {Record<string, Line[]>} */
const byFilm = tracks
/** @type {readonly Line[]} */
const empty = Object.freeze([])
for (const lines of Object.values(tracks)) {
  lines.forEach(line => Object.freeze(line))
  Object.freeze(lines)
}

/** @param {string} item */
export function readDialogue(item) {
  return typeof item === 'string' && Object.hasOwn(tracks, item) ? byFilm[item] : empty
}

/** @param {string} value */
const normalize = value => value.toLowerCase().replace(/[’']s\b/gu,' s').replace(/[’']/gu,'')
  .replace(/\btravell(ing|ed|er|ers)\b/gu,'travel$1').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
/** @param {Line} line @param {number} time */
const valid = (line, time) => line && Number.isFinite(line.start) && line.start >= 0 &&
  Number.isFinite(line.end) && line.end > line.start && line.end <= time &&
  ['she', 'he', 'unknown'].includes(line.speaker) && typeof line.text === 'string' &&
  line.text.trim() && line.text.length <= 260 && !/[\x00-\x1f\x7f<>\[\]]/u.test(line.text)

const direct = [
  /\bwhat (?:did|does) (?:the )?(?:he|she|they|man|woman|girl|boy) (?:warn|caution|advise|remind|teach|mention to)(?: him| her| them| us| the (?:man|woman|girl|boy))? about \w+/u,
  /\bwhat (?:did|does) (?:he|she|they) (?:mention|discuss)(?: in (?:their|the) conversation)? about \w+/u,
  /\bwhat (?:did|does|is|are|was|were|has|have) (?:the |that |this )?(?:he|she|they|man|woman|girl|boy|guy|lady|voice|speaker|character|person|people|characters|two|both|someone|anyone) (?:just |last |actually |first )?(?:say|said|saying|ask|asked|reply|replied|tell|telling)\b/u,
  /\b(?:repeat|replay|missed|catch|hear|heard|tell me) what .{1,28}\bsaid\b/u,
  /\b(?:first|last|latest) thing .{1,28}\bsaid\b/u,
  /\b(?:his|her|their) (?:(?:first|last|exact) )?(?:words|line|response|reply)\b/u,
  /\b(?:last|latest|previous|repeat|replay|missed|movie|film|the) (?:(?:spoken|movie|film) )?(?:dialogue|line spoken|spoken line|line of dialogue|words|conversation)\b/u,
  /\b(?:what was (?:just |being )?said|what did i (?:just )?hear)\b/u
]

/** @param {string} query */
function request(query) {
  if (/\b(?:narrator|narration|description|announcement|subtitles|will|next|later|end|why|going to|about to|what did you|mute|volume|settings|download|turn on|turn off)\b/u.test(query)) return false
  // An event-relative question needs more evidence than a speech track alone.
  if (/\bafter\b/u.test(query) || (/\bbefore\b/u.test(query) && !/\bbefore (?:that|this)$/u.test(query))) return false
  const prefix = /^(?:(?:please |(?:can|could|would) you |i (?:didnt |couldnt )?)(?:please )?)?(?:repeat|replay|missed|catch|hear|heard|tell me|what|which|the|last|latest|previous|first|his|her|their|movie|film)\b/u
  if (!prefix.test(query)) return false
  const before = query.match(/^(.+?) what (?:did|does|was|were|is|has|have)\b/u)?.[1]
  if (before && !/^(?:(?:can|could|would) you )?(?:please|repeat|tell me|replay|i missed|i didnt hear)$/u.test(before)) return false
  return direct.some(pattern=>pattern.test(query))
}

// Related wording is specific to reviewed tracks. A blade in an arbitrary
// subtitle could just as easily be part of a fan.
const reviewed = new Set(Object.values(tracks).flat())
const relatedTopics = new Map([['sword','blade'], ['telephone','phone']])
/** @param {Line} line @param {string} terms */
const contains = (line, terms) => (' '+normalize(line.text)+' ').includes(' '+terms+' ')

/** @param {{question:string, dialogue:readonly Line[], time:number, unattributed?:boolean}} options */
export function answerDialogue({question, dialogue, time, unattributed=false}) {
  if (typeof question !== 'string') return null
  const query = normalize(question)
  // When asked to identify a thing by a phrase in the conversation, require
  // the complete phrase and a unique matching line. Never fill in a noun.
  const phrase = query.match(/^(?:which|what) (?:object|item|thing|place|person) (?:is|was) (?:connected to|linked to|associated with|described as having|said to have|mentioned with) (?:a |an |the )?([\p{L}\p{N}]+(?: [\p{L}\p{N}]+){1,5}) in (?:the|their|this) (?:conversation|dialogue)$/u)?.[1]
  if (!phrase && !request(query)) return null
  const [,subject,topic] = query.match(/^(.*?)(?:\b(?:about|regarding|concerning) (?:the |a |an )?(.+))?$/u) ?? []
  // An unrecognized condition is never permission to quote the last speaker.
  const qualifier = subject.match(/\b(?:say|said|saying|ask|asked|reply|replied|tell|telling|words|response) (.+)$/u)?.[1]
  if (!phrase && qualifier && !/^(?:just now|first|last|again|exactly|please|to (?:him|her|them|us|me|the (?:girl|man|woman|boy))|him|her|them|us|me|before (?:that|this))$/u.test(qualifier)) return null
  const interrogative = /\b(?:ask|asked)\b/u.test(subject)
  const reference = phrase || topic
  const person = subject.match(/\b(she|he|they|man|woman|girl|boy|guy|lady|his|her|their)\b/u)?.[1] ?? ""
  const speaker = ['she','woman','girl','lady','her'].includes(person) ? 'she' :
    ['he','man','boy','guy','his'].includes(person) ? 'he' : null
  const eligible = Array.isArray(dialogue) && Number.isFinite(time) && time >= 0 ?
    dialogue.filter(line => valid(line,time) && (!interrogative || /[?]$/u.test(line.text.trim())) && (!speaker || line.speaker === speaker ||
      (unattributed && line.speaker === 'unknown'))).sort((a,b) => a.end-b.end) : []
  let lines = reference ? eligible.filter(line => contains(line,reference)) : eligible
  // Only drop a leading grammatical filler, never a negation or qualifier.
  if (!lines.length && !phrase && /^being (?:unprepared|prepared|alone|lucky|late|early|ready|careful)$/u.test(topic)) {
    lines = eligible.filter(line => contains(line,topic.slice(6)))
  }
  // A gerund followed by its object can refer to the same spoken verb.
  // Restrict to complete phrases on the reviewed track, never a free stem.
  if (!lines.length && !phrase && /^(?:answer|call|open|visit|hold)ing (?:the |a |an )?[a-z]+$/u.test(topic)) {
    const verbPhrase = topic.replace(/ing /u,' ')
    lines = eligible.filter(line => reviewed.has(line) && contains(line,verbPhrase))
  }
  const related = !lines.length && !phrase && relatedTopics.get(topic)
  if (related) {
    lines = eligible.filter(line => reviewed.has(line) && contains(line,related))
  }
  const first = /\bfirst\b/u.test(subject)
  const offset = /\bbefore (?:that|this)$/u.test(query) ? -2 : -1
  const ordered = first || /\b(?:last|latest)\b/u.test(subject)
  if ((phrase && lines.length !== 1) || (reference && lines.length > 1 && (!ordered || related))) {
    return 'I don’t have a unique verified line about that at this point.'
  }
  const line = first ? lines[0] : lines.at(offset)
  if (!line) {
    const from = speaker === 'she' ? ' from her' : speaker === 'he' ? ' from him' : ''
    return 'I don’t have a verified line' + from + (topic ? ' about that' : '') + ' up to this point.'
  }
  const attribution = line.speaker === 'she' ? 'She said,' : line.speaker === 'he' ? 'He said,' : 'The line was'
  if (speaker && line.speaker === 'unknown') {
    return 'I can’t identify the speaker. '+(reference ? 'A matching subtitle' : 'The subtitle')+' reads “'+line.text+'”'
  }
  return (related ? 'The closest related line uses “'+related+'”. ' : '') + attribution + ' “' + line.text + '”'
}
