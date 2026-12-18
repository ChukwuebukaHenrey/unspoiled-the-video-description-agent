import {ask,frames} from './visual.mjs'
export const wide=c=>ask([{type:'text',text:'These are three chronological frames from one movie scene. Describe the whole scene to a blind viewer. Include the setting, how many people are visible, their gaze, posture and interaction and exactly what changes from start to end. Only state directly visible facts. No guesses or names. Use two short sentences.'},...frames(c)],85)

// Only retry short, single claims. Compound lines can mix correct and invented events.
export function simple(line){
 const plain=line.trim().replace(/[.!?]$/,'')
 return plain.length>0&&plain.split(/\s+/).length<=9&&!/[,;:.!?—]|\b(and|then|while|before|after|but|until|when)\b/i.test(plain)
}

// A second reading is useful for missing scene context, but unreliable on
// object use, event sequences, changes of location, or left/right orientation.
// This intentionally narrow English grammar only controls escalation to pass.
const subject = /^(?:(?:a|an|the|one|two|three|several|some) )?[a-z-]+ /
const posture = /^(?:stands?|sits?|lies?|kneels?|rests?|leans?|crouch(?:es)?|is|are)(?: (?:in|on|at|by|near|beside|behind|among|under|inside|outside|against|along|between|next to) (?:a |an |the )?[a-z-]+)?$/
const gaze = /^(?:looks?|gazes?|stares?|faces?) (?:up|down|upward|downward|ahead|forward|away)$/
export function eligible(line){
 if(!simple(line))return false
 const phrase=line.trim().toLowerCase().replace(/[.!?]$/,'').replace(/\s+/g,' ')
 if(!subject.test(phrase))return false
 const predicate=phrase.replace(subject,'')
 return posture.test(predicate)||gaze.test(predicate)||/^straightens? up$/.test(predicate)
}
