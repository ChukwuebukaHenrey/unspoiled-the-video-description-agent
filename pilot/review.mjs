// @ts-check
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

/** @typedef {[number,number]} Interval */
/** @typedef {{id:string, start:number, end:number, reveal:number, text:string,
 *  who:string, action:string, recipient:string, evidence:string, status:'pending', conflict:boolean}} Line */
/** @typedef {{id:string, fingerprint:string, speech:Interval[], lines:Line[]}} Edition */

// Silero intervals in seconds on the 40 s source, before the inserted holds.
// This is a lower bound. The person reviewing must also listen for missed speech.
/** @type {Interval[]} */
const speech = [
  [.992,1.408],[1.44,2.272],[2.368,2.656],[2.72,2.976],[3.04,3.264],
  [5.568,6.368],[6.432,7.68],[7.808,8.032],[11.776,14.432],[15.456,16.992],
  [19.104,19.424],[21.376,21.92],[23.296,25.472],[27.232,27.52],[29.088,30.368],
  [31.712,32.736],[33.888,33.984],[34.016,34.784],[37.312,37.504],[37.536,38.08]
]
// Invert each reviewed adaptive-heart dialogue boundary on its own.
// Times within a hold map to the same frame of the original film.
/** @param {number} time @param {Interval[]} pauses */
function sourceTime(time,pauses) {
  return pauses.reduce((t,[at,duration]) => t <= at ? t : Math.max(at,t-duration),time)
}

// The editor proposed these actions and source times. Verify them against the
// film itself. A reference to a frame does not establish the claim.
/** @type {Record<string,[string,string,string]>} */
const actions = {
  'He lowers his staff.': ['Man','lowers his staff','None'],
  'He lets go.': ['Man','releases his grip','Check which object'],
  'He crouches by the fire.': ['Man','crouches beside the fire','None'],
  'He tips a ladle over a bowl.': ['Man','tips a ladle over a bowl','None'],
  'He offers it to her.': ['Man','offers the bowl','Woman'],
  'She takes the bowl.': ['Woman','takes the bowl','From the man'],
  'He sits opposite her.': ['Man','sits down','Across from the woman'],
  'She looks down.': ['Woman','looks down','None'],
  'Her face reflects in the liquid.': ['Woman','appears reflected in liquid','None'],
  'Her eyes open.': ['Woman','opens her eyes','None']
}

/** @param {string} stamp */
function timestamp(stamp) {
  if (!/^00:00:[0-5]\d\.\d{3}$/u.test(stamp)) throw Error('Unexpected cue time')
  return Number(stamp.slice(6))
}

/** @param {Edition} edition */
export function validateTiming({ speech, lines }) {
  if (!lines.length || !speech.length) throw Error('Missing timing information')
  for (const [start,end] of speech) {
    if (!(start >= 0 && end > start && Number.isFinite(end))) throw Error('Invalid speech')
  }
  let previous = 0
  for (const line of lines) {
    if (!(line.start >= previous && line.start < line.end && Number.isFinite(line.end))) {
      throw Error('Invalid or overlapping cues at ' + line.id)
    }
    if (!(line.reveal >= 0 && line.start >= line.reveal)) throw Error('Early reveal at ' + line.id)
    if (speech.some(([start,end]) => line.start < end && line.end > start)) {
      throw Error('Overlaps speech at ' + line.id)
    }
    previous = line.end
  }
}

/** @returns {Edition[]} */
export function buildDrafts() {
  const folder = new URL('../data/sample/modes/',import.meta.url)
  /** @param {string} name */
  const file = name => readFileSync(new URL(name,folder))
  /** @type {Record<string,Interval[]>} */
  const holds = JSON.parse(file('index.json').toString())
  /** @type {{fire:[number,string,string][]}} */
  const references = JSON.parse(readFileSync(new URL('../evaluation/story/edited.json',import.meta.url),'utf8'))
  /** @type {{bowl: {start:number,end:number}[]}} */
  const { bowl } = JSON.parse(file('../dialogue/lines.json').toString())
  const dialogue = bowl.map(({start,end}) => [sourceTime(start,holds['adaptive-heart']),sourceTime(end,holds['adaptive-heart'])])
  return Object.entries(holds).map(([id,pauses]) => {
    if (!/^(standard|adaptive|extended)-(heart|michael)$/u.test(id)) throw Error('Unknown mix')
    /** @param {number} t */
    function shifted(t) {
      return t + pauses.reduce((sum,[at,duration]) => sum + (at < t ? duration : 0),0)
    }
    /** @type {Interval[]} */
    const intervals = speech.map(([start,end]) => {
      if (pauses.some(([at]) => at >= start && at < end)) throw Error('Hold inside speech')
      return [shifted(start),shifted(end)]
    })
    for (const [start,end] of dialogue) {
      const points = [start,...pauses.map(([at])=>at).filter(at=>at>start && at<end),end]
      for (let i=1;i<points.length;i++) {
        const offset = pauses.reduce((sum,[at,duration]) => sum + (at<=points[i-1] ? duration : 0),0)
        intervals.push([points[i-1]+offset,points[i]+offset])
      }
    }
    const vtt = file(id + '.vtt')
    const [header,...blocks] = vtt.toString().trim().replaceAll('\r\n','\n').split('\n\n')
    if (header !== 'WEBVTT') throw Error('Invalid draft track')
    /** @type {Line[]} */
    const lines = blocks.map((block,i) => {
      const [range,text,extra] = block.split('\n')
      const [from,to,third] = range.split(' --> ')
      const reference = references.fire.find(row => row[2] === text)
      if (!reference || !Object.hasOwn(actions,text) || extra !== undefined || third !== undefined) {
        throw Error('Cue needs evidence for ' + id)
      }
      const [who,action,recipient] = actions[text]
      const source = reference[0]
      const start = timestamp(from), end = timestamp(to), reveal = shifted(source)
      const conflict = start < reveal || intervals.some(([a,b])=>start<b && end>a)
      return {id: id + '-' + (i+1), start, end, text, conflict,
        who, action, recipient, reveal, status:'pending',
        evidence:'Sintel fireside cut, source ' + source.toFixed(2) + ' s. Compare the shot at this time.'}
    })
    const fingerprint = createHash('sha256').update(JSON.stringify({id,intervals,lines}))
      .update(vtt).update(file(id + '.mp4')).digest('hex')
    const edition = { id, speech:intervals, lines, fingerprint }
    return edition
  })
}

/** Check a person's decision against the copy they saw. This is an attestation,
 * not an identity service. Only a trusted reviewer can supply these receipts.
 * @param {Edition} edition @param {unknown} receipt */
export function validateReceipt(edition,receipt) {
  validateTiming(edition)
  if (!receipt || typeof receipt !== 'object' || !('edition' in receipt) ||
      receipt.edition !== edition.id || !('fingerprint' in receipt) ||
      receipt.fingerprint !== edition.fingerprint || !('attested' in receipt) ||
      receipt.attested !== true || !('decisions' in receipt) ||
      !Array.isArray(receipt.decisions) || receipt.decisions.length !== edition.lines.length) {
    throw Error('Missing, incomplete or stale review')
  }
  for (const [i,line] of edition.lines.entries()) {
    const decision = receipt.decisions[i]
    if (!(decision?.id === line.id && decision.status === 'approved')) {
      throw Error('Withheld line ' + line.id)
    }
  }
}
