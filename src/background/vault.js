import {limits, uuid} from '../shared/util.js'

let database
function open() {
  return database ??= new Promise((resolve,reject)=>{
    const r=indexedDB.open('linkcontext-tmp',1)
    r.onupgradeneeded=()=>{
      const files=r.result.createObjectStore('files',{keyPath:'ref'})
      for (const field of ['job','tab','expires']) files.createIndex(field,field)
    }
    r.onsuccess=()=>resolve(r.result)
    r.onerror=()=>reject(r.error)
  })
}

async function run(writable, op) {
  const db=await open()
  return new Promise((resolve,reject)=>{
    const t=db.transaction('files',writable?'readwrite':'readonly')
    const request=op(t.objectStore('files'))
    t.oncomplete=()=>resolve(request?.result)
    t.onabort=t.onerror=()=>reject(t.error || Error('临时文件操作失败'))
  })
}

export async function save(blob,ctx,format) {
  const ref=uuid()
  const {job,owner,tab}=ctx
  await run(true, s=>s.put({ref,job,owner,tab,blob,xResolver:ctx.source==='x'?ctx.xResolver:undefined,expires:Date.now()+limits.ttl}))
  return {fileRef:ref,format,mime:blob.type,bytes:blob.size}
}
// A completed read survives service-worker sleep. This receipt contains no
// draft text, post URL or instruction to replay an action.
export function receipt({job,owner,tab,source,savedId,redditComments,xResolver}) {
  return run(true,s=>s.add({ref:job,job,owner,tab,source,savedId,xResolver:source==='x'?xResolver:undefined,
    comments:source==='reddit' && !!redditComments,expires:Date.now()+limits.ttl}))
}
export async function isLive(job,ctx,prefs) {
  const r=await run(false,s=>s.get(job.id))
  return r && r.job===job.id && r.owner===ctx.owner && r.tab===ctx.tab && r.source===job.source && r.savedId===job.savedId &&
    (r.source!=='reddit' || r.comments===prefs.redditComments) &&
    (r.source!=='x' || (r.xResolver||'local')===prefs.xResolver) && r.expires>Date.now()
}
export async function load(ref,ctx) {
  const row=await run(false, s=>s.get(ref))
  if (!row?.blob || row.job!==ctx.job || row.owner!==ctx.owner || row.tab!==ctx.tab || row.expires<=Date.now()) {
    throw Error('临时文件已过期或不属于当前页面，请重新读取')
  }
  return row.blob
}
export async function cleanup(key,value,owner) {
  return run(true, s=>{
    const req=s.index(key).openCursor(value)
    req.onsuccess=()=>{
      const c=req.result
      if (c) {
        if (!owner || c.value.owner===owner) c.delete()
        c.continue()
      }
    }
  })
}
// Release the old resolver's files and receipts without removing another
// source's open gallery or an independent shelf item.
export function cleanupResolver(resolver) {
  return run(true,s=>{
    const req=s.openCursor()
    req.onsuccess=()=>{
      const cursor=req.result
      if (!cursor) return
      if (cursor.value.xResolver===resolver) cursor.delete()
      cursor.continue()
    }
  })
}
export const purgeExpired=()=>cleanup('expires',IDBKeyRange.upperBound(Date.now()))
export const purgeAll=()=>run(true,s=>s.clear())
export const count=()=>run(false,s=>s.count())
