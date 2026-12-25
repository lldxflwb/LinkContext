import {check} from '../shared/util.js'

function board(w,h) {
  const el=document.createElement('canvas')
  el.width=w
  el.height=h
  return el
}

export async function thumbnail(blob) {
  const bitmap=await createImageBitmap(blob,{resizeWidth:240,resizeQuality:'high'})
  try {
    const w=bitmap.width, h=Math.min(300,bitmap.height)
    const canvas=board(w,h)
    const ctx=canvas.getContext('2d',{alpha:false})
    ctx.fillStyle='#f2f4f8'
    ctx.fillRect(0,0,w,h)
    const d=Math.round(bitmap.width*h/bitmap.height)
    ctx.drawImage(bitmap,(w-d)/2,0,d,h)
    return canvas.toDataURL('image/jpeg',.75)
  } finally { bitmap.close() }
}

export function timestamps(duration) {
  if (!Number.isFinite(duration) || duration<=0) throw Error('无法确认视频时长')
  const last=Math.max(.001,duration-Math.min(.08,duration/12))
  // Sample across the full clip, with additional detail at the end.
  const cutoff=Math.max(last*.72,last-3)
  return [...Array.from({length:8},(_,i)=>cutoff*i/8),...Array.from({length:4},(_,i)=>cutoff+(last-cutoff)*i/3)]
}

export function clockLabel(n) {
  const pad=x=>String(x).padStart(2,'0')
  const cs=Math.round(n*100)
  return pad(Math.floor(cs/6000))+':'+pad(Math.floor(cs/100)%60)+'.'+pad(cs%100)
}

function wait(video, event, signal, action,timeout=6000) {
  check(signal)
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>finish(Error('本地取帧超时')),timeout)
    const onAbort=()=>finish(signal.reason)
    const onReady=()=>finish()
    const onError=()=>finish(Error('浏览器无法解码该视频'))
    function finish(error) {
      clearTimeout(timer)
      video.removeEventListener(event,onReady)
      video.removeEventListener('error',onError)
      signal.removeEventListener('abort',onAbort)
      if (error) reject(error)
      else resolve()
    }
    signal.addEventListener('abort',onAbort,{once:true})
    video.addEventListener(event,onReady,{once:true})
    video.addEventListener('error',onError,{once:true})
    try { action() } catch(e) { finish(e) }
  })
}

export async function frames(blob,signal) {
  const video=document.createElement('video')
  const url=URL.createObjectURL(blob)
  video.preload='auto'
  video.muted=true
  video.playsInline=true
  try {
    await wait(video,'loadeddata',signal,()=>{video.src=url},10000)
    const times=timestamps(video.duration)
    const ratio=video.videoWidth/video.videoHeight
    if (!ratio || !Number.isFinite(ratio)) throw Error('视频没有可用画面')
    const w=ratio<1?340:472, h=Math.min(540,Math.max(220,Math.round(w/ratio)))
    const cols=ratio<1?4:3, gap=8, head=54, bar=34
    const canvas=board((w+gap)*cols+gap,head+(h+bar+gap)*Math.ceil(times.length/cols))
    const ctx=canvas.getContext('2d',{alpha:false})
    ctx.fillStyle='#10131d'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.font='600 23px system-ui'
    ctx.fillStyle='#f6f8ff'
    ctx.fillText('视频取帧   /   按时间顺序，无声音，非完整视频',16,35)
    ctx.fillStyle='#abc1ff'
    ctx.textAlign='right'
    ctx.fillText(clockLabel(video.duration),canvas.width-16,35)
    const dw=Math.min(w,h*ratio),dh=dw/ratio
    for (const [i,t] of times.entries()) {
      check(signal)
      if (i) await wait(video,'seeked',signal,()=>{video.currentTime=t})
      const x=gap+(i%cols)*(w+gap),y=head+Math.floor(i/cols)*(h+bar+gap)
      ctx.drawImage(video,x+(w-dw)/2,y+(h-dh)/2,dw,dh)
      ctx.fillStyle='#22293b'
      ctx.fillRect(x,y+h,w,bar)
      ctx.textAlign='left'
      ctx.font='600 21px monospace'
      ctx.fillStyle='#f6f8ff'
      ctx.fillText(clockLabel(video.currentTime),x+10,y+h+24)
      ctx.textAlign='right'
      ctx.fillStyle='#a8b8d6'
      ctx.fillText(String(i+1).padStart(2,'0')+' / 12',x+w-10,y+h+24)
    }
    return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('取帧图生成失败')),'image/jpeg',.9))
  } finally {
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(url)
  }
}
