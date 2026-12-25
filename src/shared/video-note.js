// Only formatted numbers and extension-owned text enter these notes. Page
// labels, URLs and alternative text stay in the external quotation.
export function durationLabel(value) {
  if (!Number.isSafeInteger(value) || value<1 || value>86400) return ''
  const pad=n=>String(n).padStart(2,'0')
  const h=Math.floor(value/3600)
  const m=Math.floor(value/60)%60
  return (h?h+':'+pad(m):m)+':'+pad(value%60)
}

export function videoLabel(clip) {
  const time=durationLabel(clip.duration)
  return time?time+' 视频':'视频'
}

export function videoSummary(clips,count) {
  if (!clips.length) return ''
  const what=clips.length===1?videoLabel(clips[0]):clips.length+' 段视频'
  const attached=count ? (clips.length>1?'仅附 '+count+' 张静态封面':'仅附静态封面') : '仅附视频提示'
  return '含'+(what==='视频'?'':' ')+what+' · '+attached
}

export function videoNote(clips,coverCount=0) {
  if (!clips.length) return ''
  const times=clips.map(a=>durationLabel(a.duration))
  let what='视频'
  if (clips.length===1 && times[0]) what='时长 '+times[0]+' 的视频'
  if (clips.length>1) {
    what=clips.length+' 段视频'
    if (times.some(Boolean)) what+='（'+times.map(t=>t||'时长未知').join('、')+'）'
  }
  const covers=coverCount ? '仅附'+(coverCount===1?'':(' '+coverCount+' 张'))+'静态封面。' : ''
  return '此帖包含'+what+'，未附加视频内容。'+covers+'请仅依据已提供的文字和图片回答，不要推测视频细节。'
}
