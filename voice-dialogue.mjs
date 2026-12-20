// Only reviewed, time-aligned dialogue may be quoted. Narration and private
// files are never treated as dialogue tracks.
import tracks from './data/sample/dialogue/lines.json' with {type:'json'}

const empty = Object.freeze([])
for (const lines of Object.values(tracks)) {
  lines.forEach(line => Object.freeze(line))
  Object.freeze(lines)
}

export function readDialogue(item) {
  return typeof item === 'string' && Object.hasOwn(tracks, item) ? tracks[item] : empty
}

const normalize = value => value.toLowerCase().replace(/[’']/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
const valid = (line, time) => line && Number.isFinite(line.start) && line.start >= 0 &&
  Number.isFinite(line.end) && line.end > line.start && line.end <= time &&
  ['she', 'he', 'unknown'].includes(line.speaker) && typeof line.text === 'string' &&
  line.text.trim() && line.text.length <= 260 && !/[\x00-\x1f\x7f<>\[\]]/u.test(line.text)

const direct = [
  /\bwhat (?:did|does) (?:the )?(?:he|she|they|man|woman|girl|boy) (?:warn|caution|advise|remind|teach|mention to)(?: him| her| them| us| the (?:man|woman|girl|boy))? about \w+/u,
  /\bwhat (?:did|does) (?:he|she|they) (?:mention|discuss)(?: in (?:their|the) conversation)? about \w+/u,
  /\bwhat (?:did|does|is|are|was|were|has|have) (?:the |that |this )?(?:he|she|they|man|woman|girl|boy|guy|lady|character|person|people|characters|two|both|someone|anyone) (?:just |last |actually |first )?(?:say|said|saying|ask|asked|reply|replied|tell|telling)\b/u,
  /\b(?:repeat|replay|missed|catch|hear|heard|tell me) what .{1,28}\bsaid\b/u,
  /\b(?:first|last|latest) thing .{1,28}\bsaid\b/u,
  /\b(?:his|her|their) (?:(?:first|last|exact) )?(?:words|line|response|reply)\b/u,
  /\b(?:last|latest|previous|repeat|replay|missed|movie|film|the) (?:(?:spoken|movie|film) )?(?:dialogue|line spoken|spoken line|line of dialogue|words|conversation)\b/u,
  /\b(?:what was (?:just |being )?said|what did i (?:just )?hear)\b/u
]

function request(query) {
  if (/\b(?:narrator|narration|description|announcement|subtitles|will|next|later|end|why|going to|about to|what did you|mute|volume|settings|download|turn on|turn off)\b/u.test(query)) return false
  // An event-relative question needs more evidence than a speech track alone.
  if (/\bafter\b/u.test(query) || (/\bbefore\b/u.test(query) && !/\bbefore (?:that|this)$/u.test(query))) return false
  return direct.some(pattern=>pattern.test(query))
}

export function answerDialogue({question, dialogue, time}) {
  if (typeof question !== 'string') return null
  const query = normalize(question)
  // When asked to identify a thing by a phrase in the conversation, require
  // the complete phrase and a unique matching line. Never fill in a noun.
  const phrase = query.match(/^(?:which|what) (?:object|item|thing|place|person) (?:is|was) (?:connected to|linked to|associated with|described as having|said to have|mentioned with) (?:a |an |the )?([\p{L}\p{N}]+(?: [\p{L}\p{N}]+){1,5}) in (?:the|their|this) (?:conversation|dialogue)$/u)?.[1]
  if (!phrase && !request(query)) return null
  const [subject, topic] = query.split(/\babout (?:the |a |an )?/u)
  const reference = phrase || topic
  const person = subject.match(/\b(she|he|they|man|woman|girl|boy|guy|lady|his|her|their)\b/u)?.[1]
  const speaker = ['she','woman','girl','lady','her'].includes(person) ? 'she' :
    ['he','man','boy','guy','his'].includes(person) ? 'he' : null
  const lines = Array.isArray(dialogue) && Number.isFinite(time) && time >= 0 ?
    dialogue.filter(line => valid(line, time) && (!speaker || line.speaker === speaker) &&
      (!reference || (' ' + normalize(line.text) + ' ').includes(' ' + reference + ' ')))
      .sort((a,b) => a.end-b.end) : []
  const first = /\bfirst\b/u.test(subject)
  const offset = /\bbefore (?:that|this)$/u.test(query) ? -2 : -1
  if (phrase && lines.length !== 1) return 'I don’t have a unique verified line about that at this point.'
  const line = first ? lines[0] : lines.at(offset)
  if (!line) {
    const from = speaker === 'she' ? ' from her' : speaker === 'he' ? ' from him' : ''
    return 'I don’t have a verified line' + from + (topic ? ' about that' : '') + ' up to this point.'
  }
  const attribution = line.speaker === 'she' ? 'She said,' : line.speaker === 'he' ? 'He said,' : 'The line was'
  return attribution + ' “' + line.text + '”'
}
