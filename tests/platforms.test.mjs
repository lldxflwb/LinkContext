import {test} from 'node:test'
import assert from 'node:assert/strict'
import {inflateRawSync} from 'node:zlib'
import {readFile} from 'node:fs/promises'
import {siteRules,siteFor,safePage,imageHosts} from '../src/sources/sites.js'
import {githubAPI,githubPublic,validSiteImage} from '../src/sources/extract.js'
import {preferences,effective,targets,sources} from '../src/shared/registry.js'
import {plan} from '../src/shared/plan.js'
import {clean} from '../src/shared/references.js'
import {scanLinks,matchLink,sharedLink} from '../src/shared/links.js'
import {localZip,zipSize,zipMime} from '../src/shared/zip.js'
import {readFile as makeFile} from '../src/shared/parts.js'
import {supports,mediaFields} from '../src/targets/editor.js'
import {examples as u} from './fixtures/sites.mjs'
import {limits,MB} from '../src/shared/util.js'

test('只给两个默认对话站点静态权限，其余的来源、图片域及六个对话平台按需授权',async()=>{
  assert.equal(sources.length,10)
  assert.equal(targets.length,8)
  assert.deepEqual(targets.filter(t=>t.optional).map(t=>t.id),['kimi','deepseek','doubao','grok','aistudio','claude'])
  for(const dir of ['extension','extension-store']) {
    const m=JSON.parse(await readFile(dir+'/manifest.json'))
    assert.deepEqual(m.host_permissions.slice().sort(),['https://chatgpt.com/*','https://gemini.google.com/*'])
    assert.deepEqual(m.content_scripts[0].matches,m.host_permissions)
    assert.ok(m.permissions.includes('activeTab') && m.permissions.includes('contextMenus'))
    assert.ok(!m.permissions.some(p=>['tabs','cookies','webRequest','debugger','clipboardRead','history'].includes(p)))
    assert.ok(!JSON.stringify(m).includes('<all_urls>'))
    for (const t of [...siteRules,...targets.filter(t=>t.optional)]) {
      for (const origin of t.origins) assert.ok(m.optional_host_permissions.includes(origin),origin)
    }
    for(const h of imageHosts) assert.ok(m.content_security_policy.extension_pages.includes('https://'+h))
    assert.doesNotMatch(JSON.stringify(m),/easydown|52gj\.com/)
    assert.deepEqual(m.optional_host_permissions.filter(p=>p.includes('tgx.one')),
      dir==='extension'?['https://tgx.one/*','https://media.tgx.one/*']:['https://tgx.one/*'])
    assert.ok(!m.host_permissions.some(p=>p.includes('tgx.one')))
  }
  for (const t of targets) {
    const host=new URL(t.origins[0]).host
    assert.equal(t.match(new URL('https://'+host+'/')),true)
    for (const url of ['http://'+host,'https://'+host+'.example.net/','https://'+host+':8443']) assert.equal(t.match(new URL(url)),false)
  }
})
test('抖音搜索浮层提取作品编号并丢弃关键词，笔记搜索结果保留必要的本机分享参数',()=>{
  const home='https://www.douyin.com/search/'
  for (const kw of ['苏州园林%20图文',encodeURIComponent('公开图文'),'landscape']) {
    const link=home+kw+'?from=demo&modal_id=7370000000000002'
    const result=scanLinks('试试这个 '+link+'，还有 '+u.xhs)
    assert.deepEqual(result.map(r=>r.url),[u.dyVideo,u.xhs])
    assert.equal(result[0].openUrl,undefined)
  }
  for (const tail of ['关键词','xx?modal_id=12','xx?modal_id=123456&modal_id=78901','xx?modal_id=123456oops']) {
    assert.equal(matchLink(home+tail),null)
  }
  assert.equal(matchLink(u.xhs.replace('explore','search_result')+'?xsec_token=example')?.openUrl,u.xhs+'?xsec_token=example')
})
test('迁移偏好时保留全局三种方式，只允许 ChatGPT 和 Gemini 单独使用 ZIP',()=>{
  const raw={global:'confirm',trigger:'paste',presentation:'inline',enabled:{x:false},redditComments:'yes',
    overrides:Object.fromEntries(targets.map(t=>[t.id,{presentation:'zip',mode:'auto'}]))}
  const p=preferences(raw)
  assert.equal(p.enabled.x,false)
  assert.equal(p.redditComments,false)
  assert.equal(p.fallbackInline,true)
  assert.equal(preferences({presentation:'zip'}).presentation,'markdown')
  for (const t of targets) {
    const e=effective(p,t.id)
    assert.equal(e.mode,'auto')
    assert.equal(e.presentation,t.optional?'inline':'zip')
    assert.equal(e.trigger,'paste')
    assert.equal(effective(preferences(),t.id).mode,'ask')
  }
})
test('不同平台分享文案提取顺序、标点、短链和富文本锚点',()=>{
  const text='看看【'+u.xhsShort+'】这篇，还有 ('+u.dyShort+')；'+u.bShort+'|'+u.youtube+'，'+u.wechat+'。'
  assert.deepEqual(scanLinks(text).map(x=>x.url),[u.xhsShort,u.dyShort,u.bShort,u.youtube,u.wechat])
  assert.deepEqual(scanLinks('示例 '+u.github,[{index:0,end:2,url:u.issue}]).map(x=>x.url),[u.issue,u.github])
  assert.equal(sharedLink('1.88 复制打开抖音，看看'+u.dyShort+' 6/12',siteFor('douyin')).url,u.dyShort)
  assert.equal(sharedLink(u.douyin+' '+u.dyVideo,siteFor('douyin')),null)
  assert.equal(scanLinks(u.douyin+' '+u.dyVideo,[],{enabled:{douyin:false}}).length,0)
  assert.deepEqual(scanLinks('看这里：'+u.xhs+'，'+u.xhs+'?xsec_token=a+b%2Fc%3D&xsec_source=pc_share&id=ignored').map(x=>x.openUrl),
    [u.xhs+'?xsec_token=a%2Bb%2Fc%3D&xsec_source=pc_share'])
})
test('限制可识别路由，拒绝伪装域名、非常规协议、账号字段、内部页和畸形行号',()=>{
  for (const url of ['https://xhslink.com.bad.test/a/Example','https://chatgpt.com/s/abcdef','https://user@github.com/foo/bar',
    'ftp://www.douyin.com/video/1234567','https://github.com/settings/profile','https://github.com/demo/.git','https://github.com/demo/app/releases',
    u.file.replace('src','%2Fadmin'),u.file.replace('#L2-L3','#L3-L2'),u.file.replace('#L2-L3','#L0'),u.file.replace('/main/','/main\\'),
    'https://www.zhihu.com/question/4/spam','https://www.youtube.com/watch?v=abc','https://v.douyin.com:8443/a_1B9/',
    'https://mp.weixin.qq.com/s?mid=22','https://www.reddit.com/r/example/','https://weibo.com/login/1234567',
    'data:text/html,https://github.com/foo/bar','https://github.com/foo/bar\n']) assert.equal(matchLink(url),null,url)
  for (const url of ['file:///tmp/note.md','chrome://extensions','https://f@localhost','https://localhost:8080','javascript:alert(1)']) assert.equal(safePage(url),null)
})
test('移动端、分享链接与桌面原文统一，保留指定回答、分 P、视频编号与超长数字',()=>{
  for(const [url,canonical] of [
    ['https://github.com/example/project.git?utm=1',u.github], [u.pull+'/files?x=1',u.pull],
    [u.zhihu.replace('www.','')+'?a=1',u.zhihu],[u.xhs.replace('/explore/','/discovery/item/'),u.xhs],
    ['https://www.iesdouyin.com/share/note/7370000000000001/?t=1',u.douyin],
    ['https://www.douyin.com/discover?modal_id=7370000000000002',u.dyVideo],
    [u.bilibili.replace('www.','m.')+'/?p=8&t=160',u.bilibili+'?p=8'],
    ['https://youtu.be/1234ABcDefg?si=demo',u.youtube],['https://m.youtube.com/shorts/1234ABcDefg',u.youtube],
    ['https://old.reddit.com/r/demo/comments/abcd123/hello/abc12/',u.reddit],['https://redd.it/abcd123',u.reddit],
    ['https://m.weibo.cn/status/900719925474099310','https://m.weibo.cn/detail/900719925474099310'],
    ['https://mp.weixin.qq.com/s?mid=12&idx=2&__biz=demo&sn=test&scene=42','https://mp.weixin.qq.com/s?__biz=demo&mid=12&idx=2&sn=test']
  ]) {
    const m=matchLink(url)
    assert.equal(m?.url,canonical,url)
    assert.equal(matchLink(m.url).key,m.key)
  }
})
test('GitHub 中文文件路径、Issue、PR 和 README 只生成相应官方接口',()=>{
  const route=siteFor('github')
  const blob=scanLinks('查看 '+u.github+'/blob/main/文档/示例.md#L2-L4。')[0]
  const target=route.normalize(blob.url)
  assert.equal(target.path,'文档/示例.md')
  assert.deepEqual(target.range,[2,4])
  const base='https://api.github.com/repos/example/project'
  assert.equal(githubAPI(target),base+'/contents/'+encodeURIComponent('文档')+'/'+encodeURIComponent('示例.md')+'?ref=main')
  for(const [url,suffix] of [[u.github,'/readme'],[u.issue,'/issues/25'],[u.pull,'/pulls/26'],[u.file,'/contents/src/demo.js?ref=main']]) {
    assert.equal(githubAPI(route.normalize(url)),base+suffix)
  }
})
test('GitHub 公开接口核验编号、字节数与行号，拒绝二进制和部分文件',async t=>{
  const old=globalThis.fetch
  t.after(()=>{globalThis.fetch=old})
  const signal=new AbortController().signal
  const read=(url,body)=>{
    const ref=siteFor('github').normalize(url)
    globalThis.fetch=async (dest,params)=>{
      assert.equal(dest,githubAPI(ref))
      assert.equal(params.credentials,'omit')
      assert.equal(params.redirect,'error')
      assert.equal(params.referrerPolicy,'no-referrer')
      return Response.json(body)
    }
    return githubPublic(ref,signal)
  }
  const file=s=>({type:'file',path:'src/demo.js',content:Buffer.from(s).toString('base64'),encoding:'base64',size:Buffer.byteLength(s)})
  assert.equal((await read(u.file,file('首\n甲\n乙\n末'))).text,'甲\n乙')
  await assert.rejects(read(u.file,file('too short')),/行号/)
  await assert.rejects(read(u.file,file('A\0BC')),/完整/)
  await assert.rejects(read(u.file,{...file('ABC'),size:834}),/完整/)
  await assert.rejects(read(u.issue,{number:25,html_url:u.pull}),/不匹配/)
  assert.equal((await read(u.issue,{number:25,html_url:u.issue,title:'说明',body:'正文'})).text,'正文')
})
test('各来源的图片域名互不通用，拒绝非 HTTPS、错误后缀、流地址和无关 GitHub 路径',()=>{
  const xhs=siteFor('xhs')
  const allowed='https://img.xhscdn.com/abc!nd_dft_wlteh_webp_3'
  assert.equal(validSiteImage(xhs,allowed+'?p=123#foo'),allowed+'?p=123')
  for (const url of ['http://img.xhscdn.com/demo.png','https://notxhscdn.com/image.png','https://img.xhscdn.com.test/image.png',
    'https://wx1.sinaimg.cn/test.jpg','https://test@img.xhscdn.com/demo.png','https://img.xhscdn.com/x.mp4','https://img.xhscdn.com/x%2Emp4',
    'https://img.xhscdn.com/demo.jpg?format=m3u8','https://img.xhscdn.com/demo.jpg?type=video%2Fmp4','https://img.xhscdn.com/x.svg',
    'https://img.xhscdn.com:8080/demo.png','https://img.xhscdn.com/x%2fy.png']) assert.equal(validSiteImage(xhs,url),null,url)
  assert.equal(validSiteImage(siteFor('github'),u.github),null)
  assert.equal(validSiteImage(siteFor('github'),'https://raw.githubusercontent.com/example/project/main/demo.js'),null)
  assert.ok(validSiteImage(siteFor('github'),'https://raw.githubusercontent.com/example/project/main/test.png'))
})

const imageAsset=(id=0,bytes=20)=>({id:'photo'+id,kind:'image',variants:[{format:'original',mime:'image/jpeg',fileRef:'ref-'+id,bytes}]})
const entry=(url,assets=[],more={})=>({...matchLink(url),job:url,selection:{},item:{id:'test',url,text:'来源正文',quotes:[],warnings:[],assets,...more}})
const caps={types:['image/jpeg','text/markdown',zipMime],attach:true,video:['mp4','frames'],maxImage:limits.image,maxVideo:limits.video,maxText:60000,maxFiles:10,
  zip:{maxEntries:10,maxBytes:100000000,notice:'文档和图片'}}
const asZip=(items,settings=caps,existing=[])=>plan(items,settings,'提问保持不变',existing,'zip')

test('同一短链与原文只附一次，两段手动选择不合并，追加正文不递归匹配',()=>{
  const short=entry(u.xhsShort,[imageAsset()],{canonical:u.xhs})
  const normal=entry(u.xhs,[imageAsset()])
  const clips=[1,2].map(n=>({...entry(u.xhs,[],{text:'片段 '+n}),source:'shelf',savedId:String(n)}))
  for (const list of [[short,normal],[normal,short]]) {
    const p=asZip([...list,...clips])
    assert.equal(p.selected.length,3)
    assert.equal(p.aliases.size,1)
    assert.equal(p.document.members.length,2)
    assert.match(p.document.content,/片段 1[\s\S]*片段 2/)
    assert.deepEqual(scanLinks(plan(list,caps,u.xhsShort+' '+u.xhs,[],'inline').full),[])
  }
})
test('分享参数和临时签名从生成的 Markdown 与追加正文中移除，原提问由用户掌控',()=>{
  const text=u.xhs+'?xsec_token=secret&xsec_source=private\nhttps://example.org/a?X-Amz-Signature=signature'
  const p=plan([entry(u.xhs,[],{text})],caps,text,[],'zip')
  for (const result of [clean(text),p.copyText,p.document.content]) assert.doesNotMatch(result,/secret|private|signature|xsec_token/i)
  assert.equal(p.full,text)
})
test('ZIP 仅占一个上传位置，内置文件固定命名，外部与已有附件重名时避让',()=>{
  const existing=[{name:'context.zip',text:'context.zip context-2.zip post-01-image-01.jpg context.md'}]
  const p=asZip([entry(u.github,[imageAsset()]),entry(u.file)],caps,existing)
  assert.deepEqual(p.issues,[])
  assert.equal(p.document.name,'context-3.zip')
  assert.equal(p.files.length,1)
  assert.equal(p.document.members[0].name,'context.md')
  assert.equal(p.document.members[1].name,'post-01-image-01.jpg')
  assert.ok(p.document.content.includes('](post-01-image-01.jpg)'))
  assert.ok(!p.document.content.includes('提问保持不变'))
  assert.equal(p.bytes,zipSize(p.document.members))
  const inputs=[{accept:''},{accept:'image/png,.zip'}]
  assert.equal(mediaFields(inputs,zipMime)[0],inputs[1])
  for (const accept of ['.ZIP','application/zip','application/x-zip-compressed','*/*']) assert.ok(supports({accept},zipMime))
  assert.equal(supports({accept:'.md,image/*'},zipMime),false)
})
test('ZIP 限制按包内文件数、预计字节与外部附件总数分别检查',()=>{
  const files=(n,size)=>[entry(u.xhs,Array.from({length:n},(_,i)=>imageAsset(i,size)))]
  assert.deepEqual(asZip(files(9)).issues,[])
  assert.match(asZip(files(10)).issues.join(),/10 个文件/)
  assert.match(asZip(files(5,20*MB)).issues.join(),/100 MB/)
  assert.match(asZip(files(1),caps,Array(10).fill({name:'old.jpg'})).issues.join(),/附件总数/)
  const large={...caps,zip:{...caps.zip,maxEntries:40,maxBytes:128*MB}}
  assert.deepEqual(asZip(files(18),large).issues,[])
  assert.match(asZip(files(7,20*MB),large).issues.join(),/本次处理上限/)
})
test('只有 ZIP 入口也可附加图片，其他平台视频始终标记为仅封面，X 保留拼图',()=>{
  const variant=(format,mime='image/jpeg')=>({format,mime,fileRef:'test',bytes:600})
  const video={kind:'video',id:'m0',duration:75,variants:[variant('mp4','video/mp4'),variant('cover'),variant('frames')]}
  const p=asZip([entry(u.github,[imageAsset()]),entry(u.dyVideo,[{...video,posterOnly:true}]),entry('https://x.com/demo/status/123',[video])],{...caps,types:[zipMime]})
  assert.deepEqual(p.issues,[])
  assert.deepEqual(p.document.members.map(f=>f.format),['markdown','original','cover','frames'])
  assert.match(p.document.content,/时长 1:15/)
  assert.match(p.document.content,/未附加视频内容/)
  assert.doesNotMatch(p.document.content,/\.mp4/)
})
test('ZIP 入口缺失、暂时禁用与用户开启的无文件回退分开处理',()=>{
  const items=[entry(u.issue,[imageAsset()])]
  const noFiles={...caps,types:[],attach:false}
  const p=asZip(items,noFiles)
  assert.deepEqual(p.files,[])
  assert.match(p.body,/来源正文/)
  assert.match(p.body,/未附加/)
  assert.equal(p.presentation,'inline')
  assert.match(plan(items,noFiles,'',[],'zip',false).issues.join(),/不支持 ZIP/)
  assert.match(asZip(items,{...noFiles,disabledTypes:[zipMime]}).issues.join(),/暂时不可用/)
  assert.match(asZip(items,{...caps,types:['text/markdown']}).issues.join(),/不支持 ZIP/)
})
test('ZIP 在任何读取前拒绝目录、重复、类型伪装、嵌套文件、未授权视频和损坏清单',async()=>{
  const valid=asZip([entry(u.github,[imageAsset()])]).document
  const [md,file]=valid.members
  const nested={...file,name:'context.zip',format:'zip',mime:zipMime}
  const read=()=>assert.fail('应在读文件前停止')
  for (const members of [[md,{...file,name:'../out.jpg'}],[md,file,file],[md,{...file,name:'post-01-image-01.png'}],
    [{...md,mime:'text/html'}],[md,nested],[md,{...file,format:'mp4',mime:'video/mp4'}],[file,md],[]]) {
    await assert.rejects(localZip({...valid,members,bytes:zipSize(members)},read),/压缩包/)
  }
  for (const bad of [{bytes:10},{name:'../context.zip'},{maxBytes:undefined},{maxEntries:1}]) {
    await assert.rejects(localZip({...valid,...bad},read),/压缩包/)
  }
})
test('ZIP 使用标准 ZIP32，本机压缩 Markdown，下载内容可解压且可中止',async()=>{
  const p=asZip([entry(u.article,[],{text:'便于本地压缩的重复文字'.repeat(600)})])
  const f=await makeFile(p.document)
  const buf=Buffer.from(await f.arrayBuffer())
  assert.equal(buf.readUInt32LE(0),0x04034b50)
  assert.equal(buf.readUInt32LE(buf.length-22),0x06054b50)
  assert.equal(buf.readUInt16LE(8),8)
  assert.equal(buf.readUInt16LE(buf.length-12),1)
  const pos=30+buf.readUInt16LE(26)
  assert.equal(inflateRawSync(buf.subarray(pos,pos+buf.readUInt32LE(18))).toString(),p.document.content)
  assert.ok(buf.length<p.bytes)
  const aborted=AbortSignal.abort()
  await assert.rejects(makeFile(p.document,aborted),{name:'AbortError'})
})
