import {blockCount} from './links.js'
import {limits, size} from './util.js'
import {asMarkdown,asText,line,markdownFile} from './references.js'
export {asText,clean} from './references.js'

export const forms = {
  markdown:'Markdown 资料',
  original: '原图', mp4: 'MP4 视频', frames: '按时间顺序取帧，无声音，非完整视频', cover: '仅封面，非完整视频'
}
export const choices = {original:'原图',mp4:'MP4',frames:'取帧拼图',cover:'仅封面',markdown:'Markdown'}
const extensions = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','video/mp4':'mp4'}

export function accepts(v,caps) {
  if (!v || !Object.hasOwn(extensions,v.mime) || !['original','mp4','frames','cover'].includes(v.format) ||
    !v.fileRef || !Number.isSafeInteger(v.bytes) || v.bytes<=0 || (v.format==='mp4')!==(v.mime==='video/mp4')) return false
  return caps.types.includes(v.mime) && v.bytes <= (v.format === 'mp4' ? caps.maxVideo : caps.maxImage)
}

export function pick(asset,caps) {
  const order = asset.kind === 'video' ? caps.video : ['original']
  for (const fmt of order) {
    const v = asset.variants.find(v=>v.format===fmt && accepts(v,caps))
    if (v) return fmt
  }
  return 'missing'
}

export function filename(item, index, v, ordinal, presentation='inline') {
  if (presentation==='markdown') {
    const pad=value=>String(value).padStart(2,'0')
    const kind={original:'image',mp4:'video',frames:'frames',cover:'cover'}[v.format]
    return 'post-'+pad(ordinal)+'-'+kind+'-'+pad(index+1)+'.'+extensions[v.mime]
  }
  const stem = item.id.replace(/[^a-z0-9_-]/ig,'').slice(0,40) || 'source'
  return ['lc',ordinal,stem,index+1,v.format].join('-') + '.' + extensions[v.mime]
}

function allocateNames(attachments) {
  const used=new Set()
  for (const a of attachments) {
    const text=[a.name,a.text].join(' ').toLowerCase()
    for (const name of text.match(/(?:context(?:-\d+)?\.md|post-\d+-(?:image|video|frames|cover)-\d+(?:-\d+)?\.[a-z0-9]+|lc-[\w-]+\.[a-z0-9]+)/g)||[]) used.add(name)
  }
  return base=>{
    let name=base
    let n=1
    while (used.has(name.toLowerCase())) name=base.replace(/\.[^.]+$/,suffix=>'-'+(++n)+suffix)
    used.add(name.toLowerCase())
    return name
  }
}

export function resolvePresentation(caps,requested,fallbackInline) {
  const noFiles=(!caps.attach || !caps.types.length) && !caps.disabledTypes?.length
  const canDocument=!noFiles && caps.types.includes('text/markdown')
  const waiting=caps.disabledTypes?.includes('text/markdown')
  const fallback=!!fallbackInline && (noFiles || (requested==='markdown' && !canDocument && !waiting))
  const presentation=fallback?'inline':requested
  const notice=fallback?(noFiles?'此页无法接收文件，本次直接追加正文。':'此页无法接收 Markdown，本次直接追加正文。'):''
  return {presentation,notice,fallback,canDocument}
}

// Only an absent upload capability permits automatic text fallback. A broken
// download, an oversized file, a cover-only video or a rejected upload never does.
function unsupportedMedia(asset,caps) {
  if (asset.problem) return false
  const media=asset.variants.filter(v=>asset.kind==='image'?v.format==='original':['mp4','frames'].includes(v.format))
  if (!media.length || media.some(v=>(caps.attach && caps.types.includes(v.mime)) || caps.disabledTypes?.includes(v.mime))) return false
  return media.some(v=>accepts(v,{...caps,types:[v.mime]}))
}

export function plan(entries,caps,original='',existing=[],requested='markdown',fallbackInline=true) {
  const {presentation,fallback,notice,canDocument}=resolvePresentation(caps,requested,fallbackInline)
  const markdown=presentation==='markdown'
  const count=Array.isArray(existing)?existing.length:existing
  const allocate=allocateNames(Array.isArray(existing)?existing:[])
  let ordinal = markdown ? 0 : blockCount(original)
  const blocks=[], sections=[], files=[], issues=[], checklist=[], selected=[], omitted=[]
  let bytes=0
  for (const e of entries) {
    if (e.skip) continue
    const item=e.item
    if (!item) {
      issues.push(e.error || (e.status==='permission'?'请先授权并读取':e.status==='paused'?'请重新读取已取消的资料':'正在读取资料'))
      continue
    }
    ordinal++
    selected.push(e)
    if (!e.approved && item.warnings.length) issues.push(...item.warnings)
    const notes = [...item.warnings]
    const media=[]
    item.assets.forEach((a,i)=>{
      const fmt=e.selection[a.id] ?? pick(a,caps)
      if (fmt==='off') return
      if (fallback && !e.selection[a.id] && unsupportedMedia(a,caps)) {
        const tag=(a.kind==='image'?'图 ':'视频 ')+(i+1)
        const reason=tag+' 未附加，当前页面不支持此类文件'+(a.alt?'。说明为 '+line(a.alt):'')
        omitted.push({job:e.job,assetId:a.id,reason})
        notes.push(reason)
        return
      }
      const v=a.variants.find(v=>v.format===fmt)
      if (!accepts(v,caps)) {
        issues.push('资料 '+ordinal+' 的第 '+(i+1)+' 项媒体需要手动选择')
        return
      }
      const name=allocate(filename(item,i,v,ordinal,presentation))
      bytes+=v.bytes
      const info = '资料 '+ordinal+'    '+name+'    '+forms[v.format]+(a.alt?'    '+line(a.alt):'')
      const file={...v,name,job:e.job,assetId:a.id,description:info}
      files.push(file)
      media.push({name,format:v.format,alt:a.alt,label:(a.kind==='image'?'图 ':'视频 ')+(i+1)+' · '+forms[v.format]})
      checklist.push(info)
    })
    if (!media.length && !(item.text || item.title || item.quotes.some(q=>q.text))) {
      issues.push('资料 '+ordinal+' 只有媒体，请选择文件或跳过这条链接')
    }
    blocks.push(asText(item,ordinal,notes))
    if (markdown) sections.push(asMarkdown(item,ordinal,media))
  }
  // The generated file is local to this plan. It contains no part of the
  // user's question and is transferred only after all its references pass.
  const document=sections.length ? markdownFile(sections,allocate('context.md')) : null
  if (document) {
    files.push(document)
    bytes+=document.bytes
    if (!canDocument) issues.push(caps.disabledTypes?.includes('text/markdown')?
      '原站暂时禁用了文件入口，请等它恢复后重试':'当前输入框没有可用的 Markdown 文件入口，请改为直接追加正文')
    if (document.bytes>limits.document) issues.push('Markdown 文件过大，请减少本次资料')
  }
  if (files.length && count+files.length > caps.maxFiles) issues.push('附件总数超过 '+caps.maxFiles+' 个，请减少选择'+(document?'或改为直接追加正文':''))
  if (bytes > limits.total) issues.push('所选附件合计 '+size(bytes)+'，超过本次处理上限 '+size(limits.total))
  if (files.length && !caps.attach && !document) issues.push('当前输入框没有可核对的上传入口，请改为仅文字或手动附加')
  // Stage the descriptions last. A failed file never appears as attached in the actual draft.
  const copyText=blocks.join('\n\n')
  const body=!markdown && copyText ? (original ? '\n\n' : '') + copyText : ''
  const tail=!markdown && checklist.length ? '\n\n【引用附件清单】\n'+checklist.map(s=>'│ '+s).join('\n') : ''
  if (original.length+body.length+tail.length > caps.maxText) issues.push('正文较长，已暂停。请缩减资料或手动复制')
  return {selected,files,issues:[...new Set(issues)],body,tail,full:original+body+tail,bytes,copyText,document,presentation,notice,omitted,requested}
}

export function samplePlan(caps,presentation,fallbackInline) {
  const variant = (format,mime,bytes)=>({fileRef:'sample',format,mime,bytes})
  const item={
    id:'sample',url:'https://example.org/demo',author:'演示作者',text:'示例正文（仅用于本机检查）',quotes:[],warnings:[],
    assets:[
      {id:'1',kind:'image',variants:[variant('original','image/jpeg',230000)]},
      {id:'2',kind:'video',variants:[variant('mp4','video/mp4',4200000),variant('frames','image/jpeg',450000)]}
    ]
  }
  return plan([{item,selection:{}}],caps,'',[],presentation,fallbackInline)
}
