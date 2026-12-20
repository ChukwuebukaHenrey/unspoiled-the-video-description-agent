// Independent 25 fps reference from the 88-minute feature, prepared before
// inference results. Original SHA-256 78d45753dac2771e765e608d9894219a3532f24cac3ab1438aa8b06dcf0f0f27.
// Sampling was fixed at offsets 0, 18, 40, 62, 84 and the last window of
// each trace. FFmpeg contact sheets included only t, t+2, t+4 where available.
// The input digest binds the 1,985 original sample JPEGs and their times.
export const featureDigest='a48ab00f3f59e1ac22c03f6214834b16a9907f746ffe35b6851d1082670e83d5'

const man='A (?:man|person) ',woman='A (?:woman|person) '
const action=(start,evidence,...verbs)=>({start,kind:'action',evidence,
  match:new RegExp('^(?:'+verbs.join('|')+')\\.$')})
const quiet=(start,evidence)=>({start,kind:'quiet',evidence})
const unclear=(start,evidence)=>({start,kind:'unclear',evidence})
const cut=(start,evidence,...verbs)=>({start,evidence,kind:'cut',
  match:verbs.length?action(start,evidence,...verbs).match:undefined})

export const labels=[
  quiet(0,'Opening logo fades in. A stationary statue holds a bright light.'),
  action(144,'A woman in a striped suit walks through a busy office.',
    woman+'(?:walks|turns around|moves closer)'),
  unclear(320,'Two people talking. The man gestures. A small item is hard to resolve.'),
  action(496,'The woman raises a phone receiver to her ear. The man walks behind her.',
    woman+'(?:picks up|lifts) a (?:phone|telephone receiver)',man+'walks'),
  action(672,'A man raises a hand to his neck. The woman beside him smiles.',
    man+'lifts (?:a hand|an arm)',woman+'smiles'),
  action(872,'At a table a man looks down and a woman raises her hand toward her mouth.',
    man+'looks down',woman+'(?:lifts a hand|raises a hand to their mouth)'),

  action(880,'A woman reaches over the restaurant table toward a man. Two men remain seated.',
    woman+'(?:reaches out|lifts a hand|lifts an arm)',man+'looks down'),
  action(1024,'A standing man in a bow tie brings a sheet into view. A seated woman looks down.',
    man+'(?:lifts|holds out) an object',woman+'looks down'),
  unclear(1200,'Two people lean toward each other while talking at a table.'),
  unclear(1376,'Three people are standing. A small paper appears by the man on the left.'),
  action(1552,'A woman walks past desks and looks down at seated people.',
    woman+'(?:walks|looks down)'),
  action(1752,'One man lowers into the desk chair. The other turns away.',
    man+'(?:sits down|turns around|bends down)'),

  cut(1760,'A seated man at a desk, then a woman turns beside a different table.',
    woman+'turns around'),
  cut(1904,'A high view gives way to a conversation through mesh.'),
  action(2080,'A woman behind seated players brings a hand to her mouth.',
    woman+'(?:lifts a hand|raises a hand to their mouth)'),
  cut(2256,'A woman appears in a doorway. Cut to a nearer view.',
    woman+'comes into view'),
  quiet(2432,'A standing man leans against the desk while another is already seated.'),
  action(2640,'Men approach the open windows and lean out.',
    man+'(?:moves closer|bends down|comes into view)|Two people (?:move closer|bend down)'),

  action(2648,'People duck and then look out through the windows again.',
    man+'(?:bends down|crouches|looks down)|Two people (?:bend down|crouch)'),
  cut(2792,'Two men at a desk, then a different seated man already using a telephone.'),
  quiet(2968,'A man holds a telephone to his ear throughout the shot.'),
  action(3144,'The central man turns around with a paper in hand.',
    man+'turns around'),
  quiet(3320,'Two men remain standing face to face.'),
  action(3520,'A woman at a desk raises a receiver and leans toward the mouthpiece.',
    woman+'(?:(?:lifts|picks up) a (?:phone|telephone receiver)|bends down|moves closer)'),

  action(3528,'A woman steps into view beside a door and extends an arm. The room darkens.',
    woman+'(?:comes into view|walks|reaches out|lifts an arm|reaches for a door)'),
  action(3672,'A man by the window lowers his arm and takes a step.',
    man+'(?:lowers (?:an arm|a hand)|walks|looks down)'),
  action(3848,'Two people lower their joined hands and the man looks down.',
    man+'(?:lowers a hand|looks down)',woman+'lowers a hand'),
  action(4024,'A standing man reaches over a desk. A seated man lowers a phone.',
    man+'(?:reaches out|bends down|lowers a (?:phone|telephone receiver)|looks down)'),
  action(4200,'A man bends toward a seated woman then turns away.',
    man+'(?:bends down|walks|moves away|turns around)'),
  cut(4400,'A close shot of two men changes to a wider group.'),

  action(4408,'A woman sits behind a desk. A man bends toward her.',
    woman+'sits down',man+'(?:comes into view|bends down|moves closer)'),
  unclear(4552,'Several people gather around a woman. Arm positions are partly obscured.'),
  cut(4728,'A group in conversation, then a wider angle with a man in front.'),
  unclear(4904,'A crowded group talks. A woman has a hand on a man’s lapel.'),
  action(5080,'A man picks up the telephone and turns toward a woman.',
    man+'(?:(?:lifts|picks up) a (?:phone|telephone receiver)|turns around)'),
  quiet(5288,'End credits followed by black at 5290. No third sample.')
]
