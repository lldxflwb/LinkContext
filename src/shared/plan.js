import {blockCount} from './links.js'
import {limits, size} from './util.js'
import {asMarkdown,asText,line,markdownFile} from './references.js'
import {durationLabel,videoNote,videoSummary} from './video-note.js'
import {zipMime,zipSize} from './zip.js'
export {asText,clean} from './references.js'

export const forms = import.meta.store ? {
  zip:'ZIP 压缩包',markdown:'Markdown 资料',original:'原图',cover:'静态封面，未附加视频内容'
} : {
  zip:'ZIP 压缩包',markdown:'Markdown 资料',
  original: '原图', mp4: 'MP4 视频', frames: '按时间顺序取帧，无声音，非完整视频', cover: '仅封面，非完整视频'
}
export const choices = import.meta.store ? {original:'原图',cover:'静态封面',markdown:'Markdown',zip:'ZIP'} :
  {original:'原图',mp4:'MP4',frames:'取帧拼图',cover:'仅封面',markdown:'Markdown',zip:'ZIP'}
const extensions = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif',
  ...import.meta.store ? {} : {'video/mp4':'mp4'}}

export function accepts(v,caps) {
  if (!v || !Object.hasOwn(extensions,v.mime) || !Object.hasOwn(forms,v.format) || ['markdown','zip'].includes(v.format) ||
      !v.fileRef || !Number.isSafeInteger(v.bytes) || v.bytes<=0 || !caps.types.includes(v.mime)) return false
  if (!import.meta.store && (v.format==='mp4')!==(v.mime==='video/mp4')) return false
  return v.bytes <= (!import.meta.store && v.format==='mp4' ? caps.maxVideo : caps.maxImage)
}

export function pick(asset,caps) {
  const order = asset.kind === 'video' ? (import.meta.store || asset.posterOnly?['cover']:caps.video) : ['original']
  for (const fmt of order) {
    const v = asset.variants.find(v=>v.format===fmt && accepts(v,caps))
    if (v) return fmt
  }
  return 'missing'
}

export function filename(item, index, v, ordinal, presentation='inline') {
  if (presentation==='markdown' || presentation==='zip') {
    const pad=value=>String(value).padStart(2,'0')
    const kind=(import.meta.store?{original:'image',cover:'cover'}:{original:'image',mp4:'video',frames:'frames',cover:'cover'})[v.format]
    return 'post-'+pad(ordinal)+'-'+kind+'-'+pad(index+1)+'.'+extensions[v.mime]
  }
  const stem = item.id.replace(/[^a-z0-9_-]/ig,'').slice(0,40) || 'source'
  return ['lc',ordinal,stem,index+1,v.format].join('-') + '.' + extensions[v.mime]
}

function allocateNames(attachments) {
  const used=new Set()
  for (const a of attachments) {
    const text=[a.name,a.text].join(' ').toLowerCase()
    for (const name of text.match(/(?:context(?:-\d+)?\.(?:md|zip)|post-\d+-[a-z]+-\d+(?:-\d+)?\.[a-z0-9]+|lc-[\w-]+\.[a-z0-9]+)/g)||[]) used.add(name)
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
  const notice=fallback?(noFiles?'此页无法接收文件，本次直接追加正文。':'此页无法接收 Markdown，本次直接追加正文。'):
    presentation==='zip'?(caps.zip?.notice||'当前平台未启用 ZIP。'):''
  return {presentation,notice,fallback,canDocument}
}

// Only the archive goes to a file input. Its internal file formats are
// constrained separately, even on a page with a generic picker.
export function memberCaps(caps,presentation) {
  if (presentation!=='zip') return caps
  return {...caps,types:['image/jpeg','image/png','image/gif','image/webp'],video:import.meta.store?[]:['frames']}
}

// Only an absent upload capability permits automatic text fallback. A broken
// download, an oversized file, a cover-only video or a rejected upload never does.
function unsupportedMedia(asset,caps) {
  if (asset.problem) return false
  const media=asset.variants.filter(v=>asset.kind==='image'?v.format==='original':
    import.meta.store || asset.posterOnly ? v.format==='cover' : ['mp4','frames'].includes(v.format))
  if (!media.length || media.some(v=>(caps.attach && caps.types.includes(v.mime)) || caps.disabledTypes?.includes(v.mime))) return false
  return media.some(v=>accepts(v,{...caps,types:[v.mime]}))
}

export function plan(entries,caps,original='',existing=[],requested='markdown',fallbackInline=true) {
  const {presentation,fallback,notice,canDocument}=resolvePresentation(caps,requested,fallbackInline)
  const zipped=presentation==='zip'
  const markdown=presentation==='markdown' || zipped
  const allowed=memberCaps(caps,presentation)
  const count=Array.isArray(existing)?existing.length:existing
  const outerName=allocateNames(Array.isArray(existing)?existing:[])
  const allocate=zipped?allocateNames([]):outerName
  let ordinal = markdown ? 0 : blockCount(original)
  const blocks=[], sections=[], files=[], issues=[], checklist=[], selected=[], omitted=[]
  const videos=[],noticeOnly=[]
  let bytes=0
  // A public short link can only be identified after the local tab resolves
  // it. Keep the first selected reference and cover its aliases in drafts.
  // A manual selection and a page from the same URL are separate evidence.
  const first=new Map(),aliases=new Map()
  for (const e of entries) {
    if (e.skip || !e.item || !e.source || e.savedId || e.source==='shelf') continue
    const id=e.source+'|'+(e.item.canonical||e.item.url)
    if (first.has(id)) aliases.set(e,first.get(id))
    else first.set(id,e)
  }
  for (const e of entries) {
    if (e.skip || aliases.has(e)) continue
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
    const clips=item.assets.filter(a=>a.kind==='video' && (import.meta.store || a.posterOnly))
    videos.push(...clips)
    item.assets.forEach((a,i)=>{
      const fmt=e.selection[a.id] ?? pick(a,allowed)
      if (fmt==='off') return
      if ((import.meta.store || a.posterOnly) && a.kind==='video') {
        if (!a.variants.length) return
        if (!zipped && !e.selection[a.id] && (fallback || caps.attach) && unsupportedMedia(a,caps)) {
          omitted.push({job:e.job,assetId:a.id,reason:'此页不接收静态封面'})
          return
        }
        if (fmt!=='cover') {
          issues.push('静态封面暂时无法附加，请检查文件入口或取消选择封面')
          return
        }
      }
      if (fallback && !e.selection[a.id] && unsupportedMedia(a,caps)) {
        const tag=(a.kind==='image'?'图 ':'视频 ')+(i+1)
        const reason=tag+' 未附加，当前页面不支持此类文件'+(a.alt?'。说明为 '+line(a.alt):'')
        omitted.push({job:e.job,assetId:a.id,reason})
        notes.push(reason)
        return
      }
      const v=a.variants.find(v=>v.format===fmt)
      if (!accepts(v,allowed)) {
        issues.push('资料 '+ordinal+' 的第 '+(i+1)+' 项媒体需要手动选择')
        return
      }
      const name=allocate(filename(item,i,v,ordinal,presentation))
      bytes+=v.bytes
      const info = '资料 '+ordinal+'    '+name+'    '+forms[v.format]+(a.alt?'    '+line(a.alt):'')
      const file={...v,name,job:e.job,assetId:a.id,description:info}
      files.push(file)
      const time=(import.meta.store || a.posterOnly) && a.kind==='video'?durationLabel(a.duration):''
      media.push({name,format:v.format,alt:a.alt,label:(a.kind==='image'?'图 ':'视频 ')+(i+1)+(time?' · '+time:'')+' · '+forms[v.format]})
      checklist.push(info)
    })
    if (!media.length && !(item.text || item.title || item.quotes.some(q=>q.text))) {
      if (clips.length && clips.length===item.assets.length) {
        noticeOnly.push(e.job)
        if (!e.allowNoticeOnly) issues.push('资料 '+ordinal+' 只有视频，当前没有可附加的正文或封面。请先确认是否仅附视频提示。')
      } else issues.push('资料 '+ordinal+' 只有媒体，请选择文件或跳过这条链接')
    }
    // The inline text may be written before the first upload succeeds.
    // Confirmed covers appear in its final checklist, never in the draft body.
    const otherUrls=[...aliases].filter(([,main])=>main===e).map(([alias])=>alias.item.url)
    blocks.push(asText(item,ordinal,notes,videoNote(clips),otherUrls))
    if (markdown) sections.push(asMarkdown(item,ordinal,media,videoNote(clips,media.filter(m=>m.format==='cover').length)))
  }
  // The generated file is local to this plan. It contains no part of the
  // user's question and is transferred only after all its references pass.
  let document=sections.length ? markdownFile(sections,allocate('context.md')) : null
  if (document) {
    files.push(document)
    bytes+=document.bytes
    if (!zipped && !canDocument) issues.push(caps.disabledTypes?.includes('text/markdown')?
      '原站暂时禁用了文件入口，请等它恢复后重试':'当前输入框没有可用的 Markdown 文件入口，请改为直接追加正文')
    if (document.bytes>limits.document) issues.push('Markdown 文件过大，请减少本次资料')
    if (zipped) {
      const members=[document,...files.slice(0,-1)]
      const {maxEntries=0,maxBytes=0}=caps.zip||{}
      bytes=zipSize(members)
      if (!caps.zip || !caps.types.includes(zipMime)) issues.push(caps.disabledTypes?.includes(zipMime)?
        'ZIP 文件入口暂时不可用，请稍后重试':'当前输入框不支持 ZIP，请选择 Markdown 或直接追加正文')
      else if (members.length>maxEntries || bytes>maxBytes) issues.push('ZIP 上限为 '+maxEntries+' 个文件（含文档），合计 '+Math.floor(maxBytes/1000000)+' MB。请减少选择。')
      document={name:outerName('context.zip'),format:'zip',mime:zipMime,members,content:document.content,bytes,maxEntries,maxBytes}
      files.splice(0,files.length,document)
    }
  }
  if (files.length && count+files.length > caps.maxFiles) issues.push('附件总数超过 '+caps.maxFiles+' 个，请减少选择'+(document?'或改为直接追加正文':''))
  if (bytes > limits.total) issues.push('所选附件合计 '+size(bytes)+'，超过本次处理上限 '+size(limits.total))
  if (files.length && !caps.attach && !document) issues.push('当前输入框没有可核对的上传入口，请改为仅文字或手动附加')
  // Stage the descriptions last. A failed file never appears as attached in the actual draft.
  const copyText=blocks.join('\n\n')
  const body=!markdown && copyText ? (original ? '\n\n' : '') + copyText : ''
  const tail=!markdown && checklist.length ? '\n\n【引用附件清单】\n'+checklist.map(s=>'│ '+s).join('\n') : ''
  if (original.length+body.length+tail.length > caps.maxText) issues.push('正文较长，已暂停。请缩减资料或手动复制')
  const videoNotice=videoSummary(videos,(document?.members||files).filter(f=>f.format==='cover').length)
  return {selected,aliases,files,issues:[...new Set(issues)],body,tail,full:original+body+tail,bytes,copyText,document,presentation,notice,omitted,requested,videoNotice,noticeOnly}
}

// A complete gallery from one source, exported locally in the same order
// and with the same safe Markdown references as an attachment preview.
export function albumPlan(item,job) {
  const images=item.assets
  if (images.length<2 || images.length>100 || item.warnings.length ||
      (item.expectedImages && item.expectedImages!==images.length) ||
      images.some(a=>a.kind!=='image' || a.problem || !a.variants.some(v=>v.format==='original'))) return null
  const caps={types:[zipMime],attach:true,maxImage:limits.image,maxFiles:1,maxText:60000,
    zip:{maxEntries:101,maxBytes:limits.total}}
  const p=plan([{job,item,selection:{}}],caps,'',[],'zip',false)
  return !p.issues.length && p.document?.members.length===images.length+1?p.document:null
}

export function samplePlan(caps,presentation,fallbackInline) {
  const variant = (format,mime,bytes)=>({fileRef:'sample',format,mime,bytes})
  const item={
    id:'sample',url:'https://example.org/demo',author:'演示作者',text:'示例正文（仅用于本机检查）',quotes:[],warnings:[],
    assets:[
      {id:'1',kind:'image',variants:[variant('original','image/jpeg',230000)]},
      import.meta.store ? {id:'2',kind:'video',duration:80,variants:[variant('cover','image/jpeg',70000)]} :
        {id:'2',kind:'video',variants:[variant('mp4','video/mp4',4200000),variant('frames','image/jpeg',450000)]}
    ]
  }
  return plan([{item,selection:{}}],caps,'',[],presentation,fallbackInline)
}
