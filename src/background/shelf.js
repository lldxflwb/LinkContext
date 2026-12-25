import {cleanup,save,load} from './vault.js'
import {check,limits,uuid,isId} from '../shared/util.js'
import {imageThumbnail,stillPoster} from './images.js'
import {validHeader} from './network.js'
import {safePage,siteRules} from '../sources/sites.js'
import {normalizeX} from '../sources/x-rule.js'

const key='lc-shelf'
const maxItems=8
const owner='local-shelf'
const fileScope=id=>({job:id,owner,tab:-1})
const kinds={page:'网页正文',selection:'选中文字',image:'选中图片'}
let notify=()=>{}
let queue=Promise.resolve()
function serial(action) {
  queue=queue.catch(()=>{}).then(action)
  return queue
}
function citation(url) {
  const u=safePage(url)
  if (!u) throw Error('只支持普通网页')
  const known=normalizeX(url)||siteRules.map(r=>r.normalize(url)).find(Boolean)
  if (known) return known.url
  u.search=''
  u.hash=''
  return u.href
}
async function replace(rows,discard=[]) {
  await chrome.storage.session.set({[key]:rows})
  await Promise.all(discard.map(item=>cleanup('job',item.id,owner)))
  await chrome.action.setBadgeText({text:rows.length?String(rows.length):''})
  if (rows.length && !await chrome.alarms.get('linkcontext-expire')) await chrome.alarms.create('linkcontext-expire',{periodInMinutes:1})
  notify()
}
async function current() {
  const all=(await chrome.storage.session.get(key))[key]||[]
  const now=Date.now()
  const kept=all.filter(row=>row.expires>now)
  if (kept.length!==all.length) await replace(kept,all.filter(r=>r.expires<=now))
  return kept
}
export const listShelf=()=>serial(async()=>{
  const rows=await current()
  return rows.map(({id,title,url,kind,text,expires,thumb,bytes})=>({id,title,url,kind:kinds[kind],excerpt:text.slice(0,170),expires,thumb,bytes}))
})
export const removeShelf=id=>serial(async()=>{
  if (id!=='all' && !isId(id)) throw Error('暂存编号无效')
  const rows=await current()
  const drop=row=>id==='all'||row.id===id
  await replace(rows.filter(row=>!drop(row)),rows.filter(drop))
  return true
})
export const hasShelf=id=>serial(async()=>(await current()).some(r=>r.id===id))
export const copyShelf=(id,ctx)=>serial(async()=>{
  const record=(await current()).find(i=>i.id===id)
  if (!record) throw Error('暂存资料已移除或过期，请重新选取')
  check(ctx.signal)
  const {title,url,text,kind,variant,thumb,warnings}=record
  const item={id,url,text,title,author:kinds[kind],quotes:[],warnings,assets:[]}
  if (variant) {
    const blob=await load(variant.fileRef,fileScope(id))
    check(ctx.signal)
    const copy=await save(blob,ctx,'original')
    item.assets.push({id:'m0',kind:'image',variants:[copy],thumbnail:thumb,alt:'手动选取的静态图片'})
  }
  return item
})

// This function is only injected after an explicit context menu click.
// It reads the current selection, article body or the exact clicked image.
// No screenshot of the tab, clipboard read or search through form values.
export async function collectHere(url,kind,src) {
  if (location.href!==url || document.visibilityState==='hidden') return {error:'页面刚刚切换，请重试'}
  const title=(document.title||location.hostname).slice(0,320)
  if (kind==='selection') {
    const selection=getSelection()
    if (!selection?.rangeCount || selection.isCollapsed) return {error:'请先选中网页正文'}
    const field=selection.anchorNode?.parentElement?.closest('input,textarea,[contenteditable=true],[role="textbox"]')
    if (field) return {error:'请在网页正文中选择文字'}
    return {title,text:selection.toString().trim().slice(0,60001)}
  }
  if (kind==='image') {
    const img=Array.from(document.images).find(el=>[el.currentSrc,el.src].includes(src) && el.complete && el.naturalWidth && el.getClientRects().length)
    if (!img || !img.naturalHeight) return {error:'没有找到已加载的原图，请直接在图片上右键'}
    if (img.naturalWidth*img.naturalHeight>40000000) return {error:'图片尺寸过大，请选择较小图片'}
    const canvas=document.createElement('canvas')
    const scale=Math.min(1,4096/Math.max(img.naturalWidth,img.naturalHeight))
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale))
    canvas.height=Math.max(1,Math.round(img.naturalHeight*scale))
    const ctx=canvas.getContext('2d')
    const render=node=>{
      ctx.drawImage(node,0,0,canvas.width,canvas.height)
      return canvas.toDataURL('image/webp',.96)
    }
    let data=''
    try { data=render(img) }
    catch {
      // Retry only the clicked HTTPS image, without credentials, if the
      // original element is cross-origin and its server permits CORS.
      if (!src.startsWith('https://')) return {error:'原站不允许读取此图，可在暂存页手动选择本地图片'}
      canvas.width=canvas.width
      try {
        const resp=await fetch(src,{credentials:'omit',mode:'cors',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(9000)})
        if (!resp.ok || !/^image\/(png|jpe?g|webp|avif|gif)\b/i.test(resp.headers.get('content-type')||'') ||
            Number(resp.headers.get('content-length'))>12*1024*1024) throw Error()
        const reader=resp.body.getReader(),parts=[]
        let total=0
        try {
          while (true) {
            const {done,value}=await reader.read()
            if (done) break
            total+=value.length
            if (total>12*1024*1024) throw Error()
            parts.push(value)
          }
        } finally { await reader.cancel().catch(()=>{}) }
        const bitmap=await createImageBitmap(new Blob(parts,{type:resp.headers.get('content-type')}))
        try {data=render(bitmap)} finally {bitmap.close()}
      } catch { return {error:'原站不允许读取此图，可在暂存页手动选择本地图片'} }
    }
    if (data.length>16*1024*1024) return {error:'所选图片过大'}
    return {title:img.alt?.slice(0,240)||title,text:'',image:data}
  }
  const candidates=[...document.querySelectorAll('main article,article,[role="article"],#js_content,.markdown-body,main,[role="main"]')]
    .filter(el=>el.getClientRects().length && !el.closest('aside,nav,[hidden],[inert]'))
  const root=candidates.find(el=>el.matches('article,[role="article"],#js_content,.markdown-body') && el.innerText.trim().length>=120) || candidates[0] || document.body
  const parts=[]
  let length=0
  const visit=n=>{
    if (length>60000) return
    if (n.nodeType===3) {parts.push(n.data);length+=n.length;return}
    if (n.nodeType!==1 || n.matches('input,textarea,form,button,select,nav,aside,footer,script,style,template,noscript,dialog,svg,iframe,canvas,[contenteditable],[aria-hidden=true],[role="navigation"],[role="textbox"],[hidden],[inert]')) return
    const style=getComputedStyle(n)
    if (style.display==='none' || style.visibility==='hidden' || style.opacity==='0') return
    const block=/^(?:DIV|SECTION|BR|P|LI|UL|OL|PRE|BLOCKQUOTE|TR|H[1-6])$/.test(n.tagName)
    if (block) parts.push('\n')
    for (const child of n.childNodes) visit(child)
    if (block) parts.push('\n')
  }
  visit(root)
  return {title,text:parts.join('').replace(/\r/g,'').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim().slice(0,60001),truncated:length>60000}
}

async function imageBlob(data) {
  const hit=typeof data==='string' && data.length<=17*1024*1024 && data.match(/^data:(image\/(?:jpeg|png|webp|gif|avif));base64,([a-zA-Z0-9+/=]+)$/)
  if (!hit) throw Error('仅支持 12 MiB 以内的静态图片')
  const bytes=Uint8Array.from(atob(hit[2]),c=>c.charCodeAt(0))
  if (bytes.length>12*1024*1024 || !validHeader(bytes,hit[1])) throw Error('图片格式不符或大小超过 12 MiB')
  const blob=new Blob([bytes],{type:hit[1]})
  return hit[1]==='image/webp' || hit[1]==='image/gif' || hit[1]==='image/avif'?stillPoster(blob):blob
}
function keep(kind,url,payload) {
  return serial(async()=>{
    const rows=await current()
    if (rows.length>=maxItems) throw Error('暂存已满，请先移除一项')
    const id=uuid(),text=String(payload.text||'').trim()
    if (!text && !payload.image) throw Error('未找到可暂存的正文，请尝试选择文字')
    const record={id,kind,url,title:String(payload.title||'').slice(0,320),text:text.slice(0,60000),expires:Date.now()+limits.ttl,
      warnings:text.length>60000 || payload.truncated?['仅暂存前 60000 个字符，请核对原文']:[]}
    if (payload.image) {
      const blob=await imageBlob(payload.image)
      record.thumb=await imageThumbnail(blob)
      record.bytes=blob.size
      record.variant=await save(blob,fileScope(id),'original')
    }
    try { await replace([...rows,record]) }
    catch(e) {await cleanup('job',id,owner);throw e}
    return id
  })
}
export const keepLocalImage=(title,image)=>keep('image','',{title,image})
export async function capture(info,tab) {
  const kind=String(info.menuItemId).slice(3)
  if (!Object.hasOwn(kinds,kind) || !tab?.active || tab.incognito || info.editable || info.frameId>0 || !safePage(info.pageUrl)) throw Error('请在普通网页正文中使用暂存')
  const [r]=await chrome.scripting.executeScript({target:{tabId:tab.id,frameIds:[0]},func:collectHere,args:[info.pageUrl,kind,info.srcUrl||'']})
  if (!r?.result || r.result.error) throw Error(r?.result?.error||'此页无法读取')
  const current=await chrome.tabs.get(tab.id)
  if (!current.active || current.url!==info.pageUrl) throw Error('页面已切换，暂存已取消')
  return keep(kind,citation(info.pageUrl),r.result)
}
function flash(url,text) {
  if (url!==location.href) return
  const host=document.createElement('div')
  host.style.cssText='position:fixed;right:22px;top:20px;z-index:2147483647;pointer-events:none'
  const root=host.attachShadow({mode:'closed'})
  const note=document.createElement('div')
  note.style.cssText='background:#1e2431;color:white;border-radius:12px;padding:12px 17px;font:14px/1.6 system-ui;max-width:340px;box-shadow:0 6px 24px #0002'
  note.textContent='LinkContext · '+text
  note.setAttribute('role','status')
  root.append(note)
  document.documentElement.append(host)
  setTimeout(()=>host.remove(),3600)
}
export function installShelf(callback) {
  notify=callback
  chrome.runtime.onInstalled.addListener(async()=>{
    await chrome.contextMenus.removeAll()
    for (const [id,name] of Object.entries(kinds)) {
      chrome.contextMenus.create({id:'lc-'+id,title:'暂存'+name,contexts:[id],documentUrlPatterns:['https://*/*','http://*/*']})
    }
    await removeShelf('all')
  })
  chrome.runtime.onStartup.addListener(()=>removeShelf('all'))
  chrome.contextMenus.onClicked.addListener(async(info,tab)=>{
    if (!String(info.menuItemId).startsWith('lc-')) return
    let message
    try {await capture(info,tab);message='已暂存，15 分钟内可在提问框旁选用'}
    catch(e) {message=e.message?.startsWith('Cannot access')?'无法读取此页面':String(e.message).slice(0,125)}
    if (tab?.id) await chrome.scripting.executeScript({target:{tabId:tab.id},func:flash,args:[info.pageUrl||'',message]}).catch(()=>{})
  })
}
