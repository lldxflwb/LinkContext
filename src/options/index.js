import {sources,targets,preferences,getSettings,effective} from '../shared/registry.js'
import {el,row,btn,icon,external,select} from '../shared/view.js'
import {rpc,failure,uuid,size,limits} from '../shared/util.js'
import {download} from '../shared/parts.js'
import {filename,forms} from '../shared/plan.js'
import {matchLink} from '../shared/links.js'
import {durationLabel} from '../shared/video-note.js'

const body=document.querySelector('#body')
const saved=document.querySelector('#saved')
const savedWrap=saved.closest('.savedWrap')
const getTab=document.querySelector('#nav-get'),attachTab=document.querySelector('#nav-attach')
getTab.prepend(icon('link',15))
attachTab.prepend(icon('attach',15))
document.querySelector('#privacy').append(icon('shield',15))
document.querySelector('#version').textContent=(import.meta.store?'图文版':'完整版')+' · v'+chrome.runtime.getManifest().version
document.querySelector('#edition-summary').textContent=import.meta.store?
  '附加原帖文字与图片。遇到视频会标明未附加，并尽量提供静态封面和时长。':
  '把原帖的文字、图片和视频资料带入提问。'
document.querySelector('#edition-privacy').textContent=import.meta.store?
  '图文版只请求图片和页面已有的静态封面，读取可用的时长。扩展不请求视频流。X 网页自身可能预加载媒体。主帖超时才尝试 X 的公开摘要。':
  '完整版会请求图片和可用的 MP4，在本机生成取帧拼图。主帖超时才尝试 X 的公开摘要。'

let prefs,saveTimer
const sessions=new Map(), inputValues=new Map()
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
const brandIcons={chatgpt:'chatgpt',gemini:'gemini',x:'x'}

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
  if (brandIcons[r.id]) box.append(icon(brandIcons[r.id],18))
  else box.textContent=r.name[0]
  return box
}
function header(r,extra) {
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
  const status=el('span','chip'+(enabled?'':' off'),enabled?'已启用':'已停用')
  return row('ruleHead',row('ruleIdentity',ruleLogo(r),text),row('ruleRight',extra,status,toggle))
}
function details(r) {
  const box=el('details','ruleDetails')
  box.append(el('summary','','查看站点权限与用途'))
  const meta=row('ruleMeta',
    el('span','metaItem','版本 v'+r.version),
    el('span','metaItem','优先级 '+r.priority),
    el('span','metaItem','匹配范围 '+r.scope)
  )
  const table=el('table')
  const purpose=sources.includes(r)?'读取匹配的来源资料':'匹配当前页面的提问框和附件控件'
  for (const origin of r.origins) {
    const tr=el('tr')
    const host=new URL(origin).hostname
    tr.append(el('td','',host),el('td','',r.purposes?.[host]||purpose))
    table.append(tr)
  }
  box.append(meta,table)
  return box
}
async function sourceCard(r) {
  const granted=await chrome.permissions.contains({origins:r.origins})
  const enabled=prefs.enabled[r.id]
  const grant=btn(granted?'移除授权':'授权读取',async()=>{
    if (granted) await chrome.permissions.remove({origins:r.origins})
    else await chrome.permissions.request({origins:r.origins})
    render()
  },granted?'subtleBtn':'primary')
  grant.disabled=!enabled && !granted
  const authPill=el('span','authPill'+(granted?' ok':''),granted?'已授权':'待授权')
  const note=granted?(r.description||'已允许读取此来源'):'授权后可通过当前浏览器读取此来源'
  const card=row('ruleCard'+(enabled?'':' is-off'),header(r,authPill))
  card.append(row('permStrip',el('span','sub',note),grant))
  const field=el('input')
  const result=el('div','result')
  const state={id:r.id,result,job:null,reading:false,label:granted?'读取并预览':'授权并读取'}
  field.type='url'
  field.placeholder=r.placeholder||'粘贴链接'
  field.setAttribute('aria-label',r.inputLabel||'测试 '+r.name+' 链接')
  field.value=inputValues.get(r.id)||''
  const changed=()=>{clearTest(state);inputValues.set(r.id,field.value)}
  field.addEventListener('input',changed)
  const startTest=async()=>{
    if (state.reading) {clearTest(state);result.replaceChildren(sub('已取消读取。'));return}
    const ref=matchLink(field.value.trim(),[r])
    if (!ref) {result.replaceChildren(warning('请填写完整的来源链接'+(r.sampleUrl?'，例如 '+r.sampleUrl:'')));return}
    if (!granted) {
      const ok=await chrome.permissions.request({origins:r.origins})
      if (!ok) {result.replaceChildren(warning('未授权，未访问来源。'));return}
      if (sessions.get(r.id)!==state || matchLink(field.value.trim(),[r])?.url!==ref.url) return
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
  card.append(
    row('test',row('testHead',el('h4','','测试获取规则'),fill),row('line',field,check),result),
    row('ruleFoot',details(r))
  )
  return {card,state}
}
async function readTest(ref,state) {
  clearTest(state)
  const {button,result}=state
  const id=state.job=uuid()
  state.reading=true
  button.textContent='取消读取'
  result.replaceChildren(sub('正在读取…'))
  try {
    const {item,permission}=await rpc('read',{job:id,source:ref.source,url:ref.url})
    if (state.job!==id) return
    if (permission) throw Error('请先授权再读取')
    result.replaceChildren(
      row('resultHead',el('h3','',item.author || '读取完成'),external(item.url)),
      sub([item.publishedAt,item.assets.length+' 项媒体',item.quotes.length+' 条引用'].filter(Boolean).join(' · ')),
      el('p','resultText',item.text||'（无正文）')
    )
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
        if (import.meta.store && asset.kind==='video') {
          const time=durationLabel(asset.duration)
          const label=asset.variants.length?'可附静态封面':asset.posterUnavailable?'封面读取失败，仅附提示':'没有可用封面，仅附提示'
          meta.append(sub('含视频'+(time?' · '+time:'')+' · '+label+'。图文版无法附加视频。'))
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
          meta.append(row('variantRow',info(forms[v.format]+' · '+size(v.bytes)),saveButton))
        }
        if (asset.problem) meta.append(warning(asset.problem))
        group.append(meta)
        mediaGrid.append(group)
      }
      result.append(mediaGrid)
    }
    for (const t of item.warnings) result.append(warning(t))
    if (!item.warnings.length && !item.assets.some(a=>a.problem)) result.append(el('p','note',
      import.meta.store && item.assets.some(a=>a.kind==='video')?'附加时会提示 AI 仅根据已提供的文字和图片回答。':'已完成读取，未检测到缺失项。'))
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
function platformCard(t) {
  const enabled=prefs.enabled[t.id]
  const pref=prefs.overrides[t.id]
  const mode=effective(prefs,t.id)
  const statePill=el('span','state','当前 · '+mode.label)
  statePill.dataset.tier=mode.mode
  const card=row('ruleCard'+(enabled?'':' is-off'),header(t,statePill))
  const config=row('configGroup')
  const custom=el('label','actionLabel')
  custom.append(el('span','fieldTitle','发送方式'),select(t.name+' 发送方式',modes,pref.mode,v=>{pref.mode=v;save()}))
  config.append(custom)
  const format=el('label','actionLabel')
  format.append(el('span','fieldTitle','资料形式'),select(t.name+' 资料形式',[['inherit','跟随全局'],...presentations],pref.presentation,v=>{pref.presentation=v;save()}))
  config.append(format)
  if (mode.mode==='auto') {
    const when=el('label','actionLabel')
    when.append(el('span','fieldTitle','触发时机'),select(t.name+' 触发时机',[['inherit','跟随全局'],...timings],pref.trigger,v=>{pref.trigger=v;save()}))
    config.append(when)
  }
  const open=external(t.origins[0].slice(0,-1),'打开 '+t.name)
  const out=el('div','result')
  out.setAttribute('role','status')
  const check=btn('测试附加规则',async()=>{
    check.disabled=true
    out.replaceChildren(sub('正在检查已打开的页面…'))
    try {
      const data=await rpc('probe',{id:t.id})
      if (!data.found) {
        out.replaceChildren(warning('没有找到可见的提问框。识别到 '+data.roots+' 个输入区域，请打开对话后重试。'))
        return
      }
      const rows=[data.editor+' · '+data.scope+' · 已找到提问框',
        '检测到 '+data.inputs+' 个文件入口。样例方案为'+[...(data.presentation==='inline'?['直接追加正文']:[]),...data.formats].join('、')+'。',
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
  check.disabled=!enabled
  card.append(
    row('ruleBody',config,row('actions',open,check)),
    out,
    row('ruleFoot',details(t),info('内置样例 · 不改草稿、不上传、不发送'))
  )
  return card
}
async function render() {
  clearTests()
  const seq=++drawing
  const isAttach=location.hash==='#attach'
  for (const [tab,on] of [[getTab,!isAttach],[attachTab,isAttach]]) {
    if (on) tab.setAttribute('aria-current','page')
    else tab.removeAttribute('aria-current')
  }
  if (isAttach) {
    body.replaceChildren(
      sendSettings(),
      row('sectionHead',el('h2','','平台规则'),info(targets.length+' 个对话平台')),
      ...targets.map(platformCard)
    )
  } else {
    const cards=await Promise.all(sources.map(sourceCard))
    if (seq!==drawing) return
    for (const {state} of cards) sessions.set(state.id,state)
    body.replaceChildren(
      row('sectionHead',el('h2','','来源规则'),info('自动识别 · 按来源去重')),
      ...cards.map(({card})=>card)
    )
  }
}
chrome.runtime.onMessage.addListener((msg,sender)=>{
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
