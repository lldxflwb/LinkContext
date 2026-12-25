import css from './panel.css'
import {el,row,btn,icon,iconButton,external,select,ruleIcons} from '../shared/view.js'
import {choices,accepts,pick,filename,resolvePresentation,memberCaps} from '../shared/plan.js'
import {sources} from '../shared/registry.js'
import {rpc,size,formatDate} from '../shared/util.js'
import {durationLabel} from '../shared/video-note.js'

function theme(editor) {
  for (let node=editor;node;node=node.parentElement) {
    const rgb=getComputedStyle(node).backgroundColor.match(/[\d.]+/g)?.map(Number)
    if (rgb?.length>=3 && (rgb[3]===undefined || rgb[3]>.78)) return rgb[0]*.3+rgb[1]*.6+rgb[2]*.1<135?'dark':'light'
  }
  return document.documentElement.classList.contains('dark') || matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'
}

const label=(text,cls='muted')=>el('span',cls,text)
const spacer=()=>el('div','grow')
const spin=()=>el('span','spinner')
const warning=text=>{
  const node=el('p','warn')
  node.append(icon('warn',14),el('span','',text))
  return node
}
const logo=(small=false)=>row('logo'+(small?' sm':''),icon('brand',small?14:15))

function posterCard(asset,i,on,enabled,omitted,toggle) {
  const time=durationLabel(asset.duration)
  const title='含视频'+(time?' · '+time:'')
  const hasCover=asset.variants.some(v=>v.format==='cover')
  const state=on?'仅附静态封面':enabled?'未选封面':omitted?'此页不接收封面':
    asset.posterUnavailable?'封面读取失败':hasCover?'封面暂不可用':'原帖未提供封面'
  const card=row('posterCard'+(on?' on':''))
  const thumb=enabled?btn('',toggle,'posterThumb'):row('posterThumb')
  if (enabled) {
    thumb.setAttribute('aria-label','选择第 '+(i+1)+' 项视频封面')
    thumb.setAttribute('aria-pressed',String(on))
    thumb.title=on?'取消附加封面':'附加静态封面'
  }
  if (asset.thumbnail?.startsWith('data:image/jpeg;base64,')) {
    const img=el('img')
    img.src=asset.thumbnail
    img.alt='视频静态封面'
    thumb.append(img)
  } else thumb.append(icon('video',21))
  if (enabled) thumb.append(row('check',on?icon('check',12):null))
  const text=row('posterInfo',label(title,'posterTitle'),label(state,'posterState'),
    label(on?(import.meta.store?'图文版无法附加视频。':'此来源不附加视频。'):'仅附视频提示，不附加视频。','mediaNote'))
  card.append(thumb,text)
  return row('mediaWrap',card)
}

function tierKey(app,draftOnly) {
  if (draftOnly && !app.task && !app.passive) return 'ask'
  return app.mode?.mode || (app.passive?'ask':'confirm')
}

export class Panel {
  constructor(app) {this.app=app;this.small=false}
  ensure() {
    if (this.host?.isConnected) return
    this.host=el('linkcontext-preview')
    const shadow=this.host.attachShadow({mode:__LC_TEST__?'open':'closed'})
    const style=el('style','',css)
    this.wrap=el('div','wrap')
    this.sheet=el('section','sheet')
    this.sheet.setAttribute('aria-label','LinkContext 引用资料')
    this.wrap.append(this.sheet)
    shadow.append(style,this.wrap)
    document.documentElement.append(this.host)
    this.resize=new ResizeObserver(()=>this.position())
    this.resize.observe(this.sheet)
    this.resize.observe(this.app.ctx.root)
  }
  contains(event) {return this.host && event.composedPath().includes(this.host)}
  hide() {
    this.dialog?.close()
    this.dialog=null
    this.resize?.disconnect()
    this.host?.remove()
    this.host=null
    this.small=false
  }
  position() {
    if (!this.host?.isConnected || !this.app.ctx) return
    // Sites may apply their theme after the composer and the shelf appear.
    const cls='wrap '+theme(this.app.ctx.editor)
    if (this.wrap.className!==cls) this.wrap.className=cls
    let rect=this.app.ctx.root.getBoundingClientRect()
    if (rect.height>innerHeight*.72 || rect.width<170) rect=this.app.ctx.editor.getBoundingClientRect()
    const compact=this.sheet.classList.contains('compact')
    const maxW=Math.min(Math.max(320,rect.width),compact?640:660,innerWidth-20)
    const above=rect.top-16,below=innerHeight-rect.bottom-16
    const top=above>=Math.min(compact?96:320,below)
    const height=Math.min(500,Math.max(44,top?above:below))
    if (compact) {
      this.sheet.style.width='max-content'
      this.sheet.style.maxWidth=maxW+'px'
    } else {
      this.sheet.style.width=maxW+'px'
      this.sheet.style.maxWidth=maxW+'px'
    }
    const actualW=Math.min(maxW,this.sheet.getBoundingClientRect().width||maxW)
    const rawX=compact && rect.width>actualW+24 ? rect.left : rect.left+(rect.width-actualW)/2
    const x=Math.max(10,Math.min(rawX,innerWidth-actualW-10))
    Object.assign(this.sheet.style,{
      left:x+'px',
      maxHeight:height+'px',
      top:top?'auto':Math.min(innerHeight-52,rect.bottom+8)+'px',
      bottom:top?Math.max(8,innerHeight-rect.top+8)+'px':'auto'
    })
  }
  render() {
    const a=this.app,task=a.task
    const visible=a.entries.length && !a.dismissed
    const canChoose=!task && !a.partial && !a.unknown && !a.draftCheck
    const shelf=canChoose && a.shelf
    const hasClips=canChoose && !!a.shelfCount
    if (!a.ctx || (!visible && !shelf && !hasClips && !a.tip && !task && !a.error && !a.partial && !a.unknown && !a.draftCheck)) {this.hide();return}
    this.ensure()
    const caps=a.target.capabilities(a.ctx)
    const draftOnly=!caps.send || !a.canIntercept
    const mode=draftOnly && !task && !a.passive ? '仅支持加入草稿' : a.mode.label
    const tier=tierKey(a,draftOnly)
    const expanded=visible && !task && !a.partial && !a.unknown && !a.draftCheck
    const isDeferred=expanded && !this.small && a.deferred
    const isCollapsed=expanded && this.small
    const isTipOnly=!visible && !task && !a.error && !a.partial && !a.unknown && !a.draftCheck && !!a.tip
    const clipsOnly=hasClips && !visible && !a.error
    const isCompact=!shelf && (clipsOnly || isDeferred || isCollapsed || isTipOnly) && !a.error
    this.sheet.className='sheet'+(isCompact?' compact':'')+(task?' busy':'')

    const controls=[]
    if (expanded) {
      controls.push(iconButton('settings','管理发送设置',()=>rpc('options')))
      controls.push(iconButton(this.small?'up':'expand',this.small?'展开资料':'收起资料',()=>{this.small=!this.small;this.render()}))
      controls.push(iconButton('close','关闭并跳过本次所有来源',()=>a.skipAll()))
    }
    const activeCount=a.entries.filter(e=>!e.skip).length
    const parts=[]
    const pickClips=()=>btn('暂存 · '+a.shelfCount,()=>a.refreshShelf(true),'link pickClips')
    if (shelf) {
      const close=()=>{a.shelf=null;this.render()}
      parts.push(row('mast',logo(),label('选择暂存资料','brand'),spacer(),label('按勾选顺序加入','mini'),iconButton('close','关闭暂存',close)))
      const list=row('clipList')
      for (const r of shelf.rows) {
        const order=[...shelf.chosen].indexOf(r.id)
        const toggle=btn('',()=>{
          if (shelf.chosen.has(r.id)) shelf.chosen.delete(r.id)
          else shelf.chosen.add(r.id)
          shelf.notice=''
          this.render()
        },'clipRow'+(order>=0?' chosen':''))
        toggle.setAttribute('aria-pressed',String(order>=0))
        toggle.setAttribute('aria-label','选择暂存 '+r.title)
        const mark=label(order>=0?String(order+1):'','clipIndex')
        const desc=row('clipText',label(r.title||r.kind,'clipTitle'),label(r.kind+' · '+(r.url?new URL(r.url).hostname:'本机文件')+' · '+Math.max(1,Math.ceil((r.expires-Date.now())/60000))+' 分钟后清理','mini'))
        if (r.excerpt) desc.append(label(r.excerpt,'clipExcerpt'))
        toggle.append(mark,desc)
        if (r.thumb?.startsWith('data:image/jpeg;base64,')) {
          const img=el('img')
          img.src=r.thumb
          img.alt=''
          toggle.append(img)
        }
        list.append(toggle)
      }
      if (!shelf.rows.length) list.append(el('p','muted','暂无资料。可在任意普通网页中右键暂存。'))
      parts.push(list)
      if (shelf.notice) parts.push(warning(shelf.notice))
      const use=btn(shelf.chosen.size?'预览所选 · '+shelf.chosen.size:'移除本次暂存',()=>a.chooseShelf(),'primary')
      use.disabled=!shelf.chosen.size && !a.entries.some(e=>e.savedId)
      parts.push(row('clipFoot',label(a.passive?'暂存会单独预览，未读取的链接默认跳过，可手动恢复。':'预览不会上传文件。','mini'),spacer(),btn('取消',close,'ghost'),use))
    } else if (isTipOnly || clipsOnly) {
      parts.push(row('compactBar tipOnly',logo(true),a.tip && row('tipPill',icon('check',14),label(a.tip,'tipText')),hasClips && pickClips()))
    } else if (isDeferred) {
      const sourceNames=new Set(a.entries.filter(e=>!e.skip).map(e=>e.source))
      const origin=sourceNames.size===1 ? sources.find(s=>s.id===[...sourceNames][0])?.name?.split(' / ')[0] : ''
      const count=activeCount+' 条'+(origin?' '+origin+' ':'')+'链接'
      const hint=a.passive?count+'，是否读取并附加？':count
      const preview=resolvePresentation(caps,a.presentation,a.mode.fallbackInline)
      const form=preview.presentation==='zip'?'ZIP 压缩包':preview.presentation==='markdown'?'Markdown 附件':'直接追加正文'
      const route=a.prefs.xResolver==='tgx' && sourceNames.has('x')?'X 网址交给 TGX.one · ':''
      const disclosure=preview.fallback?
        preview.notice+(caps.attach?'媒体仍可能立即上传。':''):
        form+(import.meta.store?' · 视频仅附封面':'')+' · '+(a.passive || draftOnly ? '可能上传文件，不发消息。':'核对附件后自动发送。')
      const actionBtn=(a.passive || draftOnly)
        ? btn('读取并附加到草稿',()=>a.begin('draft'),'primary compactBtn')
        : btn('提前预览',()=>a.begin('preview'),'secondary compactBtn')
      const mark=logo()
      mark.title='LinkContext'
      const summary=row('compactSummary',
        row('hintTitle',label(hint,'compactHint'),label(mode,'badge tier-'+tier)),
        label(route+disclosure,'microText'))
      const bar=row('compactBar firstPrompt',
        row('compactLead',mark,summary),
        row('compactActions',hasClips && pickClips(),btn('忽略',()=>a.skipAll(),'ghost compactBtn'),actionBtn,controls[0]))
      parts.push(bar)
      if (a.tip) parts.push(row('tipBar',icon('check',14),label(a.tip,'grow')))
      if (a.error) {
        const message=el('div','warn banner')
        message.setAttribute('role','alert')
        message.append(icon('warn',14),el('span','',a.error))
        parts.push(message)
      }
    } else if (isCollapsed) {
      parts.push(row('compactBar',
        row('compactLead',logo(true),label('LinkContext','brand'),label(mode,'badge tier-'+tier)),
        label(a.currentPlan().videoNotice || (activeCount?activeCount+' 条链接':'已跳过'),'compactHint'),
        row('utilGroup',...controls)
      ))
      if (a.tip) parts.push(row('tipBar',icon('check',14),label(a.tip,'grow')))
      if (a.error) {
        const message=el('div','warn banner')
        message.setAttribute('role','alert')
        message.append(icon('warn',14),el('span','',a.error))
        parts.push(message)
      }
    } else {
      if (task) parts.push(el('div','progressRail'))
      const head=row('mast',
        logo(),
        label('LinkContext','brand'),
        visible && label(mode,'badge tier-'+tier),
        spacer(),
        hasClips && pickClips(),
        controls.length && row('utilGroup',...controls)
      )
      parts.push(head)
      if (a.tip) parts.push(row('tipBar',icon('check',14),label(a.tip,'grow')))
      if (task) {
        const status=row('taskRow',spin(),label(task.status,'taskText grow'))
        status.setAttribute('role','status')
        if (!task.requested) status.append(btn('取消',()=>a.cancel(),'secondary compactBtn'))
        const box=row('taskBox',status)
        if (task.plan?.notice) box.append(row('taskSub',icon('info',12),label(task.plan.notice,'microText')))
        if (task.plan?.videoNotice) box.append(row('taskSub',icon('video',12),label(task.plan.videoNotice,'microText')))
        if (task.handed) box.append(row('taskSub',icon('info',12),label('文件已交给平台，取消不会撤回。','microText')))
        if (task.phase==='reading') {
          const p=[...new Set(a.entries.filter(e=>!e.skip && e.status==='reading').map(e=>e.progress).filter(Boolean))]
          if (p.length) box.append(row('taskSub',label(p.join(' · '),'microText')))
        }
        parts.push(box)
      }
      if (a.error && !a.partial && !a.unknown && !a.draftCheck && !a.entries.some(e=>e.error===a.error)) {
        const message=el('div','warn banner')
        message.setAttribute('role','alert')
        message.append(icon('warn',14),el('span','',a.error))
        parts.push(message)
      }
      if (a.draftCheck) {
        parts.push(warning(a.draftCheck.notice),row('foot',
          btn('已核对，交还原站',()=>a.acknowledgeDraft(false),'secondary'),
          a.draftCheck.canAdd && btn('另附一份资料',()=>a.acknowledgeDraft(true),'primary')))
      } else if (a.partial) {
        const op=a.partial
        if (a.error) parts.push(warning(a.error))
        const files=row('fileList')
        for (const [i,f] of op.plan.files.entries()) files.append(this.file(f,i<op.completed?'已核对':i===op.completed?'待核对':'未上传'))
        const bar=row('foot',btn('复制正文',()=>a.backup('copy'),'link'),spacer())
        if (op.bodyDone && !op.tailDone) bar.append(btn(op.plan.document?'仅把正文加入草稿':'改为仅文字',()=>a.usePartialText(),'secondary'))
        if (op.bodyDone) bar.append(btn('重试失败项并留在草稿',()=>a.retryPartial(),'primary'))
        bar.append(btn('转为手动发送',()=>a.manual(),'secondary'))
        parts.push(
          row('partialNotice',icon('warn',14),label('已核对 '+op.completed+' / '+op.plan.files.length+' 个附件。重试可能立即上传，其余文件请先检查原站。','grow')),
          files,
          bar
        )
      } else if (a.unknown) {
        if (a.error) parts.push(warning(a.error))
        parts.push(row('foot',spacer(),btn('已核对，交还原站',()=>a.manual('已交回原站，请避免重复提交。'),'secondary')))
      } else if (expanded && !this.small) {
        const p=a.currentPlan()
        const list=row('items')
        for (const [i,e] of a.entries.entries()) list.append(this.item(e,i,memberCaps(caps,p.presentation),p))
        parts.push(list)
        if (p.selected.length) parts.push(this.presentation(p,caps))
        if (p.issues.length && !a.entries.some(e=>!e.skip && ['reading','new','permission','error','paused'].includes(e.status))) {
          const other=p.issues.filter(issue=>issue!==a.error && !a.entries.some(e=>e.item?.warnings?.includes(issue)))
          if (other.length) {
            const banner=el('div','warn banner')
            banner.append(icon('warn',14),el('span','',other.join(' · ')))
            parts.push(banner)
          }
        }
        const foot=row('foot')
        if (a.entries.some(e=>!e.skip)) {
          foot.append(label(p.selected.length+' 条资料 · '+p.files.length+' 个附件','summaryText grow'))
          if (p.copyText) foot.append(iconButton('copy','复制引用正文',()=>a.backup('copy')))
          if (a.error || p.issues.length) foot.append(btn('转为手动发送',()=>a.manual(),'link'))
          const review=btn(draftOnly?'检查并加入草稿':'预览提问',()=>a.begin('preview'),'primary')
          review.disabled=!!p.issues.length || !p.selected.length
          if (!p.issues.length && p.selected.length) {
            const add=btn('仅加入草稿',()=>a.begin('draft'),'secondary')
            add.title='可能立即上传附件，不会发送消息'
            foot.append(add)
          }
          foot.append(review)
        } else foot.append(label('已跳过所有来源，原站可照常发送。','muted grow'))
        const footWrap=row('footWrap',foot)
        if (!p.issues.length && p.selected.length && a.entries.some(e=>!e.skip)) {
          footWrap.append(row('footHint',icon('info',12),label('仅加入草稿也可能立即上传附件。','microText')))
        }
        parts.push(footWrap)
      }
    }

    if (this.dialog && task?.phase!=='review') {this.dialog.close();this.dialog.remove();this.dialog=null}
    const scroll=this.sheet.scrollTop
    this.sheet.replaceChildren(...parts)
    this.sheet.scrollTop=scroll
    this.position()
    if (task?.phase==='review' && !this.dialog) this.review(task)
  }
  presentation(p,caps) {
    const a=this.app
    const doc=p.document
    const zip=doc?.format==='zip'
    const wording=zip?doc.name+' · 内含 '+doc.members.length+' 个文件':doc?doc.name+(p.files.length>1?' · 另附 '+(p.files.length-1)+' 个媒体文件':' · 正文资料'):'直接追加正文'
    const mode=row('presentation',icon(doc?'document':'text',15),label(zip?wording:p.notice || wording,'grow'))
    if (doc) {
      if (!zip || !p.issues.length) mode.append(iconButton('download','下载 '+doc.name,()=>a.backup('download',doc)))
      if (zip) mode.append(btn('本次用 Markdown',()=>a.changePresentation('markdown'),'link'))
      mode.append(btn('本次直接追加正文',()=>a.changePresentation('inline'),'link'))
    } else if (caps.types.includes('text/markdown')) {
      mode.append(btn('本次用 Markdown',()=>a.changePresentation('markdown'),'link'))
    }
    if (!zip && caps.zip && caps.types.includes('application/zip')) mode.append(btn('本次打包 ZIP',()=>a.changePresentation('zip'),'link'))
    if (zip) mode.append(label(p.notice,'zipHint'))
    return mode
  }
  item(e,index,caps,p) {
    const a=this.app
    const source=sources.find(r=>r.id===e.source)
    const data=e.item
    const tag=el('span','xmark')
    if (ruleIcons[e.source]) tag.append(icon(ruleIcons[e.source],13))
    else tag.textContent=source?.name?.[0]||'存'
    tag.title=source?.name||'本机暂存'
    const by=label(data?.author||source?.name||'暂存资料','name')
    by.title=by.textContent
    const head=row('itemHead',
      tag,
      by,
      data?.publishedAt && label(formatDate(data.publishedAt),'mini'),
      spacer(),
      e.original && external(data?.canonical||e.url||e.original,e.savedId?'原页':'原文'),
      btn(e.skip?'恢复':'跳过',()=>{
        a.error=''
        e.skip=!e.skip
        if (e.skip) {a.dispose(e);e.status='new';e.item=null;e.timer=null}
        else a.read(e)
        this.render()
      },'link')
    )
    const box=row('item'+(e.skip?' skipped':''),head)
    if (e.skip) {box.append(label(e.savedId?'本次跳过。':'本次仅保留原链接。','muted skipHint'));return box}
    const remote=e.source==='x' && a.prefs.xResolver==='tgx'
    if (remote) box.append(label('外部解析 · TGX.one','muted'))
    if (p.aliases.has(e)) {
      box.append(label('与前面的链接指向同一篇原文，已合并。','muted skipHint'))
      return box
    }
    const retry=()=>{a.error='';a.read(e)}
    if (e.status==='permission') {
      box.append(row('permCallout',label(remote?'允许后会将 X 帖子网址交给 TGX.one。':'允许后，扩展会通过当前浏览器访问 '+source.name+'。','muted grow'),btn('授权并读取',()=>a.authorize(e),'primary compactBtn')))
    } else if (e.status==='error' || e.status==='paused') {
      box.append(warning(e.error),row('tools',btn('重试',retry,'link')))
    } else if (e.status==='new' && !e.timer && !e.savedId) {
      box.append(row('tools',btn('读取并预览',retry,'link')))
    } else if (!data) {
      box.append(row('loadingRow',spin(),label(e.progress||'准备读取链接','muted')))
    } else {
      const text=[data.title,data.text].filter(Boolean).join('\n') || (data.assets.length?'纯媒体帖':'')
      const desc=el('div','grow')
      desc.append(el('p','text'+(e.expanded?'':' cut'),text))
      if (e.expanded) {
        for (const q of data.quotes) {
          const quote=row('quote',row('quoteHead',label((q.label||'引用帖')+' · '+q.author,'quoteBy'),q.url&&external(q.url,'查看出处')),el('p','text',q.text||'正文不可用'))
          desc.append(quote)
        }
      }
      const line=row('desc',desc)
      if (text || data.quotes.length) line.append(btn(e.expanded?'收起':'展开'+(data.quotes.length?' · 含引用':''),()=>{e.expanded=!e.expanded;this.render()},'more'))
      box.append(line)
      if (data.assets.length) {
        const media=row('media'+(data.assets.length===1?' single':''))
        for (const [i,asset] of data.assets.entries()) media.append(this.asset(e,asset,i,index,caps,p))
        box.append(media)
      }
      for (const msg of data.warnings) box.append(warning(msg))
      const bar=row('tools')
      const selectable=data.assets.some(asset=>(!import.meta.store && !asset.posterOnly) || asset.kind!=='video' || asset.variants.length)
      if (selectable && data.text) bar.append(btn('仅用文字',()=>{
        for (const asset of data.assets) e.selection[asset.id]='off'
        e.approved=true
        a.error=''
        this.render()
      },'link'))
      if (data.warnings.length) bar.append(btn(e.approved?'已接受缺失项':'接受缺失项',()=>{e.approved=!e.approved;a.error='';this.render()},'link'+(e.approved?'':' acceptWarn')))
      if (p.noticeOnly.includes(e.job)) bar.append(btn(e.allowNoticeOnly?'取消仅附提示':'仅附视频提示',()=>{
        e.allowNoticeOnly=!e.allowNoticeOnly
        a.error=''
        this.render()
      },'link'))
      if (selectable) bar.append(btn('恢复推荐',()=>{e.selection={};e.approved=false;e.allowNoticeOnly=false;a.error='';this.render()},'link'))
      bar.append(spacer(),btn('重新读取',retry,'link mutedLink'))
      box.append(bar)
    }
    return box
  }
  asset(e,asset,i,index,caps,p) {
    const a=this.app
    const omitted=p.omitted.some(f=>f.job===e.job && f.assetId===asset.id)
    const format=e.selection[asset.id]||pick(asset,caps)
    const on=!['off','missing'].includes(format)
    const v=asset.variants.find(x=>x.format===format)
    const set=val=>{e.selection[asset.id]=val;e.allowNoticeOnly=false;a.error='';this.render()}
    const selected=asset.variants.filter(x=>accepts(x,caps))
    if ((import.meta.store || asset.posterOnly) && asset.kind==='video') {
      const enabled=!omitted && selected.some(x=>x.format==='cover')
      return posterCard(asset,i,enabled && format==='cover',enabled,omitted,()=>set(on?'off':'cover'))
    }
    const toggle=btn('',()=>set(on?'off':(pick(asset,caps)!=='missing'?pick(asset,caps):selected[0]?.format||'off')),'thumb')
    toggle.title=asset.alt||'媒体 '+(i+1)
    toggle.setAttribute('aria-label','选择第 '+(i+1)+' 项媒体')
    toggle.setAttribute('aria-pressed',String(on))
    if (omitted) toggle.disabled=true
    if (asset.thumbnail?.startsWith('data:image/jpeg;base64,')) {
      const img=el('img')
      img.src=asset.thumbnail
      img.alt=asset.alt||''
      toggle.append(img)
    } else toggle.append(row('thumbEmpty',icon(asset.kind==='video'?'video':'image',22)))
    if (!import.meta.store && asset.kind==='video') toggle.append(el('span','mediaKind',durationLabel(asset.duration)||'视频'))
    toggle.append(row('check',on?icon('check',12):null))

    const info=el('div','mediaInfo')
    if (omitted) info.append(label('此页不接收此文件','mediaLabel'))
    else if ((!import.meta.store && asset.kind==='video') || format==='missing') {
      const opts=asset.variants.map(x=>[x.format,choices[x.format]+(accepts(x,caps)?'':' · 不支持'),!accepts(x,caps)])
      if (format==='missing') opts.unshift(['missing','请选择',true])
      opts.push(['off','不附加'])
      info.append(select('媒体 '+(i+1)+' 的形式',opts,format,set))
    } else info.append(label(on?'原图':'未选','mediaLabel'))
    if (v) info.append(el('span','mediaSize',size(v.bytes)))

    if (!import.meta.store && asset.kind==='video' && e.item.assets.length===1) info.prepend(label('视频形式','mediaLabel'))
    if (!import.meta.store && format==='frames' && e.item.assets.length===1) info.append(el('p','mediaNote','无声音，非完整视频'))
    const metaRow=row('mediaMeta',info)
    const down=v||asset.variants[0]
    if (down) {
      const file=(p.document?.members||p.files).find(f=>f.job===e.job && f.assetId===asset.id) ||
        {...down,job:e.job,name:filename(e.item,i,down,index+1,p.presentation)}
      metaRow.append(iconButton('download','下载 '+file.name,()=>a.backup('download',file)))
    }
    const box=row('mediaBox'+(on?' on':''),toggle,metaRow)
    const wrap=row('mediaWrap',box)
    if (omitted) wrap.append(el('p','mediaNote','正文将注明该媒体未附加。'))
    if (asset.problem) wrap.append(warning(asset.problem))
    if (!import.meta.store && format==='frames' && e.item.assets.length>1) wrap.append(el('p','mediaNote','无声音，非完整视频'))
    if (!import.meta.store && asset.kind==='video' && down?.format!=='mp4') {
      const clip=asset.variants.find(x=>x.format==='mp4')
      if (clip) {
        const file={...clip,job:e.job,name:filename(e.item,i,clip,index+1,p.presentation)}
        info.append(btn('下载 MP4 · '+size(clip.bytes),()=>a.backup('download',file),'link originalClip'))
      }
    }
    if (e.expanded && asset.alt) wrap.append(el('p','mediaNote altText',asset.alt))
    return wrap
  }
  file(f,status) {
    return row('onefile',
      row('fileIcon',icon(['markdown','zip'].includes(f.format)?'document':'attach',13)),
      label(f.name,'fileName grow'),
      label((status||choices[f.format])+' · '+(f.format==='zip'?'至多 ':'')+size(f.bytes),'fileMeta'),
      iconButton('download','下载 '+f.name,()=>this.app.backup('download',f))
    )
  }
  review(task) {
    const a=this.app
    const dlg=this.dialog=el('dialog')
    dlg.setAttribute('aria-label','核对本次提问')
    const targetBadge=el('span','targetPill')
    if (ruleIcons[a.target.id]) targetBadge.append(icon(ruleIcons[a.target.id],13))
    targetBadge.append(el('span','',a.target.name))
    const head=row('dialogHead',logo(),el('h2','','核对本次提问'),spacer(),targetBadge)

    const total=task.initial.length+task.plan.files.length
    const files=row('fileList dialogFiles')
    if (!total) files.append(row('emptyFiles',label('本次仅附加文字。','muted')))
    for (const f of task.initial) {
      const iconWrap=row('fileIcon',icon('attach',13))
      files.append(row('onefile',iconWrap,label(f.name,'fileName grow'),label('已有附件','fileMeta')))
    }
    for (const f of task.plan.files) files.append(this.file(f))
    const question=el('pre','prompt',task.plan.full)
    question.tabIndex=0
    question.setAttribute('autofocus','')
    const scroll=row('dialogScroll',
      task.plan.notice && warning(task.plan.notice),
      task.plan.videoNotice && row('reviewVideo',icon('video',15),label(task.plan.videoNotice,'muted')),
      el('p','label',task.plan.document?'原提问 · 保持不变':'完整提问'),
      question,
      el('p','label','附件清单 · '+total),
      files
    )
    const doc=task.plan.document
    if (doc) {
      const content=el('details','docDetails')
      content.open=doc.content.length<1600
      content.append(el('summary','','查看 '+doc.name+' 的内容'))
      if (doc.members) content.append(el('pre','memberList',doc.members.map(m=>m.name+'  ·  '+size(m.bytes)).join('\n')))
      content.append(el('pre','mdPreview',doc.content))
      scroll.append(content)
    }
    const cancel=()=>a.interrupt('已取消。没有改动原文、上传或发送。',true)
    const actions=row('actions',btn('取消',cancel,'ghost'),spacer(),btn('仅加入草稿',()=>task.deliver(true),'secondary'))
    if (!task.draftOnly) actions.append(btn('确认并发送',()=>task.deliver(false),'primary'))
    const foot=row('dialogFoot',
      actions,
      row('cautions',icon('info',12),label('仅加入草稿也可能立即上传附件，但不会发送消息。','microText'))
    )
    dlg.append(head,scroll,foot)
    dlg.addEventListener('cancel',event=>{event.preventDefault();cancel()})
    this.wrap.append(dlg)
    dlg.showModal()
  }
}
