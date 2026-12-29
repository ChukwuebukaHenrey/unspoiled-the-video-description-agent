// @ts-check
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// Only this exact un-narrated cut is cleared for this release. Review receipts
// are never themselves publication authority. Rights remain a separate gate.
const originalHash = 'f05096eaf2e5c3285571b73b96261243121b7314a6e3e8722e660f7c92349dfd'
const media = /\.(?:mp[234]|m4[av]|ogg|oga|ogv|opus|wav|aac|flac|mov|avi|mkv|webm|vtt|srt|ass|ttml|m3u8|mpd)$/iu

/** @param {string} outputDir */
export function validatePublication(outputDir) {
  const draftLines = ['modes','agent'].flatMap(folder => {
    const source = new URL('../data/sample/' + folder + '/',import.meta.url)
    return readdirSync(source).filter(name=>name.endsWith('.vtt')).flatMap(name =>
      readFileSync(new URL(name,source),'utf8').split(/\r?\n/u)
        .filter(line=>line && line!=='WEBVTT' && !line.includes('-->')))
  })
  let found = false
  /** @param {string} relative */
  function visit(relative) {
    const path = join(outputDir, relative)
    const stat = lstatSync(path)
    if (stat.isDirectory()) {
      for (const entry of readdirSync(path)) visit(relative ? relative + '/' + entry : entry)
      return
    }
    if (!stat.isFile()) throw Error('Unexpected file in release: ' + relative)
    const bytes = readFileSync(path)
    if (relative === 'sample/original.mp4') {
      if (createHash('sha256').update(bytes).digest('hex') !== originalHash) {
        throw Error('Changed original cut: ' + relative)
      }
      found = true
      return
    }
    const head = bytes.subarray(0,32).toString('utf8')
    const text = /\.(?:html|json|m?js|css|txt)$/iu.test(relative) ? bytes.toString() : ''
    if (draftLines.some(line=>text.includes(line)) || media.test(relative) || /^(?:pilot|review|sample\/(?:agent|modes))(?:\/|$)/iu.test(relative) ||
        /(?:^|\/)cues\.(?:js|mjs|json)$/iu.test(relative) ||
        /^(?:\uFEFF?WEBVTT|OggS|RIFF....WAVE|fLaC|ID3)/u.test(head) ||
        bytes.toString('ascii',4,8) === 'ftyp') {
      throw Error('No published narration approval for ' + relative)
    }
  }
  visit('')
  if (!found) throw Error('Original cut is missing')
}
