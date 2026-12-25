// Serialized in Chrome's isolated world, restricted to a verified document.
// Only rendered content and standardized metadata are read. No page scripts
// or executable content are evaluated.
export function readPage(site,route,comments=false) {
  if (location.href!==route.href || document.readyState==='loading' || !document.body) return {state:'loading'}
  const one=(s,root=document)=>root?.querySelector(s)
  const many=(s,root=document)=>Array.from(root?.querySelectorAll(s)||[])
  const str=(s,root)=>one(s,root)?.innerText?.trim()||''
  const attr=(s,key,root)=>one(s,root)?.getAttribute(key)?.trim()||''
  const meta=key=>attr('meta[property="'+key+'"],meta[name="'+key+'"],meta[itemprop="'+key+'"]','content')
  const visible=e=>e && e.getClientRects().length && getComputedStyle(e).visibility!=='hidden'
  const docText=document.body.innerText.slice(0,1000)
  const denial=/^(?:验证你是人类|请完成安全验证|安全验证|登录后查看全文|请先登录|打开APP查看全文|此内容暂时无法查看|该内容已被发布者删除|笔记已删除|笔记暂时无法浏览|页面不存在|作品已删除|此视频无法播放|视频不见了|访问受限|环境异常|Just a moment|Page not found|Access Denied|Video unavailable|This video is private|This post has been removed|This community is private|Sign in to confirm)/im
  if (many('iframe[src*="captcha"],[data-testid=challenge],[role=dialog] input[type=password],.verify-dialog').some(visible) ||
      denial.test(document.title) || (docText.length<700 && denial.test(docText))) return {state:'restricted'}
  const clean=raw=>String(raw||'').replace(/\r/g,'').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim()
  const ignored='script,style,noscript,template,svg,nav,aside,form,input,button,textarea,select,dialog,iframe,canvas,[contenteditable=true],[hidden],[inert],[aria-hidden=true],[role=button],[data-testid*=recommend i],.comments,.comment-list,.recommend,.related,.advertisement,.RichContent-actions,.highlight-copy,.copy-button'
  function content(root) {
    if (!root) return ''
    const out=[]
    function walk(n) {
      if (out.length>30000) return
      if (n.nodeType===3) {out.push(n.textContent);return}
      if (n.nodeType!==1 || n.matches(ignored)) return
      if (n!==root && (n.style.display==='none' || n.style.visibility==='hidden' || !n.getClientRects().length && getComputedStyle(n).display==='none')) return
      if (n.tagName==='BR') {out.push('\n');return}
      if (n.tagName==='IMG') {
        // Douyin replaces Unicode emoji in captions with unlabelled CSS
        // classes. Use their text equivalents without treating them as photos.
        if (n.alt && (/emoji|emoticon|smile/i.test(n.className) ||
            (site==='douyin' && n.alt.length<=32 && /\p{Extended_Pictographic}|\u20e3|\p{Regional_Indicator}/u.test(n.alt)))) out.push(n.alt)
        return
      }
      const block=/^(?:DIV|ARTICLE|SECTION|P|UL|OL|LI|H[1-6]|PRE|BLOCKQUOTE|TR)$/.test(n.tagName)
      if (block) out.push('\n')
      if (n.tagName==='LI') out.push('• ')
      for (const child of n.childNodes) walk(child)
      if (n.tagName==='TD' || n.tagName==='TH') out.push('\t')
      if (block) out.push('\n')
    }
    walk(root)
    return clean(out.join(''))
  }
  const standard=[]
  for (const script of many('script[type="application/ld+json"]').slice(0,10)) {
    if (script.textContent.length>600000) continue
    try {
      const obj=JSON.parse(script.textContent)
      standard.push(...(Array.isArray(obj)?obj:Array.isArray(obj?.['@graph'])?obj['@graph']:[obj]))
    } catch { /* A malformed JSON-LD block never becomes executable. */ }
  }
  const structured=standard.find(o=>o && /^(?:Article|NewsArticle|BlogPosting|VideoObject|SocialMediaPosting|DiscussionForumPosting)$/.test(o['@type']))||{}
  const scalar=v=>typeof v==='string'?v:''
  const first=s=>s.split('|').map(sel=>one(sel)).find(Boolean)
  const absolute=v=>{
    if (!v || v.length>4096) return ''
    try {
      const u=new URL(v,location.href)
      if (u.protocol==='http:') u.protocol='https:'
      if (u.protocol!=='https:' || u.port || u.username || u.password) return ''
      u.hash=''
      return u.href
    } catch { return '' }
  }
  let root=null, title='',text='',author='',publishedAt='',gallery='',video=false,strict=false
  let clip,poster='',expected=0,declared=0,player=null,album=false,conflictingSlide=false
  const warnings=[],quotes=[],media=[],seen=new Set()
  const isGit=site==='github'
  const albumSite=site==='douyin'||site==='xhs'
  const githubImage=value=>{
    if (!isGit) return value
    if (!value || /^(?:data|blob):/i.test(value)) return ''
    try {
      // GitHub renders relative images as /owner/repo/raw/ref/path.
      // Resolve them directly, without following an untrusted redirect.
      const url=new URL(value,location.href)
      if (url.origin==='https://github.com' && !url.username && !url.password) {
        const path=url.pathname.match(/^\/([\w.-]+\/[\w.-]+)\/(?:raw|blob)\/(.+)$/)
        if (path) return 'https://raw.githubusercontent.com/'+path[1]+'/'+path[2]
        if (url.pathname.startsWith('/user-attachments/')) return url.href
      }
      if (/^(?:https?:)?\/\//i.test(value)) return value
      return new URL(value.replace(/^\/+/,''),'https://raw.githubusercontent.com/'+route.repo+'/HEAD/').href
    } catch { return '' }
  }
  function image(value,alt='') {
    const url=absolute(githubImage(value||''))
    if (!url || /(?:\/avatar[s_\/]|\/emoji[s_\/]|\/favicon|\/icon[s_\/]|\/profile_images\/|\/badge[s\/]|\/logo\.)/i.test(url)) return
    const u=new URL(url)
    // A slide can render the same photograph behind and in front of the
    // player using different CDN hosts, size suffixes and signed queries.
    const key=site==='douyin' && u.hostname.endsWith('.douyinpic.com')?u.pathname.split('~')[0]:
      site==='xhs' && u.hostname.endsWith('.xhscdn.com')?u.pathname.split('!')[0]:url.split('?')[0]+(u.searchParams.get('wx_fmt')||'')
    if (seen.has(key)) return
    seen.add(key)
    media.push({kind:'image',url,alt:clean(alt).slice(0,1000)})
    return true
  }
  switch (site) {
    case 'github': {
      if (one('[data-testid="private-repo-badge"]') || /(?:^|\s)(?:Private|私有)(?:\s|$)/i.test(str('#repository-container-header .Label,.AppHeader-context .Label'))) return {state:'private'}
      if (route.kind==='readme') {
        root=first('#readme .markdown-body|#readme article|article.markdown-body|[data-testid="readme"]')
        title=route.repo+' · README'
      } else if (route.kind==='blob') {
        const lines=many('.react-code-text,[data-testid="code-cell"],td.blob-code')
        const code=one('textarea#read-only-cursor-text-area,textarea[data-testid="read-only-cursor-text-area"]')?.value
        if (!code && !lines.length) return {state:'incomplete'}
        const rows=code?code.split('\n'):lines.map(el=>el.textContent)
        if (!code && (lines.some((el,i)=>el.id?.match(/^LC\d+$/) && el.id!=='LC'+(i+1)) || one('.react-code-view-container [data-virtualized]'))) return {state:'incomplete'}
        if (route.range && route.range[1]>rows.length) return {state:'incomplete'}
        text=(route.range?rows.slice(route.range[0]-1,route.range[1]):rows).join('\n')
        title=route.repo+' · '+route.path+(route.range?' · L'+route.range.join('–L'):'')
      } else {
        root=first('[data-testid="issue-body"] .markdown-body|[data-testid="issue-body"]|.js-issue-body .comment-body|.timeline-comment .comment-body|[data-testid="issue-viewer-issue-body"]|.comment-body.markdown-body')
        title=str('[data-testid="issue-title"],.js-issue-title,h1 bdi')||meta('og:title')
        author=str('.timeline-comment-header .author,[data-testid="issue-body-author"]')
        publishedAt=attr('relative-time[datetime]','datetime')
      }
      if (route.kind!=='blob' && !root) return {state:'incomplete'}
      author ||=route.repo.split('/')[0]
      gallery='img:not(.emoji)'
      strict=true
      break
    }
    case 'wechat':
      root=one('#js_content')
      title=str('#activity-name,.rich_media_title')
      author=str('#js_name,#js_profile_qrcode .profile_nickname')
      publishedAt=str('#publish_time')
      gallery='img[data-src],img[src]'
      strict=true
      break
    case 'zhihu': {
      title=str('.QuestionHeader-title,.Post-Title,h1')
      const article=route.kind==='article'
      if (route.kind==='answer') {
        const items=many('.AnswerItem,[itemprop="acceptedAnswer"],[itemprop="suggestedAnswer"]')
        const item=items.find(n=>n.dataset.answerId===route.num || n.getAttribute('name')===route.num ||
          many('meta[itemprop="url"],a[href*="/answer/"]',n).some(x=>(x.content||x.href||'').split(/[?#]/)[0].replace(/\/$/,'').endsWith('/answer/'+route.num)))
        const match=item || (items.length===1 && !one('meta[itemprop="url"]',items[0])?items[0]:null)
        if (!match) return {state:'loading'}
        root=one('.RichContent-inner,.RichText,.content',match)
        author=str('.AuthorInfo-name,.UserLink-link',match)
        if (one('.RichContent.is-collapsed,.RichContent-cover',match)) warnings.push('当前回答仅显示部分内容，请核对原文')
      } else {
        root=article?first('.Post-RichTextContainer|.Post-RichText|article .RichText') : first('.QuestionRichText|.QuestionHeader-detail')
        if (article) author=str('article .AuthorInfo-name,.Post-Header .UserLink-link')
        if (!article && root) text=content(root)
      }
      gallery='figure img,img.content_image,img.origin_image,img[data-original]'
      strict=route.kind!=='question'
      break
    }
    case 'xhs': {
      root=first('#noteContainer|.note-detail-mask .note-container|.note-container|.note-detail|main article')
      if (root?.dataset.noteId && root.dataset.noteId!==route.id) return {state:'mismatch'}
      title=str('#detail-title,.note-content .title',root)
      text=content(one('#detail-desc,.note-content .desc,.note-text',root))
      author=str('.author-wrapper .username,.author .username,.author-container .name',root)
      publishedAt=str('.bottom-container .date,.publish-date',root)
      gallery='.swiper-slide:not(.swiper-slide-duplicate) img,.slider-container img,.note-slider-img,[class*="carousel"] img'
      album=!!one('.swiper-wrapper,.slider-container,.note-slider-img,[class*="carousel"]',root)
      break
    }
    case 'douyin': {
      root=first('main[data-e2e="note-detail"]|main[data-e2e="video-detail"]|[data-e2e="note-detail"]|[data-e2e="video-detail"]|#douyin-right-container .video-detail|.video-detail|.note-detail|main article|main')
      if (root?.dataset.awemeId && root.dataset.awemeId!==route.id) return {state:'mismatch'}
      player=one('#player-container,[data-e2e="player-container"],.basePlayerContainer',root)
      const user=one('#user-info,[data-e2e="user-info"]',root)
      // The desktop detail page places the complete rich caption just
      // above the publication time. Its CSS classes change across releases.
      const info=user?.parentElement||root
      const stamp=many('span',info).findLast(n=>/^发布时间\s*[：:]/.test(n.textContent.trim()) &&
        n.textContent.length<80 && !n.closest('aside,li,[data-e2e*="comment"],[data-e2e*="recommend"]'))
      const time=stamp?.closest('div')
      const caption=time?.previousElementSibling
      const known=one('[data-e2e="video-desc"],[data-e2e="note-desc"],.video-info-detail,.note-desc',root)
      const direct=caption && info.contains(caption) && !caption.contains(user) && !caption.contains(player) &&
        !caption.matches('aside,nav,form') && !one('form,textarea,[contenteditable],video',caption)
      text=content(direct?caption:known)
      title=str(':scope > h1,[data-e2e="video-title"],[data-e2e="note-title"]',root)
      author=str('a[href*="/user/"]',user)||str('[data-e2e="video-author-name"],[data-e2e="user-name"],.author-info .name',root)
      publishedAt=(time?.innerText||str('[data-e2e="video-publish-time"],.publish-time',root)).replace(/^发布时间\s*[：:]\s*/,'').trim()
      gallery='[data-e2e="note-image"] img,img[data-e2e="note-image"],.dySwiperSlide img,.swiper-slide:not(.swiper-slide-duplicate) img,.note-images img,[class*="noteSwiper"] img'
      album=!!one('.dySwiperSlide,[data-e2e="note-image"],.note-images',player||root)
      video=!album && route.kind==='video'
      break
    }
    case 'bilibili':
      if (route.kind==='article') {
        root=first('#read-article-holder|.article-holder|.read-article-holder|article')
        title=str('h1.title,.article-title,h1')
        gallery='figure img,img[data-src],img[data-original]'
        strict=true
      } else {
        root=one('#video-info-container,#app')
        title=str('h1.video-title,.video-title,h1')
        text=content(one('#v_desc .desc-info-text,#v_desc .desc-info,.video-desc-container .desc-info-text,.video-description'))
        clip=one('#bilibili-player video,.bpx-player-container video')
        video=true
      }
      author=str('.up-name,.up-info__detail .username,.article-author .name')
      publishedAt=str('.pubdate-text,.video-publish')
      break
    case 'youtube': {
      const watch=one('ytd-watch-flexy[video-id]')
      if (watch && watch.getAttribute('video-id')!==route.id) return {state:'loading'}
      root=one('ytd-watch-metadata,#primary-inner')
      title=str('h1 yt-formatted-string,h1',root)
      text=content(one('#description-inline-expander .yt-core-attributed-string,#description-inline-expander #description-text,#description-text',root))
      author=str('#owner #channel-name,ytd-video-owner-renderer #channel-name',root)
      publishedAt=meta('datePublished')
      video=true
      break
    }
    case 'reddit': {
      const post=many('shreddit-post,div.thing.link').find(e=>[e.id,e.getAttribute('post-id'),e.dataset.fullname].includes('t3_'+route.id))
      if (!post) return {state:'loading'}
      root=post
      title=post.getAttribute('post-title')||str('[slot=title],a.title',post)
      text=content(one('[slot="text-body"],.usertext-body .md',post))
      author=post.getAttribute('author')||str('a.author',post)
      publishedAt=post.getAttribute('created-timestamp')||attr('time','datetime',post)
      if (/\[(?:removed|deleted)\]/i.test(text)) return {state:'restricted'}
      gallery='[slot="text-body"] img,[slot="post-media-container"] img,shreddit-gallery img,img#post-image,img.media-element'
      if (comments) {
        for (const c of many('shreddit-comment,div.thing.comment')) {
          if (quotes.length>=3 || !visible(c) || c.closest('aside') || c.matches('[collapsed],[removed]')) continue
          const t=content(one('[slot="comment"],.usertext-body .md',c))
          if (!t || /\[(removed|deleted)\]/i.test(t)) continue
          quotes.push({label:'可见评论',author:c.getAttribute('author')||str('.author',c),url:route.url,text:t.slice(0,3500)})
        }
      }
      break
    }
    case 'weibo': {
      root=first('article[class*="wbpro-feed"]|.weibo-main|.card9|article|.weibo-detail')
      const main=one('[class*="detail_wbtext"],.weibo-text,[node-type="feed_list_content"],.wbtext',root)
      text=content(main)
      author=str('[class*="head_name"],.m-text-box .m-text-cut,.weibo-name,.username',root)
      publishedAt=str('time,[class*="head-info_time"],.time',root)
      gallery='[class*="picture"] img,.weibo-media-wrap img,.media-pic-list img'
      const forwarded=one('[class*="Feed_retweet"],[class*="retweet"],.weibo-rp,[node-type="feed_list_forwardContent"]',root)
      const q=content(one('.weibo-text,[class*="detail_wbtext"],.wbtext',forwarded))
      if (q && q!==text) quotes.push({author:str('.username,.weibo-name,[class*="head_name"]',forwarded),text:q.slice(0,12000),url:route.url,label:'转发原文'})
      break
    }
    default:return {state:'restricted'}
  }
  if (strict && !root && !text) return {state:'loading'}
  if (strict && root && !text) text=content(root)
  if (!isGit) {
    if (site!=='douyin' || !text) title ||=meta('og:title')||scalar(structured.headline)||scalar(structured.name)
    author ||=meta('author')||scalar(structured.author?.name)||scalar(structured.author)
    publishedAt ||=meta('article:published_time')||scalar(structured.datePublished)||scalar(structured.uploadDate)
    if (!text && !strict) {
      const caption=scalar(structured.articleBody)||scalar(structured.description)||meta('og:description')||meta('description')
      if (caption && caption!==title) text=caption
      if (text && (!root || (albumSite && !scalar(structured.articleBody)))) warnings.push('只读取到页面公开摘要，正文或图集可能不完整')
    }
  }
  if (gallery && root) {
    const scope=player||root
    const nodes=many(gallery,scope).slice(0,albumSite?400:100)
    const occupied=new Set()
    if (albumSite) {
      const counter=one('.fraction,.swiper-pagination-fraction,.note-slider-count,[data-e2e="note-image-count"],[class*="image-count"]',root)
      const fraction=player && many('span,div',player).find(n=>n.childElementCount<4 && /^\s*\d{1,4}\s*\/\s*\d{1,4}\s*$/.test(n.textContent))
      const count=(counter||fraction)?.textContent.match(/\/\s*(\d{1,4})\b/)
      const slideIndex=n=>Number(n.closest('[data-swiper-slide-index]')?.dataset.swiperSlideIndex)
      const indexed=nodes.map(slideIndex)
      if (indexed.length && indexed.every(i=>Number.isInteger(i) && i>=0 && i<1000)) {
        nodes.sort((a,b)=>slideIndex(a)-slideIndex(b))
        expected=Math.max(...indexed)+1
      }
      const slides=many('.dySwiperSlide,.swiper-slide:not(.swiper-slide-duplicate)',scope).filter(n=>!n.closest('.recommend,.related,.comments,[data-e2e*="recommend"],[data-e2e*="comment"]'))
      declared=Number(count?.[1]||0)
      expected=Math.max(expected,declared,slides.length)
    }
    for (const img of nodes) {
      if (img.closest('.swiper-slide-duplicate,[class*="avatar" i],.recommend,.related,.weibo-rp,[class*="retweet"],[class*="Feed_retweet"],[data-e2e*="recommend"],[data-testid*="recommend"],a[href*="/users/"]') ||
          (!isGit && img.closest('[class*="comment" i]'))) continue
      if (img.naturalWidth && img.naturalWidth<=4 && !img.dataset.src && !img.dataset.original) continue
      const bg=img.style.backgroundImage?.match(/url\(["']?([^"')]+)["']?\)/)?.[1]
      const src=img.dataset.original||img.dataset.actualsrc||img.dataset.src||img.dataset.url||img.currentSrc||img.getAttribute('src')||bg
      if (!src || /^(data:|blob:)/.test(src)) continue
      const added=image(src,img.alt)
      if (!albumSite || !added) continue
      // Check positions after deduplication. A second photo on one slide
      // must not make the file count look complete when another is empty.
      const slide=img.closest('.dySwiperSlide,.swiper-slide,[data-swiper-slide-index]')
      if (!slide) continue
      const position=slide.dataset.swiperSlideIndex || slide
      if (occupied.has(position)) conflictingSlide=true
      occupied.add(position)
    }
  }
  if (['xhs','douyin','reddit','weibo'].includes(site)) {
    clip=many('video',player||root).find(el=>!el.closest('aside,.recommend,.related,.comments,.weibo-rp,[class*="retweet"],[data-e2e*="recommend"]'))
    video ||=!!clip || /^video/i.test(meta('og:type')) || structured['@type']==='VideoObject'
    if (site==='douyin' && (album || (media.length && !clip && !/^video/i.test(meta('og:type'))))) video=false
  }
  const og=many('meta[property="og:image"],meta[property="og:image:secure_url"]').map(e=>e.content)
  const images=Array.isArray(structured.image)?structured.image:[structured.image]
  if (!isGit && !strict && !video && !media.length && ['xhs','douyin','weibo','reddit'].includes(site)) {
    for (const u of [...images.map(v=>v?.url||v),...og]) if (typeof u==='string') image(u)
    if (media.length && ['xhs','douyin'].includes(site)) warnings.push('图集未完整展示，只读取到公开预览图，请核对后再附加')
  }
  if (strict && root) {
    // Inline players in articles are separate from the article's own
    // Open Graph thumbnail. Never infer a poster from an unrelated image.
    for (const el of many('video,iframe.video_iframe,iframe[data-vid],iframe[src*="player.bilibili.com/"],iframe[src*="youtube.com/embed/"]',root).slice(0,32)) {
      if (el.closest('aside,.recommend,.related,.comments,[hidden]')) continue
      const duration=Number.isFinite(el.duration) && el.duration>0 && el.duration<=86400?Math.max(1,Math.round(el.duration)):undefined
      media.push({kind:'video',poster:absolute(el.poster||el.dataset.cover||el.dataset.poster),duration})
    }
  }
  if (video) {
    const thumbs=structured.thumbnailUrl
    poster=absolute(clip?.poster || (Array.isArray(thumbs)?thumbs[0]:thumbs) || meta('thumbnailUrl') || og[0])
    const iso=String(structured.duration||meta('duration')||'').match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/)
    const value=(iso && Number(iso[1]||0)*3600+Number(iso[2]||0)*60+Number(iso[3]||0))||Number(meta('video:duration'))||clip?.duration
    const duration=Number.isFinite(value) && value>0 && value<=86400?Math.max(1,Math.round(value)):undefined
    for (let i=media.length-1;i>=0;i--) if (poster && media[i].url.split('?')[0]===poster.split('?')[0]) media.splice(i,1)
    media.push({kind:'video',poster,duration})
  }
  if (expected>media.length) warnings.push('图集显示 '+expected+' 项，当前只读到 '+media.length+' 项，请核对后再附加')
  if (albumSite && !video && (conflictingSlide || (declared && media.length>declared) || (expected && media.length>expected))) {
    warnings.push('图片与相册页码无法一一对应，请核对后再附加')
  }
  if (site==='douyin' && !text && !title && media.length) warnings.push('没有读取到作品说明，请核对原文')
  if ((site==='douyin' || album) && !video && !media.length && !expected && (title||text)) warnings.push('未读取到作品配图，请核对原文')
  if (text.length>60000) warnings.push('正文超过 60000 字符，已截断')
  const cap=albumSite?100:32
  if (media.length>cap) warnings.push('媒体超过 '+cap+' 项，仅预览前 '+cap+' 项')
  if (!text && !media.length && !title) return {state:'loading'}
  if (!text && !media.length && route.kind!=='question') warnings.push('只读取到标题，请核对页面是否完整')
  if (!root && !text && !title) return {state:'loading'}
  if (!title && !text && !media.some(m=>m.url||m.poster)) return {state:'loading'}
  const identity=absolute(meta('og:url')||attr('link[rel="canonical"]','href'))
  return {state:'ready',identity,title:clean(title).slice(0,500),author:clean(author).slice(0,230),publishedAt:clean(publishedAt).slice(0,100),
    text:clean(text).slice(0,60000),media:media.slice(0,cap),expected,warnings,quotes}
}
