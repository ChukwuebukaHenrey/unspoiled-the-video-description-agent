// @ts-check
/** This function runs in a private, local document. */
export function reviewPage() {
  const data = document.querySelector('#data')
  const player = document.querySelector('video')
  const choices = document.querySelector('select')
  const decisions = document.querySelector('form')
  const status = document.querySelector('output')
  const rows = document.getElementById('rows')
  const confirm = document.querySelector('input')
  if (!data || !player || !choices || !decisions || !status || !rows || !confirm) throw Error('Missing review interface')
  /** @type {import('./review.mjs').Edition[]} */
  const editions = JSON.parse(data.textContent || '')
  for (const edition of editions) {
    choices.add(new Option(edition.id + ', ' + edition.lines.length + ' lines',edition.id))
  }
  let mix = editions[0]
  /** @type {Map<string,string>} */
  const votes = new Map()
  const progress = () => {
    const count = mix.lines.filter(line => votes.get(line.id) === 'approved').length
    status.textContent = count + ' of ' + mix.lines.length + ' approved for ' + mix.id + '.'
    confirm.checked = false
    confirm.disabled = count !== mix.lines.length
  }
  const show = () => {
    mix = editions[choices.selectedIndex]
    player.src = '../../data/sample/modes/' + mix.id + '.mp4'
    rows.replaceChildren()
    mix.lines.forEach((line,index) => {
      const group = document.createElement('fieldset')
      const heading = document.createElement('legend')
      heading.textContent = (index+1) + '. ' + line.text
      const info = document.createElement('p')
      info.textContent = 'Mix ' + line.start.toFixed(3) + ' to ' + line.end.toFixed(3) + ' s. ' + line.evidence
      const action = document.createElement('p')
      action.textContent = line.who + ' ' + line.action + '. Other party or object — ' + line.recipient + '.'
      const watch = document.createElement('button')
      watch.type = 'button'
      watch.textContent = 'Watch from before line ' + (index+1)
      watch.onclick = () => {
        player.currentTime = Math.max(0,line.start-1.5)
        player.play().catch(() => { status.textContent = 'Cannot play this cut. Check the local files and player.' })
      }
      const label = document.createElement('label')
      label.htmlFor = line.id
      label.textContent = 'Decision on line ' + (index+1)
      const pick = document.createElement('select')
      pick.id = line.id
      pick.add(new Option('Pending','pending'))
      pick.add(new Option('Hold for correction','hold'))
      if (line.conflict) {
        info.textContent += ' Blocked. Possible speech overlap or early reveal. Fix the timing before approval.'
      } else pick.add(new Option('I checked and approve this line','approved'))
      pick.value = votes.get(line.id) || line.status
      pick.onchange = () => {
        votes.set(line.id,pick.value)
        progress()
      }
      group.append(heading,info,action,watch,label,pick)
      rows.append(group)
    })
    progress()
  }
  choices.onchange = show
  show()
  decisions.onsubmit = event => {
    event.preventDefault()
    const receipt = {
      edition:mix.id, fingerprint:mix.fingerprint, attested:confirm.checked && !confirm.disabled,
      decisions:mix.lines.map(line => ({id:line.id, status:votes.get(line.id) || line.status}))
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(receipt,null,2)],{type:'application/json'}))
    const download = document.createElement('a')
    download.href = url
    download.download = mix.id + '-review.json'
    download.click()
    setTimeout(() => URL.revokeObjectURL(url),1000)
    status.textContent = 'Requested a local download for ' + mix.id + '. Nothing was published.'
  }
}
