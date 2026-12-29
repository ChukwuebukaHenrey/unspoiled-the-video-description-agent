// @ts-check
/** @typedef {{speaker:'he'|'she',text:string,start:number,end:number}} Turn */
/** @typedef {{id:string,task:string,body:string,coda:string,dialogue:Turn[]}} Story */
/** @typedef {{scene:number, ask:boolean}[]} Order */

/** Each condition and each scene goes first equally often over four orders.
 * @returns {Order[]} */
export function orders() {
  return [
    [{scene:0,ask:true},{scene:1,ask:false}],
    [{scene:1,ask:true},{scene:0,ask:false}],
    [{scene:1,ask:false},{scene:0,ask:true}],
    [{scene:0,ask:false},{scene:1,ask:true}]
  ]
}

/** @param {(args:{question:string, dialogue:Turn[], time:number}) => string|null} answerDialogue */
export function listenerPage(answerDialogue) {
  /** @param {string} id */
  const element = id => {
    const el = document.getElementById(id)
    if (!el) throw Error('Missing control ' + id)
    return el
  }
  /** @type {{stories:Story[], orders:Order[]}} */
  const data = JSON.parse(element('data').textContent || '')
  const audio = document.querySelector('audio')
  if (!audio) throw Error('Missing audio')
  const task = element('task')
  const question = element('question')
  const ask = element('ask')
  const answer = element('answer')
  const play = element('play')
  const status = element('status')
  const next = element('next')
  const step = element('step')
  const elapsed = element('elapsed')
  const directions = element('directions')
  const order = element('order')
  if (!(order instanceof HTMLSelectElement)) throw Error('Order selector is missing')
  let round = 0
  let story = data.stories[0]
  let started = 0
  let atCoda = false
  let ended = false
  let completedTime = 0
  const announceError = () => {
    status.textContent = 'Cannot play this audio. Stop the session and check playback with the facilitator.'
  }
  const listen = () => {
    status.textContent = ''
    void audio.play().catch(error => {
      if (error.name !== 'AbortError') announceError()
    })
  }
  const start = () => {
    const {scene,ask:canAsk} = data.orders[order.selectedIndex][round]
    story = data.stories[scene]
    started = 0
    atCoda = false
    completedTime = 0
    next.hidden = true
    task.hidden = true
    answer.textContent = elapsed.textContent = status.textContent = ''
    ask.hidden = !canAsk
    play.hidden = false
    play.textContent = 'Play scene'
    step.textContent = 'Scene ' + story.id + ', ' + (round+1) + ' of 2'
    directions.textContent = 'Listen until the pause. ' + (canAsk
      ? 'Ask Unspoiled for a line. You can replay if needed.'
      : 'Use rewind to recover a line.') + ' Then return to the story.'
    audio.src = story.body
    step.focus()
  }
  element('agree').onclick = () => {
    element('begin').hidden = true
    element('session').hidden = false
    start()
  }
  play.onclick = () => {
    if (audio.paused) listen()
    else audio.pause()
  }
  audio.onplaying = () => {
    play.textContent = 'Pause'
    play.hidden = false
    if (atCoda && !completedTime) {
      completedTime = performance.now()
      play.focus()
    }
  }
  audio.onpause = () => { play.textContent = 'Continue listening' }
  audio.onerror = announceError
  audio.onended = () => {
    play.hidden = true
    if (ended) return
    if (atCoda) {
      directions.textContent = 'Please retell the scene in your own words, without help. Tell us if anything was unclear.'
      elapsed.textContent = 'Time away from the story, ' + ((completedTime-started)/1000).toFixed(1) + ' seconds.'
      step.textContent = 'Scene ' + story.id + ' complete'
      step.focus()
      next.hidden = round === 1
      status.textContent = directions.textContent
    } else if (!started) {
      started = performance.now()
      task.hidden = false
      directions.textContent = ''
      question.textContent = story.task
      question.focus()
    } else {
      status.textContent = 'Back at the pause. Rewind again or return to the story.'
    }
  }
  ask.onclick = () => {
    audio.pause()
    const reply = answerDialogue({question:story.task,dialogue:story.dialogue,time:audio.currentTime})
    answer.textContent = reply?.includes('“') ? reply : 'I don’t know. Try a replay.'
  }
  element('back').onclick = () => {
    answer.textContent = ''
    audio.currentTime = Math.max(0,audio.currentTime-10)
    listen()
  }
  element('resume').onclick = () => {
    answer.textContent = ''
    task.hidden = true
    atCoda = true
    audio.src = story.coda
    listen()
  }
  next.onclick = () => {
    round++
    start()
  }
  element('stop').onclick = () => {
    ended = true
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
    answer.textContent = elapsed.textContent = ''
    element('begin').hidden = element('session').hidden = true
    element('stop').hidden = true
    status.textContent = 'Session ended and cleared. Reload to start again.'
    status.tabIndex = -1
    status.focus()
  }
}
