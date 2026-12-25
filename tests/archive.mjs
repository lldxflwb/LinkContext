import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {harness} from './harness.mjs'
import {link} from './fixtures/x.mjs'

// Test the unpacked release in a fresh profile. The two simulated platform
// pages and their network routes are restricted to the local test server.
const dir=await mkdtemp(join(tmpdir(),'linkcontext-zip-'))
let h
try {
  const runtime='LinkContext-Chrome.zip', source='LinkContext-Source.zip'
  const license=await readFile('LICENSE')
  assert.match(license.toString(),/^MIT \+ NO CLAUDE License \(MITNC-1\.0\)\nSPDX-License-Identifier: LicenseRef-MITNC-1\.0\n/)
  assert.equal(JSON.parse(await readFile('package.json','utf8')).license,'SEE LICENSE IN LICENSE')
  const sums=(await readFile('SHA256SUMS.txt','utf8')).trim().split('\n')
  for (const zip of [runtime,source]) {
    assert.ok(sums.includes(createHash('sha256').update(await readFile(zip)).digest('hex')+'  '+zip))
    const entries=execFileSync('unzip',['-Z1',zip],{encoding:'utf8'}).trim().split('\n')
    assert.ok(entries.every(name=>/^[a-zA-Z0-9_./-]+$/.test(name) && !name.startsWith('/') &&
      !name.split('/').some(part=>part.startsWith('.') || ['node_modules','_metadata'].includes(part))))
    assert.ok(entries.includes('LICENSE'))
    assert.ok(execFileSync('unzip',['-p',zip,'LICENSE']).equals(license))
    if (zip===runtime) {
      assert.ok(entries.includes('manifest.json'))
      assert.equal(entries.length,14)
      for (const name of entries) {
        const bytes=execFileSync('unzip',['-p',zip,name])
        assert.ok(bytes.equals(await readFile(join('extension',name))))
        assert.ok(bytes.equals(execFileSync('unzip',['-p',source,'extension/'+name])))
      }
    } else {
      for (const f of ['package-lock.json','src/content/controller.js','docs/testing.md','templates/source.js','templates/target.js']) assert.ok(entries.includes(f))
    }
  }
  execFileSync('unzip',['-q',runtime,'-d',dir])
  h=await harness({prod:true,prodDir:dir})
  const page=await h.context.newPage()
  await page.goto(h.optionsURL+'#attach')
  await page.getByText('全局附加方式').waitFor()
  assert.equal(await page.locator('input[name=mode]:checked').inputValue(),'ask')
  assert.equal(await page.locator('input[name=presentation]:checked').inputValue(),'markdown')
  assert.equal(await page.getByLabel('页面不支持文件时，直接追加正文').isChecked(),true)
  assert.deepEqual(await page.locator('.state').allTextContents(),['当前 · 仅提示','当前 · 仅提示'])
  for (const site of ['chatgpt','gemini']) {
    const p=await h.newPage(site)
    const question='验证归档 '+link('photo')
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
  assert.deepEqual(h.errors,[])
  console.log('归档通过 · 2 个校验值、许可、13 个运行文件、设置页、两个模拟平台的默认行为')
} finally {
  await h?.context.close()
  await rm(dir,{recursive:true,force:true})
}
