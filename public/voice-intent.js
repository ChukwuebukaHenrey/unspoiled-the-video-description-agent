// Deterministic commands shared by speech recognition and the text command box.
// Match a complete utterance: a word mentioned in conversation is not a command.
const UNKNOWN = Object.freeze({ action: 'unknown' });
/** @param {unknown} value */
const normalize = value => String(value ?? '')
  .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
/** @param {string} value */
const withoutArticle = value => value.replace(/^(?:the|a|an) /, '');

/** @param {string} text */
function polite(text) {
  let result = text;
  for (let i = 0; i < 4; i++) {
    result = result
      .replace(/^(?:(?:can|could|would|will) you |(?:i would|id) like (?:you )?to |i want (?:you )?to |please |lets )/, '')
      .replace(/ (?:please|thanks|thank you|for me)$/, '');
  }
  return result;
}

// Withdrawal is deliberately one-way. Both the browser and the server use
// these exact phrases so a typed withdrawal also works offline. Do not infer
// consent or a withdrawal from a substring, a question or a model response.
/** @param {string} text */
export function stopIntent(text) {
  if (typeof text !== 'string' || text.length > 280 || /[.!?;]\s*[a-z0-9]/i.test(text)) return null;
  const original = normalize(text).replace(/^(?:hey |ok(?:ay)? )?unspoiled /, '');
  const command = polite(original).replace(/ (?:right )?now$/, '');
  if (/^stop(?: it| playback|(?: playing)? (?:the |this |my )?(?:movie|film|video))?$/.test(command)) {
    return {action: 'stop'};
  }
  const descriptions = /^(?:(?:stop|cancel|disable|(?:turn|switch) off) (?:the )?(?:(?:audio )?descriptions?|narration)|(?:turn|switch) (?:the )?(?:(?:audio )?descriptions?|narration) off|stop (?:describing|narrating)(?: (?:my |this |the )?(?:movie|film|video))?)$/;
  if (descriptions.test(command)) return {action: 'stop_descriptions'};
  const sharing = /^(?:stop (?:sending|uploading|sharing)|(?:dont|do not) (?:send|upload|share)) (?:parts of )?(?:my |this |the )?(?:movie|film|video|file)(?: to (?:this |the )?workspace)?$/;
  const upload = /^(?:(?:cancel|stop|end) (?:my |this |the )?(?:(?:movie|film|video|file) )?(?:upload|transfer)|stop uploading)$/;
  if (sharing.test(command) || upload.test(command)) return {action: 'stop_descriptions', stopSharing: true};
  return null;
}

/** @param {{action:string,stopSharing?:boolean}} intent @param {boolean} local @param {boolean} descriptions */
export function stopReply(intent, local, descriptions) {
  if (intent.action === 'stop') return 'Stopped. Back at the beginning.' + (local ? ' Audio descriptions are off.' : '');
  if (!local && intent.stopSharing) return 'No movie from this device is being sent. This library clip includes narration in the soundtrack.';
  if (!local) return 'Library clips include narration in the soundtrack. Open Voice and timing to switch it off for the Sintel sample.';
  if (intent.stopSharing) return 'Movie uploads, descriptions, frame sharing and subtitle sharing are off.';
  if (descriptions === false) return 'Audio descriptions are already off.';
  return 'Audio descriptions are off. This player has stopped sending movie data for narration.';
}

/** @param {string} target @param {Array<{id:string,title:string,aliases?:string[]}>} items */
function titleId(target, items) {
  const wanted = withoutArticle(target);
  if (!wanted) return null;
  const ids = new Set();
  for (const item of items) {
    if (!item || typeof item.id !== 'string') continue;
    const names = [item.title, ...(Array.isArray(item.aliases) ? item.aliases : [])];
    if (names.some(name => typeof name === 'string' && withoutArticle(normalize(name)) === wanted)) ids.add(item.id);
  }
  return ids.size === 1 ? [...ids][0] : null;
}

/** @type {Record<string,number>} */
const ORDINALS = { first: 0, '1st': 0, second: 1, '2nd': 1, third: 2, '3rd': 2, fourth: 3, '4th': 3, fifth: 4, '5th': 4, sixth: 5, '6th': 5, seventh: 6, '7th': 6, eighth: 7, '8th': 7, ninth: 8, '9th': 8, tenth: 9, '10th': 9 };
/** @type {Record<string,number>} */
const NUMBERS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

/** @param {string} text */
function number(text) {
  if (/^\d+$/.test(text)) return Number(text);
  if (Object.hasOwn(NUMBERS, text)) return NUMBERS[text];
  const parts = text.split(' ');
  if (parts.length === 2 && /^(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)$/.test(parts[0]) && /^(?:one|two|three|four|five|six|seven|eight|nine)$/.test(parts[1])) {
    return NUMBERS[parts[0]] + NUMBERS[parts[1]];
  }
  return null;
}

/**
 * @param {string} text Speech transcription or a typed command.
 * @param {{items?: Array<{id:string,title:string,aliases?:string[]}>, selected?:string|null}} options
 * @returns {{action:string,id?:string,autoplay?:boolean,seconds?:number,delta?:number,muted?:boolean,text?:string}}
 */
export function interpret(text, { items = [], selected = null } = {}) {
  if (typeof text !== 'string' || text.length > 1000) return { ...UNKNOWN };
  const original = normalize(text);
  const command = polite(original);
  if (!command) return { ...UNKNOWN };
  const stop = stopIntent(text);
  if (stop) return stop;
  // Short transcriptions can confuse “what” and “which”. Restrict this
  // recovery to a complete, read-only recap. Never fuzzy-match an action.
  if (/^(?:which|what(?:s| has| had)) just happened$/.test(command)) {
    return { action: 'question', text: 'What just happened?' };
  }
  const catalog = Array.isArray(items) ? items : [];
  if (/^(?:cancel|cancel that|never mind|nevermind|forget it|dismiss)$/.test(command)) return { action: 'cancel' };
  if (/^(?:clear|forget|reset) (?:the |this |my )?(?:context|conversation)$/.test(command)) return { action: 'clear' };

  // Explicit title requests are resolved against the supplied catalog, never a
  // fixed list or a fuzzy guess. Titles may themselves contain command words.
  const selection = command.match(/^(play|watch|start|choose|select|pick|open|load)(?: (?:the )?(?:movie|film|video)(?: called| titled| named)?)? (.+)$/);
  if (selection) {
    const [, verb, target] = selection;
    const id = titleId(target, catalog);
    if (id !== null) return { action: 'select', id, autoplay: /^(?:play|watch|start)$/.test(verb) };
  }

  // Reject negated requests and compound instructions. A catalog title above is
  // the only exception; this keeps e.g. a film named "Don't Look Up" usable.
  const placeQuestion = /^(?:is|are|was|were) (?:he|she|they|it|this|that|we|the scene) (?:indoors|inside|outdoors|outside)(?: or (?:indoors|inside|outdoors|outside))?$/.test(command);
  if (/\b(?:dont|do not|cant|cannot|wont|never|not|no)\b/.test(command) && !/^(?:what|who|whom|whose|where|when|why|how)\b/.test(command)) return { ...UNKNOWN };
  if (/\b(?:and|then|but|also|or)\b/.test(command) && !placeQuestion && !/^(?:(?:tell me|explain to me) )?(?:what|who|whom|whose|where|when|why|how)\b/.test(command)) return { ...UNKNOWN };
  if (/\b(?:and|then|but|also|or) (?:please )?(?:play|pause|stop|restart|rewind|skip|mute|unmute|choose|select|open)\b/.test(command)) return { ...UNKNOWN };
  if (/[.!?;]\s*(?:please\s+)?(?:play|pause|stop|restart|rewind|skip|mute|unmute|choose|select|open)\b/i.test(text)) return { ...UNKNOWN };

  if (/^(?:(?:replay|repeat|read|say|play)(?: me)? (?:the )?(?:last|previous|latest) (?:audio )?description(?: again)?|(?:repeat|say) (?:that|it) again|what (?:was|is) (?:the )?(?:last|previous) description|what did (?:the narrator|you) (?:just )?say|(?:repeat )?(?:the )?last line)$/.test(command)) return { action: 'question', text: text.trim() };
  if (selection) {
    const [, verb, target] = selection;
    const ordinal = target.match(/^(?:the )?(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th|sixth|6th|seventh|7th|eighth|8th|ninth|9th|tenth|10th)(?: one| movie| film| video)?$/);
    const numbered = target.match(/^(?:number|movie number|film number|video number) (\d+|one|two|three|four|five|six|seven|eight|nine|ten)$/);
    const index = ordinal ? ORDINALS[ordinal[1]] : numbered ? (number(numbered[1]) ?? 0) - 1 : null;
    if (index !== null && catalog[index] && typeof catalog[index].id === 'string') return { action: 'select', id: catalog[index].id, autoplay: /^(?:play|watch|start)$/.test(verb) };
  }

  if (/^(?:help|help me|show (?:me )?(?:the )?(?:help|commands)|what can (?:i say|you do))$/.test(command)) return { action: 'help' };
  if (/^(?:(?:show|list)(?: me)? (?:my |the |available )?(?:movies|films|videos)|(?:my |the )?(?:movies|films|videos)|(?:show|open)(?: me)? (?:the )?(?:movie |film |video )?(?:list|library|catalog|catalogue)|what (?:movies|films|videos) (?:are available|do (?:you|i) have))$/.test(command)) return { action: 'list' };
  if (/^(?:(?:open|choose|select|pick|upload|load|browse for|find)(?: me)? (?:a |another |my |the )?(?:movie|film|video|file)(?: (?:from|on) (?:my |this |the )?(?:phone|device|computer))?|(?:open|show) (?:the )?file picker|(?:upload|browse)(?: a file)?)$/.test(command)) return { action: 'picker' };
  if (/^(?:play|watch|start) my (?:movie|video|film)$/.test(command)) return { action: 'picker' };
  if (/^(?:restart|start over|start again|(?:play|start|replay)(?: (?:the )?(?:movie|film|video|it))? from (?:the )?(?:start|beginning)|go (?:back )?to (?:the )?(?:start|beginning))$/.test(command)) return { action: 'restart' };
  if (/^(?:pause|paws|hold on|wait|pause (?:it|playback|the (?:movie|film|video)))$/.test(command)) return { action: 'pause' };
  if (/^(?:play|resume|continue|unpause|un pause|start|(?:play|resume|continue|start) (?:it|playback|the (?:movie|film|video)))$/.test(command)) return { action: 'play' };
  if (/^(?:play|resume|continue|start) (?:this|that|this one|that one|the selected (?:movie|film|video))$/.test(command) && selected !== null) return { action: 'play' };
  if (/^(?:mute|mute (?:it|the (?:sound|audio|volume))|(?:turn|switch) (?:the )?(?:sound|audio) off|(?:turn|switch) off (?:the )?(?:sound|audio))$/.test(command)) return { action: 'mute', muted: true };
  if (/^(?:unmute|un mute|unmute (?:it|the (?:sound|audio|volume))|(?:turn|switch) (?:the )?(?:sound|audio) on|(?:turn|switch) on (?:the )?(?:sound|audio))$/.test(command)) return { action: 'mute', muted: false };

  const seek = command.match(/^(rewind|fast forward|(?:skip|jump|go) (?:back|backward|backwards|forward|forwards|ahead)|seek (?:back|backward|backwards|forward|forwards)|back(?: up)?)(?: (?:by )?(.+?)(?: (seconds?|secs?|minutes?|mins?))?)?$/);
  if (seek) {
    const [, direction, amount, unit] = seek;
    const quantity = amount === undefined || /^(?:a bit|a little|a little bit)$/.test(amount) ? 10 : number(amount);
    if (quantity !== null && quantity > 0 && Number.isFinite(quantity) && !/[-+−]\s*\d/.test(text)) return { action: 'seek', seconds: (/(?:rewind|back)/.test(direction) ? -1 : 1) * Math.min(600, quantity * (/^min/.test(unit ?? '') ? 60 : 1)) };
  }

  const volume = command.match(/^(?:(?:turn|put) (?:it|(?:the )?(?:volume|sound)) (up|down)|(?:turn|put) (up|down) (?:the )?(?:volume|sound)|(?:volume|sound) (up|down)|(?:make (?:it|the (?:sound|audio)) |)(louder|quieter|softer)|(?:increase|raise) (?:the )?(?:volume|sound)|(?:decrease|lower|reduce) (?:the )?(?:volume|sound))(?: (?:by )?(\d+|ten|twenty|thirty|forty|fifty)(?: percent)?)?$/);
  if (volume) {
    const direction = volume[1] ?? volume[2] ?? volume[3] ?? volume[4] ?? (/^(?:increase|raise)/.test(command) ? 'up' : 'down');
    const amount = volume[5] ? number(volume[5]) : 10;
    if (amount !== null && amount > 0 && !/[-+−]\s*\d/.test(text)) return { action: 'volume', delta: (['down', 'quieter', 'softer'].includes(direction) ? -1 : 1) * Math.min(1, amount / 100) };
  }

  // Keep questions contextual. General conversation (weather, shopping, etc.)
  // must not trigger a player action or an unnecessary model request.
  const question = command.replace(/^(?:tell me |explain to me )/, '').replace(/^whats /, 'what is ').replace(/^whos /, 'who is ').replace(/\b(?:didnt|doesnt|isnt|wasnt|werent|hasnt|havent|couldnt)\b/g, word => /** @type {Record<string,string>} */ ({ didnt: 'did', doesnt: 'does', isnt: 'is', wasnt: 'was', werent: 'were', hasnt: 'has', havent: 'have', couldnt: 'could' })[word]);
  const subject = '(?:he|she|they|it|his|her|their|that|this|the (?:man|woman|person|character|boy|girl|child|scene|movie|film|video))';
  if (placeQuestion
    || /^(?:what (?:(?:just )?happened|happens|will happen|is happening|was happening|is going on|was going on|did i miss)|what (?:do|can) you (?:see|hear|describe)|who (?:just |has just )?(?:came|come|entered|arrived)|who (?:is|was|are|were) (?:that|this|he|she|they)|what (?:is|was) (?:in|inside|on) (?:the|that|this|her|his|their) )\b/.test(question)
    || /^what (?:color|colour) (?:is|are|was|were) (?:the|this|that|his|her|their)\b/.test(question)
    || /^how many (?:people|men|women|children|characters|persons)\b/.test(question)
    || /^(?:recap(?: (?:the )?(?:scene|story|movie|film|action|so far))?$|summari[sz]e (?:the (?:scene|story|movie|film|action)(?: so far)?|what (?:has|just) happened|so far)$|catch me up$|what (?:has happened|have (?:i|we) (?:seen|missed))|who (?:gave|handed|passed|offered)\b|where (?:are|is) we\b|describe what (?:is|you can see)\b)/.test(question)
    || new RegExp(`^(?:(?:what|who|whom|whose|where|when|why|how) (?:did|does|do|is|are|was|were|has|have|can|could|will|would) |(?:did|does|is|are|was|were|has|have|can|could) )${subject}\\b`).test(question)
    || /^(?:describe|explain) (?:the |this |that )?(?:scene|action|movie|film|video|ending)$/.test(question)
    || /^(?:the )?(?:ending|twist|final scene|rest of the (?:movie|film))$/.test(question) && /^(?:tell me|explain to me) /.test(command)
    || /^(?:what|who|where|when|why|how)\b.*\b(?:in (?:this|the) (?:scene|movie|film|video)|on (?:the )?screen)\b/.test(question)) return { action: 'question', text: text.trim() };
  return { ...UNKNOWN };
}
