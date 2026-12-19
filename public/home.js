// Motion values, breakpoints and trigger ranges come from Okayish's Home layers.
const $ = selector => document.querySelector(selector)
const all = selector => [...document.querySelectorAll(selector)]
const root = document.documentElement
const ease = 'cubic-bezier(.32,.72,0,1)'
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let paused = reduced.matches
const clamp = value => Math.max(0, Math.min(1, value))

// All navigation and primary actions are regular links.
const nav = $('.nav')
const menuToggle = $('.links button')
const menu = $('#menu')
function openMenu(open) {
  menuToggle.setAttribute('aria-expanded',String(open))
  menu.inert = !open
}
menuToggle.addEventListener('click', () => openMenu(menu.inert))
document.addEventListener('click', event => {
  if (!menu.inert && !menuToggle.contains(event.target)) openMenu(false)
})
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !menu.inert) {
    openMenu(false)
    menuToggle.focus()
  }
})
nav.addEventListener('focusout', event => {
  if (!nav.contains(event.relatedTarget)) openMenu(false)
})
for (const button of all('.action')) {
  for (let i = 0; i < 3; i++) {
    const friend = document.createElement('i')
    friend.className = 'peek'
    friend.setAttribute('aria-hidden','true')
    button.prepend(friend)
  }
}
const moods = ['','calm','excited','flat']
let mood = 0
$('.mood').addEventListener('click', () => {
  mood = (mood + 1) % moods.length
  $('.mood .face').className = 'face ' + moods[mood]
})
const questions = all('.faq button')
for (const button of questions) {
  button.addEventListener('click', () => {
    for (const item of questions) {
      const open = item === button && item.getAttribute('aria-expanded') !== 'true'
      item.setAttribute('aria-expanded',String(open))
      document.getElementById(item.getAttribute('aria-controls')).inert = !open
    }
  })
}

const wordmark = $('.wordmark>span')
const notes = ['Upload','Narrate','Scene','Pause','Observe','Inspect','Listen','Edit','Done']
wordmark.replaceChildren(...[...wordmark.textContent].map((char,i) => {
  const letter = document.createElement('b')
  letter.dataset.note = notes[i]
  letter.textContent = char
  return letter
}))

const loader = $('.loader')
const columns = all('.columns>div')
function finishIntro() {
  root.classList.remove('intro')
  loader.remove()
}
if (!paused && !location.hash && window.scrollY === 0) {
  columns.forEach((column,i) => {
    const bar = document.createElement('div')
    bar.style.setProperty('--delay',(0.1 + 0.07*i)+'s')
    column.style.setProperty('--delay',(0.1 + 0.07*i)+'s')
    bar.style.setProperty('--open',(1.35 + 0.06*Math.abs(i-3))+'s')
    loader.append(bar)
  })
  root.classList.add('intro')
  setTimeout(finishIntro,2650)
  // Deep links and keyboard users never wait behind the decorative curtain.
  document.addEventListener('focusin',finishIntro,{once:true})
} else finishIntro()

// Framer's text effects run once, on entry. Preserve ordinary text spaces for
// screen readers. Each token gets an independent delay from the same trigger.
function enterOnce(nodes,threshold,show) {
  if (paused || !('IntersectionObserver' in window)) return
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.intersectionRatio < threshold) continue
      observer.unobserve(entry.target)
      if (!paused) show(entry.target)
    }
  },{threshold})
  for (const node of nodes) observer.observe(node)
}
function revealText(node) {
  const number = node.matches('strong')
  const small = node.matches('h3')
  const paragraph = node.matches('p')
  const pieces = []
  for (const child of [...node.childNodes]) {
    if (child.nodeType !== Node.TEXT_NODE) continue
    const part = document.createDocumentFragment()
    for (const token of child.textContent.split(number ? '' : /(\s+)/)) {
      if (!token.trim()) { part.append(token); continue }
      const span = document.createElement('span')
      span.className = 'token'
      span.textContent = token
      pieces.push(span)
      part.append(span)
    }
    child.replaceWith(part)
  }
  const lines = [...new Set(pieces.map(span => span.offsetTop))]
  pieces.forEach((span,i) => {
    const offset = number ? 60 : small ? 20 : paragraph ? 16 : 44
    const delay = paragraph ? 100 + 250*lines.indexOf(span.offsetTop) : 50 + i*(number ? 50 : small ? 100 : 60)
    const start = {opacity:0, transform:'translateY('+offset+'px) rotate('+(offset===44 ? 6 : 0)+'deg)', filter:offset===44?'none':'blur(8px)'}
    span.animate([start,{opacity:1,transform:'none',filter:'none'}],{
      duration:paragraph ? 800 : offset===44 ? 750 : 700, delay, easing:ease, fill:'backwards'
    })
  })
}
enterOnce(all('.heading h2'),.4,revealText)
enterOnce(all('.step-copy>*, .stats strong'),.2,revealText)

// Zero initial velocity, 0.001 end envelope. The normalized response matches
// Motion's duration-based spring. Sample it for WAAPI and CSS linear().
function durationSpring(bounce, t) {
  if (t>=1) return 1
  const ratio=1-bounce
  const sine=Math.sqrt(1-ratio*ratio)
  const omega=Math.log(1000*ratio/sine)/ratio
  const wave=omega*sine*t
  return 1-Math.exp(-ratio*omega*t)*(Math.cos(wave)+ratio/sine*Math.sin(wave))
}
if (CSS.supports('transition-timing-function','linear(0,1)')) {
  for (const bounce of [.4,.2]) {
    const points=Array.from({length:101},(_,i)=>durationSpring(bounce,i/100).toFixed(6))
    root.style.setProperty('--bounce-'+(bounce*10),'linear('+points.join(',')+')')
  }
}

// Duration spring, bounce 0.16, 1.3s, on a 20% intersection.
const gallery = all('.gallery .device')
enterOnce(gallery,.2,node => {
  const i = gallery.indexOf(node)
  const samples = Array.from({length:131},(_,index) => {
    const left = 1-durationSpring(.16,index/130)
    const x = [551,290,0,-290,-551][i]*left
    const y = (i===2 ? 180 : 120)*left
    const rotate = [-8,-5,0,5,8][i]*left
    return {transform:'translate('+x+'px,'+y+'px) rotate('+rotate+'deg) scale('+(1-left*(i===2 ? .06 : .1))+')'}
  })
  node.animate(samples,{duration:1300,delay:i===2 ? 0 : 120,fill:'backwards'})
})

// A draggable, reversible ticker. The duplicate is excluded from assistive
// technology and the original stays readable when the visitor pauses motion.
const rows = all('.ticker').map((el,i) => {
  const original = el.firstElementChild
  const clone = original.cloneNode(true)
  clone.setAttribute('aria-hidden','true')
  el.append(clone)
  const row = { el, offset:0, sign:i ? 1 : -1, hover:false, dragging:false, width:0 }
  el.addEventListener('pointerenter', () => row.hover=true)
  el.addEventListener('pointerleave', () => row.hover=false)
  el.addEventListener('pointerdown', event => {
    if (paused) return
    row.dragging = true
    row.x = event.clientX
    el.setPointerCapture(event.pointerId)
  })
  el.addEventListener('pointermove', event => {
    if (!row.dragging) return
    row.offset += event.clientX-row.x
    row.x = event.clientX
  })
  el.addEventListener('lostpointercapture', () => row.dragging=false)
  return row
})

const scenes = ['Snowy terrace','The struggle','A brief kiss','Dinner outside','Leaving the table','Under the lights','In the car','On the ledge','At the desk','The telephone']
const orbit = $('.orbit')
scenes.forEach((label,i) => {
  const figure = document.createElement('figure')
  const image = new Image()
  const caption = document.createElement('figcaption')
  figure.style.setProperty('--angle',i*36+'deg')
  image.alt = ''
  image.loading = 'lazy'
  image.src = '/V'+i+'.jpg'
  caption.textContent = label
  figure.append(image,caption)
  orbit.append(figure)
})

// Closed-form damped spring. This is the page's 200 stiffness, 44 damping,
// unit-mass transform, independent of refresh rate and scroll direction.
const slow = -22 + Math.sqrt(284)
const fast = -22 - Math.sqrt(284)
function spring() {
  let x = 0, v = 0
  return (target,dt) => {
    const a = (v-fast*(x-target))/(slow-fast)
    const b = x-target-a
    const da = a*Math.exp(slow*dt), db = b*Math.exp(fast*dt)
    x = target + da + db
    v = slow*da + fast*db
    return x
  }
}
const ahead = [spring(),spring(),spring(),spring()]
const turn = spring(), rise = spring(), shrink = spring(), slide = spring()
const steps = all('.stack li')
const reel = $('.reel')
const waiting = $('.reel .face')
const studioScreen = $('.reel .device img')
const regions = all('main [data-nav]')
let vh, lead, stepBox, wheelTop, wheelRanges, tickerTop, navStops, footStop
function measure() {
  const at = node => node.getBoundingClientRect().top + scrollY
  vh = Math.max(585,window.innerHeight)
  lead = innerWidth>=1200 ? 360 : innerWidth>=810 ? 330 : 260
  stepBox = { top:at($('.stack')), height:steps[0].offsetHeight, gap:parseFloat(getComputedStyle($('.stack')).gap) }
  tickerTop = at(rows[0].el)
  for (const row of rows) row.width = row.el.firstElementChild.offsetWidth
  wheelTop = at($('.runway'))
  const phone = innerWidth<810
  wheelRanges = phone ? [2.25,1.12,.94,1.35,.90,2.16,.39] : [3,1.50,1.25,1.80,1.20,2.88,.52]
  reel.style.setProperty('--fit',phone ? .62 : innerWidth<1200 ? .86 : 1)
  navStops = regions.map(region => [at(region),region.dataset.nav])
  const foot = $('footer')
  footStop = getComputedStyle(foot).position==='fixed'
    ? document.documentElement.scrollHeight - foot.offsetHeight : at(foot)
}
function navColor() {
  const position = scrollY + (innerWidth>=1200 ? 52 : 44)
  let theme = 'light'
  for (const [start,value] of navStops) if (position >= start) theme=value
  if (position>=footStop || innerHeight+scrollY>=root.scrollHeight-2) theme='dark'
  if (nav.dataset.theme!==theme) nav.dataset.theme=theme
}

function draw(dt) {
  const y=window.scrollY
  if (y<2.5*vh) {
    const shifts = ahead.map((step,i)=>step(lead*clamp((y/vh-.04-i*.08)/.5),dt))
    columns.forEach((column,i)=>{
      const pair = Math.min(i,6-i)
      column.style.transform='translateY('+(-shifts[pair])+'px)'
      column.classList.toggle('moving',y/vh>.04+.08*pair)
    })
  }
  const {top,height,gap}=stepBox
  if (y>top-vh && y<top+4*(height+gap)) {
    steps.slice(0,3).forEach((card,i)=>{
      const progress=clamp((y-top-i*(height+gap))/height)
      card.style.transform='scale('+(1-progress*.07)+')'
      card.classList.toggle('leaving',progress>.22)
    })
  }
  if (y>tickerTop-vh && y<tickerTop+600) {
    for (const row of rows) {
      if (!row.dragging) row.offset += row.sign*28*dt*(row.hover ? .3 : 1)
      if (row.width) row.offset = ((row.offset % row.width)-row.width)%row.width
      for (const item of row.el.children) item.style.transform='translateX('+row.offset+'px)'
    }
  }
  const sy=(y-wheelTop)/vh
  if (sy>=-1.25 && sy<=4.75) {
    const [rotation,wait1,range1,wait2,range2,wait3,range3]=wheelRanges
    const a=turn(clamp((sy+560/vh)/rotation),dt)
    const b=rise(clamp((sy-wait1)/range1),dt)
    const c=shrink(clamp((sy-wait2)/range2),dt)
    const d=slide(clamp((sy-wait3)/range3),dt)
    orbit.style.transform='translateY('+(480-240*b-230*c)+'px) rotate('+(-126+180*a+36*b+64*c)+'deg) scale('+((1-.55*b)*(1-.86*c))+')'
    waiting.style.transform='translateY('+(155*c)+'px) scale('+(1+.28*c)+')'
    studioScreen.style.transform='translateY('+(690*(1-d))+'px)'
  }
}

let frame=0, previous=0, settleBy=0
function animate(now) {
  const dt=Math.min(.08,(now-previous)/1000)
  previous=now
  draw(dt)
  const inTicker = scrollY>tickerTop-vh && scrollY<tickerTop+600
  frame = !paused && (inTicker || now<settleBy) ? requestAnimationFrame(animate) : 0
}
function requestMotion() {
  settleBy=performance.now()+1800
  if (!paused && !frame) frame=requestAnimationFrame(animate)
}
function syncMotion(stop) {
  paused=stop
  root.toggleAttribute('data-paused',paused)
  root.toggleAttribute('data-motion-allowed',!paused)
  $('.motion-control').textContent=paused ? 'Play motion' : 'Pause motion'
  cancelAnimationFrame(frame)
  frame=0
  if (paused) {
    finishIntro()
    for (const animation of document.getAnimations()) animation.cancel()
    for (const node of [...columns,...steps,orbit,waiting,studioScreen,...all('.ticker>div')]) node.style.removeProperty('transform')
    for (const node of [...columns,...steps]) node.classList.remove('moving','leaving')
  }
  measure()
  navColor()
  requestMotion()
}
$('.motion-control').addEventListener('click',()=>syncMotion(!paused))
reduced.addEventListener('change',()=>syncMotion(reduced.matches))
// Reveal the fixed footer when reached with the keyboard.
$('footer').addEventListener('focusin',()=>{
  if (getComputedStyle($('footer')).position==='fixed')
    scrollTo({top:root.scrollHeight,behavior:'instant'})
})
window.addEventListener('scroll',()=>{navColor(); requestMotion()},{passive:true})
window.addEventListener('resize',()=>{measure(); navColor(); requestMotion()})
new ResizeObserver(()=>{measure(); navColor(); requestMotion()}).observe($('main'))
syncMotion(paused)
