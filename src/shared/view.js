export function el(tag,cls,text) {
  const n=document.createElement(tag)
  if (cls) n.className=cls
  if (text!==undefined) n.textContent=text
  return n
}
export function row(cls,...children) {
  const n=el('div',cls)
  n.append(...children.filter(Boolean))
  return n
}
export function btn(text,action,cls='') {
  const b=el('button',cls,text)
  b.type='button'
  b.addEventListener('click',e=>{
    if (!e.isTrusted) return
    e.stopPropagation()
    action(e)
  })
  return b
}

const glyphs={
  document:'M13.5 3H6a1.5 1.5 0 0 0-1.5 1.5v15A1.5 1.5 0 0 0 6 21h12a1.5 1.5 0 0 0 1.5-1.5V9L13.5 3Zm0 0v6h6M8.5 13h7m-7 3.5h5',
  text:'M4 6h16M4 12h16M4 18h10',
  link:'M9.5 14.5l5-5M7.5 10.6l-2.7 2.7a4.1 4.1 0 0 0 5.8 5.8l2.7-2.7M10.6 7.5l2.7-2.7a4.1 4.1 0 0 1 5.8 5.8l-2.7 2.7',
  close:'M6.5 6.5l11 11M17.5 6.5l-11 11',
  settings:'M4 7h4m4 0h8M4 17h8m4 0h4M10 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0m6 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  expand:'m6 9 6 6 6-6',
  up:'m6 15 6-6 6 6',
  open:'M9 15 19 5M12 5h7v7M5 9v10h10',
  download:'M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 18.5h14',
  check:'M5 12.5 9.8 17.5 19 7',
  shield:'M12 3 5 5.8v5.4c0 4.6 3 8.1 7 9.8 4-1.7 7-5.2 7-9.8V5.8L12 3Zm-3.2 9.2 2.2 2.2 4.4-4.6',
  arrow:'M5 12h14m-5-5 5 5-5 5',
  attach:'m10 12.5 5.5-5.5a3.2 3.2 0 0 1 4.5 4.5l-9.2 9.2a5.2 5.2 0 0 1-7.4-7.4l9.2-9.2',
  test:'M9 3h6M10 3v5.5L5.2 17a2.5 2.5 0 0 0 2.2 3.7h9.2a2.5 2.5 0 0 0 2.2-3.7L14 8.5V3',
  copy:'M9 9h10v11H9zM5 15V5h10',
  retry:'M4.5 10a7.5 7.5 0 1 1 1.4 7.5M4.5 5v5h5',
  warn:'M12 8.5v4.5m0 3.2h.01M10.3 4.3 3.4 16.5A1.8 1.8 0 0 0 5 19.2h14a1.8 1.8 0 0 0 1.6-2.7L13.7 4.3a1.8 1.8 0 0 0-3.4 0Z',
  info:'M12 11v5m0-8h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  ask:'M12 4.5a7.5 7.5 0 1 0 7.5 7.5M12 8.5v7M8.5 12h7',
  eye:'M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12Zm9.5 2.6a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2Z',
  bolt:'M13 3 5.5 13.5h5.8L10.5 21 18.5 10.5h-5.8L13 3Z',
  video:'M4.5 7.5A2 2 0 0 1 6.5 5.5h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-9Zm11 2.7 4-2.5v8.6l-4-2.5',
  image:'M4.5 6.5A2 2 0 0 1 6.5 4.5h11a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-11Zm2 10 3.5-3.8 2.8 2.8 2.2-2.2 2.5 3.2M9 9.2a1.1 1.1 0 1 0 0-2.2 1.1 1.1 0 0 0 0 2.2Z',
  brand:[
    {d:'M10.5 5h6A2.5 2.5 0 0 1 19 7.5v6M13.5 19h-6A2.5 2.5 0 0 1 5 16.5v-6',w:2.2},
    {d:'M9 15 15 9',w:2.2,stroke:'var(--mark-accent,#7ba3ff)'}
  ],
  x:[{d:'M17.8 4h2.5l-5.5 6.3L21.3 20h-5.1l-4-5.2L7.7 20H5.2l5.9-6.7L4.8 4H10l3.6 4.8L17.8 4Zm-.9 14.4h1.4L9.2 5.5H7.7l9.2 12.9Z',fill:true}],
  gemini:[{d:'M12 2.8c1.1 5 4.2 8.1 9.2 9.2-5 1.1-8.1 4.2-9.2 9.2-1.1-5-4.2-8.1-9.2-9.2 5-1.1 8.1-4.2 9.2-9.2Z',fill:true}],
  chatgpt:[
    {d:'M12 4.3a7.7 7.7 0 1 0 0 15.4 7.7 7.7 0 0 0 0-15.4Z',w:1.65},
    {d:'M9.2 10.4 16.8 6.1M12 8.8l7.6 4.3M14.8 10.4V19M14.8 13.6 7.2 17.9M12 15.2 4.4 10.9M9.2 13.6V5',w:1.5}
  ]
}
export function icon(name,size=16) {
  const ns='http://www.w3.org/2000/svg'
  const s=document.createElementNS(ns,'svg')
  Object.entries({viewBox:'0 0 24 24',width:size,height:size,fill:'none',stroke:'currentColor','stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}).forEach(([k,v])=>s.setAttribute(k,v))
  const spec=glyphs[name]
  const layers=Array.isArray(spec)?spec:[{d:spec||glyphs.link}]
  for (const layer of layers) {
    const p=document.createElementNS(ns,'path')
    p.setAttribute('d',layer.d)
    if (layer.fill) {
      p.setAttribute('fill','currentColor')
      p.setAttribute('stroke','none')
      p.setAttribute('fill-rule','evenodd')
    } else {
      if (layer.stroke) p.setAttribute('stroke',layer.stroke)
      if (layer.w) p.setAttribute('stroke-width',String(layer.w))
    }
    s.append(p)
  }
  return s
}
export function iconButton(name,label,action) {
  const b=btn('',action,'icon')
  b.title=label
  b.setAttribute('aria-label',label)
  b.append(icon(name))
  return b
}
export function external(url,title='原帖') {
  const a=el('a','ext',title)
  const u=new URL(url)
  if (u.protocol==='https:' || u.protocol==='http:') a.href=u.href
  a.target='_blank'
  a.rel='noreferrer noopener'
  a.append(icon('open',13))
  return a
}
export function select(label,entries,value,change) {
  const s=el('select')
  s.setAttribute('aria-label',label)
  for (const [id,title,disabled] of entries) {
    const opt=el('option','',title)
    opt.value=id
    opt.disabled=!!disabled
    s.append(opt)
  }
  s.value=value
  // Local options have no page-script boundary. Keep the trusted gesture
  // check on any selection displayed inside an untrusted host page.
  s.addEventListener('change',e=>{
    if (e.isTrusted || location.protocol==='chrome-extension:') change(s.value)
  })
  return s
}
