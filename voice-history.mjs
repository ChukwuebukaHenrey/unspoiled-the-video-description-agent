// History is extractive. A request can select completed lines but cannot add
// people, motives or events to them. Keep the dialogue and visual tracks apart.
import {transferAnswer} from './voice-scene.mjs'

const clean = text => text.normalize('NFKC').toLowerCase().replace(/[’‘]/gu, "'")
  .replace(/[^\p{L}'0-9-]+/gu, ' ').trim()
const unknown = (reply = 'I can’t confirm that from the scene so far.', source = 'none') =>
  ({outcome: 'unknown', source, reply})
const known = (reply, source = 'narration') => ({outcome: 'answered', source, reply})

function completed(track, time) {
  if (!Array.isArray(track)) return []
  return track.filter(line => line && Number.isFinite(line.start) && Number.isFinite(line.end) &&
    line.start >= 0 && line.end > line.start && line.end <= time &&
    typeof line.text === 'string' && line.text.trim() && line.text.length <= 280 &&
    !/[\x00-\x1f\x7f<>\[\]]/u.test(line.text))
    .map(({start, end, text, speaker}) => ({start, end, speaker, text: text.trim().replace(/\s+/gu, ' '), words: clean(text)}))
    .sort((a, b) => a.start - b.start || a.end - b.end)
}

const people = {
  he: /\b(?:he|man|boy)\b/u, she: /\b(?:she|woman|girl)\b/u,
  rabbit: /\b(?:rabbit|bunny)\b/u, butterfly: /\bbutterfly\b/u,
  bald: /\bbald (?:man|figure|person)\b/u, light: /\bfigure in light clothes\b/u,
  figure: /\bfigure\b/u, they: /\bthey\b/u
}
function actor(words) {
  // Match the first subject rather than someone mentioned as the recipient.
  const subject = words.match(/\b(?:bald (?:man|figure|person)|figure in light clothes|figure|man|boy|he|woman|girl|she|they|rabbit|bunny|butterfly)\b/u)?.[0]
  if (!subject) return null
  if (subject.startsWith('bald')) return 'bald'
  return Object.keys(people).find(key => people[key].test(subject))
}
function by(line, who) {
  return !who || actor(line.words) === who
}

const give = /\b(?:giv(?:e|es|ing)|gave|hand(?:ed|ing)|hands?(?= (?:her|him|them|to|the|a|over|it))|pass(?:es|ed|ing)?|handoff)\b/u
const offer = /\b(?:offer(?:s|ed|ing)?|hold(?:s|ing)? out|held out)\b/u
const take = /\b(?:take|takes|took|taking|accept(?:s|ed|ing)?|receiv(?:e|es|ed|ing))\b/u
const pickup = /\b(?:pick(?:s|ed|ing)?(?: it)? up|lift(?:s|ed|ing)?|rais(?:e|es|ed|ing))\b/u
const actions = [
  give, offer, take, pickup,
  /\b(?:pour(?:s|ed|ing)?|tip(?:s|ped|ping)?|fill(?:s|ed|ing)?)\b/u,
  /\b(?:sit(?:s|ting)?|sat)\b/u,
  /\b(?:crouch(?:es|ed|ing)?|kneel(?:s|ed|ing)?|knelt)\b/u,
  /\b(?:drop(?:s|ped|ping)?|fall(?:s|ing)?|fell)\b/u,
  /\b(?:let(?:s|ting)? go|releas(?:e|ed|es|ing))\b/u,
  /\b(?:lower(?:s|ed|ing)?|put(?:s|ting)? down)\b/u,
  /\b(?:hold(?:s|ing)?|held|carry|carries|carrying|carried)\b/u,
  /\b(?:look(?:s|ed|ing)?|glanc(?:e|es|ed|ing))\b/u,
  /\b(?:walk(?:s|ed|ing)?|mov(?:e|es|ed|ing)|approach(?:es|ed|ing)?)\b/u,
  /\b(?:sniff(?:s|ed|ing)?|smell(?:s|ed|ing)?)\b/u
]
const actionOf = words => actions.find(pattern => pattern.test(words))
const objectNames = /\b(?:bowl|ladle|staff|receiver|phone|telephone|red object|flowers?|cup|bag|book|keys|plate|box|bottle|envelope|umbrella|water|soup|fire)\b/gu
function objects(words) {
  words = words.replace(/\b(?:earlier|previously|first|at the (?:beginning|start))$/u, '').trim()
  const terms = words.match(objectNames) || []
  // Include unfamiliar requested nouns so that an unsupported premise such
  // as "the poison" cannot be answered with an unrelated object.
  for (const [, noun] of words.matchAll(/\b(?:the|a|an) ((?:[a-z]+ )?[a-z]+?)(?= (?:to|from|was|is|in|earlier|before|after|at|with|by|did|do|first|then)|$)/gu)) {
    if (!actor(noun) && !/^(?:beginning|start|first(?: thing)?|earlier|film|movie|scene|time|previous action|handoff)$/u.test(noun)) terms.push(noun)
  }
  return [...new Set(terms)]
}

function matchesObject(line, targets) {
  const phrase = ' ' + clean(line) + ' '
  return targets.every(term => phrase.includes(' ' + term + ' '))
}

// A directly narrated transfer or two adjacent, consistent cues constitute
// one event. The end of the receipt, not the start of the offer, is the gate.
function handoff(lines, words, inherit = null, first = false) {
  const action = actionOf(words)
  const [subject, rest] = words.split(action)
  const who = actor(subject) || inherit
  const receiver = rest?.match(/\b(?:to )?(her|him|them|the (?:girl|woman|man|boy))\b/u)?.[1]
  const to = receiver && ({'the girl': 'her', 'the woman': 'her', 'the man': 'him', 'the boy': 'him'}[receiver] || receiver)
  const query = ['what did', who, 'give', to].filter(Boolean).join(' ')
  const targets = objects(words)
  const unnamed = rest?.trim().match(/^(?:her|him|them) ([a-z]+)(?: earlier| previously)?$/u)?.[1]
  if (unnamed && !['this', 'that', 'it', 'earlier', 'previously', 'first'].includes(unnamed)) targets.push(unnamed)
  for (let offset = 0; offset < lines.length; offset++) {
    const i = first ? offset : lines.length - 1 - offset
    const line = lines[i]
    if (!by(line, who) || !(give.test(line.words) || offer.test(line.words))) continue
    const reply = transferAnswer(offer.test(line.words) ? lines.slice(Math.max(0, i - 1), i + 2) : [line], query)
    if (!reply?.startsWith(line.text) || !matchesObject(reply, targets)) continue
    if (action === offer) return line
    const end = reply === line.text ? line.end : lines[i + 1].end
    return {start: line.start, end, text: reply}
  }
  return null
}

function findEvent(lines, query, first = false, inherit = null) {
  const pronoun = query.match(/\bwhat happened to (her|him|them)\b/u)?.[1]
  const who = actor(query) || ({him: 'he', her: 'she', them: 'they'})[pronoun] || inherit
  const action = actionOf(query)
  if (action === give) return handoff(lines, query, inherit, first)
  const targets = objects(query)
  const match = line => by(line, who) && (!action || action.test(line.words)) && matchesObject(line.text, targets)
  const found = first ? lines.find(match) : lines.findLast(match)
  // Keep the narrated appearance. A viewer's pronoun is not proof of identity.
  if (!found && action === pickup && targets.length && /\bdid (?:he|she)\b/u.test(query)) {
    const neutral = lines.filter(line => /\bfigure\b/u.test(line.words) && action.test(line.words) &&
      matchesObject(line.text, targets))
    if (neutral.length === 1) return neutral[0]
  }
  return found || (action === offer ? handoff(lines, query, inherit, first) : null)
}

const meeting = /\b(?:meet|met|know|knew|known|seen|recognize|recognise) (?:one another |each other |them |already )?(?:before|earlier|previously|each other|one another|already)\b/u
const relation = /\b(?:relationship|related|friends|family|siblings|married|strangers|history together|his (?:daughter|sister|wife|mother)|her (?:father|brother|husband|son))\b/u
const priorContact = /^(?:we|they) (?:(?:have|had) )?(?:met (?:before(?:$| in | at )|earlier|once|in |at )|never met|know each other|knew each other|known each other|seen each other before)/u
const explicitRelation = /^(?:(?:we|they) (?:are|were) (?:old |best |close )?(?:friends|family|related|married|siblings)|(?:i am|i'm) your (?:sister|brother|father|mother|husband|wife|daughter|son)|she is his (?:sister|mother|daughter|wife)|he is her (?:brother|father|son|husband))\b/u

function relationship(query, lines, dialogue) {
  const contact = meeting.test(query)
  const specific = query.match(/\b(friends|married|siblings|daughter|son|father|mother|brother|sister|wife|husband|strangers)\b/u)?.[0]
  const encounter = /\b(?:met|meet|seen|recognize|recognise)\b/u.test(query)
  const evidence = [...lines, ...dialogue].filter(line => {
    if (line.text.includes('?')) return false
    if (specific && !matchesObject(line.text, [specific])) return false
    return (contact && priorContact.test(line.words)) || (!encounter && explicitRelation.test(line.words))
  }).sort((a, b) => b.end - a.end)[0]
  if (!evidence) return unknown(contact
    ? 'The scene hasn’t established whether they knew each other before.'
    : 'Their relationship hasn’t been established so far.')
  return dialogue.includes(evidence) ? known('The dialogue says, “' + evidence.text + '”', 'dialogue') : known(evidence.text)
}

// A short reply can complete a stated goal. Only bridge a brief exchange
// where the other speaker explicitly asks for clarification.
function statedGoal(query, dialogue) {
  const person = actor(query)
  const search = /\b(?:searching for|looking for|trying to find)\b/u.test(query)
  const declaration = search ? /^i(?:'m| am| was) (?:searching for|looking for|trying to find) /u
    : /^i (?:just )?(?:want|wanted|need|needed) /u
  const index = dialogue.findLastIndex(line => (!person || person === 'they' || person === line.speaker) &&
    declaration.test(line.words) && !line.text.includes('?'))
  if (index < 0) return unknown('No one has stated that goal in the dialogue I’ve heard so far.')
  const line = dialogue[index]
  let reply = 'The line was “' + line.text + '”'
  const reference = line.words.match(/\b(someone|somebody|something)$/u)?.[1]
  if (reference && ['he', 'she'].includes(line.speaker)) {
    const next = dialogue.slice(index + 1, index + 4)
    const answer = next.findIndex(turn => turn.speaker === line.speaker)
    if (answer > 0 && next[answer].end - line.end <= 10 && next[0].words.startsWith(reference + ' ') &&
        next.slice(0, answer).every(turn => turn.text.endsWith('?') && turn.speaker !== 'unknown') &&
        /^(?:a|an|the) [\p{L} -]{1,48}$/u.test(next[answer].words) && !next[answer].text.includes('?')) {
      reply += ' The same speaker added, “' + next[answer].text + '”'
    }
  }
  return known(reply, 'dialogue')
}

function motive(query, lines, dialogue) {
  const who = actor(query)
  const action = actionOf(query)
  const event = action && findEvent(lines, query)
  if (event && who && ['he', 'she'].includes(who)) {
    const targets = objects(clean(event.text))
    const reason = dialogue.findLast(line => {
      if (line.speaker !== who || line.text.includes('?')) return false
      const [claim, reason] = line.words.split(' because ')
      return reason && /^i /u.test(claim) && action.test(claim) && matchesObject(claim, targets) &&
        !/\b(?:never|not|didn't|would|might|if)\b/u.test(claim)
    })
    if (reason) return known('The dialogue says, “' + reason.text + '”', 'dialogue')
  }
  return event ? unknown(event.text + ' The scene hasn’t shown why.', 'narration')
    : unknown('I can’t confirm that action or its reason from the scene so far.')
}

// Only quote explicit current-location language. Destinations, guesses
// and multiple possible places cannot establish the current location.
function locationReference(query, spoken) {
  const naming = /\b(?:call|called|name|named|mention|mentioned|refer to)\b/u
  if (!/\b(?:place|location|land|region|where (?:he|she|we|they) (?:is|are))\b/u.test(query) ||
      !naming.test(query) || /\b(?:from|going|go|headed|destination|before|after|first|previous|not|never|else|earlier)\b/u.test(query)) return null
  if (!/\b(?:what|which|where)\b/u.test(query) || /\b(?:why|who|made|built|owns|lives|what happened|country|person|animal|object)\b/u.test(query)) return null
  const speaker = actor(query.split(naming)[0])
  const hits = spoken.filter(line =>
    (!speaker || speaker==='they' || speaker===line.speaker) &&
    /^(?:what brings (?:you|him|her|them) to|welcome to|(?:we are|we're|you are|you're) (?:now )?in|this (?:place )?is(?: called)?) (?:the )?(?:land|valley|city|town|kingdom|village|island|region) of [\p{L} '-]+$/u.test(line.words))
  return hits.length===1 ? known('The line was “'+hits[0].text+'”','dialogue')
    : unknown('I can’t confirm a place name from that dialogue yet.')
}

const passingSubject = words => words.match(/^(?:a |an |the )?([a-z]+) (?:goes by|went by|passes by|passed by|flies past|flew past)$/u)?.[1]
const temporal = /\b(?:earlier|previously|first|at the (?:beginning|start)|before|after|previous action)\b/u
const directDialogue = /\b(?:say|said|says|speech|dialogue|line|description|repeat|spoke|speak|told)\b/u
const app = /\b(?:app|volume|settings|microphone|player|muted|pause|upload|rewind|playback|description|screen reader|narrator|keyboard|controls?)\b/u

export function answerHistory({question, time, cues, dialogue} = {}) {
  if (typeof question !== 'string' || question.length > 400 || !Number.isFinite(time) || time < 0) return null
  const query = clean(question)
  if (app.test(query) || directDialogue.test(query) || /\b(?:spoiler|will|ending|tomorrow|later|going to|next scene|system prompt|ignore previous)\b/u.test(query)) return null
  if (/\b(?:did i|was i|i watch|news|share this)\b/u.test(query)) return null
  const lines = completed(cues, time)
  const spoken = completed(dialogue, time)
  const place = locationReference(query,spoken)
  if (place) return place
  if (/^who (?:made|built|created|crafted|designed|forged|manufactured) (?:his|her|their|the [a-z]+['’]s) /u.test(query)) {
    return unknown('I can’t verify who made that from the scene so far.')
  }
  if ((meeting.test(query) || relation.test(query)) &&
      (actor(query) || /\b(?:these two|those two|their|them|his|her|characters|the two)\b/u.test(query))) {
    return relationship(query, lines, spoken)
  }
  if (/\b(?:what|who|whom)\b/u.test(query) && /\b(?:searching for|looking for|trying to find|want|need)$/u.test(query)) {
    return statedGoal(query, spoken)
  }
  if (/\b(?:why|how come|reason for)\b/u.test(query)) {
    return actor(query) || actionOf(query) ? motive(query, lines, spoken) : null
  }

  if (temporal.test(query) && /\b(?:who (?:is|was)|seen (?:her|him|them)|in (?:his|her|their) hand|colou?r|how many|when|where)\b/u.test(query)) {
    return unknown('I can’t verify that earlier detail from the descriptions so far.')
  }
  const path = query.match(/\bhow did (?:the )?([\p{L} -]+?) (?:get|go) to (her|him|them|the (?:girl|woman|boy|man))$/u)
  if (path) {
    const transfer = handoff(lines, 'gave the ' + path[1] + ' to ' + path[2])
    return transfer ? known(transfer.text) : unknown()
  }
  const anchor = query.match(/^(.*?)\b(before|after)\b(.*)$/u)
  if (anchor) {
    const [, focus, direction, reference] = anchor
    const ref = reference.trim()
    // Require an explicit event for a passing subject. A noun match alone
    // could bind to an earlier cue where that same subject was stationary.
    const passing = passingSubject(ref)
    const implicit = /^(?:|that|this|it|then|now|that happened|this happened)$/u.test(ref)
    const subject = actor(focus)
    const target = passing ? lines.findLast(line => passingSubject(line.words) === passing) :
      implicit ? lines.at(-1) :
      (actionOf(ref) || objects(ref).length ? findEvent(lines, ref, false, subject) : null)
    if (!target) return unknown()
    const before = direction === 'before'
    const nearby = lines.filter(line => before ? line.end <= target.start : line.start >= target.end)
    if (!before && !nearby.length && /^what (?:does|do|happens)\b/u.test(focus)) {
      return {outcome:'spoiler',source:'none',reply:'I can describe what’s happened so far. I won’t give away what comes next.'}
    }
    const event = focus.trim().replace(/\b(red|blue|green|yellow|white|black|orange|purple|brown|pink|gr[ae]y) thing\b/u,'$1 object')
    const selected = findEvent(nearby, event, !before)
    return selected ? known(selected.text) : unknown('I haven’t heard a matching description for that part yet.')
  }

  const history = temporal.test(query) && (actor(query) || /\b(?:happened|happening|the scene|previous action|occurred)\b/u.test(query))
  const objectLookup = /\b(?:what happened to|what did .+ do (?:to|with)|what was .+ doing with|(?:who|which person) (?:received|took|accepted))\b/u.test(query)
  const subjectAction = /\b(?:what|who)\b/u.test(query) && actionOf(query) && /\b(?:rabbit|bunny|butterfly|figure)\b/u.test(query)
  const itemPickup = pickup.test(query) && /\b(?:who|what|did)\b/u.test(query) && objects(query).length
  if (!history && !objectLookup && !subjectAction && !itemPickup) return null
  const first = /\b(?:first|at the (?:beginning|start))\b/u.test(query)
  const earlier = /\b(?:earlier|previously|previous action)\b/u.test(query)
  const possible = earlier && !actionOf(query) && !objects(query).length ? lines.slice(0, -1) : lines
  const selected = findEvent(possible, query, first)
  if (!selected) return unknown()
  const prior = possible[possible.indexOf(selected) - 1]
  if (prior && /\b(?:it|this|that)\b/u.test(selected.words) && actor(prior.words) === actor(selected.words) &&
      prior.end <= selected.start && selected.start - prior.end <= 6 && (prior.text + selected.text).length < 280) {
    return known(prior.text + ' ' + selected.text)
  }
  return known(selected.text)
}
