// Shared CPU sampler. It never sees a title, reference labels or any model output.
const pixels=32*14
function delta(left,right){
  let sum=0
  for(let i=0;i<pixels;i++)sum+=Math.abs(left[i]-right[i])
  return sum/pixels
}

// Compare adjacent low-resolution frames, then keep one candidate per second.
// A jump relative to recent motion suggests an edit, even in dark sequences.
export function summarize(raw,rate=24,offset=0){
  if(![24,25,30].includes(rate)||!Number.isSafeInteger(offset)||offset<0||raw.length%pixels)
    throw Error('Unsupported shot sample clock')
  const frames=[]
  let previous,cut=false,baseline=0
  for(let i=0;i*pixels<raw.length;i++){
    const gray=raw.subarray(i*pixels,(i+1)*pixels)
    if(previous){
      const d=delta(previous,gray)
      const edit=d>=9&&d>3*baseline
      cut||=edit
      baseline=edit?0:baseline*0.75+d*0.25
    }
    if(i%rate===0){
      frames.push({at:offset+i/rate,gray,cut})
      cut=false
    }
    previous=gray
  }
  return frames
}

// The release floor is observedThrough, including any candidate used in
// selection. No earlier speech even if a cut disqualifies the last sample.
export function selectShot(frames,observedThrough,seek=0){
  const shots=[]
  let cut=false
  for(const f of frames){
    if(f.at<Math.max(seek,observedThrough-7)||f.at>observedThrough)continue
    if(f.cut)cut=true
    if(!shots.length||f.cut||shots.at(-1).at(-1).at!==f.at-1)shots.push([])
    shots.at(-1).push(f)
  }
  let best=-1,times=[]
  for(const shot of shots){
    const end=shot.at(-1),age=observedThrough-end.at
    if(shot.length<2||age>2)continue
    const tail=shot.slice(-5)
    const diffs=tail.slice(1).map((frame,i)=>delta(tail[i].gray,frame.gray))
    const motion=Math.max(...diffs)
    if(motion<0.45)continue
    const score=Math.min(1,motion/4)+Math.min(3,tail.length)*0.4-age*0.5
    if(score>best){
      best=score
      times=[tail[0].at,end.at]
      if(tail.length>=3){
        // Choose an interior observation distinct from both endpoints.
        const middle=tail.slice(1,-1).map(f=>({at:f.at,score:
          Math.min(delta(f.gray,tail[0].gray),delta(f.gray,end.gray))}))
        times.splice(1,0,middle.sort((a,b)=>b.score-a.score)[0].at)
      }
    }
  }
  return {times,observedThrough,cut}
}

// Commit after a stable prefix, without using any subsequent samples.
// Otherwise a pair immediately following a cut can qualify through t+5.
export function selectAdaptive(frames,start,seek=0){
  const floor=Math.max(seek,start-2)
  const early=selectShot(frames,start+2,floor)
  if(early.times.at(-1)===start+2&&early.times[0]<=start-1)return early
  return selectShot(frames,start+5,floor)
}
