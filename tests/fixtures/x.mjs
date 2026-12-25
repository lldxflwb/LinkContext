export const fixtureIds={
  text:'10000000000000000001',text2:'10000000000000000002',photo:'10000000000000000003',video:'10000000000000000004',
  multi:'10000000000000000005',cover:'10000000000000000006',unavailable:'10000000000000000007',
  quote:'10000000000000000008',untrusted:'10000000000000000009',photoOnly:'10000000000000000010',slow:'10000000000000000011',
  lazy:'10000000000000000012',translate:'10000000000000000013',missing:'10000000000000000014',
  css:'10000000000000000015',twoLazy:'10000000000000000016',inline:'10000000000000000017',
  emptyPhoto:'10000000000000000018',gap:'10000000000000000019',login:'10000000000000000020',
  long:'10000000000000000021',timeout:'10000000000000000022',noPoster:'10000000000000000023',
  clipOnly:'10000000000000000024',mixed:'10000000000000000025',brokenPoster:'10000000000000000026',
  twoClips:'10000000000000000027',quotedClip:'10000000000000000028',fakeClip:'10000000000000000029',
  videoOnly:'10000000000000000030',playerPoster:'10000000000000000031',durationOnly:'10000000000000000032',
  nestedClip:'10000000000000000033',staticClip:'10000000000000000034'
}
export const link=k=>'https://x.com/demo/status/'+fixtureIds[k]
export function sourceDocument(id) {
  const k=Object.keys(fixtureIds).find(k=>fixtureIds[k]===id)
  if (k==='unavailable') return '<main><div data-testid="emptyState">不可见</div></main>'
  if (k==='login') return '<main><section role="dialog"><input autocomplete="username"></section></main>'
  if (k==='timeout') return '<main>加载中</main>'
  const photo=(n,src='https://pbs.twimg.com/media/demo'+n+'.jpg')=>'<div data-testid="tweetPhoto"><img alt="示例图片 '+n+'" src="'+src+'"></div>'
  const quote='<div role="link"><div data-testid="User-Name">引用作者</div><a href="https://x.com/other/status/543"><time datetime="2020-01-02">时间</time></a><div data-testid="tweetText">独立引用文字</div>'+photo(8)+'</div>'
  function lazy(n,mode) {
    const href='/demo/status/'+id+'/photo/'+n
    const src='https://pbs.twimg.com/media/real'+n+'.jpg'
    let inside='<div aria-hidden="true" data-testid="tweetPhoto"></div>'
    if(mode==='css') inside='<div role="img" style="background-image:url('+src+')" aria-label="CSS 配图"></div>'
    const anchor='<a href="'+href+'" id="pic'+n+'">'+inside+'</a>'
    const props={media:{type:'photo',expanded_url:'https://x.com'+href,media_url_https:src,ext_alt_text:'延迟加载的图 '+n}}
    return anchor+(mode==='lazy'?'<script>document.querySelector("#pic'+n+'").__reactProps$synthetic='+JSON.stringify(props)+'</script>':'')
  }
  const poster='https://pbs.twimg.com/ext_tw_video_thumb/abc/screen.jpg'
  const player='<div data-testid="videoComponent"><div data-testid="videoPlayer"><video preload="none" src="https://video.twimg.com/ext_tw_video/222/pu/vid/record.mp4" poster="'+poster+'"></video></div><span data-testid="videoDuration">1:20</span></div>'
  const emptyPlayer='<div data-testid="videoPlayer"><video preload="none"></video><span role="timer">0:19</span></div>'
  const media={lazy:lazy(1,'lazy'),twoLazy:lazy(1,'lazy')+lazy(2,'lazy'),css:lazy(1,'css'),missing:lazy(1,'none'),
    emptyPhoto:'<div data-testid="tweetPhoto"></div>',gap:lazy(1,'css')+lazy(3,'css'),
    inline:'<div data-testid="tweetText"><a href="/demo/status/'+id+'/photo/2">查看照片</a></div>',
    long:'<div data-testid="twitterArticleReadView">长文起点'+('这是一段超过短输入限制的样例文字。'.repeat(550))+'长文终点</div>',
    translate:'<button onclick="document.querySelector(&quot;#primary&quot;).textContent=&quot;Original English&quot;;this.remove()">显示原文</button>',
    photo:photo(1),multi:photo(1)+photo(2)+photo(3),photoOnly:photo(1),
    video:player,videoOnly:player,clipOnly:emptyPlayer,noPoster:emptyPlayer,mixed:photo(1)+player+photo(2),
    durationOnly:'<div data-testid="videoPlayer"><span role="timer">0:03 / 1:02:03</span></div>',
    playerPoster:'<div data-testid="videoPlayer" aria-label="视频时长 00:52"><img src="'+poster+'?format=jpg&amp;name=small"></div>',
    nestedClip:'<div data-testid="tweetPhoto"><a href="/demo/status/'+id+'/video/1">'+player+'</a></div>',
    staticClip:'<div data-testid="videoPlayer" style="background-image:url('+poster+')"><span>0:07</span> / <span>1:09</span></div>',
    brokenPoster:player.replace('screen.jpg','not-a-photo.jpg'),
    twoClips:player+emptyPlayer,
    quotedClip:quote.replace(photo(8),player),
    fakeClip:'<div data-testid="tweetText"><a href="/demo/status/'+id+'/video/1">视频链接</a></div>',
    cover:'<div data-testid="videoPlayer"><video poster="https://pbs.twimg.com/ext_tw_video_thumb/abc/screen.jpg"></video></div>',
    quote,untrusted:photo(1,'https://pbs.twimg.com/media/not-a-photo.jpg')}
  const author='<div data-testid="User-Name">演示作者<br>@demo</div>'
  const body=['photoOnly','clipOnly','videoOnly'].includes(k)?'':'<div id="primary" data-testid="tweetText">目标正文 '+k+'<br>逐行文字与表情<img alt="🍉"></div>'
  const decoy='<article data-testid="tweet"><a href="/other/status/543"><time datetime="2024-01-02">回复</time></a><div data-testid="tweetText">不应被读取的回复</div>'+photo(9)+'</article>'
  return '<!doctype html><meta charset=utf-8><main>'+decoy+'<article data-testid="tweet">'+author+'<img src="https://pbs.twimg.com/profile_images/22/avatar.jpg">'+body+(media[k]||'')+'<a href="/demo/status/'+id+'"><time datetime="2026-01-02T10:20:30.000Z">时间</time></a></article>'+decoy+'</main>'
}
