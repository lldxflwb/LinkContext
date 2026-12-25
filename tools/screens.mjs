// Render only disposable local fixtures. The real user profile is never used.
import {harness} from '../tests/harness.mjs'
import {link,sourceDocument} from '../tests/fixtures/x.mjs'
import {fixtureRoute} from '../tests/fixtures/sites.mjs'
import sharp from 'sharp'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
const dir=resolve(process.argv[2] || '.work/preview')
const store=process.argv[3]==='store'
await mkdir(dir,{recursive:true})
// Synthetic local charts stand in for a sample post. Capture the extension
// directly from the browser with no account, conversation or external asset.
const images=await Promise.all([
  ['A','#172958','#86c3ff',[36,42,51,68,72,81,97,98,104,108,114,132]],
  ['B','#173d38','#8bdfc8',[80,110,94,81,69,64,101,118,114,96,70,68]],
  ['C','#492c48','#f5bad8',[84,69,61,68,78,90,103,115,118,124,123,125]]
].map(([letter,bg,fg,values])=>{
  const bars=values.map((height,i)=>'<rect x="'+(45+i*40)+'" y="'+(313-height*1.65)+'" rx="6" width="26" height="'+height*1.65+'"/>').join('')
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="560" height="360"><rect width="560" height="360" fill="'+bg+'"/><text x="44" y="72" fill="white" font-family="sans-serif" font-weight="bold" font-size="34">Series '+letter+'</text><g fill="'+fg+'">'+bars+'</g></svg>'
  return sharp(Buffer.from(svg)).jpeg({quality:93}).toBuffer()
}))
const documentFor=id=>sourceDocument(id)
  .replace('目标正文 multi<br>逐行文字与表情<img alt="🍉">','这是三组产品过去 12 个月的活跃用户趋势。<br>每一根柱子代表一个月，三个产品采用同样的统计口径。')
  .replace('目标正文 video<br>逐行文字与表情<img alt="🍉">',store?'过去 12 个月的活跃用户趋势，完整演示见视频。':'演示视频记录了界面的切换过程，请留意最后的变化。')
  .replace('https://pbs.twimg.com/ext_tw_video_thumb/abc/screen.jpg','https://pbs.twimg.com/media/demo1.jpg')
  .replace('>1:20</span>',store?'>1:20</span>':'>0:04</span>')
const h=await harness({store,scale:2,documentFor,images,route:fixtureRoute,manual:true})
try {
  const settings=await h.context.newPage()
  const save=async(page,key)=>page.screenshot({path:dir+'/'+key+'.png',fullPage:true,animations:'disabled'})
  const listing=async(page,key)=>{
    if (!store) return
    await mkdir(dir+'/listing',{recursive:true})
    const prior=page.viewportSize()
    await page.setViewportSize({width:1280,height:800})
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
    await page.screenshot({path:dir+'/listing/'+key+'.png',scale:'css',animations:'disabled'})
    await page.setViewportSize(prior)
  }
  async function saveArea(p,key,dialog=false) {
    const a=await p.panel.locator(dialog?'dialog':'.sheet').boundingBox()
    const b=dialog?a:await p.page.locator('form').boundingBox()
    const x=Math.floor(Math.min(a.x,b.x))-36, y=Math.floor(a.y)-36
    const width=Math.ceil(Math.max(b.x+b.width,a.x+a.width))-x+36, height=Math.ceil(b.y+b.height)-y+36
    await p.page.screenshot({path:dir+'/'+key+'.png',clip:{x,y,width,height},animations:'disabled'})
  }
  await settings.goto(h.optionsURL)
  await settings.getByText('测试获取规则').waitFor()
  await save(settings,'source')
  await listing(settings,'source')
  await settings.getByRole('button',{name:'外部服务',exact:true}).click()
  await settings.locator('[data-rule=x]').screenshot({path:dir+'/resolver.png',animations:'disabled'})
  await settings.getByRole('button',{name:'取消',exact:true}).click()
  await settings.getByRole('link',{name:'附加',exact:true}).click()
  await settings.getByText('全局附加方式').waitFor()
  await save(settings,'settings')
  await listing(settings,'settings')
  await settings.locator('.formatSettings').screenshot({path:dir+'/format.png',animations:'disabled'})
  await settings.emulateMedia({colorScheme:'dark'})
  await save(settings,'settings-dark')
  await settings.setViewportSize({width:390,height:800})
  await save(settings,'settings-phone')
  await settings.close()
  const p=await h.newPage('chatgpt','existing&zip')
  await p.page.addStyleTag({content:'#decoy{display:none} main:before{content:"新对话";display:block;color:#495855;font:600 16px system-ui;padding:16px} form>button{background:#1c2328;color:white;border:0;padding:8px 17px;border-radius:20px;float:right} form{box-shadow:0 2px 12px #0001} .attached button{background:none;border:0}'})
  await p.draft((store?'从帖子和封面能看出什么趋势？ ':'帮我分析这个产品演示，重点看最后几秒。 ')+link('video'))
  await p.panel.getByText('忽略',{exact:true}).waitFor()
  await saveArea(p,'hint')
  await h.settings({global:'confirm'})
  await p.panel.getByText('重新读取',{exact:true}).waitFor({timeout:14000})
  await saveArea(p,'video')
  await listing(p.page,'video')
  const data=await h.worker.evaluate(async()=>{
    const db=await new Promise(r=>{const q=indexedDB.open('linkcontext-tmp');q.onsuccess=()=>r(q.result)})
    const rows=await new Promise(r=>{const q=db.transaction('files').objectStore('files').getAll();q.onsuccess=()=>r(q.result)})
    const blob=rows.find(r=>r.blob?.type==='image/jpeg')?.blob
    if (!blob) return ''
    const raw=new Uint8Array(await blob.arrayBuffer())
    let str=''
    for(let i=0;i<raw.length;i+=8192) str+=String.fromCharCode(...raw.subarray(i,i+8192))
    return btoa(str)
  })
  if (data) await writeFile(dir+(store?'/post-01-cover-01.jpg':'/frames.jpg'),Buffer.from(data,'base64'))
  if (store) {
    const download=p.page.waitForEvent('download')
    await p.panel.getByRole('button',{name:'下载 context.md',exact:true}).click()
    await (await download).saveAs(dir+'/video-context.md')
    await p.page.waitForTimeout(250)
  }
  await p.send.click()
  await p.panel.locator('dialog').waitFor()
  await saveArea(p,'review',true)
  await listing(p.page,'review')
  await p.panel.locator('dialog').getByRole('button',{name:'取消'}).click()
  const question='这三个产品的增长趋势有什么区别？ '+link('multi')
  await p.draft(question)
  await p.panel.getByText('1 条资料 · 4 个附件').waitFor()
  await saveArea(p,'pictures')
  await mkdir(dir+'/example',{recursive:true})
  for (const name of ['context.md','post-01-image-01.jpg','post-01-image-02.jpg','post-01-image-03.jpg']) {
    const download=p.page.waitForEvent('download')
    await p.panel.getByRole('button',{name:'下载 '+name,exact:true}).click()
    await (await download).saveAs(dir+'/example/'+name)
  }
  await p.panel.getByText('本次打包 ZIP',{exact:true}).click()
  await p.panel.getByText('context.zip · 内含 4 个文件').waitFor()
  await saveArea(p,'zip')
  await listing(p.page,'zip')
  await p.panel.getByText('预览提问',{exact:true}).click()
  await p.panel.locator('dialog').waitFor()
  await saveArea(p,'zip-review',true)
  await p.panel.locator('dialog').getByRole('button',{name:'取消'}).click()
  await p.page.emulateMedia({colorScheme:'dark'})
  await p.page.reload()
  await p.page.waitForFunction(()=>!!window.fixture)
  await p.page.addStyleTag({content:'body{background:#131316;color:#f5f5f7}form{background:#252529}.attached div{background:#37373e}.attached button{color:#f5f5f7;background:none;border:0}#decoy{display:none} form>button{background:#f2f3f2;color:#17191a;border:none;border-radius:16px;float:right}'})
  await p.draft(question)
  await p.panel.getByText('1 条资料 · 4 个附件').waitFor()
  await saveArea(p,'pictures-dark')
  await listing(p.page,'pictures-dark')
  await p.page.setViewportSize({width:390,height:850})
  await p.page.addStyleTag({content:'form{left:5vw;bottom:16px;}'})
  await save(p.page,'pictures-phone')
  await p.page.close()
  const doc=await h.context.newPage()
  await doc.goto('https://example.org/manual')
  await doc.bringToFront()
  await doc.locator('#selection').selectText()
  await h.worker.evaluate(()=>fixtureCapture('selection'))
  await doc.close()
  const shelf=await h.context.newPage()
  await shelf.goto(h.optionsURL+'#shelf')
  for (const [i,name] of ['月活跃用户趋势 A.jpg','月活跃用户趋势 B.jpg'].entries()) {
    await shelf.getByLabel('选择本地图片').setInputFiles({name,mimeType:'image/jpeg',buffer:images[i]})
    await shelf.getByText(name).waitFor()
  }
  await save(shelf,'shelf')
  await listing(shelf,'shelf')
  const q=await h.newPage('chatgpt','zip')
  await q.page.addStyleTag({content:'#decoy{display:none} form>button{background:#1c2328;color:white;border:0;padding:8px 17px;border-radius:20px;float:right} form{box-shadow:0 2px 12px #0001}'})
  await q.draft('对照两张趋势图，帮我核对小组记录里的结论。')
  await q.panel.getByText('暂存 · 3',{exact:true}).click()
  for (const i of [0,1,2]) await q.panel.locator('.clipRow').nth(i).click()
  await saveArea(q,'clips')
  await listing(q.page,'clips')
} finally { await h.context.close() }
