import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises'
import {harness} from './harness.mjs'
import {examples as url,fixtureRoute,targets} from './fixtures/sites.mjs'
import {link} from './fixtures/x.mjs'
import sharp from 'sharp'

const store=process.argv[2]==='store'
const edition=store?'store':'full'
const report=[]
const filter=process.env.LC_TEST_FILTER
const requests=[]
const photos=await Promise.all(Array.from({length:60},(_,i)=>
  sharp({create:{width:160+i,height:100,channels:3,background:{r:i*4,g:76,b:142}}}).jpeg().toBuffer()))
const route=(u,r)=>{
  requests.push({url:u.href,kind:r.headers['sec-fetch-dest']})
  if (u.hostname.endsWith('.douyinpic.com')) {
    const n=u.pathname.match(/^\/album-(\d+)~/)
    if (n) return {type:'image/jpeg',body:photos[Number(n[1])-1]}
    if (u.pathname.startsWith('/bad~')) return {type:'text/plain',body:'missing',status:403}
  }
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
    ['redAlbum',/起点[\s\S]{630,}终点 #风景#旅行[\s\S]*景色 1[\s\S]*景色 17/,17],
    ['reddit',/社区正文/,0],['weibo',/转发原文[\s\S]*原文说明/,1]
  ]) {
    await run('来源 · '+key+' 仅预览目标内容，核对图数和引用边界',async()=>{
      if (key==='redAlbum') await start('chatgpt','confirm','zip','zip')
      else await start('chatgpt')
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
  await run('抖音大图集 · 120 个背景和前景节点只下载 60 个文件，解压后逐字节核对顺序',async()=>{
    await h.settings({xResolver:'tgx'})
    const start=requests.length
    const o=await settingsPage('#get')
    await button(o,'抖音 授权与设置').click()
    const card=o.locator('[data-rule=douyin]')
    await card.getByLabel('测试抖音链接').fill(url.dyAlbum)
    await button(card,'读取并预览').click()
    await show(card,'图片已读取 60 / 60',24000)
    const result=await card.locator('.result').innerText()
    assert.match(result,/摄影者[\s\S]*开头段落[\s\S]{770,}📷尾段#摄影#旅行/)
    assert.doesNotMatch(result,/无关推荐|展开|仅封面|重复媒体|TGX/)
    assert.equal(await card.locator('.file').count(),60)
    const network=requests.slice(start)
    assert.equal(network.filter(r=>r.url.includes('douyinpic.com/')).length,60)
    assert.ok(!network.some(r=>r.url.includes('tgx.one')))
    const file=o.waitForEvent('download')
    await button(card,'下载图文 ZIP').click()
    const path=temp+'/album.zip'
    await (await file).saveAs(path)
    const list=execFileSync('unzip',['-Z1',path],{encoding:'utf8'}).trim().split('\n')
    const doc=execFileSync('unzip',['-p',path,'context.md'],{encoding:'utf8'})
    assert.equal(list.length,61)
    assert.equal(list[0],'context.md')
    assert.match(doc,/📷尾段#摄影#旅行/)
    assert.doesNotMatch(doc,/douyinpic|test=preview|无关推荐/)
    let last=0
    for (const [i,image] of photos.entries()) {
      const name='post-01-image-'+String(i+1).padStart(2,'0')+'.jpg'
      assert.equal(list[i+1],name)
      assert.deepEqual(execFileSync('unzip',['-p',path,name]),image)
      const pos=doc.indexOf(']('+name+')')
      assert.ok(pos>last)
      last=pos
    }
  })
  await run('TGX 解析 · 外部开关先披露网址和接收方，取消和默认提示不触发访问',async()=>{
    const mark=requests.length
    await h.settings({})
    const o=await settingsPage('#get')
    const local=button(o,'本机解析')
    assert.equal(await local.getAttribute('aria-pressed'),'true')
    await button(o,'外部服务').click()
    await show(o,'发送给 TGX.one 的内容')
    assert.equal(await local.getAttribute('aria-pressed'),'true')
    await button(o,'取消').click()
    assert.equal(await o.locator('#tgx-details').isVisible(),false)
    await button(o,'外部服务').click()
    await button(o,'同意并启用 TGX.one').click()
    await o.locator('.resolver [aria-pressed=true]').filter({hasText:'外部服务'}).waitFor()
    const pref=await h.worker.evaluate(async()=>(await chrome.storage.local.get('settings')).settings)
    assert.equal(pref.xResolver,'tgx')
    await o.close()
    await start('chatgpt','ask','','markdown',{xResolver:'tgx'})
    await p.draft(link('photo'))
    await show(p.panel,'X 网址交给 TGX.one')
    await p.page.waitForTimeout(760)
    await noChange(link('photo'))
    assert.ok(!requests.slice(mark).some(r=>r.url.includes('tgx.one')))
  })
  await run('图集并发 · 60 和 17 张图按来源隔离，重读和取消互不影响',async()=>{
    await h.settings({})
    const o=await settingsPage('#get')
    const dy=o.locator('[data-rule=douyin]'),xhs=o.locator('[data-rule=xhs]')
    for (const name of ['抖音','小红书']) await button(o,name+' 授权与设置').click()
    await dy.getByRole('textbox').fill(url.dyAlbum)
    await xhs.getByRole('textbox').fill(url.redAlbum)
    await button(dy,'读取并预览').click()
    await show(dy,'正在用当前浏览器读取抖音')
    await button(xhs,'读取并预览').click()
    await Promise.all([show(dy,'图片已读取 60 / 60'),show(xhs,'图片已读取 17 / 17')])
    assert.equal(await xhs.locator('.file').count(),17)
    assert.equal(await dy.locator('.file').count(),60)
    await button(xhs,'读取并预览').click()
    await button(xhs,'取消读取').click()
    await show(xhs,'已取消读取')
    assert.equal(await dy.locator('.file').count(),60)
    assert.equal(await xhs.locator('.file').count(),0)
  })
  await run('TGX 解析 · 只提交规范化公开 X 网址，不发送查询参数、问题、作者简介或 CDN 地址',async()=>{
    const mark=requests.length
    await start('chatgpt','confirm','','markdown',{xResolver:'tgx'})
    const text='机密测试内容 '+link('photo').replace('x.com','twitter.com')+'/photo/2?tracking=private'
    await p.draft(text)
    await show(p.panel,'重新读取')
    const md=await (await preview(p)).locator('.mdPreview').textContent()
    assert.match(md,/外部作品正文[\s\S]*结尾段落/)
    assert.doesNotMatch(md,/作者简介|关注人数|private|profile_banners|media\.tgx|机密测试内容/)
    assert.equal((md.match(/!\[/g)||[]).length,2)
    const opened=requests.slice(mark).map(r=>new URL(r.url))
    assert.deepEqual(opened.filter(u=>u.hostname==='tgx.one'&&u.pathname==='/observed').map(u=>u.searchParams.get('address')),[link('photo')])
    assert.ok(!opened.some(u=>['x.com','publish.x.com','media.tgx.one'].includes(u.hostname)))
    await noChange(text)
  })
  await run('TGX 解析 · 视频按版本处理，图文版只附静态封面和提示',async()=>{
    await start('gemini','auto','','markdown',{xResolver:'tgx'})
    const mark=requests.length
    await p.draft(link('video'))
    await p.send.click()
    const state=await sent()
    assert.deepEqual(state.sent[0].files,[store?'post-01-cover-01.jpg':'post-01-video-01.mp4','context.md'])
    const hits=requests.slice(mark).filter(r=>r.url.includes('media.tgx.one'))
    assert.equal(hits.length,store?0:1)
    if (store) {
      assert.match(state.uploads.at(-1).content,/未附加视频内容/)
      assert.match(state.uploads.at(-1).content,/0:04/)
    }
    else assert.match(hits[0].url,/fixture-video-720/)
  })
  for (const [user,notice] of [['wrong','无法核对 TGX.one'],['missing','TGX.one 未找到']]) {
    await run('TGX 解析 · '+user+' 外部异常不能回退到个人账号或自动提交',async()=>{
      await start('chatgpt','auto','','markdown',{xResolver:'tgx'})
      const mark=requests.length
      const prompt=link('photo').replace('/demo/','/'+user+'/')
      await p.draft(prompt)
      await p.send.click()
      await show(p.panel,notice)
      await noChange(prompt)
      assert.ok(!requests.slice(mark).some(r=>['x.com','publish.x.com'].includes(new URL(r.url).hostname)))
    })
  }
  await run('TGX 解析 · 切换时不重放原有提问，旧结果失效，重新读取才走本机',async()=>{
    await start('chatgpt','confirm','','markdown',{xResolver:'tgx'})
    await p.draft(link('photo'))
    await show(p.panel,'外部作品正文')
    const mark=requests.length
    await h.settings({global:'confirm',xResolver:'local'})
    await show(p.panel,'X 解析方式已更改')
    await noChange(link('photo'))
    assert.equal((await p.panel.innerText()).includes('外部作品正文'),false)
    assert.equal(requests.slice(mark).filter(r=>r.url===link('photo')).length,0)
    await button(p.panel,'重试').click()
    await show(p.panel,'目标正文 photo')
    assert.equal(requests.slice(mark).filter(r=>r.url===link('photo')).length,1)
    assert.ok(!requests.slice(mark).some(r=>r.url.includes('tgx.one')))
  })
  await run('TGX 解析 · 原站需要登录时仍然只访问本机，绝不自动改用第三方',async()=>{
    await start('chatgpt','auto')
    const mark=requests.length
    await p.draft(link('login'))
    await p.send.click()
    await show(p.panel,'需要登录 X')
    await noChange(link('login'))
    assert.ok(!requests.slice(mark).some(r=>r.url.includes('tgx.one')||r.url.includes('publish.x.com')))
  })
  await run('TGX 解析 · 切换方式时清理本次外部文件和衍生图，保留其他来源',async()=>{
    await start('chatgpt','confirm','','markdown',{xResolver:'tgx'})
    const text=link('video')+' '+url.wechat
    await p.draft(text)
    await show(p.panel,'重新读取')
    await show(p.panel,'外部作品正文')
    await show(p.panel,'今日正文')
    const files=()=>h.worker.evaluate(async()=>{
      const db=await new Promise(resolve=>{const q=indexedDB.open('linkcontext-tmp');q.onsuccess=()=>resolve(q.result)})
      const rows=await new Promise(resolve=>{const q=db.transaction('files').objectStore('files').getAll();q.onsuccess=()=>resolve(q.result)})
      db.close()
      const active=(await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0]
      return rows.filter(r=>r.tab===active.id).map(r=>[r.job,r.source||r.blob?.type,r.xResolver])
    })
    const before=await files()
    const x=before.find(r=>r[1]==='x')?.[0]
    const wechat=before.find(r=>r[1]==='wechat')?.[0]
    assert.ok(x && wechat)
    const members=before.filter(r=>r[0]===x)
    assert.equal(members.length,store?2:3)
    assert.ok(members.every(r=>r[2]==='tgx'))
    await h.settings({global:'confirm',xResolver:'local'})
    await show(p.panel,'X 解析方式已更改')
    const after=await files()
    assert.ok(!after.some(r=>r[0]===x))
    assert.equal(after.filter(r=>r[0]===wechat).length,2)
    await show(p.panel,'今日正文')
    await noChange(text)
  })
  await run('TGX 解析 · 正在等待外部结果时切回本机，停止旧请求并关闭专属临时标签',async()=>{
    await start('chatgpt','confirm','','markdown',{xResolver:'tgx'})
    const prompt=link('photo').replace('/demo/','/delay/')
    const mark=requests.length
    await p.draft(prompt)
    await show(p.panel,'正在通过 TGX.one 查询')
    for (let i=0;i<30&&!requests.slice(mark).some(r=>r.url.startsWith('https://tgx.one/observed'));i++) await p.page.waitForTimeout(100)
    assert.equal(requests.slice(mark).filter(r=>r.url.startsWith('https://tgx.one/observed')).length,1)
    await h.settings({global:'confirm',xResolver:'local'})
    await show(p.panel,'X 解析方式已更改')
    await p.page.waitForTimeout(950)
    assert.ok(!h.context.pages().some(page=>page.url()==='https://tgx.one/'))
    assert.ok(!requests.slice(mark).some(r=>['x.com','publish.x.com'].includes(new URL(r.url).hostname)))
    await noChange(prompt)
  })
  for (const [key,warning] of [['gap','图集显示 3 项'],['dyPartial','图集显示 9 项'],['dyMixed','图片读取失败'],['blocked','页面受限'],['expired','图片读取失败'],['external','接管'],
    ['dySameCount','图片与相册页码无法一一对应'],['dySurplus','图片与相册页码无法一一对应'],['redEmpty','未读取到作品配图'],['redSummary','只读取到页面公开摘要'],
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
