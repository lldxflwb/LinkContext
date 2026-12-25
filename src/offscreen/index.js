import {frames,thumbnail} from './frames.js'
import {load,save} from '../background/vault.js'
import {failure,check} from '../shared/util.js'

const jobs=new Map()
async function handle(msg) {
  const {op,job,ref,owner,tab,source,xResolver}=msg
  if (op==='cancel') { jobs.get(job)?.abort(); return }
  const ctrl=new AbortController()
  jobs.set(job,ctrl)
  const signal=AbortSignal.any([ctrl.signal,AbortSignal.timeout(40000)])
  const ctx={job,owner,tab,source,xResolver}
  try {
    const blob=await load(ref,ctx)
    if (op==='thumbnail') return await thumbnail(blob)
    if (op==='frames') {
      const sheet=await frames(blob,signal)
      check(signal)
      const preview=await thumbnail(sheet)
      check(signal)
      return {preview,variant:await save(sheet,ctx,'frames')}
    }
    throw Error('未知媒体操作')
  } finally { if (jobs.get(job)===ctrl) jobs.delete(job) }
}

chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
  if (msg?.channel!=='linkcontext-local-media' || sender.id!==chrome.runtime.id || sender.tab ||
      (sender.url && sender.url!==chrome.runtime.getURL('worker.js'))) return
  handle(msg).then(value=>respond({ok:true,value}),e=>respond({ok:false,error:failure(e)}))
  return true
})
