export function stop(reason = '操作已取消') {
  return new DOMException(reason, 'AbortError')
}
export function check(signal) {
  if (signal?.aborted) throw signal.reason ?? stop()
}
export function delay(ms,signal) {
  check(signal)
  return new Promise((resolve,reject)=>{
    const timer = setTimeout(()=>{ signal?.removeEventListener('abort',abort); resolve() },ms)
    function abort() { clearTimeout(timer); reject(signal.reason ?? stop()) }
    signal?.addEventListener('abort',abort,{once:true})
  })
}
export async function until(fn, timeout, message, signal, interval = 100) {
  const end = Date.now()+timeout
  do {
    check(signal)
    const value = await fn()
    if (value) return value
    await delay(interval,signal)
  } while (Date.now() < end)
  throw Error(message)
}
export function failure(e) {
  if (e?.name === 'TimeoutError') return '读取超时，请稍后重试'
  if (e?.message?.includes('Extension context invalidated')) return '扩展已重新加载，请刷新当前页面'
  if (/message (?:port|channel)|Receiving end|Could not establish|connection/i.test(e?.message)) return '扩展后台已中断，请重试。不会自动重新上传。'
  return String(e?.message || '操作失败，请重试').slice(0,230)
}
export function size(n) {
  return n >= 1048576 ? (n/1048576).toFixed(1) + ' MB' : Math.max(1,Math.round(n/1024)) + ' KB'
}
export function formatDate(value) {
  if (!value || isNaN(Date.parse(value))) return ''
  return new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'short',day:'numeric'}).format(new Date(value))
}
export const uuid = () => crypto.randomUUID()
export const isId = x => typeof x === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x)
export const MB = 1024*1024
export const limits = { image: 20*MB, video: import.meta.store ? 0 : 96*MB, document: 8*MB, total: 128*MB, part: 384*1024, ttl: 15*60*1000, maxLinks: 8 }

export async function rpc(type, params = {}) {
  let response
  try { response = await chrome.runtime.sendMessage({channel:'linkcontext', type, ...params}) }
  catch(e) { throw Error(failure(e)) }
  if (!response?.ok) throw Error(response?.error || '后台未响应，请重试')
  return response.value
}
