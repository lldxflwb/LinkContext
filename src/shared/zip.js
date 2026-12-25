// Small ZIP32 writer for controlled, local filenames. No arbitrary paths,
// remote services, executable files, nested archives, or platform links.
import {check,limits} from './util.js'

const utf8=new TextEncoder()
const crcTable=Uint32Array.from({length:256},(_,seed)=>{
  let n=seed
  for (let i=0;i<8;i++) n=n&1?(n>>>1)^0xedb88320:n>>>1
  return n>>>0
})
function crc32(bytes) {
  let crc=0xffffffff
  for (const byte of bytes) crc=(crc>>>8)^crcTable[(crc^byte)&255]
  return (~crc)>>>0
}
function header(n) {
  const bytes=new Uint8Array(n)
  const view=new DataView(bytes.buffer)
  return {bytes,short:(offset,n)=>view.setUint16(offset,n,true),long:(offset,n)=>view.setUint32(offset,n,true)}
}
export const zipMime='application/zip'
const imageFormats=import.meta.store?{original:'image',cover:'cover'}:{original:'image',cover:'cover',frames:'frames'}
const extensions={'image/jpeg':'jpg','image/png':'png','image/gif':'gif','image/webp':'webp'}
export function zipSize(entries) {
  return 22+entries.reduce((sum,e)=>sum+76+2*utf8.encode(e.name).length+e.bytes,0)
}

// Chat delivery and an explicit offline album export have different limits.
// Raising the local export limit never enlarges an AI platform's allowance.
export const localZip=(spec,read,signal,progress)=>writeZip(spec,read,signal,progress,40)
export const albumZip=(spec,read,signal,progress)=>writeZip(spec,read,signal,progress,101)

async function writeZip(spec,read,signal,progress,limit) {
  const {members,name}=spec
  if (spec.mime!==zipMime || !/^context(?:-\d+)?\.zip$/.test(name) ||
      !Array.isArray(members) || members.length<1 || members.length>limit ||
      !Number.isSafeInteger(spec.maxBytes) || !Number.isSafeInteger(spec.maxEntries) ||
      members[0]?.name!=='context.md' || members[0].format!=='markdown' || members[0].mime!=='text/markdown' ||
      members.some(e=>!e || typeof e.name!=='string') ||
      !Number.isSafeInteger(spec.bytes) || spec.bytes!==zipSize(members) ||
      spec.bytes>limits.total || spec.bytes>spec.maxBytes || members.length>spec.maxEntries) throw Error('压缩包清单无效或超限')
  const names=new Set()
  for (const [i,entry] of members.entries()) {
    const doc=i===0
    const match=doc?null:entry.name.match(/^post-\d+-([a-z]+)-\d+(?:-\d+)?\.([a-z]+)$/)
    if ((!doc && (!match || match[1]!==imageFormats[entry.format] || match[2]!==extensions[entry.mime])) || names.has(entry.name) ||
        !Number.isSafeInteger(entry.bytes) || entry.bytes<=0 || entry.bytes>(doc?limits.document:limits.image)) {
      throw Error('压缩包只允许资料文档和本次选择的图片')
    }
    names.add(entry.name)
  }
  const body=[],index=[]
  let offset=0,dirSize=0
  for (const [i,entry] of members.entries()) {
    const doc=i===0
    check(signal)
    const file=await read(entry,signal,ratio=>progress?.((i+ratio)/members.length))
    check(signal)
    if (file.size!==entry.bytes || file.name!==entry.name || file.type!==entry.mime) throw Error('压缩包资料已改变')
    const bytes=new Uint8Array(await file.arrayBuffer())
    const checksum=crc32(bytes)
    let content=bytes,method=0
    if (doc && bytes.length>128 && typeof CompressionStream!=='undefined') {
      const stream=file.stream().pipeThrough(new CompressionStream('deflate-raw'))
      const compressed=new Uint8Array(await new Response(stream).arrayBuffer())
      if (compressed.length<bytes.length) { content=compressed;method=8 }
    }
    check(signal)
    const path=utf8.encode(entry.name)
    const local=header(30),central=header(46)
    local.long(0,0x04034b50)
    central.long(0,0x02014b50)
    central.short(4,20)
    for (const [record,start] of [[local,4],[central,6]]) {
      record.short(start,20)
      record.short(start+2,0x0800)
      record.short(start+4,method)
      record.short(start+8,0x2821)
      record.long(start+10,checksum)
      record.long(start+14,content.length)
      record.long(start+18,bytes.length)
      record.short(start+22,path.length)
    }
    central.long(42,offset)
    body.push(local.bytes,path,content)
    index.push(central.bytes,path)
    offset+=30+path.length+content.length
    dirSize+=46+path.length
  }
  const end=header(22)
  end.long(0,0x06054b50)
  end.short(8,members.length)
  end.short(10,members.length)
  end.long(12,dirSize)
  end.long(16,offset)
  progress?.(1)
  return new File([...body,...index,end.bytes],name,{type:zipMime})
}
