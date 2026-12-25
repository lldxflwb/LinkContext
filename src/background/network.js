import {check, limits} from '../shared/util.js'

export function validateMedia(value,kind) {
  let url
  try { url = new URL(value) } catch { return null }
  if (typeof value!=='string' || url.protocol!=='https:' || url.username || url.password || url.port || value.length>2048) return null
  if (/%2f|%5c|%00/i.test(url.pathname)) return null
  if (kind==='image') url.pathname=url.pathname.replace(/:(?:orig|large|medium|small|thumb)$/,'')
  if (kind==='video') {
    if (url.hostname!=='video.twimg.com' || !/^\/(ext_tw_video|amplify_video|tweet_video)\/[a-zA-Z0-9_./-]+\.mp4$/i.test(url.pathname)) return null
  } else if (url.hostname!=='pbs.twimg.com' || !/^\/(media|ext_tw_video_thumb|amplify_video_thumb|tweet_video_thumb)\/[a-zA-Z0-9_./-]+$/.test(url.pathname)) return null
  url.hash=''
  return url.href
}
export function photoCandidates(value) {
  const valid=validateMedia(value,'image')
  if (!valid) return []
  const u=new URL(valid)
  const ext=u.pathname.match(/\.([a-zA-Z]+)$/)?.[1]
  if (ext) {
    u.pathname = u.pathname.slice(0,-ext.length-1)
    u.searchParams.set('format',ext.toLowerCase())
  }
  u.searchParams.set('name','orig')
  return [...new Set([u.href,valid])]
}

export function validHeader(b,mime) {
  const has=(s,i=0)=>[...s].every((c,n)=>b[n+i]===c.charCodeAt(0))
  if (mime==='image/jpeg') return b[0]===255 && b[1]===216 && b[2]===255
  if (mime==='image/png') return b[0]===137 && has('PNG\r\n\x1a\n',1)
  if (mime==='image/gif') return has('GIF89a') || has('GIF87a')
  if (mime==='image/webp') return has('RIFF') && has('WEBP',8)
  if (mime==='video/mp4') return has('ftyp',4) && !['avif','heic','mif1'].some(tag=>has(tag,8))
  return false
}

async function fetchLimited(url,types,max,signal,timeout) {
  check(signal)
  const combined=AbortSignal.any([signal,AbortSignal.timeout(timeout)])
  const response=await fetch(url,{signal:combined,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store'})
  if (!response.ok || !response.body) throw Error('来源请求失败（'+response.status+'）')
  const mime=response.headers.get('content-type')?.split(';')[0].toLowerCase().trim()
  if (!types.includes(mime)) {
    await response.body.cancel()
    throw Error('来源返回的文件类型不受支持')
  }
  const reader=response.body.getReader()
  const parts=[]
  let total=0
  function ensureSize(n) {
    if (n>max) throw Error('文件超过本地处理上限')
  }
  try {
    ensureSize(Number(response.headers.get('content-length')))
    while(true) {
      check(combined)
      const {done,value}=await reader.read()
      if (done) break
      total+=value.byteLength
      ensureSize(total)
      parts.push(value)
    }
    if (!total) throw Error('来源返回空文件')
    return new Blob(parts,{type:mime})
  } finally { await reader.cancel().catch(()=>{}) }
}
export async function fetchPublic(id,signal) {
  if (typeof id!=='string' || !/^\d{1,32}$/.test(id)) throw Error('帖子编号无效')
  const url=new URL('https://publish.x.com/oembed')
  url.search=new URLSearchParams({url:'https://x.com/i/status/'+id,omit_script:'true',dnt:'true',hide_thread:'true'}).toString()
  const data=await fetchLimited(url.href,['application/json'],512*1024,signal,11000)
  return JSON.parse(await data.text())
}
export async function fetchMedia(value,kind,signal,budget=limits.total) {
  const url=validateMedia(value,kind)
  if (!url) throw Error('已阻止来源范围外的媒体地址')
  const isMp4=kind==='video'
  const blob=await fetchLimited(url,isMp4?['video/mp4']:['image/jpeg','image/webp','image/gif','image/png'],
    Math.min(isMp4?limits.video:limits.image,budget),signal,isMp4?55000:20000)
  if (!validHeader(new Uint8Array(await blob.slice(0,16).arrayBuffer()),blob.type)) throw Error('媒体格式与文件内容不符')
  return blob
}
