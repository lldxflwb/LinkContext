import assert from 'node:assert/strict'
import {harness} from './harness.mjs'
import {link} from './fixtures/x.mjs'
import {writeFile} from 'node:fs/promises'
const viewports=[[320,650],[360,740],[390,850],[540,720],[620,750],[768,680],[1024,768],[1280,800],[1440,900],[1170,440]]
const report=[]
const store=process.argv[2]==='store'
const h=await harness({store})
let scheme
async function check(page,state) {
  // A stationary pointer can end up over a different control on resize.
  // Measure resting layouts consistently and test thumbnail hover separately.
  await page.mouse.move(0,0)
  for(const [width,height] of viewports) {
    await page.setViewportSize({width,height})
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))))
    const issue=await page.evaluate(({state,scheme})=>{
      const root=document.querySelector('linkcontext-preview')?.shadowRoot||document
      const surface=root.querySelector('dialog[open]')||root.querySelector('.sheet')||document.documentElement
      const rect=surface.getBoundingClientRect()
      const out=[]
      if (root!==document && !root.querySelector('.wrap.'+scheme)) out.push('未正确匹配页面主题')
      if (root===document && !matchMedia('(prefers-color-scheme: '+scheme+')').matches) out.push('管理页主题不符')
      if (surface.scrollWidth>surface.clientWidth+1) out.push('内容横向溢出 '+(surface.scrollWidth-surface.clientWidth)+'px')
      // Opening permission details can scroll an ordinary settings document.
      // Only a fixed sheet or modal must stay fully inside the viewport.
      const page=surface===document.documentElement
      if (rect.left<0 || rect.right>innerWidth+.5) out.push('横向超出视口')
      if ((page?rect.top+scrollY:rect.top)<-.5 || (!page && rect.bottom>innerHeight+.5)) out.push('纵向超出视口')
      if (['hint','video','multi','fallback','unsupported','zip','shelf-hint','shelf-picker','shelf-preview'].includes(state)) {
        const target=document.querySelector('form').getBoundingClientRect()
        if (rect.bottom>target.top && rect.top<target.bottom) out.push('遮挡提问框')
      }
      const elements=surface.querySelectorAll('select,button,input,a,.tierTitle,.compactHint,.mediaNote,.fileName,.tierFlow,.posterState,.posterTitle,.reviewVideo,.version')
      for (const el of elements) {
        if (!el.getClientRects().length) continue
        const r=el.getBoundingClientRect()
        if (r.left<rect.left-1 || r.right>rect.right+1) out.push('控件越界 '+(el.ariaLabel || el.textContent).slice(0,30))
        if (el.matches('.compactHint,button,.mediaNote,.fileName') && el.scrollWidth>el.clientWidth+1) out.push('控件内容截断 '+(el.ariaLabel || el.textContent).slice(0,30))
      }
      return [...new Set(out)]
    },{state,scheme})
    if (state==='multi' && width===1440) {
      const thumb=page.locator('linkcontext-preview .thumb').first()
      const before=await thumb.boundingBox()
      await thumb.hover()
      const inside=await thumb.evaluate(async el=>{
        const image=el.querySelector('img')
        await Promise.all(image.getAnimations().map(a=>a.finished))
        const box=el.getBoundingClientRect(),mark=el.querySelector('.check').getBoundingClientRect()
        return el.matches(':hover') && getComputedStyle(el).overflow==='hidden' &&
          mark.width>0 && mark.height>0 && mark.left>=box.left && mark.right<=box.right &&
          mark.top>=box.top && mark.bottom<=box.bottom
      })
      const after=await thumb.boundingBox()
      if (!inside || before.width!==after.width || before.height!==after.height) issue.push('悬停时缩略图尺寸改变或选中标志被裁切')
      await page.mouse.move(0,0)
      await thumb.locator('img').evaluate(async el=>Promise.all(el.getAnimations().map(a=>a.finished)))
    }
    if (issue.length) {
      console.log('FAIL',scheme,state,width,height,issue)
      await page.screenshot({path:'.work/layout-'+scheme+'-'+state+'-'+width+'.png',animations:'disabled'})
    }
    report.push({scheme,state,width,height,issue})
  }
}
async function exercise() {
  await h.settings({global:'ask'})
  const page=await h.context.newPage()
  await page.emulateMedia({colorScheme:scheme})
  await page.goto(h.optionsURL)
  await page.getByText('测试获取规则').waitFor()
  await check(page,'source')
  await page.getByRole('button',{name:'外部服务',exact:true}).click()
  await check(page,'source-consent')
  await page.getByRole('button',{name:'取消',exact:true}).click()
  await page.getByLabel('测试帖子链接').fill(link('multi'))
  await page.getByRole('button',{name:'读取并预览'}).click()
  await page.getByText('清除测试资料').waitFor({timeout:15000})
  await page.getByText('图片说明',{exact:true}).first().click()
  await page.getByText('查看站点权限与用途',{exact:true}).click()
  await check(page,'source-result')
  for (const name of ['GitHub','小红书','Reddit']) await page.getByRole('button',{name:name+' 授权与设置'}).click()
  await page.getByText('查看GitHub站点权限与用途',{exact:true}).click()
  await check(page,'source-expanded')
  await page.getByRole('link',{name:'附加',exact:true}).click()
  await page.getByText('全局附加方式').waitFor()
  await check(page,'settings')
  await page.getByLabel('ChatGPT 发送方式').selectOption('auto')
  await page.getByLabel('ChatGPT 触发时机').waitFor()
  await check(page,'advanced')
  await page.getByRole('button',{name:'Google AI Studio 授权与设置'}).click()
  await page.getByLabel('Gemini 资料形式').selectOption('zip')
  await page.getByText('查看Google AI Studio站点权限与用途',{exact:true}).click()
  await check(page,'platform-expanded')
  await page.getByRole('link',{name:'暂存',exact:true}).click()
  await page.getByLabel('选择本地图片').setInputFiles({name:'增长趋势-'+('product-series-').repeat(7)+'2026.jpg',mimeType:'image/jpeg',buffer:h.jpeg})
  await page.locator('.savedItem').waitFor()
  await check(page,'shelf-settings')
  await h.settings({global:'ask'})
  const q=await h.newPage('chatgpt','zip')
  await q.page.emulateMedia({colorScheme:scheme})
  await q.page.addStyleTag({content:'form{left:max(8px,calc(50% - 360px));width:min(720px,calc(100% - 16px));bottom:min(5%,50px)}#decoy{display:none}'+(scheme==='dark'?'body,form{background:#16161a;color:white}':'')})
  await q.draft('分析图中趋势 '+link('multi'))
  await q.panel.getByText('暂存 · 1',{exact:true}).waitFor()
  await q.panel.locator('.compactHint').filter({hasText:'是否读取并附加'}).waitFor()
  await check(q.page,'shelf-hint')
  await q.panel.getByText('暂存 · 1',{exact:true}).click()
  await q.panel.locator('.clipRow').click()
  await check(q.page,'shelf-picker')
  await q.panel.getByText('预览所选 · 1',{exact:true}).click()
  await q.panel.getByText('重新读取',{exact:true}).waitFor()
  await check(q.page,'shelf-preview')
  await q.panel.getByText('本次打包 ZIP',{exact:true}).click()
  await q.panel.getByText('context.zip · 内含 2 个文件').waitFor()
  await check(q.page,'zip')
  await q.panel.getByRole('button',{name:'预览提问',exact:true}).click()
  await q.panel.locator('dialog').waitFor()
  await check(q.page,'zip-review')
  await q.page.close()
  await page.getByRole('button',{name:'移除',exact:true}).click()
  await page.getByText('还没有暂存资料').waitFor()
  await page.close()
  await h.settings({global:'ask'})
  const p=await h.newPage('chatgpt')
  await p.page.emulateMedia({colorScheme:scheme})
  if (scheme==='dark') await p.page.addStyleTag({content:'body,form{background:#16161a;color:white}'})
  await p.page.addStyleTag({content:'form{left:max(8px,calc(50% - 360px));width:min(720px,calc(100% - 16px));bottom:min(5%,50px)}#decoy{display:none}'})
  await p.draft('检查资料 '+link('video'))
  await p.panel.getByText('忽略',{exact:true}).waitFor()
  await check(p.page,'hint')
  await h.settings({global:'confirm'})
  await p.panel.getByText('重新读取',{exact:true}).waitFor({timeout:15000})
  await check(p.page,'video')
  await p.send.click()
  await p.panel.locator('dialog').waitFor()
  await check(p.page,'review')
  await p.panel.locator('dialog').getByRole('button',{name:'取消'}).click()
  await p.draft('对比这组图片 '+link('multi'))
  await p.panel.getByText('1 条资料 · 4 个附件').waitFor({timeout:15000})
  await check(p.page,'multi')
  await p.page.close()
  const text=await h.newPage('chatgpt','noFile')
  await text.page.emulateMedia({colorScheme:scheme})
  await text.page.addStyleTag({content:'form{left:max(8px,calc(50% - 360px));width:min(720px,calc(100% - 16px));bottom:min(5%,50px)}#decoy{display:none}'+(scheme==='dark'?'body,form{background:#16161a;color:white}':'')})
  await text.draft('只追加正文 '+link('photo'))
  await text.panel.getByText('正文将注明该媒体未附加。').waitFor({timeout:15000})
  await check(text.page,'fallback')
  await h.settings({global:'confirm',fallbackInline:false})
  await text.panel.getByText('本次直接追加正文',{exact:true}).waitFor()
  await check(text.page,'unsupported')
  await text.page.close()
  assert.equal(h.errors.length,0)
}
try {
  for (scheme of ['light','dark']) await exercise()
} finally {
  await h.context.close()
  await writeFile(store?'.work/layout-store-results.json':'.work/layout-results.json',JSON.stringify(report,null,2))
}
console.log(store?'图文版':'完整版','视口布局测试',report.filter(x=>!x.issue.length).length+'/'+report.length)
assert.equal(report.filter(x=>x.issue.length).length,0)
