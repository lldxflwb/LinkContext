import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import {harness} from './harness.mjs'
import {link} from './fixtures/x.mjs'

const results=[]
const h=await harness({store:true,templatePanel:true})
const button=(parent,name)=>parent.getByRole('button',{name,exact:true}).first()
const display=(root,text)=>root.getByText(text,{exact:false}).first().waitFor({timeout:18000})
const question=key=>'请根据资料回答 '+link(key)
const only=process.env.LC_TEST_FILTER
let current
async function run(title,fn) {
  if (only && !new RegExp(only).test(title)) return
  current=null
  const start=Date.now()
  const before=h.media.length
  try {
    await fn()
    assert.deepEqual(h.errors,[])
    assert.deepEqual(h.videoRequests,[])
    assert.deepEqual(h.unmatched,[])
    assert.ok(h.media.slice(before).every(url=>new URL(url).hostname==='pbs.twimg.com'))
    results.push({title,ok:true,ms:Date.now()-start})
    console.log('PASS',title)
  } catch(e) {
    console.error('FAIL',title,e.stack?.slice(0,1200))
    if (current) {
      console.error('Preview:',(await current.panel.innerText({timeout:500}).catch(()=>'-')).slice(-480))
      console.error('State:',JSON.stringify(await current.read().catch(()=>null)).slice(0,600))
    }
    results.push({title,ok:false,error:e.message.slice(0,500)})
  } finally {
    for (const p of h.context.pages()) if (p.url()!=='about:blank') await p.close().catch(()=>{})
  }
}

async function start(site,mode,params='',presentation='markdown',fallbackInline=true) {
  await h.settings({global:mode,presentation,fallbackInline})
  current=await h.newPage(site,params)
  return current
}
async function sent(p) {
  await display(p.panel,'已确认发出')
  const s=await p.read()
  assert.equal(s.sent.length,1)
  assert.ok(s.uploads.every(f=>f.type.startsWith('image/') || f.type==='text/markdown'))
  assert.deepEqual(s.ready,s.uploads.map(f=>f.name))
  return s
}
async function unchanged(p,key) {
  assert.deepEqual(await p.read(),{text:question(key),uploads:[],sent:[],ready:[]})
}
function checkNote(text) {
  assert.match(text,/未附加视频内容/)
  assert.match(text,/仅依据已提供的文字和图片回答，不要推测视频细节/)
  assert.doesNotMatch(text,/https?:\/\/(?:video|pbs)\.twimg\.com|\.mp4|取帧|拼图/)
}
const filename='post-01-cover-01.jpg'
try {
  await run('图文版 · 权限、样例和来源预览只列静态封面与时长',async()=>{
    const p=await start('gemini','ask')
    const page=await h.context.newPage()
    await page.goto(h.optionsURL)
    const grants=await h.worker.evaluate(()=>chrome.permissions.getAll())
    assert.ok(!grants.permissions.includes('offscreen'))
    assert.ok(!grants.origins.some(x=>x.includes('video.twimg.com')))
    await display(page,'图文版')
    await page.getByLabel('测试帖子链接').fill(link('video'))
    await button(page,'读取并预览').click()
    await display(page,'清除测试资料')
    const summary=await page.locator('.result').first().innerText()
    assert.match(summary,/含视频 · 1:20/)
    assert.match(summary,/静态封面/)
    assert.match(summary,/图文版无法附加视频/)
    assert.equal(await page.locator('.result').first().getByRole('button',{name:'下载',exact:true}).count(),1)
    await page.getByRole('link',{name:'附加',exact:true}).click()
    await page.getByRole('button',{name:'测试附加规则'}).nth(1).click()
    await display(page,'已找到提问框')
    const report=await page.locator('.result').nth(1).innerText()
    assert.match(report,/静态封面/)
    assert.doesNotMatch(summary+report,/MP4|取帧|拼图/)
    assert.equal((await p.read()).uploads.length,0)
  })

  for (const site of ['chatgpt','gemini']) {
    await run('图文版 · '+site+' 默认不访问，用户操作后只把封面与文档加入草稿',async()=>{
      const p=await start(site,'ask')
      const n=h.visits.length
      await p.draft(question('video'))
      await display(p.panel,'读取并附加到草稿')
      await p.page.waitForTimeout(700)
      assert.equal(h.visits.length,n)
      await unchanged(p,'video')
      await button(p.panel,'读取并附加到草稿').click()
      await display(p.panel,'已加入草稿')
      assert.match(await p.panel.innerText(),/含 1:20 视频 · 仅附静态封面/)
      const s=await p.read()
      assert.equal(s.sent.length,0)
      assert.equal(s.text,question('video'))
      assert.deepEqual(s.uploads.map(f=>f.name),[filename,'context.md'])
      const md=s.uploads[1].content
      checkNote(md)
      assert.match(md,/1:20/)
      assert.ok(md.includes(']('+filename+')'))
      assert.ok(!md.includes('请根据资料回答'))
    })
    await run('图文版 · '+site+' 确认预览、下载与一次提交使用相同的 Markdown',async()=>{
      const p=await start(site,'confirm','existing')
      await p.draft(question('video'))
      await display(p.panel,'仅附静态封面')
      assert.equal(await p.panel.locator('.posterCard').count(),1)
      assert.equal(await p.panel.locator('.posterThumb img').count(),1)
      assert.equal(await p.panel.locator('select').count(),0)
      assert.equal(await p.panel.locator('.posterThumb').getAttribute('aria-pressed'),'true')
      assert.match(await p.panel.innerText(),/含视频 · 1:20/)
      await unchanged(p,'video')
      const down=p.page.waitForEvent('download')
      await button(p.panel,'下载 context.md').click()
      const bytes=await readFile(await (await down).path(),'utf8')
      checkNote(bytes)
      await p.send.click()
      const dialog=p.panel.locator('dialog')
      await display(dialog,'核对本次提问')
      assert.match(await dialog.locator('.reviewVideo').innerText(),/仅附静态封面/)
      assert.equal(await dialog.locator('.mdPreview').textContent(),bytes)
      await unchanged(p,'video')
      await button(dialog,'确认并发送').click()
      const s=await sent(p)
      assert.deepEqual(s.sent[0].files,['已有文件.txt',filename,'context.md'])
      assert.equal(s.sent[0].text,question('video'))
      assert.equal(s.uploads[1].content,bytes)
    })
    await run('图文版 · '+site+' 无文件入口只追加视频说明，无虚构的封面附件',async()=>{
      const p=await start(site,'auto','noFile')
      await p.draft(question('video'))
      await p.send.click()
      const s=await sent(p)
      assert.deepEqual(s.uploads,[])
      checkNote(s.sent[0].text)
      assert.match(s.sent[0].text,/时长 1:20/)
      assert.doesNotMatch(s.sent[0].text,/仅附静态封面|引用附件清单|\.jpg/)
    })
  }

  await run('图文版 · 完整入口直接追加正文，封面在核对后才写入附件清单',async()=>{
    const p=await start('gemini','auto','','inline')
    await p.draft(question('video'))
    await p.send.click()
    const s=await sent(p)
    assert.equal(s.uploads.length,1)
    assert.equal(s.uploads[0].type,'image/jpeg')
    const text=s.sent[0].text
    checkNote(text)
    assert.ok(text.includes('引用附件清单') && text.includes(s.uploads[0].name) && text.includes('静态封面'))
  })
  await run('图文版 · 取消封面后文档和复制正文仍保留视频说明',async()=>{
    const p=await start('chatgpt','confirm')
    await p.draft(question('video'))
    await display(p.panel,'仅附静态封面')
    await p.panel.locator('.posterThumb').click()
    await display(p.panel,'未选封面')
    await button(p.panel,'复制引用正文').click()
    await display(p.panel,'已复制引用正文')
    checkNote(await p.page.evaluate(()=>navigator.clipboard.readText()))
    await button(p.panel,'预览提问').click()
    const dialog=p.panel.locator('dialog')
    const md=await dialog.locator('.mdPreview').textContent()
    checkNote(md)
    assert.doesNotMatch(md,/仅附静态封面|\.jpg/)
    await button(dialog,'取消').click()
    await unchanged(p,'video')
  })
  await run('图文版 · 静态封面失效时自动模式保留说明，不改用视频',async()=>{
    const p=await start('gemini','auto')
    await p.draft(question('brokenPoster'))
    await p.send.click()
    const s=await sent(p)
    assert.deepEqual(s.sent[0].files,['context.md'])
    checkNote(s.uploads[0].content)
    assert.doesNotMatch(s.uploads[0].content,/仅附静态封面|\.jpg/)
  })
  await run('图文版 · 无封面不猜测时长，忽略孤立的播放进度',async()=>{
    const p=await start('chatgpt','confirm')
    await p.draft(question('noPoster'))
    await display(p.panel,'原帖未提供封面')
    await button(p.panel,'预览提问').click()
    const md=await p.panel.locator('.mdPreview').textContent()
    checkNote(md)
    assert.doesNotMatch(md,/0:19|时长|\.jpg/)
  })
  await run('图文版 · 空视频帖保留草稿，用户明确选择后才只附提示',async()=>{
    const p=await start('gemini','auto')
    await p.draft(question('clipOnly'))
    await p.send.click()
    await display(p.panel,'请先确认是否仅附视频提示')
    await unchanged(p,'clipOnly')
    await button(p.panel,'仅附视频提示').click()
    await button(p.panel,'仅加入草稿').click()
    await display(p.panel,'已加入草稿')
    const s=await p.read()
    assert.equal(s.sent.length,0)
    assert.equal(s.uploads.length,1)
    checkNote(s.uploads[0].content)
  })
  await run('图文版 · 没有正文但有静态封面时不冒充完整视频',async()=>{
    const p=await start('gemini','auto')
    await p.draft(question('videoOnly'))
    await p.send.click()
    const s=await sent(p)
    assert.deepEqual(s.sent[0].files,[filename,'context.md'])
    checkNote(s.uploads[1].content)
  })
  await run('图文版 · 时长取总时长，多个视频和普通图片按各自来源排序',async()=>{
    const p=await start('chatgpt','confirm')
    await p.draft([link('mixed'),link('twoClips'),link('durationOnly'),link('photo')].join(' '))
    await display(p.panel,'4 条资料 · 6 个附件')
    await button(p.panel,'预览提问').click()
    const md=await p.panel.locator('.mdPreview').textContent()
    const sections=md.split(/^## 资料 \d/m)
    assert.equal(sections.length,5)
    assert.deepEqual([...sections[1].matchAll(/\]\((post-[^)]+)\)/g)].map(m=>m[1]),['post-01-image-01.jpg','post-01-cover-02.jpg','post-01-image-03.jpg'])
    assert.match(sections[2],/2 段视频（1:20、时长未知）/)
    assert.match(sections[3],/1:02:03/)
    for (const part of sections.slice(1,4)) checkNote(part)
    assert.doesNotMatch(sections[4],/视频说明|未附加视频/)
    assert.equal((await p.read()).uploads.length,0)
  })
  await run('图文版 · 页面静态图片和总时长标签，精确使用原封面链接',async()=>{
    const p=await start('gemini','confirm')
    const before=h.media.length
    await p.draft(question('playerPoster'))
    await display(p.panel,'含视频 · 0:52')
    assert.deepEqual(h.media.slice(before),['https://pbs.twimg.com/ext_tw_video_thumb/abc/screen.jpg?format=jpg&name=small'])
  })
  await run('图文版 · 引用帖视频和正文内链接不冒充主帖视频',async()=>{
    const p=await start('chatgpt','confirm')
    await p.draft(link('quotedClip')+' '+link('fakeClip'))
    await display(p.panel,'2 条资料 · 1 个附件')
    assert.equal(await p.panel.locator('.posterCard').count(),0)
    await button(p.panel,'预览提问').click()
    assert.doesNotMatch(await p.panel.locator('.mdPreview').textContent(),/视频说明|未附加视频/)
  })
  await run('图文版 · 嵌套媒体按视频序号去重，背景封面和分开的总时长可读取',async()=>{
    const p=await start('gemini','confirm')
    await p.draft(link('nestedClip')+' '+link('staticClip'))
    await display(p.panel,'2 条资料 · 3 个附件')
    assert.equal(await p.panel.locator('.posterCard').count(),2)
    assert.deepEqual(await p.panel.locator('.posterTitle').allTextContents(),['含视频 · 1:20','含视频 · 1:09'])
    assert.equal(await p.panel.locator('.posterThumb img').count(),2)
    assert.equal((await p.read()).uploads.length,0)
  })
  await run('图文版 · 只有文档入口仍可附带说明，关闭回退时无入口则暂停',async()=>{
    const p=await start('gemini','auto','documentOnly')
    await p.draft(question('video'))
    await p.send.click()
    const s=await sent(p)
    assert.deepEqual(s.sent[0].files,['context.md'])
    checkNote(s.uploads[0].content)
    assert.doesNotMatch(s.uploads[0].content,/cover-01|仅附静态封面/)
    await p.page.close()
    const other=await start('chatgpt','auto','noFile','markdown',false)
    await other.draft(question('video'))
    await other.send.click()
    await display(other.panel,'本次直接追加正文')
    await unchanged(other,'video')
  })
  await run('图文版 · 封面选中后上传被拒不会静默省略或自动发送',async()=>{
    const p=await start('gemini','auto')
    await p.draft(question('video'))
    await p.page.evaluate(()=>{fixture.fail=true})
    await p.send.click()
    await display(p.panel,'平台未接受')
    const s=await p.read()
    assert.deepEqual(s.sent,[])
    assert.equal(s.text,question('video'))
    assert.deepEqual(s.uploads.map(f=>f.name),[filename])
  })
  await run('图文版 · 懒加载图片仍可补全，缺图时仍暂停',async()=>{
    const p=await start('chatgpt','confirm')
    await p.draft(question('twoLazy'))
    await display(p.panel,'1 条资料 · 3 个附件')
    assert.equal(await p.panel.locator('.thumb img').count(),2)
    await p.draft(question('missing'))
    await display(p.panel,'图片读取失败')
    await unchanged(p,'missing')
  })
} finally {
  await h.context.close()
  const ok=results.filter(r=>r.ok).length
  if (!only) await writeFile('.work/store-results.json',JSON.stringify({results,videoRequests:h.videoRequests.length},null,2))
  console.log('图文版浏览器场景',ok+'/'+results.length,'视频域名请求',h.videoRequests.length)
  if (!results.length || ok!==results.length || h.videoRequests.length) process.exitCode=1
}
