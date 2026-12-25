// These helpers are serialized by chrome.scripting. Keep them self contained.
// Read the one visible main post. Never infer a match from the page URL alone.
export function readArticle(id,showOriginal=true) {
  const findId = href=>{
    try {
      const u=new URL(href,location.href)
      if (u.origin!=='https://x.com') return null
      return u.pathname.match(/^\/(?:\w+|i\/web)\/status\/(\d+)(?:\/|$)/)?.[1]
    } catch { return null }
  }
  if (findId(location.href)!==id) return {state:'away'}
  const articles=document.querySelectorAll('article[data-testid="tweet"],article[role="article"]')
  const primary = el => el.closest('article') && !el.closest('[data-testid="quoteTweet"],[data-testid="quotedTweet"],div[role="link"],[aria-hidden=true]')
  const visible=el=>el && el.getClientRects().length>0 && getComputedStyle(el).visibility!=='hidden'
  let main, time, handle
  let state=articles.length?'matching':'loading'
  for (const article of articles) {
    if (!visible(article) || article.parentElement.closest('article')) continue
    const ownTime=[...article.querySelectorAll('time[datetime]')].find(t=>primary(t) && t.closest('article')===article && findId(t.closest('a[href]')?.href)===id)
    if (!ownTime) continue
    if (article.closest('[data-testid="placementTracking"]')) continue
    main=article
    time=ownTime
    handle=new URL(time.closest('a').href).pathname.split('/')[1]
    break
  }
  if (!main) {
    const login=document.querySelector('[data-testid="LoginForm_Login_Button"],form[action*="/login"] input:not([type=hidden]),[role="dialog"] input[autocomplete="username"],[role="dialog"] a[href*="/i/flow/login"]')
    if (visible(login)) return {state:'login'}
    const error=document.querySelector('main [data-testid=error-detail],main [data-testid=emptyState],main [data-testid=errorBoundary]')
    if (visible(error)) return {state:'restricted'}
    return {state}
  }
  function str(el) {
    if (!el) return ''
    const clone=el.cloneNode(true)
    for (const img of clone.querySelectorAll('img[alt]')) img.replaceWith(document.createTextNode(img.alt))
    for (const br of clone.querySelectorAll('br')) br.replaceWith(document.createTextNode('\n'))
    for (const ignore of clone.querySelectorAll('[aria-hidden=true],script,style,[data-testid=tweet-text-show-more-link]')) ignore.remove()
    for (const a of clone.querySelectorAll('a[href]')) {
      const label=a.textContent
      if (/^https?:\/\//.test(a.title) && label.includes('…')) a.textContent=a.title
    }
    return clone.textContent.trim()
  }
  const own = selector=>[...main.querySelectorAll(selector)].filter(n=>primary(n) && n.closest('article')===main)
  // X can translate individual posts by default. Reveal only the original
  // on the verified temporary post. Never change the account language.
  const original=own('button,[role=button]').find(b=>visible(b) && /^(显示原文|查看原文|顯示原文|查看原始貼文|Show original|View original)$/i.test(b.innerText.trim()) && !b.closest('[data-testid=tweetText]'))
  if (original && showOriginal) {
    original.click()
    return {state:'original'}
  }
  const textNode=own('[data-testid=tweetText]')[0]
  const nameNode=own('[data-testid="User-Name"]')[0]
  const authorName=(nameNode?.innerText||'').split(/\n|@/)[0].trim()
  const author=(authorName+' @'+handle).trim()
  const text=str(textNode)
  const warnings=[]
  if (original) warnings.push('当前页面显示的是平台译文，无法确认原文')
  if (own('[data-testid=tweet-text-show-more-link],a[href$="/analytics/extended"]')[0] ||
    (textNode && textNode.scrollHeight>textNode.clientHeight+5 && getComputedStyle(textNode).overflow==='hidden')) warnings.push('原帖正文可能被截断')
  const longArticle=own('[data-testid="twitterArticleReadView"],[data-testid="twitterArticleRichTextView"],[data-testid="longformRichTextComponent"]')[0]
  const articleText=longArticle?.innerText?.trim()||''
  if (own('[data-testid="article-cover-image"],[data-testid="articlePreview"]')[0] && !articleText) warnings.push('仅检测到文章预览，长文可能不完整')
  const quotes=[]
  const quoteRoots=new Set()
  for (const el of main.querySelectorAll('[data-testid="quoteTweet"],[data-testid="quotedTweet"],div[role="link"],article')) {
    if (!el.querySelector('[data-testid="tweetText"],[data-testid="User-Name"]') || [...quoteRoots].some(q=>q.contains(el))) continue
    quoteRoots.add(el)
    const link=[...el.querySelectorAll('a[href]')].find(a=>findId(a.href) && findId(a.href)!==id)
    const source=link?.href?.split('?')[0] || ''
    const q={url:source,author:el.querySelector('[data-testid="User-Name"]')?.innerText?.split('\n').slice(0,2).join(' ')||'',text:str(el.querySelector('[data-testid="tweetText"]'))}
    if (q.text || q.author || q.url) quotes.push(q)
    if (!q.text || !q.url || el.querySelector('[data-testid=tweet-text-show-more-link]')) warnings.push('引用帖正文或出处未完整显示')
  }
  const media=[],seen=new Set()
  const add=(key,asset)=>{if (key && !seen.has(key)) { seen.add(key);media.push(asset) }}
  const ownMedia = n=>n.closest('article')===main && !n.closest('[data-testid="card.wrapper"],[data-testid="Tweet-User-Avatar"],[data-testid="tweetText"]') &&
    ![...quoteRoots].some(q=>q.contains(n))
  // X can render a background-image and an aria-hidden decorative img under a
  // numbered permalink. Treat each permalink as one expected attachment even
  // if its image is still lazy-loading in the inactive tab.
  const photoNumber=el=>{
    const a=el.closest('a[href]')
    return a && findId(a.href)===id ? a.pathname.match(/\/photo\/(\d+)\/?$/)?.[1] : null
  }
  function photoData(root) {
    const nodes=[root,...root.querySelectorAll('img,picture source,[role=img],[style*="background"],[data-testid=tweetPhoto]')]
    let url='',alt=''
    const valid=src=>/^https:\/\/pbs\.twimg\.com\/media\//i.test(src||'')
    for (const el of nodes) {
      if (!ownMedia(el)) continue
      const label=el.alt || el.getAttribute('aria-label') || ''
      if (label && !/^(image|图像|图片|相片|照片|photo|媒体)$/i.test(label) && label.length>alt.length) alt=label
      const imgSrc=[el.currentSrc,el.src,el.getAttribute('data-src'),el.srcset?.split(' ')[0]].find(valid)
      if (imgSrc) url=imgSrc
      if (!url) {
        const bg=(el.style.backgroundImage||getComputedStyle(el).backgroundImage).match(/url\(["']?(https:\/\/pbs\.twimg\.com\/media\/[^"')\s]+)/i)
        if (bg) url=bg[1]
      }
    }
    return {url,alt}
  }
  // Read only metadata that the post already rendered. Never seek, play,
  // change preload or create another player to discover the duration.
  function durationOf(wrap,video) {
    const valid=n=>Number.isFinite(n) && n>0 && n<86400
    if (valid(video?.duration)) return Math.max(1,Math.round(video.duration))
    const clock=s=>{
      if (!/^(?:\d{1,2}:)?\d{1,2}:[0-5]\d$/.test(s)) return
      const fields=s.split(':').map(Number)
      if (fields.length===3 && fields[1]>59) return
      const n=fields.reduce((t,f)=>t*60+f,0)
      if (valid(n)) return n
    }
    const readouts='[data-testid="videoDuration"],[data-testid="video-duration"],[data-testid="videoTime"],[role="timer"],[aria-valuetext],span'
    for (const el of [wrap,...wrap.querySelectorAll(readouts)]) {
      if (!ownMedia(el)) continue
      const label=(el.getAttribute('aria-valuetext')||el.textContent||'').trim()
      // A solitary player counter often means elapsed or remaining time.
      // Only accept explicitly marked totals or the total in a time pair.
      const pair=label.match(/^\d{1,2}(?::\d{2}){1,2}\s*(?:\/|of|共)\s*(\d{1,2}(?::\d{2}){1,2})$/i)
      const total=pair?.[1] || (/^video-?duration$/i.test(el.dataset.testid||'') ? label : '')
      const seconds=clock(total)
      if (seconds) return seconds
    }
    for (const el of [wrap,video,...wrap.querySelectorAll('[aria-label]')]) {
      if (!el || !ownMedia(el)) continue
      const label=el.getAttribute('aria-label')||''
      const total=label.match(/(?:duration|时长|時長)\s*[:：]?\s*(\d{1,2}(?::\d{2}){1,2})(?![:\d])/i)
      const seconds=clock(total?.[1]||'')
      if (seconds) return seconds
    }
  }
  const videoMarker='[data-testid="videoPlayer"],[data-testid="videoComponent"],video,img[src*="_video_thumb/"]'
  function videoOf(node) {
    const player=node.closest(videoMarker) || node.querySelector(videoMarker)
    const anchor=node.closest('a[href*="/video/"]') || player?.closest('a[href*="/video/"]')
    const numbered=anchor && findId(anchor.href)===id && /\/video\/[1-9]\d*\/?$/.test(anchor.pathname)
    if (!player && !numbered) return null
    if (player && !ownMedia(player)) return null
    const base=player || node
    const wrap=base.closest('[data-testid="videoComponent"]') || base.closest('[data-testid="tweetPhoto"]') ||
      base.closest('[data-testid="videoPlayer"]') || (numbered && anchor) || base
    const video=wrap.matches('video')?wrap:wrap.querySelector('video')
    const safe=src=>/^https:\/\/pbs\.twimg\.com\/(?:media|ext_tw_video_thumb|amplify_video_thumb|tweet_video_thumb)\//i.test(src||'')
    let poster=safe(video?.poster)?video.poster:''
    if (!poster) {
      for (const img of [wrap,...wrap.querySelectorAll('img,[style*="background"],[role=img]')]) {
        if (!ownMedia(img)) continue
        const src=img.matches('img') && [img.currentSrc,img.src,img.getAttribute('data-src')].find(safe)
        const bg=(img.style.backgroundImage||getComputedStyle(img).backgroundImage).match(/url\(["']?(https:\/\/pbs\.twimg\.com\/[^"')\s]+)/i)?.[1]
        if (src || safe(bg)) { poster=src||bg;break }
      }
    }
    const asset={kind:'video',poster,duration:durationOf(wrap,video),alt:video?.getAttribute('aria-description')||''}
    if (!import.meta.store) {
      const src=video?.currentSrc||video?.src||''
      asset.urls=/^https:\/\/video\.twimg\.com\//.test(src)?[src]:[]
    }
    return {key:numbered?'video:'+anchor.pathname:wrap,asset}
  }
  const candidates=main.querySelectorAll('a[href*="/photo/"],a[href*="/video/"],[data-testid="tweetPhoto"],img[src*="pbs.twimg.com/media/"],'+videoMarker)
  let missingPhoto=false
  for (const node of candidates) {
    if (!ownMedia(node)) continue
    const a=node.closest('a[href]')
    if (a && findId(a.href) && findId(a.href)!==id) continue
    const clip=videoOf(node)
    if (clip) { add(clip.key,clip.asset);continue }
    const number=photoNumber(node)
    if (number) {
      const key='photo:'+number
      if (seen.has(key)) continue
      const {url,alt}=photoData(a)
      if (!url) missingPhoto=true
      add(key,{kind:'image',url,alt,number})
      continue
    }
    if (!primary(node) || node.matches('a')) continue
    if (node.querySelector('a[href*="/photo/"]')) continue
    const {url,alt}=photoData(node)
    if (url) add(url.split('?')[0],{kind:'image',url,alt})
    else if (node.matches('[data-testid=tweetPhoto]')) {
      missingPhoto=true
      add(node,{kind:'image',url:'',alt})
    }
  }
  const numbered=[...main.querySelectorAll('a[href*="/photo/"]')].filter(ownMedia).map(photoNumber).filter(Boolean)
  const indices=new Set(numbered)
  if (indices.size>media.filter(m=>m.kind==='image').length ||
      (indices.size && !media.some(m=>m.kind==='video') && [...indices].some(n=>Number(n)>indices.size))) {
    warnings.push('检测到原帖图片未完整加载，请核对媒体数量')
  }
  if (own('[data-testid="sensitiveMediaWarning"],[data-testid="sensitiveMediaWarningBox"]')[0]) {
    warnings.push('原站未显示受限媒体，请到原帖核对')
    media.length=0
  }
  if (!text && !articleText && !media.length && !quotes.length) return {state:'empty'}
  if (media.length>4 && !articleText) warnings.push('媒体数量异常，请核对原帖')
  const content=(articleText.length>text.length?articleText:text)
  if (content.length>60000) warnings.push('超长正文已截断，请核对原帖')
  return {state:'ready',missingPhoto,text:content.slice(0,60000),author:author.slice(0,250),publishedAt:time.dateTime,
    media:media.slice(0,8),quotes:quotes.slice(0,1),warnings}
}

// X's player may render a MediaSource blob instead of an HTTPS src. Only
// inspect the media objects attached to that exact on-screen player. Return
// MP4 URLs, never state trees, requests, tokens, headers or cookies.
export function playerSources(id,poster,position) {
  if (location.origin!=='https://x.com' || location.pathname.split('/status/')[1]?.split('/')[0]!==id) return []
  const main=[...document.querySelectorAll('article')].find(a=>{
    return [...a.querySelectorAll('time')].some(el=>el.closest('article')===a &&
      !el.closest('div[role="link"],[data-testid="quoteTweet"],[data-testid="quotedTweet"]') &&
      el.closest('a')?.pathname.split('/status/')[1]?.split('/')[0]===id)
  })
  if (!main) return []
  const videoNodes=[...main.querySelectorAll('video')].filter(n=>n.closest('article')===main && !n.closest('div[role=link],[data-testid=quoteTweet],[data-testid=quotedTweet]'))
  const video=poster?videoNodes.find(n=>n.poster===poster):videoNodes[position]
  const player=video || [...main.querySelectorAll('[data-testid="videoPlayer"]')].filter(n=>!n.closest('div[role=link],[data-testid=quoteTweet],[data-testid=quotedTweet]'))[position]
  if (!player) return []
  const seen=new Set(), urls=new Map()
  const allowed=['video_info','videoInfo','variants','media','mediaEntity','mediaDetails','mediaInfo','video','videoConfig','sources','source','videoVariants','config','src','playback','playbackInfo','entity','item','content','track','tracks','mediaMetadata']
  function visit(obj,depth=0) {
    if (!obj || depth>6 || typeof obj!=='object' || seen.has(obj) || seen.size>300) return
    seen.add(obj)
    if (Array.isArray(obj)) {
      for (const o of obj.slice(0,16)) visit(o,depth+1)
      return
    }
    if (obj.media_url_https && poster && obj.media_url_https.split('?')[0].replace(/\.\w+$/,'')!==poster.split('?')[0].replace(/\.\w+$/,'')) return
    const url=obj.url || obj.src
    if (typeof url==='string' && /^https:\/\/video\.twimg\.com\/[^\s?#]+\.mp4(\?|$)/i.test(url)) urls.set(url,Number(obj.bitrate)||0)
    for (const k of allowed) visit(obj[k],depth+1)
  }
  for (let el=player;el && el!==main;el=el.parentElement) {
    const keys=Object.keys(el)
    const pk=keys.find(k=>k.startsWith('__reactProps$'))
    if (pk) visit(el[pk])
    const fk=keys.find(k=>k.startsWith('__reactFiber$'))
    if (fk) {
      let fiber=el[fk]
      for (let i=0;i<18 && fiber && fiber.stateNode!==main;i++,fiber=fiber.return) {
        const p=fiber.memoizedProps
        if (p?.tweet?.id_str===id) {
          const media=p.tweet.extended_entities?.media
          if (Array.isArray(media)) visit(media.filter(m=>m.type==='video' || m.type==='animated_gif')[position])
        }
        if (p?.tweet || p?.conversation) break
        visit(p)
      }
    }
  }
  return [...urls.entries()].sort((a,b)=>b[1]-a[1]).map(e=>e[0]).slice(0,6)
}

// In an inactive tab X sometimes mounts the photo permalink before its
// <img>. Its own rendered photo component already has the media descriptor.
// Read only the matching photo's URL and human-written alternative text.
export function renderedPhoto(id,number) {
  if (location.origin!=='https://x.com' || location.pathname.split('/status/')[1]?.split('/')[0]!==id) return null
  if (!/^[1-9]\d?$/.test(number)) return null
  const suffix='/status/'+id+'/photo/'+number
  const anchor=[...document.querySelectorAll('article a[href*="/photo/"]')].find(el=>{
    if (!el.pathname.endsWith(suffix) || el.origin!==location.origin || el.closest('div[role=link],[data-testid=quoteTweet],[data-testid=quotedTweet],[data-testid=tweetText]')) return false
    const article=el.closest('article')
    return article && [...article.querySelectorAll('time')].some(t=>t.closest('a')?.pathname.endsWith('/status/'+id) &&
      !t.closest('div[role=link],[data-testid=quoteTweet],[data-testid=quotedTweet]'))
  })
  if (!anchor) return null
  const article=anchor.closest('article')
  if (article.querySelector('[data-testid="sensitiveMediaWarning"],[data-testid="sensitiveMediaWarningBox"]')) return null
  const urls=new Map(),seen=new Set()
  const valid=url=>typeof url==='string' && /^https:\/\/pbs\.twimg\.com\/media\/[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9]+)?(?:[?:]|$)/.test(url) && url.length<=2048
  function visit(obj,depth=0) {
    if (!obj || typeof obj!=='object' || seen.has(obj) || depth>5 || seen.size>220) return
    if (obj.type==='video' || obj.type==='animated_gif') return
    seen.add(obj)
    if (Array.isArray(obj)) {
      const exact=obj.filter(o=>o?.expanded_url?.split('?')[0]?.endsWith(suffix))
      const photo=exact[0]||obj[Number(number)-1]
      if (photo) visit(photo,depth+1)
      return
    }
    if (obj.expanded_url && /\/status\/\d+\/(?:photo|video)\//.test(obj.expanded_url) && !obj.expanded_url.split('?')[0].endsWith(suffix)) return
    for (const source of [obj.media_url_https,obj.mediaUrlHttps,obj.mediaUrl,obj.imageURL,obj.src,obj.uri,obj.url]) {
      if (!valid(source)) continue
      const key=source.split(/[?]/)[0].replace(/:\w+$/,'').replace(/\.\w+$/,'')
      const alt=[obj.ext_alt_text,obj.alt_text,obj.altText,obj.alt,obj.accessibilityLabel].find(a=>typeof a==='string' && a.length>1)
      if (!urls.has(key) || alt) urls.set(key,{url:source,alt:alt?.slice(0,2000)||''})
    }
    for (const k of ['media','mediaEntity','mediaDetails','mediaInfo','entity','item','photo','image','source','asset','content','imageData','data']) visit(obj[k],depth+1)
  }
  for (let el=anchor;el && el!==article;el=el.parentElement) {
    const keys=Object.keys(el)
    const props=keys.find(k=>k.startsWith('__reactProps$'))
    if (props) visit(el[props])
    const fk=keys.find(k=>k.startsWith('__reactFiber$'))
    if (!fk) continue
    let fiber=el[fk]
    for (let depth=0;fiber && depth<24 && fiber.stateNode!==article;depth++,fiber=fiber.return) {
      const props=fiber.memoizedProps
      if (props?.tweet) {
        if (props.tweet.id_str===id) visit(props.tweet.extended_entities?.media)
        break
      }
      if (props?.conversation) break
      visit(props)
    }
  }
  return urls.size===1?[...urls.values()][0]:null
}
