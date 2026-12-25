import {check,delay} from '../shared/util.js'

export function visible(node) {
  if (!node?.isConnected || node.closest('[hidden],[inert],[aria-hidden="true"]') || !node.getClientRects().length) return false
  const style=getComputedStyle(node)
  return style.display!=='none' && style.visibility!=='hidden' && style.opacity!=='0'
}
export function usable(node) {
  return visible(node) && !node.disabled && !node.matches('[disabled],.disabled,.is-disabled,[data-disabled="true"]') && node.getAttribute('aria-disabled')!=='true' &&
    node.getAttribute('aria-busy')!=='true' && getComputedStyle(node).pointerEvents!=='none'
}
export function current(rootSelector,editorSelector) {
  const candidates=[]
  for (const root of document.querySelectorAll(rootSelector)) {
    if (!visible(root)) continue
    for (const editor of root.querySelectorAll(editorSelector)) {
      if (editor.isContentEditable && !editor.closest('.ql-clipboard') && visible(editor)) candidates.push({root,editor})
    }
  }
  return candidates.find(c=>c.editor.contains(document.activeElement)) || (candidates.length===1 ? candidates[0] : null)
}

const normalize=s=>s.replaceAll('\u00a0',' ').replace(/\r\n?/g,'\n')
export function snapshot(editor) {
  if (editor.matches('textarea')) {
    const text=normalize(editor.value)
    return {text,anchors:[],version:JSON.stringify([text,[]])}
  }
  let text=''
  const anchors=[]
  const walk=node=>{
    if (node.nodeType===Node.TEXT_NODE) { text+=normalize(node.nodeValue);return }
    if (node.nodeType!==Node.ELEMENT_NODE || node.matches('script,style,[hidden],.ql-ui,.ProseMirror-trailingBreak,[aria-hidden="true"]')) return
    if (node.matches('br')) { if (node.parentElement.childNodes.length>1) text+='\n'; return }
    const start=text.length
    let prev=false
    for (const child of node.childNodes) {
      const block=child.nodeType===Node.ELEMENT_NODE && child.matches('p,div,li,ul,ol,pre,blockquote,h1,h2,h3,h4,h5')
      if (child!==node.firstChild && (block||prev)) text+='\n'
      walk(child)
      prev=block
    }
    if (node.matches('a[href]')) anchors.push({index:start,end:text.length,url:node.href})
  }
  walk(editor)
  return {text,anchors,version:JSON.stringify([text,anchors])}
}

export const comparable=text=>normalize(text).replace(/[\t ]+/g,' ').replace(/ *\n */g,'\n').replace(/\n{2,}/g,'\n').trim()
export function sameText(a,b) { return comparable(a)===comparable(b) }

// Move only the insertion point. Never replace the HTML or set textContent
// on a framework-owned editor. A paste reaches ProseMirror and Quill's own
// transactions. The editing command is used only if the paste was ignored.
export async function appendText(ctx,addition,guard,signal,writing) {
  if (!addition) return snapshot(ctx.editor)
  check(signal)
  guard()
  const {editor}=ctx
  const before=snapshot(editor)
  const expected=before.text+addition
  if (editor.matches('textarea')) {
    if (editor.disabled || editor.readOnly || (editor.maxLength>=0 && expected.length>editor.maxLength)) throw Error('当前提问框不可写或字数超限')
    editor.focus({preventScroll:true})
    guard()
    writing(true)
    try {
      const event={bubbles:true,composed:true,inputType:'insertText',data:addition}
      if (!editor.dispatchEvent(new InputEvent('beforeinput',{...event,cancelable:true}))) throw Error('网页未允许追加文字')
      if (editor.value!==before.text) throw Error('草稿已改变，未写入')
      const setter=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set
      setter.call(editor,expected)
      editor.setSelectionRange(expected.length,expected.length)
      editor.dispatchEvent(new InputEvent('input',event))
    } finally { writing(false) }
    for (const ms of [100,220]) {
      await delay(ms,signal)
      guard(true)
      if (snapshot(editor).text!==expected) throw Error('编辑器未完整接受追加内容。请检查草稿或复制资料。')
    }
    return snapshot(editor)
  }
  function caret() {
    editor.focus({preventScroll:true})
    const range=document.createRange()
    let el=editor
    while (el.lastChild && el.lastChild.nodeType===Node.ELEMENT_NODE &&
      !el.lastChild.matches('br,img,a,[contenteditable="false"]')) el=el.lastChild
    range.selectNodeContents(el)
    range.collapse(false)
    if (el.lastChild?.nodeName==='BR') { range.setStartBefore(el.lastChild); range.collapse(true) }
    const selection=window.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
  }
  let accepted=false
  // ProseMirror updates its model selection on the browser's asynchronous
  // selectionchange event. Pasting in the same tick can split the question
  // at the old caret (for example when the user clicked the middle of a link).
  caret()
  await delay(70,signal)
  guard()
  const selection=window.getSelection()
  if (!selection?.isCollapsed || !selection.rangeCount || !editor.contains(selection.anchorNode) ||
      document.activeElement!==editor || snapshot(editor).version!==before.version) {
    throw Error('无法锁定草稿末尾，请先核对当前输入框')
  }
  const suffix=selection.getRangeAt(0).cloneRange()
  suffix.setEnd(editor,editor.childNodes.length)
  if (suffix.toString().length) throw Error('光标不在草稿末尾，已停止追加')
  writing(true)
  try {
    if (addition.length<8500) {
      const transfer=new DataTransfer()
      transfer.setData('text/plain',addition)
      const event=new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,composed:true,cancelable:true})
      accepted=!editor.dispatchEvent(event)
    }
    if (!accepted && snapshot(editor).version===before.version) {
      caret()
      document.execCommand('insertText',false,addition)
    }
  } finally { writing(false) }
  await delay(160,signal)
  guard(true)
  const now=snapshot(editor)
  const preserved=before.anchors.every(a=>now.anchors.some(b=>a.url===b.url && a.index===b.index))
  if (!preserved || !sameText(now.text,expected)) throw Error('编辑器未完整接受追加内容。已停止，请核对草稿或复制资料。')
  await delay(180,signal)
  guard(true)
  if (snapshot(editor).version!==now.version) throw Error('编辑器内容再次变化，请核对草稿')
  return now
}

export function fileInputs(root,includeDisabled=false) {
  return [...root.querySelectorAll('input[type=file]')].filter(e=>(includeDisabled || !e.matches(':disabled')) && !e.hasAttribute('webkitdirectory') && !e.hasAttribute('capture'))
}
export function supports(input,mime) {
  const ext={'image/png':'.png','image/jpeg':'.jpg','image/webp':'.webp','image/gif':'.gif','text/markdown':'.md','application/zip':'.zip',
    ...import.meta.store?{}:{'video/mp4':'.mp4'}}[mime]
  if (import.meta.store && !ext) return false
  return !input.accept || input.accept.split(',').some(x=>{
    const part=x.trim().toLowerCase()
    return part==='*/*' || part===mime || (mime==='application/zip' && part==='application/x-zip-compressed') || (part===ext && !!ext) || (part==='.jpeg' && mime==='image/jpeg') || part===mime.split('/')[0]+'/*'
  })
}

// A composer sometimes contains image, document and directory pickers. The
// narrow media-only picker takes precedence over a catch-all document input.
export function mediaFields(fields,mime) {
  const score=input=>{
    const list=input.accept.toLowerCase().split(',').map(s=>s.trim()).filter(Boolean)
    if (!list.length) return 0
    if (mime==='application/zip' && list.some(v=>v==='.zip'||v==='application/zip'||v==='application/x-zip-compressed')) return 4
    if (mime==='text/markdown' && list.includes('.md')) return 3
    const media=import.meta.store ? /^(image\/|video\/|\.(png|webp|jpe?g|gif|heic)$)/ : /^(image\/|video\/|\.(png|webp|jpe?g|gif|mp4|heic|mov)$)/
    if (list.every(t=>media.test(t))) return 3
    if (list.includes(mime) || list.includes(mime.split('/')[0]+'/*')) return 2
    return 1
  }
  return fields.filter(f=>supports(f,mime)).sort((a,b)=>score(b)-score(a))
}

export function deliver(ctx,file) {
  const fields=mediaFields(fileInputs(ctx.root),file.type)
  if (!fields.length) throw Error('当前输入框不接受 '+file.name+'，请手动附加')
  const dt=new DataTransfer()
  dt.items.add(file)
  const input=fields[0]
  if (!input.files.length) {
    input.files=dt.files
    input.dispatchEvent(new Event('change',{bubbles:true,composed:true}))
  } else {
    // Preserve a previous FileList. If the app cannot paste files, stop.
    const event=new ClipboardEvent('paste',{clipboardData:dt.files.length?dt:null,bubbles:true,cancelable:true,composed:true})
    if (ctx.editor.dispatchEvent(event)) throw Error('已有文件占用上传入口，已停止以保留原附件')
  }
}
