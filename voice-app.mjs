import {library, device} from './public/voice-library.js'

// Read-only advice. Match complete requests so a question about the movie,
// a player action, or an unrelated use of the same noun can fall through.
function normalize(question) {
  return question.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/^(?:hey |ok |okay )?(?:unspoiled |unspoilt )?/, '')
    .replace(/^(?:please )?(?:(?:can|could|would|will) you (?:please )?)?(?:(?:tell|show|explain to) me |remind me (?:of |about )?|let me know |i(?:d like| want) to know )?/, '')
    .replace(/(?: (?:please|thanks|thank you|for me|right now|at the moment|currently|now))+$/, '')
    .replace(/^whats /, 'what is ').replace(/^wheres /, 'where is ')
    .replace(/\b(?:movie|video|clip)(s?)\b/g, 'film$1')
    .replace(/\b(?:current|currently|presently|exactly) /g, '')
    .replace(/^how (?:do|can|should|would) (?:i|we) /, 'how to ')
}

function interval(value) {
  const parts = []
  for (const [unit, seconds] of [['hour', 3600], ['minute', 60], ['second', 1]]) {
    const n = Math.floor(value / seconds)
    if (n) parts.push(n + ' ' + unit + (n === 1 ? '' : 's'))
    value %= seconds
  }
  return parts.join(' ') || '0 seconds'
}

const answer = (topic, reply) => ({topic, reply})
const unavailable = topic => answer(topic, 'That player information is unavailable right now.')
const validSeconds = n => Number.isFinite(n) && n >= 0 && n <= 86400
const onOff = value => value ? 'on' : 'off'

function status(q, entry, time, player) {
  const {duration, volume, muted, rate, playing} = player
  if (/^(?:(?:what|which)(?: film)? (?:am i|are we) (?:watching|playing)|(?:what|which) film is (?:this|playing|selected|on)|what is (?:playing|on|this film(?: called)?|the film called)|(?:what is )?(?:the )?(?:(?:film )?title(?: of (?:the|this|my) film)?|name of (?:the|this|my) film|film name))$/.test(q)) {
    return answer('title', entry.id === 'local'
      ? 'You’re watching a video from your device.'
      : 'You’re watching ' + entry.title + ' from ' + entry.film + '.')
  }
  const askedUnit = q.match(/^how many (seconds|minutes) (?:remain|are left|are remaining)(?: in (?:this|the) film)?$/)?.[1]
  if (askedUnit || /^(?:how much(?: time| of (?:the|this|my) film)?(?: (?:is|do (?:i|we) have))? (?:left|remaining)|how much time remains|how much longer|how long(?: is left| remains| (?:before|until|till|to) (?:the end|(?:the film|this film|it) ends))|time (?:left|remaining)|(?:what is )?(?:the )?remaining time)(?: (?:in|of|on|for) (?:this|the|my) film)?$/.test(q)) {
    if (!validSeconds(time) || !validSeconds(duration) || duration === 0 || time > duration) return unavailable('remaining')
    if (duration === time) return answer('remaining', 'You’re at the end.')
    const left = Math.ceil(duration - time)
    const display = askedUnit === 'seconds' && left >= 60 ? left + ' seconds' : interval(left)
    return answer('remaining', display + ' left.')
  }
  if (/^(?:how much time has (?:passed|elapsed)|how (?:far|long) (?:in|into (?:the|this) film)(?: (?:am i|are we))?|how far (?:am i|are we) (?:in|into (?:the|this) film)|how (?:much|many minutes)(?: of (?:the|this) film)? have (?:i|we) (?:watched|seen)|how long have (?:i|we) been watching|where (?:am i|are we) in (?:the|this) film|(?:what is )?(?:my |the )?(?:playback )?(?:position|timestamp|elapsed time)|what time (?:am i|are we) (?:at|on))(?: so far)?$/.test(q)) {
    if (!validSeconds(time) || (validSeconds(duration) && time > duration)) return unavailable('elapsed')
    return answer('elapsed', 'You’re ' + interval(Math.floor(time)) + ' in.')
  }
  if (/^(?:how long is (?:(?:this|the|my) film|it)|(?:what is )?(?:the )?(?:film )?(?:total )?(?:length|duration|runtime|run time)(?: of (?:this|the|my) film)?|how long does (?:this|the) film last)$/.test(q)) {
    return validSeconds(duration) && duration > 0
      ? answer('duration', 'This video runs for ' + interval(Math.max(1, Math.round(duration))) + '.')
      : unavailable('duration')
  }
  if (/^(?:(?:what is |what )(?:my |the )?(?:film |playback )?(?:speed|rate)(?: (?:is |are )?(?:(?:the|this) film|it|we) (?:playing|watching) at)?|how fast (?:is|are) (?:the film|it|we) (?:playing|watching)|(?:playback )?(?:speed|rate))$/.test(q)) {
    if (!Number.isFinite(rate) || rate < 0.01 || rate > 16) return unavailable('rate')
    return answer('rate', rate === 1 ? 'Playback is at normal speed.' : 'Playback is at ' + Number(rate.toFixed(2)) + ' times normal speed.')
  }
  if (/^(?:(?:what is |what )(?:my |the )?(?:film |player )?volume(?: level)?(?: (?:set )?(?:at|to))?|how loud is (?:it|the film|the sound)|is (?:it|the film|the sound|the audio|the player) (?:muted|on mute|on|off)|am i muted|(?:the )?volume level)$/.test(q)) {
    if (muted === true) return answer('volume', 'The movie is muted.')
    if (typeof muted !== 'boolean' || !Number.isFinite(volume) || volume < 0 || volume > 1) return unavailable('volume')
    return answer('volume', 'Movie volume is ' + Math.round(100 * volume) + ' percent.')
  }
  if (/^(?:(?:are we|is (?:it|the film|this film|the player|playback)) (?:still )?(?:playing|paused|running)(?: or (?:paused|playing))?|(?:what is )?(?:the )?playback (?:state|status)|did (?:i|you) pause (?:it|the film))$/.test(q)) {
    if (validSeconds(duration) && duration > 0 && time === duration) return answer('playing', 'The video has ended.')
    if (typeof playing !== 'boolean') return unavailable('playing')
    return answer('playing', playing ? 'It was playing when you asked.' : 'It was paused when you asked.')
  }
  return null
}

function help(q, entry, player) {
  const own = entry.id === 'local'
  if (/^(?:how to|can i) (?:add|upload|open|share|use|load|import|attach) (?:my |a |the )?(?:subtitles?|captions?|srt|vtt)(?: file)?$/.test(q)) {
    return answer('subtitles', 'Choose a movie from your device. Use Add subtitles to open an SRT or VTT file. Turn on Share recent subtitles for questions to let me quote completed lines.')
  }
  if (/^(?:how to|can i) (?:clear|delete|reset|forget|erase) (?:my |the |this )?(?:context|memory|conversation|history)$/.test(q)) {
    return answer('context', 'Say “Clear context” or use the Clear context button after a scene answer. Seeking or changing the movie also clears the reference.')
  }
  if (/^(?:how to|can i) (?:ask (?:you )?(?:a )?)?follow up(?: questions?)?$/.test(q)) {
    return answer('context', 'After a scene answer, ask “Why?” or “What happened before that?” I keep a reference for up to ten minutes, until you seek, change movies or clear context.')
  }
  if (/^(?:what does (?:this app|unspoiled|the voice player) do|what can (?:you (?:do|help me with)|i (?:say|ask)(?: you)?)|what (?:commands|features) (?:are available|do you (?:support|have))|how (?:does (?:this|this app|unspoiled) work|to use (?:you|this app|unspoiled|the voice player))|what is (?:unspoiled|this app)|help(?: me)?)$/.test(q)) {
    return answer('capabilities', 'I can list movies, play, pause, rewind and answer questions about the scene so far. Try “What just happened?” or “How much time is left?”')
  }
  if (/^(?:(?:what|which) films (?:are available|do (?:i|you) have|can (?:i|we) (?:watch|play)|are (?:there|in (?:the|my) library))|what is in (?:the|my) (?:film )?library|what else can i watch)$/.test(q)) {
    const titles = library.map(x => x.title)
    if (own || player.hasLocal === true) titles.push(device.title)
    return answer('library', 'You can play ' + titles.join(', ') + '. Say play, then the title.')
  }
  if (/^(?:(?:(?:how to|can i) )?(?:change|switch|select|pick|choose) (?:the |my |your |a |a different )?(?:narrators? |narration )?(?:voice|voices|narrator|narrators)|(?:what|which) (?:narrator )?voices (?:are available|do you have|can i use)|where (?:is|are) (?:the )?voice (?:settings|options))$/.test(q)) {
    return answer('narrator', 'Open Voice and timing for the Sintel sample. Under Voice, choose Heart or Michael. That setting only changes the sample narration.')
  }
  if (/^(?:(?:how to|can i) (?:upload|load|add|open|pick|select|choose|play|watch|import) (?:a |my |the |another |a new |a local |my own )?(?:film|file)(?: (?:from|on) (?:my|this|the) (?:phone|device|computer|laptop))?|where (?:is|can i find) (?:the )?(?:file picker|choose film(?: button)?))$/.test(q)) {
    return answer('file', 'Tap Choose movie to play a video on your device. Start descriptions shares movie data for narration. For a short narrated copy, use Describe a clip.')
  }
  if (/^(?:how to|can i) (?:close|remove|forget) (?:my |the |this )?(?:local )?(?:film|file)$/.test(q)) {
    return answer('file', 'With a device file selected, use Close local movie. This leaves the file on your device.')
  }
  if (/^(?:what|which) (?:file |film )?(?:formats|types) (?:can i (?:upload|play)|are supported|do you support)$/.test(q)) {
    return answer('file', 'Choose movie plays formats your browser supports. Start descriptions accepts MP4 or MOV up to 4K and 24 hours. Describe a clip accepts an MP4 with sound, up to 60 seconds and 40 mebibytes.')
  }
  if (/^(?:how to|can i) (?:stop (?:uploading|sending|sharing) (?:my |this |the )?(?:film|file)|(?:stop|cancel) (?:my |this |the )?(?:film )?upload)$/.test(q)) {
    return answer('privacy', 'Say “Stop sending my movie” to turn off descriptions, frames and subtitle sharing. Stop descriptions only ends the movie transfer for narration.')
  }
  if (/^(?:(?:start|enable|(?:turn|switch) on) (?:the )?(?:(?:audio )?descriptions?|narration)|(?:turn|switch) (?:the )?(?:(?:audio )?descriptions?|narration) on|start (?:describing|narrating) (?:my|this|the) film)$/.test(q)) {
    if (!own) return answer('descriptions', 'Library clips include narration in the soundtrack. Choose a movie on your device to add descriptions.')
    if (player.descriptions === true) return answer('descriptions', 'Audio descriptions are already on. Say “Stop descriptions” to turn them off.')
    return answer('descriptions', 'To share your movie, tap Start descriptions. This sends video and audio to this workspace and can send the whole film over time.')
  }
  if (/^(?:(?:how to|can i) (?:add|create|generate|get|enable|start) (?:an? |the )?(?:(?:audio )?descriptions?|narration)(?: (?:to|for|on|of) (?:my|my own|this|the) film)?|describe my (?:own )?film)$/.test(q)) {
    return answer('descriptions', 'Choose movie, then tap Start descriptions. This sends parts of your movie to this workspace and may send the whole file over time. For a short narrated copy, open Describe a clip.')
  }
  if (/^(?:(?:how to|can i) (?:turn|switch|stop|disable) (?:on |off )?(?:the )?(?:(?:audio )?descriptions?|narration)(?: on| off)?|(?:is|are) (?:the )?(?:(?:audio )?descriptions?|narration) (?:enabled|on|off|available))$/.test(q)) {
    if (!own) return answer('descriptions', 'The library clips include narration in the soundtrack. Open Voice and timing to switch the Sintel sample description on or off.')
    const state = typeof player.descriptions === 'boolean' ? 'Audio description is ' + onOff(player.descriptions) + '. ' : ''
    return answer('descriptions', state + 'Start descriptions shares movie data for narration. Stop descriptions ends processing and playback of generated lines.')
  }
  if (/^(?:what can i ask|(?:how to|can i) ask)(?: you)?(?: (?:a question|questions))? about (?:my|my own|this|a|a local|a personal) film(?: (?:from|on) (?:my|this) (?:phone|device|computer|laptop))?$/.test(q)) {
    return answer('descriptions', 'While Start descriptions is active, I can use completed descriptions. For more detail, allow Share current frame for a visual question or add subtitles and share recent lines for dialogue.')
  }
  if (/^why (?:are|is) (?:the )?(?:(?:audio )?descriptions?|narration) (?:late|slow|missing|behind|falling behind|skipped)$/.test(q)) {
    return answer('descriptions', 'Movie analysis can take longer than playback. Pause to let it catch up. Late or uncertain lines and lines without a safe gap are skipped.')
  }
  if (/^(?:(?:how to|can i) (?:turn on |use )?wait for (?:audio )?descriptions|what (?:is|does) wait for (?:audio )?descriptions(?: do)?)$/.test(q)) {
    return answer('descriptions', 'With a device movie, check Wait for descriptions. Playback will pause until 16 seconds or the rest of the film are checked. This may take minutes. Choose Stay paused to cancel an automatic restart.')
  }
  if (/^(?:(?:how to|can i) (?:stop (?:waiting|pausing)|turn off wait)|do i have to wait) for (?:audio )?descriptions$/.test(q)) {
    return answer('descriptions', 'Uncheck Wait for descriptions. If playback paused to wait, choose Play now or say “Play.” Late lines may be skipped.')
  }
  if (/^(?:(?:which|what) (?:keyboard )?shortcuts (?:are (?:there|available)|can i use|do you support)|how to use (?:the |a )?keyboard|(?:what is )?(?:the )?(?:keyboard )?shortcut (?:for|to) (?:the microphone|voice commands|talk|speak)|how to cancel (?:a |my |the )?(?:command|request|question))$/.test(q)) {
    return answer('keyboard', 'Press Alt plus M to start listening. Press it again to finish, or Escape to cancel. Use Tab to move between controls.')
  }
  if (/^(?:(?:how to|can i) (?:use (?:the |my )?(?:mic|microphone|voice controls?|voice commands?|voice)|ask (?:you )?a question(?: by voice)?|ask by voice|(?:talk|speak) to (?:you|unspoiled|the agent|the assistant))|where is (?:the |my )?(?:mic|microphone)(?: button)?|why (?:isnt (?:my |the )?(?:mic|microphone) working|cant you hear me))$/.test(q)) {
    return answer('microphone', 'Tap Talk to Unspoiled or press Alt plus M. Allow microphone access in your browser, wait for the tone and speak. You can also type a command.')
  }
  if (/^(?:(?:how to|can i) (?:turn|switch) (?:on |off )?(?:the |your )?(?:spoken replies|speak replies|voice replies|spoken answers)(?: on| off)?|(?:how to|can i) (?:enable|disable) (?:spoken replies|speak replies)|how to use (?:a |my )?(?:screen reader|talkback|voiceover)|read (?:your |the )?(?:answers|replies) (?:aloud|out loud)|why cant i hear (?:you|your (?:answers|replies))|(?:is|are) (?:the |your )?(?:spoken replies|speak replies|voice replies|spoken feedback) (?:on|enabled|off))$/.test(q)) {
    const state = typeof player.spoken === 'boolean' ? 'Spoken replies are ' + onOff(player.spoken) + '. ' : ''
    return answer('spoken', state + 'Use Speak replies to toggle my voice. Leave it off for a screen reader. If audio is blocked, tap Hear reply when it appears.')
  }
  if (/^(?:(?:how to|can i|what (?:happens )?if i) (?:share|send) (?:the |a |my )?(?:frame|still|screen)(?: with you)?|(?:is|are) (?:you sharing my screen|frame sharing (?:on|off|enabled)|share frame (?:on|enabled))|how to (?:turn|switch) (?:on |off )?(?:share frame|frame sharing)(?: on| off)?)$/.test(q)) {
    const state = own && typeof player.share === 'boolean' ? 'Frame sharing is ' + onOff(player.share) + '. ' : ''
    return answer('share', state + 'With a device movie selected, Share current frame lets me request one still for a visual question. I can’t see your whole screen.')
  }
  if (/^(?:(?:are you|is (?:the|my|your) (?:mic|microphone)) always listening|do you (?:record|save|keep|store) (?:my )?(?:voice|audio|commands)|what (?:do you do with|happens to) (?:my )?(?:voice|audio|commands))$/.test(q)) {
    return answer('privacy', 'The microphone opens when you activate it. A short voice clip goes to this workspace for transcription.')
  }
  if (/^(?:what (?:gets sent|do you send) to sentry|what do you (?:log|track)|what (?:data|information) (?:is tracked|does sentry receive))$/.test(q)) {
    return answer('privacy', 'Sentry gets timing, model usage and outcomes. Your voice clips, questions, replies and movie images stay out of those traces.')
  }
  if (/^(?:what (?:happens )?if i start (?:audio )?descriptions?|(?:are you sending|do you send) (?:my|the) (?:film|file|data) to kaggle|does (?:my|the) film go to kaggle)$/.test(q)) {
    return answer('privacy', 'Start descriptions sends video and audio to this workspace on demand. Over time it can send the whole file. Stop descriptions ends the transfer. Nothing goes to Kaggle.')
  }
  if (/^(?:what are (?:my|the) privacy (?:options|settings)|is (?:my|this) (?:film|file|data) (?:safe|private|uploaded|shared)|do you (?:upload|save|store|send|share|keep) (?:my|the) (?:whole |entire )?(?:film|file|data)(?: to the cloud)?|does (?:my|the) (?:film|file|data) leave (?:this|my) device|what (?:do you do with|happens to) (?:my|the) (?:film|file|data)|what (?:data )?(?:leaves my device|do you collect))$/.test(q)) {
    return answer('privacy', 'Choose movie plays on your device. Start descriptions can send the whole file to this workspace in parts. Questions can share one frame or six subtitle lines with permission. Describe a clip uploads a copy until you delete the project.')
  }
  if (/^(?:how to|can i) (?:pause|resume|play|stop|rewind|restart|skip ahead|fast forward|go back|go forward|control playback)(?: (?:the |this |my )?film| it| (?:ten|five|\d+) seconds?)?$/.test(q)) {
    return answer('navigation', 'Try “Pause”, “Resume”, “Go back ten seconds”, “Skip ahead ten seconds”, “Start over” or “Stop”.')
  }
  if (/^(?:how to|can i) (?:(?:increase|decrease|change|lower|raise|adjust) (?:the |my |film )?volume|(?:mute|unmute) (?:it|the film))$/.test(q)) {
    return answer('navigation', 'Say “Turn it up”, “Turn it down”, “Mute” or “Unmute”. Some phones require the device volume buttons.')
  }
  if (/^(?:how to|can i) (?:change|set|adjust) (?:the )?(?:playback |film )?(?:speed|rate)$/.test(q)) {
    return answer('navigation', 'Open the movie controls and look for Playback speed if your browser offers it.')
  }
  if (/^(?:how to|can i) (?:get|go|return|navigate) (?:back )?(?:to )?(?:the )?(?:home|homepage|home page|main page)$/.test(q)) {
    return answer('navigation', 'Use the Unspoiled home link at the top of the player.')
  }
  return null
}

export function answerApp({question, item, time, player} = {}) {
  if (typeof question !== 'string' || question.length > 280) return null
  const entry = item === 'local' ? device : library.find(x => x.id === item)
  if (!entry) return null
  const state = player && typeof player === 'object' && !Array.isArray(player) ? player : {}
  const q = normalize(question)
  return status(q, entry, time, state) ?? help(q, entry, state)
}
