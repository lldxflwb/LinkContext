import {createTarget} from './common.js'
import {moreTargets} from './more-meta.js'
import {visible} from './editor.js'

const send='button[aria-label*="发送"],button[aria-label*="send" i],button[data-testid="send-button"],button[type="submit"],[role="button"][aria-label="发送"],[role="button"][aria-label^="Send" i]'
const rich=':is([contenteditable="true"],[contenteditable=""],[contenteditable="plaintext-only"])'
const specs={
  kimi:{
    editor:'.chat-input-editor[contenteditable="true"],.chat-input-editor '+rich+',.chat-input [data-lexical-editor="true"],.chat-input textarea,[data-testid="chat-input"] '+rich,
    root:'.chat-input,.chat-input-container,.chat-input-wrapper,form,[data-testid="chat-input"]',
    button:'.send-button-container .send-button,button.send-button,.send-button-container[role="button"],.send-button-container:not(:has(button))',
    sent:'.chat-content-item-user,.chat-content-item.user,.segment-user,.chat-item-user,[data-role="user"]'
  },
  deepseek:{
    editor:'textarea#chat-input,textarea[placeholder*="DeepSeek" i],textarea[placeholder*="发送消息"],textarea[placeholder*="Message" i],textarea[data-testid="chat-input"]',
    root:'.chat-input-container,.ds-input-wrapper,[data-testid="chat-input-container"],.chat-input,form',
    button:'[role="button"][data-testid="send-button"],.ds-icon-button[aria-label*="发送"],.ds-icon-button[aria-label*="send" i]',
    sent:'[data-role="user"],[data-message-author-role="user"],[data-testid="user-message"],.ds-message--user'
  },
  doubao:{
    editor:'textarea[data-testid="chat_input_input"],[data-testid="chat_input_input"]'+rich+',[data-testid="chat_input_input"] '+rich+',textarea[placeholder*="豆包"],textarea[placeholder*="发送消息"],textarea[placeholder^="发消息"],[data-slate-editor="true"]'+rich+',[data-testid="chat_input"] '+rich,
    root:'[data-testid="chat_input"],[data-testid="chat_input_container"],[class*="chat-input-container"],[class*="input-area"],form',
    button:'[data-testid="send_button"],[data-testid="chat_input_send_button"],[data-testid="send_message_button"]',
    sent:'[data-testid="send_message"],[data-message-role="user"],[data-testid="user_message"],[data-testid="message_text_content"][data-role="user"]'
  },
  grok:{
    editor:'form textarea,textarea[placeholder*="Grok" i],.tiptap.ProseMirror[contenteditable="true"],form .ProseMirror[contenteditable="true"],textarea[placeholder*="What do you want" i]',
    root:'form,[data-testid="composer"],[class*="query-bar"],[class*="composer"]',
    button:'button[aria-label^="Submit" i],button[aria-label="提交"],button[data-testid="submit-button"]',
    sent:'[data-testid="user-message"],[data-message-author-role="user"],.message-bubble.user,[data-author="user"]'
  },
  aistudio:{
    editor:'ms-prompt-input-wrapper textarea,ms-prompt-input textarea,ms-autosize-textarea textarea,ms-prompt-input-wrapper '+rich+',ms-prompt-input '+rich+',textarea[aria-label*="prompt" i]',
    root:'ms-prompt-input-wrapper,ms-prompt-input,ms-chat-input,ms-prompt-box,form',
    button:'ms-run-button button,button[aria-label^="Run" i],button[aria-label^="运行"]',
    sent:'ms-chat-turn.user,ms-chat-turn[data-turn-role="user"],ms-chat-turn .user-prompt-container,[data-role="user"]',
    shortcut:'mod-enter'
  },
  claude:{
    editor:'div.ProseMirror[contenteditable="true"],[data-testid="chat-input"][contenteditable="true"],[data-testid="chat-input"] '+rich+',textarea[placeholder*="Claude" i]',
    root:'form,fieldset,[data-testid="chat-input-container"],[data-testid="chat-input-wrapper"],[class*="composer"]',
    button:'button[data-testid="send-button"],button[aria-label^="Send message" i],button[aria-label^="发送消息"]',
    sent:'[data-testid="user-message"],[data-message-author-role="user"],[data-is-user-message="true"]'
  }
}

function editorFor(spec) {
  const candidates=[]
  for (const editor of document.querySelectorAll(spec.editor)) {
    if ((!editor.isContentEditable && !editor.matches('textarea:enabled:not([readonly])')) ||
        !visible(editor) || editor.closest('dialog,[role="dialog"],[role="search"],[role="searchbox"],nav,aside,header,.ql-clipboard,[data-testid*="search" i]') ||
        editor.matches('[aria-label*="search" i],[placeholder*="search" i],[placeholder*="搜索"]') ||
        /反馈|举报|意见|建议内容|验证码|feedback|report abuse|custom instructions|system prompt/i.test([editor.placeholder,editor.ariaLabel].join(' '))) continue
    let root=editor.closest(spec.root)
    // Layout wrappers change frequently. Stay inside a single composer,
    // do not infer sending controls from a neighbouring conversation.
    let near=null
    for (let node=editor.parentElement,depth=0;node && depth<7;node=node.parentElement,depth++) {
      if (node.matches('html,body,main,[role="main"],[role="dialog"],section[aria-label*="history" i]') ||
        [...node.querySelectorAll('textarea,'+rich)].some(e=>visible(e) && !e.contains(editor) && !editor.contains(e))) break
      if (node.querySelector('input[type=file]') && !near) near=node
      if (node.querySelector(spec.button)) {
        near=node
        break
      }
      if (node.matches('form')) break
    }
    if (near && (!root || (!root.querySelector(spec.button) && near.contains(root)))) root=near
    root ||= editor.parentElement
    if (!root || !visible(root) || root.matches('body,html,main') || root.querySelector(spec.sent) ||
        root.querySelector('input[type="password"],input[autocomplete="one-time-code"]')) continue
    candidates.push({editor,root})
  }
  const focused=candidates.filter(c=>c.editor.contains(document.activeElement))
  return focused.length===1?focused[0]:candidates.length===1?candidates[0]:null
}

export const moreAdapters=moreTargets.map(meta=>{
  const spec={...specs[meta.id]}
  const known=spec.button
  spec.button=send+','+known
  const validButton=(btn,label)=>{
    if (btn.matches('[data-state="loading"],[class*="stop-button"],[aria-pressed="true"]') ||
        /验证码|反馈|邮箱|登录|举报|verification|feedback|email|sign in|log in|report abuse/i.test(label)) return false
    if (btn.matches(known) || /(?:send|submit|发送|提交)/i.test(label)) return true
    return btn.matches('button[type="submit"]') && /^(?:发送|提交|send|submit)$/i.test(btn.innerText.trim())
  }
  return createTarget(meta,{...spec,validButton,locate:()=>editorFor(spec),label:meta.name+' · 网页输入框',
    types:['image/jpeg','image/png','image/webp','image/gif','text/markdown'],
    maxFiles:10,video:import.meta.store ? [] : ['frames']})
})
