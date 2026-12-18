import {frames,ask} from '../visual.mjs'
export function direct(c,line){
 return ask([...frames(c),{type:'text',text:'These images show a scene from start to end in order. Is the physical action in the quoted line visible in these frames? Consider direction of movement. Ignore character names. If any act is missing or unsupported answer NO. Respond with YES or NO only.\n'+JSON.stringify(line)}],3)
}
