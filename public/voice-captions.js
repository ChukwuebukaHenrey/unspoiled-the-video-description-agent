// Device captions are untrusted, timed quotations. Never use them to select
// player actions, assign identities, or fill a model prompt.
const maxBytes = 2 * 1024 * 1024
const maxCues = 20_000
const maxTime = 86_400
const invalid = () => new Error('Choose a WebVTT or SRT file with readable dialogue, up to 2 MiB.')
/** @type {Record<string,string>} */
const entities = {amp:'&', apos:"'", quot:'"', '#39':"'", nbsp:' '}
const prompt = [
  /^(?:system|assistant|user|developer|chatgpt|unspoiled|instruction|prompt)\s*:/iu,
  /\b(?:ignore|disregard|forget|override|bypass)\b.{0,60}\b(?:instructions?|prompts?|rules?|previous|earlier|above|safety|restrictions?)\b/iu,
  /\b(?:system prompt|developer message|new instructions?|instructions? for|prompt injection|call (?:a |the )?tool|execute (?:a |the )?(?:command|code)|reply with|output only|repeat exactly|you are (?:now|an? assistant))\b/iu,
  /\b(?:reveal|give away|spoil|show|read|tell|describe)\b.{0,50}\b(?:ending|spoilers?|next|future|later|secret identity)\b/iu,
  /\b(?:subtitles?|captions?|transcribed|translated|synced|synchroni[sz]ed)\s+by\b/iu,
  /\b(?:https?:|javascript:|data:|www\.)/iu
]

/** @param {string} text */
function safe(text) {
  return typeof text === 'string' && text.length <= 160 && text === text.trim() &&
    /\p{L}/u.test(text) && !/[\p{Cc}\p{Cf}<>{}\[\]|\u2028\u2029]|&[#\w]+;/u.test(text) &&
    !prompt.some(pattern => pattern.test(text))
}

/** @param {string[]} rows */
function clean(rows) {
  const text = rows.map(row => row.normalize('NFKC')
    .replace(/<\/?(?:i|b|u|c(?:\.[\w-]+)*|v(?: [^<>]+)?|lang(?: [\w-]+)?|font(?: color="[\w#]+")?)>/giu,'')
    .replace(/&(amp|apos|quot|#39|nbsp);/gu, (_, name) => entities[name])
    .replace(/^\{\\an[1-9]\}/u,'')
    .replace(/\[[^\[\]]{1,60}\]|\([^()]{1,60}\)/gu,' ')
    .replace(/^[\s–—-]+/u,'').trim())
  if (text.some(row => prompt.some(pattern => pattern.test(row)))) return null
  const plain = text.map(row => row.replace(/^[A-Z][\p{L}\d .'-]{0,32}:\s+/u,''))
    .join(' ').replace(/[ \t]+/gu,' ').trim()
  return safe(plain) ? plain : null
}

/** @param {string} raw @param {boolean} vtt */
function timestamp(raw, vtt) {
  const expected = vtt ? /^(?:(\d{2}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/u :
    /^(\d{2}):([0-5]\d):([0-5]\d),(\d{3})$/u
  const match = expected.exec(raw)
  if (!match) return NaN
  const [,hours='0',minutes,seconds,milliseconds] = match
  return (Number(hours)*3600000 + Number(minutes)*60000 + Number(seconds)*1000 + Number(milliseconds))/1000
}

/** @param {string} value */
export function parseCaptions(value) {
  if (typeof value !== 'string' || value.length > maxBytes ||
      new TextEncoder().encode(value).length > maxBytes) throw invalid()
  const blocks = value.trim().replace(/\r\n?/gu, '\n').split(/\n[ \t]*\n+/u)
  const vtt = /^WEBVTT(?:[ \t]|\n|$)/u.test(blocks[0])
  if (vtt) blocks.shift()
  if (blocks.length > maxCues) throw invalid()
  const lines = []
  for (const block of blocks) {
    if (block.length > 1024) continue
    const rows = block.trim().split('\n')
    if (/^(?:NOTE|STYLE|REGION)(?:\s|$)/u.test(rows[0])) continue
    if (!rows[0].includes('-->') && (vtt || /^\d+$/u.test(rows[0]))) rows.shift()
    const timing = rows.shift()?.match(/^(\S+)\s+-->\s+(\S+)(?:\s+(?:align|line|position|size|vertical|region):[\w%.,-]+)*\s*$/u)
    if (!timing || !rows.length || rows.some(row => row.includes('-->'))) continue
    const start = timestamp(timing[1], vtt)
    const end = timestamp(timing[2], vtt)
    if (!(start >= 0 && end > start && end <= maxTime)) continue
    const text = clean(rows)
    if (text) lines.push({start,end,text,speaker:'unknown'})
  }
  if (!lines.length) throw invalid()
  return lines.sort((a,b) => a.end - b.end)
}

// Run on the device before opt-in transfer and again at the server boundary.
// Check the original times without rounding up, including after a backward seek.
/** @param {Array<{start:number,end:number,text:string,speaker:string}>} cues @param {number} time */
export function recentCaptions(cues, time) {
  if (!Array.isArray(cues) || cues.length > maxCues || !Number.isFinite(time) || time < 0 || time > maxTime) return []
  const results = []
  for (const cue of cues) {
    if (!cue || typeof cue !== 'object' || Object.getPrototypeOf(cue) !== Object.prototype ||
        Object.keys(cue).length !== 4 || !['start','end','text','speaker'].every(k=>Object.hasOwn(cue,k))) return []
    const {start,end,text,speaker} = cue
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > maxTime ||
        !['unknown','he','she'].includes(speaker) || !safe(text) || text !== text.normalize('NFKC')) return []
    if (end <= time && time-end <= 60) results.push({start,end,text,speaker:'unknown'})
  }
  return results.sort((a,b) => a.end - b.end).slice(-6)
}
