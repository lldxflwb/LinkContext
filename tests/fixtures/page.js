import {EditorState} from 'prosemirror-state'
import {schema} from 'prosemirror-schema-basic'
import {EditorView} from 'prosemirror-view'
import Quill from 'quill'

const q=new URLSearchParams(location.search)
const gem=location.hostname==='gemini.google.com'
const scope=gem?'input-area-v2':'form'
document.body.innerHTML='<main></main><input type=file id="decoy"><div class="ql-clipboard" contenteditable="true"></div><'+scope+' '+(gem?'':'data-composer-placement="in-thread"')+'><div class="attached"></div><rich-textarea><div id="edit"></div></rich-textarea><input hidden type="file" multiple accept="'+(gem && !q.has('noVideo')?'image/*,video/*':'image/*')+'"><button type="button" '+(gem?'class="send-button" aria-label="发送消息"':'data-testid="send-button" aria-label="发送"')+'>发送</button></'+scope+'>'
const box=document.querySelector(scope)
const field=box.querySelector('[type=file]')
const docs=document.createElement('input')
docs.type='file'
docs.hidden=true
docs.multiple=true
if (!q.has('generic')) docs.accept='text/plain,.pdf,.md'
if (q.has('zip')) docs.accept+=',.zip,application/zip'
if (q.has('zipOnly')) docs.accept='.zip'
if (!q.has('noFile') && !q.has('noDoc')) field.before(docs)
const button=box.querySelector('button')
if (q.has('manual')) {button.className='';button.removeAttribute('data-testid');button.removeAttribute('aria-label')}
if (q.has('noFile') || q.has('documentOnly') || q.has('zipOnly')) field.remove()
let getText,setText,editor
if (gem) {
  const quill=new Quill('#edit',{modules:{toolbar:false},theme:null})
  editor=quill.root
  getText=()=>quill.getText().slice(0,-1)
  setText=value=>quill.setText(value)
  window.richLink=(label,url)=>quill.insertText(quill.getLength()-1,label,'link',url)
} else {
  const view=new EditorView(document.querySelector('#edit'),{state:EditorState.create({schema})})
  editor=view.dom
  getText=()=>view.state.doc.textBetween(0,view.state.doc.content.size,'\n')
  setText=value=>{
    const blocks=value.split('\n').map(s=>schema.node('paragraph',null,s?[schema.text(s)]:[]))
    view.updateState(EditorState.create({schema,doc:schema.node('doc',null,blocks)}))
  }
  window.richLink=(label,url)=>{
    const s=view.state
    view.dispatch(s.tr.insert(s.doc.content.size-1,schema.text(label,[schema.mark('link',{href:url})])))
  }
}
const f=window.fixture={sent:[],uploads:[],getText,setText,ready:[],fail:false,noReceipt:false,delay:260,blockText:false}
if (q.has('draft')) setText(q.get('draft'))
if (q.has('readonly')) editor.contentEditable='false'
window.addEventListener('paste',e=>{
  if (!f.blockText || e.isTrusted || !e.clipboardData.getData('text/plain')) return
  e.preventDefault()
  e.stopImmediatePropagation()
},true)
function chip(name,state='ready') {
  const chip=document.createElement('div')
  chip.dataset.fileName=name
  chip.dataset.state=state
  chip.textContent=name
  const close=document.createElement('button')
  close.type='button';close.ariaLabel='移除 '+name;close.textContent='×'
  close.onclick=()=>chip.remove()
  chip.append(close)
  box.querySelector('.attached').append(chip)
  return chip
}
f.chip=chip
if(q.has('existing')) chip('已有文件.txt')
function onFile(file,input='paste') {
  const record={name:file.name,size:file.size,type:file.type,at:Date.now(),input}
  f.uploads.push(record)
  if (file.type==='text/markdown') file.text().then(t=>{record.content=t})
  if (file.type==='application/zip') file.arrayBuffer().then(data=>{
    const bytes=new Uint8Array(data)
    let raw=''
    for (let i=0;i<bytes.length;i+=8192) raw+=String.fromCharCode(...bytes.subarray(i,i+8192))
    record.archive=btoa(raw)
  })
  const position=f.uploads.length
  const c=chip(f.wrongName?'other-'+file.name:file.name,f.thumbnailOnly?'preview':'uploading')
  if (f.removeOnly) {
    delete c.dataset.fileName
    delete c.dataset.state
  }
  if (f.thumbnailOnly) {
    const thumb=document.createElement('img')
    thumb.src=URL.createObjectURL(file)
    thumb.width=48
    c.prepend(thumb)
  }
  if (!f.earlyEnabled) button.disabled=true
  setTimeout(()=>{
    if (f.fail || f.failAt===position) c.dataset.state='error'
    else if(!f.stall) {
      if (!f.removeOnly) c.dataset.state='ready'
      f.ready.push(file.name)
    }
    button.disabled=false
  },f.delay)
}
field.onchange=()=>{onFile(field.files[0],'media');field.value=''}
docs.onchange=()=>{onFile(docs.files[0],'document');docs.value=''}
editor.addEventListener('paste',e=>{
  if(e.clipboardData.files.length) { e.preventDefault();onFile(e.clipboardData.files[0]) }
},true)
function send(){
  if (button.disabled) return
  const text=getText()
  const files=[...box.querySelectorAll('[data-file-name]')].map(n=>n.dataset.fileName)
  f.sent.push({text,files,ready:[...f.ready],at:Date.now()})
  if (f.noReceipt) return
  const turn=document.createElement(gem?'user-query':'section')
  turn.setAttribute('data-message-author-role','user')
  turn.textContent=text
  if (!f.omitReceiptFiles) for (const file of files) {
    const label=document.createElement('span')
    label.setAttribute('aria-label',file)
    label.textContent=file
    turn.append(document.createElement('br'),label)
  }
  document.querySelector('main').append(turn)
  setText('')
  box.querySelector('.attached').replaceChildren()
}
button.onclick=send
box.addEventListener('submit',e=>{e.preventDefault(); send()})
editor.addEventListener('keydown',e=>{
  if(e.key==='Enter' && !e.isComposing && e.keyCode!==229 && !e.shiftKey && !e.altKey){
    e.preventDefault()
    send()
  }
},true)
