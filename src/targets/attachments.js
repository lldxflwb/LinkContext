import {usable,visible} from './editor.js'
import {until} from '../shared/util.js'

const stableIds=new WeakMap()
let seq=0
function idFor(n) {
  if (!stableIds.has(n)) stableIds.set(n,++seq)
  return stableIds.get(n)
}
const removable='button[aria-label*="移除"],button[aria-label*="删除"],button[aria-label*="Remove" i],button[aria-label*="Delete" i],button[data-testid*="remove" i],button[title*="移除"],button[title*="Remove" i],button.remove-file-button'
const selectors=[
  '[data-file-name]','[data-filename]','[data-attachment-id]','[data-testid="file-preview"]','[data-testid="attachment-preview"]',
  '[data-testid^="composer-attachment"]','[data-testid^="attachment-"][data-state]','[data-testid^="file-"][data-state]',
  'file-preview','uploader-file','uploaded-file','image-preview','attachment-chip','file-chip','attachment-preview','input-file-preview','uploader-file-preview',
  'local-file','upload-preview','.file-preview','.attachment-preview','.file-chip','.image-preview','.upload-file','.attachment-item','.uploaded-file','.file-container'
].join(',')
const busySelector='[aria-busy=true],[role=progressbar],progress,mat-spinner,mat-progress-spinner,mat-progress-bar,[data-state=uploading],[data-status=uploading],[data-testid*="upload-progress"],.uploading,.animate-spin,.progress-spinner'
const errorSelector='[data-state=error],[data-status=error],[data-error=true],[data-testid*="upload-error"],.upload-error,.file-error,.attachment-error'
const completeSelector='[data-state=ready],[data-state=complete],[data-status=ready],[data-status=complete],[data-status=success],[data-state=uploaded],[data-uploaded=true],.upload-complete,.upload-success'
const errorText=/upload (failed|error)|unsupported (file|format)|file is too large|unable to upload|failed to upload|limit reached|上传失败|无法上传|不支持.*(?:文件|格式)|超出.*限制|附件.*失败|文件.*过大|无法添加|上传.*出错|文件.*上限/i

function firstAttr(el,names) {
  return names.map(k=>el.getAttribute(k)).find(Boolean)||''
}
export function attachments(ctx) {
  const {root,editor}=ctx
  const containers=[...root.querySelectorAll(selectors)].filter(n=>!n.contains(editor) && !editor.contains(n) && visible(n))
  const found=new Set(containers.filter(n=>!containers.some(other=>n!==other && n.contains(other))))
  for (const btn of root.querySelectorAll(removable)) {
    // Remove buttons are often transparent until hover. Require a rendered
    // box, then find the nearest *single* attachment, never a whole toolbar.
    if (!btn.getClientRects().length || btn.closest('[hidden],[inert]') || editor.contains(btn) || containers.some(n=>n.contains(btn))) continue
    let parent=btn.parentElement
    for (let i=0;i<5 && parent && parent!==root && !parent.contains(editor);i++,parent=parent.parentElement) {
      if (parent.querySelectorAll(removable).length>1) break
      const hasPreview=parent.querySelector('img,video,[data-file-name],[data-filename]')
      const fileLabel=[btn.ariaLabel,btn.title,parent.innerText].join(' ')
      if (hasPreview || /\.[a-z\d]{2,6}(?:$|\s)/i.test(fileLabel) || (i>=1 && /file|attachment|image|附件|文件|图片/i.test(fileLabel))) {
        if (![...found].some(c=>c.contains(parent) || parent.contains(c))) found.add(parent)
        break
      }
    }
  }
  return [...found].map(node=>{
    const labels=[node,...node.querySelectorAll('img,[aria-label],[title],[data-file-name],[data-filename],[alt],[mattooltip]')]
      .map(el=>firstAttr(el,['data-file-name','data-filename','title','alt','mattooltip','aria-label'])).filter(Boolean)
    const text=[...labels,node.innerText.trim()].join(' ').slice(0,1000)
    const name=labels.find(l=>/\.[a-z0-9]{2,6}$/i.test(l)) || node.innerText.trim().split('\n')[0] || labels[0] || '已有附件'
    const failed=node.matches(errorSelector) || !!node.querySelector(errorSelector) || errorText.test(text)
    const busy=node.matches(busySelector) || [...node.querySelectorAll(busySelector)].some(visible) || /上传中|处理中|uploading|processing/i.test(text)
    const complete=node.matches(completeSelector) || !!node.querySelector(completeSelector) ||
      /上传完成|上传成功|已上传|upload(?:ed| complete| successful)\b/i.test(text)
    const ready=complete || !!node.querySelector(removable) || !!node.querySelector('img[src],video[src]')
    return {id:idFor(node),node,name:name.slice(0,120),text,busy,failed,ready,complete}
  })
}
export function sameAttachments(a,b) {
  return a.length===b.length && a.every(x=>b.some(y=>x.id===y.id && (!x.ready || x.name===y.name)))
}
export function includesFilename(text,name) {
  // A substring such as "context.md" in "other-context.md" isn't a match.
  return text.split(/[^a-zA-Z0-9_.-]+/).includes(name)
}
export function errors(ctx) {
  if ([...ctx.root.querySelectorAll(errorSelector)].some(visible)) return true
  return [...document.querySelectorAll('[role=alert],[role=status],.toast,[data-testid*=toast],snack-bar-container,mat-snack-bar-container')]
    .some(n=>!n.contains(ctx.editor) && visible(n) && errorText.test(n.innerText||''))
}

export async function verifyReady(ctx,sendButton,baseline,file,signal,guard,timeout,draftOnly=false) {
  let last='', stableSince=0, sawPending=false
  const statusLabel=file?.name||'草稿'
  return until(()=>{
    guard()
    const current=attachments(ctx)
    if (errors(ctx) || current.some(x=>x.failed)) throw Error('平台未接受 '+statusLabel+'，请检查文件类型、大小和额度')
    if (!baseline.every(x=>current.some(y=>y.id===x.id && x.name===y.name))) throw Error('已有附件发生变化，已停止发送')
    const added=current.filter(y=>!baseline.some(x=>x.id===y.id))
    if (added.length>(file?1:0)) throw Error('检测到其他附件变更，已停止发送')
    const pending=()=>{stableSince=0; return false}
    const control=sendButton(ctx)
    const busy=current.some(x=>x.busy) || [...ctx.root.querySelectorAll(busySelector)].some(visible)
    if (file && (busy || (control && !usable(control)))) sawPending=true
    if (busy || ((!draftOnly || control) && !usable(control))) return pending()
    if (file) {
      if (!added.length) return pending()
      const chip=added[0]
      const named=includesFilename(chip.text,file.name)
      const doc=['text/markdown','application/zip'].includes(file.type)
      if (!named && (/(?:lc-\d+|post-\d+)-[\w-]+\.[a-z0-9]{2,5}\b/i.test(chip.text) ||
          (doc && /\.(?:md|txt|markdown|zip)\b/i.test(chip.text)))) throw Error('新增附件与计划不一致，请核对 '+file.name)
      const media=chip.node.querySelector('img[src],video[src]')
      const matchedMedia=(file.type.startsWith('image/') && media?.matches('img') && media.complete && media.naturalWidth>0) ||
        (!import.meta.store && file.type==='video/mp4' && media?.matches('video') && media.readyState>=1)
      // A local thumbnail plus a delete button can appear synchronously.
      // Require a server result, an explicit completion marker, or a busy
      // to ready transition in addition to verifying the new file.
      const remote=matchedMedia && /^https:\/\//i.test(media.currentSrc || media.src)
      if (!chip.ready || (!named && (doc || !matchedMedia)) || !(chip.complete || remote || sawPending)) return pending()
    }
    const fingerprint=current.map(x=>x.id+'-'+x.name).join('|')
    if (fingerprint!==last || !stableSince) { last=fingerprint;stableSince=Date.now();return false }
    if (Date.now()-stableSince<(file?900:360)) return false
    return {ready:true,attachments:current}
  },timeout|| (file?75000:12000),'尚不能确认 '+statusLabel+' 已就绪。请核对原站上传和发送状态。',signal,110)
}
