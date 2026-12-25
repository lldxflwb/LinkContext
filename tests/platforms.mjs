import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises'
import {harness} from './harness.mjs'
import {examples as url,fixtureRoute,targets} from './fixtures/sites.mjs'
import {link} from './fixtures/x.mjs'

const store=process.argv[2]==='store'
const edition=store?'store':'full'
const report=[]
const filter=process.env.LC_TEST_FILTER
const requests=[]
const route=(u,r)=>{
  requests.push({url:u.href,kind:r.headers['sec-fetch-dest']})
  return fixtureRoute(u,r)
}
const h=await harness({store,manual:true,templatePanel:true,route})
const temp=await mkdtemp('.work/platforms-')
let p
const button=(n,t)=>n.getByRole('button',{name:t,exact:true}).first()
const show=(n,t,timeout=19000)=>n.getByText(t,{exact:false}).first().waitFor({timeout})
const preview=async p=>{
  await button(p.panel,'预览提问').click()
  const dlg=p.panel.locator('dialog')
  await dlg.waitFor()
  return dlg
}
const ask=(site,key)=>'请概括这段资料 '+url[key]
async function run(title,fn) {
  if (filter && !new RegExp(filter).test(title)) return
  const start=Date.now(),errors=h.errors.length
  p=null
  try {
    await fn()
    assert.deepEqual(h.errors.slice(errors),[])
    if (store) assert.deepEqual(h.videoRequests,[])
    report.push({title,ok:true,ms:Date.now()-start})
    console.log('PASS',title)
  } catch(e) {
    console.error('FAIL',title,e.stack?.slice(0,1150))
    if (p && !p.page.isClosed()) {
      console.error('Panel:',(await p.panel.innerText({timeout:600}).catch(()=>'-')).slice(0,600))
      console.error('Draft:',JSON.stringify(await p.read().catch(()=>null)).slice(0,520))
      await p.page.screenshot({path:temp+'/failed-'+report.length+'.png'}).catch(()=>{})
    }
    report.push({title,ok:false,error:e.message.slice(0,200)})
  } finally {
    for (const page of h.context.pages()) if (page.url()!=='about:blank') await page.close().catch(()=>{})
  }
}
async function start(site,mode='confirm',params='',presentation='markdown',extra={}) {
  await h.settings({global:mode,overrides:{[site]:{presentation}},...extra})
  if (!targets[site]) {p=await h.newPage(site,params);return p}
  const page=await h.context.newPage()
  await page.goto('https://'+targets[site][0]+'/?'+params)
  await page.bringToFront()
  await page.waitForFunction(()=>!!window.fixture)
  const editor=page.locator('.wrap').first().locator('textarea,[contenteditable]').first()
  const send=page.locator('#send'),panel=page.locator('linkcontext-preview .wrap')
  const draft=async text=>{await page.evaluate(t=>fixture.setText(t),text);await editor.click()}
  const read=()=>page.evaluate(()=>({text:fixture.getText(),uploads:fixture.uploads,sent:fixture.sent,ready:fixture.ready}))
  p={page,draft,read,panel,editor,send}
  return p
}
async function sent() {
  await show(p.panel,'已确认发出',25000)
  const s=await p.read()
  assert.equal(s.sent.length,1)
  assert.deepEqual(s.sent[0].files,s.ready)
  return s
}
async function noChange(text) {
  assert.deepEqual(await p.read(),{text,uploads:[],ready:[],sent:[]})
}
async function menu(kind) {
  const page=await h.context.newPage()
  await page.goto('https://example.org/manual?private=test-only#section')
  await page.bringToFront()
  if (kind==='selection') await page.locator('#selection').selectText()
  const id=await h.worker.evaluate(type=>fixtureCapture(type,'https://example.org/chart.jpg'),kind)
  await page.close()
  return id
}
const settingsPage=async hash=>{
  const page=await h.context.newPage()
  await page.goto(h.optionsURL+hash)
  await page.bringToFront()
  return page
}
async function clear() {
  const o=await settingsPage('#shelf')
  await show(o,'本机暂存')
  if (await o.locator('.savedItem').count()) {
    await button(o,'清空暂存').click()
    await button(o,'确认清空').click()
    await show(o,'还没有暂存资料')
  }
  await o.close()
}
try {
  await h.worker.evaluate(()=>fixtureRegister())
  await run('按需站点 · 注册六个目标，停用后只撤除对应脚本',async()=>{
    const list=()=>h.worker.evaluate(async()=>(await chrome.scripting.getRegisteredContentScripts()).map(x=>x.id).sort())
    const all=Object.keys(targets).map(k=>'lc-'+k).sort()
    assert.deepEqual(await list(),all)
    await h.settings({enabled:{grok:false}})
    await h.worker.evaluate(()=>fixtureRegister())
    assert.deepEqual(await list(),all.filter(k=>k!=='lc-grok'))
    await h.settings({})
    await h.worker.evaluate(()=>fixtureRegister())
    assert.deepEqual(await list(),all)
  })
  await run('临时检测 · 精确选择标签页，八个平台都不读取草稿内容、不新增脚本',async()=>{
    const scripts=()=>h.worker.evaluate(async()=>(await chrome.scripting.getRegisteredContentScripts()).map(x=>x.id).sort())
    const original=await scripts()
    for (const site of ['chatgpt','gemini',...Object.keys(targets)]) {
      await start(site,'ask','zip')
      await p.draft('不应出现在检查结果中的机密字样')
      const id=await h.worker.evaluate(async()=>(await chrome.tabs.query({active:true,currentWindow:true}))[0].id)
      const options=await settingsPage('#attach?site='+site+'&tab='+id)
      await button(options,'仅检测此页').click()
      await show(options,'已找到提问框',4500)
      const result=await options.locator('[data-rule='+site+'] .result').innerText()
      assert.doesNotMatch(result,/机密字样/)
      if (['chatgpt','gemini'].includes(site)) assert.match(result,/允许选择 ZIP/)
      await noChange('不应出现在检查结果中的机密字样')
      if (site==='kimi') {
        await options.goto(h.optionsURL+'#attach?site=deepseek&tab='+id)
        await button(options,'仅检测此页').click()
        await show(options,'页面已关闭、跳转或临时授权已结束',4000)
      }
      await options.close()
      await p.page.close()
    }
    assert.deepEqual(await scripts(),original)
  })
  for (const [key,match,count] of [
    ['github',/只读模式示例/,1],['file',/line2\n> line3/,0],['issue',/复现说明 A/,0],['pull',/合并请求 B/,0],
    ['wechat',/今日正文/,1],['zhihu',/回答 708/,1],['article',/专栏正文/,0],['question',/问题补充/,0],
    ['xhsShort',/小红书正文/,2],['douyin',/抖音作品正文/,1],['dyShort',/抖音作品正文/,1],
    ['dyVideo',/未附加视频内容/,1],['bShort',/时长 1:20/,1],['youtube',/时长 2:03/,1],
    ['inline',/2 段视频，未附加视频内容/,1],['rotated',/照片编号 0[\s\S]*照片编号 1[\s\S]*照片编号 2/,3],
    ['reddit',/社区正文/,0],['weibo',/转发原文[\s\S]*原文说明/,1]
  ]) {
    await run('来源 · '+key+' 仅预览目标内容，核对图数和引用边界',async()=>{
      await start('chatgpt')
      const original=ask('chatgpt',key)
      await p.draft(original)
      await show(p.panel,'重新读取')
      const dlg=await preview(p)
      const text=await dlg.locator('.mdPreview').textContent()
      assert.match(text,match)
      assert.equal((text.match(/!\[/g)||[]).length,count)
      assert.doesNotMatch(text,/无关推荐|错误回答|无关讨论|可见讨论|xsec_token|foo=test|private-test|不要收集表单|隐藏内容/)
      if (key==='file') assert.doesNotMatch(text,/line1|line4/)
      if (key==='xhsShort') {
        assert.ok(text.includes(url.xhs))
        assert.ok(text.indexOf('图 1')<text.indexOf('图 2'))
      }
      await noChange(original)
    })
  }
  await run('GitHub · 网页不完整时只查询官方公开接口',async()=>{
    await start('gemini')
    await p.draft('https://github.com/example/api')
    await show(p.panel,'来自 GitHub 官方公开接口')
    assert.ok(requests.some(x=>x.url==='https://api.github.com/repos/example/api/readme'))
  })
  await run('短链与原文 · 按已核对的最终链接合并，保存草稿不会重复读取或上传',async()=>{
    await start('chatgpt','confirm','zip','zip')
    const text=url.xhsShort+' 和 '+url.xhs
    await p.draft(text)
    await show(p.panel,'与前面的链接指向同一篇原文')
    await show(p.panel,'context.zip · 内含 3 个文件')
    const dlg=await preview(p)
    const md=await dlg.locator('.mdPreview').textContent()
    assert.equal((md.match(/小红书正文/g)||[]).length,1)
    assert.equal((md.match(/!\[/g)||[]).length,2)
    await button(dlg,'仅加入草稿').click()
    await show(p.panel,'已加入草稿')
    const before=requests.length
    await p.page.waitForTimeout(1000)
    assert.equal(requests.length,before)
    await p.send.click()
    assert.deepEqual((await p.read()).sent.map(({text,files})=>({text,files})),[{text,files:['context.zip']}])
  })
  await run('Reddit · 只在主动开启后选取前三条可见评论',async()=>{
    await start('chatgpt','confirm','','markdown',{redditComments:true})
    await p.draft(url.reddit)
    await show(p.panel,'重新读取')
    const text=await (await preview(p)).locator('.mdPreview').textContent()
    assert.match(text,/可见讨论 1/)
    assert.match(text,/可见讨论 3/)
    assert.doesNotMatch(text,/可见讨论 4/)
    await button(p.panel.locator('dialog'),'取消').click()
    await h.settings({global:'confirm',redditComments:false})
    await show(p.panel,'重新读取')
    const without=await (await preview(p)).locator('.mdPreview').textContent()
    assert.doesNotMatch(without,/可见讨论/)
    assert.match(without,/社区正文/)
  })
  await run('分享文案 · 小红书保留打开参数，传给模型的文档隐藏临时参数',async()=>{
    const original='分享笔记 '+url.xhs+'?xsec_token=onlyForXHS&xsec_source=pc_share&track=skip ，还有 '+url.issue
    await start('gemini','auto')
    await p.draft(original)
    await p.send.click()
    const s=await sent()
    assert.equal(s.sent[0].text,original)
    const text=s.uploads.at(-1).content
    assert.match(text,/小红书正文[\s\S]*复现说明 A/)
    assert.doesNotMatch(text,/xsec_token|onlyForXHS|track=skip/)
    assert.ok(requests.some(x=>x.url===url.xhs+'?xsec_token=onlyForXHS&xsec_source=pc_share'))
  })
  for (const [key,warning] of [['gap','图集显示 3 项'],['blocked','页面受限'],['expired','图片读取失败'],['external','接管'],
    ['mismatch','编号与链接不一致'],['idConflict','编号与链接不一致'],['preview','公开预览图']]) {
    await run('保护 · '+key+' 访问异常、跳站或缺图均不自动提交',async()=>{
      await start('gemini','auto')
      await p.draft(url[key])
      await p.send.click()
      await show(p.panel,warning)
      await noChange(url[key])
    })
  }
  for(const [site] of Object.entries(targets)) {
    await run('目标 · '+site+' 确认后交付原图和 Markdown，原问题保留且仅提交一次',async()=>{
      await start(site,'confirm')
      const prompt=ask(site,'wechat')
      await p.draft(prompt)
      await show(p.panel,'重新读取')
      await p.send.click()
      const dlg=p.panel.locator('dialog')
      await show(dlg,'核对本次提问')
      await noChange(prompt)
      const md=await dlg.locator('.mdPreview').textContent()
      await button(dlg,'确认并发送').click()
      const s=await sent()
      assert.equal(s.sent[0].text,prompt)
      assert.deepEqual(s.sent[0].files,['post-01-image-01.jpg','context.md'])
      assert.equal(s.uploads[1].content,md)
      assert.match(md,/今日正文/)
    })
    await run('目标 · '+site+' 无文件入口回退正文，核对编辑器原生输入',async()=>{
      await start(site,'auto','noFile')
      const prompt=ask(site,'file')
      await p.draft(prompt)
      if (site==='aistudio') {
        await p.editor.press('Enter')
        await p.page.waitForTimeout(420)
        assert.equal((await p.read()).sent.length,0)
        await p.draft(prompt)
        await p.editor.press('Control+Enter')
      } else await p.send.click()
      const s=await sent()
      assert.ok(s.sent[0].text.startsWith(prompt))
      assert.match(s.sent[0].text,/line2[\s\S]+line3/)
      assert.deepEqual(s.uploads,[])
      assert.ok(await p.page.evaluate(()=>fixture.changes>=2))
    })
  }
  await run('无法唯一定位发送按钮时仅允许加入草稿',async()=>{
    await start('deepseek','confirm','ambiguous')
    await p.draft(url.issue)
    await show(p.panel,'仅支持加入草稿')
    await show(p.panel,'重新读取')
    await button(p.panel,'仅加入草稿').click()
    await show(p.panel,'已加入草稿')
    assert.equal((await p.read()).sent.length,0)
  })
  await run('撤销平台权限时正在运行的内容脚本退出，不再响应输入',async()=>{
    await start('kimi','ask')
    await p.draft(url.issue)
    await show(p.panel,'忽略')
    await h.worker.evaluate(async()=>{
      await chrome.storage.local.set({removedPlatforms:['kimi']})
      await chrome.storage.local.remove('removedPlatforms')
    })
    await p.panel.waitFor({state:'detached'})
    await p.draft(url.github)
    await p.page.waitForTimeout(650)
    assert.equal(await p.panel.count(),0)
    await noChange(url.github)
  })
  await run('站内跳转 · 离开聊天进入反馈或登录表单后不再识别草稿',async()=>{
    await start('grok','ask')
    await p.draft(url.issue)
    await show(p.panel,'忽略')
    await p.page.evaluate(()=>history.pushState(null,'','/feedback'))
    await p.panel.waitFor({state:'detached'})
    await p.draft(url.xhs)
    await p.page.waitForTimeout(650)
    assert.equal(await p.panel.count(),0)
    await noChange(url.xhs)
    await p.page.evaluate(()=>history.pushState(null,'','/'))
    await show(p.panel,'忽略')
  })
  for (const site of ['chatgpt','gemini']) {
    await run('ZIP · '+site+' 预览、下载、实际交付逐字节一致且仅占一个附件',async()=>{
      await start(site,'confirm','zip','zip')
      const question=url.xhs+' '+url.github
      await p.draft(question)
      await show(p.panel,'context.zip · 内含 4 个文件')
      const pending=p.page.waitForEvent('download')
      await button(p.panel,'下载 context.zip').click()
      const file=await pending
      const path=await file.path()
      const list=execFileSync('unzip',['-Z1',path],{encoding:'utf8'}).trim().split('\n')
      assert.deepEqual(list,['context.md','post-01-image-01.jpg','post-01-image-02.jpg','post-02-image-01.jpg'])
      execFileSync('unzip',['-tq',path])
      const markdown=execFileSync('unzip',['-p',path,'context.md'],{encoding:'utf8'})
      for (const name of list.slice(1)) {
        assert.ok(markdown.includes(']('+name+')'))
        assert.ok(execFileSync('unzip',['-p',path,name]).equals(h.jpeg))
      }
      assert.doesNotMatch(markdown,/\.xhscdn\.com|\.twimg\.com|xsec_token|foo=test/)
      const dlg=await preview(p)
      assert.equal(await dlg.locator('.mdPreview').textContent(),markdown)
      await noChange(question)
      await button(dlg,'确认并发送').click()
      const s=await sent()
      assert.deepEqual(s.sent[0].files,['context.zip'])
      assert.ok(Buffer.from(s.uploads[0].archive,'base64').equals(await readFile(path)))
      assert.equal(s.sent[0].text,question)
    })
  }
  await run('ZIP · Gemini 仅压缩包入口按平台限制排除视频与音频',async()=>{
    await start('gemini','auto','zipOnly','zip')
    await p.draft(link('video'))
    await p.send.click()
    const s=await sent()
    assert.deepEqual(s.sent[0].files,['context.zip'])
    const path=temp+'/gemini.zip'
    await writeFile(path,Buffer.from(s.uploads[0].archive,'base64'))
    const list=execFileSync('unzip',['-Z1',path],{encoding:'utf8'}).trim().split('\n')
    assert.deepEqual(list,['context.md',store?'post-01-cover-01.jpg':'post-01-frames-01.jpg'])
  })
  await run('ZIP · 不支持时明确选择 Markdown，已拒收的文件不能静默重发',async()=>{
    await start('chatgpt','auto','','zip')
    await p.draft(url.file)
    await p.send.click()
    await show(p.panel,'当前输入框不支持 ZIP')
    await noChange(url.file)
    await button(p.panel,'本次用 Markdown').click()
    await button(p.panel,'仅加入草稿').click()
    await show(p.panel,'已加入草稿')
    assert.deepEqual((await p.read()).ready,['context.md'])
    await p.page.close()
    await start('chatgpt','auto','zip','zip')
    await p.page.evaluate(()=>{fixture.fail=true})
    await p.draft(url.file)
    await p.send.click()
    await show(p.panel,'平台未接受 context.zip')
    await p.send.click()
    const s=await p.read()
    assert.deepEqual(s.sent,[])
    assert.deepEqual(s.uploads.map(f=>f.name),['context.zip'])
  })
  await run('ZIP · 仅当前提问切换，设置页按平台独立保存',async()=>{
    await start('chatgpt','confirm','zip')
    await p.draft(url.issue)
    await show(p.panel,'重新读取')
    await button(p.panel,'本次打包 ZIP').click()
    await show(p.panel,'context.zip')
    await button(p.panel,'仅加入草稿').click()
    await show(p.panel,'已加入草稿')
    await p.send.click()
    assert.deepEqual((await p.read()).sent[0].files,['context.zip'])
    const options=await settingsPage('#attach')
    await options.getByLabel('Gemini 资料形式').selectOption('zip')
    await options.reload()
    assert.equal(await options.getByLabel('Gemini 资料形式').inputValue(),'zip')
    assert.notEqual(await options.getByLabel('ChatGPT 资料形式').inputValue(),'zip')
    assert.equal(await options.locator('option[value=zip]').count(),2)
  })
  await run('暂存 · 不同页面的正文、选区和图片只在按序勾选后进入 ZIP',async()=>{
    await clear()
    for (const kind of ['page','selection','image']) await menu(kind)
    await start('gemini','ask','zip','zip')
    await p.draft('只比较选中的内容')
    await button(p.panel,'暂存 · 3').click()
    const clips=p.panel.locator('.clipRow')
    assert.equal(await clips.count(),3)
    await clips.nth(1).click()
    await clips.nth(2).click()
    await clips.nth(0).click()
    await button(p.panel,'预览所选 · 3').click()
    await show(p.panel,'context.zip · 内含 2 个文件')
    const dlg=await preview(p)
    const doc=await dlg.locator('.mdPreview').textContent()
    assert.ok(doc.indexOf('选中文字')<doc.indexOf('选中图片') && doc.indexOf('选中图片')<doc.indexOf('网页正文'))
    assert.match(doc,/蓝色系列连续两个月增长/)
    assert.match(doc,/红色系列高位趋稳/)
    assert.doesNotMatch(doc,/private=test-only|#section|不要收集表单|广告栏|隐藏内容/)
    await noChange('只比较选中的内容')
    await button(dlg,'仅加入草稿').click()
    await show(p.panel,'已加入草稿')
    assert.deepEqual((await p.read()).ready,['context.zip'])
    assert.equal((await p.read()).sent.length,0)
    await clear()
  })
  await run('暂存 · 选择界面中粘贴链接不会开始读取或自动发送',async()=>{
    await clear()
    await menu('selection')
    await start('chatgpt','auto','','markdown',{trigger:'paste'})
    await button(p.panel,'暂存 · 1').click()
    await p.panel.locator('.clipRow').waitFor()
    const visits=h.visits.length
    await p.paste(link('photo'))
    await p.page.waitForTimeout(4400)
    assert.equal(h.visits.length,visits)
    await noChange(link('photo'))
    await clear()
  })
  await run('暂存 · 打开已有草稿后网页重建界面，无需新增第二项或编辑即可选取',async()=>{
    await clear()
    await menu('selection')
    await start('chatgpt','ask')
    await p.draft('已有草稿')
    await button(p.panel,'暂存 · 1').waitFor()
    await p.page.evaluate(()=>document.querySelector('linkcontext-preview').remove())
    await button(p.panel,'暂存 · 1').waitFor()
    await button(p.panel,'暂存 · 1').click()
    await p.panel.locator('.clipRow').waitFor()
    assert.equal(await p.panel.locator('.clipRow').getAttribute('aria-pressed'),'false')
    await button(p.panel,'取消').click()
    await noChange('已有草稿')
    await clear()
    await p.panel.waitFor({state:'detached'})
  })
  await run('暂存 · 移除或过期必须撤销预览，未点击的提问链接不被读取',async()=>{
    await clear()
    await menu('selection')
    await start('chatgpt','ask')
    const startVisits=h.visits.length
    await p.draft(link('video'))
    await button(p.panel,'暂存 · 1').click()
    await p.panel.locator('.clipRow').click()
    await button(p.panel,'预览所选 · 1').click()
    await show(p.panel,'蓝色系列')
    assert.equal(h.visits.length,startVisits)
    const admin=await settingsPage('#shelf')
    await button(admin,'移除').click()
    await show(admin,'还没有暂存资料')
    await admin.close()
    await p.page.bringToFront()
    await show(p.panel,'暂存资料已过期或移除')
    await noChange(link('video'))
    await menu('selection')
    await h.worker.evaluate(async()=>{
      const o=await chrome.storage.session.get('lc-shelf')
      for (const item of o['lc-shelf']) item.expires=0
      await chrome.storage.session.set(o)
    })
    await clear()
    assert.equal(await h.worker.evaluate(async()=>((await chrome.storage.session.get('lc-shelf'))['lc-shelf']||[]).length),0)
  })
  await run('暂存 · 从管理页添加本地图片与已识别链接一起预览、取消和清空',async()=>{
    await clear()
    const page=await settingsPage('#shelf')
    await page.getByLabel('选择本地图片').setInputFiles({name:'chart.jpg',mimeType:'image/jpeg',buffer:h.jpeg})
    await show(page,'chart.jpg')
    await start('kimi','confirm')
    await p.draft(url.issue)
    await show(p.panel,'重新读取')
    await button(p.panel,'暂存 · 1').click()
    await p.panel.locator('.clipRow').click()
    await button(p.panel,'预览所选 · 1').click()
    await show(p.panel,'2 条资料 · 2 个附件')
    const dlg=await preview(p)
    const doc=await dlg.locator('.mdPreview').textContent()
    assert.match(doc,/复现说明 A[\s\S]*chart.jpg/)
    assert.doesNotMatch(doc,/file:\/\/|Users\//)
    await button(dlg,'取消').click()
    await noChange(url.issue)
    await clear()
  })
} finally {
  await h.context.close()
  if (report.every(t=>t.ok)) await rm(temp,{recursive:true,force:true})
  const ok=report.filter(t=>t.ok).length
  if (!filter) await writeFile('.work/platforms-'+edition+'.json',JSON.stringify({results:report,videoRequests:h.videoRequests.length},null,2))
  console.log(edition,'多平台浏览器场景',ok+'/'+report.length,'视频请求',h.videoRequests.length)
  if (!report.length || ok!==report.length || (store && h.videoRequests.length)) process.exitCode=1
}
