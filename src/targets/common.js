import {appendText,comparable,current,deliver,fileInputs,snapshot,supports,usable,visible} from './editor.js'
import {attachments,verifyReady,includesFilename} from './attachments.js'
import {samplePlan,forms} from '../shared/plan.js'
import {limits,until} from '../shared/util.js'

export function createTarget(meta,spec) {
  const findEditor=spec.locate||(()=>current(spec.root,spec.editor))
  const sendButton=ctx=>{
    const buttons=[...ctx.root.querySelectorAll(spec.button)].filter(visible)
    const valid=buttons.filter(b=>{
      const label=[b.getAttribute('aria-label'),b.getAttribute('data-testid'),b.title,b.getAttribute('mattooltip')].join(' ')
      if (/stop|cancel|voice|speech|microphone|dictat|停止|中止|语音|取消|麦克风|录音|听写/i.test(label)) return false
      return spec.validButton(b,label)
    })
    if (meta.optional && valid.length!==1) return null
    return valid[0]||null
  }
  function capabilities(ctx) {
    const fields=fileInputs(ctx.root,true)
    const inputs=fields.filter(el=>!el.matches(':disabled'))
    const types=spec.types.filter(type=>inputs.some(el=>supports(el,type)))
    const disabledTypes=spec.types.filter(type=>!types.includes(type) && fields.some(el=>supports(el,type)))
    const video=import.meta.store?[]:spec.video.filter(fmt=>types.includes(fmt==='mp4'?'video/mp4':'image/jpeg'))
    const send=!!sendButton(ctx) && !ctx.editor.closest('dialog,[role="dialog"]')
    return {types,disabledTypes,video,zip:spec.zip,maxFiles:spec.maxFiles,maxImage:limits.image,maxVideo:limits.video,maxText:60000,
      attach:types.length>0,send,ready:usable(sendButton(ctx)),text:ctx.editor.isContentEditable||ctx.editor.matches('textarea')}
  }
  const target={
    ...meta,findEditor,sendButton,capabilities,snapshot,attachments,appendText,shortcut:spec.shortcut,
    maySend:node=>!!node?.closest?.(spec.button),
    async attachFiles(ctx,files,callback) {
      // Hand one file to the site, then wait for a verified chip before continuing.
      for (const file of files) { deliver(ctx,file); await callback(file) }
    },
    verifyReady(ctx,baseline,file,signal,guard,timeout,draftOnly=false) {
      return verifyReady(ctx,sendButton,baseline,file,signal,guard,timeout,draftOnly)
    },
    prepareSentCheck() {
      return new Set(document.querySelectorAll(spec.sent))
    },
    sendOnce(ctx) {
      const btn=sendButton(ctx)
      if (!usable(btn)) throw Error('发送按钮不可用')
      btn.click()
      return {requested:true}
    },
    async verifySent(ctx,prior,expected,signal,documentName) {
      // Ignore existing messages. A cleared composer or loading animation
      // by itself is not evidence that the message appeared in the thread.
      const normalized=s=>comparable(s).replace(/\s/g,'')
      const intended=normalized(expected)
      return until(()=>{
        const next=findEditor()
        if (next && snapshot(next.editor).text.trim()) return false
        for (const turn of document.querySelectorAll(spec.sent)) {
          if (prior.has(turn) || !visible(turn)) continue
          const shown=normalized(turn.innerText||'')
          if (!intended || !shown.includes(intended)) continue
          if (documentName) {
            // The user's question is unchanged in Markdown mode. Confirmation
            // also requires the planned document on the *new* message.
            const labels=Array.from(turn.querySelectorAll('[title],[aria-label],[data-file-name],[data-filename],[mattooltip]'),
              n=>[n.title,n.ariaLabel,n.dataset.fileName,n.dataset.filename,n.getAttribute('mattooltip')].join(' '))
            if (!includesFilename(labels.join(' '),documentName) &&
                (expected.includes(documentName) || !includesFilename(turn.innerText||'',documentName))) continue
          }
          return {confirmed:true}
        }
        return false
      },16000,'已请求发送，但无法确认结果。请查看对话，不会自动重发。',signal,250)
    },
    inspect(ctx,presentation,fallbackInline) {
      if (!ctx) return {id:meta.id,found:false,roots:document.querySelectorAll(spec.root).length}
      const caps=capabilities(ctx)
      const sample=samplePlan(caps,presentation,fallbackInline)
      const fields=fileInputs(ctx.root)
      const summarize=el=>[el.localName,...['id','data-testid','type'].map(k=>el.getAttribute(k)).filter(v=>v && /^[a-z-]{1,50}$/i.test(v))].join(' · ')
      return {id:meta.id,found:true,caps,editor:spec.label,scope:ctx.root.localName,
        fields:fields.map(f=>[summarize(f),f.multiple?'多选':'单选',f.accept?f.accept.slice(0,90):'通用',f.matches('[hidden]')?'hidden':''].filter(Boolean).join(' · ')),inputs:fields.length,video:caps.video,button:sendButton(ctx)?summarize(sendButton(ctx)):'',
        presentation:sample.presentation,notice:[sample.notice,sample.videoNotice].filter(Boolean).join(' '),
        formats:sample.files.map(f=>forms[f.format]),issues:sample.issues,
        buttons:[...ctx.root.querySelectorAll('button')].filter(visible).map(summarize).slice(-10)}
    }
  }
  return target
}
