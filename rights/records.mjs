// @ts-check
/** @typedef {{owner:string, sourceUrl:string, licence:string, allowedUses:string, credit:string, changes:string}} Terms */
/** @typedef {{sha256:string, layers:string[]}} Entry */
/** @typedef {Record<string, Entry>} Inventory */

/**
 * Each file points to one or more complete terms. A written description
 * never stands in for a voice model, picture, film audio or subtitle.
 * @param {Inventory} files
 * @param {Record<string, Terms>} sources
 */
export function validateRecords(files, sources) {
  const fields = /** @type {const} */ (['owner','sourceUrl','licence','allowedUses','credit','changes'])
  for (const [id, record] of Object.entries(sources)) {
    for (const key of fields) {
      const value = record?.[key]
      if (typeof value !== 'string' || !value.trim() || /^(?:unknown|pending|tbd|n\/a|none)$/i.test(value.trim())) {
        throw Error('Missing rights ' + id + '.' + key)
      }
    }
    if (!URL.canParse(record.sourceUrl) || new URL(record.sourceUrl).protocol !== 'https:') {
      throw Error('Invalid source link ' + id)
    }
  }
  for (const [path, entry] of Object.entries(files)) {
    const layers = entry?.layers
    if (!/^[a-f0-9]{64}$/.test(entry?.sha256) || !Array.isArray(layers) || !layers.length ||
        new Set(layers).size !== layers.length ||
        layers.some(id => typeof id !== 'string' || !Object.hasOwn(sources, id))) {
      throw Error('Incomplete rights record ' + path)
    }
    if ((path === 'pages/dialogue.json' || path === 'data/sample/dialogue/lines.json') && !layers.includes('sintel.subtitle') ||
        path === 'data/sample/dialogue/lines.json' && !layers.includes('elephants.subtitle')) {
      throw Error('Missing subtitle rights ' + path)
    }
    if (path === 'pilot/scenes.mjs' && !['pilot','flite.rms','flite.slt'].every(id => layers.includes(id))) {
      throw Error('Missing pilot dialogue or voice terms')
    }
    const film = layers.find(s => s.endsWith('.picture'))?.split('.')[0]
    const mp4 = path.endsWith('.mp4')
    const audio = path.endsWith('.m4a')
    if (mp4 && (!film || !layers.includes(film + '.soundtrack'))) throw Error('Missing matching picture or soundtrack ' + path)
    if (audio && !path.endsWith('-voice.m4a') && !layers.some(id => id.endsWith('.soundtrack'))) {
      throw Error('Missing soundtrack ' + path)
    }
    if (/\.(vtt|srt)$/.test(path) && !layers.includes('script')) throw Error('Missing timed text ' + path)
    if ((audio || mp4) && !/\/(?:film\.mp4|original\.mp4|by-the-fire-original\.m4a)$/.test(path)) {
      if (!layers.includes('script') || !layers.includes(path.includes('michael') ? 'am_michael' : 'af_heart')) {
        throw Error('Missing narration script or voice ' + path)
      }
    }
  }
}

/** @param {Record<string,{license?:string}>} packages */
export function validateDependencies(packages) {
  const accepted = new Set(['MIT','Apache-2.0','BlueOak-1.0.0','ISC','BSD-3-Clause','0BSD','MPL-2.0'])
  for (const [name, entry] of Object.entries(packages)) {
    if (!name) continue // The root package uses the repository LICENSE.
    if (name === 'node_modules/sentry' && entry.license === 'FSL-1.1-Apache-2.0') continue
    if (!entry.license || !accepted.has(entry.license)) throw Error('Review package licence ' + name)
  }
}
