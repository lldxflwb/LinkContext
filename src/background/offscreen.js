import {check} from '../shared/util.js'
let creating
async function ensure() {
  if (await chrome.offscreen.hasDocument()) return
  creating ??= chrome.offscreen.createDocument({
    url:'offscreen/index.html',reasons:['BLOBS'],
    justification:'在本机生成短期媒体缩略图和带时间戳的视频拼图。'
  }).finally(()=>{ creating=null })
  return creating
}
export async function localMedia(op,ref,{job,owner,tab,signal,source,xResolver}) {
  check(signal)
  await ensure()
  check(signal)
  const send=operation=>chrome.runtime.sendMessage({channel:'linkcontext-local-media',op:operation,ref,job,owner,tab,source,xResolver})
  const onAbort=()=>send('cancel').catch(()=>{})
  signal.addEventListener('abort',onAbort,{once:true})
  try {
    const result=await send(op)
    check(signal)
    if (!result?.ok) throw Error(result?.error || '本地媒体处理失败')
    return result.value
  } finally { signal.removeEventListener('abort',onAbort) }
}
