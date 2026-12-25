export const examples={
  github:'https://github.com/example/project',
  file:'https://github.com/example/project/blob/main/src/demo.js#L2-L3',
  issue:'https://github.com/example/project/issues/25',
  pull:'https://github.com/example/project/pull/26',
  wechat:'https://mp.weixin.qq.com/s/demo-image',
  zhihu:'https://www.zhihu.com/question/312/answer/708',
  question:'https://www.zhihu.com/question/312',
  article:'https://zhuanlan.zhihu.com/p/412',
  xhs:'https://www.xiaohongshu.com/explore/abcd1234abcd1234abcd1234',
  xhsShort:'https://xhslink.com/a/Example/',
  douyin:'https://www.douyin.com/note/7370000000000001',
  dyShort:'https://v.douyin.com/a_1B9/',
  dyVideo:'https://www.douyin.com/video/7370000000000002',
  dyAlbum:'https://www.douyin.com/note/7370000000000005',
  dyPartial:'https://www.douyin.com/note/7370000000000006',
  dyMixed:'https://www.douyin.com/note/7370000000000007',
  dySameCount:'https://www.douyin.com/note/7370000000000008',
  dySurplus:'https://www.douyin.com/note/7370000000000009',
  redAlbum:'https://www.xiaohongshu.com/explore/abcd1234abcd1234abcd0017',
  redEmpty:'https://www.xiaohongshu.com/explore/abcd1234abcd1234abcd0018',
  redSummary:'https://www.xiaohongshu.com/explore/abcd1234abcd1234abcd0019',
  bilibili:'https://www.bilibili.com/video/BV1AB411x7TH',
  bShort:'https://b23.tv/abcde/',
  youtube:'https://www.youtube.com/watch?v=1234ABcDefg',
  reddit:'https://www.reddit.com/comments/abcd123/',
  weibo:'https://weibo.com/100001/ExaMple1',
  blocked:'https://www.zhihu.com/question/404',
  gap:'https://www.xiaohongshu.com/explore/abcd1234abcd1234abcd0002',
  external:'https://xhslink.com/rejected/',
  expired:'https://mp.weixin.qq.com/s/missing-photo',
  inline:'https://mp.weixin.qq.com/s/inline-player',
  rotated:'https://www.douyin.com/note/7370000000000003',
  mismatch:'https://www.douyin.com/note/7370000000000004',
  preview:'https://www.xiaohongshu.com/explore/abcd1234abcd1234abcd0003',
  idConflict:'https://www.xiaohongshu.com/explore/abcd1234abcd1234abcd0004'
}
export const targets={
  kimi:['www.kimi.com','<div class="chat-input">','<div contenteditable="true" class="chat-input-editor" data-lexical-editor="true"></div>','class="send-button"','class="chat-content-item-user"'],
  deepseek:['chat.deepseek.com','<div class="chat-input-container">','<textarea id="chat-input"></textarea>','role="button" aria-label="发送"','class="ds-message--user"'],
  doubao:['www.doubao.com','<div data-testid="chat_input">','<textarea data-testid="chat_input_input"></textarea>','data-testid="send_button"','data-testid="send_message"'],
  grok:['grok.com','<form>','<textarea placeholder="Ask Grok"></textarea>','aria-label="Submit" type="submit"','data-testid="user-message"'],
  aistudio:['aistudio.google.com','<ms-prompt-input-wrapper>','<textarea aria-label="Prompt"></textarea>','aria-label="Run"','data-turn-role="user"'],
  claude:['claude.ai','<fieldset>','<div class="ProseMirror" contenteditable="true"></div>','data-testid="send-button" aria-label="Send message"','data-testid="user-message"']
}
const head='<!doctype html><meta charset="utf-8"><style>body{font:16px/1.5 system-ui;background:#f7f8fa} article{padding:15px} img{width:130px} </style>'
function html(body) {return {body:head+body}}
function targetPage(id,params) {
  const [host,start,editor,attributes,sent]=targets[id]
  const end='</'+start.match(/^<([\w-]+)/)[1]+'>'
  const isStudio=id==='aistudio'
  const extra=params.has('ambiguous')?'<button type="button" aria-label="发送">也发送</button>':''
  const submit=id==='kimi'?'<div id="send" class="send-button-container"><span>→</span></div>':
    '<button id="send" '+(params.has('manual')?'type="button"':attributes)+'>→</button>'
  const fields=params.has('noFile')?'':'<input hidden type="file" multiple accept="image/*,.md">'
  const tag=isStudio?'ms-chat-turn':'section'
  return html('<title>'+host+'</title><main></main><nav><textarea placeholder="搜索"></textarea><button>无关按钮</button></nav><div class="wrap">'+start+
    '<div id="chips"></div>'+editor+fields+submit+extra+end+'</div>'+
    '<style>.wrap{position:fixed;left:20%;bottom:8%;width:60%;background:white;border-radius:12px;padding:16px}#chips>*{padding:5px}textarea,[contenteditable]{display:block;width:85%;min-height:90px}#send{float:right}</style>'+
    '<script>const sentAttrs='+JSON.stringify(sent)+',type='+JSON.stringify(tag)+',studio='+isStudio+';('+String(behavior)+')(type,sentAttrs,studio)</script>')
}
function behavior(type,sentAttrs,studio) {
  const root=document.querySelector('.wrap')
  const editor=root.querySelector('textarea,[contenteditable]')
  const files=root.querySelector('input[type=file]')
  const btn=document.querySelector('#send')
  const track=window.fixture={sent:[],uploads:[],ready:[],fail:false,changes:0}
  const getText=()=>editor.isContentEditable?editor.innerText:editor.value
  track.getText=getText
  const value=v=>{if (editor.isContentEditable) editor.innerText=v;else editor.value=v}
  track.setText=text=>{value(text);editor.dispatchEvent(new InputEvent('input',{bubbles:true}))}
  editor.addEventListener('input',()=>{track.changes++})
  if (files) files.onchange=()=>{
    const file=files.files[0]
    const record={name:file.name,type:file.type,size:file.size}
    if (file.type==='text/markdown') file.text().then(text=>{record.content=text})
    track.uploads.push(record)
    files.value=''
    const chip=document.createElement('div')
    chip.dataset.state='uploading'
    chip.dataset.fileName=file.name
    chip.textContent=file.name
    document.querySelector('#chips').append(chip)
    btn.disabled=true
    setTimeout(()=>{
      chip.dataset.state=track.fail?'error':'ready'
      if (!track.fail) track.ready.push(file.name)
      btn.disabled=false
    },260)
  }
  function submit() {
    const turn=document.createElement(type)
    const attr=sentAttrs.split('=')
    turn.setAttribute(attr[0],attr[1].slice(1,-1))
    turn.innerText=getText()+' '+track.ready.join(' ')
    document.querySelector('main').append(turn)
    track.sent.push({text:getText(),files:track.ready.slice()})
    document.querySelector('#chips').replaceChildren()
    value('')
  }
  root.addEventListener('submit',e=>{e.preventDefault();submit()})
  btn.onclick=e=>{e.preventDefault();submit()}
  editor.addEventListener('keydown',e=>{
    if (e.key==='Enter' && !e.shiftKey && (!studio||e.ctrlKey||e.metaKey)) {e.preventDefault();submit()}
  })
}
// Synthetic public layouts. No account, caption, author or CDN signature
// from the manual checks is included in the fixture.
function dyAlbum(count,actual,bad=false) {
  const photos=Array.from({length:actual},(_,i)=>{
    const label=bad && i===2?'bad':'album-'+(i+1)
    const copy=(host,ext)=>'<img data-src="https://'+host+'.douyinpic.com/'+label+'~tplv-dy-aweme-images:q75.'+ext+'?test=preview">'
    return '<div class="dySwiperSlide"><div>'+copy('p3','webp')+copy('p9','jpeg')+'</div></div>'
  }).join('')
  const caption='开头段落<br>第二段'+('正文与标点。'.repeat(130))+'<img class="random" alt="📷"><span>尾段</span><a href="/topic/1">#摄影</a><a href="/topic/2">#旅行</a>'
  return html('<main data-e2e="note-detail"><div data-e2e="player-container"><div class="basePlayerContainer">'+photos+
    '<div><span>1</span>/<span>'+count+'</span></div></div></div><div><div id="user-info"><a href="/user/demo">摄影者</a></div>'+
    '<div><div><div><div>'+caption+'</div><div><button>展开</button></div></div><div><span>发布时间：</span> 2026-09-01 12:01:05</div></div></div></div>'+
    '<aside><h1>无关推荐</h1><span>发布时间：2024-01-01</span><div class="dySwiperSlide"><img data-src="https://p3.douyinpic.com/other.jpg"></div></aside></main>')
}
function tgxFixture() {
  return html('<main><section><form><input type="text" data-slot="input" placeholder="Paste 𝕏 link here..."><button type="submit">查找</button></form><div id="result"></div></section></main>'+
    '<script>const form=document.querySelector("form"), field=document.querySelector("input");'+
    'form.addEventListener("submit",e=>{e.preventDefault();const url=field.value;const id=url.split("/").at(-1);'+
    'fetch("/observed?address="+encodeURIComponent(url));'+
    'if(url.includes("/missing/")){result.innerHTML="<div role=alert>读取失败</div>";return}'+
    'if(url.includes("/delay/"))return;'+
    'const handle=url.includes("/wrong/")?"different":"demo";'+
    'const video=id.endsWith("04");'+
    'const photo=n=>"<div><img alt=配图"+n+" src=https://pbs.twimg.com/media/demo"+n+".jpg><a download=demo_"+id+"_"+n+".jpg href=https://media.tgx.one/?code=fixture-picture>下载</a></div>";'+
    'const clip="<div><p>00:04</p><img src=https://pbs.twimg.com/ext_tw_video_thumb/a/preview.jpg><a download=demo_"+id+".mp4 href=https://media.tgx.one/?code=fixture-video-720>1280×720</a><a download=demo_"+id+".mp4 href=https://media.tgx.one/?code=fixture-video-360>640×360</a></div>";'+
    'result.innerHTML="<div>"+(video?clip:photo(1)+photo(2))+"</div><div><div><img src=https://pbs.twimg.com/profile_banners/abc></div><div><div><div><h4>演示</h4><h5>@"+handle+"</h5></div></div></div><div class=flex-auto>这是作者简介</div><div>关注人数</div><div class=flex-auto>外部作品正文<br>结尾段落</div></div>"})</script>')
}
export function fixtureRoute(u,req) {
  const host=u.hostname,path=u.pathname
  if (host==='tgx.one') return path==='/'?tgxFixture():{type:'text/plain',body:'fixture'}
  if (u.href===examples.dyAlbum) return dyAlbum(60,60)
  if (u.href===examples.dyPartial) return dyAlbum(9,6)
  if (u.href===examples.dyMixed) return dyAlbum(5,5,true)
  if (u.href===examples.dySameCount) return html('<main data-e2e="note-detail"><p data-e2e="note-desc">游记</p>'+
    '<div id="player-container"><div>1/2</div><div class="dySwiperSlide"><img data-src="https://p3.douyinpic.com/photo.jpg">'+
    '<img data-src="https://p3.douyinpic.com/background.jpeg"></div><div class="dySwiperSlide"></div></div></main>')
  if (u.href===examples.dySurplus) return dyAlbum(2,3)
  if (u.href===examples.redEmpty) return html('<div id="noteContainer"><div id="detail-desc">配图在下方</div>'+
    '<div class="slider-container"><img class="note-slider-img"></div></div>')
  if (u.href===examples.redSummary) return html('<meta property="og:description" content="仅有摘要">'+
    '<div id="noteContainer"><div id="detail-title">笔记</div><div class="slider-container"><img data-src="https://sns-webpic-qc.xhscdn.com/a.jpg"></div></div>')
  if (u.href===examples.redAlbum) {
    const ids=Array.from({length:17},(_,i)=>(i+13)%17)
    const slide=i=>'<div class="swiper-slide" data-swiper-slide-index="'+i+'"><img alt="景色 '+(i+1)+'" data-src="https://sns-webpic-qc.xhscdn.com/view'+i+'!webp"></div>'
    return html('<div id="noteContainer"><div id="detail-title">多图笔记</div><div id="detail-desc">起点<br>'+('手记内容'.repeat(160))+'终点 #风景#旅行</div>'+
      '<div class="fraction">1/17</div>'+ids.map(slide).join('')+'<div class="swiper-slide swiper-slide-duplicate"><img data-src="https://sns-webpic-qc.xhscdn.com/other"></div></div>')
  }
  const target=Object.entries(targets).find(([,args])=>args[0]===host)
  if (target) return targetPage(target[0],u.searchParams)
  if (host==='example.org' && path==='/manual') {
    return html('<title>资料练习</title><article><h1>小组记录</h1><p id="selection">蓝色系列连续两个月增长</p><p>红色系列高位趋稳</p><input value="不要收集表单"><aside>广告栏</aside><div hidden>隐藏内容</div><img alt="本机演示图" src="/chart.jpg"></article>')
  }
  if (host==='example.org' && path==='/chart.jpg') return {type:'image/jpeg'}
  if (host==='github.com') {
    if (path.includes('/blob/')) return html('<textarea id="read-only-cursor-text-area">line1\nline2\nline3\nline4</textarea>')
    if (path.includes('/issues/')) return html('<h1><bdi>编辑器丢失光标</bdi></h1><div class="js-issue-body"><div class="comment-body">复现说明 A</div></div><div class="comment-body">无关讨论</div>')
    if (path.includes('/pull/')) return html('<h1><bdi>修复提问框</bdi></h1><div class="timeline-comment"><div class="comment-body">合并请求 B</div></div>')
    if (path==='/example/api') return html('<div>等待 README</div>')
    return html('<div id="readme"><article><h1>项目简介</h1><p>只读模式示例</p><img alt="结构示意" src="/example/project/raw/main/demo.png"></article></div>')
  }
  if (host==='api.github.com' && path==='/repos/example/api/readme') {
    const text='来自 GitHub 官方公开接口'
    return {type:'application/json',body:JSON.stringify({type:'file',encoding:'base64',path:'README.md',size:Buffer.byteLength(text),content:Buffer.from(text).toString('base64')})}
  }
  if (u.href===examples.inline) return html('<meta property="og:image" content="https://mmbiz.qpic.cn/unrelated.jpg"><div id="js_content"><p>视频片段说明</p><video preload="none" poster="https://mmbiz.qpic.cn/player-still.jpg"></video><iframe class="video_iframe"></iframe></div>')
  if (host==='mp.weixin.qq.com') return html('<h1 id="activity-name">城市漫步</h1><p id="js_name">演示公众号</p><time id="publish_time">2026-10-01</time><div id="js_content"><p>今日正文</p><img data-src="https://mmbiz.qpic.cn/mmbiz_jpg/'+(path.includes('missing')?'bad':'pic')+'/640?wx_fmt=jpeg"></div><div>无关推荐</div>')
  if (host==='www.zhihu.com' && path.includes('404')) return html('<title>访问受限</title><p>登录后查看全文</p>')
  if (host.endsWith('zhihu.com')) return html('<h1 class="QuestionHeader-title">问题标题</h1><div class="QuestionRichText">问题补充</div><div class="AnswerItem" data-answer-id="707"><div class="RichText">错误回答</div></div><div class="AnswerItem" data-answer-id="708"><span class="AuthorInfo-name">作者 A</span><div class="RichContent-inner">回答 708 <figure><img data-original="https://picx.zhimg.com/demo.jpg"></figure></div></div><div class="Post-RichTextContainer">专栏正文</div>')
  if (u.href===examples.external) return {location:'https://example.org/manual'}
  if (host==='xhslink.com') return {location:examples.xhs+'?xsec_token=demo-only'}
  if (u.href===examples.preview) return html('<meta property="og:image" content="https://sns-webpic-qc.xhscdn.com/small.jpg"><div id="noteContainer"><div id="detail-desc">只显示了摘要</div></div>')
  if (u.href===examples.idConflict) return html('<meta property="og:url" content="'+examples.xhs+'"><div id="noteContainer"><div id="detail-desc">并非请求的内容</div></div>')
  if (host==='www.xiaohongshu.com') return html('<div id="noteContainer"><div id="detail-title">旅途图集</div><div id="detail-desc">小红书正文</div><div class="author-wrapper"><span class="username">演示用户</span></div><div class="fraction">1 / '+(path.endsWith('0002')?'3':'2')+'</div><div class="swiper-slide"><img alt="图 1" src="https://sns-webpic-qc.xhscdn.com/a.jpg?foo=test"></div><div class="swiper-slide"><img alt="图 2" data-src="https://sns-webpic-qc.xhscdn.com/b.jpg"></div><div class="swiper-slide swiper-slide-duplicate"><img src="https://sns-webpic-qc.xhscdn.com/b.jpg"></div><div class="comment"><img src="https://sns-webpic-qc.xhscdn.com/avatar.jpg"></div></div>')
  if (host==='v.douyin.com') return {location:examples.douyin}
  if (u.href===examples.mismatch) return html('<main data-e2e="note-detail" data-aweme-id="7370000000000003"><h1>无关推荐</h1></main>')
  if (u.href===examples.rotated) return html('<main data-e2e="note-detail"><p data-e2e="note-desc">图集顺序</p><div data-e2e="note-image-count">2 / 3</div>'+
    [1,2,0].map(i=>'<div class="swiper-slide" data-swiper-slide-index="'+i+'"><img alt="照片编号 '+i+'" data-src="https://p3.douyinpic.com/slide'+i+'.jpg"></div>').join('')+'</main>')
  if (host==='www.douyin.com') return html('<main data-e2e="note-detail"><h1>出行计划</h1><p data-e2e="video-desc">抖音作品正文</p>'+(path.includes('/video/')?'<video preload="none" poster="https://p3.douyinpic.com/static.jpg"></video>':'<div class="note-images"><img src="https://p3.douyinpic.com/pic.jpg"></div>')+'</main>')
  if (host==='b23.tv') return {location:examples.bilibili}
  if (host==='www.bilibili.com') return html('<meta property="og:image" content="https://i0.hdslb.com/bfs/archive/test.jpg"><meta property="video:duration" content="80"><div id="video-info-container"><h1 class="video-title">B站演示</h1><div id="v_desc"><span class="desc-info-text">简介一</span></div></div>')
  if (host==='www.youtube.com') return html('<script type="application/ld+json">'+JSON.stringify({'@type':'VideoObject',duration:'PT2M03S',thumbnailUrl:'https://i.ytimg.com/vi/1234ABcDefg/hqdefault.jpg'})+'</script><ytd-watch-metadata><h1>海外演示</h1><div id="description-text">简介二</div></ytd-watch-metadata>')
  if (host==='www.reddit.com') return html('<shreddit-post id="t3_abcd123" post-title="Reddit 示例" author="demo"><div slot="text-body">社区正文</div></shreddit-post>'+[1,2,3,4].map(n=>'<shreddit-comment style="display:block" author="user'+n+'"><div slot="comment">可见讨论 '+n+'</div></shreddit-comment>').join(''))
  if (host==='weibo.com') return html('<article><span class="username">微博演示</span><div class="weibo-text">转发理由</div><div class="weibo-rp"><div class="weibo-text">原文说明</div></div><div class="media-pic-list"><img src="https://wx1.sinaimg.cn/large/demo.jpg"></div></article>')
  if (path.includes('/bad/')) return {type:'text/plain',body:'no image',status:403}
  if (/^(raw\.githubusercontent\.com|mmbiz\.qpic\.cn|picx\.zhimg\.com|sns-webpic-qc\.xhscdn\.com|p3\.douyinpic\.com|i0\.hdslb\.com|i\.ytimg\.com|wx1\.sinaimg\.cn)$/.test(host)) return {type:'image/jpeg'}
}
