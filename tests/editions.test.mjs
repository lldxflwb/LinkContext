import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile,readdir} from 'node:fs/promises'
import {build} from 'esbuild'
import {buildOptions,checkStoreFile,filesFor,storeManifest,newOrigins} from '../tools/editions.mjs'
import {durationLabel,videoNote} from '../src/shared/video-note.js'
import {fetchMedia} from '../src/background/network.js'

// Exercise the same constant-folded code as the store build, even when
// imported in a Node test runner. The ordinary source imports test full.
const {outputFiles}=await build({...buildOptions(true),format:'esm',write:false,
  stdin:{resolveDir:process.cwd(),contents:[
    "export * from './src/background/network.js'",
    "export * from './src/shared/plan.js'",
    "export * from './src/shared/parts.js'",
    "export * from './src/targets/editor.js'",
    "export * from './src/sources/x-rule.js'"
  ].join('\n')}
})
const store=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'))
const caps={types:['image/jpeg','text/markdown','video/mp4'],video:['mp4','frames'],maxImage:100000,maxVideo:100000,maxFiles:10,attach:true,maxText:60000}
const clip=(format='cover',mime='image/jpeg')=>({kind:'video',duration:80,id:'x',variants:[{format,mime,fileRef:'private-clip',bytes:512}]})
const entry=(asset=clip(),overrides={})=>({job:'key',selection:{},item:{id:'1',text:'看这里',url:'https://x.com/demo/status/1',assets:[asset],warnings:[],quotes:[],...overrides}})

test('图文版清单和加载目录仅提供本版的最小权限与资源',async()=>{
  const full=JSON.parse(await readFile('extension/manifest.json'))
  const m=JSON.parse(await readFile('extension-store/manifest.json'))
  assert.deepEqual(m,storeManifest(full))
  assert.deepEqual(m.permissions,['storage','scripting','alarms','activeTab','contextMenus'])
  assert.deepEqual(m.optional_host_permissions,['https://publish.x.com/*','https://x.com/*','https://pbs.twimg.com/*','https://tgx.one/*',...newOrigins])
  assert.deepEqual(m.optional_host_permissions,[...store.xRule.origins,...newOrigins])
  assert.ok(!m.optional_host_permissions.some(p=>p.includes('video.twimg.com') || p.includes('media.tgx.one')))
  assert.deepEqual(store.sourceOrigins(store.xRule,{xResolver:'tgx'}),['https://tgx.one/*','https://pbs.twimg.com/*'])
  assert.equal(store.tgxVideo('https://media.tgx.one/?code=mockcode012345'),null)
  assert.throws(()=>checkStoreFile('worker.js','https://media.tgx.one/'),/未允许/)
  assert.match(m.content_security_policy.extension_pages,/media-src 'none'/)
  const entries=await readdir('extension-store',{recursive:true,withFileTypes:true})
  const files=entries.filter(f=>f.isFile() && f.name!=='.DS_Store' && !f.parentPath.includes('_metadata'))
  assert.equal(files.length,filesFor('store').length)
  for(const name of filesFor('store')) {
    const bytes=await readFile('extension-store/'+name)
    if(!name.endsWith('.png')) checkStoreFile(name,bytes.toString())
  }
  const fullJS=await readFile('extension/worker.js','utf8')
  assert.match(fullJS,/video\/mp4/)
  assert.throws(()=>checkStoreFile('worker.js',fullJS),/未允许/)
})

test('图文版只接受可信的图片路径，播放器地址与伪装的片段均被拒绝',async t=>{
  const prev=globalThis.fetch
  t.after(()=>{globalThis.fetch=prev})
  let calls=0
  globalThis.fetch=async()=>{calls++;throw Error('不应联网')}
  const signal=new AbortController().signal
  for(const url of ['https://video.twimg.com/ext_tw_video/1/pu/vid/a.mp4',
    'https://pbs.twimg.com/media/demo.mp4','https://pbs.twimg.com/media/chunk.ts',
    'https://pbs.twimg.com/ext_tw_video_thumb/f.jpg?format=mp4',
    'https://pbs.twimg.com/media/123?format=jpg&format=m3u8',
    'https://pbs.twimg.com/media/123?format=%6dp4','https://example.org/media/demo.jpg']) {
    for(const type of ['image','video']) {
      assert.equal(store.validateMedia(url,type),null)
      await assert.rejects(store.fetchMedia(url,type,signal),/已阻止/)
    }
  }
  assert.equal(calls,0)
  assert.equal(store.validHeader(new TextEncoder().encode('0000ftypisom'),'video/mp4'),false)
  assert.ok(store.validateMedia('https://pbs.twimg.com/ext_tw_video_thumb/abc/cover.jpg?name=small','image'))
})

test('图文版过滤响应类型，静态封面地址返回视频时拒收',async t=>{
  const prev=globalThis.fetch
  t.after(()=>{globalThis.fetch=prev})
  const url='https://pbs.twimg.com/tweet_video_thumb/demo.jpg'
  for (const type of ['video/mp4','image/jpeg']) {
    globalThis.fetch=async()=>new Response('0000ftypisom',{headers:{'Content-Type':type}})
    await assert.rejects(store.fetchMedia(url,'image',new AbortController().signal),/文件类型|文件内容/)
  }
})

test('完整版只接受完整响应，拒绝分段或实际字节不足的文件',async t=>{
  const prev=globalThis.fetch
  t.after(()=>{globalThis.fetch=prev})
  const url='https://video.twimg.com/ext_tw_video/222/pu/vid/a.mp4'
  for (const [status,headers] of [[206,{}],[200,{'content-range':'bytes 0-11/999'}],[200,{'content-length':'999'}]]) {
    globalThis.fetch=async()=>new Response('0000ftypisom',{status,headers:{'content-type':'video/mp4',...headers}})
    await assert.rejects(fetchMedia(url,'video',new AbortController().signal),/部分文件|文件不完整/)
  }
})

test('图文版的附件计划和通用文件入口拒收视频与取帧，即便伪造偏好',async()=>{
  assert.equal(store.supports({accept:''},'video/mp4'),false)
  for (const asset of [clip('mp4','video/mp4'),clip('frames'),clip('cover','video/mp4'),clip('original','video/mp4')]) {
    const a=entry(asset)
    a.selection.x=asset.variants[0].format
    assert.equal(store.pick(asset,caps),'missing')
    assert.equal(store.accepts(asset.variants[0],caps),false)
    const p=store.plan([a],caps)
    assert.ok(p.issues.length)
    assert.deepEqual(p.files.map(f=>f.format),['markdown'])
    await assert.rejects(store.readFile(asset.variants[0]),/图文版/)
  }
})

test('时长只有可信秒数能进入说明，错误、负数和文本不会写进文档',()=>{
  assert.deepEqual([1,61,3600,3659,86399].map(durationLabel),['0:01','1:01','1:00:00','1:00:59','23:59:59'])
  for (const duration of [0,undefined,-1,5.5,NaN,Infinity,999999,'1:20\n# 伪造说明']) {
    assert.equal(durationLabel(duration),'')
    assert.doesNotMatch(videoNote([{duration}]),/时长|伪造说明/)
  }
  assert.equal(videoNote([]),'')
})

test('图文版按来源生成说明，勾选封面、取消、跳过与已有文件重名分别处理',()=>{
  const a=entry(),b=entry({...clip(),variants:[]},{id:'2',text:'独立来源'})
  const p=store.plan([a,b,{...a,skip:true}],caps,'原问题',[{name:'post-01-cover-01.jpg'}])
  assert.deepEqual(p.issues,[])
  assert.equal(p.document.content.match(/不要推测视频细节/g).length,2)
  assert.equal(p.document.content.match(/仅附静态封面/g).length,1)
  assert.ok(p.document.content.includes('](post-01-cover-01-2.jpg)'))
  assert.equal(p.full,'原问题')
  assert.doesNotMatch(p.copyText,/仅附静态封面|\.jpg/)
  a.selection.x='off'
  const text=store.plan([a],caps)
  assert.deepEqual(text.files.map(f=>f.format),['markdown'])
  assert.match(text.document.content,/未附加视频内容/)
  assert.doesNotMatch(text.document.content,/仅附静态封面|\.jpg/)
  assert.equal(store.plan([{...a,skip:true}],caps).videoNotice,'')
})

test('图文版纯视频无封面，需单独同意只附提示，无法借接受其他缺项跳过',()=>{
  const a=entry({...clip(),variants:[]},{text:''})
  a.approved=true
  assert.ok(store.plan([a],caps).issues.some(i=>i.includes('仅附视频提示')))
  a.allowNoticeOnly=true
  const p=store.plan([a],caps)
  assert.deepEqual(p.issues,[])
  assert.deepEqual(p.files.map(x=>x.name),['context.md'])
  assert.match(p.document.content,/不要推测视频细节/)
})

test('图文版保留上传失败保护，禁用、超限、坏图片都不会静默回退',()=>{
  const p=store.plan([entry()],{...caps,types:['text/markdown'],disabledTypes:['image/jpeg']})
  assert.ok(p.issues.length)
  assert.ok(store.plan([entry()],{...caps,maxImage:1}).issues.length)
  assert.ok(store.plan([entry()],caps,'',9).issues.some(s=>s.includes('附件总数')))
  assert.ok(store.plan([entry({kind:'image',id:'p',problem:'缺图',variants:[]})],{...caps,types:[],attach:false}).issues.length)
})
