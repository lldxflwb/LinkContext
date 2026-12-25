import {sources,targets,preferences,getSettings,effective} from '../shared/registry.js'
import {el,row,btn,icon,external,select,ruleIcons} from '../shared/view.js'
import {rpc,failure,uuid,size,limits} from '../shared/util.js'
import {download,downloadAlbum} from '../shared/parts.js'
import {filename,forms,albumPlan} from '../shared/plan.js'
import {sharedLink} from '../shared/links.js'
import {sourceOrigins,tgxOrigins} from '../sources/x-rule.js'
import {durationLabel} from '../shared/video-note.js'

const body=document.querySelector('#body')
const saved=document.querySelector('#saved')
const savedWrap=saved.closest('.savedWrap')
const getTab=document.querySelector('#nav-get'),attachTab=document.querySelector('#nav-attach')
const shelfTab=document.querySelector('#nav-shelf')
shelfTab.prepend(icon('document',15))
getTab.prepend(icon('link',15))
attachTab.prepend(icon('attach',15))
document.querySelector('#privacy').append(icon('shield',15))
document.querySelector('#version').textContent=(import.meta.store?'图文版':'完整版')+' · v'+chrome.runtime.getManifest().version
document.querySelector('#edition-summary').textContent=import.meta.store?
  '从链接或右键暂存中选取资料。视频仅附静态封面和提示。':
  '从链接和右键暂存中选取资料。X 支持视频，其他来源只附封面和提示。'
document.querySelector('#edition-privacy').textContent=import.meta.store?
  '图文版只请求图片和页面已有的静态封面，读取可用的时长。扩展不请求视频流。X 网页自身可能预加载媒体。主帖超时才尝试 X 的公开摘要。':
  '完整版会请求图片和可用的 MP4，在本机生成取帧拼图。主帖超时才尝试 X 的公开摘要。'

let prefs,saveTimer
const sessions=new Map(), inputValues=new Map()
const expanded=new Set()
let currentCheck
function checkRequest() {
  const params=new URLSearchParams(location.hash.split('?')[1]||'')
  const target=targets.find(t=>t.id===params.get('site'))
  if (target && /^\d{1,10}$/.test(params.get('tab')||'')) return {id:target.id,tabId:Number(params.get('tab'))}
}
function optionalCard(card,rule,granted) {
  card.dataset.rule=rule.id
  if (!rule.hosts && !rule.optional) return card
  const top=card.querySelector('.ruleHead')
  const rest=row('optionalBody',...[...card.children].filter(n=>n!==top))
  const change=()=>{
    const visible=expanded.has(rule.id)
    rest.hidden=!visible
    more.setAttribute('aria-expanded',String(visible))
    more.textContent=visible?'收起':granted?'设置':'授权与设置'
  }
  const more=btn('',()=>{
    if (expanded.has(rule.id)) expanded.delete(rule.id)
    else expanded.add(rule.id)
    change()
  },'link ruleMore')
  more.setAttribute('aria-label',rule.name+' 授权与设置')
  top.querySelector('.ruleRight').append(more)
  card.append(rest)
  change()
  return card
}
let drawing=0
const sub=t=>el('p','sub',t)
const warning=t=>{
  const node=el('p','warn')
  node.append(icon('warn',14),el('span','',t))
  return node
}
const info=t=>el('span','mini',t)
const modes=[['inherit','跟随全局'],['ask','仅提示是否附加'],['confirm','先读取，确认后附加'],['auto','发送时自动附加']]
const timings=[['send','按发送键时'],['paste','粘贴链接后 · 倒计时 3 秒']]
const presentations=[['markdown','Markdown 附件'],['inline','直接追加正文']]
const tierDefs=[
  ['ask','01 手动','ask','仅提示是否附加','点击后读取并加入草稿','只在输入框旁提示。忽略提示就能照常发送。'],
  ['confirm','02 核对','eye','先读取，确认后附加','自动读取，保留预览',import.meta.store?'可选择图片和静态封面，再决定加入草稿或发送。':'可选图或切换视频形式，再决定加入草稿或发送。'],
  ['auto','03 自动','bolt','发送时自动附加','无需再次确认','默认按发送键时读取并附加。资料不全时暂停。']
]

async function save() {
  prefs=preferences(prefs)
  await chrome.storage.local.set({settings:prefs})
  saved.textContent='已保存在本机'
  savedWrap?.classList.add('is-saved')
  clearTimeout(saveTimer)
  saveTimer=setTimeout(()=>{
    saved.textContent='偏好仅保存在本机'
    savedWrap?.classList.remove('is-saved')
  },2400)
  render()
}
function clearTest(state) {
  clearTimeout(state.expiry)
  state.exporting?.abort()
  state.exporting=null
  if (state.job) rpc('cancel',{job:state.job}).catch(()=>{})
  state.job=null
  state.reading=false
  state.button.textContent=state.label
  state.result.replaceChildren()
}
function clearTests() {
  for (const state of sessions.values()) clearTest(state)
  sessions.clear()
}
function ruleLogo(r) {
  const box=el('span','logo '+r.id)
  if (ruleIcons[r.id]) box.append(icon(ruleIcons[r.id],19))
  else box.textContent=r.name[0]
  return box
}
function header(r,extra,granted) {
  const enabled=prefs.enabled[r.id]
  const toggle=btn('',async()=>{
    prefs.enabled[r.id]=!enabled
    await save()
    if (enabled && sources.includes(r)) {
      const needed=sources.filter(s=>prefs.enabled[s.id]).flatMap(s=>s.origins)
      const origins=r.origins.filter(o=>!needed.includes(o))
      if (origins.length) await chrome.permissions.remove({origins})
      render()
    }
  },'switch')
  toggle.setAttribute('role','switch')
  toggle.setAttribute('aria-label',r.name+' 规则')
  toggle.setAttribute('aria-checked',String(enabled))
  const text=row('info',el('h3','',r.name),el('p','scope',r.scope))
  const status=enabled && !granted?null:el('span','chip'+(enabled?'':' off'),enabled?'已启用':'已停用')
  return row('ruleHead',row('ruleIdentity',ruleLogo(r),text),row('ruleRight',extra,status,toggle))
}
function details(r,origins=r.origins) {
  const box=el('details','ruleDetails')
  box.append(el('summary','',r.id==='x'?'查看站点权限与用途':'查看'+r.name+'站点权限与用途'))
  const meta=row('ruleMeta',
    el('span','metaItem','版本 v'+r.version),
    el('span','metaItem','优先级 '+r.priority),
    el('span','metaItem','匹配范围 '+r.scope)
  )
  const table=el('table')
  const purpose=sources.includes(r)?'读取匹配的来源资料':'匹配当前页面的提问框和附件控件'
  for (const origin of origins) {
    const tr=el('tr')
    const host=new URL(origin).hostname
    tr.append(el('td','',host),el('td','',r.purposes?.[host]||purpose))
    table.append(tr)
  }
  box.append(meta,table)
  return box
}
function resolverPicker(r,enabled) {
  const remote=prefs.xResolver==='tgx'
  const section=row('resolver')
  const copy=row('formatCopy',el('strong','fieldTitle','X 解析方式'),sub(remote?
    '将公开帖子网址交给 TGX.one 解析，图片从 X 的媒体服务器获取。':
    '用当前 Chrome 打开原帖。直接读取 X 的图片和封面也属于本机解析。'))
  const details=row('resolverDetails')
  details.hidden=true
  const choice=row('formatChoice')
  choice.setAttribute('role','group')
  choice.setAttribute('aria-label','X 解析方式')
  const home=btn('本机解析',async()=>{
    details.hidden=true
    cloud.setAttribute('aria-expanded','false')
    if (!remote) return
    prefs.xResolver='local'
    await save()
    await chrome.permissions.remove({origins:tgxOrigins})
  },'formatOption')
  const cloud=btn('外部服务',()=>{
    details.hidden=!details.hidden
    cloud.setAttribute('aria-expanded',String(!details.hidden))
  },'formatOption')
  home.prepend(icon('display',15))
  cloud.prepend(icon('link',15))
  home.setAttribute('aria-pressed',String(!remote))
  cloud.setAttribute('aria-pressed',String(remote))
  cloud.setAttribute('aria-expanded','false')
  cloud.setAttribute('aria-controls','tgx-details')
  cloud.disabled=!enabled
  choice.append(home,cloud)
  details.id='tgx-details'
  const notice=el('p','sub','每次读取 X 帖子时，TGX.one 会收到去掉分享参数的帖子网址。先读后确认和自动模式也会按设定时机访问该服务。请只使用公开链接。')
  const privacy=el('p','sub','提问、附件和 X 登录信息不会转交给 TGX.one。小红书、抖音等其他来源仍在本机解析。')
  if (!import.meta.store) privacy.append(' 视频由 media.tgx.one 提供。')
  const actions=row('resolverActions',external('https://tgx.one/privacy-policy','隐私政策'),external('https://tgx.one/terms-of-service','服务条款'))
  const status=el('p','sub')
  status.setAttribute('role','status')
  if (!remote) {
    const confirm=btn('同意并启用 TGX.one',async()=>{
      confirm.disabled=true
      try {
        const ok=await chrome.permissions.request({origins:sourceOrigins(r,{xResolver:'tgx'})})
        if (!ok) {status.textContent='未授权，仍使用本机解析。';return}
        if (!section.isConnected || details.hidden || !prefs.enabled.x) return
        prefs.xResolver='tgx'
        await save()
      } catch {
        status.textContent='没有启用外部服务，请检查站点权限。'
      } finally {confirm.disabled=false}
    },'primary')
    actions.append(row('resolverButtons',btn('取消',()=>{
      details.hidden=true
      cloud.setAttribute('aria-expanded','false')
      cloud.focus()
    },'subtleBtn'),confirm))
  }
  details.append(el('strong','fieldTitle','发送给 TGX.one 的内容'),notice,privacy,actions,status)
  section.append(row('formatTop',copy,choice),details)
  return section
}
async function sourceCard(r) {
  const origins=sourceOrigins(r,prefs)
  const granted=await chrome.permissions.contains({origins})
  const remote=r.id==='x' && prefs.xResolver==='tgx'
  const enabled=prefs.enabled[r.id]
  const grant=btn(granted?'移除授权':'授权读取',async()=>{
    if (granted) await chrome.permissions.remove({origins:r.origins})
    else await chrome.permissions.request({origins})
    render()
  },granted?'subtleBtn':'primary')
  grant.disabled=!enabled && !granted
  const authPill=el('span','authPill'+(granted?' ok':''),granted?'已授权':'待授权')
  const note=remote?'仅使用 TGX.one 解析 X 链接。服务不可用时暂停。':
    granted?(r.description||'已允许读取此来源'):'授权后可通过当前浏览器读取此来源'
  const card=row('ruleCard'+(enabled?'':' is-off'),header(r,authPill,granted))
  if (r.id==='x') card.append(resolverPicker(r,enabled))
  card.append(row('permStrip',el('span','sub',note),grant))
  const field=el('input')
  const result=el('div','result')
  const state={id:r.id,xResolver:prefs.xResolver,result,job:null,reading:false,label:granted?'读取并预览':'授权并读取'}
  field.type='text'
  field.placeholder=r.placeholder||'粘贴链接'
  field.setAttribute('aria-label',r.inputLabel||'测试 '+r.name+' 链接')
  field.value=inputValues.get(r.id)||''
  const changed=()=>{clearTest(state);inputValues.set(r.id,field.value)}
  field.addEventListener('input',changed)
  const startTest=async()=>{
    if (state.reading) {clearTest(state);result.replaceChildren(sub('已取消读取。'));return}
    const ref=sharedLink(field.value.trim(),r)
    if (!ref) {result.replaceChildren(warning('请粘贴一条完整的来源链接或分享文案'+(r.sampleUrl?'，例如 '+r.sampleUrl:'')));return}
    if (!granted) {
      const ok=await chrome.permissions.request({origins})
      if (!ok) {result.replaceChildren(warning('未授权，未访问来源。'));return}
      if (sessions.get(r.id)!==state || sharedLink(field.value.trim(),r)?.url!==ref.url) return
      await render()
      const current=sessions.get(r.id)
      if (current) return readTest(ref,current)
      return
    }
    await readTest(ref,state)
  }
  const check=state.button=btn(state.label,startTest,'primary')
  check.disabled=!enabled
  field.disabled=!enabled
  field.addEventListener('keydown',e=>{if(e.isTrusted && e.key==='Enter' && !e.isComposing && !check.disabled) startTest()})
  const fill=r.sampleUrl && enabled && btn('填入示例',()=>{field.value=r.sampleUrl;changed();field.focus()},'link')
  result.setAttribute('role','status')
  if (r.id==='reddit') {
    const opt=el('input')
    opt.type='checkbox'
    opt.checked=prefs.redditComments
    opt.addEventListener('change',()=>{prefs.redditComments=opt.checked;save()})
    const group=el('label','commentOpt')
    group.append(opt,el('span','','附上页面当前排序中前 3 条可见评论（含作者）'))
    card.append(group)
  }
  card.append(
    row('test',row('testHead',el('h4','',r.id==='x'?'测试获取规则':'测试'+r.name),fill),row('line',field,check),result),
    row('ruleFoot',details(r,origins))
  )
  return {card:optionalCard(card,r,granted),state}
}
async function readTest(ref,state) {
  clearTest(state)
  const {button,result}=state
  const id=state.job=uuid()
  state.reading=true
  button.textContent='取消读取'
  result.replaceChildren(sub('正在读取…'))
  try {
    const {item,permission}=await rpc('read',{job:id,source:ref.source,url:ref.url,openUrl:ref.openUrl,xResolver:state.xResolver})
    if (state.job!==id) return
    if (permission) throw Error('请先授权再读取')
    const images=item.assets.filter(a=>a.kind==='image')
    const readCount=images.filter(a=>a.variants.length).length
    const counts=images.length||item.expectedImages?'图片已读取 '+readCount+' / '+Math.max(item.expectedImages||0,images.length):''
    const photoOnly=images.length>0 && images.length===item.assets.length
    const photoBytes=images.reduce((sum,a)=>sum+(a.variants[0]?.bytes||0),0)
    const metaInfo=[item.resolver==='tgx'?'TGX.one 解析':'',item.publishedAt,
      !photoOnly && item.assets.length+' 项媒体',counts,photoOnly && photoBytes>0 && size(photoBytes),
      (!photoOnly || item.quotes.length) && item.quotes.length+' 条引用']
    result.replaceChildren(
      row('resultHead',el('h3','',item.author || '读取完成'),external(item.canonical||item.url,'原文')),
      sub(metaInfo.filter(Boolean).join(' · ')),
      el('p','resultText',[item.title,item.text].filter(Boolean).join('\n')||'（无正文）')
    )
    const archive=albumPlan(item,id)
    if (archive) {
      const status=el('span','mini','正文和 '+images.length+' 张图片 · 仅下载到本机')
      status.setAttribute('role','status')
      const saveAll=btn('下载图文 ZIP',async()=>{
        if (state.exporting) {state.exporting.abort();return}
        const task=state.exporting=new AbortController()
        saveAll.textContent='取消打包'
        try {
          await downloadAlbum(archive,task.signal,p=>{status.textContent='正在打包 '+Math.round(p*100)+'%'})
          status.textContent='已交给浏览器下载 · '+images.length+' 张图片和 context.md'
        } catch (e) {
          status.textContent=task.signal.aborted?'已取消打包':failure(e)
        } finally {
          if (state.exporting===task) state.exporting=null
          saveAll.textContent='下载图文 ZIP'
        }
      },'subtleBtn')
      result.append(row('albumExport',saveAll,status))
    }
    for (const quote of item.quotes) {
      const node=row('quoteBox',row('quoteHead',el('strong','',quote.author||'引用帖'),quote.url&&external(quote.url,'查看引用帖')),el('p','',quote.text))
      result.append(node)
    }
    if (item.assets.length) {
      const mediaGrid=row('mediaGrid')
      for (const [i,asset] of item.assets.entries()) {
        const group=row('file')
        if (asset.thumbnail?.startsWith('data:image/jpeg;base64,')) {
          const img=el('img')
          img.src=asset.thumbnail
          img.alt=asset.alt||'预览'
          group.append(img)
        }
        const meta=row('info',el('h4','','媒体 '+(i+1)))
        if (asset.width && asset.height) meta.append(sub(asset.width+' × '+asset.height+' 像素'))
        if ((import.meta.store || asset.posterOnly) && asset.kind==='video') {
          const time=durationLabel(asset.duration)
          const label=asset.variants.length?'可附静态封面':asset.posterUnavailable?'封面读取失败，仅附提示':'没有可用封面，仅附提示'
          meta.append(sub('含视频'+(time?' · '+time:'')+' · '+label+(import.meta.store?'。图文版无法附加视频。':'。此来源不附加视频。')))
        }
        if (asset.alt) {
          const alt=el('details','probeDetails')
          alt.append(el('summary','','图片说明'),el('p','resultText',asset.alt))
          meta.append(alt)
        }
        for (const v of asset.variants) {
          const file={...v,job:id,name:filename(item,i,v,1)}
          const saveButton=btn('下载',()=>download(file).catch(e=>result.append(warning(failure(e)))),'link')
          saveButton.prepend(icon('download',13))
          const bytes=v.format==='original' && asset.width?el('span','mini fileSize',size(v.bytes)):info(forms[v.format]+' · '+size(v.bytes))
          meta.append(row('variantRow',bytes,saveButton))
        }
        if (asset.problem) meta.append(warning(asset.problem))
        group.append(meta)
        mediaGrid.append(group)
      }
      result.append(mediaGrid)
    }
    for (const t of item.warnings) result.append(warning(t))
    if (!item.warnings.length && !item.assets.some(a=>a.problem)) result.append(el('p','note',
      item.assets.some(a=>a.kind==='video' && (import.meta.store || a.posterOnly))?'附加时会提示 AI 仅根据已提供的文字和图片回答。':'已完成读取，未检测到缺失项。'))
    result.append(row('resultFoot',btn('清除测试资料',()=>clearTest(state),'link')))
    state.expiry=setTimeout(()=>{
      if (state.job!==id) return
      clearTest(state)
      result.append(sub('临时资料已清理，请重新读取。'))
    },limits.ttl-10000)
  } catch(e) {
    if (state.job===id) result.replaceChildren(warning(failure(e)),row('resultFoot',external(ref.url,'打开来源')))
  } finally {
    if (state.job===id) {state.reading=false;button.textContent=state.label}
  }
}
function presentationSettings() {
  const group=row('formatChoice')
  group.setAttribute('role','radiogroup')
  group.setAttribute('aria-label','资料附加形式')
  for (const [value,name] of presentations) {
    const option=el('label','formatOption')
    const radio=el('input')
    radio.type='radio'
    radio.name='presentation'
    radio.value=value
    radio.checked=prefs.presentation===value
    radio.addEventListener('change',()=>{prefs.presentation=value;save()})
    option.append(radio,icon(value==='markdown'?'document':'text',15),el('span','',name))
    group.append(option)
  }
  const explanation=prefs.presentation==='markdown'?
    '多条链接合并为一个 context.md，保留你的原提问。':
    '在原提问后追加引用正文和附件清单。'
  const toggle=el('label','fallbackOption')
  const fallback=el('input')
  fallback.type='checkbox'
  fallback.checked=prefs.fallbackInline
  fallback.setAttribute('aria-label','页面不支持文件时，直接追加正文')
  fallback.addEventListener('change',()=>{prefs.fallbackInline=fallback.checked;save()})
  const note=prefs.fallbackInline?'保留页面能接收的媒体，缺失项写入正文。上传失败仍会暂停。':'缺少文件入口时暂停，等你选择附加形式。'
  toggle.append(fallback,row('fallbackText',el('span','','页面不支持文件时，直接追加正文'),info(note)))
  return row('formatSettings',row('formatTop',row('formatCopy',el('h3','','资料附加形式'),sub(explanation+(import.meta.store?'图片和静态封面单独附加。':'图片和视频单独附加。'))),group),toggle)
}
function sendSettings() {
  const list=row('tierList')
  for (const [value,tag,glyph,title,flow,explain] of tierDefs) {
    const field=el('input')
    field.type='radio'
    field.name='mode'
    field.value=value
    field.checked=prefs.global===value
    field.addEventListener('change',()=>{prefs.global=value;save()})
    const badge=el('span','tierTag')
    badge.append(icon(glyph,13),el('span','',tag))
    const head=row('tierHead',row('tierTitle',badge,el('span','tierName',title)),el('span','tierFlow',flow))
    const choice=el('label','tier')
    choice.dataset.tier=value
    choice.append(field,row('tierBody',head,el('p','tierDesc',explain)))
    list.append(choice)
  }
  const wrap=row('sheetPanel',row('panelHead',el('h3','','全局附加方式'),el('span','mini','可为每个平台单独设置')),list)
  const timing=select('自动模式触发时机',timings,prefs.trigger,v=>{prefs.trigger=v;save()})
  if (prefs.global==='auto' || targets.some(t=>prefs.overrides[t.id].mode==='auto')) {
    wrap.append(row('timingRow',el('span','fieldTitle','自动模式触发时机'),timing))
  }
  const paste=targets.some(t=>{const e=effective(prefs,t.id);return prefs.enabled[t.id] && e.mode==='auto' && e.trigger==='paste'})
  if (paste) wrap.append(row('panelWarn',warning('已开启粘贴后自动发送。主动粘贴支持的链接后，草稿稳定且资料齐全时开始 3 秒倒计时。继续编辑即可取消。')))
  wrap.append(presentationSettings())
  return wrap
}
async function platformCard(t) {
  const tabId=currentCheck?.id===t.id?currentCheck.tabId:undefined
  const single=Number.isInteger(tabId)
  const enabled=prefs.enabled[t.id]
  const granted=!t.optional || await chrome.permissions.contains({origins:t.origins})
  const pref=prefs.overrides[t.id]
  const mode=effective(prefs,t.id)
  const statePill=el('span','state',granted?'当前 · '+mode.label:'待授权')
  if (granted) statePill.dataset.tier=mode.mode
  const card=row('ruleCard'+(enabled?'':' is-off'),header(t,statePill,granted))
  if (t.optional) {
    const description=el('span','sub',granted?'已授权。首次启用后，请刷新已打开的对话页面。':
      single?'授权后刷新此平台的提问页即可使用。':'授权后刷新此平台即可使用。也可先在提问页点击扩展图标，进行一次只读检测。')
    const grant=btn(granted?'移除授权':'授权此平台',async()=>{
      try {
        const op=granted?'remove':'request'
        const ok=await chrome.permissions[op]({origins:t.origins})
        if (!ok) {description.textContent='权限未更改。';return}
        await rpc('refreshTargets')
        render()
      } catch(e) {description.textContent=failure(e)}
    },granted?'subtleBtn':'primary')
    grant.disabled=!enabled && !granted
    card.append(row('permStrip',description,grant))
  }
  const config=row('configGroup')
  const custom=el('label','actionLabel')
  custom.append(el('span','fieldTitle','发送方式'),select(t.name+' 发送方式',modes,pref.mode,v=>{pref.mode=v;save()}))
  config.append(custom)
  const format=el('label','actionLabel')
  const formats=[['inherit','跟随全局'],...presentations]
  if (['chatgpt','gemini'].includes(t.id)) formats.push(['zip','ZIP 压缩包'])
  format.append(el('span','fieldTitle','资料形式'),select(t.name+' 资料形式',formats,pref.presentation,v=>{pref.presentation=v;save()}))
  config.append(format)
  if (mode.mode==='auto') {
    const when=el('label','actionLabel')
    when.append(el('span','fieldTitle','触发时机'),select(t.name+' 触发时机',[['inherit','跟随全局'],...timings],pref.trigger,v=>{pref.trigger=v;save()}))
    config.append(when)
  }
  const open=external(t.home||t.origins[0].slice(0,-1),'打开 '+t.name)
  const out=el('div','result')
  out.setAttribute('role','status')
  const check=btn(single?'仅检测此页':'测试附加规则',async()=>{
    check.disabled=true
    out.replaceChildren(sub('正在检查已打开的页面…'))
    try {
      const data=await rpc('probe',{id:t.id,tabId})
      if (!data.found) {
        out.replaceChildren(warning('没有找到可见的提问框。识别到 '+data.roots+' 个输入区域，请打开对话后重试。'))
        if (data.structure?.length) out.append(el('p','probeRaw',data.structure.join('\n')))
        return
      }
      const rows=[data.editor+' · '+data.scope+' · 已找到提问框',
        '检测到 '+data.inputs+' 个文件入口。样例方案为'+[...(data.presentation==='inline'?['直接追加正文']:[]),...data.formats].join('、')+'。',
        ...(data.caps?.zip?[data.caps.types.includes('application/zip')?'文件入口允许选择 ZIP。能否解压取决于当前对话。':'当前文件入口未开放 ZIP。']:[]),
        ...(data.notice?[data.notice]:[]),
        data.button?'已定位发送控件（'+data.button+'）':'当前没有可用的发送按钮。空草稿时部分平台会隐藏它。']
      out.replaceChildren(el('p','resultText',rows.join('\n')))
      for (const item of data.issues) out.append(warning(item))
      const d=el('details','probeDetails')
      d.append(el('summary','','查看控件检查结果'),el('p','probeRaw',[...data.fields,...data.buttons].join('\n')||'暂无可见控件'))
      out.append(d)
    } catch(e) {out.replaceChildren(warning(failure(e)))}
    finally {check.disabled=false}
  },'subtleBtn')
  check.prepend(icon('test',14))
  check.disabled=!single && (!enabled || !granted)
  if (formats.length>3) card.append(row('formatGuide',icon('document',14),info(t.id==='gemini'?
    '可选 ZIP · 最多 10 项（含文档）、100 MB，包内只放文档和图片。':
    '可选 ZIP · 资料和图片合为一个文件。当前对话需要具备解压与分析文件的能力。')))
  if (single) card.append(row('formatGuide',icon('shield',14),info('只读检测刚才的标签页，不查看提问内容，不会新增长期授权。')))
  card.append(
    row('ruleBody',config,row('actions',open,check)),
    out,
    row('ruleFoot',details(t),info('内置样例 · 不改草稿、不上传、不发送'))
  )
  return optionalCard(card,t,granted)
}
async function shelfPage() {
  const rows=await rpc('shelf')
  const list=row('shelfRows')
  const msg=el('p','sub')
  msg.setAttribute('role','status')
  const choose=el('input')
  choose.type='file'
  choose.hidden=true
  choose.accept='image/png,image/jpeg,image/webp,image/gif,image/avif'
  choose.setAttribute('aria-label','选择本地图片')
  const insert=btn('添加图片',()=>choose.click(),'subtleBtn')
  insert.disabled=rows.length>=8
  choose.addEventListener('change',async()=>{
    const file=choose.files[0]
    if (!file) return
    try {
      if (file.size>12*1024*1024) throw Error('图片不能超过 12 MiB')
      const reader=new FileReader()
      const image=await new Promise((resolve,reject)=>{
        reader.onload=()=>resolve(reader.result)
        reader.onerror=()=>reject(Error('无法读取图片'))
        reader.readAsDataURL(file)
      })
      await rpc('saveImage',{name:file.name,image})
      await render()
    } catch(e) {msg.textContent=failure(e)}
    choose.value=''
  })
  const clear=btn('清空暂存',async()=>{
    if (clear.textContent!=='确认清空') {
      clear.textContent='确认清空'
      setTimeout(()=>{clear.textContent='清空暂存'},3500)
      return
    }
    await rpc('removeShelf',{savedId:'all'})
  },'link')
  clear.disabled=!rows.length
  for (const r of rows) {
    const item=row('savedItem')
    const mark=el('span','savedMark')
    if (r.thumb?.startsWith('data:image/jpeg;base64,')) {
      const img=el('img')
      img.src=r.thumb
      img.alt=''
      mark.append(img)
    } else mark.append(icon(r.kind==='网页正文'?'document':'text',19))
    const by=[r.kind,r.url?new URL(r.url).hostname:'本机图片',r.bytes?size(r.bytes):'',Math.max(1,Math.ceil((r.expires-Date.now())/60000))+' 分钟后清理'].filter(Boolean)
    const details=row('savedCopy',el('h3','',r.title||r.kind),info(by.join(' · ')),r.excerpt && sub(r.excerpt))
    const remove=btn('移除',()=>rpc('removeShelf',{savedId:r.id}),'link')
    item.append(mark,details,remove)
    list.append(item)
  }
  if (!rows.length) list.append(row('shelfEmpty',icon('document',25),el('h3','','还没有暂存资料'),sub('在网页空白处、选中文字或图片上右键，选择 LinkContext 的暂存操作。')))
  return [
    row('sectionHead',el('h2','','本机暂存 · '+rows.length+' / 8'),info('每项保留 15 分钟')),
    row('ruleCard',row('shelfToolbar',sub('在任一已启用的 AI 提问框旁点「暂存」，按顺序勾选要附加的资料。'),insert,choose),list,
      row('ruleFoot',info('仅本次浏览器会话 · 不会自动加入对话'),clear)),msg]
}
async function render() {
  clearTests()
  const seq=++drawing
  const isAttach=location.hash.split('?')[0]==='#attach'
  const request=isAttach?checkRequest():null
  const focus=request && (request.id!==currentCheck?.id || request.tabId!==currentCheck?.tabId)
  currentCheck=request
  if (focus) expanded.add(request.id)
  const isShelf=location.hash==='#shelf'
  for (const [tab,on] of [[getTab,!isAttach && !isShelf],[shelfTab,isShelf],[attachTab,isAttach]]) {
    if (on) tab.setAttribute('aria-current','page')
    else tab.removeAttribute('aria-current')
  }
  if (isShelf) {
    const view=await shelfPage().catch(e=>[warning(failure(e))])
    if (seq===drawing) body.replaceChildren(...view)
  } else if (isAttach) {
    const cards=await Promise.all(targets.map(platformCard))
    if (seq!==drawing) return
    body.replaceChildren(
      sendSettings(),
      row('sectionHead',el('h2','','平台规则'),info(targets.length+' 个对话平台')),
      ...cards
    )
    if (focus) cards.find(card=>card.dataset.rule===request.id)?.scrollIntoView({block:'center'})
  } else {
    const cards=await Promise.all(sources.map(sourceCard))
    if (seq!==drawing) return
    for (const {state} of cards) sessions.set(state.id,state)
    body.replaceChildren(
      row('sectionHead',el('h2','','来源规则'),info(sources.length+' 个来源 · 单独授权')),
      ...cards.map(({card})=>card)
    )
  }
}
chrome.runtime.onMessage.addListener((msg,sender)=>{
  if (sender.id===chrome.runtime.id && !sender.tab && msg?.channel==='linkcontext-event' && msg.type==='shelf' && location.hash==='#shelf') render()
  if (sender.id!==chrome.runtime.id || sender.tab || msg?.channel!=='linkcontext-event' || msg.type!=='progress') return
  for (const state of sessions.values()) {
    if (state.reading && state.job===msg.job) state.result.replaceChildren(sub(msg.message))
  }
})
chrome.storage.onChanged.addListener((changes,area)=>{
  if (area==='local' && changes.settings && JSON.stringify(preferences(changes.settings.newValue))!==JSON.stringify(prefs)) {
    prefs=preferences(changes.settings.newValue)
    render()
  }
})
window.addEventListener('hashchange',()=>{window.scrollTo(0,0);render()})
window.addEventListener('pagehide',clearTests)
getSettings().then(p=>{prefs=p;render()})
