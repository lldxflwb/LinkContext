import {getSettings,active,sources,targets,effective} from '../shared/registry.js'
import {uuid,isId,limits,stop,check,failure} from '../shared/util.js'
import {xSource} from '../sources/x.js'
import {load,cleanup,purgeExpired,purgeAll,count,receipt,isLive} from './vault.js'
import {closeStaleTabs,trackSourceTabs} from './source-tab.js'

const extractors=new Map([xSource].map(adapter=>[adapter.id,adapter]))
const jobs=new Map()
const committed=new Set()
const boot=uuid()
const options=chrome.runtime.getURL('options/index.html')
trackSourceTabs()

chrome.action.onClicked.addListener(()=>chrome.runtime.openOptionsPage())
chrome.runtime.onStartup.addListener(()=>purgeAll())
chrome.runtime.onInstalled.addListener(()=>purgeAll())
chrome.alarms.onAlarm.addListener(async alarm=>{
  if (alarm.name.startsWith('source-cleanup-')) await closeStaleTabs()
  if (alarm.name==='linkcontext-expire') {
    await purgeExpired()
    if (!jobs.size && !(await count())) {
      await chrome.alarms.clear('linkcontext-expire')
      if (!import.meta.store && !jobs.size && await chrome.offscreen.hasDocument()) await chrome.offscreen.closeDocument().catch(()=>{})
    }
  }
})

function identity(sender) {
  if (sender.id!==chrome.runtime.id || sender.frameId!==0 || !sender.documentId || !Number.isInteger(sender.tab?.id)) throw Error('页面身份不符')
  const url=new URL(sender.url)
  const target=targets.find(t=>t.match(url))
  const admin=sender.url.split(/[?#]/)[0]===options
  if (!admin && (!target || sender.origin!==url.origin)) throw Error('仅允许已注册平台或本扩展管理页')
  return {tab:sender.tab.id,windowId:sender.tab.windowId,owner:sender.documentId,admin,target}
}
function checkTarget(ctx,prefs) {
  if (!ctx.admin && !active(prefs,ctx.target.id)) throw Error('当前附加规则已停用')
}
function sourceFor(id) {
  const src=sources.find(s=>s.id===id)
  if (!src) throw Error('未注册的获取规则')
  return src
}
const allowed=src=>chrome.permissions.contains({origins:src.origins})
const jobKey=(c,job)=>c.tab+'-'+c.owner+'-'+job
function tell(c,msg) {
  const obj={channel:'linkcontext-event',...msg}
  const response=c.admin?chrome.runtime.sendMessage({...obj,owner:c.owner}):
    chrome.tabs.sendMessage(c.tab,obj,{documentId:c.owner})
  response.catch(()=>{})
}
async function read(m,c) {
  if (!isId(m.job)) throw Error('读取任务编号不符')
  const src=sourceFor(m.source)
  const ref=src.normalize(m.url)
  if (!ref || ref.url!==m.url || !src.match(m.url)) throw Error('来源链接无效')
  const key=jobKey(c,m.job)
  if (jobs.has(key) || jobs.size>=12 || [...jobs.values()].filter(e=>e.owner===c.owner).length>=limits.maxLinks) throw Error('读取任务过多，请稍后重试')
  const ctrl=new AbortController()
  const signal=AbortSignal.any([ctrl.signal,AbortSignal.timeout(145000)])
  const ctx={...c,job:m.job,ctrl,signal,source:m.source,
    progress:message=>tell(c,{type:'progress',job:m.job,message})}
  jobs.set(key,ctx)
  try {
    const prefs=await getSettings()
    checkTarget(c,prefs)
    if (!active(prefs,src.id)) throw Error('获取规则已停用')
    if (!await allowed(src)) return {permission:true}
    check(signal)
    if (!await chrome.alarms.get('linkcontext-expire')) await chrome.alarms.create('linkcontext-expire',{periodInMinutes:1})
    const item=await extractors.get(src.id).extract(ref.url,signal,ctx)
    check(signal)
    if (item.id!==ref.id || item.url!==ref.url) throw Error('来源编号不一致')
    await receipt(ctx)
    check(signal)
    return {item}
  } catch(e) {
    await cleanup('job',m.job,c.owner)
    throw signal.reason || e
  } finally { jobs.delete(key) }
}
async function part(m,c) {
  if (!isId(m.job) || !isId(m.ref) || !Number.isSafeInteger(m.offset) || m.offset<0 || m.offset%limits.part!==0) throw Error('分块参数不正确')
  const blob=await load(m.ref,{...c,job:m.job})
  if (m.offset>=blob.size) throw Error('临时文件偏移错误')
  const bytes=new Uint8Array(await blob.slice(m.offset,m.offset+limits.part).arrayBuffer())
  let binary=''
  for (let n=0;n<bytes.length;n+=8192) binary+=String.fromCharCode(...bytes.subarray(n,n+8192))
  return btoa(binary)
}

async function cancel(m,c) {
  if (!isId(m.job)) throw Error('任务编号不正确')
  const activeJob=jobs.get(jobKey(c,m.job))
  activeJob?.ctrl.abort(stop())
  await cleanup('job',m.job,c.owner)
}
async function preflight(m,c) {
  if (c.admin || !isId(m.action) || !Array.isArray(m.jobs) || m.jobs.length===0 || m.jobs.length>limits.maxLinks) throw Error('操作来源无效')
  const prefs=await getSettings()
  const tab=await chrome.tabs.get(c.tab)
  checkTarget(c,prefs)
  if (!tab.active || tab.discarded || !c.target.match(new URL(tab.url))) throw Error('已离开当前标签页')
  if (m.auto && effective(prefs,c.target.id).mode!=='auto') throw Error('已切换到确认模式')
  if (m.preference!==effective(prefs,c.target.id).presentation || m.fallbackInline!==prefs.fallbackInline) throw Error('资料附加形式已更改，请重新核对')
  if (m.boot && m.boot!==boot) throw Error('后台已中断。请核对草稿后重试，不会自动重新上传。')
  for (const j of m.jobs) {
    if (!isId(j.id) || !await isLive(j,c)) throw Error('资料已过期或不属于此页面，请重新读取')
    if (!active(prefs,j.source) || !await allowed(sourceFor(j.source))) throw Error('获取规则已停用或授权已撤销')
  }
  if (m.commit) {
    if (m.boot!==boot || committed.has(m.action)) throw Error('发送操作已失效或重复，请核对对话')
    committed.add(m.action)
  }
  return {boot,action:m.action}
}
async function probe(m,c) {
  if (!c.admin) throw Error('仅能从管理页检查')
  const target=targets.find(t=>t.id===m.id)
  if (!target) throw Error('附加规则不存在')
  const tabs=await chrome.tabs.query({url:target.origins})
  let result
  for (const tab of tabs.sort((a,b)=>b.lastAccessed-a.lastAccessed)) {
    try {
      const answer=await chrome.tabs.sendMessage(tab.id,{channel:'linkcontext-event',type:'probe'},{frameId:0})
      if (answer?.id===target.id) {
        result=answer
        if (result.found) return result
      }
    } catch { /* Only already-loaded content scripts may answer. */ }
  }
  if (result) return result
  throw Error(tabs.length?'请刷新对应平台页面，待输入框出现后再检查。':'请先在此浏览器中打开 '+target.name+' 的提问页面。')
}
async function handle(m,c) {
  switch (m.type) {
    case 'read': return read(m,c)
    case 'cancel': return cancel(m,c)
    case 'part': return part(m,c)
    case 'preflight': return preflight(m,c)
    case 'probe': return probe(m,c)
    case 'authorize': {
      const src=sourceFor(m.source)
      try { return await chrome.permissions.request({origins:src.origins}) }
      catch { await chrome.tabs.create({url:options+'#get'}); return false }
    }
    case 'options': return chrome.tabs.create({url:options+'#attach'}).then(()=>true)
    default: throw Error('不支持的请求')
  }
}
chrome.runtime.onMessage.addListener((m,sender,respond)=>{
  if (m?.channel!=='linkcontext') return
  try {
    const ctx=identity(sender)
    handle(m,ctx).then(value=>respond({ok:true,value}),e=>respond({ok:false,error:failure(e)}))
    return true
  } catch(e) { respond({ok:false,error:failure(e)}) }
})
chrome.tabs.onRemoved.addListener(tab=>{
  for (const job of jobs.values()) if (job.tab===tab) job.ctrl.abort(stop())
  cleanup('tab',tab).catch(()=>{})
})
chrome.storage.onChanged.addListener((changes,area)=>{
  if (area!=='local' || !changes.settings) return
  const prefs=changes.settings.newValue
  for (const job of jobs.values()) {
    if (!active(prefs,job.source) || (!job.admin && !active(prefs,job.target.id))) job.ctrl.abort(stop('规则已停用'))
  }
})
chrome.permissions.onRemoved.addListener(()=>{
  for (const job of jobs.values()) job.ctrl.abort(stop('站点权限已移除'))
  purgeAll()
  notifyPermissions('revoked')
})
chrome.permissions.onAdded.addListener(()=>notifyPermissions('permission'))

async function notifyPermissions(type) {
  const tabs=await chrome.tabs.query({url:targets.flatMap(t=>t.origins)})
  for (const tab of tabs) {
    chrome.tabs.sendMessage(tab.id,{channel:'linkcontext-event',type},{frameId:0}).catch(()=>{})
  }
}
