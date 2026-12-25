import {active,getSettings,preferences,effective} from '../shared/registry.js'
import {failure,rpc,uuid,limits,stop} from '../shared/util.js'
import {scanLinks} from '../shared/links.js'
import {plan} from '../shared/plan.js'
import {snapshot,sameText} from '../targets/editor.js'
import {sameAttachments} from '../targets/attachments.js'
import {download} from '../shared/parts.js'
import {Delivery} from './delivery.js'
import {Panel} from './panel.js'
import {Drafts} from './drafts.js'

const owns=(ctx,event)=>ctx && (ctx.editor===event.target || ctx.editor.contains(event.target))
const block=event=>{event.preventDefault();event.stopImmediatePropagation()}

export class Controller {
  constructor(target) {
    this.target=target
    this.prefs=preferences()
    this.canIntercept=document.readyState==='loading'
    this.ctx=null
    this.task=null
    this.partial=null
    this.entries=[]
    this.drafts=new Drafts()
    this.route=location.href
    this.panel=new Panel(this)
    this.version=''
    this.destroyed=false
    this.life=new AbortController()
  }
  get mode() { return effective(this.prefs,this.target.id) }
  get presentation() { return this.presentationOverride || this.mode.presentation }
  get passive() { return this.mode.mode==='ask' && this.entries.some(e=>!e.skip && !e.opted) }
  get deferred() { return this.passive || (this.mode.mode==='auto' && this.entries.some(e=>!e.skip && !e.opted)) }
  enabled() { return !this.destroyed && this.loaded && active(this.prefs,this.target.id) }
  snapshot() { return snapshot(this.ctx.editor) }
  currentPlan() {
    return plan(this.entries,this.target.capabilities(this.ctx),this.snapshot().text,this.target.attachments(this.ctx),
      this.presentation,this.mode.fallbackInline || this.presentationOverride==='inline')
  }
  changePresentation(value) {
    if (this.task || this.partial || this.unknown || !['inline','markdown'].includes(value)) return
    this.presentationOverride=value
    this.error=''
    this.render()
  }
  acknowledgeDraft(add) {
    if (!this.draftCheck) return
    this.drafts.reviewed=this.draftCheck.id
    this.draftCheck=null
    if (!add) this.manual('已交回原站，请核对附件后自行发送。')
    else this.sync(true)
  }
  async start() {
    const listen=(type,fn)=>window.addEventListener(type,fn,{capture:true,signal:this.life.signal})
    for (const type of ['keydown','click','submit']) listen(type,e=>this.intercept(e))
    for (const type of ['beforeinput','input','compositionstart','compositionend','paste','drop','change']) listen(type,e=>this.edited(e))
    listen('visibilitychange',()=>{
      if (document.hidden) this.interrupt('已离开当前标签页，任务已取消')
      else this.sync()
    })
    listen('pagehide',()=>this.reset())
    listen('pageshow',()=>this.sync())
    listen('popstate',()=>this.sync())
    listen('hashchange',()=>this.sync())
    listen('resize',()=>this.panel.position())
    listen('scroll',()=>this.panel.position())
    chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
      if (sender.id!==chrome.runtime.id || sender.tab || msg?.channel!=='linkcontext-event') return
      if (msg.type==='probe') respond(this.target.inspect(this.target.findEditor(),this.mode.presentation,this.mode.fallbackInline))
      if (msg.type==='progress') {
        const entry=this.entries.find(e=>e.job===msg.job && e.status==='reading')
        if (entry) {entry.progress=msg.message;this.render()}
      }
      if (msg.type==='permission') this.entries.filter(e=>e.status==='permission' && !e.skip && e.opted).forEach(e=>this.read(e))
      if (msg.type==='revoked') {
        this.interrupt('站点权限已移除，已停止当前任务。')
        if (!this.partial && !this.unknown) {
          this.clearEntries()
          this.sync(true)
        }
      }
    })
    chrome.storage.onChanged.addListener((changes,area)=>{
      if (!changes.settings || area!=='local') return
      const prev=this.mode.mode
      this.prefs=preferences(changes.settings.newValue)
      this.presentationOverride=null
      this.interrupt('发送设置或规则已改变，任务已取消')
      if (prev!==this.mode.mode && !this.partial && !this.unknown) this.clearEntries()
      if (!this.enabled()) this.reset()
      else {this.version='';this.sync(true);this.render()}
    })
    this.prefs=await getSettings()
    this.loaded=true
    this.poll=setInterval(()=>{
      if (!chrome.runtime?.id) {
        this.destroyed=true
        clearInterval(this.poll)
        this.life.abort()
        this.reset()
        return
      }
      this.sync()
    },450)
    this.sync(true)
  }
  reset() {
    clearTimeout(this.scanTimer)
    clearTimeout(this.tipTimer)
    this.pasteIntent=null
    this.task?.ctrl.abort(stop())
    this.task=null
    this.partial=null
    this.drafts=new Drafts()
    this.draftCheck=null
    this.presentationOverride=null
    this.unknown=false
    this.version=''
    this.dismissed=false
    this.tip=''
    this.error=''
    this.composing=false
    this.ctx=null
    this.clearEntries()
    this.panel.hide()
  }
  dispose(e) {
    clearTimeout(e.timer)
    clearTimeout(e.expiry)
    if (e.job && chrome.runtime?.id) rpc('cancel',{job:e.job}).catch(()=>{})
    e.job=null
  }
  clearEntries() {
    this.entries.forEach(e=>this.dispose(e))
    this.entries=[]
  }
  sync(force=false) {
    if (!this.enabled() || !document.documentElement || this.bypass) return
    if (this.task?.requested) {this.panel.position();return}
    const next=this.target.findEditor()
    if (location.href!==this.route || next?.editor!==this.ctx?.editor || next?.root!==this.ctx?.root) {
      const pending=!!this.task || !!this.partial
      const handed=this.task?.handed || this.partial?.handed
      this.reset()
      this.ctx=next
      this.route=location.href
      if (pending && next) this.toast('对话或提问框已切换，已取消原任务。'+(handed?'已交给原站的文件不会撤回。':''))
    }
    if (!this.ctx || this.composing) return
    if (this.task) {
      if (!this.task.checkingText) {
        try { this.task.guard() } catch(e) { this.interrupt(failure(e)) }
      }
      this.panel.position()
      return
    }
    const now=this.snapshot()
    if (this.partial) {
      if (now.text.trim()==='' && !this.unknown) {
        this.partial=null
        this.clearEntries()
        this.error=''
      } else {this.panel.position();return}
    }
    if (this.unknown) { this.panel.position();return }
    const caps=this.target.capabilities(this.ctx)
    const chips=this.target.attachments(this.ctx)
    const marker=JSON.stringify([caps.send,caps.types,caps.disabledTypes,caps.maxFiles,chips.map(c=>[c.id,c.name,c.failed,c.ready,c.busy])])
    if (!force && now.version===this.version && marker===this.capMarker) {this.panel.position();return}
    this.capMarker=marker
    const {refs,check}=this.drafts.reconcile(scanLinks(now.text,now.anchors,this.prefs),chips,this.mode.mode==='auto')
    this.draftCheck=check
    if (!refs.length || !refs.some(r=>this.entries.some(e=>e.key===r.key))) this.presentationOverride=null
    if (this.version!==now.version) {
      this.version=now.version
      this.error=''
    }
    const map=new Map(this.entries.map(e=>[e.key,e]))
    const previous=this.entries
    this.entries=refs.map((ref,i)=>{
      const e=map.get(ref.key)
      if (e && e.url===ref.url) return e
      this.dismissed=false
      return {...ref,status:'new',selection:{},skip:false,expanded:false,approved:false}
    })
    previous.filter(e=>!this.entries.includes(e)).forEach(e=>this.dispose(e))
    for (const [i,e] of this.entries.entries()) {
      if (e.skip || e.status!=='new') continue
      if (i>=limits.maxLinks) { e.status='error'; e.error='单次最多自动读取 '+limits.maxLinks+' 个来源，请分批处理'; continue }
      if (this.mode.mode==='confirm' && !e.timer) e.timer=setTimeout(()=>this.read(e),520)
    }
    this.render()
  }
  async read(e) {
    if (!this.enabled() || !this.entries.includes(e) || e.skip) return
    this.dispose(e)
    const job=uuid()
    Object.assign(e,{job,opted:true,status:'reading',progress:'正在检查站点权限',error:'',item:null,approved:false,allowNoticeOnly:false,selection:{}})
    this.render()
    try {
      const data=await rpc('read',{job,source:e.source,url:e.url})
      if (job!==e.job) return
      if (data.permission) e.status='permission'
      else {
        e.item=data.item
        e.status='ready'
        e.expiry=setTimeout(()=>{
          if (e.job!==job) return
          this.interrupt('资料已过期，请重新读取')
          if (this.partial) return
          this.dispose(e)
          e.item=null
          e.status='error'
          e.error='临时资料已清理，请重新读取'
          this.render()
        },limits.ttl-10000)
      }
    } catch(err) {
      if (job!==e.job) return
      e.status='error'
      e.error=failure(err)
    }
    this.render()
  }
  async authorize(e) {
    this.interrupt('')
    try {
      const granted=await rpc('authorize',{source:e.source})
      if (!granted) {this.error='未获得读取权限。可在扩展管理页授权后重试。';this.render();return}
      this.error=''
      this.entries.filter(it=>it.source===e.source && it.status==='permission' && !it.skip).forEach(it=>this.read(it))
    } catch(err) {this.error=failure(err);this.render()}
  }
  begin(trigger) {
    this.pasteIntent=null
    if (!this.enabled() || !this.ctx || this.unknown || this.partial || this.task) return
    const previous=this.version
    const editor=this.ctx.editor
    this.sync()
    // A user might click a preview between a framework mutation and its
    // input event. Never attach the previous preview to an unseen version.
    if (editor!==this.ctx?.editor || this.version!==previous) {
      if (this.ctx) this.toast('草稿刚刚改变，请检查最新资料。')
      return
    }
    if (this.draftCheck || !this.entries.some(e=>!e.skip)) return
    this.dismissed=false
    this.error=this.tip=''
    this.panel.small=false
    this.task=new Delivery(this,trigger)
    for (const e of this.entries) if (!e.skip) {
      e.opted=true
      if (e.status==='new' || e.status==='paused') this.read(e)
    }
    this.render()
    this.task.prepare()
  }
  interrupt(message='已取消，保留原草稿。',release=false) {
    this.pasteIntent=null
    const op=this.task
    if (!op) return
    op.ctrl.abort(stop())
    this.task=null
    if (op.requested) {
      this.unknown=true
      this.error='已请求发送，但结果不明。请先查看对话，插件不会自动重发。'
      this.clearEntries()
    } else {
      this.error=message
      for (const e of this.entries) {
        if (e.status==='reading') {this.dispose(e);e.status='error';e.error='已取消读取，可以重试'}
      }
      if (op.wrote || op.handed) {
        const text=this.ctx?.editor?.isConnected?this.snapshot().text:''
        if (op.handed || !sameText(text,op.before.text)) {
          this.partial=op
          this.error=(message || '已取消。')+' 请核对草稿。'+(op.handed?' 已交给平台的文件不会撤回。':'')
        }
      }
    }
    if (release && !this.partial && !op.requested) {
      for (const e of this.entries) {
        if (e.skip) continue
        this.dispose(e)
        Object.assign(e,{status:'paused',item:null,timer:null,selection:{},opted:false,
          error:'已取消，点击重试或再次按发送键可重新读取。'})
      }
    }
    this.render()
  }
  cancel() {
    this.interrupt('已取消，未发送。',true)
  }
  finished(op,message) {
    if (op!==this.task) return
    if (op.draft) this.drafts.remember(op.plan,op.verified)
    const skipped=op.draft?this.entries.filter(e=>e.skip):[]
    this.task=null
    this.partial=null
    this.presentationOverride=null
    this.error=''
    this.clearEntries()
    this.entries=skipped
    this.dismissed=!!skipped.length
    this.version=''
    this.route=location.href
    this.toast([message,op.plan.videoNotice].filter(Boolean).join(' '))
    this.sync(true)
  }
  retryPartial() {
    const prior=this.partial
    if (!prior?.bodyDone || prior.expected.version!==this.snapshot().version) {
      this.error='文字已变化，不能自动重试。请核对草稿或复制资料。'
      this.render()
      return
    }
    this.error=''
    this.task=prior.recover(this)
    this.partial=null
    this.task.deliver(true,true)
  }
  usePartialText() {
    if (!this.partial) return
    const p=this.partial
    if (!p.bodyDone || p.tailDone || (p.plan.document && this.snapshot().version!==p.before.version) ||
       !sameAttachments(p.initial,this.target.attachments(this.ctx)) ||
       !sameText(this.snapshot().text,p.before.text+p.plan.body)) {
      this.error='请先在原站移除本次新增的附件，并检查正文是否完整。已交给原站的文件不能由插件撤回。'
      this.render()
      return
    }
    if (p.plan.document) {
      this.partial=null
      this.presentationOverride='inline'
      for (const e of this.entries) {
        if (!e.item || e.skip) continue
        for (const asset of e.item.assets) e.selection[asset.id]='off'
      }
      this.error=''
      this.version=this.snapshot().version
      this.sync(true)
      this.begin('draft')
    } else this.manual('已保留文字草稿。发送前请核对原站的附件。')
  }
  manual(note) {
    this.unknown=false
    this.partial=null
    this.clearEntries()
    this.error=''
    this.sync(true)
    if (this.draftCheck) {
      this.drafts.reviewed=this.draftCheck.id
      this.draftCheck=null
    }
    this.skipAll()
    this.toast(note || '已交回原站。请检查草稿和附件后自行发送。')
  }
  skipAll() {
    this.interrupt('')
    if (this.partial || this.unknown) return
    for (const e of this.entries) { this.dispose(e); e.skip=true; e.status='new'; e.item=null; e.timer=null }
    this.dismissed=true
    this.error=''
    this.render()
  }
  toast(text) {
    clearTimeout(this.tipTimer)
    this.tip=text
    this.render()
    this.tipTimer=setTimeout(()=>{this.tip='';this.render()},4500)
  }
  render() { this.panel.render() }
  async backup(which,file) {
    try {
      if (which==='copy') {
        const p=this.partial?.plan || this.task?.plan || this.currentPlan()
        if (!p.copyText) throw Error('暂无可复制的引用正文')
        await navigator.clipboard.writeText(p.copyText.trim())
        this.toast('已复制引用正文，不含附件清单。')
      } else await download(file,this.life.signal)
    } catch(err) { this.error=failure(err);this.render() }
  }
  edited(event) {
    if (!this.enabled() || this.task?.writing || this.bypass || this.task?.requested) return
    const isEdit=event.type!=='change'
    if (!this.ctx || !(isEdit?owns(this.ctx,event):this.ctx.root.contains(event.target))) this.sync()
    if (!this.ctx) return
    if (!isEdit) {
      if (event.isTrusted && this.ctx.root.contains(event.target) && event.target.matches('input[type=file]')) this.interrupt('附件已更改，已停止发送')
      return
    }
    if (!owns(this.ctx,event)) return
    if (this.task?.pendingFile && !event.isTrusted && event.type==='paste' && event.clipboardData?.files?.length) return
    if (event.type==='compositionstart') {
      this.interrupt('正在编辑，已停止发送')
      this.composing=true
      return
    }
    if (event.type==='compositionend') {
      this.composing=false
      this.imeEnded=performance.now()
    }
    if (this.composing || event.isComposing) return
    if (event.type==='paste' && event.isTrusted) {
      this.interrupt('已粘贴新内容，旧任务已取消')
      if (this.mode.mode==='auto' && this.mode.trigger==='paste' && !this.unknown && !this.partial && this.canIntercept) this.armPaste(event)
    } else if (!this.task?.checkingText || event.isTrusted) {
      if (this.task) this.interrupt('草稿已修改，已停止发送')
      if (this.pasteIntent && !['insertFromPaste','insertFromPasteAsQuotation'].includes(event.inputType) &&
          (event.isTrusted || event.type==='drop')) this.pasteIntent=null
    }
    clearTimeout(this.scanTimer)
    this.scanTimer=setTimeout(()=>this.sync(),25)
  }
  armPaste(event) {
    const clip=event.clipboardData
    const text=clip?.getData('text/plain')||''
    const links=Array.from((clip?.getData('text/html')||'').matchAll(/<a\b[^>]*?\bhref=["']([^"']+)["']/gi),m=>m[1])
    const candidates=scanLinks([text,...links].join('\n'),[],this.prefs)
    if (!candidates.length || clip?.files?.length) return
    const before=this.snapshot()
    const token=this.pasteIntent=uuid()
    const {editor}=this.ctx, route=this.route
    setTimeout(()=>{
      if (this.pasteIntent!==token || this.task || !this.enabled() || route!==location.href || document.hidden || this.ctx?.editor!==editor) return
      this.pasteIntent=null
      this.sync(true)
      if (this.ctx?.editor!==editor || this.snapshot().version===before.version) return
      if (this.entries.some(e=>!e.skip && candidates.some(c=>c.key===e.key))) this.begin('paste')
    },0)
  }
  intercept(e) {
    if (this.bypass || !this.enabled() || this.panel.contains(e)) return
    const key=e.type==='keydown', click=e.type==='click'
    if (key && e.key==='Escape' && this.task && !this.task.requested) {
      if (e.isTrusted) {block(e);this.cancel()}
      return
    }
    if (key && (e.key!=='Enter' || e.shiftKey || e.altKey || this.composing || e.isComposing || e.keyCode===229 ||
      (this.imeEnded && performance.now()-this.imeEnded<55))) return
    if (click && !e.target.closest?.('button,[role=button]')) return
    const ctx=this.target.findEditor()
    if (!ctx) return
    const button=this.target.sendButton(ctx)
    if (key && !owns(ctx,e)) return
    if (click && (!button || !(e.target===button || button.contains(e.target)))) {
      if (this.task && !this.task.requested && e.isTrusted && ctx.root.contains(e.target)) this.interrupt('提问框控件已更改，已停止发送')
      return
    }
    if (!key && !click && (e.target!==ctx.root || (e.submitter && e.submitter!==button))) return
    this.sync()
    if (this.task || this.partial || this.unknown || this.draftCheck) {
      block(e)
      if (e.isTrusted && this.task?.trigger==='paste' && !this.task.started && !e.repeat) this.task.early=true
      if (this.partial || this.unknown) {this.panel.small=false;this.render()}
      return
    }
    if (!this.ctx || this.passive || !this.entries.some(item=>!item.skip) || !this.canIntercept) return
    // A changed/unrecognized composer is draft-only. Never race its native click.
    if (!this.target.capabilities(ctx).send) return
    block(e)
    if (!e.isTrusted || e.repeat || e.detail>1) return
    this.begin('native')
  }
}
