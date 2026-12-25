import {localZip,albumZip} from './zip.js'
import {limits,check,rpc} from './util.js'

export async function readFile(spec,signal,progress) {
  check(signal)
  if (spec.format==='zip') return localZip(spec,readFile,signal,progress)
  if (spec.format==='markdown') {
    if (spec.mime!=='text/markdown' || !/^context(?:-\d+)?\.md$/.test(spec.name) ||
        typeof spec.content!=='string' || !spec.content || spec.bytes>limits.document) throw Error('资料文档无效或过大')
    const file=new File([spec.content],spec.name,{type:spec.mime})
    if (file.size!==spec.bytes) throw Error('资料文档与预览不一致')
    progress?.(1)
    return file
  }
  if (import.meta.store && (!['cover','original'].includes(spec.format) || !spec.mime?.startsWith('image/'))) throw Error('图文版仅支持图片与文档')
  if (!Number.isSafeInteger(spec.bytes) || spec.bytes<=0 || spec.bytes>(import.meta.store || spec.mime?.startsWith('image/') ? limits.image : limits.video)) throw Error('临时文件大小异常')
  const parts=[]
  for (let offset=0;offset<spec.bytes;offset+=limits.part) {
    check(signal)
    const data=await rpc('part',{job:spec.job,ref:spec.fileRef,offset})
    check(signal)
    const raw=atob(data)
    if (raw.length!==Math.min(limits.part,spec.bytes-offset)) throw Error('传输中断，请重新读取')
    const bytes=new Uint8Array(raw.length)
    for (let i=0;i<raw.length;i++) bytes[i]=raw.charCodeAt(i)
    parts.push(bytes)
    progress?.((offset+bytes.length)/spec.bytes)
  }
  return new File(parts,spec.name,{type:spec.mime})
}

export async function download(spec,signal) {
  const file=await readFile(spec,signal)
  saveFile(file,signal)
}
export async function downloadAlbum(spec,signal,progress) {
  const file=await albumZip(spec,readFile,signal,progress)
  saveFile(file,signal)
}
function saveFile(file,signal) {
  check(signal)
  const url=URL.createObjectURL(file)
  const a=document.createElement('a')
  a.href=url
  a.download=file.name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
