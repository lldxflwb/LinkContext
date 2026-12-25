import {createTarget} from './common.js'
import {geminiMeta} from './gemini-meta.js'

export const gemini=createTarget(geminiMeta,{
  label:'Gemini · Quill',
  root:'input-area-v2',
  editor:'rich-textarea .ql-editor[contenteditable="true"]:not(.ql-clipboard)',
  button:'send-button button,button.send-button,button[aria-label*="发送"],button[aria-label*="提交"],button[aria-label*="Send" i],button[data-test-id="send-button"],button[mattooltip*="发送"]',
  validButton:(btn,label)=>/send|submit|发送|提交/i.test(label) || btn.matches('button.send-button:not(.stop),[data-test-id="send-button"]'),
  types:['image/jpeg','image/png','image/webp','image/gif',...import.meta.store?[]:['video/mp4'],'text/markdown','application/zip'],
  zip:{maxEntries:10,maxBytes:100000000,notice:'ZIP 包含文档和图片，最多 10 项、100 MB。'},
  maxFiles:10,video:import.meta.store ? [] : ['mp4','frames'],
  sent:'user-query,user-query-content,.user-query-container,[data-test-id="user-query"]'
})
