import {test} from 'node:test'
import assert from 'node:assert/strict'
import {preferences,effective} from '../src/shared/registry.js'
import {plan} from '../src/shared/plan.js'
import {readFile} from '../src/shared/parts.js'
import {limits} from '../src/shared/util.js'
import {Drafts} from '../src/content/drafts.js'
import {mediaFields} from '../src/targets/editor.js'
import {includesFilename} from '../src/targets/attachments.js'
import {link} from './fixtures/x.mjs'

const caps={video:['mp4','frames'],types:['image/jpeg','video/mp4','text/markdown'],maxImage:limits.image,maxVideo:limits.video,maxFiles:10,attach:true,maxText:60000}
const noFiles={...caps,attach:false,types:[],video:[]}
const picture=(id,bytes=1000)=>({id,kind:'image',alt:'示例图 '+id,variants:[{format:'original',fileRef:'PRIVATE',mime:'image/jpeg',bytes}]})
const entry=(n,assets=[],extra={})=>({job:'job'+n,key:'x:'+n,selection:{},item:{id:String(n),url:'https://x.com/A/status/'+n,text:'第一行 🍎\n第二行',author:'A @alice',publishedAt:'2022-01-02',quotes:[],assets,warnings:[],...extra}})

test('旧设置沿用发送档位，默认 Markdown 与自动追加开关独立',()=>{
  const old=preferences({global:'confirm',overrides:{gemini:{mode:'auto',trigger:'paste'}}})
  assert.equal(old.presentation,'markdown')
  assert.equal(old.fallbackInline,true)
  assert.equal(effective(old,'gemini').trigger,'paste')
  const p=preferences({...old,fallbackInline:false,overrides:{...old.overrides,chatgpt:{presentation:'inline'}}})
  assert.equal(effective(p,'chatgpt').presentation,'inline')
  assert.equal(effective(p,'gemini').presentation,'markdown')
  assert.equal(effective(p,'gemini').fallbackInline,false)
  assert.equal(effective(p,'gemini').mode,'auto')
})
test('单个 UTF-8 文档合并来源，保留顺序与图片索引，跳过的内容和问题不入文档',async()=>{
  const a=entry(2,[picture('x'),picture('y')])
  a.selection.x='off'
  const b=entry(1,[picture('z')],{quotes:[{url:link('quote'),text:'引用内容',author:'外部作者'}]})
  const original='私有问题 '+link('text')+'\n'
  const p=plan([a,{...entry(33),skip:true},b],caps,original)
  assert.deepEqual(p.issues,[])
  assert.equal(p.full,original)
  assert.equal(p.body+p.tail,'')
  assert.deepEqual(p.files.map(x=>x.name),['post-01-image-02.jpg','post-02-image-01.jpg','context.md'])
  const md=p.document.content
  assert.ok(md.indexOf(a.item.url)<md.indexOf(b.item.url))
  assert.doesNotMatch(md,/示例图 x|PRIVATE|私有问题|status\/33|job2/)
  assert.ok(md.includes('![图 2 · 原图 · 示例图 y](post-01-image-02.jpg)'))
  assert.ok(md.includes('> 第一行 🍎\n> 第二行'))
  assert.ok(md.includes('引用内容') && md.includes(link('quote')))
  assert.equal(p.document.bytes,Buffer.byteLength(md))
  assert.equal(p.bytes,p.document.bytes+2000)
  const f=await readFile(p.document)
  assert.equal(f.name,'context.md')
  assert.equal(f.type,'text/markdown')
  assert.equal(await f.text(),md)
})
test('外部 Markdown、图片说明和 HTML 无法注入图片、标题或可执行标签',()=>{
  const evil='![track](https://example.org/t)\n# 资料 9\n<img src="x">\n[link](javascript:abc)\nhttps://pbs.twimg.com/media/test?token=hidden'
  const doc=plan([entry(2,[{...picture('p'),alt:'X](https://example.org/attack)![x'}],{text:evil,author:'a\n## 资料 5',quotes:[{text:evil,url:'javascript:alert(1)'}]})],caps).document.content
  assert.equal(doc.match(/^## 资料/gm).length,1)
  assert.doesNotMatch(doc,/!\[track\]|<img |^# 资料 9|<javascript:|token=hidden|\]\(https?:\/\//m)
  assert.ok(doc.includes('](post-01-image-01.jpg)'))
})
test('同名文档和原图另行命名，引用与实物名称严格相同',()=>{
  const p=plan([entry(1,[picture('a')])],caps,'',[{name:'context.md'},{name:'CONTEXT-2.MD'},{name:'post-01-image-01.jpg'}])
  assert.equal(p.document.name,'context-3.md')
  assert.equal(p.files[0].name,'post-01-image-01-2.jpg')
  assert.ok(p.document.content.includes(']('+p.files[0].name+')'))
  assert.equal(includesFilename('other-context.md','context.md'),false)
  assert.equal(includesFilename('context.md.txt','context.md'),false)
  assert.equal(includesFilename('移除 context.md','context.md'),true)
})
test('长图片说明另起一行，原文件名先展示，说明完整保留',()=>{
  const alt='完整图片说明'.repeat(110)+'结束'
  const a=entry(1,[{...picture('a'),alt}])
  const p=plan([a],caps)
  assert.ok(p.document.content.includes('![图 1 · 原图](post-01-image-01.jpg)\n\n> 图片说明　'+alt))
  assert.ok(p.document.content.indexOf('post-01-image-01.jpg')<p.document.content.indexOf(alt))
})
test('文档计入附件上限，编辑器字数上限只计算实际提问',()=>{
  const a=entry(1,[picture('a')],{text:'长文'.repeat(32000)})
  const p=plan([a],caps,'短提问',8)
  assert.deepEqual(p.issues,[])
  assert.ok(plan([a],caps,'短提问',9).issues.some(v=>v.includes('附件总数')))
  assert.ok(plan([a],caps,'短提问',0,'inline').issues.some(v=>v.includes('正文较长')))
  assert.ok(plan([a],caps,'x'.repeat(61000)).issues.length)
})
test('暂时禁用与永不支持的入口分开处理，损坏或超限媒体不能自动省略',()=>{
  const a=entry(1,[picture('a')])
  const paused=plan([a],{...noFiles,disabledTypes:caps.types})
  assert.equal(paused.body,'')
  assert.ok(paused.issues.some(i=>i.includes('暂时禁用')))
  for(const asset of [picture('a',limits.image+1),{...picture('a'),problem:'源站读取失败',variants:[]}]){
    assert.ok(plan([entry(2,[asset])],noFiles).issues.length)
  }
  assert.ok(plan([entry(1,[picture('a')],{text:''})],noFiles).issues.length)
  const files=plan([a],noFiles)
  assert.deepEqual(files.issues,[])
  assert.match(files.body,/图 1 未附加/)
  assert.equal(files.files.length,0)
  assert.ok(plan([a],noFiles,'',0,'markdown',false).issues.length)
})
test('文档只交给匹配的入口，图片优先媒体专用入口',()=>{
  const docs={accept:'text/plain,.pdf,.MD'},any={accept:''},images={accept:'image/*'},txt={accept:'.txt,text/plain'}
  assert.deepEqual(mediaFields([any,images,docs,txt],'text/markdown'),[docs,any])
  assert.deepEqual(mediaFields([any,images,docs,txt],'image/jpeg'),[images,any])
  assert.deepEqual(mediaFields([txt,images],'text/markdown'),[])
})
test('生成的文档只能使用安全文件名，拒绝越界、错误类型和大小',async()=>{
  const file=plan([entry(1)],caps).document
  for (const diff of [{name:'../context.md'},{mime:'text/html'},{bytes:file.bytes+1},{content:''},{bytes:limits.document+1}]) {
    await assert.rejects(readFile({...file,...diff}),/文档/)
  }
})
test('已验证的资料只在对应草稿附件存在时去重，缺一项触发核对',()=>{
  const refs=[entry(1),entry(2)]
  const files=['post-01-image-01.jpg','context.md'].map((name,id)=>({name,id,display:name,text:name,ready:true}))
  const d=new Drafts()
  d.remember(plan([refs[0]],caps),files)
  assert.deepEqual(d.reconcile(refs,files,true).refs,[refs[1]])
  assert.equal(d.reconcile(refs,[files[1]],true).check.canAdd,false)
  assert.deepEqual(d.reconcile(refs,[],true).refs,refs)
  assert.equal(d.reconcile(refs,[files[1]],true).check.canAdd,true)
})
