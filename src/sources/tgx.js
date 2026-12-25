import {validateMedia} from '../background/network.js'
import {normalizeX} from './x-rule.js'

export const tgxHome='https://tgx.one/'

// Serialized by chrome.scripting in an isolated world. Only a new, empty
// search form on the service's own home page may receive the canonical URL.
export function tgxPage(url,stage) {
  const state=state=>({state})
  if (location.href!=='https://tgx.one/' || window.top!==window ||
      !/^https:\/\/x\.com\/(?:i\/web|[A-Za-z0-9_]{1,32})\/status\/\d{1,32}$/.test(url)) return state('mismatch')
  const all=(s,n=document)=>Array.from(n?.querySelectorAll(s)||[])
  const visible=n=>n?.getClientRects().length && getComputedStyle(n).visibility!=='hidden'
  if (document.readyState!=='complete' || !document.body) return state('loading')
  if (all('iframe[src*="captcha"],[data-testid=challenge],input[type=password]').some(visible) ||
    /^(Just a moment|Access Denied|安全验证|访问受限)/i.test(document.title)) return state('restricted')
  const fields=all('form input[data-slot="input"][type="text"]').filter(visible)
  if (fields.length!==1) return state('loading')
  const field=fields[0], form=field.form
  if (!form || !/[X𝕏]|twitter/i.test(field.placeholder) || field.disabled || field.readOnly) return state('loading')
  const users=all('main h5').filter(n=>/^@\s*\w{1,32}$/.test(n.textContent.trim()))
  const user=users[0]
  if (users.length>1) return state('mismatch')
  if (stage==='fill') {
    if (field.value || user) return state('mismatch')
    field.value=url
    field.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:url}))
    field.dispatchEvent(new Event('change',{bubbles:true}))
    return state('entered')
  }
  if (field.value!==url) return state('mismatch')
  const submit=form.querySelector('button[type=submit]')
  if (stage==='submit' && !user) {
    if (submit?.disabled || submit?.getAttribute('aria-busy')==='true') return state('submitted')
    if (!submit || !visible(submit)) return state('loading')
    form.requestSubmit(submit)
    return state('submitted')
  }
  const alert=all('[role=alert],[data-sonner-toast]').some(el=>visible(el)&&el.innerText?.trim())
  if (alert && !user) return state('error')
  if (!user) return state('loading')
  // The profile and post are separate sections of the same result card.
  // Only the text AFTER the follower statistics belongs to the post.
  const profile=user.parentElement?.parentElement?.parentElement
  const card=profile?.parentElement
  const name=user.parentElement?.querySelector('h4')
  const list=card?.previousElementSibling
  if (!card || !name || !list || !form.closest('main')?.contains(card) || list.contains(form)) return state('mismatch')
  const sections=Array.from(card.children)
  const after=sections.slice(sections.indexOf(profile)+1)
  const body=after.length>=2 && after.at(-1).classList.contains('flex-auto')?after.at(-1):null
  const text=body?.innerText?.trim()||''
  const handle=user.textContent.replace(/^@\s*/,'').trim()
  const link=profile.querySelector('a[href*="/status/"]')?.href||''
  const media=[]
  const id=url.split('/').at(-1)
  let publishedAt='',fileId=false
  if (list.children.length>12) return state('mismatch')
  for (const entry of list.children) {
    const picture=entry.querySelector('img')
    const sources=all('a[download]',entry)
    const stamp=all('time,p',entry).find(el=>/^\d{4}[-/]\d{1,2}[-/]\d{1,2}\s/.test(el.innerText?.trim()))
    if (!picture && !sources.length && !stamp) continue
    if (!publishedAt) publishedAt=stamp?.innerText?.trim().slice(0,55)||''
    const src=picture?.src||''
    const alt=picture?.alt?.trim().slice(0,2000)||''
    const size=a=>a.innerText?.trim().match(/^(\d{2,5})\s*[×x]\s*(\d{2,5})$/)
    const videos=sources.filter(size)
    if (sources.some(a=>a.download.split(/\D+/).includes(id))) fileId=true
    if (videos.length || /\/(?:ext_tw_video_thumb|amplify_video_thumb|tweet_video_thumb)\//.test(src)) {
      const seconds=all('span,time,p,div',entry).find(el=>el!==stamp && !el.childElementCount &&
        /^(?:\d{1,2}:)?\d{1,2}:[0-5]\d$/.test(el.innerText?.trim()))?.innerText.trim()
      const duration=seconds?seconds.split(':').reduce((t,v)=>60*t+Number(v),0):0
      const raw={kind:'video',poster:src,duration}
      if (!import.meta.store) {
        const area=a=>Number(size(a)[1])*Number(size(a)[2])
        raw.urls=videos.sort((a,b)=>area(b)-area(a)).slice(0,4).map(a=>a.href)
      }
      media.push(raw)
    } else media.push({kind:'image',url:src,alt})
  }
  return {state:'ready',handle,author:name.innerText.trim().slice(0,180),link,fileId,publishedAt,
    text:text.slice(0,60000),truncated:text.length>60000,media,alert}
}

export function parseTgxResult(ref,data) {
  const mismatch=()=>{throw Error('无法核对 TGX.one 返回的帖子编号或作者，已停止读取')}
  if (normalizeX(ref.url)?.id!==ref.id || !/^\w{1,32}$/.test(data?.handle||'') ||
      !Array.isArray(data.media) || data.media.length>12) mismatch()
  const expected=new URL(ref.url).pathname.split('/status/')[0].slice(1).toLowerCase()
  if (expected!=='i/web' && expected!=='i' && expected!==data.handle.toLowerCase()) mismatch()
  if (data.link && normalizeX(data.link)?.id!==ref.id) mismatch()
  const verified=!!data.link || data.fileId===true
  const time=String(data.publishedAt||'').match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})\s+(\d{1,2}):(\d{2}):(\d{2})$/)
  let publishedAt='',timeMatches=false
  if (time) {
    const date=new Date(+time[1],+time[2]-1,+time[3],+time[4],+time[5],+time[6])
    if (/^\d{16,19}$/.test(ref.id)) {
      // X displays local time with second precision. Check the timestamp
      // encoded in a modern status ID when the result supplies a date.
      const ms=Number(BigInt(ref.id)>>22n)+1288834974657
      timeMatches=Math.abs(date.getTime()-ms)<1000
      if (!timeMatches && !verified) mismatch()
    }
    if (Number.isFinite(date.getTime())) publishedAt=date.toISOString()
  }
  const warnings=[],media=[],seen=new Set()
  if (!verified && !timeMatches) warnings.push('TGX.one 未返回可核对的帖号和时间，请对照原帖确认')
  for (const raw of data.media) {
    const video=raw.kind==='video'
    const src=validateMedia(video?raw.poster:raw.url,'image')
    const path=src && new URL(src).pathname
    if (path && seen.has(path)) {warnings.push('外部结果包含重复媒体，请核对原帖');continue}
    if (path) seen.add(path)
    if (video) {
      const item={kind:'video',poster:path && !path.startsWith('/media/')?src:'',duration:raw.duration}
      if (!import.meta.store) item.urls=Array.isArray(raw.urls)?raw.urls.slice(0,4):[]
      media.push(item)
    } else if (path?.startsWith('/media/')) {
      media.push({kind:'image',url:src,alt:String(raw.alt||'').slice(0,2000)})
    } else warnings.push('TGX.one 未提供可核对的原站图片，请核对后再附加')
  }
  const text=String(data.text||'').trim().slice(0,60000)
  if (!media.length && !text) throw Error('TGX.one 没有返回可用的正文或媒体')
  if (data.truncated || /(?:…|\.\.\.)$/.test(text)) warnings.push('外部结果的正文可能未完整显示，请核对原帖')
  if (!media.length && (data.alert || /https?:\/\/t\.co\//.test(text))) warnings.push('TGX.one 只返回文字，未核实媒体是否完整')
  if (!text) warnings.push('TGX.one 没有返回正文，请核对原帖')
  return {text,author:[data.author,'@'+data.handle].filter(Boolean).join(' '),publishedAt,media,quotes:[],warnings}
}
