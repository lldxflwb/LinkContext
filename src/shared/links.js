import {active,sources} from './registry.js'

// An anchor and the printed text at the same location are a single link.
const urlPattern = /(?:https?:\/\/|(?<![\w.@/:-])(?:[a-z0-9-]+\.)+[a-z]{2,}\/)[^\s\u3000<>\u200B\u2028\u2029"'`，。、！？；：‘’“”（）【】《》\u4e00-\u9fff]+/gi
const fileListPattern = /^【引用附件清单】(?:\n│[ \t]+资料[ \t]+\d+[^\n]*)+/gm
const blockPattern = /^【引用资料开始 · (\d+)】\n来源[ \t]+(https?:\/\/[^\s]+|手动选取的本地图片)[^\n]*\n[\s\S]*?^【引用资料结束 · \1】(?=\n|$)/gm

export function matchLink(value, rules=sources, prefs) {
  if (typeof value !== 'string' || value.length > 4096 || /[\0-\x1f\\]/.test(value)) return null
  const normalized = /^https?:\/\//i.test(value) ? value : 'https://' + value
  let url
  try { url = new URL(normalized) } catch { return null }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null
  for (const rule of rules) {
    if (!active(prefs,rule.id) || !rule.match(url.href)) continue
    const item = rule.normalize(url.href)
    if (item && typeof item.id === 'string' && item.id && item.url) {
      return {key:rule.id+':'+item.id, source:rule.id, id:item.id, url:item.url, original:url.href,
        ...(item.openUrl && item.openUrl!==item.url?{openUrl:item.openUrl}:{})}
    }
  }
  return null
}

export function scanLinks(text, anchors=[], prefs, rules=sources) {
  const included = new Set()
  const ranges = []
  for (const m of text.matchAll(blockPattern)) {
    // Ignore intact quote blocks even if their adapter was disabled after
    // the draft was made. Nested links are never a new user request.
    ranges.push([m.index,m.index+m[0].length])
    const ref = matchLink(m[2],rules,prefs)
    if (ref) included.add(ref.key)
    if (ref) for (const alias of m[0].matchAll(/^(?:原文|同一来源)[ \t]+(https?:\/\/[^\s]+)$/gm)) {
      const other=matchLink(alias[1],rules,prefs)
      if (other?.source===ref.source) included.add(other.key)
    }
  }
  for (const m of text.matchAll(fileListPattern)) ranges.push([m.index,m.index+m[0].length])
  const entries = anchors.map(a=>({index:a.index,url:a.url,end:a.end ?? a.index}))
  // Convert ASCII separators between URLs to one space, keeping rich-link
  // offsets unchanged. '?' inside an ordinary URL is deliberately not split.
  const separated=text.replace(/[,;|](?=https?:\/\/|(?:[a-z0-9-]+\.)+[a-z]{2,}\/)/gi,' ')
  for (const m of separated.matchAll(urlPattern)) {
    if (anchors.some(x=>m.index>=x.index && m.index<x.end)) continue
    let value=m[0]
    if (/^(?:https?:\/\/)?github\.com\/[\w.-]+\/[\w.-]+\/blob\/[^?#]*$/i.test(value)) {
      const tail=separated.slice(m.index+value.length,m.index+4096)
      if (/^[\u4e00-\u9fff]/.test(tail)) value+=tail.match(/^[\w\u4e00-\u9fff./%~+#-]*/)[0]
    }
    // Chrome copies search URLs with decoded CJK text. Retain only the
    // selected work ID, never the search phrase, in the source request.
    if (/^(?:https?:\/\/)?(?:www\.)?douyin\.com\/search\/[^?#]*$/i.test(value)) {
      const tail=separated.slice(m.index,m.index+4096).match(/^[^\s<>"'，。！？；：‘’“”（）【】《》]+/u)?.[0]
      if (tail && /[?&]modal_id=\d{5,32}\b/.test(tail)) value=tail
    }
    entries.push({index:m.index,url:value.replace(/[.,!?:;\]}）)]+$/u,''),end:m.index+value.length})
  }
  const result=[],byKey=new Map()
  for (const {index,url} of entries.sort((a,b)=>a.index-b.index)) {
    if (ranges.some(([start,end])=>index>=start && index<end)) continue
    const ref = matchLink(url,rules,prefs)
    if (ref && !included.has(ref.key)) {
      result.push(ref)
      byKey.set(ref.key,ref)
      included.add(ref.key)
    } else if (ref?.openUrl && byKey.has(ref.key)) byKey.get(ref.key).openUrl??=ref.openUrl
  }
  return result
}

export function blockCount(text) {
  return Math.max(0,...Array.from(text.matchAll(blockPattern),m=>Math.min(9999,Number(m[1]))))
}

// Accept an app's complete share caption in the source tester. A caption
// containing multiple different posts must not silently pick just one.
export function sharedLink(text,rule) {
  const hits=scanLinks(text,[],undefined,[rule])
  return hits.length===1?hits[0]:null
}
