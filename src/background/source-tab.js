import {check,delay,stop} from '../shared/util.js'
import {normalizeX} from '../sources/x-rule.js'
import {validateMedia} from './network.js'
import {readArticle,playerSources,renderedPhoto} from '../sources/x-dom.js'

const temp=new Map()
const tag=id=>'source-'+id
function samePost(url,id) {
  return url?.startsWith('https://x.com/') && normalizeX(url)?.id===id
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
    if (state && ((change.url && !samePost(change.url,state.id)) || change.pinned===true)) taken(id)
  })
  chrome.tabs.onRemoved.addListener(id=>taken(id))
}

async function closeIfOwned(tabId,id) {
  try {
    const tab=await chrome.tabs.get(tabId)
    const record=(await chrome.storage.session.get(tag(tabId)))[tag(tabId)]
    if (!record || record.id!==id || tab.active || tab.pinned || tab.highlighted || temp.get(tabId)?.taken) return
    if (!samePost(tab.pendingUrl||tab.url,id)) return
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
