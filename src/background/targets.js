import {moreTargets} from '../targets/more-meta.js'
import {active,getSettings} from '../shared/registry.js'

let queue=Promise.resolve()
export function refreshTargets() {
  const update=async()=>{
    const registered=await chrome.scripting.getRegisteredContentScripts()
    const prefs=await getSettings()
    for (const site of moreTargets) {
      const id='lc-'+site.id
      const enabled=active(prefs,site.id) && await chrome.permissions.contains({origins:site.origins})
      const prev=registered.find(r=>r.id===id)
      if (enabled) {
        const rule={id,matches:site.origins,runAt:'document_start',js:['content.js'],persistAcrossSessions:true}
        if (!prev) await chrome.scripting.registerContentScripts([rule])
        else if (prev.matches.slice().sort().join()!==site.origins.slice().sort().join()) await chrome.scripting.updateContentScripts([rule])
      } else if (prev) await chrome.scripting.unregisterContentScripts({ids:[id]})
    }
  }
  queue=queue.catch(()=>{}).then(update)
  return queue
}
