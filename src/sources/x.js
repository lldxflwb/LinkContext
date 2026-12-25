import {normalizeX,xRule} from './x-rule.js'
import {fetchPublic,fetchMedia,photoCandidates,validateMedia} from '../background/network.js'
import {fromTab} from '../background/source-tab.js'
import {save} from '../background/vault.js'
import {localMedia} from '../background/offscreen.js'
import {check,limits,failure} from '../shared/util.js'

function entities(text) {
  const known={lt:'<',gt:'>',amp:'&',quot:'"',apos:"'",nbsp:' ',hellip:'…',mdash:'—'}
  return text.replace(/&(\w+|#\d+|#x[0-9a-f]+);/gi,(full,key)=>{
    if (Object.hasOwn(known,key)) return known[key]
    if (key[0]!=='#') return full
    const num=key[1]==='x'?parseInt(key.slice(2),16):parseInt(key.slice(1),10)
    return num>=0 && num<=0x10ffff ? String.fromCodePoint(num) : full
  })
}

// Treat oEmbed as data. Do not instantiate the returned HTML, images or scripts.
export function parseEmbed(data,id) {
  const target=normalizeX(data?.url)
  const html=typeof data?.html==='string'?data.html:''
  if (!target || target.id!==id || !html || data.type!=='rich') return null
  const p=html.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1] || ''
  const anchor=[...html.matchAll(/<a\s[^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/g)].find(m=>normalizeX(m[1])?.id===id)
  if (!anchor) return null
  const media=/pic\.(?:twitter|x)\.com\//i.test(p)
  const text=entities(p.replace(/<a\b[^>]*>pic\.(?:twitter|x)\.com\/[^<]*<\/a>/gi,'')
    .replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]+>/g,'')).trim()
  const handle=new URL(target.url).pathname.split('/')[1]
  const publishedAt=entities(anchor[2]).trim()
  const partial=media || !text || /…|\.\.\.|<a\s|(?:https?:\/\/)?t\.co\//i.test(p)
  return {url:target.url,author:[data.author_name,'@'+handle].filter(Boolean).join(' '),publishedAt,
    text,media:[],quotes:[],warnings:[],partial,hasMedia:media}
}

function cleanQuote(q) {
  return {url:normalizeX(q.url)?.url||'',author:String(q.author||'').slice(0,240),text:String(q.text||'').slice(0,35000)}
}

async function getAsset(raw,index,ctx,budget) {
  const {signal}=ctx
  const result={id:'m'+index,kind:raw.kind,alt:String(raw.alt||'').slice(0,2000),variants:[]}
  async function get(urls,kind,format) {
    let last
    for (const url of [...new Set(urls)].slice(0,4)) {
      check(signal)
      try {
        const blob=await fetchMedia(url,kind,signal,budget.remaining)
        check(signal)
        const v=await save(blob,ctx,format)
        budget.remaining-=blob.size
        result.variants.push(v)
        return v
      } catch(e) { last=e;check(signal) }
    }
    throw last || Error('原帖缺少可读取的媒体地址')
  }
  const preview=async variant=>{
    try { result.thumbnail=await localMedia('thumbnail',variant.fileRef,ctx) }
    catch { check(signal) }
  }
  if (raw.kind==='image') {
    try {
      const photo=await get(photoCandidates(raw.url),'image','original')
      await preview(photo)
    } catch(e) { result.problem='图片读取失败，'+failure(e) }
    return result
  }
  const mp4s=raw.urls.filter(u=>validateMedia(u,'video'))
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
      await preview(poster)
      if (!result.variants.some(v=>v.format==='mp4')) result.problem='仅封面，未取得原视频。请手动选择。'
    } catch { check(signal) }
  }
  return result
}

export const xSource = {
  ...xRule,
  async extract(url,signal,ctx) {
    const ref=normalizeX(url)
    if (!ref) throw Error('不支持的 X 链接')
    // Primary path is always the user's current browser session. Never
    // inspect cookies. Do not fall back on access, login or deletion errors.
    ctx.progress('正在用当前浏览器的 X 登录态读取原帖')
    let data
    try {
      data=await fromTab(ref,signal,ctx.progress,ctx.windowId)
      if (data.text.endsWith('…')) data.warnings.push('正文以省略号结尾，请核对是否完整')
    } catch(e) {
      check(signal)
      if (e.code!=='page-timeout') throw e
      ctx.progress('本机页面超时，正在检查 X 公开摘要')
      let embed
      try { embed=parseEmbed(await fetchPublic(ref.id,signal),ref.id) } catch { check(signal) }
      if (!embed?.text) throw e
      data=embed
      data.warnings.push(e.message+'。仅获取 X 的公开摘要，正文、引用帖或媒体可能缺失。')
    }
    check(signal)
    const item={id:ref.id,url:ref.url,text:data.text,author:data.author,publishedAt:data.publishedAt,
      quotes:data.quotes.map(cleanQuote),assets:[],warnings:[...new Set(data.warnings)]}
    const budget={remaining:limits.total}
    for (const [i,raw] of data.media.entries()) {
      check(signal)
      ctx.progress('正在读取媒体 '+(i+1)+' / '+data.media.length)
      item.assets.push(await getAsset(raw,i,ctx,budget))
    }
    check(signal)
    if (!item.text && !item.quotes.length && !item.assets.length) throw Error('原帖内容不可用')
    return item
  }
}
