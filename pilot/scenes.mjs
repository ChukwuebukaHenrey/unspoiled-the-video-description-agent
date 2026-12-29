// @ts-check
// Original dialogue written for this project. No narration or film extracts.
// Both clues are in the fourth line. The final line stays out of lookup.
/** @typedef {{id: 'A'|'B', task: string, turns: [speaker:'she'|'he', text:string][]}} Scene */
/** @type {Scene[]} */
export const scenes = [
  {
    id: 'A',
    task: 'What did she say about the key?',
    turns: [
      ['he', 'The museum opens in ten minutes.'],
      ['she', 'And the front door is still locked.'],
      ['he', 'Did the night guard leave us anything?'],
      ['she', 'He put the key under the red flower pot.'],
      ['she', 'I can see a school bus coming.'],
      ['he', 'I will greet them while you get the door.'],
      ['she', 'We are in. The guard owes us a coffee.']
    ]
  },
  {
    id: 'B',
    task: 'What did she say about the map?',
    turns: [
      ['he', 'Are we still leading the hike today?'],
      ['she', 'Yes. But the track is covered in snow.'],
      ['he', 'What did the ranger tell you?'],
      ['she', 'He put the map inside the green mailbox.'],
      ['she', 'Our first team is waiting at the bridge.'],
      ['he', 'I will meet them while you check the route.'],
      ['she', 'We are set. We can take the river trail.']
    ]
  }
]
