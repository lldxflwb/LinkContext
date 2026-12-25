import {uuid,check,delay,rpc,stop,failure,until} from '../shared/util.js'
import {readFile} from '../shared/parts.js'
import {sameAttachments,errors} from '../targets/attachments.js'
import {sameText} from '../targets/editor.js'

// One instance per user action. No service-worker event can initiate delivery.
// All methods that write, transfer or send pass through the same live guard.
export class Delivery {
  constructor(app,trigger) {
    this.app=app
    this.target=app.target
    this.id=uuid()
    this.ctrl=new AbortController()
    this.signal=this.ctrl.signal
    this.trigger=trigger
    this.preference=app.mode.presentation
    this.fallbackInline=app.mode.fallbackInline
    this.auto=app.mode.mode==='auto' && ['native','paste'].includes(trigger)
    this.early=false
    this.phase='reading'
    this.ctx=app.ctx
    this.route=location.href
    this.before=app.snapshot()
    this.expected=this.before
    this.initial=this.target.attachments(this.ctx)
    this.baseline=this.initial
    this.completed=0
    this.verified=[]
    this.started=false
    this.handed=false
    this.writing=false
    this.requested=false
    this.pendingFile=null
    this.status='正在核对资料'
    this.guard=this.guard.bind(this)
  }
  fileCapabilities() {
    const caps=this.target.capabilities(this.ctx)
    return JSON.stringify([caps.attach,caps.types,caps.disabledTypes,caps.video,caps.maxFiles,caps.maxImage,caps.maxVideo])
  }
  guard(writing=false) {
    check(this.signal)
    const a=this.app
    if (a.task!==this || !a.enabled() || document.hidden || this.route!==location.href) throw stop('已离开当前对话，任务已取消')
    const current=this.target.findEditor()
    if (!current || current.editor!==this.ctx.editor || current.root!==this.ctx.root) throw stop('提问框已切换，任务已取消')
    if (this.auto && a.mode.mode!=='auto') throw stop('已切换到确认后发送')
    if (!writing && !this.writing && this.target.snapshot(this.ctx.editor).version!==this.expected.version) throw stop('草稿已修改，任务已取消')
    if (!this.pendingFile && !sameAttachments(this.baseline,this.target.attachments(this.ctx))) throw stop('附件已更改，任务已取消')
    if (this.plannedCaps && !this.wrote && !this.handed && this.fileCapabilities()!==this.plannedCaps) {
      throw stop('文件入口已变化，请重新核对附加形式')
    }
  }
  update(phase,status) {
    this.phase=phase
    this.status=status
    this.app.render()
  }
  async prepare() {
    try {
      this.guard()
      if (this.initial.some(f=>f.failed || f.busy)) throw Error('原有附件上传中或失败，请先在原站核对')
      if (this.initial.some(f=>!f.ready)) throw Error('无法核对原有附件是否就绪，请先在原站检查')
      await until(()=>{
        this.guard()
        return this.app.entries.every(e=>e.skip || !['new','reading'].includes(e.status))
      },150000,'读取超时，已保留草稿',this.signal)
      this.plan=this.app.currentPlan()
      this.plannedCaps=this.fileCapabilities()
      this.guard()
      if (this.plan.issues.length) throw Error(this.plan.issues[0])
      if (!this.plan.selected.length) throw Error('没有可附加的资料')
      this.draftOnly=!this.target.capabilities(this.ctx).send || !this.app.canIntercept
      if (this.auto && this.draftOnly) throw Error('无法可靠接管发送，当前仅支持加入草稿')
      if (this.trigger==='draft') return this.deliver(true)
      if (!this.auto) { this.update('review','核对本次提问'); return }
      if (this.trigger==='paste' && !this.early) {
        this.update('stabilizing','正在等待草稿稳定')
        await delay(550,this.signal)
        this.guard()
        if (!this.early) {
          const end=Date.now()+3000
          while (!this.early && Date.now()<end) {
            this.guard()
            const remaining=Math.ceil((end-Date.now())/1000)
            if (this.seconds!==remaining) {
              this.seconds=remaining
              this.update('countdown',remaining+' 秒后附加并发送')
            }
            await delay(50,this.signal)
          }
        }
      }
      await this.deliver(false)
    } catch(e) { this.fail(e) }
  }
  async fence(commit=false) {
    this.guard()
    const res=await rpc('preflight',{action:this.id,auto:this.auto,commit,boot:this.boot,preference:this.preference,fallbackInline:this.fallbackInline,
      jobs:this.plan.selected.map(e=>({id:e.job,source:e.source,savedId:e.savedId}))})
    this.guard()
    if (res.action!==this.id || (this.boot && res.boot!==this.boot)) throw Error('后台处理已中断，请重新核对')
    this.boot=res.boot
  }
  async write(text) {
    if (!text) return
    this.wrote=true
    this.checkingText=true
    try {
      this.expected=await this.target.appendText(this.ctx,text,this.guard,this.signal,v=>{this.writing=v})
    } finally { this.checkingText=false }
    this.guard()
  }
  async verifyFile(file) {
    const result=await this.target.verifyReady(this.ctx,this.baseline,file,this.signal,this.guard,undefined,this.draftOnly)
    if (!result.ready) throw Error('附件未就绪，请核对 '+file.name)
    const added=result.attachments.filter(c=>!this.baseline.some(b=>b.id===c.id))
    if (added.length!==1) throw Error('无法确认新增的附件，请核对 '+file.name)
    this.verified.push({id:added[0].id,display:added[0].name,name:file.name})
    this.baseline=result.attachments
    this.pendingFile=null
    this.completed++
    this.guard()
  }
  async deliver(draft,resume=false) {
    if (this.started || this.signal.aborted || this.requested) return
    this.started=true
    this.draft=draft
    try {
      this.guard()
      if (!draft && (this.draftOnly || !this.app.canIntercept)) throw Error('当前仅支持加入草稿')
      this.update('preflight','正在检查提问框和附件')
      await this.fence()
      const {files,body,tail}=this.plan
      if (resume && this.pendingFile) {
        const existing=this.target.attachments(this.ctx)
        if (existing.some(chip=>!this.baseline.some(b=>b.id===chip.id))) {
          this.update('uploading','核对上次交给原站的附件')
          await this.verifyFile(this.pendingFile)
        } else { this.pendingFile=null; this.guard() }
      }
      // Finish local transfers before modifying the draft. Rejected, stale
      // or oversized media cannot leave an inaccurate filename in the text.
      const pending=[]
      for (const [idx,spec] of files.slice(this.completed).entries()) {
        this.guard()
        let prev=-1
        pending.push(await readFile(spec,this.signal,ratio=>{
          const pct=Math.floor(ratio*10)*10
          if (pct===prev) return
          prev=pct
          this.update('preparing','正在本机准备文件 '+(this.completed+idx+1)+' / '+files.length+' · '+pct+'%')
        }))
      }
      await this.fence()
      if (!this.bodyDone) {
        if (body) {
          this.update('writing','正在核对追加的正文')
          await this.write(body)
        }
        this.bodyDone=true
      }
      for (const file of pending) {
        await this.fence()
        this.update('uploading','等待原站确认附件 '+(this.completed+1)+' / '+files.length+' · '+file.name)
        // Retain only identifying metadata when an upload is interrupted.
        this.pendingFile={name:file.name,type:file.type}
        this.handed=true
        await this.target.attachFiles(this.ctx,[file],f=>this.verifyFile(f))
        if (this.pendingFile) throw Error('尚未确认附件 '+file.name)
      }
      if (this.completed!==files.length) throw Error('附件数量与本次选择不一致')
      if (!this.tailDone && tail) {
        await this.fence()
        this.update('writing','正在核对附件清单')
        await this.write(tail)
        this.tailDone=true
      }
      this.guard()
      if (!sameText(this.expected.text,this.plan.full)) throw Error('草稿与预览不一致，请手动核对')
      if (draft) {
        this.app.finished(this,'已加入草稿，请在原站发送。')
        return
      }
      this.update('verifying','正在核对发送状态')
      const final=await this.target.verifyReady(this.ctx,this.baseline,null,this.signal,this.guard)
      if (!final.ready || !sameAttachments(final.attachments,this.baseline)) throw Error('当前草稿或附件状态无法确认')
      await this.fence(true)
      await this.submit()
    } catch(e) { this.fail(e) }
  }
  async submit() {
    this.guard()
    if (this.requested || !this.target.capabilities(this.ctx).ready || errors(this.ctx) ||
      this.target.attachments(this.ctx).some(f=>f.busy || f.failed)) throw Error('当前无法确认发送状态，请检查原站提示')
    const prior=this.target.prepareSentCheck()
    // From this point on, any ambiguity is terminal. No retry of the click.
    this.requested=true
    this.phase='requested'
    this.app.bypass=this
    try { this.target.sendOnce(this.ctx) }
    finally { this.app.bypass=null }
    this.update('requested','已请求发送，等待对话中出现消息')
    const sent=await this.target.verifySent(this.ctx,prior,this.plan.full,this.signal,this.plan.document?.name)
    if (!sent?.confirmed) throw Error('无法确认发送结果')
    this.app.finished(this,'已确认发出')
  }
  fail(e) {
    if (this.app.task!==this) return
    this.app.interrupt(failure(e))
  }
  recover(app) {
    const next=new Delivery(app,'resume')
    next.plan=this.plan
    next.before=this.before
    next.expected=this.expected
    next.baseline=this.baseline
    next.initial=this.initial
    next.completed=this.completed
    next.verified=this.verified.slice()
    next.bodyDone=this.bodyDone
    next.tailDone=this.tailDone
    next.handed=this.handed
    next.pendingFile=this.pendingFile
    next.wrote=this.wrote
    next.draftOnly=true
    return next
  }
}
