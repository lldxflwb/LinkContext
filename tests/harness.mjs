import {registerTemplates} from './register-templates.mjs'
import {createServer} from 'node:https'
import {once} from 'node:events'
import {chromium} from 'playwright'
import {build} from 'esbuild'
import {resolve} from 'node:path'
import {readFile,writeFile,mkdir,cp,rm,mkdtemp} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import sharp from 'sharp'
import {sourceDocument,fixtureIds} from './fixtures/x.mjs'
import {buildOptions} from '../tools/editions.mjs'

export async function harness({prod=false,profile='',debug=false,store=false,prodDir=resolve(store?'extension-store':'extension'),templatePanel=false,scale=1,documentFor=sourceDocument,images=[],route,manual=false}={}) {
  const root=resolve('.work')
  await mkdir(root,{recursive:true})
  const dir=prod?prodDir:await mkdtemp(root+'/fixture-extension-')
  if(!prod) {
    await cp(prodDir,dir,{recursive:true,filter:f=>!f.includes('_metadata')})
    const manifest=JSON.parse(await readFile(dir+'/manifest.json','utf8'))
    // Test-only pregrant. No synthetic browser permission prompt or remote sites.
    manifest.host_permissions.push(...manifest.optional_host_permissions,'https://chat.example.org/*','https://example.org/*')
    manifest.content_scripts[0].matches.push('https://chat.example.org/*')
    delete manifest.optional_host_permissions
    await writeFile(dir+'/manifest.json',JSON.stringify(manifest))
    const entryPoints={content:'src/content/index.js',worker:'src/background/worker.js'}
    if (manual) entryPoints.worker='tests/fixtures/worker.mjs'
    if (templatePanel) entryPoints['options/index']='src/options/index.js'
    await build({...buildOptions(store,true),entryPoints,outdir:dir,plugins:[registerTemplates]})
  }
  const fixture=await build({entryPoints:['tests/fixtures/page.js'],bundle:true,format:'iife',charset:'utf8',write:false})
  const script=fixture.outputFiles[0].text
  const css='body{background:#f6f8fa;font:15px/1.5 system-ui}input-area-v2,form{display:block;border-radius:18px;position:fixed;background:white;bottom:50px;left:calc(50% - 360px);width:min(720px,90vw);padding:12px;box-sizing:border-box}.ql-editor,.ProseMirror{white-space:pre-wrap;padding:8px;min-height:60px;max-height:280px;overflow:auto;outline:0}p{margin:0} [data-file-name]{display:inline-block;background:#f0f1f2;border-radius:8px;padding:8px;margin:3px}main{white-space:pre-wrap}.ql-clipboard{display:none}button{padding:5px 12px}'
  const html='<!doctype html><html lang="zh"><meta charset="utf-8"><style>'+css+'</style><body><script>'+script.replaceAll('</script','<\\/script')+'</script></body></html>'
  const mp=root+'/test-video.mp4'
  if (!store) try { await readFile(mp) } catch {
    execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','testsrc2=duration=4:size=640x360:rate=24','-c:v','libx264','-crf','16','-an','-pix_fmt','yuv420p','-movflags','+faststart','-y',mp])
  }
  const video=store?null:await readFile(mp)
  const jpeg=await sharp({create:{width:560,height:360,channels:3,background:'#147565'}}).jpeg().toBuffer()
  const key=root+'/fixture-key.pem',cert=root+'/fixture-cert.pem'
  try { await readFile(key); await readFile(cert) } catch {
    execFileSync('openssl',['req','-new','-newkey','rsa:2048','-x509','-nodes','-days','2','-keyout',key,'-out',cert,'-subj','/CN=localhost'],{stdio:'ignore'})
  }
  const visits=[],media=[],errors=[],unmatched=[],abstracts=[],videoRequests=[]
  const server=createServer({key:await readFile(key),cert:await readFile(cert)},async(req,res)=>{
    const u=new URL(req.url,'https://'+req.headers.host)
    const host=u.hostname
    const respond=(type,bytes,status=200)=>{res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','Access-Control-Allow-Origin':'*'});res.end(bytes)}
    if(u.pathname==='/favicon.ico') return respond('text/plain','',204)
    const extra=route?.(u,req)
    if (extra?.location) {
      res.writeHead(302,{Location:extra.location})
      res.end()
      return
    }
    if (extra) return respond(extra.type||'text/html; charset=utf-8',extra.body||jpeg,extra.status||200)
    if(host==='chatgpt.com'||host==='gemini.google.com'||host==='chat.example.org') return respond('text/html; charset=utf-8',html)
    if(host==='x.com') {
      const id=u.pathname.split('/').at(-1)
      visits.push(id)
      if (id===fixtureIds.slow) await new Promise(r=>setTimeout(r,2000))
      return respond('text/html; charset=utf-8',documentFor(id))
    }
    if (host==='publish.x.com' && u.pathname==='/oembed' && u.searchParams.get('url')==='https://x.com/i/status/'+fixtureIds.timeout) {
      abstracts.push(u.searchParams.get('url'))
      const url='https://x.com/demo/status/'+fixtureIds.timeout
      return respond('application/json',JSON.stringify({type:'rich',url,author_name:'示例',html:'<p>短摘要</p><a href="'+url+'">January 2, 2026</a>'}))
    }
    if (host==='pbs.twimg.com' || host==='video.twimg.com' || host==='media.tgx.one') {
      if (req.headers['sec-fetch-dest']==='empty') media.push(u.href)
      if (host==='video.twimg.com' || host==='media.tgx.one') {
        videoRequests.push(u.href)
        if (store) return respond('text/plain','Unexpected stream request',400)
      }
      if(u.pathname.includes('not-a-photo')) return respond('image/jpeg','<html>untrusted</html>')
      const image=images[Number(u.pathname.match(/\/media\/demo(\d+)/)?.[1])-1]||jpeg
      return host!=='pbs.twimg.com' ? respond('video/mp4',video) : respond('image/jpeg',image)
    }
    // Chrome also checks its own updates on startup. Count any request
    // initiated by the extension, as well as our deliberately invalid URL.
    if (req.headers.origin?.startsWith('chrome-extension://') || host==='example.org' || host==='publish.x.com') unmatched.push(host)
    return respond('text/plain','No route',404)
  }).listen(0,'127.0.0.1')
  await once(server,'listening')
  // Every domain in this disposable Chrome process resolves to this server.
  // No machine hosts file, proxy, trusted certificates or real profiles change.
  const context=await chromium.launchPersistentContext(profile,{
    headless:true,channel:'chromium',viewport:{width:1280,height:900},deviceScaleFactor:scale,permissions:['clipboard-read','clipboard-write'],
    args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows',
      '--no-proxy-server','--ignore-certificate-errors','--host-resolver-rules=MAP * 127.0.0.1:'+server.address().port]
  })
  context.on('close',()=>{server.closeAllConnections();server.close();if(!prod) rm(dir,{recursive:true,force:true}).catch(()=>{})})
  context.setDefaultTimeout(8500)
  context.on('weberror',e=>{errors.push(e.error().message);if(debug) console.log('Error',e.error())})
  if(debug) context.on('console',m=>{if (m.type()!=='debug') console.log(m.type(),m.text().slice(0,170))})
  const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker')
  const optionsURL=new URL('options/index.html',worker.url()).href
  async function settings(value) {
    const w=context.serviceWorkers()[0]??worker
    await w.evaluate(async value=>chrome.storage.local.set({settings:value}),value)
  }
  async function newPage(site='chatgpt',params='') {
    const page=await context.newPage()
    await page.goto((site==='chatgpt'?'https://chatgpt.com/':site==='notebook'?'https://chat.example.org/':'https://gemini.google.com/app')+'?'+params)
    await page.bringToFront()
    await page.waitForFunction(()=>!!window.fixture)
    const editor=page.locator(site==='gemini'?'.ql-editor':'.ProseMirror')
    const send=page.locator('form>button,input-area-v2>button')
    const panel=page.locator('linkcontext-preview .wrap')
    const read=()=>page.evaluate(()=>({text:fixture.getText(),sent:fixture.sent,uploads:fixture.uploads,ready:fixture.ready}))
    const draft=async text=>{await page.evaluate(t=>fixture.setText(t),text);await editor.click()}
    const paste=async text=>{
      await editor.click()
      await page.evaluate(text=>navigator.clipboard.writeText(text),text)
      await page.keyboard.press('ControlOrMeta+v')
    }
    return {page,editor,send,panel,read,draft,paste}
  }
  return {context,worker,visits,media,errors,unmatched,abstracts,settings,newPage,optionsURL,video,jpeg,videoRequests}
}
