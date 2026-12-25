// Full edition only. The store build does not link this module.
import {localMedia} from '../background/offscreen.js'
import {validateMedia,tgxVideo} from '../background/network.js'
import {check,failure} from '../shared/util.js'

export async function previewMedia(variant,result,ctx) {
  try { result.thumbnail=await localMedia('thumbnail',variant.fileRef,ctx) }
  catch { check(ctx.signal) }
}

export async function readVideo(raw,result,ctx,budget,get) {
  const {signal}=ctx
  const mp4s=(raw.urls||[]).filter(u=>ctx.xResolver==='tgx'?tgxVideo(u):validateMedia(u,'video'))
  try {
    const mp4=await get(mp4s,'video','mp4')
    ctx.progress('正在本机制作时间戳拼图')
    const {preview:thumb,variant}=await localMedia('frames',mp4.fileRef,ctx)
    result.variants.push(variant)
    result.thumbnail=thumb
    budget.remaining-=variant.bytes
  } catch(e) {
    check(signal)
    result.problem=result.variants.length ? '无法生成取帧图，'+failure(e) : '未取得 MP4，'+failure(e)
  }
  if (!result.thumbnail && validateMedia(raw.poster,'image')) {
    try {
      const poster=await get([raw.poster],'image','cover')
      await previewMedia(poster,result,ctx)
      if (!result.variants.some(v=>v.format==='mp4')) result.problem='仅封面，未取得原视频。请手动选择。'
    } catch { check(signal) }
  }
}
