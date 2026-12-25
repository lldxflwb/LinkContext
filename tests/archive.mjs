import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {harness} from './harness.mjs'
import {link} from './fixtures/x.mjs'
import {checkStoreFile,editions,filesFor} from '../tools/editions.mjs'

const source='LinkContext-Source.zip'
const pkg=JSON.parse(await readFile('package.json','utf8'))
const license=await readFile('LICENSE')
assert.match(license.toString(),/^MIT \+ NO CLAUDE License \(MITNC-1\.0\)\nSPDX-License-Identifier: LicenseRef-MITNC-1\.0\n/)
assert.equal(pkg.license,'SEE LICENSE IN LICENSE')
const sums=(await readFile('SHA256SUMS.txt','utf8')).trim().split('\n')
assert.equal(sums.length,editions.length+1)
const raw=(zip,name)=>execFileSync('unzip',['-p',zip,name],{maxBuffer:5*1024*1024})
for (const zip of [source,...editions.map(e=>e.zip)]) {
  assert.ok(sums.includes(createHash('sha256').update(await readFile(zip)).digest('hex')+'  '+zip))
  const entries=execFileSync('unzip',['-Z1',zip],{encoding:'utf8'}).trim().split('\n')
  assert.ok(entries.every(name=>/^[a-zA-Z0-9_./-]+$/.test(name) && !name.startsWith('/') &&
    !name.split('/').some(part=>part.startsWith('.') || ['node_modules','_metadata'].includes(part))))
  assert.ok(entries.includes('LICENSE'))
  assert.ok(raw(zip,'LICENSE').equals(license))
  if (zip===source) {
    for (const f of ['package-lock.json','src/content/controller.js','docs/testing.md','templates/source.js','templates/target.js','tools/editions.mjs','tests/store.mjs']) assert.ok(entries.includes(f))
    continue
  }
  const {dir,id}=editions.find(e=>e.zip===zip)
  const store=id==='store'
  assert.deepEqual(entries.sort(),filesFor(id))
  for (const name of entries) {
    const bytes=raw(zip,name)
    assert.ok(bytes.equals(await readFile(join(dir,name))))
    assert.ok(bytes.equals(raw(source,dir+'/'+name)))
    if (store && !name.endsWith('.png')) checkStoreFile(name,bytes.toString())
  }
  const manifest=JSON.parse(raw(zip,'manifest.json'))
  assert.equal(manifest.version,pkg.version)
  assert.equal(manifest.name,store?'LinkContext · 图文版':'LinkContext · 完整版')
  assert.equal(manifest.permissions.includes('offscreen'),!store)
  assert.equal(manifest.optional_host_permissions.includes('https://video.twimg.com/*'),!store)
  if (!store) assert.match(raw(zip,'worker.js').toString(),/video\/mp4/)
  // Load the unmodified archive into its own Chrome profile. All external
  // names in this test browser resolve to the local fixture server.
  const dest=await mkdtemp(join(tmpdir(),'linkcontext-zip-'))
  let h
  try {
    execFileSync('unzip',['-q',zip,'-d',dest])
    h=await harness({prod:true,store,prodDir:dest})
    const page=await h.context.newPage()
    await page.goto(h.optionsURL+'#attach')
    await page.getByText('全局附加方式').waitFor()
    assert.match(await page.locator('#version').innerText(),store?/图文版/:/完整版/)
    assert.equal(await page.locator('input[name=mode]:checked').inputValue(),'ask')
    assert.equal(await page.locator('input[name=presentation]:checked').inputValue(),'markdown')
    assert.equal(await page.getByLabel('页面不支持文件时，直接追加正文').isChecked(),true)
    assert.deepEqual(await page.locator('.state').allTextContents(),['当前 · 仅提示','当前 · 仅提示'])
    for (const site of ['chatgpt','gemini']) {
      const p=await h.newPage(site)
      const question='验证归档 '+link('video')
      await p.draft(question)
      const host=p.page.locator('linkcontext-preview')
      await host.waitFor({state:'attached'})
      assert.equal(await host.evaluate(el=>el.shadowRoot===null),true)
      await p.page.waitForTimeout(800)
      assert.deepEqual(await p.read(),{text:question,sent:[],uploads:[],ready:[]})
      await p.send.click()
      assert.deepEqual((await p.read()).sent.map(m=>m.text),[question])
    }
    assert.deepEqual(h.visits,[])
    assert.deepEqual(h.media,[])
    assert.deepEqual(h.videoRequests,[])
    assert.deepEqual(h.errors,[])
    await h.context.close()

    // In the disposable copy only, pregrant the same optional origins to
    // exercise the archived scripts unchanged, including the closed UI.
    manifest.host_permissions.push(...manifest.optional_host_permissions)
    delete manifest.optional_host_permissions
    await writeFile(join(dest,'manifest.json'),JSON.stringify(manifest))
    h=await harness({prod:true,store,prodDir:dest})
    await h.settings({global:'auto'})
    for (const site of ['gemini','chatgpt']) {
      const p=await h.newPage(site)
      const question='核对生产包 '+link('video')
      await p.draft(question)
      await p.send.click()
      await p.page.waitForFunction(()=>fixture.sent.length===1,null,{timeout:20000})
      await p.page.waitForTimeout(600)
      const s=await p.read()
      assert.equal(s.sent.length,1)
      assert.equal(s.sent[0].text,question)
      const name=store?'post-01-cover-01.jpg':site==='gemini'?'post-01-video-01.mp4':'post-01-frames-01.jpg'
      assert.deepEqual(s.sent[0].files,[name,'context.md'])
      assert.deepEqual(s.sent[0].ready,s.sent[0].files)
      assert.ok(s.uploads[1].content.includes(']('+name+')'))
      if (store) {
        assert.match(s.uploads[1].content,/不要推测视频细节/)
        assert.equal(s.uploads[0].type,'image/jpeg')
      } else if (site==='gemini') assert.equal(s.uploads[0].size,h.video.length)
    }
    assert.equal(h.videoRequests.length,store?0:2)
    assert.deepEqual(h.errors,[])
    assert.deepEqual(h.unmatched,[])
    console.log(zip,'通过 · 权限、许可、设置页、默认行为和两种模拟平台的实际归档脚本')
  } finally {
    await h?.context.close()
    await rm(dest,{recursive:true,force:true})
  }
}
