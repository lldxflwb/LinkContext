import {adapters} from './index.js'
import {effective,getSettings} from '../shared/registry.js'
import {visible} from './editor.js'

// This one-shot entry point never starts a controller, takes a snapshot,
// listens for input, uploads anything or changes the active editor.
export async function inspect() {
  const target=adapters.find(a=>a.match(location))
  if (!target || window!==top) return null
  const prefs=effective(await getSettings(),target.id)
  const result=target.inspect(target.findEditor(),prefs.presentation,prefs.fallbackInline)
  if (!result.found) {
    // Only structural hints. Do not report page text, placeholders or values.
    const describe=node=>{
      const tags=[]
      const props=[node.isContentEditable?'可编辑':'',node.matches(':disabled,[readonly]')?'不可写':'',
        !node.getClientRects().length?'无布局':'',node.closest('[hidden],[inert],[aria-hidden="true"]')?'已隐藏':'',
        node.closest('dialog,[role="dialog"]')?'弹窗':'',!visible(node)?'不可见':''].filter(Boolean)
      for (let i=0;node && i<6;i++,node=node.parentElement) {
        if (node.matches('body,html,main')) break
        const classes=[...node.classList].map(v=>v.split(/(?:__|-[A-Z\d][a-zA-Z0-9]{4,})/)[0]).filter(v=>/^[a-z_-]{2,40}$/i.test(v) &&
          /input|chat|editor|prompt|message|prosemirror|composer|tiptap|query-bar|textarea|slate/i.test(v)).slice(0,2)
        const tag=/^(?:[a-z]+|ms-[a-z-]+|rich-textarea|input-area-v2)$/i.test(node.localName)?node.localName:'element'
        const testId=node.dataset.testid||''
        const key=/^(?:chat|message|input|editor|prompt)[a-z_-]{0,42}$/i.test(testId)?'['+testId+']':''
        tags.push([tag,...classes].join('.')+key)
      }
      return [tags.join(' ‹ '),...props].join(' · ')
    }
    result.structure=Array.from(document.querySelectorAll('textarea,[role="textbox"],[contenteditable]:not([contenteditable="false"]),[data-testid="chat_input_input"]'))
      .filter(el=>!el.closest('form[action*="login"],nav,[role=search],aside') && !el.matches('input')).slice(0,4).map(describe)
  }
  return result
}
