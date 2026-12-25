// 目标站沿用普通 contenteditable 的通用实现时可以直接替换这些选择器。
// 生产注册时将元信息与实现分开，后台仅需要元信息。
import {createTarget} from '../src/targets/common.js'
import {demoMeta} from './target-meta.js'
export const demoTarget=createTarget(demoMeta,{
  label:'模拟对话 · 可编辑输入框',
  root:'form[data-composer-placement]',
  editor:'.ProseMirror[contenteditable="true"]',
  button:'button[data-testid="send-button"]',
  validButton:btn=>btn.dataset.testid==='send-button',
  types:['image/jpeg','image/png','image/webp','text/markdown'],video:['frames'],maxFiles:4,
  sent:'[data-message-author-role="user"]'
})
// 特殊编辑器可直接提供同名方法或覆盖 createTarget 的结果。发送只能由调度器调用。
// 若不能可靠检测发送入口或回执，请在 capabilities 中明确返回 send:false。
