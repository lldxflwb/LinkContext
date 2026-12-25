import {test} from 'node:test'
import assert from 'node:assert/strict'
import {preferences} from '../src/shared/registry.js'
import {sourceOrigins,normalizeX,xRule} from '../src/sources/x-rule.js'
import {siteFor} from '../src/sources/sites.js'
import {parseTgxResult} from '../src/sources/tgx.js'
import {fetchMedia,tgxVideo} from '../src/background/network.js'
import {albumPlan} from '../src/shared/plan.js'
import {localZip,albumZip} from '../src/shared/zip.js'
import {readFile} from '../src/shared/parts.js'

const local=preferences()
const external=preferences({xResolver:'tgx'})
const code='https://media.tgx.one/?code=fixture-only-12345'
const id=String(BigInt(Date.UTC(2026,1,3,4,5,6)-1288834974657)<<22n)
const post=normalizeX('https://twitter.com/demo/status/'+id+'/photo/2?private=test')
const sample={handle:'DeMo',text:'正文',author:'演示',media:[{kind:'image',url:'https://pbs.twimg.com/media/one.jpg'}],
  publishedAt:new Date(Date.UTC(2026,1,3,4,5,6)).toLocaleString('zh-CN',{hour12:false})}

test('本机始终是默认值。仅 X 的外部解析需要 TGX，不会同时申请 X 会话权限',()=>{
  for(const xResolver of [undefined,null,true,'online','invalid','local']) {
    const pref=preferences({xResolver})
    assert.equal(pref.xResolver,'local')
    assert.deepEqual(sourceOrigins(xRule,pref),['https://publish.x.com/*','https://x.com/*','https://pbs.twimg.com/*','https://video.twimg.com/*'])
  }
  assert.equal(external.xResolver,'tgx')
  assert.deepEqual(sourceOrigins(xRule,external),['https://tgx.one/*','https://media.tgx.one/*','https://pbs.twimg.com/*'])
  for(const id of ['douyin','xhs','github','wechat']) assert.deepEqual(sourceOrigins(siteFor(id),external),sourceOrigins(siteFor(id),local))
  assert.equal(post.url,'https://x.com/demo/status/'+id)
})
test('TGX 核验作者和时间，单独区分纯文字与未证实的媒体',()=>{
  const verified=parseTgxResult(post,sample)
  assert.equal(verified.author,'演示 @DeMo')
  assert.equal(verified.publishedAt,new Date(Date.UTC(2026,1,3,4,5,6)).toISOString())
  assert.equal(verified.media.length,1)
  assert.deepEqual(verified.warnings,[])
  for (const alt of [{handle:'someone_else'},{publishedAt:'2020/01/01 03:04:05'},{link:'https://x.com/demo/status/99999'},
    {link:'https://example.com/'},{media:Array(13).fill(sample.media[0])}]) {
    assert.throws(()=>parseTgxResult(post,{...sample,...alt}),/无法核对/)
  }
  const text=parseTgxResult(post,{...sample,media:[],publishedAt:'',alert:true})
  assert.equal(text.text,sample.text)
  assert.ok(text.warnings.some(t=>t.includes('未核实媒体')))
  assert.ok(text.warnings.some(t=>t.includes('未返回可核对')))
  assert.throws(()=>parseTgxResult(post,{...sample,media:[],text:''}),/没有返回/)
})
test('TGX 拒收头像、重复图片和第三方路径，视频封面不当作原图',()=>{
  const media=[sample.media[0],{kind:'image',url:sample.media[0].url+'?name=small'},{kind:'image',url:'https://pbs.twimg.com/profile_images/avatar.jpg'},
    {kind:'image',url:'https://example.com/tracker.jpg'},{kind:'video',url:'',poster:'https://pbs.twimg.com/ext_tw_video_thumb/111/pic.jpg',urls:[code]}]
  const result=parseTgxResult(post,{...sample,media})
  assert.deepEqual(result.media.map(m=>m.kind),['image','video'])
  assert.equal(result.media[1].urls[0],code)
  assert.deepEqual(result.quotes,[])
  assert.ok(result.warnings.some(t=>t.includes('重复')))
  assert.ok(result.warnings.some(t=>t.includes('原站图片')))
})
test('TGX 专用视频地址仅在明确启用外部解析后允许，且拒绝其他域名、跳转和不完整响应',async t=>{
  const old=globalThis.fetch
  t.after(()=>{globalThis.fetch=old})
  const signal=new AbortController().signal
  for(const value of [null,code+'#frag',code+'&other=1',code.replace('https','http'),code.replace('media.','user@media.'),
    code.replace('tgx.one','tgx.one.example'),code.replace('/?','/files?'),code.replace('code=','target='),'https://media.tgx.one/?code=x',code+'a'.repeat(4096)]) {
    assert.equal(tgxVideo(value),null,value)
  }
  assert.equal(tgxVideo(code),code)
  let called=0
  globalThis.fetch=async (url,params)=>{
    called++
    assert.equal(url,code)
    assert.equal(params.redirect,'error')
    assert.equal(params.credentials,'omit')
    assert.equal(params.referrerPolicy,'no-referrer')
    return new Response('0000ftypisom',{status:206,headers:{'Content-Type':'video/mp4'}})
  }
  await assert.rejects(fetchMedia(code,'video',signal),/已阻止/)
  await assert.rejects(fetchMedia(code,'image',signal,100,'tgx'),/已阻止/)
  await assert.rejects(fetchMedia('https://video.twimg.com/ext_tw_video/a.mp4','video',signal,100,'tgx'),/已阻止/)
  assert.equal(called,0)
  await assert.rejects(fetchMedia(code,'video',signal,100,'tgx'),/部分文件/)
  assert.equal(called,1)
})
test('本机图集 ZIP 允许完整保存百张照片，聊天 ZIP 仍受原有上限约束',async()=>{
  const item={id:'demo',url:'https://example.test/article',text:'正文',quotes:[],warnings:[],expectedImages:100,
    assets:Array.from({length:100},(_,i)=>({id:'m'+i,kind:'image',variants:[{format:'original',fileRef:'tmp'+i,mime:'image/jpeg',bytes:2}]}))}
  const spec=albumPlan(item,'qa')
  assert.equal(spec.members.length,101)
  assert.match(spec.content,/post-01-image-100.jpg/)
  await assert.rejects(localZip(spec,readFile),/超限/)
  const file=await albumZip(spec,async s=>s.format==='markdown'?readFile(s):new File(['ab'],s.name,{type:s.mime}))
  assert.ok(file.size>0)
  for (const changed of [{expectedImages:101},{warnings:['图片待核对']},{assets:[...item.assets,item.assets[0]]}]) assert.equal(albumPlan({...item,...changed},'qa'),null)
  item.assets[55].problem='未取得图片'
  assert.equal(albumPlan(item,'qa'),null)
})
