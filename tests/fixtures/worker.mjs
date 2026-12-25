// This entry replaces the worker only in the disposable local harness.
import '../../src/background/worker.js'
import {capture} from '../../src/background/shelf.js'
import {refreshTargets} from '../../src/background/targets.js'

globalThis.fixtureCapture=async(kind,src)=>{
  const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true})
  if (!tab?.url?.startsWith('https://example.org/')) throw Error('Expected a local fixture tab')
  return capture({menuItemId:'lc-'+kind,srcUrl:src,frameId:0,pageUrl:tab.url},tab)
}
globalThis.fixtureRegister=refreshTargets
