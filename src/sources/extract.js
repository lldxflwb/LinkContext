import {siteRules} from './sites.js'
import {readSiteTab} from '../background/source-tab.js'
import {fetchLimited,validHeader} from '../background/network.js'
import {imageThumbnail,stillPoster} from '../background/images.js'
import {save} from '../background/vault.js'
import {check,failure,limits} from '../shared/util.js'

export function validSiteImage(source,value) {
  if (!source || typeof value!=='string' || value.length>4096 || !value.startsWith('https://')) return null
  let u
  try { u=new URL(value) } catch { return null }
  if (u.port || u.username || u.password || /[\0-\x1f\\]|%2f|%5c|%00/i.test(value.split('?')[0])) return null
  if (!source.images.some(domain=>domain.startsWith('*.') ? u.hostname.endsWith(domain.slice(1)) : u.hostname===domain)) return null
  if (u.hostname==='github.com' && !/^\/user-attachments\/assets\/[a-f0-9-]{20,60}$/i.test(u.pathname)) return null
  if (u.hostname==='raw.githubusercontent.com' && !/^\/[\w.-]+\/[\w.-]+\/[^/]+\/.*\.(?:jpe?g|png|webp|gif|avif)$/i.test(u.pathname)) return null
  let path
  try { path=decodeURIComponent(u.pathname) } catch { return null }
  if (/\.(?:html?|svg|js|mjs|php|m4v|mp\d|webm|mov|m3u\d|ts|mpd|flv)(?:[!/@~.;]|$)/i.test(path) ||
      [...u.searchParams].some(([key,v])=>/^(?:format|type|mime|ext|fm)$/i.test(key) && /^(?:video|audio|m4v|mp\d|webm|mov|m3u\d|ts|mpd|flv)\b/i.test(v))) return null
  u.hash=''
  return u.href
}

export function githubAPI(r) {
  const root='https://api.github.com/repos/'+r.repo
  if (r.kind==='readme') return root+'/readme'
  if (r.kind==='issues' || r.kind==='pull') return root+(r.kind==='pull'?'/pulls/':'/issues/')+r.num
  return root+'/contents/'+r.path.split('/').map(encodeURIComponent).join('/')+'?ref='+encodeURIComponent(r.branch)
}

// Only public first-party endpoints, no cookies, account tokens or key.
export async function githubPublic(ref,signal) {
  const bytes=await fetchLimited(githubAPI(ref),['application/json'],2*1024*1024,signal,10000)
  const data=JSON.parse(await bytes.text())
  let text='',title=ref.repo,author=ref.repo.split('/')[0],publishedAt=''
  const warnings=[],media=[]
  if (ref.kind==='issues' || ref.kind==='pull') {
    if (String(data.number)!==ref.num || data.html_url?.toLowerCase()!==ref.url.toLowerCase()) throw Error('GitHub 资源编号不匹配')
    title=String(data.title||'')
    text=String(data.body||'')
    author=data.user?.login||''
    publishedAt=data.created_at||''
  } else {
    if (data.type!=='file' || data.encoding!=='base64' || typeof data.content!=='string' || !data.content ||
        (ref.kind==='blob' && data.path!==ref.path)) throw Error('GitHub 文件未完整返回')
    const buffer=Uint8Array.from(atob(data.content),s=>s.charCodeAt(0))
    if (data.size!==buffer.length || buffer.includes(0)) throw Error('仅支持完整的文本文件')
    text=new TextDecoder('utf-8',{fatal:true}).decode(buffer)
    title+=' · '+data.path
    if (ref.range) {
      const lines=text.split('\n')
      if (ref.range[1]>lines.length) throw Error('代码行号超出文件范围')
      title+=' · L'+ref.range.join('–L')
      text=lines.slice(ref.range[0]-1,ref.range[1]).join('\n')
    }
  }
  if (text.length>60000) warnings.push('文件超过 60000 字符，已截断')
  if (ref.kind!=='blob') {
    for (const m of text.slice(0,60000).matchAll(/!\[([^\]\n]{0,250})\]\(([^ )\n]{1,2048})/g)) {
      if (media.length===32) {warnings.push('图片较多，只读取前 32 张');break}
      try {
        const url=new URL(m[2],'https://raw.githubusercontent.com/'+ref.repo+'/HEAD/').href
        media.push({kind:'image',url,alt:m[1]})
      } catch { warnings.push('一张配图无法核对来源') }
    }
  }
  return {text:text.slice(0,60000),title,author,publishedAt,warnings,quotes:[],media}
}
async function assetOf(site,raw,index,ctx,budget) {
  const video=raw.kind==='video'
  const asset={id:'m'+index,kind:video?'video':'image',variants:[],alt:String(raw.alt||'').slice(0,1000)}
  if (video) {
    asset.posterOnly=true
    if (Number.isSafeInteger(raw.duration)) asset.duration=raw.duration
    if (!raw.poster) return asset
  }
  try {
    const src=validSiteImage(site,video?raw.poster:raw.url)
    if (!src) throw Error('图片域名或路径不在此来源的授权范围')
    let blob=await fetchLimited(src,['image/jpeg','image/png','image/webp','image/gif','image/avif'],Math.min(limits.image,budget.remaining),ctx.signal,14000)
    const header=new Uint8Array(await blob.slice(0,16).arrayBuffer())
    if (!validHeader(header,blob.type)) throw Error('文件与声明的图片格式不符')
    if (video || blob.type==='image/avif') blob=await stillPoster(blob)
    if (blob.size>Math.min(limits.image,budget.remaining)) throw Error('文件超过本机处理上限')
    check(ctx.signal)
    const dimensions={}
    const thumbnail=await imageThumbnail(blob,dimensions)
    if (['douyin','xhs'].includes(site.id) && Math.min(dimensions.width,dimensions.height)<=4) {
      throw Error('该位置仅返回占位图片')
    }
    check(ctx.signal)
    // Other images in this batch may have completed during decode. Reserve
    // synchronously so parallel reads cannot exceed the shared byte limit.
    if (blob.size>budget.remaining) throw Error('图片合计超过本机处理上限')
    budget.remaining-=blob.size
    try {
      asset.variants.push(await save(blob,ctx,video?'cover':'original'))
    } catch (e) { budget.remaining+=blob.size; throw e }
    Object.assign(asset,{thumbnail,...dimensions})
  } catch (e) {
    check(ctx.signal)
    if (video) asset.posterUnavailable=true
    else asset.problem='图片读取失败，'+failure(e)
  }
  return asset
}

async function extract(site,url,signal,ctx) {
  const ref=site.normalize(ctx.openUrl||url)
  if (!ref || ref.url!==url) throw Error('请核对'+site.name+'链接')
  let data
  try { data=await readSiteTab(site,ref,ctx) }
  catch (e) {
    check(signal)
    if (site.id!=='github' || e.code!=='page-incomplete') throw e
    ctx.progress('网页未完整显示，正在核对 GitHub 公开接口')
    data=await githubPublic(ref,signal)
  }
  const item={id:ref.id,url:ref.url,title:data.title||'',author:data.author||'',text:data.text||'',publishedAt:data.publishedAt||'',
    quotes:data.quotes,assets:[],warnings:[...new Set(data.warnings)]}
  if (data.canonical && data.canonical!==ref.url && site.normalize(data.canonical)) item.canonical=data.canonical
  const budget={remaining:limits.total}
  const album=['xhs','douyin'].includes(site.id)
  const batch=album?3:1
  if (album && data.expected) item.expectedImages=data.expected
  for (let i=0;i<data.media.length;i+=batch) {
    check(signal)
    const group=data.media.slice(i,i+batch)
    ctx.progress('正在核对媒体 '+(i+1)+(group.length>1?'–'+(i+group.length):'')+' / '+data.media.length)
    // Wait for all outstanding saves before cancelling and purging the job.
    const result=await Promise.allSettled(group.map((raw,j)=>assetOf(site,raw,i+j,ctx,budget)))
    check(signal)
    for (const row of result) {
      if (row.status==='rejected') throw row.reason
      item.assets.push(row.value)
    }
  }
  if (!(item.text||item.assets.length||item.title)) throw Error('未取得可供附加的资料')
  return item
}
export const siteSources=siteRules.map(site=>({...site,extract:(url,signal,ctx)=>extract(site,url,signal,ctx)}))
