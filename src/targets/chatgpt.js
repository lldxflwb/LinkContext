import {createTarget} from './common.js'
import {chatgptMeta} from './chatgpt-meta.js'

export const chatgpt=createTarget(chatgptMeta,{
  label:'ChatGPT · ProseMirror',
  root:'form[data-composer-placement]',
  editor:'[data-composer-markdown][contenteditable="true"],.ProseMirror[contenteditable="true"]',
  button:'button[data-testid="send-button"],button#composer-submit-button,button[aria-label*="发送"],button[aria-label*="Send" i],button[type="submit"]',
  validButton:(btn,label)=>/send|发送|提交/i.test(label) || (btn.id==='composer-submit-button' && !label.trim()) || (btn.type==='submit' && /^(发送|send)$/i.test(btn.innerText.trim())),
  types:['image/jpeg','image/png','image/webp','image/gif','text/markdown','application/zip'],
  zip:{maxEntries:40,maxBytes:128*1024*1024,notice:'ZIP 需要当前对话具备解压和分析文件的能力。'},
  maxFiles:10,video:import.meta.store ? [] : ['frames'],
  sent:'[data-message-author-role="user"],[data-turn="user"]'
})
