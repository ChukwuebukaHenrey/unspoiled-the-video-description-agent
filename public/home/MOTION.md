# Unspoiled home page motion

The reference is the Home page of the user's Okayish copy in Framer, node `VlLpX0cvW`. The original project was read only. The app implements the motion with CSS, Web Animations and a small scroll controller in `home.js`. There is no Framer runtime dependency. The breakpoints are 1200 and 810 pixels.

| Framer layers | App location | Motion |
| --- | --- | --- |
| Opening and Preloader | `.hero`, `.loader`, `.intro` | Seven bands rise from 102vh to −30vh over 800ms starting at 100ms with 70ms stagger. At 1350ms they sink into place over 1s with a 60ms stagger from the middle. Clear the overlay at 2650ms. |
| Centre, Kicker, Title, Navigation, Mood face | `.words`, `.kicker`, `h1`, `.nav`, `.mood` | Delays of 1150, 1350, 1400, 1600 and 1750ms. The face grows from scale zero and −60°. Tapping cycles through four expressions. |
| Hero column and Scroll ranges | `.columns`, `spring()`, `draw()` | Columns run ahead by 360/330/260px across 50vh, starting at 4, 12, 20 and 28vh from the outside in. Spring stiffness 200, damping 44, mass 1. On hover the bar lifts 30px, icon tips 8° and label rolls 26px. On scroll the tip reaches 12°. |
| Download button, Navigation and Big button | `.action`, `.peek`, `navColor()` | Three peeking faces use 0, 70 and 140ms delays. The nav changes color over each section. The large closing action turns lime. |
| App screens | `.gallery`, `durationSpring()` | Five phones fan out once at 20% visibility. Duration 1300ms, bounce 0.16. Outside pairs delay by 120ms. The middle phone rises 180px. Hover lifts each 18px. |
| Steps and section titles | `.stack`, `revealText()` | Sticky cards scale to 0.93. Copy lifts and the phone tilts as the next card arrives. Titles enter word by word from 44px and 6° with 60ms stagger. |
| Honest check-ins and Good bits | `.ticker`, `.runway`, `.reel` | Two draggable rows travel in opposite directions at 28px/s and slow to 30% on hover. Ten cards rotate from −126° to 54°, then shrink behind the screen over a 460vh scroll area, 370vh on phones. |
| Questions, Site footer | `.faq`, `.finish`, `.wordmark` | One 700ms disclosure at a time. The last section reveals the fixed desktop footer. Hovered letters tilt 5° and show a message with a 550ms spring and bounce 0.4. |

The shared tween uses `cubic-bezier(.32,.72,0,1)`. Duration springs use a normalized zero-velocity response sampled for the browser. The 1300ms response was checked against Motion 12.23.12 at 100 time points. Scrolling, interpolation, text wrapping and secondary facial expressions may differ slightly across browsers and from Framer's renderer.

The Unspoiled version uses the orange skydive mark, actual studio captures, movie stills, review prompts and demo links. The original store badges, sample ratings and commercial plans are omitted. Ink labels on orange give 5.44:1 contrast. Very short screens and the longer wordmark have adjusted spacing. Keyboard focus bypasses the opening curtain. Reduced motion disables autoplay effects and pinned scrolling. Visitors can also use Pause motion above the moving review prompts.
