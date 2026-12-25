import {check,delay,stop} from '../shared/util.js'
import {normalizeX} from '../sources/x-rule.js'
import {validateMedia} from './network.js'
import {readArticle,playerSources,renderedPhoto} from '../sources/x-dom.js'
import {siteFor} from '../sources/sites.js'
import {readPage} from '../sources/page.js'
import {tgxPage,parseTgxResult,tgxHome} from '../sources/tgx.js'

const temp=new Map()
const tag=id=>'source-'+id
function samePost(url,id) {
  return url?.startsWith('https://x.com/') && normalizeX(url)?.id===id
}
function destination(url,state) {
  if (!state.source) return samePost(url,state.id)
  if (state.source==='tgx') return url===tgxHome
  const next=url?.startsWith('https://') && siteFor(state.source)?.normalize(url)
  if (!next) return false
  if (state.resolved) return next.id===state.resolved
  if (next.id===state.id) return true
  if (state.short && !next.short) {
    state.resolved=next.id
    return true
  }
  return false
}
function taken(tabId) {
  const state=temp.get(tabId)
  if (state) state.taken=true
  chrome.storage.session.remove(tag(tabId)).catch(()=>{})
}

export function trackSourceTabs() {
  chrome.tabs.onActivated.addListener(({tabId})=>taken(tabId))
  chrome.tabs.onUpdated.addListener((id,change)=>{
    const state=temp.get(id)
    if (state && ((change.url && !destination(change.url,state)) || change.pinned===true)) taken(id)
  })
  chrome.tabs.onRemoved.addListener(id=>taken(id))
}

async function closeIfOwned(tabId,id) {
  try {
    const tab=await chrome.tabs.get(tabId)
    const record=(await chrome.storage.session.get(tag(tabId)))[tag(tabId)]
    if (!record || record.id!==id || tab.active || tab.pinned || tab.highlighted || temp.get(tabId)?.taken) return
    if (!destination(tab.pendingUrl||tab.url,temp.get(tabId)||record)) return
    await chrome.tabs.remove(tabId)
  } catch { /* A tab closed by the user no longer belongs to us. */ }
  finally {
    temp.delete(tabId)
    await chrome.storage.session.remove(tag(tabId))
  }
}

export async function closeStaleTabs() {
  const records=await chrome.storage.session.get(null)
  for (const [key,entry] of Object.entries(records)) {
    if (key.startsWith('source-') && entry.expires<=Date.now()) await closeIfOwned(Number(key.slice(7)),entry.id)
  }
}

// A fresh, owned tab is essential. Never populate an existing search, and
// never follow a service redirect or click a download or clipboard control.
export async function readTgxTab(ref,ctx) {
  const {signal,windowId,progress}=ctx
  if (ctx.xResolver!=='tgx' || normalizeX(ref.url)?.url!==ref.url || normalizeX(ref.url)?.id!==ref.id) throw Error('外部解析请求不匹配')
  check(signal)
  const tab=await chrome.tabs.create({windowId,url:tgxHome,active:false})
  const record={id:ref.id,source:'tgx',expires:Date.now()+45000}
  const state={...record,taken:tab.active}
  temp.set(tab.id,state)
  try {
    await chrome.storage.session.set({[tag(tab.id)]:record})
    await chrome.alarms.create('source-cleanup-'+tab.id,{when:record.expires+1000})
    const start=Date.now()
    let stage='fill',doc='',last='',since=0
    progress('正在打开外部服务 TGX.one')
    while (Date.now()-start<25000) {
      await delay(350,signal)
      const current=await chrome.tabs.get(tab.id).catch(()=>null)
      if (!current || state.taken || current.active || current.pinned || current.highlighted) {
        taken(tab.id)
        throw stop('TGX.one 页面已关闭、跳转或由你接管')
      }
      if (!current.url || current.pendingUrl || current.url==='about:blank' || current.status!=='complete') continue
      if (!destination(current.url,state)) throw Error('外部服务地址不匹配')
      const target=doc?{tabId:tab.id,documentIds:[doc]}:{tabId:tab.id,frameIds:[0]}
      check(signal)
      const [reply]=await chrome.scripting.executeScript({target,func:tgxPage,args:[ref.url,stage]})
        .catch(()=>[])
      check(signal)
      if (state.taken) throw stop('TGX.one 页面已由你接管')
      const data=reply?.result
      if (!data || !reply.documentId || (doc && reply.documentId!==doc)) throw Error('无法核对 TGX.one 返回页面，已停止解析')
      doc=reply.documentId
      if (data.state==='restricted') throw Error('TGX.one 暂时无法访问或需要验证，可在获取设置中切回本机解析')
      if (data.state==='mismatch') throw Error('TGX.one 返回的内容与请求不一致，已停止解析')
      if (data.state==='error') throw Error('TGX.one 未找到可用内容，请检查公开链接或切回本机解析')
      if (data.state==='entered') {stage='submit';progress('正在通过 TGX.one 查询 X 帖子');continue}
      if (data.state==='submitted') {stage='result';continue}
      if (data.state!=='ready') {last='';continue}
      const snapshot=JSON.stringify(data)
      if (last!==snapshot) {last=snapshot;since=Date.now();continue}
      if (Date.now()-since>=1050) return parseTgxResult(ref,data)
    }
    throw Error('TGX.one 未在限定时间内返回可核对的结果，可重试或切回本机解析')
  } finally {await closeIfOwned(tab.id,ref.id)}
}

// A short URL may resolve to one recognized post on the same platform.
// After that first redirect we pin its identity for the rest of the read.
export async function readSiteTab(site,ref,ctx) {
  const {signal,progress,windowId}=ctx
  const url=ref.openUrl||ref.url
  check(signal)
  if (!url.startsWith('https://') || site.normalize(url)?.id!==ref.id) throw Error('来源链接不匹配')
  const tab=await chrome.tabs.create({windowId,url,active:false})
  const record={id:ref.id,source:site.id,short:!!ref.short,expires:Date.now()+45000}
  const state={...record,taken:tab.active}
  temp.set(tab.id,state)
  try {
    await chrome.storage.session.set({[tag(tab.id)]:record})
    await chrome.alarms.create('source-cleanup-'+tab.id,{when:record.expires+1000})
    const start=Date.now()
    let last='',since=0,pinned=false
    progress('正在用当前浏览器读取'+site.name)
    while (Date.now()-start<20000) {
      await delay(350,signal)
      const current=await chrome.tabs.get(tab.id).catch(()=>null)
      if (!current || state.taken || current.active || current.pinned || current.highlighted) {
        taken(tab.id)
        throw stop('来源页面已关闭、跳转或由你接管')
      }
      if (current.pendingUrl || !current.url || current.url==='about:blank') continue
      if (!destination(current.url,state)) throw Error('来源已跳转，请核对登录状态和内容链接')
      const route=site.normalize(current.url)
      if (route.short) continue
      if (state.resolved && !pinned) {
        pinned=true
        await chrome.storage.session.set({[tag(tab.id)]:{...record,resolved:state.resolved}})
      }
      const [reply]=await chrome.scripting.executeScript({target:{tabId:tab.id,frameIds:[0]},func:readPage,
        args:[site.id,{...route,href:current.url},ctx.redditComments===true]}).catch(()=>[])
      check(signal)
      if (state.taken) throw stop('已离开来源页')
      const data=reply?.result
      if (data?.state==='restricted' || data?.state==='private') throw Error('页面受限、需要登录或为私有内容，请直接在原网页选择有权分享的资料')
      const identity=data?.identity && site.normalize(data.identity)
      if (data?.state==='mismatch' || (identity && !identity.short && ['xhs','douyin','youtube','reddit'].includes(site.id) && identity.id!==route.id)) {
        throw Error('来源内容编号与链接不一致，未读取其他帖子')
      }
      if (data?.state==='incomplete' && Date.now()-start>4200) break
      if (data?.state!=='ready') continue
      const fingerprint=JSON.stringify(data)
      if (fingerprint!==last) {last=fingerprint;since=Date.now();continue}
      const wait=data.warnings.length?3000:['xhs','douyin','wechat'].includes(site.id)?1550:900
      if (Date.now()-since<wait) continue
      return {...data,canonical:route.url}
    }
    throw Object.assign(Error('没有取得可核对的'+site.name+'正文。请检查登录状态，或从原网页右键暂存。'),{code:'page-incomplete'})
  } finally {await closeIfOwned(tab.id,ref.id)}
}

export async function fromTab(ref,signal,progress=()=>{},windowId) {
  check(signal)
  if (!samePost(ref.url,ref.id)) throw Error('无效的原帖地址')
  const tab=await chrome.tabs.create({windowId,url:ref.url,active:false})
  const state={id:ref.id,taken:tab.active}
  temp.set(tab.id,state)
  try {
    await chrome.storage.session.set({[tag(tab.id)]:{id:ref.id,expires:Date.now()+50000}})
    await chrome.alarms.create('source-cleanup-'+tab.id,{when:Date.now()+52000})
    let previous='',stable=0,translationClicked=false,stage=''
    const stages={
      loading:'等待原帖页面加载',matching:'正在核对主帖编号',empty:'等待主帖正文或媒体',
      ready:'正在核对原帖内容',original:'原帖已自动翻译，正在切回原文',
      navigation:'等待原帖页面响应',blocked:'暂时无法读取页面'
    }
    const report=current=>{
      if (stage!==current) {stage=current;progress(stages[current]||'正在核对原帖')}
    }
    const deadline=Date.now()+32000
    while(Date.now()<deadline) {
      await delay(400,signal)
      const current=await chrome.tabs.get(tab.id).catch(()=>null)
      if (current && !current.active && !current.pinned && /^https:\/\/x\.com\/(?:i\/flow\/login|login)\b/.test(current.pendingUrl||current.url)) {
        throw Error('当前浏览器需要登录 X 后才能读取原帖')
      }
      if (!current || state.taken || current.active || current.pinned) { taken(tab.id);throw stop('原帖页面已关闭或已由你接管') }
      if (current.pendingUrl) {report('navigation');continue}
      if (!samePost(current.url,ref.id)) throw Error('原帖需要登录、已跳转或无权查看')
      const target={tabId:tab.id,frameIds:[0]}
      const [reply]=await chrome.scripting.executeScript({target,func:readArticle,args:[ref.id,!translationClicked]}).catch(()=>[])
      check(signal)
      const data=reply?.result
      if (data?.state==='login') throw Error('当前浏览器需要登录 X 后才能读取原帖')
      if (data?.state==='restricted') throw Error('原帖被删除、受限或暂时无法显示')
      report(data?.state||'blocked')
      if (data?.state==='original') {translationClicked=true;continue}
      if (data?.state!=='ready') continue
      const snapshot=JSON.stringify([data.text,data.author,data.publishedAt,data.media.map(m=>[m.kind,m.url,m.poster,m.duration]),data.quotes,data.warnings])
      if (snapshot!==previous) { previous=snapshot; stable=Date.now(); continue }
      const videos=data.media.filter(a=>a.kind==='video')
      if (Date.now()-stable<(data.missingPhoto?1400:videos.length?1650:1000)) continue
      const photos=data.media.filter(m=>m.kind==='image' && m.number && (!validateMedia(m.url,'image') || !m.alt))
      if (photos.length) progress('正在核对 '+photos.length+' 张图片的原始文件')
      for (const m of photos) {
        check(signal)
        if (state.taken) throw stop('原帖已由你接管')
        const [r]=await chrome.scripting.executeScript({target:{tabId:tab.id,documentIds:[reply.documentId]},
          world:'MAIN',func:renderedPhoto,args:[ref.id,m.number]}).catch(()=>[])
        if (validateMedia(r?.result?.url,'image')) {
          m.url=r.result.url
          if (typeof r.result.alt==='string' && r.result.alt) m.alt=r.result.alt.slice(0,2000)
        }
      }
      if (!import.meta.store) for (const [i,m] of videos.entries()) {
        check(signal)
        if (state.taken) throw stop('原帖已由你接管')
        if (m.urls.length) continue
        const [v]=await chrome.scripting.executeScript({target:{tabId:tab.id,documentIds:[reply.documentId]},
          world:'MAIN',func:playerSources,args:[ref.id,m.poster,i]}).catch(()=>[])
        if (Array.isArray(v?.result)) m.urls=v.result.filter(url=>typeof url==='string').slice(0,6)
      }
      return data
    }
    throw Object.assign(Error('原帖读取超时（'+(stages[stage]||'等待页面')+'），请打开原帖核对'),{code:'page-timeout'})
  } finally { await closeIfOwned(tab.id,ref.id) }
}
