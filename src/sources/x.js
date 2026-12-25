import {normalizeX,xRule} from './x-rule.js'
import {fetchPublic,fetchMedia,photoCandidates,validateMedia} from '../background/network.js'
import {fromTab,readTgxTab} from '../background/source-tab.js'
import {save} from '../background/vault.js'
import {previewMedia,readVideo} from './x-video.js'
import {imageThumbnail,stillPoster} from '../background/images.js'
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
        let blob=await fetchMedia(url,kind,signal,budget.remaining,ctx.xResolver)
        if (import.meta.store && format==='cover') {
          blob=await stillPoster(blob)
          if (blob.size>Math.min(limits.image,budget.remaining)) throw Error('封面超过本地处理上限')
        }
        check(signal)
        const v=await save(blob,ctx,format)
        budget.remaining-=blob.size
        result.variants.push(v)
        if (import.meta.store) {
          try { result.thumbnail=await imageThumbnail(blob) }
          catch { check(signal) }
        }
        return v
      } catch(e) { last=e;check(signal) }
    }
    throw last || Error('原帖缺少可读取的媒体地址')
  }
  if (raw.kind==='image') {
    try {
      const photo=await get(photoCandidates(raw.url),'image','original')
      if (!import.meta.store) await previewMedia(photo,result,ctx)
    } catch(e) { result.problem='图片读取失败，'+failure(e) }
    return result
  }
  if (Number.isSafeInteger(raw.duration) && raw.duration>0 && raw.duration<=86400) result.duration=raw.duration
  if (import.meta.store) {
    if (validateMedia(raw.poster,'image')) {
      try { await get([raw.poster],'image','cover') }
      catch { check(signal);result.posterUnavailable=true }
    }
  } else await readVideo(raw,result,ctx,budget,get)
  return result
}

export const xSource = {
  ...xRule,
  async extract(url,signal,ctx) {
    const ref=normalizeX(url)
    if (!ref) throw Error('不支持的 X 链接')
    // The selected resolver is exclusive. A local page error must never
    // disclose the URL to an external service or silently switch routes.
    const remote=ctx.xResolver==='tgx'
    let data
    if (remote) data=await readTgxTab(ref,ctx)
    else try {
      ctx.progress('正在用当前浏览器的 X 登录态读取原帖')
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
    if (remote) item.resolver='tgx'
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
